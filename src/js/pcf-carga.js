// pcf-carga.js — Cargar cañerías desde archivos PCF: leer, reconocer a qué línea corresponden, controlar dónde caen y
// compararlas con lo que ya está en la maqueta. Funciones puras, sin DOM: las usan scene/25-pcf-cargados.js (dibujar),
// ui/58-cargar-pcf.js (panel) y scripts/test_pcf_carga.js (prueba).
//
// Una cañería cargada: { id, reemplaza, ref, archivo, fecha (ISO), area, spec, comps } con las piezas en el formato de
// obra-spools.json ({ t, e: [[x,y,z,bore]...], c, b, desc, skey, spec }) y SIEMPRE en coordenadas de planta (mm).
(function () {
  'use strict';
  const PCF = typeof module !== 'undefined' && module.exports ? require('./pcf-export.js') : window.MaquetaPCF;
  const TOL = PCF.TOL, GAP = 6;                 // GAP: la luz de la junta entre dos caras, como en Bocas abiertas
  // Variantes de nombre que escriben Hro-plant-3d y Plant 3D: se dibujan como su tipo base y conservan el nombre al exportar
  const ALIAS = { 'PIPE-FIXED': 'PIPE', BEND: 'ELBOW', ELBOLET: 'OLET', 'INSTRUMENT-DIAL': 'INSTRUMENT', 'FLANGE-BLIND': 'FLANGE',
    'TEE-STUB': 'TEE', 'TEE-SET-ON': 'TEE', 'VALVE-ANGLE': 'VALVE' };
  const NOMBRE = { PIPE: 'caño', ELBOW: 'codo', FLANGE: 'brida', TEE: 'tee', VALVE: 'válvula', 'REDUCER-CONCENTRIC': 'reducción',
    'REDUCER-ECCENTRIC': 'reducción excéntrica', CAP: 'casquete', COUPLING: 'cupla', OLET: 'derivación', INSTRUMENT: 'instrumento', UNION: 'unión doble', PLUG: 'tapón' };
  const nombre = t => NOMBRE[t] || String(t || '').toLowerCase();
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const r3 = v => { const r = Math.round(v * 1000) / 1000; return Object.is(r, -0) ? 0 : r; };
  const idSeguro = s => PCF.toAscii(s).replace(/"/g, '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[^A-Za-z0-9]+|[-._]+$/g, '').slice(0, 36);
  const copia = c => Object.assign({}, c, { e: c.e.map(p => p.slice()), c: c.c ? c.c.slice() : null, b: c.b ? c.b.slice() : null });
  const puntos = c => c.e.concat(c.c ? [c.c] : [], c.b ? [c.b] : []);
  const mover = (comps, f) => comps.map(c => { const n = copia(c); const g = p => f(p).concat(p.slice(3)); n.e = n.e.map(g); if (n.c) n.c = g(n.c); if (n.b) n.b = g(n.b); return n; });
  const redondear = comps => mover(comps, p => [r3(p[0]), r3(p[1]), r3(p[2])]);

  /* ---------- Leer ---------- */
  // Un archivo puede traer varias líneas (varios PIPELINE-REFERENCE): cada una se carga por separado, con las unidades de la cabecera
  function secciones(text) {
    const L = String(text || '').replace(/^\ufeff/, '').split(/\r?\n/), cab = [], out = [];
    let cur = null;
    L.forEach(l => {
      if (/^PIPELINE-REFERENCE\b/i.test(l)) { cur = cab.concat([l]); out.push(cur); }
      else if (cur) { if (/^UNITS-(CO-ORDS|BORE)\b/i.test(l)) { const k = l.split(/\s+/)[0].toUpperCase(); const i = cab.findIndex(x => x.toUpperCase().startsWith(k)); if (i >= 0) cab[i] = l; else cab.push(l); } cur.push(l); }
      else cab.push(l);
    });
    return out.length ? out.map(x => x.join('\n')) : [cab.join('\n')];
  }
  function leer(archivo, text) {
    return secciones(text).map(sec => {
      const errores = [], avisos = [], p = PCF.parse(sec, { alias: ALIAS });
      const suma = o => Object.entries(o).map(([k, n]) => `${n} ${k}`).join(', ');
      if (!/^UNITS-CO-ORDS\b/im.test(sec) && p.comps.length) errores.push('No dice en qué unidad están las medidas (falta UNITS-CO-ORDS), así que no la puedo ubicar con seguridad.');
      if (!/^UNITS-BORE\b/im.test(sec) && p.comps.length) errores.push('No dice en qué unidad están los diámetros (falta UNITS-BORE).');
      p.warnings.forEach(w => errores.push(w.replace(/, se lee como .*$/, '.')));
      // Un instrumento de una sola boca trae el centro de la esfera: con eso alcanza para dibujarlo
      p.comps.forEach(c => { if (c.t === 'INSTRUMENT' && c.e.length === 1 && c.c) { c.e.push(c.c.concat(c.e[0][3])); c.c = null; delete c.ty; } });
      // Piezas que se leen pero no traen todos los puntos: no se pueden dibujar bien
      const incompletas = {};
      const comps = p.comps.filter(c => {
        const ok = c.t === 'OLET' ? c.c && c.b : c.e.length >= 2 && (c.t !== 'ELBOW' || c.c) && (c.t !== 'TEE' || (c.c && c.b));
        if (!ok) incompletas[nombre(c.t)] = (incompletas[nombre(c.t)] || 0) + 1;
        return ok;
      });
      if (comps.some(c => puntos(c).some(q => q.some(v => !Number.isFinite(v))))) errores.push('Tiene coordenadas o diámetros que no son números.');
      else if (comps.some(c => puntos(c).some(q => Math.abs(q[0]) > 1e7 || Math.abs(q[1]) > 1e7 || Math.abs(q[2]) > 1e7))) errores.push('Tiene coordenadas a más de 10 km: revisá las unidades del archivo.');
      if (comps.some(c => c.e.concat(c.b ? [c.b] : []).some(q => !(q[3] > 0)))) avisos.push('Hay piezas sin diámetro: se dibujan finitas y en materiales salen sin medida.');
      const nSk = Object.values(p.skipped).reduce((a, b) => a + b, 0) + Object.values(incompletas).reduce((a, b) => a + b, 0);
      if (nSk) avisos.push(`${nSk === 1 ? 'Una pieza no se pudo leer y queda' : nSk + ' piezas no se pudieron leer y quedan'} afuera del dibujo y de los materiales: ${[suma(p.skipped), suma(incompletas) && suma(incompletas) + ' sin todos sus puntos'].filter(Boolean).join('; ')}.`);
      const nSop = (sec.match(/^SUPPORT\b/gim) || []).length;
      if (nSop) avisos.push(`Trae ${nSop} ${nSop === 1 ? 'soporte' : 'soportes'}: la maqueta no los dibuja.`);
      if (p.units.coords !== 'MM' && !errores.length) avisos.push(`Las medidas venían en ${/^IN/.test(p.units.coords) ? 'pulgadas' : 'metros'}: se pasaron a mm.`);
      if (!comps.length) errores.push('No trae ninguna pieza que se pueda dibujar.');
      return { archivo, ref: p.ref || String(archivo || '').replace(/\.[^.]*$/, ''), spec: p.spec, comps, errores, avisos, afuera: nSk };
    });
  }

  /* ---------- ZIP (el que baja la maqueta u otro, con o sin compresión) ---------- */
  const esZip = b => b.length > 3 && b[0] === 0x50 && b[1] === 0x4b && ((b[2] === 3 && b[3] === 4) || (b[2] === 5 && b[3] === 6));
  async function abrirZip(b) {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength), malo = () => new Error('el ZIP está dañado o incompleto');
    let end = -1;
    for (let i = b.length - 22; i >= Math.max(0, b.length - 65558); i--) if (v.getUint32(i, true) === 0x06054b50) { end = i; break; }
    if (end < 0) throw malo();
    const n = v.getUint16(end + 10, true), out = [];
    let p = v.getUint32(end + 16, true), total = 0;
    for (let k = 0; k < n; k++) {
      if (p + 46 > b.length || v.getUint32(p, true) !== 0x02014b50) throw malo();
      const met = v.getUint16(p + 10, true), crc = v.getUint32(p + 16, true), cs = v.getUint32(p + 20, true), us = v.getUint32(p + 24, true), nl = v.getUint16(p + 28, true);
      const lo = v.getUint32(p + 42, true), name = texto(b.subarray(p + 46, p + 46 + nl));
      p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
      if (!/\.pcf$/i.test(name) || /(^|\/)(__MACOSX\/|\._)/.test(name)) continue;
      total += us; if (us > 2e7 || total > 6e7) throw new Error('el ZIP es demasiado grande');
      if (lo + 30 > b.length || v.getUint32(lo, true) !== 0x04034b50) throw malo();
      const st = lo + 30 + v.getUint16(lo + 26, true) + v.getUint16(lo + 28, true);
      if (st + cs > b.length) throw malo();
      let data = b.slice(st, st + cs);
      if (met === 8) {
        if (typeof DecompressionStream === 'undefined') throw new Error('este navegador no abre ZIP comprimidos: descomprimilo y elegí los PCF');
        try { data = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()); } catch (e) { throw malo(); }
      } else if (met !== 0) throw new Error('el ZIP usa una compresión que no se puede abrir');
      if (data.length !== us || PCF.crc32(data) !== crc) throw malo();
      out.push({ name: name.split('/').pop(), text: texto(data) });
    }
    if (!out.length) throw new Error('el ZIP no trae ningún PCF');
    return out;
  }
  function texto(bytes) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch (e) { return new TextDecoder('windows-1252').decode(bytes); }
  }

  /* ---------- Comparar con lo que está en la maqueta ----------
     rec: línea del registro (pcfReg) con sus piezas en planta (ew, cw, brw). Dos piezas son la misma si son del mismo tipo y
     todos sus puntos coinciden a menos de 1 mm; si además cambia la descripción o el diámetro, cuenta como cambiada. */
  const deRec = rec => (rec._cg || (rec._cg = rec.comps.map(c => ({ t: c.t, desc: c.d, skey: c.skey, spec: c.spec, e: c.ew || c.e, c: c.ew ? c.cw : c.c, b: c.ew ? c.brw : c.br }))));
  function mismoLugar(a, b) {
    if (a.t !== b.t || a.e.length !== b.e.length) return false;
    if ((a.c && b.c && dist(a.c, b.c) >= TOL) || (a.b && b.b && dist(a.b, b.b) >= TOL)) return false;
    if (!a.e.length) return !!(a.c && b.c && a.b && b.b);
    return a.e.every((p, i) => dist(p, b.e[i]) < TOL) || (a.e.length === 2 && dist(a.e[0], b.e[1]) < TOL && dist(a.e[1], b.e[0]) < TOL);
  }
  const boca = c => (c.e[0] || c.b || [])[3] || 0;
  const mismaPieza = (a, b) => mismoLugar(a, b) && PCF.toAscii(a.desc).toUpperCase() === PCF.toAscii(b.desc).toUpperCase() && Math.abs(boca(a) - boca(b)) < 0.02;
  // [i, j] de las piezas iguales; cada una se usa una sola vez
  function parejas(A, B, igual) {
    const usada = new Set(), out = [];
    A.forEach((a, i) => { const j = B.findIndex((b, k) => !usada.has(k) && igual(a, b)); if (j >= 0) { usada.add(j); out.push([i, j]); } });
    return out;
  }

  /* Al exportar para Plant 3D, las bridas slip-on salen con el largo de Plant y el caño se alarga lo mismo (fitPlant).
     Al volver a entrar se deshace: si la brida es la misma, ella y su caño vuelven a la medida de la maqueta. */
  function ajustesPlant(recs, skeyCfg) {
    const { rules } = PCF.compileRules(skeyCfg), plant = PCF.compilePlant(skeyCfg), out = [];
    recs.forEach(rec => {
      if (!rec.comps.length || !rec.comps[0].ew) return;
      const antes = PCF.prepare(rec, 'planta', rules), des = PCF.prepare(rec, 'planta', rules);
      PCF.fitPlant(des, plant);
      des.forEach((c, i) => { if (c.t === 'FLANGE') c.e.forEach((p, k) => { if (dist(p, antes[i].e[k]) > 1e-6) out.push({ cara: c.e[1 - k], de: p.slice(0, 3), a: antes[i].e[k].slice(0, 3) }); }); });
    });
    return out;
  }
  function deshacerAjuste(comps, ajustes) {
    const casi = (p, q) => dist(p, q) < 0.05;
    comps.forEach(f => {
      if (f.t !== 'FLANGE' || f.e.length !== 2) return;
      [0, 1].forEach(k => {
        const x = ajustes.find(a => casi(a.de, f.e[k]) && casi(a.cara, f.e[1 - k])); if (!x) return;
        comps.forEach(c => { if (c === f || c.t === 'PIPE') c.e.forEach((p, i) => { if (casi(p, x.de)) c.e[i] = x.a.concat(p.slice(3)); }); });
      });
    });
    return comps;
  }

  /* ---------- Dónde cae ---------- */
  const enCano = (p, a, b) => {
    const ab = [0, 1, 2].map(k => b[k] - a[k]), L2 = ab.reduce((s, v) => s + v * v, 0); if (!L2) return Infinity;
    const t = ab.reduce((s, v, k) => s + v * (p[k] - a[k]), 0) / L2; if (t < 0 || t > 1) return Infinity;
    return Math.hypot(...ab.map((v, k) => p[k] - a[k] - v * t));
  };
  function bocasLibres(comps) {
    const E = [];
    comps.forEach((c, i) => { c.e.forEach(p => E.push({ p, i })); if (c.b) E.push({ p: c.b, i }); if (c.t === 'OLET' && c.c) E.push({ p: c.c, i, olet: true }); });
    const canos = comps.map((c, i) => ({ c, i })).filter(x => x.c.t === 'PIPE');
    return E.filter(a => !E.some(b => b.i !== a.i && dist(a.p, b.p) < TOL) && !(a.olet && canos.some(x => enCano(a.p, x.c.e[0], x.c.e[1]) < TOL)));
  }
  // Con qué se une: extremos libres contra extremos, ejes de caño y puntos de conexión de equipos (snaps, en mm de planta)
  function ubicar(comps, recs, snaps) {
    const con = new Map(); let cerca = null;
    const ver = (d, id, p) => { if (d <= GAP) con.set(id, (con.get(id) || 0) + 1); if (!cerca || d < cerca.mm) cerca = { id, mm: Math.round(d), p, d }; };
    bocasLibres(comps).forEach(({ p }) => {
      recs.forEach(rec => {
        let m = Infinity, q = null;
        deRec(rec).forEach(c => {
          c.e.concat(c.b ? [c.b] : []).forEach(x => { const d = dist(p, x); if (d < m) { m = d; q = x.map((v, k) => v - p[k]).slice(0, 3); } });
          if (c.t === 'PIPE' && c.e.length >= 2) { const d = enCano(p, c.e[0], c.e[1]); if (d < m) { m = d; q = null; } }
        });
        if (m < Infinity) ver(m, rec.id, q);
      });
      (snaps || []).forEach(s => ver(dist(p, s.p), s.label, s.p.map((v, k) => v - p[k])));
    });
    return { con: [...con].map(([id, n]) => ({ id, n })), cerca };
  }
  // Al ubicarla a mano la posición se redondea al mm: si una boca quedó a menos de 2 mm de otra, se corre justo encima
  function arrimar(comps, recs, snaps) {
    const u = ubicar(comps, recs, snaps).cerca;
    return u && u.p && u.d > 1e-6 && u.d < 2 ? mover(comps, p => [0, 1, 2].map(k => p[k] + u.p[k])) : comps;
  }
  // Coordenadas originales del PCF de una línea → planta (tr: origen y los tres ejes a 1 m, en planta)
  const aPlanta = (tr, p) => [0, 1, 2].map(k => tr[0][k] + [0, 1, 2].reduce((s, a) => s + (tr[a + 1][k] - tr[0][k]) * p[a] / 1000, 0));

  /* ---------- Todo junto ----------
     sec: lo que devuelve leer() · ctx: { recs, skeyCfg, snaps, ajustes? } · opt: { destino: id | '' (nueva) | undefined (que lo busque), ubicada: true si
     las piezas ya vienen puestas a mano en planta }. No cambia sec. */
  function analizar(sec, ctx, opt) {
    const o = opt || {}, recs = ctx.recs, ajustes = ctx.ajustes || (ctx.ajustes = ajustesPlant(recs, ctx.skeyCfg));
    const out = { archivo: sec.archivo, ref: sec.ref, spec: sec.spec, errores: sec.errores.slice(), avisos: sec.avisos.slice(), afuera: sec.afuera, coords: o.ubicada ? 'mano' : 'planta', con: [], cerca: null, destino: null, repetidas: [] };
    if (out.errores.length) { out.modo = 'error'; out.comps = []; return out; }
    let comps = deshacerAjuste(sec.comps.map(copia), ajustes);
    const stem = String(sec.archivo || '').replace(/\.[^.]*$/, ''), limpio = s => idSeguro(s).toUpperCase();
    const iguales = (rec, L) => parejas(L, deRec(rec), mismoLugar).length;
    // 1) A qué línea corresponde: por nombre y, si no, por las piezas que ocupan el mismo lugar
    let rec = null;
    if (o.destino) rec = recs.find(r => r.id === o.destino) || null;
    else if (o.destino === undefined) {
      const nom = [limpio(sec.ref), limpio(stem)];
      rec = recs.find(r => nom.includes(limpio(r.id))) || recs.find(r => limpio(stem).startsWith(limpio(r.id) + '-') || limpio(stem).startsWith(limpio(r.id) + '_')) || null;
      if (!rec) { let best = 0; recs.forEach(r => { const n = iguales(r, comps); if (n >= 2 && n >= r.comps.length / 2 && n > best) { best = n; rec = r; } }); }
    }
    // 2) Si las piezas no están en planta pero sí en las coordenadas del PCF original de esa línea, se llevan a su lugar
    if (rec && !o.ubicada && !iguales(rec, comps)) {
      const orig = rec.comps.map(c => ({ t: c.t, desc: c.d, e: c.e, c: c.c, b: c.br })), n = parejas(comps, orig, mismoLugar).length;
      if (rec.tr && n >= Math.max(2, Math.min(comps.length, orig.length) / 3)) {
        comps = deshacerAjuste(mover(comps, p => aPlanta(rec.tr, p)), ajustes); out.coords = 'originales';
        out.avisos.push(`Venía en las coordenadas originales de ${rec.id}, no en las de planta: la llevé al lugar que esa línea tiene en la maqueta.`);
      }
    }
    // Hro-plant-3d deja lo que continúa a una línea con el número de esa línea. Si el archivo trae la línea entera sin cambios y
    // piezas de más, se propone cargar solo las nuevas, como línea aparte: la que está no se toca.
    let deMas = null;
    if (rec && o.destino === undefined) {
      const ig = parejas(comps, deRec(rec), mismaPieza).length;
      if (ig === rec.comps.length && comps.length > ig) { deMas = rec.id; rec = null; }
    }
    if (rec) {
      const R = deRec(rec), ig = parejas(comps, R, mismaPieza), lug = parejas(comps, R, mismoLugar);
      out.destino = rec.id; out.n = { iguales: ig.length, lugar: lug.length, nuevas: comps.length - lug.length, faltan: R.length - lug.length, distintas: lug.length - ig.length };
      out.modo = ig.length === comps.length && ig.length === R.length ? 'igual' : 'reemplaza';
    } else {
      // Línea nueva: lo que ya está dibujado en otra línea (la vecina que quedó en el mismo archivo) no se repite
      const rep = new Map();
      comps = comps.filter(c => { const r = recs.find(x => deRec(x).some(q => mismoLugar(c, q))); if (!r) return true; rep.set(r.id, (rep.get(r.id) || 0) + 1); return false; });
      out.repetidas = [...rep].map(([id, n]) => ({ id, n }));
      out.deMas = deMas;
      if (deMas) out.avisos.push(`El archivo trae ${deMas} igual que en la maqueta y ${comps.length === 1 ? 'una pieza más: se carga solo esa' : comps.length + ' piezas más: se cargan solo esas'}, como línea aparte.`);
      else if (rep.size) out.avisos.push(`${out.repetidas.map(x => `${x.n} ${x.n === 1 ? 'pieza ya está' : 'piezas ya están'} en ${x.id}`).join(' y ')}: no se repiten.`);
      out.modo = comps.length ? 'nueva' : 'igual';
      if (!comps.length) out.destino = (out.repetidas[0] || {}).id || null;
    }
    out.comps = redondear(comps);
    const otras = recs.filter(r => r !== rec), u = ubicar(out.comps, otras, ctx.snaps);
    out.con = u.con; out.cerca = u.cerca;
    // Está en su lugar si se une con algo, si comparte piezas con la línea que reemplaza o si la puso el usuario a mano
    out.ubicada = !!(o.ubicada || u.con.length || (rec && out.n.lugar));
    if (!out.ubicada) {
      const lejos = u.cerca ? ` Lo más cercano es ${u.cerca.id}, a ${u.cerca.mm >= 1000 ? (u.cerca.mm / 1000).toFixed(1).replace('.', ',') + ' m' : u.cerca.mm + ' mm'}.` : '';
      out.falta = (rec ? `No comparte ninguna pieza con ${rec.id} ni toca otra línea.` : 'No toca ninguna línea ni boquilla de la maqueta.') + lejos + ' Seguramente no está dibujada en coordenadas de planta.';
    }
    const base = idSeguro(sec.ref) || idSeguro(stem) || 'LINEA';
    let id = rec ? rec.id : base; for (let k = 2; !rec && (recs.some(r => r.id.toUpperCase() === id.toUpperCase()) || /^(EXIST|PEND|TK|SKID|BASE|AIS)-/i.test(id)); k++) id = `${base.replace(/^(EXIST|PEND|TK|SKID|BASE|AIS)-/i, 'L-')}-${k}`;
    out.id = id;
    const txt = `${sec.ref} ${stem}`;
    const votos = { 'Ácido': 0, Soda: 0 };
    u.con.forEach(x => { const r = recs.find(y => y.id === x.id); const a = zona(r && r.area); if (a in votos) votos[a] += x.n; });
    out.area = rec ? rec.area : /soda|\bSKS\b/i.test(txt) ? 'Soda' : /[áa]cido|\bSKA\b/i.test(txt) ? 'Ácido' : votos.Soda > votos['Ácido'] ? 'Soda' : votos['Ácido'] > votos.Soda ? 'Ácido' : 'Común';
    out.metros = out.comps.filter(c => c.t === 'PIPE').reduce((s, c) => s + dist(c.e[0], c.e[1]), 0) / 1000;
    return out;
  }
  const zona = a => { const s = String(a || ''), S = /soda/i.test(s), A = /[áa]cido/i.test(s); return S && !A ? 'Soda' : A && !S ? 'Ácido' : 'Común'; };

  /* ---------- Guardado ----------
     Lo que viene del navegador, de un JSON o de src/data/pcf-cargados.json se revisa antes de dibujarlo. */
  function sanear(x) {
    if (!x || typeof x !== 'object' || !Array.isArray(x.comps) || !x.comps.length || x.comps.length > 3000) return null;
    const id = String(x.id || ''); if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/.test(id)) return null;
    const T = new Set(Object.keys(NOMBRE)), s = (v, n) => v == null || typeof v === 'object' ? '' : String(v).slice(0, n);
    const pt = (p, n) => Array.isArray(p) && p.length >= n && p.slice(0, n).every(v => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e7) ? p.slice(0, n) : null;
    const comps = [];
    for (const c of x.comps) {
      if (!c || !T.has(c.t) || !Array.isArray(c.e)) return null;
      const e = c.e.map(p => pt(p, 4)), cc = c.c ? pt(c.c, 3) : null, b = c.b ? pt(c.b, 4) : null;
      if (e.some(p => !p) || (c.t === 'OLET' ? !cc || !b : e.length < 2) || (c.t === 'ELBOW' && !cc) || (c.t === 'TEE' && (!cc || !b))) return null;
      const n = { t: c.t, e, c: cc, b, desc: s(c.desc, 200), skey: s(c.skey, 12), spec: s(c.spec, 60) };
      if (c.ty && ALIAS[c.ty] === c.t) n.ty = c.ty;
      comps.push(n);
    }
    const f = new Date(x.fecha);
    return { id, reemplaza: !!x.reemplaza, ref: s(x.ref, 120) || id, archivo: s(x.archivo, 120), fecha: isNaN(f) ? new Date(0).toISOString() : f.toISOString(), area: zona(x.area), spec: s(x.spec, 60), comps };
  }
  // Junta dos listas: si una línea está en las dos, vale la más nueva
  function juntar(a, b) {
    const m = new Map();
    (a || []).concat(b || []).map(sanear).filter(Boolean).forEach(x => { const y = m.get(x.id); if (!y || x.fecha > y.fecha) m.set(x.id, x); });
    return [...m.values()];
  }
  // Cara de una brida: el extremo que no toca un caño ni un accesorio. 0 ó 1; si no se sabe, d
  function cara(f, comps, d) {
    const toca = k => comps.some(c => c !== f && !/^(FLANGE|VALVE|INSTRUMENT)$/.test(c.t) && c.e.concat(c.b ? [c.b] : []).some(p => dist(p, f.e[k]) < TOL));
    const a = toca(0), b = toca(1); return a === b ? d : a ? 1 : 0;
  }
  // Para dibujar: las piezas que no cambiaron salen de la maqueta (con sus notas de obra); el resto, del PCF cargado
  function mezclar(orig, comps) {
    const par = new Map(parejas(comps, orig, mismaPieza));
    return comps.map((c, i) => par.has(i) ? { j: par.get(i) } : { c });
  }

  const api = { ALIAS, nombre, idSeguro, secciones, leer, esZip, abrirZip, texto, mismoLugar, mismaPieza, parejas, bocasLibres, ubicar, arrimar, analizar, sanear, juntar, mezclar, cara, mover, zona };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.MaquetaCarga = api;
})();
