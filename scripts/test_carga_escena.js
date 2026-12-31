#!/usr/bin/env node
/* Prueba de «Cargar una cañería» en la página armada (Chromium sin ventana):
 *  1. exporta las líneas de la maqueta, las vuelve a cargar todas como reemplazo y compara: posición de cada pieza, materiales,
 *     uniones, espárragos y elementos de avance tienen que quedar igual;
 *  2. carga una línea nueva y una reemplazada con un cambio: entran en avance, materiales, exportar PCF y planos, y el avance que
 *     tenía la reemplazada queda;
 *  3. quitar y deshacer; el JSON en otro equipo; y el resguardo si con lo cargado la maqueta no abre. */
'use strict';
const fs = require('fs'), path = require('path');
const PAGE = path.resolve(__dirname, '..', 'dist', 'maqueta-skids-dilucion-offline.html');
let chromium;
try { ({ chromium } = require('playwright')); } catch (e) { console.error('Falta Playwright: npm i playwright && npx playwright install chromium'); process.exit(2); }
const mal = [], pide = (ok, t) => { if (!ok) mal.push(t); };

(async () => {
  if (!fs.existsSync(PAGE)) throw new Error('No está la página armada: corré primero python3 scripts/build.py');
  const browser = await chromium.launch();
  try {
    const nueva = async () => { const p = await (await browser.newContext({ viewport: { width: 420, height: 500 } })).newPage(); p.setDefaultTimeout(120000); p.on('pageerror', e => mal.push('error en la página: ' + e)); await p.goto('file://' + PAGE); await listo(p); return p; };
    const listo = p => p.waitForFunction(() => window.__ready === true);
    const y = async (p, fn, a) => { await Promise.all([p.waitForNavigation({ timeout: 45000 }).catch(async () => { throw new Error('no se recargó la página después de: ' + fn + '\n  aviso: ' + await p.evaluate(() => (document.getElementById('ctlMsg') || {}).textContent)); }), p.evaluate(([f, a]) => { setTimeout(() => (0, eval)(`(${f})`)(a), 30); }, [fn.toString(), a])]); await listo(p); };
    const foto = p => p.evaluate(() => {
      const U = window.__ctlUI, r3 = v => Math.round(v * 1000) / 1000, n = v => Array.isArray(v) ? v.map(n) : typeof v === 'number' ? Math.round(v * 100) / 100 : v;
      return {
        piezas: [...U.bocas.reg().values()].flatMap(r => r.comps.map((c, i) => JSON.stringify([r.id, i, c.t, c.d, n(c.ew), n(c.cw), n(c.brw)]))),
        materiales: U.buildMTO().flatMap(r => Object.entries(r.ids).map(([k, q]) => [r.area, r.origen, r.cat, r.desc, r.dn, k, r3(q)].join('|'))),
        uniones: U.uniones.list().map(j => [j.id, j.t, j.p.map(Math.round)].join('|')),
        espárragos: window.__bolts.list.map(j => [j.n, r3(j.L), r3(j.p.x), r3(j.p.y), r3(j.p.z)].join('|')),
        avance: U.items.map(i => `${i.id}:${i.meshes.length}`)
      };
    });
    const p = await nueva(), A = await foto(p);
    // 1) todas como reemplazo
    const arch = await p.evaluate(async () => {
      const P = window.MaquetaPCF, U = window.__ctlUI, reg = [...U.bocas.reg().values()];
      const fs = P.exportSet(reg, { mode: 'planta', skeyCfg: window.__MAQUETA_DATA__.PCF_SKEY }).files;
      await U.carga.abrir([new File([P.zip(fs)], 'todas.zip')]);
      return { n: reg.length, modos: U.carga.filas().map(f => f.r.modo), L: U.carga.filas().map(f => ({ id: f.r.id, reemplaza: true, ref: f.r.ref, archivo: f.r.archivo, fecha: new Date().toISOString(), area: f.r.area, spec: f.r.spec, comps: f.r.comps })) };
    });
    pide(arch.modos.length === arch.n && arch.modos.every(m => m === 'igual'), `el ZIP de la maqueta tendría que reconocerse igual: ${arch.modos}`);
    await y(p, L => { localStorage.setItem(window.__ctl.CARGA.key, JSON.stringify({ lineas: L })); location.reload(); }, arch.L);
    const B = await foto(p);
    Object.keys(A).forEach(k => { const a = A[k].slice().sort(), b = B[k].slice().sort(), d = a.filter((x, i) => x !== b[i]); pide(a.length === b.length && !d.length, `${k}: cambia al recargar todas las líneas (${a.length} → ${b.length}) ${d.slice(0, 2)}`); });
    await y(p, () => { localStorage.clear(); location.reload(); });
    // 2) una nueva y una reemplazada
    const base = await p.evaluate(async () => {
      const U = window.__ctlUI, P = window.MaquetaPCF, r = U.bocas.reg().get('SKS-L10');
      U.setState('SKS-L10', 'mon');
      const e = P.openEnds([...U.bocas.reg().values()], 'planta', { gap: 6 }).find(x => x.id === 'SKS-L10' && x.t === 'PIPE').p;
      const t = P.exportLine(r, { mode: 'planta', skeyCfg: window.__MAQUETA_DATA__.PCF_SKEY }).files[0].text;
      const f = v => v.toFixed(4), cano = (a, b) => `PIPE\r\n    END-POINT ${a.map(f).join(' ')} 1.5\r\n    END-POINT ${b.map(f).join(' ')} 1.5\r\n    ITEM-DESCRIPTION PIPE A53\r\n`;
      const largo = t.replace(new RegExp(`(END-POINT ${f(e[0])} ${f(e[1])} )${Math.floor(e[2])}\\.\\d+`), `$1${f(e[2] - 100)}`);
      const otra = `UNITS-BORE INCH\r\nUNITS-CO-ORDS MM\r\nPIPELINE-REFERENCE PRUEBA-01\r\n    PIPING-SPEC AES-CS150-A53\r\n` + cano([e[0], e[1], e[2] - 100], [e[0], e[1] - 700, e[2] - 100]);
      await U.carga.abrir([new File([largo], 'SKS-L10.pcf'), new File([otra], 'PRUEBA-01.pcf')]);
      const F = U.carga.filas(); const out = F.map(x => [x.r.id, x.r.modo, x.on].join());
      F.forEach(x => { x.on = true; }); return out;
    });
    pide(base[0] === 'SKS-L10,reemplaza,false', `reemplazo: ${base[0]}`);
    pide(/^PRUEBA-01,nueva/.test(base[1]), `nueva: ${base[1]}`);
    await y(p, () => window.__ctlUI.carga.cargar());
    const est = q => q.evaluate(async () => {
      const U = window.__ctlUI, reg = U.bocas.reg(), m = id => { const r = reg.get(id); return r ? Math.round(r.comps.filter(c => c.t === 'PIPE').reduce((s, c) => s + Math.hypot(...[0, 1, 2].map(k => c.ew[0][k] - c.ew[1][k])), 0)) : 0; };
      const mto = id => Math.round(U.buildMTO().reduce((s, r) => s + (r.unit === 'm' && r.ids[id] ? r.ids[id] * 1000 : 0), 0));
      return { L10: m('SKS-L10'), nueva: m('PRUEBA-01'), mtoL10: mto('SKS-L10'), mtoNueva: mto('PRUEBA-01'), av: [U.stateOf('SKS-L10'), U.stateOf('PRUEBA-01')].join(), item: U.items.some(i => i.id === 'PRUEBA-01'), une: U.uniones.list().some(j => [j.a, j.b].sort().join() === 'PRUEBA-01,SKS-L10'), pcf: reg.has('PRUEBA-01') && /PIPELINE-REFERENCE PRUEBA-01/.test(window.MaquetaPCF.exportLine(reg.get('PRUEBA-01'), {}).files[0].text) };
    });
    const c1 = await est(p), largo0 = c1.L10 - 100;
    pide(c1.nueva === 700 && c1.mtoNueva === 700 && c1.mtoL10 === c1.L10, `materiales de lo cargado: ${JSON.stringify(c1)}`);
    pide(c1.av === 'mon,pen', `avance: ${c1.av}`); pide(c1.item && c1.une && c1.pcf, `avance, unión o PCF: ${JSON.stringify(c1)}`);
    const pla = await p.evaluate(async () => {
      document.querySelector('#matSub [data-s="pla"]').click(); document.getElementById('btnPlanos').click();
      for (let i = 0; i < 400; i++) { await new Promise(r => setTimeout(r, 50)); const e = window.__planosUI.estado(); if (e.M0 && !e.ocupado && e.sel) { const reg = window.__ctlUI.bocas.reg(), g = [...e.M0.graph.components.values()].filter(c => c.parameters.lineNumber === 'PRUEBA-01'), c = reg.get('PRUEBA-01').comps[0]; return [e.lineas, reg.size, g.length === 1 && c.ew.every(p => g[0].ports.some(q => Math.hypot(q.position.x - p[0], q.position.y - p[1], q.position.z - p[2]) < 0.1)), document.getElementById('plaLista').textContent.includes('PRUEBA-01')]; } }
      return null;
    });
    pide(pla && pla[0] === pla[1] && pla[2] && pla[3], `planos: ${pla}`);
    // 3) otro equipo, quitar, deshacer y resguardo
    const js = await p.evaluate(() => ({ tipo: 'canerias-maqueta', lineas: window.__ctlUI.carga.locales() }));
    const q = await nueva(); await y(q, j => window.__ctlUI.importEstado(j), js);
    const c2 = await est(q); pide(c2.L10 === c1.L10 && c2.nueva === 700, `otro equipo: ${JSON.stringify(c2)}`); await q.context().close();
    await y(p, () => { const b = document.querySelector('.cg-g[data-id="SKS-L10"] [data-act="sacar"]'); b.click(); b.click(); });
    let c = await est(p); pide(c.L10 === largo0 && c.nueva === 700 && c.av === 'mon,pen', `quitar: ${JSON.stringify(c)} (${largo0})`);
    await y(p, () => document.querySelector('#cgLista [data-act="des"]').click());
    c = await est(p); pide(c.L10 === c1.L10, `deshacer: ${JSON.stringify(c)}`);
    await y(p, () => { localStorage.setItem(window.__ctl.CARGA.flag, '9'); location.reload(); });
    c = await est(p); pide(c.L10 === largo0 && !c.nueva, `resguardo: ${JSON.stringify(c)}`);
    pide(await p.evaluate(() => window.__ctlUI.carga.locales().length === 2), 'el resguardo no tiene que borrar lo guardado');
    if (mal.length) throw new Error('Cargar cañerías (pcf-carga.js, scene/25, scene/47 y ui/58):\n  ' + mal.join('\n  '));
    console.log(`OK · carga en la página: ${arch.n} líneas vueltas a cargar sin diferencias, una nueva, una reemplazada, otro equipo, quitar y deshacer`);
  } finally { await browser.close(); }
})().catch(e => { console.error(e.message || e); process.exit(1); });
