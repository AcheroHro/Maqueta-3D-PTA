// @parte ui.js · 80-simulador-valvulas · hasta dónde llega el producto según las válvulas abiertas. No corre suelta: build.py junta las partes en orden y saca esta línea.
  /* ---------- Simulador de válvulas (22/12/2026) ----------
     Recorre la red real de cañerías (MaquetaPCF.network sobre las líneas PCF dibujadas) desde los tanques, el agua demi
     y el aire, y pinta hasta dónde llega cada producto con las válvulas como están. Dos preguntas:
       · ¿hasta dónde llega, por dónde sale y qué se mezcla? (avisos con las válvulas abiertas del camino)
       · si tengo que abrir esta pieza, ¿qué válvulas cierro? (el tramo que queda entre válvulas)
     Lo que no está en PCF se agrega a mano en `buildRed`: tanques, bombas, embudos, bajadas al resumidero y la válvula
     actuada de PVC de la salida de soda. La maqueta no calcula presión, altura ni caudal: «llega» quiere decir que hay
     un camino abierto. Para saber hasta dónde llega, las retenciones y las bombas frenan el retroceso (se puede sacar).
     Para aislar una pieza se es más exigente: ni retenciones, ni bombas, ni válvulas automáticas valen como bloqueo.
     Los flujos animados (60-flujos-simulador) son aparte: siguen recorridos escritos a mano. */
  (function valvulasUI() {
    const dlg = document.getElementById('valDlg'), btn = document.getElementById('btnVal');
    const PCF = window.MaquetaPCF, REG = app.pcfReg, U = window.__ctlUI;
    if (!dlg || !btn) return;
    if (!PCF || !PCF.network || !REG || !REG.size || !U) { btn.hidden = true; return; }
    const $ = id => document.getElementById(id);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const hex = c => '#' + c.toString(16).padStart(6, '0');
    const PROD = {
      a: { n: 'Ácido 98 %', el: 'ácido', c: SVC.a98.c }, s: { n: 'Soda 48 %', el: 'soda', c: SVC.s48.c },
      d: { n: 'Agua demi', el: 'agua demi', c: SVC.dem.c }, i: { n: 'Aire', el: 'aire', c: SVC.air.c }
    };
    const TK = { a: 'TK-01', s: 'TK-02' };
    const colorDe = set => set.has('a') && set.has('s') ? 0xdc2626 : set.has('a') && set.has('d') ? SVC.adil.c : set.has('s') && set.has('d') ? SVC.sdil.c
      : PROD[[...set][0]].c;
    const inch = b => ({ 0.5: '½"', 0.75: '¾"', 1.25: '1¼"', 1.5: '1½"' }[b] || (b ? b + '"' : ''));

    /* ================= Red ================= */
    let R = null;
    const toW = p => new V(p[0] / 1000, p[2] / 1000, -p[1] / 1000);
    const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    // Línea que no está en PCF, en coordenadas de planta, con el formato del registro
    const virt = (id, comps) => ({ id, comps: comps.map(c => ({ t: c.t, d: c.d, skey: '', spec: '', e: [], ew: c.e.map(p => p.concat(c.b)), cw: null, brw: null })) });

    function buildRed() {
      const sims = simApi && simApi.valves ? simApi.valves() : [];
      const simDe = tag => sims.find(v => v.tag === tag);
      const planta = v => [v.x * 1000, -v.z * 1000, v.y * 1000];
      const lines = [...REG.values()], extra = [], falta = [];
      // Bajadas de L06 al resumidero: tee sobre el colector, válvula diafragma y caño hasta el resumidero
      [['A', 'SKA-L06', 'Ácido'], ['S', 'SKS-L06', 'Soda']].forEach(([k, l06, area]) => {
        const v = simDe(`OBRA-HV-VAC-SUM-${k}`), sn = SNAP_POINTS.find(p => p.label.startsWith(`Descarga L06 ${area} en resumidero`));
        const rec = REG.get(l06);
        if (!v || !sn || !rec) { falta.push(`la bajada de ${l06} al resumidero`); return; }
        const pv = planta(v.pos), fin = planta(sn.pos);
        const tubo = rec.comps.find(c => c.t === 'PIPE' && Math.min(c.ew[0][1], c.ew[1][1]) < pv[1] && Math.max(c.ew[0][1], c.ew[1][1]) > pv[1]);
        if (!tubo) { falta.push(`la bajada de ${l06} al resumidero`); return; }
        const x0 = tubo.ew[0][0], y = pv[1], z = tubo.ew[0][2], c1 = [fin[0], y, z], c2 = [fin[0], fin[1], z];
        const B = 1.5, tramo = (a, b) => ({ t: 'PIPE', d: 'Bajada al resumidero', e: [a, b], b: B });
        const lista = [tramo([x0, y, z], [pv[0] - 80, y, z]), { t: 'VALVE', d: `Válvula diafragma 1-1/2" descarga ${l06} a resumidero`, e: [[pv[0] - 80, y, z], [pv[0] + 80, y, z]], b: B }, tramo([pv[0] + 80, y, z], c1)];
        if (d3(c1, c2) > 5) lista.push(tramo(c1, c2));
        lista.push(tramo(c2, fin));
        extra.push(Object.assign(virt(`OBRA-VAC-SUM-${k}`, lista), { area }));
      });
      // Válvula esférica actuada de PVC al final de la salida de soda
      const cv = simDe('OBRA-CV-SAL-S'), bocas = U.bocas.calc();
      const bsal = bocas.find(b => b.id === 'OBRA-SAL-S' && b.tipo === 'equipo');
      if (cv && bsal) {
        const c = planta(cv.pos), dy = c[1] - bsal.p[1], dx = c[0] - bsal.p[0], k = Math.abs(dy) > Math.abs(dx) ? 1 : 0, q = bsal.p.slice();
        q[k] += 2 * (k ? dy : dx);
        extra.push(Object.assign(virt('OBRA-CV-SAL-S', [{ t: 'VALVE', d: 'Válvula esférica actuada PVC 2" (salida de soda diluida)', e: [bsal.p, q], b: 2 }]), { area: 'Soda' }));
      } else falta.push('la válvula actuada de la salida de soda');

      const N = PCF.network(lines.concat(extra), 'planta', { gap: 6 });
      const adj = Array.from({ length: N.n }, () => []);   // [nudo, tipo]: 0 cañería · 1 retención o bomba a favor · 2 en contra
      N.links.forEach(([a, b]) => { adj[a].push([b, 0]); adj[b].push([a, 0]); });
      // extremo de una pieza más cercano a p → nudo
      const nodoEn = (id, i, p) => {
        const ci = N.comps.findIndex(c => c.id === id && c.i === i), c = N.comps[ci];
        let k = 0; c.e.forEach((q, j) => { if (d3(q, p) < d3(c.e[k], p)) k = j; });
        return N.node(ci, k);
      };
      /* válvulas */
      const area = id => /-[A]$|^SKA/.test(id) ? 'Skid ácido e interconexión' : /-[S]$|^SKS/.test(id) ? 'Skid soda e interconexión' : 'Comunes';
      const checks = [], valves = [], valOf = new Map();
      N.gates.forEach(ci => {
        const c = N.comps[ci], A = N.node(ci, 0), B = N.node(ci, 1);
        if (/RETENCION/i.test(c.d)) {                       // los skids van de los tanques (+Y) hacia la salida (−Y)
          const [de, a] = c.e[0][1] > c.e[1][1] ? [A, B] : [B, A];
          adj[de].push([a, 1]); adj[a].push([de, 2]); checks.push({ ci, de, a }); return;
        }
        const w = toW(c.p);
        const s = sims.map(v => ({ v, d: Math.hypot(v.pos.x - w.x, v.pos.z - w.z) + Math.abs(v.pos.y - w.y) * 0.3 })).sort((x, y) => x.d - y.d)[0];
        const v = { k: `${c.id}#${c.i}`, ci, A, B, c, w, id: c.id, area: area(c.id), sim: s && s.d < 0.14 ? s.v : null, open: true };
        v.auto = /ACT\. NEUM|ACTUADA|GLOBO REG/i.test(c.d);
        valves.push(v); valOf.set(ci, v);
      });
      // Nombre: el tag de la maqueta si es propio; si no, línea y número de orden. Más la función que dice el PCF.
      const cnt = {}, usados = {};
      valves.forEach(v => { const t = v.sim && v.sim.tag; if (t) usados[t] = (usados[t] || 0) + 1; });
      valves.forEach(v => {
        cnt[v.id] = (cnt[v.id] || 0) + 1;
        const t = v.sim && v.sim.tag, isa = (v.c.d.match(/\b[CF]V-\d+/) || [])[0];
        v.tag = isa || (t && !/^VALV-/.test(t) && usados[t] === 1 && !REG.has(t) ? t : `${v.id}-V${cnt[v.id]}`);
        const f = (v.c.d.match(/\(([^()]*)\)[^()]*$/) || [])[1] || '';
        v.f = /TIPO A|^L=/i.test(f) ? '' : f.replace(/;.*$|- VERIFICAR.*$/, '').trim();
        const l = v.id.replace(/^SK[AS]-/, '');
        if (/^SK[AS]-/.test(v.id) && !v.f) v.f = l === 'L02' ? 'drenaje bypass' : l === 'L03' ? 'drenaje cabezal' : v.auto && /GLOBO/i.test(v.c.d) ? 'reguladora' : v.auto ? 'actuada' : '';
        if (/VAC-SUM/.test(v.id)) v.f = 'L06 a resumidero';
        if (/CV-SAL/.test(v.id)) v.f = 'actuada, salida diluida';
        v.dn = inch(v.c.bore);
        // Posición de marcha (confirmada por el usuario el 22/12/2026): cerrados bypass, drenajes, vaciado, cruces y venteos
        v.marcha = !(/^SK[AS]-L(02|03|06|09|10|11|12)$/.test(v.id) || /VAC-SUM/.test(v.id) || /^(SK[AS]-L14)$/.test(v.id) && v.c.i === 5);
      });

      /* piezas que no son PCF */
      let ramal = 0;
      const src = { a: [], s: [], d: [], i: [] }, tank = [], salidas = [];
      const boca = (n, txt) => salidas.push({ n, txt });
      bocas.forEach(b => {
        const n = nodoEn(b.id, b.i, b.p), k = /-S$|^SKS/.test(b.id) ? 's' : 'a';
        if (/^SK[AS]-L05$/.test(b.id)) { src[k].push(n); tank.push({ n, k, txt: 'la succión' }); return; }
        if (/^OBRA-VAC-/.test(b.id)) { src[k].push(n); tank.push({ n, k, txt: 'la boquilla D (vaciado)' }); return; }
        if (/^OBRA-RET-/.test(b.id)) { tank.push({ n, k, txt: 'la boquilla E (retorno)', solo: 1 }); return; }
        if (/^OBRA-(ALIM|REB)-/.test(b.id)) return;           // carga y rebalse: no comparten cañería con los skids
        if (/^SK[AS]-L0[78]$/.test(b.id) || b.tipo === 'cerrada') return;
        if (b.id === 'OBRA-AIRE-COM') { src.i.push(n); return; }
        if (b.id === 'OBRA-CV-SAL-S' || b.id === 'OBRA-SAL-S' && b.tipo === 'equipo') return;
        if (b.t === 'OLET') return;                           // toma de manómetro
        if (b.tipo === 'descarga') { if (/EMBUDO:/i.test(b.d)) boca(n, `el embudo de ${b.id}`); return; }
        if (/^SK[AS]-L14$/.test(b.id)) return boca(n, `el venteo de ${b.id}`);
        if (b.id === 'SKA-L01-HRL') return boca(n, 'la salida de ácido diluido de 3"');
        if (b.id === 'OBRA-SAL-S') return boca(n, `la salida de soda diluida, ramal ${++ramal} de 2"`);
        boca(n, b.t === 'VALVE' ? `una toma de ${b.id}` : `una boca abierta de ${b.id}`);
      });
      if (REG.has('EXIST-AD-3IN')) {
        const e = PCF.openEnds([REG.get('EXIST-AD-3IN')], 'planta', { gap: 6 });
        e.forEach(b => { const n = nodoEn(b.id, b.i, b.p); if (b.t === 'PIPE') src.d.push(n); });
      }
      N.comps.forEach((c, ci) => {
        if (c.id === 'OBRA-CV-SAL-S') boca(N.node(ci, 1), 'la válvula actuada de la salida de soda');
        if (/^OBRA-VAC-SUM/.test(c.id) && ci === N.comps.length - 1 || /^OBRA-VAC-SUM/.test(c.id) && N.comps[ci + 1] && N.comps[ci + 1].id !== c.id) boca(N.node(ci), `el resumidero de la batea (${c.id})`);
      });
      // Bombas: la aspiración (abajo) con la descarga (arriba)
      ['SKA-L07', 'SKA-L08', 'SKS-L07', 'SKS-L08'].forEach(id => {
        const b = bocas.filter(x => x.id === id && x.tipo === 'equipo').sort((x, y) => x.p[2] - y.p[2]);
        if (b.length !== 2) { falta.push(`la bomba de ${id}`); return; }
        const [lo, hi] = b.map(x => nodoEn(x.id, x.i, x.p));
        adj[lo].push([hi, 1]); adj[hi].push([lo, 2]);
      });
      // Embudos: los caños caen adentro con corte de aire; del embudo no vuelve al caño
      const caen = [];
      bocas.filter(b => b.tipo === 'descarga' && b.t === 'PIPE' && /embudo/i.test(b.d)).forEach(b => {
        const e = bocas.find(x => x.id === b.id && /EMBUDO:/i.test(x.d));
        if (e) { const de = nodoEn(b.id, b.i, b.p), a = nodoEn(e.id, e.i, e.p); adj[de].push([a, 3]); caen.push(de); }
      });
      R = { N, adj, checks, nodoEn, valves, valOf, src, tank, salidas, falta, extra };
      valves.forEach(v => { v.open = v.marcha; });
      return R;
    }

    /* ================= Cálculo ================= */
    let confiar = true;                        // contar retenciones y bombas como bloqueo del retroceso
    const activos = new Set(['a', 's', 'd']);
        // Recorre desde los nudos dados; abierta(v) dice si una válvula deja pasar. Devuelve nudo → por dónde se llegó
    function recorrer(desde, abierta, veda, exigente) {
      const pasa = tipo => tipo !== 2 || exigente || !confiar;
      const from = new Map(desde.map(n => [n, -1])), q = desde.slice();
      for (let h = 0; h < q.length; h++) {
        const n = q[h], ci = R.N.of[n], v = R.valOf.get(ci);
        const ir = m => { if (!from.has(m) && !(veda && veda.has(m))) { from.set(m, n); q.push(m); } };
        if (v && abierta(v)) ir(n === v.A ? v.B : v.A);
        R.adj[n].forEach(([m, t]) => { if (pasa(t)) ir(m); });
      }
      return from;
    }
    // Válvulas que cruza el camino hasta un nudo
    function camino(from, n) {
      const out = [];
      for (let k = n, p; k !== -1 && k !== undefined; k = p) {
        p = from.get(k); const v = R.valOf.get(R.N.of[k]);
        if (p >= 0 && v && R.N.of[p] === R.N.of[k]) out.unshift(v);
      }
      return out;
    }
    let ALC = null;
    function calcular() {
      if (!R) buildRed();
      const por = {}, avisos = [], sale = [], en = new Map();
      Object.keys(PROD).forEach(k => { por[k] = recorrer(activos.has(k) ? R.src[k] : [], v => v.open); por[k].forEach((_, n) => { if (!en.has(n)) en.set(n, new Set()); en.get(n).add(k); }); });
      const aviso = (txt, k, n) => avisos.push({ txt, vs: camino(por[k], n) });
      // un producto que llega a un tanque que no es el suyo
      ['a', 's'].forEach(tk => ['a', 's', 'd', 'i'].forEach(k => {
        if (k === tk) return;
        const t = R.tank.filter(x => x.k === tk && por[k].has(x.n)).map(x => ({ x, c: camino(por[k], x.n) })).sort((x, y) => x.c.length - y.c.length)[0];
        if (t) aviso(`Llega ${PROD[k].el} al tanque ${TK[tk]} por ${t.x.txt}`, k, t.x.n);
        else {
          const re = tk === 'a' ? /^SKA-L0[578]$/ : /^SKS-L0[578]$/;
          const n = [...por[k].keys()].find(m => re.test(R.N.comps[R.N.of[m]].id));
          if (n !== undefined) aviso(`Llega ${PROD[k].el} a la succión o a las bombas de ${PROD[tk].el}`, k, n);
        }
      }));
      ['a', 's'].forEach(k => { const n = R.src.d.find(m => por[k].has(m)); if (n !== undefined) aviso(`${k === 'a' ? 'El ácido' : 'La soda'} puede volver a la línea existente de agua demi`, k, n); });
      if ([...en.values()].some(s => s.has('a') && s.has('s'))) {
        // por el punto donde se juntan con menos válvulas en el camino
        let m = null;
        en.forEach((s, n) => { if (!s.has('a') || !s.has('s')) return; const vs = [...new Set(camino(por.a, n).concat(camino(por.s, n).reverse()))]; if (!m || vs.length < m.length) m = vs; });
        avisos.unshift({ txt: 'Ácido y soda quedan comunicados', vs: m });
      }
      R.salidas.forEach(b => { const s = en.get(b.n); if (s) sale.push({ txt: b.txt, ks: [...s], n: b.n, vs: camino(por[[...s][0]], b.n) }); });
      ALC = { por, en, avisos, sale };
      return ALC;
    }
    // Tramo entre válvulas manuales que contiene una pieza (o una válvula que se desmonta) y qué lo cierra
    function aislar(ci) {
      const v0 = R.valOf.get(ci), ini = v0 ? [v0.A, v0.B] : [R.N.node(ci, 0), R.N.node(ci, 1)];
      const auto = v => v.auto && v !== v0, todas = () => true;
      const tramo = recorrer(ini, auto, null, true), borde = [], fuentes = [];
      // qué productos pueden llegar a cada válvula del borde desde afuera, con todo lo demás abierto
      const veda = new Set(tramo.keys()), afuera = {};
      // la boquilla de retorno también puede traer producto si el nivel del tanque la tapa
      const fu = k => R.src[k].concat(R.tank.filter(t => t.solo && t.k === k && !tramo.has(t.n)).map(t => t.n));
      Object.keys(PROD).forEach(k => { afuera[k] = recorrer(fu(k).filter(n => !veda.has(n)), todas, veda, true); });
      const trae = n => Object.keys(PROD).filter(k => afuera[k].has(n));
      R.valves.forEach(v => {
        if (v === v0 || v.auto) return;
        const a = tramo.has(v.A), b = tramo.has(v.B);
        if (a === b) return;
        borde.push({ v, ks: trae(a ? v.B : v.A) });
      });
      // lo que cae a un embudo que está en el tramo entra por la válvula de arriba del caño de caída
      R.adj.forEach((l, n) => l.forEach(([m, t]) => {
        if (t !== 3 || !tramo.has(m) || tramo.has(n)) return;
        const arriba = recorrer([n], auto, null, true);
        R.valves.forEach(v => { if (!v.auto && arriba.has(v.A) !== arriba.has(v.B) && !borde.some(b => b.v === v)) borde.push({ v, ks: trae(arriba.has(v.A) ? v.B : v.A) }); });
      }));
      Object.keys(PROD).forEach(k => { if (R.src[k].some(n => tramo.has(n))) fuentes.push(k); });
      // qué le llega ahora: con las automáticas y las retenciones como si no estuvieran
      const llega = Object.keys(PROD).filter(k => { const f = recorrer(fu(k), v => v.open || auto(v), null, true); return ini.some(n => f.has(n)); });
      const tk = R.tank.filter(t => t.solo && tramo.has(t.n));
      return { tramo, borde: borde.sort((x, y) => (y.ks.length > 0) - (x.ks.length > 0)), fuentes, llega, tk, autos: R.valves.filter(v => auto(v) && tramo.has(v.A) && tramo.has(v.B)) };
    }

    /* ================= 3D ================= */
    let G = null, elegida = null;
    const UPV = new V(0, 1, 0);
    const matCache = new Map();
    const matDe = (c, extra) => { const k = c + (extra || ''); if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial(Object.assign({ color: c, emissive: c, emissiveIntensity: 0.35, metalness: 0.05, roughness: 0.5 }, extra === 'm' ? { depthTest: false, transparent: true } : extra === 't' ? { transparent: true, opacity: 0.35, depthWrite: false } : {}))); return matCache.get(k); };
    // Tramos rectos del eje de cada nudo
    function segs(n) {
      const ci = R.N.of[n], c = R.N.comps[ci], out = [], r = b => (SP_ODR(b) || 0.03) / 2;
      if (c.gate) { const e = c.e[R.N.node(ci, 0) === n ? 0 : 1]; out.push([e, c.p, r(e[3])]); }
      else {
        const m = c.c || (c.e.length > 1 && c.e[0].length ? null : c.p);
        if (c.e.length >= 2) { if (m) { out.push([c.e[0], m, r(c.e[0][3])], [m, c.e[1], r(c.e[1][3])]); } else out.push([c.e[0], c.e[1], r(c.e[0][3])]); }
        if (c.br && c.p) out.push([c.p, c.br, r(c.br[3])]);
      }
      return out;
    }
    const ODT = (window.__ctl && window.__ctl.SP_OD) || {};
    function SP_ODR(b) { return ODT[b] || (b ? b * 0.0254 * 1.15 : 0); }
    function borrar3D() { if (!G) return; scene.remove(G); G.traverse(o => { if (o.isInstancedMesh) o.dispose(); }); G = null; }
    const cil = new THREE.CylinderGeometry(1, 1, 1, 12), esf = new THREE.SphereGeometry(1, 14, 10);
    // Tubos sobre el eje de la cañería y bolas en un punto, en un solo dibujo por color
    function tubos(G, lista, mat, k) {
      if (!lista.length) return;
      const im = new THREE.InstancedMesh(cil, mat, lista.length), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion();
      let i = 0;
      lista.forEach(([a, b, r]) => {
        const A = toW(a), B = toW(b), d = B.clone().sub(A), L = d.length();
        if (L > 1e-5) Q.setFromUnitVectors(UPV, d.normalize());
        im.setMatrixAt(i++, M4.compose(A.add(B).multiplyScalar(0.5), Q, new V(r * k, Math.max(L, 1e-4), r * k)));
      });
      im.raycast = () => {}; im.frustumCulled = false; im.userData.bolts = 1; G.add(im);
    }
    function bolas(G, lista, mat) {                      // lista: [punto del mundo, radio]
      if (!lista.length) return;
      const im = new THREE.InstancedMesh(esf, mat, lista.length), M4 = new THREE.Matrix4();
      lista.forEach(([w, r], i) => im.setMatrixAt(i, M4.makeScale(r, r, r).setPosition(w)));
      im.renderOrder = 20; im.raycast = () => {}; im.frustumCulled = false; im.userData.bolts = 1; G.add(im);
    }
    function dibujar() {
      borrar3D();
      G = new THREE.Group(); G.name = 'simuladorValvulas'; G.userData.noRay = true;
      const pinta = (lista, mat, k) => tubos(G, lista, mat, k);
      const porColor = new Map();
      ALC.en.forEach((s, n) => { const c = colorDe(s); if (!porColor.has(c)) porColor.set(c, []); porColor.get(c).push(...segs(n)); });
      porColor.forEach((l, c) => pinta(l, matDe(c), 1.14));
      if (elegida !== null) { const l = []; aislar(elegida).tramo.forEach((_, n) => l.push(...segs(n))); pinta(l, matDe(0xfacc15, 't'), 1.9); }
      [true, false].forEach(op => {
        bolas(G, R.valves.filter(v => v.open === op).map(v => [v.w, Math.max(0.018, Math.min(0.036, v.c.bore * 0.016 + 0.006))]), matDe(op ? 0x22c55e : 0xef4444, 'm'));
      });
      scene.add(G); requestRender(3);
    }

    /* ================= Panel ================= */
    const chipV = v => `<button type="button" class="val-c ${v.open ? 'on' : ''}" data-ver="${esc(v.k)}" title="Ver en 3D">${esc(v.tag)}</button>`;
    const nomPieza = c => `${c.id} · ${c.d.replace(/^Cano\b/, 'Caño')}`;
    const lista = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' y ' + l[l.length - 1];
    function render() {
      const ab = R.valves.filter(v => v.open).length;
      $('valCount').textContent = `${ab} abiertas · ${R.valves.length - ab} cerradas`;
      $('valProd').innerHTML = Object.keys(PROD).map(k => `<label class="chk sm"><input type="checkbox" data-prod="${k}"${activos.has(k) ? ' checked' : ''}><i style="background:${hex(PROD[k].c)}"></i>${esc(PROD[k].n)}</label>`).join('');
      let h = '';
      if (elegida !== null) {
        const c = R.N.comps[elegida], s = aislar(elegida), v0 = R.valOf.get(elegida);
        const nec = s.borde.filter(b => b.ks.length), abiertas = nec.filter(b => b.v.open), otras = s.borde.filter(b => !b.ks.length);
        h += `<div class="val-sel"><div class="val-sh"><b>${v0 ? 'Desmontar ' + esc(v0.tag) : 'Abrir esta pieza'}</b><button type="button" class="sm" data-act="soltar">Quitar</button></div><small>${esc(nomPieza(c))}</small>`;
        h += s.fuentes.length
          ? `<p class="pcf-err">No se puede aislar con válvulas: queda directo ${s.fuentes.map(k => k === 'a' || k === 's' ? `al tanque ${TK[k]}` : k === 'd' ? 'a la línea existente de agua demi' : 'a la entrada de aire').join(' y ')}. Hay que ${s.fuentes.some(k => k === 'a' || k === 's') ? 'vaciar el tanque' : 'cortar la alimentación'}.</p>`
          : `<p class="${s.llega.length ? 'pcf-err' : 'val-ok'}">${s.llega.length ? `Le llega ${lista(s.llega.map(k => PROD[k].el))} con las válvulas como están (sin confiar en retenciones, bombas ni automáticas).` : 'Aislada: ningún producto le llega.'}</p>`;
        if (nec.length) h += `<p>Para cortar el producto cerrá ${nec.length === 1 ? 'esta válvula' : `estas ${nec.length} válvulas`}:</p><div class="val-cs">${nec.map(b => chipV(b.v)).join('')}</div>`;
        if (abiertas.length) h += `<button type="button" class="on" data-act="cerrar">Cerrar ${abiertas.length === 1 ? 'la que está abierta' : `las ${abiertas.length} que están abiertas`}</button>`;
        if (s.autos.length) h += `<p class="pcf-warn">${s.autos.map(v => esc(v.tag)).join(', ')} ${s.autos.length > 1 ? 'son automáticas: no cuentan' : 'es automática: no cuenta'} como bloqueo, por eso se busca una manual.</p>`;
        s.tk.forEach(t => { h += `<p class="pcf-warn">El tramo queda abierto al tanque ${TK[t.k]} por ${esc(t.txt)}, sin válvula manual en el medio: confirmá que el nivel esté por debajo de esa boquilla.</p>`; });
        if (otras.length) h += `<p>También limitan el tramo, sin producto del otro lado: ${otras.map(b => esc(b.v.tag)).join(', ')}.</p>`;
        h += '<p class="pcf-loose">El tramo en amarillo queda con lo que tenía adentro: hay que drenarlo antes de abrir.</p></div>';
      }
      const via = vs => vs.length ? `<div class="val-cs"><small>Pasa por</small>${vs.map(chipV).join('')}</div>` : '';
      h += `<div class="val-b"><b>Avisos (${ALC.avisos.length})</b>${ALC.avisos.length ? ALC.avisos.map(a => `<div class="val-a"><span>${esc(a.txt)}</span>${via(a.vs)}</div>`).join('') : '<p class="val-ok">Ningún producto llega a donde no debe.</p>'}</div>`;
      h += `<details class="val-b"${$('valSale') && $('valSale').open ? ' open' : ''} id="valSale"><summary>Por dónde puede salir (${ALC.sale.length})</summary>${ALC.sale.map(a => `<div class="val-a s"><span>${esc(a.ks.map(k => PROD[k].n).join(' + '))} por ${esc(a.txt)}</span>${via(a.vs)}</div>`).join('') || '<p class="pcf-loose">Ninguna boca queda con producto.</p>'}</details>`;
      if (R.falta.length) h += `<p class="pcf-warn">No se encontró en la maqueta: ${esc(R.falta.join(', '))}. Ese camino no se tiene en cuenta.</p>`;
      $('valRep').innerHTML = h;
      renderLista();
    }
    const norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const orden = v => (/ácido/.test(v.area) ? 0 : /soda/.test(v.area) ? 2 : 4) + (/^SK/.test(v.id) ? 0 : 1);
    function renderLista() {
      const q = norm($('valFilter').value.trim()); let g = '', h = '';
      R.valves.slice().sort((a, b) => orden(a) - orden(b) || a.id.localeCompare(b.id, 'es', { numeric: true }) || a.c.i - b.c.i)
        .filter(v => !q || norm(`${v.tag} ${v.id} ${v.f} ${v.area}`).includes(q)).forEach(v => {
          if (v.area !== g) { g = v.area; h += `<div class="pcf-g"><b>${esc(g)}</b></div>`; }
          h += `<div class="val-r"><button type="button" class="val-sw ${v.open ? 'on' : ''}" data-tog="${esc(v.k)}" aria-pressed="${v.open}">${v.open ? 'Abierta' : 'Cerrada'}</button>` +
            `<button type="button" class="val-n" data-ver="${esc(v.k)}" title="Ver en 3D"><b>${esc(v.tag)}</b><small>${esc([v.dn, v.f].filter(Boolean).join(' · '))}</small></button>` +
            `<button type="button" class="sm" data-ais="${v.ci}" title="Qué cerrar para desmontar esta válvula">Aislar</button></div>`;
        });
      $('valList').innerHTML = h || '<div class="mto-empty">Ninguna válvula coincide.</div>';
    }
    function actualizar() { calcular(); render(); dibujar(); }
    const vDe = k => R.valves.find(v => v.k === k);
    function toggle(v, on) { v.open = on == null ? !v.open : !!on; $('valStatus').textContent = `${v.tag}: ${v.open ? 'abierta' : 'cerrada'}.`; actualizar(); }
    function preset(k) {
      R.valves.forEach(v => { v.open = k === 'marcha' ? v.marcha : k === 'abiertas'; });
      $('valStatus').textContent = k === 'marcha' ? 'Posición de marcha.' : k === 'abiertas' ? 'Todas abiertas.' : 'Todas cerradas.';
      actualizar();
    }
    const movil = () => window.matchMedia('(max-width:760px)').matches;
    function ver(v) { if (movil()) setMin(true); flyTo([v.w.x + 0.9, v.w.y + 0.8, v.w.z - 0.9], [v.w.x, v.w.y, v.w.z]); requestRender(30); }
    const isMin = () => dlg.classList.contains('min');
    function setMin(on) { dlg.classList.toggle('min', !!on); $('valMin').textContent = on ? 'Ver panel' : 'Minimizar'; $('valMin').setAttribute('aria-expanded', String(!on)); }

    // Toque en la maqueta: la válvula tocada, o la pieza cuyo eje pasa más cerca del punto
    function piezaDe(hits) {
      for (const h of hits.slice(0, 3)) {
        for (let o = h.object; o; o = o.parent) if (o.userData && o.userData.simValveId) { const v = R.valves.find(x => x.sim && x.sim.id === o.userData.simValveId); if (v) return v.ci; }
      }
      const h = hits[0]; if (!h) return null;
      let best = null, bd = 0.03;
      const L = new THREE.Line3(), q = new V();
      for (let n = 0; n < R.N.n; n++) segs(n).forEach(([a, b, r]) => {
        L.set(toW(a), toW(b)); const d = L.closestPointToPoint(h.point, true, q).distanceTo(h.point) - r;
        if (d < bd) { bd = d; best = R.N.of[n]; }
      });
      return best;
    }
    function onPick(hits) {
      const ci = piezaDe(hits);
      if (ci === null) { $('valStatus').textContent = 'Tocá una válvula para abrirla o cerrarla, o un caño para ver cómo aislarlo.'; return true; }
      const v = R.valOf.get(ci);
      if (v) toggle(v); else { elegida = ci; $('valStatus').textContent = ''; actualizar(); $('valRep').scrollTop = 0; }
      return true;
    }
    let xrayPrev = null;
    const rayos = on => { if (!xrayApi) return; if (xrayChk) xrayChk.checked = !!on; xrayApi.set(!!on); };
    function open() {
      if (!dlg.hidden) { setMin(false); return; }
      if (window.__pcfUI && window.__pcfUI.isOpen()) window.__pcfUI.close();
      if (window.__prepUI) window.__prepUI.close();
      if (simApi && simApi.isActive()) document.querySelector('#flowChips [data-flow="off"]').click();
      setExplodeUI(0); clearSelection();
      if (!R) buildRed();
      dlg.hidden = false; document.body.classList.add('pcf-open'); btn.classList.add('on'); btn.textContent = 'Cerrar simulador';
      if (movil()) setSideOpen(false);
      pickHook = onPick;
      xrayPrev = xrayChk ? xrayChk.checked : null; rayos($('valXray').checked);
      actualizar();
    }
    function close() {
      if (dlg.hidden) return;
      dlg.hidden = true; setMin(false); elegida = null; pickHook = null;
      btn.classList.remove('on'); btn.textContent = 'Abrir simulador'; document.body.classList.remove('pcf-open');
      borrar3D(); if (xrayPrev !== null) rayos(xrayPrev);
      requestRender(3);
    }
    btn.addEventListener('click', () => { if (dlg.hidden) open(); else if (isMin()) setMin(false); else close(); });
    // Pruebas → Válvulas abre el simulador; las otras pruebas usan sus propios colores en la maqueta y lo cierran
    document.querySelectorAll('#prbSub button').forEach(b => b.addEventListener('click', b.dataset.s === 'val' ? open : close));
    // Los otros modos usan los mismos toques y colores: al abrirlos, este se cierra
    document.getElementById('btnPcf').addEventListener('click', close, true);
    document.getElementById('flowChips').addEventListener('click', e => { if (e.target.closest('[data-flow]:not([data-flow="off"])')) close(); }, true);
    selectHooks.push(() => { const b = infoBox.querySelector('.i-pcf button'); if (b) b.addEventListener('click', close, true); });
    if (expSlider) expSlider.addEventListener('input', close);
    $('valMin').addEventListener('click', () => setMin(!isMin()));
    $('valClose').addEventListener('click', close);
    window.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
    $('valXray').addEventListener('change', e => rayos(e.target.checked));
    $('valConf').addEventListener('change', e => { confiar = e.target.checked; actualizar(); });
    $('valFilter').addEventListener('input', renderLista);
    dlg.addEventListener('change', e => { const k = e.target.dataset.prod; if (!k) return; if (e.target.checked) activos.add(k); else activos.delete(k); actualizar(); });
    dlg.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.pre) preset(b.dataset.pre);
      else if (b.dataset.tog) toggle(vDe(b.dataset.tog));
      else if (b.dataset.ver) ver(vDe(b.dataset.ver));
      else if (b.dataset.ais) { elegida = +b.dataset.ais; actualizar(); dlg.scrollTop = 0; ver(R.valOf.get(elegida)); }
      else if (b.dataset.act === 'soltar') { elegida = null; actualizar(); }
      else if (b.dataset.act === 'cerrar') { const l = aislar(elegida).borde.filter(x => x.ks.length && x.v.open); l.forEach(x => { x.v.open = false; }); $('valStatus').textContent = `Cerradas: ${l.map(x => x.v.tag).join(', ')}.`; actualizar(); }
    });
    window.__valvUI = { segs, toW, tubos, bolas, matDe, rayos, ver3D: w => flyTo([w.x + 0.9, w.y + 0.8, w.z - 0.9], [w.x, w.y, w.z]), pickHook: f => { pickHook = f; }, open, close, isOpen: () => !dlg.hidden, red: () => R || buildRed(), calcular, aislar, preset, toggle, confiar: on => { confiar = !!on; if (!dlg.hidden) actualizar(); }, elegir: ci => { elegida = ci; actualizar(); } };
  })();

