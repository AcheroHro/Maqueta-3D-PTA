// @parte ui.js · 85-preparacion-pruebas · qué abrir, cerrar, cegar y ventear para probar cada circuito. No corre suelta: build.py junta las partes en orden y saca esta línea.
  /* ---------- Preparación de las pruebas de presión (22/12/2026) ----------
     Para cada circuito (Pruebas → Circuitos) busca en la red del simulador de válvulas hasta dónde llega de verdad la
     presión. Un circuito es una lista de líneas, pero casi nunca termina justo donde cambia la línea:
       · si en el cambio hay una válvula o un par de bridas, el límite es ese;
       · si no, el pedazo más corto va con el vecino: se sigue hasta la primera válvula del otro lado, o se cierra la
         propia y ese pedazo se prueba con el otro circuito.
     Lo que da directo a un tanque sin brida, a la línea existente o a la atmósfera queda afuera y se dice por qué.
     Es una propuesta de límites: la presión, el fluido y el procedimiento los pone el usuario. */
  (function preparacionUI() {
    const VAL = window.__valvUI, U = window.__ctlUI, dlg = document.getElementById('prepDlg'), lista = document.getElementById('tpList');
    if (!VAL || !U || !dlg || !lista) return;
    const $ = id => document.getElementById(id);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const inch = b => ({ 0.5: '½"', 0.75: '¾"', 1.25: '1¼"', 1.5: '1½"' }[b] || (b ? b + '"' : ''));
    const nf = (x, d) => x.toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
    // Espesor de pared en mm: acero SCH 40 (ASME B36.10) y CPVC SCH 80 (ASTM F441)
    const PARED = { a: { 0.5: 2.77, 0.75: 2.87, 1: 3.38, 1.25: 3.56, 1.5: 3.68, 2: 3.91, 3: 5.49, 4: 6.02 }, p: { 0.5: 3.73, 0.75: 3.91, 1: 4.55, 1.25: 4.85, 1.5: 5.08, 2: 5.54, 3: 7.62, 4: 8.56 } };
    const ODT = (window.__ctl && window.__ctl.SP_OD) || {};
    const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

    /* ================= Cálculo ================= */
    let B = null;
    function base() {
      if (B) return B;
      const R = VAL.red(), N = R.N, ady = Array.from({ length: N.n }, () => []);
      N.links.forEach(([a, b]) => { ady[a].push(b); ady[b].push(a); });
      const grado = ady.map(l => l.length);                     // sin contar retenciones
      R.checks.forEach(c => { ady[c.de].push(c.a); ady[c.a].push(c.de); });
      const puntas = new Map(), duros = [];                     // nudo → cómo se cierra · nudos que no se pueden cerrar
      const bocas = U.bocas.calc();
      bocas.forEach(b => {
        const n = R.nodoEn(b.id, b.i, b.p), c = { n, id: b.id, dn: inch(b.bore), p: b.p };
        if (b.tipo === 'cerrada' || b.t === 'VALVE') return;
        if (b.tipo === 'descarga') { duros.push({ n, txt: 'es una descarga abierta: no lleva presión, se controla con agua' }); return; }
        if (b.id === 'OBRA-AIRE-COM') { duros.push({ n, txt: 'es la toma de la red de aire existente' }); return; }
        const bomba = (b.det.match(/P-\d+[AB]/) || [])[0];
        if (b.t === 'FLANGE') c.txt = `Brida ciega ${c.dn}`;
        else if (/^OBRA-VAC-/.test(b.id)) { duros.push({ n, txt: 'da al tanque por la boquilla D, sin brida para cegar' }); return; }
        else if (bomba) { c.txt = `Desvincular ${bomba} y poner tapón`; c.bomba = bomba; }
        else if (b.id === 'OBRA-AD-A' && b.t === 'OLET') c.txt = 'Toma del manómetro: retirarlo y poner tapón ½", o confirmar su rango';
        else c.txt = `Tapón ${c.dn}`;
        puntas.set(n, c);
      });
      // una cupla en la punta tiene sus dos extremos en el mismo punto y el mapa de uniones no la ve abierta
      N.comps.forEach((c, ci) => { const n = N.node(ci, 0); if (c.t === 'COUPLING' && ady[n].length === 1 && !puntas.has(n)) puntas.set(n, { n, id: c.id, p: c.p, txt: `Tapón ${inch(c.bore)} en la cupla` }); });
      R.salidas.forEach(s => { if (/resumidero/.test(s.txt)) duros.push({ n: s.n, txt: 'es la descarga abierta al resumidero: no lleva presión, se controla con agua' }); });
      const idDe = n => N.comps[N.of[n]].id;
      N.links.forEach(([a, b]) => [[a, b], [b, a]].forEach(([x, y]) => { if (/^EXIST-/.test(idDe(y)) && !/^EXIST-/.test(idDe(x))) duros.push({ n: x, txt: 'sale de la línea existente sin válvula ni brida: no se puede probar por separado' }); }));
      const chk = new Map(); R.checks.forEach(c => { chk.set(c.de, c); chk.set(c.a, c); });
      return (B = { R, N, ady, grado, puntas, duros, idDe, chk });
    }

    function preparar(pid) {
      const { R, N, ady, grado, puntas, duros, idDe } = base(), TP = U.TP(), asig = TP.asig;
      const own = n => asig[idDe(n)] === pid;
      const T = n => N.comps[N.of[n]].t, V_ = n => R.valOf.get(N.of[n]), bridada = n => T(n) === 'FLANGE' || T(n) === 'VALVE';
      const otro = v => n => (n === v.A ? v.B : v.A);
      // recorre sin cruzar válvulas; pasa(m, n) decide si entra
      const sinCruzar = (ini, pasa) => { const s = new Set(ini), q = ini.slice(); for (let h = 0; h < q.length; h++) ady[q[h]].forEach(m => { if (!s.has(m) && pasa(m, q[h])) { s.add(m); q.push(m); } }); return s; };
      const corte = (a, b) => idDe(a) !== idDe(b) && asig[idDe(a)] !== asig[idDe(b)] && bridada(a) && bridada(b);   // par de bridas entre circuitos
      const propio = (m, n) => own(m) && !corte(m, n);
      const fuera = new Map();                    // nudo propio que no entra → motivo
      duros.forEach(d => { if (own(d.n) && !fuera.has(d.n)) sinCruzar([d.n], propio).forEach(n => { if (!fuera.has(n)) fuera.set(n, d.txt); }); });
      const suma = new Set();                                    // pedazos de otros circuitos que quedan con presión
      const bordes = [];
      N.links.forEach(([a, b]) => [[a, b], [b, a]].forEach(([x, y]) => { if (own(x) && !own(y)) bordes.push([x, y]); }));
      const durosN = new Set(duros.map(d => d.n));
      const cuenta = s => new Set([...s].map(n => N.of[n])).size;
      bordes.forEach(([x, y]) => {
        if (fuera.has(x) || corte(x, y)) return;
        const ad = sinCruzar([x], propio), af = sinCruzar([y], (m, n) => !own(m) && !corte(m, n));
        const cierraAd = [...ad].some(n => V_(n)), afMal = [...af].some(n => durosN.has(n) || /^EXIST-/.test(idDe(n)));
        const vecino = asig[idDe(y)];
        if (cierraAd && (afMal || cuenta(ad) < cuenta(af))) ad.forEach(n => fuera.set(n, vecino ? `no tiene válvula contra ${idDe(y)}: se prueba con ${vecino}` : `no tiene válvula contra ${idDe(y)}`));
        else if (!afMal) af.forEach(n => suma.add(n));
      });
      // lo que queda con presión, abierto por las válvulas propias
      const W = new Set(), abiertas = new Set(), 
        terminal = v => [v.A, v.B].some(n => !grado[n] || ady[n].every(m => corte(n, m)));   // da al aire o a la brida de otro circuito: es límite
      const dentro = n => own(n) && !fuera.has(n);
      const cruza = v => own(v.A) && !terminal(v) && dentro(v.A) && dentro(v.B);
      const tramos = [], visto = new Set();
      for (let n0 = 0; n0 < N.n; n0++) {
        if (visto.has(n0) || !dentro(n0)) continue;
        const v0 = V_(n0); if (v0 && terminal(v0) && ady[n0].every(m => corte(n0, m))) continue;   // cara de afuera de una válvula límite
        const s = new Set([n0]), q = [n0];
        for (let h = 0; h < q.length; h++) {
          const n = q[h], v = V_(n);
          const entra = m => { if (!s.has(m)) { s.add(m); q.push(m); } };
          if (v && cruza(v)) { entra(otro(v)(n)); abiertas.add(v); }
          ady[n].forEach(m => { if ((dentro(m) || suma.has(m)) && !corte(m, n)) entra(m); });
        }
        s.forEach(n => { visto.add(n); W.add(n); });
        const comps = new Set([...s].map(n => N.of[n]));
        if ([...comps].every(ci => R.valOf.has(ci))) continue;                 // una cara de válvula suelta no es un tramo
        tramos.push(detalle(pid, s, comps, own, corte, cruza));
      }
      const mot = new Map();
      fuera.forEach((txt, n) => { const id = idDe(n), k = id + '|' + txt; if (!mot.has(k)) mot.set(k, { id, txt, ns: [] }); mot.get(k).ns.push(n); });
      const ids = new Set(N.comps.map(c => c.id));
      const sinRed = Object.keys(asig).filter(i => asig[i] === pid && !ids.has(i) && !/VAC-SUM/.test(i));
      tramos.sort((a, b) => b.litros - a.litros);
      const pk = TP.packs.find(p => p.id === pid);
      return { pid, pk, aire: /aire|neum/i.test(`${pk ? pk.nombre + pk.fluido : ''}`), tramos, W, fuera: [...mot.values()], sinRed,
        acido: [...W].some(n => /^SKA-L(0[4-9]|1[0-2])$/.test(idDe(n))) };
    }

    function detalle(pid, s, comps, own, corte, cruza) {
      const { R, N, ady, puntas, idDe, chk } = base();
      const D = { ns: s, abrir: [], cerrar: [], ciegas: [], inst: [], ret: [], litros: 0, metros: 0, ids: [], extra: new Set() };
      const area = {};
      comps.forEach(ci => { const c = N.comps[ci]; if (!own(R.N.node(ci, 0))) D.extra.add(c.id); else area[c.id] = 1; });
      D.ids = Object.keys(area);
      const lados = D.ids.map(i => /-A$|^SKA/.test(i) ? 'A' : /-S$|^SKS/.test(i) ? 'S' : 'C');
      D.area = lados.includes('A') && lados.includes('S') ? 'Ácido y soda' : lados.includes('A') ? 'Lado ácido' : lados.includes('S') ? 'Lado soda' : 'Común';
      const vs = new Map();
      s.forEach(n => { const v = R.valOf.get(N.of[n]); if (v) vs.set(v, (vs.get(v) || 0) + 1); });
      vs.forEach((k, v) => { (k === 2 && cruza(v) ? D.abrir : D.cerrar).push(v); });
      s.forEach(n => {
        const p = puntas.get(n); if (p) D.ciegas.push({ txt: p.txt, id: p.id, p: p.p });
        ady[n].forEach(m => {
          if (s.has(m) || !corte(n, m)) return;
          if (R.valOf.has(N.of[n])) return;                       // la válvula propia ya cierra
          const vf = R.valOf.get(N.of[m]);
          if (vf) { if (!D.cerrar.includes(vf)) D.cerrar.push(vf); return; }
          const a = N.comps[N.of[n]], b = N.comps[N.of[m]], q = a.e.reduce((x, y) => Math.min(...b.e.map(z => d3(y, z))) < Math.min(...b.e.map(z => d3(x, z))) ? y : x);
          D.ciegas.push({ txt: `Brida ciega ${inch(a.bore)} en la unión con ${b.id}`, id: a.id, p: q.slice(0, 3) });
        });
        const c = N.comps[N.of[n]], pl = /CPVC|PVC|PVDF/i.test(c.d) || (window.__ctlUI.bocas.reg().get(c.id) || {}).spec === 'AES-CPVC80';
        VAL.segs(n).forEach(([a, b, r]) => {
          const L = d3(a, b), dn = c.bore, t = PARED[pl ? 'p' : 'a'], bo = Object.keys(ODT).map(Number).sort((x, y) => Math.abs(ODT[x] / 2 - r) - Math.abs(ODT[y] / 2 - r))[0] || dn;
          const id = 2 * r * 1000 - 2 * (t[bo] || 3.5);
          D.metros += L / 1000; D.litros += Math.PI * id * id / 4 * L / 1e6;
        });
      });
      comps.forEach(ci => {
        const c = N.comps[ci], k = chk.get(N.node(ci, 0));
        if (c.t === 'INSTRUMENT') D.inst.push({ txt: c.d.replace(/\s*pos\.\d+( \(CUSTOM\))?/g, '').replace(/\s*\(CUSTOM\)/, ''), id: c.id, p: c.p });
        if (k) D.ret.push({ txt: c.d.replace(/\s*pos\..*$/, ''), id: c.id, p: c.p });
      });
      Object.assign(D, puntosAltos(s, D));
      return D;
    }

    // Puntos altos y bajos del tramo. Un punto cuenta si para salir de él hay que bajar (o subir) más de 40 mm.
    function puntosAltos(s, D) {
      const pts = [], ad = [], idx = new Map();
      const v = p => { const k = [0, 1, 2].map(i => Math.round(p[i] / 6)).join(); if (idx.has(k)) return idx.get(k); pts.push(p); ad.push([]); idx.set(k, pts.length - 1); return pts.length - 1; };
      const une = (a, b) => { if (a !== b) { ad[a].push(b); ad[b].push(a); } };
      const { N, ady } = base(), delNudo = new Map(), duenio = [];
      s.forEach(n => { const l = []; VAL.segs(n).forEach(([a, b]) => { const x = v(a), y = v(b); une(x, y); l.push(x, y); }); l.forEach(x => { duenio[x] = duenio[x] || n; }); delNudo.set(n, l); });
      // piezas unidas que no comparten el mismo vértice (junta, derivación): se une el par más cercano
      const par = (n, m) => { const A = delNudo.get(n), C = delNudo.get(m); if (!A || !C || !A.length || !C.length || A.some(x => C.includes(x))) return; let bd = Infinity, bp = null; A.forEach(x => C.forEach(y => { const d = d3(pts[x], pts[y]); if (d < bd) { bd = d; bp = [x, y]; } })); une(...bp); };
      s.forEach(n => { ady[n].forEach(m => { if (m > n && s.has(m)) par(n, m); }); const w = base().R.valOf.get(N.of[n]); if (w && s.has(w.A) && s.has(w.B)) par(w.A, w.B); });
      const buscar = sg => {
        const z = i => sg * pts[i][2], out = [], hecho = new Set();
        pts.map((_, i) => i).sort((a, b) => z(b) - z(a)).forEach(i => {
          if (hecho.has(i)) return;
          const g = new Set([i]), q = [i]; let alto = false;
          for (let h = 0; h < q.length; h++) ad[q[h]].forEach(j => { if (z(j) < z(i) - 40) return; if (z(j) > z(i) + 1) { alto = true; return; } if (!g.has(j)) { g.add(j); q.push(j); } });
          g.forEach(j => hecho.add(j));
          if (alto) return;
          // salida: válvula límite, brida ciega o tapón en ese mismo punto
          const cerca = q2 => [...g].some(j => d3(pts[j], q2) < 130);
          const vs = D.cerrar.filter(x => cerca(x.c.p)), cs = D.ciegas.filter(x => cerca(x.p));
          out.push({ p: pts[i], id: base().idDe(duenio[i]), v: vs, c: cs });
        });
        return out;
      };
      return { altos: buscar(1), bajos: buscar(-1) };
    }

    /* ================= Panel y 3D ================= */
    let G = null, actual = null, puntosUI = [], xrayPrev = null, colPrev = null;
    const xrayBox = document.getElementById('xrayOn');
    const TPCOL = () => { const i = lista.querySelector(`.tp[data-tp="${actual.pid}"] .tp-h i`); const m = i && /(\d+), ?(\d+), ?(\d+)/.exec(i.style.background); return m ? (+m[1] << 16) + (+m[2] << 8) + +m[3] : 0x2f7ed8; };
    function borrar3D() { if (!G) return; scene.remove(G); G.traverse(o => { if (o.isInstancedMesh) o.dispose(); }); G = null; }
    function dibujar() {
      borrar3D(); G = new THREE.Group(); G.name = 'preparacionPrueba'; G.userData.noRay = true;
      const l = []; actual.W.forEach(n => l.push(...VAL.segs(n)));
      VAL.tubos(G, l, VAL.matDe(TPCOL()), 1.14);
      const de = k => actual.tramos.flatMap(t => t[k]);
      const rv = v => [v.w, Math.max(0.018, Math.min(0.036, v.c.bore * 0.016 + 0.006))];
      VAL.bolas(G, de('abrir').map(rv), VAL.matDe(0x22c55e, 'm'));
      VAL.bolas(G, de('cerrar').map(rv), VAL.matDe(0xef4444, 'm'));
      VAL.bolas(G, de('ciegas').map(x => [VAL.toW(x.p), 0.034]), VAL.matDe(0x111827, 'm'));
      if (!actual.aire) VAL.bolas(G, de('altos').map(x => [VAL.toW(x.p).add(new V(0, 0.05, 0)), 0.02]), VAL.matDe(0x06b6d4, 'm'));
      scene.add(G); requestRender(3);
    }
    // Contenido de un tramo; con `papel` sale para imprimir, con casillas
    function secciones(t, aire, papel) {
      const chip = (w, txt, cls) => { if (papel) return `<li>${esc(txt)}</li>`; puntosUI.push(w); return `<button type="button" class="val-c ${cls || ''}" data-ir="${puntosUI.length - 1}">${esc(txt)}</button>`; };
      const caja = (tit, l) => l.length ? (papel ? `<h4>${tit}</h4><ul>${l.join('')}</ul>` : `<div class="prep-s"><b>${tit}</b><div class="val-cs">${l.join('')}</div></div>`) : '';
      const vt = v => `${v.tag}${v.f ? ' · ' + v.f : ''}`;
      const W3 = p => VAL.toW(p), z = p => `+${nf(p[2] / 1000, 2)} m`;
      const orden = l => l.slice().sort((a, b) => a.tag.localeCompare(b.tag, 'es', { numeric: true }));
      const salida = (x, nada) => `${x.v.length ? x.v.map(v => v.tag).join(' / ') : x.c.length ? x.c.map(c => c.txt).join(' / ') : nada} (${x.id}, ${z(x.p)})`;
      let h = caja('Cerrar (límites)', orden(t.cerrar).map(v => chip(v.w, vt(v) + (v.auto ? ' (automática: mejor brida ciega)' : ''))));
      h += caja('Bridas ciegas y tapones', t.ciegas.map(c => chip(W3(c.p), `${c.txt} · ${c.id}`, 'neg')));
      h += caja('Abrir', orden(t.abrir).map(v => chip(v.w, vt(v) + (v.auto ? ' (automática: asegurarla abierta)' : ''), 'on')));
      h += caja('Instrumentos: retirar, aislar o confirmar presión', t.inst.map(i => chip(W3(i.p), `${i.txt} · ${i.id}`, 'neg')));
      h += caja(`Retenciones: presurizar del lado del tanque hacia la salida${aire ? '' : ' y ventear de los dos lados'}`, t.ret.map(i => chip(W3(i.p), `${i.txt} · ${i.id}`, 'neg')));
      if (!aire) {
        h += caja('Ventear en los puntos altos', t.altos.map(x => chip(W3(x.p), salida(x, 'Sin venteo: aflojar una brida o agregar toma'), 'azul')));
        h += caja('Llenar y drenar por los puntos bajos', t.bajos.map(x => chip(W3(x.p), salida(x, 'Sin drenaje'), 'azul')));
      }
      if (t.extra.size) h += `<p class="pcf-loose">Quedan con presión también pedazos de ${esc([...t.extra].join(', '))}, hasta su primera válvula.</p>`;
      return h;
    }
    const resumen = t => `${nf(t.metros, 1)} m · ${nf(t.litros, t.litros < 10 ? 1 : 0)} litros`;
    function avisos(a) {
      const l = [];
      if (a.aire) l.push('Prueba neumática: el aire comprimido guarda mucha más energía que el agua. Va con su propio procedimiento, área cercada y presión por escalones.');
      if (a.acido) l.push('Después de probar con agua hay que drenar y secar bien antes de cargar ácido 98 %: el agua que queda reacciona con el ácido y calienta.');
      return l;
    }
    function render() {
      const a = actual; puntosUI = [];
      const tot = a.tramos.reduce((s, t) => [s[0] + t.metros, s[1] + t.litros], [0, 0]);
      $('prepSel').innerHTML = U.TP().packs.map(p => `<option value="${esc(p.id)}"${p.id === a.pid ? ' selected' : ''}>${esc(p.id)} · ${esc(p.nombre)}</option>`).join('');
      let h = avisos(a).map(t => `<p class="pcf-warn">${esc(t)}</p>`).join('');
      h += a.tramos.length ? `<p><b>${a.tramos.length} ${a.tramos.length > 1 ? 'tramos separados' : 'tramo'}</b> · ${resumen({ metros: tot[0], litros: tot[1] })} en total</p>` : '<p>Este circuito no tiene cañería que se pueda probar.</p>';
      h += a.tramos.map((t, i) => `<details class="prep-t"${i === 0 ? ' open' : ''}><summary>Tramo ${i + 1} · ${esc(t.area)} · ${resumen(t)}<small>${esc(t.ids.join(', '))}</small></summary>${secciones(t, a.aire)}</details>`).join('');
      if (a.fuera.length) h += `<div class="prep-s"><b>Queda afuera</b>${a.fuera.map(f => { puntosUI.push(VAL.toW(base().N.comps[base().N.of[f.ns[0]]].p)); return `<div class="val-a s"><button type="button" class="val-n" data-ir="${puntosUI.length - 1}"><span><b>${esc(f.id)}</b> ${esc(f.txt)}.</span></button></div>`; }).join('')}</div>`;
      if (a.sinRed.length) h += `<p class="pcf-loose">No están en PCF y no entran en este cálculo; revisalos a mano: ${esc(a.sinRed.join(', '))}.</p>`;
      $('prepRep').innerHTML = h;
    }
    const movil = () => window.matchMedia('(max-width:760px)').matches;
    const isMin = () => dlg.classList.contains('min');
    function setMin(on) { dlg.classList.toggle('min', !!on); $('prepMin').textContent = on ? 'Ver panel' : 'Minimizar'; }
    function mostrar(pid) { actual = preparar(pid); render(); dibujar(); $('prepRep').scrollTop = 0; }
    function open(pid) {
      if (dlg.hidden) {
        VAL.close();
        if (window.__pcfUI && window.__pcfUI.isOpen()) window.__pcfUI.close();
        if (simApi && simApi.isActive()) document.querySelector('#flowChips [data-flow="off"]').click();
        setExplodeUI(0); clearSelection();
        colPrev = U.colMode(); if (colPrev !== 'obra') U.setColMode('obra');
        xrayPrev = xrayBox ? xrayBox.checked : null; VAL.rayos(true);
        VAL.pickHook(() => true);
        dlg.hidden = false; document.body.classList.add('pcf-open');
        if (movil()) setSideOpen(false);
      }
      mostrar(pid);
    }
    function close() {
      if (dlg.hidden) return;
      dlg.hidden = true; setMin(false); borrar3D(); VAL.pickHook(null); document.body.classList.remove('pcf-open');
      if (xrayPrev !== null) VAL.rayos(xrayPrev);
      if (colPrev && colPrev !== 'obra' && U.colMode() === 'obra') U.setColMode(colPrev);
      requestRender(3);
    }
    function hoja(a) {
      const p = a.pk || {}, M = window.__MODEL_META || {}, linea = '<span class="ln"></span>';
      return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Preparación ${esc(a.pid)}</title><style>
body{font:12px/1.4 'Segoe UI',Arial,sans-serif;color:#111;margin:20px}h1{font-size:16px;margin:0 0 4px}h2{font-size:13px;margin:16px 0 4px;border-bottom:1px solid #999}h4{margin:8px 0 2px}
ul{list-style:none;margin:0;padding:0;columns:2}li{break-inside:avoid;padding:2px 0}li::before{content:"☐ ";font-size:14px}.av{border:1px solid #b45309;padding:6px 8px;margin:6px 0}
table{border-collapse:collapse;width:100%;margin-top:8px}td{border:1px solid #bbb;padding:6px;width:25%}.ln{display:inline-block;min-width:110px;border-bottom:1px solid #333}.pcf-loose{color:#444;margin:6px 0}@media print{.noprint{display:none}}</style></head><body>
<div class="noprint"><button onclick="window.print()">Imprimir / Guardar PDF</button></div>
<h1>Preparación de prueba ${esc(a.pid)} · ${esc(p.nombre)}</h1><div>${esc(M.proyecto || '')} · ${esc(M.planta || '')} · Emitida el ${new Date().toLocaleDateString('es-AR')}</div>
<table><tr><td>Fluido: ${esc(p.fluido) || linea}</td><td>Presión: ${esc(p.presion) || linea}</td><td>Manómetro N°: ${linea}</td><td>Fecha: ${linea}</td></tr></table>
${avisos(a).map(t => `<div class="av">${esc(t)}</div>`).join('')}
${a.tramos.map((t, i) => `<h2>Tramo ${i + 1} · ${esc(t.area)} · ${resumen(t)}</h2><div>${esc(t.ids.join(', '))}</div>${secciones(t, a.aire, true)}`).join('')}
${a.fuera.length ? `<h2>Queda afuera de este circuito</h2>${a.fuera.map(f => `<div><b>${esc(f.id)}</b> ${esc(f.txt)}.</div>`).join('')}` : ''}
${a.sinRed.length ? `<h2>Revisar a mano (no están en los PCF)</h2><div>${esc(a.sinRed.join(', '))}</div>` : ''}
<p>Litros y metros aproximados, por el eje de la cañería (acero SCH 40, CPVC SCH 80, sin descontar revestimientos). Propuesta de límites sacada de la maqueta: hay que verificarla en campo y contra el procedimiento de prueba.</p>
<table><tr><td>Preparó: ${linea}</td><td>Verificó en campo: ${linea}</td><td>Inspección: ${linea}</td><td>Fecha: ${linea}</td></tr></table></body></html>`;
    }
    function imprimir() {
      const w = window.open('', '_blank', 'width=960,height=780');
      if (!w) { $('prepStatus').textContent = 'El navegador bloqueó la ventana de impresión.'; return; }
      w.document.open(); w.document.write(hoja(actual)); w.document.close(); w.focus();
    }
    lista.addEventListener('click', e => { const b = e.target.closest('[data-act="prep"]'); if (b) open(b.closest('.tp').dataset.tp); });
    dlg.addEventListener('click', e => { const b = e.target.closest('[data-ir]'); if (!b) return; if (movil()) setMin(true); VAL.ver3D(puntosUI[+b.dataset.ir]); requestRender(30); });
    $('prepSel').addEventListener('change', e => mostrar(e.target.value));
    $('prepMin').addEventListener('click', () => setMin(!isMin()));
    $('prepClose').addEventListener('click', close);
    $('prepPrint').addEventListener('click', imprimir);
    window.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
    // si se abre otra herramienta o cambia la asignación de líneas, este panel se cierra
    ['btnPcf', 'btnMeasure'].forEach(id => { const b = $(id); if (b) b.addEventListener('click', close, true); });
    document.querySelectorAll('#prbSub button, #ctlTabs button, #colMode button').forEach(b => b.addEventListener('click', close, true));
    $('flowChips').addEventListener('click', close, true);
    lista.addEventListener('change', close, true);
    if (expSlider) expSlider.addEventListener('input', close);
    window.__prepUI = { open, close, isOpen: () => !dlg.hidden, preparar, hoja };
  })();

