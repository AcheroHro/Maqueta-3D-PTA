// pcf-export.js — Exportación de líneas de skid y spools de obra a archivos PCF (formato ISOGEN, solo ASCII)
// Funciones puras, sin DOM: las usan scene.js (registro de lo dibujado), ui.js (panel «Exportar PCF» y
// previsualizador de .pcf) y scripts/test_pcf_export.js (prueba de ida y vuelta).
//
// Convenciones (las mismas de la skill de Plant 3D del usuario):
//   - un PCF por línea (aunque cambie de spec); coordenadas en mm y diámetros en pulgadas (UNITS-BORE INCH);
//   - archivo solo ASCII (½ → 1/2, sin acentos ni °);
//   - el PIPING-SPEC tiene que coincidir exactamente con el nombre del spec en Plant 3D y va en la cabecera
//     y también en cada pieza (Plant 3D lee el de la pieza para buscarla en el catálogo del spec).
(function () {
  'use strict';

  const TOL = 1.0;        // mm: dos extremos a menos de esta distancia se consideran unidos
  const PIPE_MIN = 5;     // mm: los caños más cortos se avisan

  /* ---------- Texto solo ASCII ---------- */
  const CHAR_MAP = {
    '½': '1/2', '¼': '1/4', '¾': '3/4', '°': ' DEG', 'º': ' DEG', '×': 'x', '·': '-', '–': '-', '—': '-',
    '«': '"', '»': '"', '“': '"', '”': '"', '‘': "'", '’': "'", '²': '2', '³': '3', 'Ø': 'DIAM ', 'ø': 'DIAM ', 'µ': 'u'
  };
  function toAscii(s) {
    return String(s == null ? '' : s)
      .replace(/(\d)([½¼¾])/g, '$1-$2')                       // 1½" → 1-1/2"
      .replace(/[½¼¾°º×·–—«»“”‘’²³Øøµ]/g, ch => CHAR_MAP[ch])
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')       // acentos y ñ
      .replace(/[^\x20-\x7E]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /* ---------- Normalización de las dos fuentes de datos ----------
     Pieza normalizada: { t, d, skey, spec, e: [[x,y,z,bore]...], c: [x,y,z] | null, br: [x,y,z,bore] | null }
     en las coordenadas originales de su PCF. */
  // Líneas de los skids (src/data/pcf-skids.json): extremos sin diámetro (b = extremo 1, b2 = extremo 2),
  // centro en c y derivación en p con su diámetro pb.
  function fromSkid(cs, spec) {
    return cs.map(c => ({
      t: String(c.t || '').toUpperCase(),
      ty: c.ty,
      d: c.d || '',
      skey: c.skey || '',
      spec: c.spec || spec || '',
      e: (c.e || []).map((p, i) => [p[0], p[1], p[2], i === 0 ? (c.b || 0) : (c.b2 != null ? c.b2 : (c.b || 0))]),
      c: c.c ? c.c.slice(0, 3) : null,
      br: c.p ? [c.p[0], c.p[1], c.p[2], c.pb || 0] : null
    }));
  }
  // Spools de obra (src/data/obra-spools.json): ya vienen con el formato del importador (diámetro en cada extremo).
  function fromSpool(sp) {
    return ((sp && sp.comps) || []).map(c => ({
      t: String(c.t || '').toUpperCase(),
      ty: c.ty,
      d: c.desc || '',
      skey: c.skey || '',
      spec: c.spec || (sp && sp.spec) || '',
      e: (c.e || []).map(p => [p[0], p[1], p[2], p[3] || 0]),
      c: c.c ? c.c.slice(0, 3) : null,
      br: c.b ? [c.b[0], c.b[1], c.b[2], c.b[3] || 0] : null
    }));
  }

  /* ---------- SKEY ----------
     Si la pieza ya trae SKEY de su PCF original (los spools) se conserva. Si no (las líneas de los skids), se deduce
     con las reglas editables de src/data/pcf-skey.json: gana la primera regla del mismo tipo cuya expresión coincide
     con la descripción. */
  function compileRules(cfg) {
    const rules = [], bad = [];
    ((cfg && cfg.reglas) || []).forEach(r => {
      const t = String(r.tipo || '').toUpperCase(), skey = String(r.skey || '').toUpperCase();
      if (!t || !skey) return;
      try { rules.push({ t, re: r.si ? new RegExp(r.si, 'i') : null, skey }); }
      catch (e) { bad.push(`${t} «${r.si}»`); }
    });
    return { rules, bad };
  }
  function skeyFor(comp, rules) {
    if (comp.skey) return { skey: comp.skey, from: 'pcf' };
    if (comp.t === 'PIPE') return { skey: '', from: 'caño' };
    const d = toAscii(comp.d).toUpperCase();
    const r = rules.find(x => x.t === comp.t && (!x.re || x.re.test(d)));
    return r ? { skey: r.skey, from: 'regla' } : { skey: '', from: 'falta' };
  }

  /* ---------- Preparar, verificar y escribir ---------- */
  // mode 'planta': coordenadas de planta (ew / cw / brw, calculadas por scene.js); 'original': las del PCF de origen.
  function prepare(line, mode, rules) {
    const useW = mode === 'planta';
    return line.comps.map(c => {
      const sk = skeyFor(c, rules);
      return {
        t: c.t, ty: c.ty, d: toAscii(c.d), spec: toAscii(c.spec || line.spec || ''), skey: sk.skey, skeyFrom: sk.from,
        // copias: fitPlant corre extremos y no tiene que tocar los datos de la maqueta
        e: ((useW ? c.ew : c.e) || []).map(p => p.slice()), c: (useW ? c.cw : c.c) || null, br: (useW ? c.brw : c.br) || null
      };
    });
  }

  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const finite = p => Array.isArray(p) && p.length >= 3 && p.slice(0, 3).every(Number.isFinite);

  /* ---------- Largo de las bridas según el catálogo de Plant 3D ----------
     En Plant 3D la brida slip-on va de la cara al punto donde termina el caño adentro de la brida (4,1 mm en los
     spools exportados por Plant), no de la cara al respaldo. Si el PCF trae la brida con todo su espesor, Plant la
     pone con su largo de catálogo, la cara queda corrida y la junta con la válvula no conecta. Acá la cara queda
     donde está, el otro extremo se acerca a la cara y el caño se alarga lo mismo (el caño entra en la brida).
     Las reglas están en src/data/pcf-skey.json → largoPlant. */
  function compilePlant(cfg) {
    return ((cfg && cfg.largoPlant && cfg.largoPlant.bridas) || [])
      .map(r => ({ skey: String(r.skey || '').toUpperCase(), mm: +r.mm }))
      .filter(r => r.skey && r.mm > 0);
  }
  function fitPlant(comps, rules) {
    const out = { n: 0, addMm: 0, skipped: [] };
    if (!rules || !rules.length) return out;
    const at = (p, i) => comps.filter((c, j) => j !== i && c.e.concat(c.br ? [c.br] : []).some(q => finite(q) && dist(p, q) < TOL));
    comps.forEach((f, i) => {
      if (f.t !== 'FLANGE' || f.e.length !== 2 || !f.e.every(finite)) return;
      const r = rules.find(x => x.skey === f.skey);
      if (!r) return;
      const L = dist(f.e[0], f.e[1]);
      if (L <= r.mm + TOL) return;                       // ya tiene el largo de Plant (spools exportados por Plant)
      const n = [at(f.e[0], i), at(f.e[1], i)];
      const isPipe = k => n[k].length === 1 && n[k][0].t === 'PIPE';
      const k = isPipe(1) && !isPipe(0) ? 1 : isPipe(0) && !isPipe(1) ? 0 : -1;   // extremo del lado del caño
      const skip = why => out.skipped.push({ d: f.d, why });
      if (k < 0) return skip(isPipe(0) ? 'tiene caño de los dos lados' : 'no va sobre un caño');
      const face = f.e[1 - k], back = f.e[k], pipe = n[k][0];
      const pk = pipe.e.findIndex(q => finite(q) && dist(q, back) < TOL);
      const far = pipe.e[1 - pk];
      if (pk < 0 || !finite(far)) return skip('caño sin extremos válidos');
      const u = [0, 1, 2].map(a => (back[a] - face[a]) / L);
      const lp = dist(back, far);
      if (lp < 1e-6 || [0, 1, 2].reduce((s, a) => s + u[a] * (far[a] - back[a]) / lp, 0) < 0.999) return skip('el caño no sigue el eje de la brida');
      const np = [0, 1, 2].map(a => face[a] + u[a] * r.mm);
      f.e[k] = np.concat([back[3]]);
      pipe.e[pk] = np.concat([pipe.e[pk][3]]);
      out.n++;
      out.addMm += L - r.mm;
    });
    return out;
  }
  const fmtBore = b => String(Math.round((+b || 0) * 1000) / 1000);

  /* ---------- Uniones entre líneas ----------
     Para «sumar lo conectado» y para la lista de uniones que hay que conectar a mano en Plant 3D (el PCF to Pipe
     solo une piezas del mismo archivo). Dos líneas se unen cuando, en el mismo sistema de coordenadas:
       · un extremo libre de una coincide con un extremo libre de la otra (junta de brida, socket, rosca), o
       · un extremo libre o el centro de un OLET cae sobre el eje de un caño de la otra (derivación sobre caño).
     En la maqueta, en coordenadas de planta, las uniones reales quedan a 0 mm y lo más cercano que no es unión
     está a más de 60 mm: alcanza con la tolerancia de siempre (TOL). */
  function segPoint(p, a, b) {
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2];
    if (!L2) return { d: dist(p, a), t: 0 };
    const t = ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / L2;
    const k = Math.max(0, Math.min(1, t));
    return { d: Math.hypot(p[0] - a[0] - ab[0] * k, p[1] - a[1] - ab[1] * k, p[2] - a[2] - ab[2] * k), t };
  }
  // lines: [{ id, comps }] · mode: el sistema común ('planta' en la maqueta) → { joints, adj: Map id → Map(id → n) }
  function connections(lines, mode) {
    const geo = lines.map(line => {
      const comps = prepare(line, mode, []);
      const ends = [];
      comps.forEach((c, i) => {
        c.e.forEach(p => { if (finite(p)) ends.push({ p, i }); });
        if (c.br && finite(c.br)) ends.push({ p: c.br, i });
      });
      const loose = ends.filter(a => !ends.some(b => b.i !== a.i && dist(a.p, b.p) < TOL));
      const olets = comps.map((c, i) => ({ c, i })).filter(x => x.c.t === 'OLET' && x.c.c && finite(x.c.c)).map(x => ({ p: x.c.c, i: x.i }));
      const pipes = comps.map((c, i) => ({ c, i })).filter(x => x.c.t === 'PIPE' && x.c.e.length >= 2 && finite(x.c.e[0]) && finite(x.c.e[1]));
      return { id: line.id, comps, loose, olets, pipes };
    });
    const joints = [], seen = new Set(), adj = new Map(lines.map(l => [l.id, new Map()]));
    const add = (A, ia, B, ib, kind, p) => {
      const key = [A.id < B.id ? A.id + '|' + B.id : B.id + '|' + A.id, Math.round(p[0]), Math.round(p[1]), Math.round(p[2])].join('|');
      if (seen.has(key)) return;
      seen.add(key);
      const ca = A.comps[ia], cb = B.comps[ib];
      joints.push({ a: A.id, b: B.id, kind, p: p.slice(0, 3).map(v => Math.round(v * 10) / 10), bore: +p[3] || 0, ta: ca.t, da: ca.d, tb: cb.t, db: cb.d });
      adj.get(A.id).set(B.id, (adj.get(A.id).get(B.id) || 0) + 1);
      adj.get(B.id).set(A.id, (adj.get(B.id).get(A.id) || 0) + 1);
    };
    geo.forEach((A, ai) => geo.forEach((B, bi) => {
      if (ai === bi) return;
      A.loose.forEach(x => {
        if (bi > ai) { const y = B.loose.find(q => dist(x.p, q.p) < TOL); if (y) return add(A, x.i, B, y.i, 'extremo', x.p); }
        const s = B.pipes.find(q => { const r = segPoint(x.p, q.c.e[0], q.c.e[1]); return r.d < TOL && r.t > 1e-3 && r.t < 1 - 1e-3; });
        if (s) add(A, x.i, B, s.i, 'sobre caño', x.p);
      });
      A.olets.forEach(x => {
        const s = B.pipes.find(q => segPoint(x.p, q.c.e[0], q.c.e[1]).d < TOL);
        if (s) add(A, x.i, B, s.i, 'olet', x.p.concat([B.comps[s.i].e[0][3]]));
      });
    }));
    return { joints, adj };
  }

  // Bocas abiertas: extremos de una línea que no tocan otra pieza de su línea ni otra línea (punta con punta o sobre el
  // eje de un caño). opt.gap (mm) es la luz que todavía cuenta como unión: los PCF de obra traen 1–2 mm de junta entre
  // la cara de la brida y la válvula. Cada boca dice a cuánto está la pieza más cercana de otra línea (near, nearMm),
  // para ver si está desalineada. Quedan límites de batería, boquillas, venteos, drenajes, instrumentos, tapones y lo
  // que de verdad falta conectar: la clasificación la hace quien llama.
  function openEnds(lines, mode, opt) {
    const gap = (opt && opt.gap) || TOL;
    const geo = lines.map(line => {
      const comps = prepare(line, mode, []);
      const ends = [];
      comps.forEach((c, i) => {
        c.e.forEach(p => { if (finite(p)) ends.push({ p, i }); });
        if (c.br && finite(c.br)) ends.push({ p: c.br, i });
      });
      const pipes = comps.map((c, i) => ({ c, i })).filter(x => x.c.t === 'PIPE' && x.c.e.length >= 2 && finite(x.c.e[0]) && finite(x.c.e[1]));
      // piezas ya unidas entre sí (extremos a menos de TOL): la luz de junta no se cuenta contra ellas. Si no, la cara
      // libre de una brida slip-on quedaría «unida» a la punta de su propio caño, que está 4,1 mm adentro de la brida.
      const nb = comps.map(() => new Set());
      ends.forEach(a => ends.forEach(b => { if (a.i !== b.i && dist(a.p, b.p) < TOL) nb[a.i].add(b.i); }));
      return { id: line.id, comps, ends, pipes, nb };
    });
    const out = [];
    geo.forEach((A, ai) => A.ends.forEach(x => {
      if (A.ends.some(b => b.i !== x.i && dist(x.p, b.p) < (A.nb[x.i].has(b.i) ? TOL : gap))) return;
      let near = null, nearMm = Infinity;
      geo.forEach((B, bi) => {
        if (bi === ai) return;
        B.ends.forEach(q => { const d = dist(x.p, q.p); if (d < nearMm) { nearMm = d; near = B.id; } });
        B.pipes.forEach(q => { const r = segPoint(x.p, q.c.e[0], q.c.e[1]); if (r.t > 1e-3 && r.t < 1 - 1e-3 && r.d < nearMm) { nearMm = r.d; near = B.id; } });
      });
      if (nearMm < gap) return;
      const c = A.comps[x.i];
      out.push({ id: A.id, i: x.i, t: c.t, d: c.d, p: x.p.slice(0, 3).map(v => Math.round(v * 10) / 10), bore: +x.p[3] || 0,
        near, nearMm: Number.isFinite(nearMm) ? Math.round(nearMm * 10) / 10 : null });
    }));
    return out;
  }

  /* ---------- Mapa de uniones ----------
     Cuenta juntas: cada encuentro de dos piezas es una junta, dentro de la línea o entre líneas (empalmes de campo).
     El tipo sale de cómo termina cada pieza en ese extremo (SKEY, spec y descripción):
       BR bridada · BW a tope · SW socket · SO brida slip-on (1 junta, 2 cordones) · PE pegada (CPVC) · RO roscada ·
       DE derivación soldada sobre el caño (sockolet, stub-in o un extremo que llega al medio de otro caño).
     Una cara de brida a menos de opt.gap de la cara de enfrente (la junta) cuenta como bridada. Lo que no encuentra
     pieza de enfrente (boquillas de equipos, límites de batería) no cuenta: eso lo muestra Bocas abiertas. */
  const JT = ['BW', 'SW', 'SO', 'DE', 'PE', 'RO', 'BR'];
  const plastOf = c => /CPVC|PVC|PVDF|\bPP\b/i.test(c.spec + ' ' + c.d);
  function endType(c, k, other) {
    const sk = (c.skey || '').toUpperCase(), suf = sk.slice(2), pl = plastOf(c);
    const sock = () => pl ? 'PE' : 'SW';
    if (c.t === 'PIPE') return '';
    if (c.t === 'OLET') return k === 'br' ? (suf === 'SW' ? sock() : suf === 'SC' ? 'RO' : 'X') : 'DE';
    if (c.t === 'FLANGE') {
      if (k === c.face) return 'BR';
      return sk === 'FLWN' ? 'BW' : sk === 'FLSO' ? 'SO' : sk === 'FLSI' ? sock() : suf === 'SC' ? 'RO' : 'BW';
    }
    if (c.t === 'VALVE') return !sk || suf === 'FL' ? 'BR' : suf === 'SC' ? 'RO' : suf === 'SW' ? sock() : suf === 'BW' ? 'BW' : 'BR';
    if (c.t === 'INSTRUMENT') return /WAFER|BRIDA|FLANG|\bRF\b/i.test(c.d) ? 'BR' : 'RO';
    if (c.t === 'UNION' || c.t === 'PLUG') return 'RO';
    // adaptador CPVC rosca-socket: pegado del lado del caño, roscado del otro
    if (pl && suf === 'SC' && c.t === 'COUPLING') return other && other.t === 'PIPE' ? 'PE' : 'RO';
    if (suf === 'SC') return 'RO';
    if (suf === 'SW') return sock();
    if (suf === 'BW') return 'BW';
    return pl ? 'PE' : 'BW';
  }
  function jointType(a, ka, b, kb) {
    const x = endType(a, ka, b), y = endType(b, kb, a);
    if (x === 'X' || y === 'X') return '';            // stub-in: la soldadura ya se contó sobre el caño principal
    for (const t of ['BR', 'DE', 'PE', 'RO', 'SO', 'SW', 'BW']) if (x === t || y === t) return t;
    return plastOf(a) || plastOf(b) ? 'PE' : 'BW';     // caño contra caño
  }
  function jointMap(lines, mode, opt) {
    const gap = (opt && opt.gap) || TOL, rules = (opt && opt.rules) || [];
    const comps = [], ends = [], pipes = [];
    lines.forEach(line => prepare(line, mode, rules).forEach(c => {
      const gi = comps.length;
      c.line = line.id; comps.push(c);
      c.e.forEach((p, k) => { if (finite(p)) ends.push({ p, ci: gi, k }); });
      if (c.br && finite(c.br)) ends.push({ p: c.br, ci: gi, k: 'br' });
      if (c.t === 'PIPE' && c.e.length >= 2 && finite(c.e[0]) && finite(c.e[1])) pipes.push(gi);
    }));
    // grilla de 10 mm para no comparar todos contra todos
    const cell = p => [0, 1, 2].map(a => Math.floor(p[a] / 10));
    const grid = new Map();
    ends.forEach((x, i) => { const k = cell(x.p).join(','); (grid.get(k) || grid.set(k, []).get(k)).push(i); });
    const around = (p, r) => {
      const c0 = cell(p), n = Math.ceil(r / 10), out = [];
      for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) for (let d = -n; d <= n; d++) {
        const L = grid.get([c0[0] + a, c0[1] + b, c0[2] + d].join(',')); if (L) out.push(...L);
      }
      return out;
    };
    // eje de la junta (hacia el caño; en una derivación, hacia el ramal) y diámetro del cordón: para dibujarla
    const ejeDe = (x, t) => {
      const c = comps[x.ci]; let d = null, b = 0;
      if (x.k === undefined) { if (c.t !== 'OLET' || !c.br || !c.c) return null; d = c.br.map((v, i) => v - c.c[i]); b = c.br[3]; }
      else if (x.k === 'br') { if (!c.c) return null; d = c.br.map((v, i) => v - c.c[i]); b = c.br[3]; }
      else { const o = c.e[x.k ? 0 : 1] || c.c; if (!o) return null; d = o.map((v, i) => v - c.e[x.k][i]); b = c.e[x.k][3]; }
      const L = Math.hypot(d[0], d[1], d[2]);
      return L > 0.01 ? { ax: d.slice(0, 3).map(v => v / L), b: +b || 0, cano: c.t === 'PIPE' } : null;
    };
    const mate = ends.map(() => -1), joints = [];
    const push = (a, b, t, p, bore, kind) => {
      if (!t) return;
      const A = comps[a.ci], B = comps[b.ci];
      const ej = [ejeDe(a), t === 'DE' ? null : ejeDe(b)].filter(Boolean).sort((u, v) => v.cano - u.cano)[0];
      joints.push({ t, kind, a: A.line, b: B.line, ta: A.t, da: A.d, tb: B.t, db: B.d, bore: +bore || 0,
        ax: ej ? ej.ax : null, rb: t === 'DE' && ej ? ej.b : 0,
        p: p.slice(0, 3).map(v => Math.round(v * 10) / 10) });
    };
    // cara de cada brida: el extremo que no toca un caño ni un accesorio soldado; si los dos tocan, el primero
    comps.forEach((c, gi) => {
      if (c.t !== 'FLANGE') return;
      const touches = k => around(c.e[k], TOL).some(j => ends[j].ci !== gi && dist(ends[j].p, c.e[k]) < TOL && !/FLANGE|VALVE|INSTRUMENT/.test(comps[ends[j].ci].t));
      c.face = c.e.length >= 2 && touches(0) && !touches(1) ? 1 : 0;
    });
    // 1) extremos que coinciden (a menos de TOL): cada pieza que se suma al nudo es una junta más
    ends.forEach((x, i) => {
      if (mate[i] >= 0) return;
      const grp = [i];
      around(x.p, TOL).forEach(j => { if (j !== i && mate[j] < 0 && dist(x.p, ends[j].p) < TOL && !grp.some(g => ends[g].ci === ends[j].ci)) grp.push(j); });
      if (grp.length < 2) return;
      grp.forEach(g => { mate[g] = i; });
      for (let n = 1; n < grp.length; n++) {
        const a = ends[grp[n - 1]], b = ends[grp[n]];
        push(a, b, jointType(comps[a.ci], a.k, comps[b.ci], b.k), x.p, x.p[3] || b.p[3], comps[a.ci].line === comps[b.ci].line ? 'línea' : 'empalme');
      }
    });
    // 2) caras con luz de junta: extremos sueltos a menos de gap, el más cercano primero
    const cand = [];
    ends.forEach((x, i) => {
      if (mate[i] >= 0) return;
      around(x.p, gap).forEach(j => {
        if (j <= i || mate[j] >= 0 || ends[j].ci === x.ci) return;
        const d = dist(x.p, ends[j].p); if (d < gap) cand.push({ i, j, d });
      });
    });
    cand.sort((u, v) => u.d - v.d).forEach(({ i, j }) => {
      if (mate[i] >= 0 || mate[j] >= 0) return;
      const a = ends[i], b = ends[j], t = jointType(comps[a.ci], a.k, comps[b.ci], b.k);
      if (t !== 'BR') return;                           // solo las caras bridadas se separan por la junta
      mate[i] = mate[j] = i;
      push(a, b, t, a.p, a.p[3] || b.p[3], comps[a.ci].line === comps[b.ci].line ? 'línea' : 'empalme');
    });
    // 3) derivaciones: olet apoyado sobre un caño, o extremo suelto que llega al medio de otro caño
    const onPipe = (p, self) => pipes.find(pi => pi !== self && (r => r.d < TOL && r.t > 1e-3 && r.t < 1 - 1e-3)(segPoint(p, comps[pi].e[0], comps[pi].e[1])));
    comps.forEach((c, gi) => {
      if (c.t !== 'OLET' || !c.c || !finite(c.c)) return;
      const pi = pipes.find(pj => segPoint(c.c, comps[pj].e[0], comps[pj].e[1]).d < TOL);
      if (pi == null) return;
      push({ ci: gi }, { ci: pi }, 'DE', c.c, comps[pi].e[0][3], c.line === comps[pi].line ? 'línea' : 'empalme');
    });
    ends.forEach((x, i) => {
      if (mate[i] >= 0 || comps[x.ci].t === 'OLET') return;
      const pi = onPipe(x.p, x.ci);
      if (pi == null) return;
      mate[i] = i;
      push(x, { ci: pi }, 'DE', x.p, comps[pi].e[0][3], comps[x.ci].line === comps[pi].line ? 'línea' : 'empalme');
    });
    return joints;
  }

  /* ---------- Red de cañerías ----------
     Para saber hasta dónde llega un producto según qué válvulas están abiertas. Cada pieza es un nudo; una válvula son
     dos (uno por lado) unidos por una compuerta que decide quien llama. Se unen: extremos que coinciden, caras con la
     luz de la junta (opt.gap), olets apoyados sobre un caño y extremos que llegan al medio de otro caño.
     Devuelve { comps: [{ id, i, t, d, bore, p, gate, e, c, br }], n, node(ci, lado), of: nudo → pieza, links: [[nudo, nudo]], gates: [ci] }. */
  function network(lines, mode, opt) {
    const gap = (opt && opt.gap) || TOL;
    const comps = [], ends = [], pipes = [], first = [], of = [], links = [], gates = [];
    lines.forEach(line => prepare(line, mode, []).forEach((c, i) => {
      const ci = comps.length, gate = c.t === 'VALVE' && c.e.length >= 2;
      first.push(of.length); of.push(ci); if (gate) { of.push(ci); gates.push(ci); }
      const pts = c.e.filter(finite), q = c.c && finite(c.c) ? c.c : pts.length ? [0, 1, 2].map(k => pts.reduce((s, p) => s + p[k], 0) / pts.length) : null;
      comps.push({ id: line.id, i, t: c.t, d: c.d, bore: (pts[0] && +pts[0][3]) || (c.br && +c.br[3]) || 0, p: q ? q.slice(0, 3) : null, gate, e: c.e.slice(), c: c.c, br: c.br });
      c.e.forEach((p, k) => { if (finite(p)) ends.push({ p, ci, k }); });
      if (c.br && finite(c.br)) ends.push({ p: c.br, ci, k: 'br' });
      if (c.t === 'PIPE' && pts.length >= 2) pipes.push(ci);
    }));
    const node = (ci, k) => first[ci] + (comps[ci].gate && k === 1 ? 1 : 0);
    const used = ends.map(() => false), seen = new Set();
    const link = (a, b) => { const k = a < b ? a + ',' + b : b + ',' + a; if (a !== b && !seen.has(k)) { seen.add(k); links.push([a, b]); } };
    const near = new Set();                       // piezas ya unidas: la luz de junta no se cuenta entre ellas
    ends.forEach((x, i) => { for (let j = i + 1; j < ends.length; j++) {
      const y = ends[j];
      if (y.ci !== x.ci && dist(x.p, y.p) < TOL) { link(node(x.ci, x.k), node(y.ci, y.k)); used[i] = used[j] = true; near.add(x.ci + ',' + y.ci); near.add(y.ci + ',' + x.ci); }
    } });
    ends.forEach((x, i) => { if (!used[i]) ends.forEach((y, j) => {
      if (!used[j] && y.ci !== x.ci && !near.has(x.ci + ',' + y.ci) && dist(x.p, y.p) < gap) link(node(x.ci, x.k), node(y.ci, y.k));
    }); });
    const onPipe = (p, self, inner) => pipes.filter(pi => pi !== self && (r => r.d < TOL && (!inner || (r.t > 1e-3 && r.t < 1 - 1e-3)))(segPoint(p, comps[pi].e[0], comps[pi].e[1])));
    comps.forEach((c, ci) => { if (c.t === 'OLET' && c.c && finite(c.c)) onPipe(c.c, ci, false).slice(0, 1).forEach(pi => link(node(ci), node(pi))); });
    ends.forEach((x, i) => { if (!used[i] && comps[x.ci].t !== 'OLET') onPipe(x.p, x.ci, true).slice(0, 1).forEach(pi => link(node(x.ci, x.k), node(pi))); });
    return { comps, n: of.length, node, of, links, gates };
  }

  function validate(comps) {
    const errors = [], warnings = [];
    const byType = {}, pipeMm = {}, skeyCount = { pcf: 0, regla: 0, falta: 0 }, missingSkey = {};
    const shortPipes = [], ends = [];
    if (!comps.length) errors.push('La línea no tiene piezas.');
    comps.forEach((c, i) => {
      byType[c.t] = (byType[c.t] || 0) + 1;
      const pts = c.e.concat(c.c ? [c.c] : [], c.br ? [c.br] : []);
      if (pts.some(p => !finite(p))) errors.push(`${c.t} «${c.d}»: tiene coordenadas inválidas.`);
      if (c.t === 'OLET') { if (!c.c || !c.br) errors.push(`OLET «${c.d}»: le falta el punto central o la derivación.`); }
      else if (!c.e.length) errors.push(`${c.t} «${c.d}»: no tiene extremos.`);
      if (c.skeyFrom in skeyCount) skeyCount[c.skeyFrom]++;
      if (c.skeyFrom === 'falta') missingSkey[c.t] = (missingSkey[c.t] || 0) + 1;
      if (c.t === 'PIPE' && c.e.length >= 2 && finite(c.e[0]) && finite(c.e[1])) {
        const L = dist(c.e[0], c.e[1]), b = fmtBore(c.e[0][3]);
        pipeMm[b] = (pipeMm[b] || 0) + L;
        if (L < PIPE_MIN) shortPipes.push({ d: c.d, L });
      }
      c.e.forEach(p => { if (finite(p)) ends.push({ p, i }); });
      if (c.br && finite(c.br)) ends.push({ p: c.br, i });
    });
    // Extremo libre: no coincide con ningún extremo de OTRA pieza. Deben quedar solo los límites de la línea,
    // las boquillas, los instrumentos, los venteos y los tapones.
    const loose = ends.filter(a => !ends.some(b => b.i !== a.i && dist(a.p, b.p) < TOL))
      .map(a => ({ t: comps[a.i].t, d: comps[a.i].d, p: a.p.slice(0, 3) }));
    if (shortPipes.length) warnings.push(`${shortPipes.length} caño(s) de menos de ${PIPE_MIN} mm.`);
    const nMiss = Object.values(missingSkey).reduce((s, n) => s + n, 0);
    if (nMiss) warnings.push(`${nMiss} pieza(s) sin SKEY (${Object.entries(missingSkey).map(([t, n]) => `${n} ${t}`).join(', ')}): Plant 3D puede no reconocerlas. Se completan en src/data/pcf-skey.json.`);
    const noSpec = comps.filter(c => !c.spec).length;
    if (noSpec) warnings.push(`${noSpec} pieza(s) sin PIPING-SPEC.`);
    return { errors, warnings, stats: { byType, pipeMm, skeyCount, missingSkey, loose, shortPipes } };
  }

  const num = v => { let r = Math.round(v * 10000) / 10000; if (Object.is(r, -0)) r = 0; return r.toFixed(4); };
  const pt = (p, bore) => `${num(p[0])} ${num(p[1])} ${num(p[2])}` + (bore ? ` ${num(p[3] || 0)}` : '');

  function writePcf(ref, spec, comps) {
    const L = [
      'ISOGEN-FILES ISOGEN.FLS',
      'UNITS-BORE INCH',
      'UNITS-CO-ORDS MM',
      'UNITS-WEIGHT KGS',
      'UNITS-BOLT-DIA MM',
      'UNITS-BOLT-LENGTH MM',
      `PIPELINE-REFERENCE ${toAscii(ref)}`
    ];
    if (spec) L.push(`    PIPING-SPEC ${spec}`);
    comps.forEach(c => {
      L.push(c.ty || c.t);   // una variante (FLANGE-BLIND, BEND…) sale con el nombre que traía
      c.e.forEach(p => L.push(`    END-POINT ${pt(p, true)}`));
      if (c.c) L.push(`    CENTRE-POINT ${pt(c.c, false)}`);
      if (c.br) L.push(`    BRANCH1-POINT ${pt(c.br, true)}`);
      if (c.skey) L.push(`    SKEY ${c.skey}`);
      if (c.d) L.push(`    ITEM-DESCRIPTION ${c.d}`);
      // Plant 3D toma el spec de cada pieza, no el de la cabecera: sin esta línea los caños entran como
      // placeholder y cada junta bridada suma un P3dConnector placeholder (probado en Plant 3D, 19/12/2026).
      const s = c.spec || spec;
      if (s) L.push(`    PIPING-SPEC ${s}`);
    });
    return L.join('\r\n') + '\r\n';
  }

  /* ---------- Lectura de PCF (previsualizador de la maqueta y prueba de ida y vuelta) ----------
     Mismas reglas que scripts/import_pcf.py: devuelve las piezas en el formato de obra-spools.json
     ({ t, e: [[x,y,z,bore]...], c, b: [x,y,z,bore], desc, skey, spec }) y cuenta lo que no pudo leer
     (tipos de pieza desconocidos o piezas sin geometría) para avisarlo en vez de perderlo sin decir nada. */
  const PARSE_TYPES = new Set(['PIPE', 'ELBOW', 'FLANGE', 'TEE', 'VALVE', 'REDUCER-CONCENTRIC', 'REDUCER-ECCENTRIC',
    'CAP', 'COUPLING', 'OLET', 'INSTRUMENT', 'UNION', 'PLUG']);
  const PARSE_SKIP = new Set(['GASKET', 'BOLT', 'WELD', 'SUPPORT']);
  const GEOM_KW = new Set(['END-POINT', 'CENTRE-POINT', 'BRANCH1-POINT']);
  // Unidades del archivo (líneas UNITS-CO-ORDS y UNITS-BORE de la cabecera). Lo leído queda siempre en mm (coordenadas)
  // y pulgadas (diámetro), como obra-spools.json. Un diámetro en mm se pasa a la pulgada nominal (DN 50 → 2").
  const CO_UNITS = { MM: 1, INCH: 25.4, INCHES: 25.4, IN: 25.4, M: 1000, METRE: 1000, METER: 1000, METRES: 1000, METERS: 1000 };
  const DN_INCH = { 6: 0.125, 8: 0.25, 10: 0.375, 15: 0.5, 20: 0.75, 25: 1, 32: 1.25, 40: 1.5, 50: 2, 65: 2.5, 80: 3, 90: 3.5, 100: 4, 125: 5, 150: 6, 200: 8, 250: 10, 300: 12, 350: 14, 400: 16, 450: 18, 500: 20, 600: 24 };
  const boreMM = v => DN_INCH[Math.round(v)] !== undefined && Math.abs(v - Math.round(v)) < 1e-6 ? DN_INCH[Math.round(v)] : Math.round(v / 25.4 * 1e6) / 1e6;
  // opt.alias: { 'FLANGE-BLIND': 'FLANGE', … } variantes que se leen como otro tipo (queda el nombre del archivo en ty)
  function parse(text, opt) {
    const alias = (opt && opt.alias) || {};
    let ref = '', spec = '', cur = null, unknown = null;
    const comps = [], skipped = {}, warnings = [], units = { coords: 'MM', bore: 'INCH' };
    let kc = 1, boreIn = v => v;
    const pt = (n, k) => n.slice(0, k).map((v, i) => i < 3 ? v * kc : boreIn(v));
    const count = k => { skipped[k] = (skipped[k] || 0) + 1; };
    const flush = () => {
      if (cur && !PARSE_SKIP.has(cur.t)) {
        // Las OLET no tienen extremos: se definen por el punto central (sobre el caño principal) y la derivación
        if (cur.e.length || (cur.c && cur.b)) comps.push(cur); else count(`${cur.t} (sin geometría)`);
      }
      cur = null;
    };
    String(text || '').split(/\r?\n/).forEach(raw => {
      if (!raw.trim()) return;
      const line = raw.trim(), parts = line.split(/\s+/), kw = parts[0].toUpperCase();
      const rest = line.slice(parts[0].length).trim();
      if (!/^\s/.test(raw)) {
        unknown = null;
        if (kw === 'UNITS-CO-ORDS' || kw === 'UNITS-BORE') {
          const u = (parts[1] || '').toUpperCase();
          if (kw === 'UNITS-CO-ORDS' && CO_UNITS[u]) { kc = CO_UNITS[u]; units.coords = u; }
          else if (kw === 'UNITS-BORE' && (u === 'INCH' || u === 'INCHES' || u === 'IN')) { boreIn = v => v; units.bore = 'INCH'; }
          else if (kw === 'UNITS-BORE' && u === 'MM') { boreIn = boreMM; units.bore = 'MM'; }
          else warnings.push(`${kw} ${parts[1] || '(vacía)'}: unidad que no se reconoce, se lee como ${kw === 'UNITS-BORE' ? 'pulgadas' : 'mm'}.`);
        }
        else if (kw === 'PIPELINE-REFERENCE') { flush(); if (!ref) ref = rest; }
        else if (kw === 'PIPING-SPEC') { if (!spec) spec = rest; }
        else if (PARSE_TYPES.has(kw) || PARSE_SKIP.has(kw)) { flush(); cur = { t: kw, e: [], c: null, b: null, desc: '', skey: '', spec }; }
        else if (alias[kw]) { flush(); cur = { t: alias[kw], ty: kw, e: [], c: null, b: null, desc: '', skey: '', spec }; }
        else { flush(); unknown = kw; }
        return;
      }
      if (kw === 'PIPING-SPEC') { if (cur) cur.spec = rest; else if (!spec) spec = rest; return; }
      if (!cur) {
        // Un bloque desconocido con puntos es una pieza que no se reconoce (las cabeceras no tienen puntos)
        if (unknown && GEOM_KW.has(kw)) { count(unknown); unknown = null; }
        return;
      }
      const nums = parts.slice(1).map(Number);
      if (kw === 'END-POINT' && nums.length >= 4) cur.e.push(pt(nums, 4));
      else if (kw === 'CENTRE-POINT' && nums.length >= 3) cur.c = pt(nums, 3);
      else if (kw === 'BRANCH1-POINT' && nums.length >= 4) cur.b = pt(nums, 4);
      else if (kw === 'SKEY' && parts[1]) cur.skey = parts[1];
      else if (kw === 'ITEM-DESCRIPTION' || kw === 'DESCRIPTION') cur.desc = rest;
    });
    flush();
    return { ref, spec, comps, skipped, units, warnings };
  }

  const safeName = s => toAscii(s).replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^[._]+|[._]+$/g, '');

  // line: { id, spec, comps } · opts: { mode: 'planta' | 'original', skeyCfg, date: 'AAAA-MM-DD' }
  function exportLine(line, opts) {
    const o = opts || {};
    const mode = o.mode === 'original' ? 'original' : 'planta';
    const { rules, bad } = compileRules(o.skeyCfg);
    const comps = prepare(line, mode, rules);
    const fit = fitPlant(comps, compilePlant(o.skeyCfg));
    const report = validate(comps);
    report.stats.plantFit = fit;
    if (fit.skipped.length) {
      const why = [...new Set(fit.skipped.map(s => s.why))].join('; ');
      report.warnings.push(`${fit.skipped.length} brida(s) quedan con su espesor completo porque ${why} (${fit.skipped[0].d || 'sin descripción'}${fit.skipped.length > 1 ? '…' : ''}): Plant 3D puede dejar desconectada esa junta.`);
    }
    bad.forEach(b => report.warnings.push(`Regla de SKEY inválida en pcf-skey.json: ${b}.`));
    // Un solo PCF por línea aunque cambie de spec: Plant 3D conecta el cambio de spec solo entre piezas del mismo
    // archivo (probado en Plant 3D, 19/12/2026). Cada pieza lleva su PIPING-SPEC; en la cabecera va el más usado.
    const count = {};
    comps.forEach(c => { count[c.spec] = (count[c.spec] || 0) + 1; });
    const specs = Object.keys(count).sort((a, b) => count[b] - count[a]);
    const head = specs.find(sp => sp) || '';
    if (specs.length > 1) report.warnings.push(`La línea tiene ${specs.length} specs (${specs.map(s => s || 'sin spec').join(', ')}): va en un solo PCF y cada pieza lleva su spec, así Plant 3D conecta el cambio de spec.`);
    const date = o.date || new Date().toISOString().slice(0, 10);
    const files = [{
      spec: head,
      specs,
      n: comps.length,
      name: `${safeName(line.id)}_${specs.map(safeName).filter(Boolean).join('_') || 'SIN-SPEC'}_${mode}_${date}.pcf`,
      text: writePcf(line.id, head, comps)
    }];
    return { mode, files, report, comps };
  }

  /* ---------- Varias líneas a la vez (fase 2) ----------
     Exporta cada línea por separado (un PCF por línea, con su número de línea) y arma el resumen del conjunto.
     Las líneas con errores quedan afuera de la descarga y se informan. */
  // Varias líneas juntas. opts además de los de exportLine:
  //   joints: uniones de connections() (en coordenadas de planta) · avance: { id: 'Montado' } ·
  //   filtro: { tag: 'pendientes', label: 'solo pendientes (para fabricar)' } si se eligió por avance
  function exportSet(lines, opts) {
    const o = opts || {};
    const mode = o.mode === 'original' ? 'original' : 'planta';
    const date = o.date || new Date().toISOString().slice(0, 10);
    const av = o.avance || {};
    const items = lines.map(line => ({ id: line.id, title: line.title || '', avance: av[line.id] || '', exp: exportLine(line, Object.assign({}, o, { mode, date })) }));
    const ok = items.filter(it => !it.exp.report.errors.length), bad = items.filter(it => it.exp.report.errors.length);
    const inSet = new Set(ok.map(it => it.id));
    const joints = (o.joints || []).filter(j => inSet.has(j.a) || inSet.has(j.b));
    const inner = joints.filter(j => inSet.has(j.a) && inSet.has(j.b));
    const tot = { lines: items.length, pieces: 0, pipeMm: {}, skey: { pcf: 0, regla: 0, falta: 0 }, loose: 0, warnings: 0, plantFit: 0, joints: inner.length };
    ok.forEach(({ exp }) => {
      const S = exp.report.stats;
      tot.pieces += exp.comps.length;
      Object.entries(S.pipeMm).forEach(([b, mm]) => { tot.pipeMm[b] = (tot.pipeMm[b] || 0) + mm; });
      Object.keys(tot.skey).forEach(k => { tot.skey[k] += S.skeyCount[k] || 0; });
      tot.loose += S.loose.length;
      tot.warnings += exp.report.warnings.length;
      tot.plantFit += (S.plantFit && S.plantFit.n) || 0;
    });
    const files = [];
    ok.forEach(({ exp }) => exp.files.forEach(f => files.push(f)));
    const tag = o.filtro && o.filtro.tag ? safeName(o.filtro.tag) + '_' : '';
    const zipName = `PCF_${ok.length}_lineas_${tag}${mode}_${date}.zip`;
    const s = { mode, date, items, ok, bad, tot, files, zipName, joints, inner, filtro: o.filtro || null };
    s.control = controlText(s);
    return s;
  }

  // control.txt dentro del ZIP: qué archivos van, con el control de cada línea y las uniones a conectar en Plant 3D
  // (solo ASCII, como los PCF)
  const KIND_TXT = { extremo: '', 'sobre caño': ' (derivacion sobre el cano)', olet: ' (olet sobre el cano)' };
  function controlText(s) {
    const inSet = new Set(s.ok.map(it => it.id));
    const L = [
      'Exportacion PCF desde la maqueta 3D',
      `Fecha: ${s.date}`,
      `Coordenadas: ${s.mode === 'planta' ? 'de planta (mm, Z arriba, origen de la maqueta)' : 'originales del PCF de cada linea'}`
    ];
    if (s.filtro) L.push(`Filtro de avance: ${s.filtro.label || s.filtro.tag}`);
    L.push(
      `Lineas: ${s.ok.length}${s.bad.length ? ` (${s.bad.length} afuera por errores)` : ''} - piezas: ${s.tot.pieces}`,
      `Cano: ${Object.entries(s.tot.pipeMm).sort((a, b) => +b[0] - +a[0]).map(([b, mm]) => `${b}" ${(mm / 1000).toFixed(2)} m`).join(', ') || '-'}`,
      `SKEY: ${s.tot.skey.pcf} del PCF original, ${s.tot.skey.regla} deducidos por regla, ${s.tot.skey.falta} sin SKEY`,
      'Las uniones entre lineas distintas quedan abiertas al importar en Plant 3D: se conectan en el modelo (lista al final).',
      ''
    );
    s.ok.forEach(({ id, title, avance, exp }) => {
      const S = exp.report.stats;
      L.push(`${exp.files.map(f => f.name).join(', ')}`);
      L.push(`  ${id}${title ? ' - ' + title : ''}: ${exp.comps.length} piezas, ${S.loose.length} extremos libres${avance ? `, avance: ${avance}` : ''}`);
      const nb = new Map();
      s.joints.forEach(j => { if (j.a === id || j.b === id) { const k = j.a === id ? j.b : j.a; nb.set(k, (nb.get(k) || 0) + 1); } });
      if (nb.size) L.push(`  Se une con: ${[...nb].map(([k, n]) => `${k}${n > 1 ? ` (${n} uniones)` : ''}${inSet.has(k) ? '' : ' [no va en este ZIP]'}`).join(', ')}`);
      exp.report.warnings.forEach(w => L.push(`  Aviso: ${w}`));
      L.push('');
    });
    s.bad.forEach(({ id, exp }) => L.push(`AFUERA ${id}: ${exp.report.errors.join(' | ')}`));
    if (s.inner.length) {
      if (s.bad.length) L.push('');
      L.push(`Uniones entre lineas de este ZIP (${s.inner.length}): conectarlas en Plant 3D despues de importar`);
      s.inner.forEach(j => L.push(`  ${j.a} <-> ${j.b}: ${j.ta} / ${j.tb} ${fmtBore(j.bore)}"${KIND_TXT[j.kind] || ''}` +
        (s.mode === 'planta' ? ` en X ${j.p[0].toFixed(1)} Y ${j.p[1].toFixed(1)} Z ${j.p[2].toFixed(1)}` : '')));
    }
    // toAscii junta los espacios: la sangría se pone aparte
    return L.map(l => { const m = /^( *)(.*)$/.exec(l); return m[1] + toAscii(m[2]); }).join('\r\n') + '\r\n';
  }

  /* ---------- ZIP sin compresión ----------
     Para bajar varios PCF juntos: los celulares bloquean varias descargas seguidas. Formato ZIP «stored» (sin
     compresión), armado acá mismo para que la maqueta siga funcionando sin conexión. */
  let CRC_T = null;
  function crc32(bytes) {
    if (!CRC_T) {
      CRC_T = new Uint32Array(256);
      for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC_T[n] = c >>> 0; }
    }
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) c = CRC_T[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  const asciiBytes = s => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) { const k = s.charCodeAt(i); b[i] = k < 128 ? k : 63; } return b; };
  // files: [{ name, text }] · when: Date (fecha y hora de los archivos) → Uint8Array con el .zip
  function zip(files, when) {
    const d = when instanceof Date && !isNaN(when.getTime()) ? when : new Date();
    const dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const dosDate = ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const used = new Set(), parts = [], central = [];
    let offset = 0;
    files.forEach(f => {
      const base = safeName(f.name) || 'archivo';
      let name = base, n = 2;
      while (used.has(name.toLowerCase())) { name = base.replace(/(\.[^.]*)?$/, m => `_${n}${m}`); n++; }
      used.add(name.toLowerCase());
      const nb = asciiBytes(name), data = f.bytes instanceof Uint8Array ? f.bytes : asciiBytes(String(f.text || '')), crc = crc32(data);
      const lh = new DataView(new ArrayBuffer(30));
      [[0, 0x04034b50, 4], [4, 20, 2], [6, 0, 2], [8, 0, 2], [10, dosTime, 2], [12, dosDate, 2], [14, crc, 4], [18, data.length, 4], [22, data.length, 4], [26, nb.length, 2], [28, 0, 2]]
        .forEach(([at, v, sz]) => sz === 4 ? lh.setUint32(at, v >>> 0, true) : lh.setUint16(at, v, true));
      const ch = new DataView(new ArrayBuffer(46));
      [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0, 2], [10, 0, 2], [12, dosTime, 2], [14, dosDate, 2], [16, crc, 4], [20, data.length, 4], [24, data.length, 4],
        [28, nb.length, 2], [30, 0, 2], [32, 0, 2], [34, 0, 2], [36, 0, 2], [38, 0, 4], [42, offset, 4]]
        .forEach(([at, v, sz]) => sz === 4 ? ch.setUint32(at, v >>> 0, true) : ch.setUint16(at, v, true));
      parts.push(new Uint8Array(lh.buffer), nb, data);
      central.push(new Uint8Array(ch.buffer), nb);
      offset += 30 + nb.length + data.length;
    });
    const cdSize = central.reduce((s, b) => s + b.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    [[0, 0x06054b50, 4], [4, 0, 2], [6, 0, 2], [8, files.length, 2], [10, files.length, 2], [12, cdSize, 4], [16, offset, 4], [20, 0, 2]]
      .forEach(([at, v, sz]) => sz === 4 ? end.setUint32(at, v >>> 0, true) : end.setUint16(at, v, true));
    const all = parts.concat(central, [new Uint8Array(end.buffer)]);
    const out = new Uint8Array(all.reduce((s, b) => s + b.length, 0));
    let p = 0;
    all.forEach(b => { out.set(b, p); p += b.length; });
    return out;
  }

  const api = { TOL, PIPE_MIN, toAscii, fromSkid, fromSpool, compileRules, skeyFor, prepare, compilePlant, fitPlant, validate, connections, openEnds, jointMap, network, JT, writePcf, exportLine, exportSet, zip, crc32, parse };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.MaquetaPCF = api;
})();
