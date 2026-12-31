#!/usr/bin/env node
/* Prueba de la escena 3D ("foto de la escena").
 *
 * Abre la página armada (dist/maqueta-skids-dilucion-offline.html) en Chromium sin ventana y saca una foto de todo
 * lo que dibuja la maqueta, antes de que se fusionen las mallas para ganar velocidad:
 *   - cada pieza: capa, tag/línea, tipo de geometría con sus medidas, material, visible y su posición, giro y escala
 *     en la planta (matriz de mundo);
 *   - cada dato de inspector (userData.info) y cada etiqueta con su texto y ubicación;
 *   - después de cargar: uniones bridadas con espárragos (DN, cantidad, diámetro, largo), elementos del semáforo de
 *     avance con su cantidad de mallas y el MTO completo (cantidades por renglón y por elemento).
 *
 * Después la compara con la foto guardada en scripts/escena-foto.json.gz. Las medidas se guardan redondeadas a 0,1 mm
 * y se comparan con tolerancia de 0,2 mm (0,001 en cantidades del MTO), así un redondeo distinto en el código no cuenta
 * como diferencia. Las medidas propias de una geometría armada a mano (válvulas, codos) entran en una suma de control:
 * ahí cualquier cambio de 0,1 mm o más aparece como pieza que falta y pieza nueva. El orden en que se arman las piezas no importa.
 *
 * Uso:
 *   node scripts/test_escena.js               compara con la foto guardada (sale con error si hay diferencias)
 *   node scripts/test_escena.js --actualizar  guarda la foto actual como la nueva referencia
 *   node scripts/test_escena.js --todo        lista todas las diferencias (sin --todo muestra hasta 40 por grupo)
 * Hace falta Node.js con Playwright y Chromium (npm i playwright && npx playwright install chromium).
 * Antes hay que armar la página: python3 scripts/build.py
 */
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..');
const PAGE = path.join(ROOT, 'dist', 'maqueta-skids-dilucion-offline.html');
const FOTO = path.join(__dirname, 'escena-foto.json.gz');
const args = process.argv.slice(2);
const ACTUALIZAR = args.includes('--actualizar');
const TODO = args.includes('--todo');

let chromium;
try { ({ chromium } = require('playwright')); } catch (e) {
  console.error('Falta Playwright: npm i playwright && npx playwright install chromium');
  process.exit(2);
}

/* Corre dentro de la página, antes de que cargue la maqueta. scene/70 llama a window.__fotoEscena(scene, THREE)
   con la escena recién armada, antes de fusionar mallas. */
function gancho() {
  window.__fotoEscena = (scene, THREE) => {
    const r4 = v => Math.round(v * 1e4) / 1e4;   // 0,1 mm
    const num = v => (typeof v === 'number' ? r4(v) : v);
    const plain = o => {
      const out = {};
      Object.keys(o || {}).sort().forEach(k => {
        const v = o[k];
        if (v == null || typeof v === 'function') return;
        if (typeof v === 'number') out[k] = r4(v);
        else if (typeof v === 'string' || typeof v === 'boolean') out[k] = v;
        else if (Array.isArray(v) && v.every(x => x == null || ['string', 'number', 'boolean'].includes(typeof x))) out[k] = v.map(num);
      });
      return out;
    };
    const geoSig = g => {
      if (!g) return '';
      if (g.parameters) {
        const p = plain(g.parameters);
        return g.type + JSON.stringify(p);
      }
      const pos = g.attributes && g.attributes.position;
      if (!pos) return g.type;
      // geometría armada a mano: cantidad de vértices + caja + suma de coordenadas (0,1 mm)
      let s = 0, sx = 0;
      const a = pos.array;
      for (let i = 0; i < a.length; i++) { const v = Math.round(a[i] * 1e4); s += v; sx += v * ((i % 3) + 1); }
      if (!g.boundingBox) g.computeBoundingBox();
      const b = g.boundingBox;
      return `${g.type}{n:${pos.count},i:${g.index ? g.index.count : 0},b:[${[b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z].map(r4)}],s:${s},t:${sx}}`;
    };
    const matSig = m => {
      if (!m) return '';
      if (Array.isArray(m)) return m.map(matSig).join('+');
      return [m.type, m.color ? m.color.getHexString() : '', m.transparent ? r4(m.opacity) : 1, m.side || 0, m.visible === false ? 'oculto' : ''].join(':');
    };
    scene.updateMatrixWorld(true);
    const piezas = [], datos = [], textos = [];
    const ctx = o => {
      let layer = '', tag = '', vis = true;
      for (let p = o; p; p = p.parent) {
        const u = p.userData || {};
        if (!layer && u.layer) layer = u.layer;
        const i = u.info;
        if (!tag && i && (i.tag || i.ln || i.t)) tag = i.tag || i.ln || i.t;
        if (p.visible === false) vis = false;
      }
      return { layer, tag, vis };
    };
    const mw = o => o.matrixWorld.elements.map(r4);
    scene.traverse(o => {
      const c = ctx(o);
      if (o.isCSS2DObject) {
        const e = o.element;
        textos.push({ k: [c.layer, (e && e.textContent || '').trim().replace(/\s+/g, ' '), e ? e.className : ''].join('|'), v: mw(o).slice(12, 15) });
        return;
      }
      if (o.userData && o.userData.info) datos.push({ k: [c.layer, JSON.stringify(plain(o.userData.info))].join('|'), v: mw(o).slice(12, 15) });
      if (!o.geometry) return;
      const kind = o.isInstancedMesh ? 'inst' : o.isMesh ? 'mesh' : o.isLineSegments ? 'lseg' : o.isLine ? 'line' : o.isPoints ? 'pts' : o.type;
      const u = o.userData || {};
      const k = [kind, c.layer, c.tag, geoSig(o.geometry), matSig(o.material), c.vis ? '' : 'oculto', u.vflg ? 'vflg' : '', u.pipeLen ? 'L' + r4(u.pipeLen) : ''].join('|');
      let v = mw(o);
      if (o.isInstancedMesh) {
        // cada instancia: matriz completa, ordenadas
        const m = new THREE.Matrix4(), w = new THREE.Matrix4();
        const inst = [];
        for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); w.multiplyMatrices(o.matrixWorld, m); inst.push(w.elements.map(r4).join(',')); }
        inst.sort();
        v = v.concat([o.count]);
        piezas.push({ k: k + '|inst:' + inst.join(';'), v });
        return;
      }
      piezas.push({ k, v });
    });
    window.__fotoPre = { piezas, datos, textos };
  };
}

async function sacarFoto() {
  if (!fs.existsSync(PAGE)) throw new Error('No está la página armada: corré primero python3 scripts/build.py');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errores = [];
    page.on('pageerror', e => errores.push(String(e)));
    await page.addInitScript(gancho);
    await page.addInitScript(() => { try { localStorage.clear(); } catch (e) {} });
    await page.goto('file://' + PAGE);
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
    if (errores.length) throw new Error('La página tiró errores al cargar:\n' + errores.join('\n'));
    const fallidos = await page.evaluate(() => (window.__ctl && window.__ctl.PCF_AJUSTES_FALLIDOS) || []);
    if (fallidos.length) throw new Error('Ajustes de obra sin aplicar porque el PCF del spool cambió (revisar los números de pieza en 45-interconexiones-obra.js):\n' +
      fallidos.map(x => `  ${x.key}\n    esperado:   ${x.esperada}\n    encontrado: ${x.encontrada}`).join('\n'));
    const foto = await page.evaluate(() => {
      const r4 = v => Math.round(v * 1e4) / 1e4;
      const pre = window.__fotoPre;
      if (!pre) return null;
      const B = window.__bolts || { list: [] };
      const uniones = B.list.map(j => ({ k: [j.layer, r4(j.od), j.n, r4(j.d)].join('|'), v: [j.p.x, j.p.y, j.p.z, j.ax.x, j.ax.y, j.ax.z, j.L].map(r4) }));
      const U = window.__ctlUI;
      const avance = U.items.map(it => ({ k: [it.id, it.name, it.area, it.grp, U.stateOf(it.id)].join('|'), v: [it.meshes.length] }));
      const mto = [];
      U.buildMTO().forEach(r => {
        const base = [r.area, r.origen, r.fuente, r.cat, r.desc, r.dn, r.unit].join('|');
        mto.push({ k: base + '|total', v: [r4(r.qty)] });
        Object.entries(r.ids || {}).forEach(([id, q]) => mto.push({ k: base + '|' + id, v: [r4(q)] }));
      });
      return Object.assign({}, pre, { uniones, avance, mto });
    });
    if (!foto) throw new Error('La escena no llamó a window.__fotoEscena: falta el gancho en src/js/scene/70-detalle-render-registro.js');

    // Sombras bajo demanda: después de cambiar la maqueta (despiece y una capa) y mover solo la cámara, la imagen tiene
    // que ser la misma que con el mapa de sombras recién dibujado. Si no, quedaron sombras viejas.
    const cam = (p, t) => page.evaluate(([p, t]) => window.__maquetaView.setCamera(p, t), [p, t]).then(() => page.waitForTimeout(700));
    await cam([2, 6, 12], [3.5, 1, 4]);
    await page.evaluate(() => { const e = document.getElementById('expSlider'); e.value = 100; e.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.waitForTimeout(2500);
    await page.evaluate(() => { const c = [...document.querySelectorAll('input[type=checkbox]')].find(x => /Tanques TK/.test(x.parentElement.textContent)); if (c) c.click(); });
    await page.waitForTimeout(600);
    await cam([-3, 7, 10], [3.5, 1.5, 4]);
    const canvas = page.locator('canvas').first();
    const antes = await canvas.screenshot();
    await page.evaluate(() => window.__maquetaView.renderNow());
    await page.waitForTimeout(300);
    const despues = await canvas.screenshot();
    if (!antes.equals(despues)) throw new Error('Sombras viejas: después de cambiar la maqueta y mover la cámara, el mapa de sombras no se volvió a dibujar (ver requestRender en src/js/ui/05-buscador-medicion-render.js)');
    // Simulador de válvulas: la red sale de la cañería dibujada; si se corta un camino o una válvula cambia, se nota acá
    const val = await page.evaluate(() => {
      const V = window.__valvUI, mal = [];
      if (!V) return ['no está el simulador de válvulas'];
      V.open();
      const R = V.red(), tag = t => R.valves.find(v => v.tag === t), pieza = (id, i) => R.N.comps.findIndex(c => c.id === id && c.i === i);
      const abrir = l => { V.preset('marcha'); l.forEach(t => { const v = tag(t); if (v) v.open = true; else mal.push('no está la válvula ' + t); }); return V.calcular().avisos.map(a => a.txt); };
      const igual = (n, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) mal.push(`${n}: ${JSON.stringify(a)} en vez de ${JSON.stringify(b)}`); };
      igual('sin encontrar', R.falta, []);
      igual('avisos en marcha', abrir([]), []);
      ['A', 'S'].forEach(k => {
        const p = `SK${k}-`, otro = k === 'A' ? 'TK-01' : 'TK-02';
        // succión de la bomba A: entrada del tanque, cruce con L06 y las dos succiones
        const b = V.aislar(pieza(p + 'L07', 1)).borde.filter(x => x.ks.length).map(x => x.v.tag).sort();
        igual('aislar ' + p + 'L07', b, ['L05-V1', 'L06-V2', 'L07-V1', 'L08-V1'].map(t => p + t));
        // el retorno cuenta como entrada desde el tanque
        const rt = V.aislar(pieza(p + 'L04', 6)).borde.find(x => x.v.tag === p + 'L04-V2');
        if (!rt || !rt.ks.length) mal.push(`${p}L04: no pide cerrar la válvula de retorno`);
        // con el bypass drenando al colector y el colector abierto al tanque, el agua entra al tanque
        const av = abrir([p + 'L02-V1', p + 'L02-V2', p + 'L06-V1']);
        if (!av.some(t => t.startsWith('Llega agua demi al tanque ' + otro))) mal.push(`${p}: no avisa que el agua demi llega al ${otro} (${av.join('; ')})`);
        // el vaciado del tanque llega al resumidero solo con las dos válvulas abiertas
        const sale = l => { abrir(l); return V.calcular().sale.some(x => x.txt.includes('OBRA-VAC-SUM-' + k)); };
        igual('resumidero ' + k, [sale([p + 'L06-V1']), sale([p + 'L06-V1', 'OBRA-HV-VAC-SUM-' + k]), sale([p + 'L06-V2', 'OBRA-HV-VAC-SUM-' + k])], [false, true, true]);
      });
      // cerrar lo que pide «Aislar» tiene que aislar cualquier pieza
      const suelta = [];
      R.N.comps.forEach((c, ci) => {
        R.valves.forEach(v => { v.open = true; });
        const s = V.aislar(ci); if (s.fuentes.length) return;
        s.borde.forEach(b => { if (b.ks.length) b.v.open = false; });
        if (V.aislar(ci).llega.length) suelta.push(`${c.id}#${c.i}`);
      });
      igual('piezas que quedan con producto', suelta, []);
      V.preset('marcha'); V.close();
      return mal;
    });
    if (val.length) throw new Error('Simulador de válvulas (src/js/ui/80-simulador-valvulas.js):\n  ' + val.join('\n  '));
    // Planos ortogonales: medidas de tanques, bombas, perfiles y bateas, que el despiece (acá al 100%) no los corra, la
    // cañería completa y una lámina con una cota elegida tocando
    const pla = await page.evaluate(async () => {
      const mal = [], U = window.__planosUI, $ = id => document.getElementById(id);
      const listo = async () => { for (let i = 0; i < 400; i++) { await new Promise(r => setTimeout(r, 50)); const e = U.estado(); if (e.M0 && !e.ocupado && e.sel) return; } mal.push('no terminó de armarse'); };
      if (!U) return ['no está la pantalla de planos'];
      document.querySelector('#matSub [data-s="pla"]').click();
      $('btnPlanos').click(); await listo();
      const { M0 } = U.estado(), un = id => M0.unidades.find(u => u.id === id);
      const caja = its => ['x', 'y', 'z'].map(k => { const v = its.flatMap(i => i.solids.flat()).map(q => q[k]); return [Math.min(...v), Math.max(...v)]; });
      const pide = (n, its, eje, a, b) => { if (!its || !its.length) { mal.push('falta ' + n); return; } const c = caja(its)[eje]; if (Math.abs(c[0] - a) > 0.15 || Math.abs(c[1] - b) > 0.15) mal.push(`${n}: ${c} en vez de ${a},${b}`); };
      const cuerpo = t => { const u = un('Tanques|' + t); return u && u.items.filter(i => i.center); };
      pide('cuerpo TK-02 en X', cuerpo('TK-02'), 0, 4750, 6050);
      pide('cuerpo TK-02 en Y', cuerpo('TK-02'), 1, -1500, -200);
      pide('cuerpo TK-02 en Z', cuerpo('TK-02'), 2, 743.8, 2443.8);
      pide('cuerpo TK-01 en Z', cuerpo('TK-01'), 2, 463.8, 2163.8);
      const est = M0.unidades.find(u => u.grupo === 'Estructura' && u.zona === 'Soda');
      pide('estructura soda en X', est && est.items, 0, 5299, 5901);
      const bombas = M0.unidades.filter(u => u.grupo === 'Bombas').map(u => u.nombre).join();
      if (bombas !== 'P-1007A,P-1007B,P-1057A,P-1057B') mal.push('bombas: ' + bombas);
      if (M0.unidades.some(u => !u.zona)) mal.push('piezas sin zona: ' + M0.unidades.filter(u => !u.zona).map(u => u.id));
      // Bateas: interior 2840 × 8050, corona +400, y piso terminado de 120 a 80 mm sobre el fondo de cada una
      const bat = (z, x, fondo) => {
        const b = un('Bateas|Batea ' + z);
        if (!b) { mal.push('falta la batea ' + z); return; }
        const en = id => b.items[0].points.find(q => q.key.endsWith(':' + id)).p.join();
        [['ext1', [x - 150, -8200, 400]], ['ext4', [x + 2990, 150, 400]], ['int1', [x, -8050, 400]], ['int4', [x + 2840, 0, 400]],
          ['piso1', [x, -8050, fondo + 120]], ['piso4', [x + 2840, 0, fondo + 80]], ['canal1', [x + 2665, -8050, fondo + 80]], ['res', [x + 2595, -5400, fondo + 80]]]
          .forEach(([id, p]) => { if (en(id) !== p.join()) mal.push(`batea ${z} ${id}: ${en(id)} en vez de ${p}`); });
        pide('tapial ' + z, b.items.slice(0, 1), 2, fondo, 400);
      };
      bat('Ácido', 0, 0); bat('Soda', 4000, 280);
      if (M0.malas.length || M0.avisos.length) mal.push('cañería: ' + M0.malas.concat(M0.avisos));
      const L = new Set([...M0.graph.components.values()].map(c => c.parameters.lineNumber));
      if (L.size !== U.estado().lineas) mal.push(`líneas en los planos: ${L.size} de ${U.estado().lineas}`);
      // Zona, hoja del perfil, y una cota entre las dos bombas con dos toques
      [...$('plaZonas').children].find(b => b.dataset.z === 'Soda').click(); await listo();
      const i = U.estado().hojas.findIndex(h => /^Perfil/.test(h.name));
      if (i < 0) return mal.concat('no está la hoja del perfil');
      $('plaHojas').children[i].click();
      document.querySelector('#plaCotas [data-c="dim"]').click();
      const toca = k => {
        const h = U.estado().hojas[i], r = $('plaPapelV').getBoundingClientRect(), p = h.dimTargets[0].points.find(q => q.key === k).at;
        $('plaPapelV').dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + p[0] * r.width / h.width, clientY: r.top + (h.height - p[1]) * r.width / h.width }));
      };
      toca('r:P-1057A'); toca('r:P-1057B');
      await new Promise(r => setTimeout(r, 750)); await listo();
      if (!U.estado().hojas[i].prims.some(p => p.k === 'text' && p.s === '1296')) mal.push('no salió la cota de 1296 entre las bombas de soda');
      if ($('plaDxf').disabled || $('plaPdf').disabled) mal.push('no deja bajar el plano');
      $('plaX').click();
      if (!$('planosDlg').hidden) mal.push('no cierra');
      // Trazado simulado: el spool en previsualización sale de trazos, donde está, y se va con él
      const P = window.__ctlUI.pcfPrev, pcf = a => a.map(([t, ...ps]) => `${t}\r\n${ps.map(p => `    END-POINT ${p.join(' ')} 2\r\n`).join('')}    ITEM-DESCRIPTION ${t} 2\r\n`).join('');
      P.load('Retorno nuevo.pcf', 'UNITS-BORE INCH\r\nUNITS-CO-ORDS MM\r\nPIPELINE-REFERENCE X\r\n' + pcf([['PIPE', [0, 0, 0], [0, 0, 900]]]));
      [['pcfOx', 7000], ['pcfOy', -3500], ['pcfOz', 1000]].forEach(([k, v]) => { $(k).value = v; $(k).dispatchEvent(new Event('input')); });
      const sims = () => [...U.estado().M0.graph.components.values()].filter(c => c.parameters.lineNumber === 'Retorno-nuevo');
      const trazos = () => U.estado().hojas.some(h => h.prims.some(p => p.layer === 'SIMULADO'));
      $('btnPlanos').click(); await listo();
      const z = sims().flatMap(c => c.ports.map(p => p.position.toArray().map(Math.round).join())).sort().join(' ');
      if (z !== '7000,-3500,1000 7000,-3500,1900' || !trazos()) mal.push('trazado simulado: ' + z + ' ' + trazos());
      if (!U.estado().hojas.some(h => h.prims.some(p => p.k === 'text' && p.s === 'Retorno-nuevo · 2" (simulado)'))) mal.push('el trazado simulado no lleva nombre');
      $('plaX').click(); $('pcfClear').click(); $('btnPlanos').click(); await listo();
      if (sims().length || trazos()) mal.push('el trazado simulado quedó en el plano después de quitarlo');
      $('plaX').click();
      localStorage.removeItem('maqueta-planos-v1');
      return mal;
    });
    if (pla.length) throw new Error('Planos ortogonales (src/js/planos-escena.js y ui/75-planos.js):\n  ' + pla.join('\n  '));
    // Pestañas: cada una abre solo su contenido, volver a tocarla cierra el panel y el cuadro de datos aparece solo con una pieza
    const tabs = await page.evaluate(() => {
      const mal = [], side = document.getElementById('side'), bs = [...document.querySelectorAll('#ctlTabs button')];
      document.getElementById('sideX').click();
      if (bs.length !== 5) mal.push('no hay 5 pestañas');
      bs.forEach(b => {
        b.click();
        const v = [...document.querySelectorAll('.tabp')].filter(p => !p.hidden).map(p => p.id);
        if (side.hidden || v.join() !== 'tab-' + b.dataset.tab) mal.push(`${b.dataset.tab}: se ve ${v.join() || 'nada'}`);
        b.click();
        if (!side.hidden) mal.push(`${b.dataset.tab}: no se cierra`);
      });
      document.querySelectorAll('#matSub button').forEach(b => { b.click(); if (document.getElementById('mat-' + b.dataset.s).hidden) mal.push('Material: no abre ' + b.dataset.s); });
      window.__ctlUI.setTab('pend');
      if (document.getElementById('tab-av').hidden) mal.push('los pendientes no abren en Avance');
      window.__ctlUI.setTab('capas');
      if (document.getElementById('info').innerHTML) mal.push('el cuadro de datos se ve sin pieza elegida');
      return mal;
    });
    if (tabs.length) throw new Error('Pestañas (src/js/ui/10-panel-obra.js):\n  ' + tabs.join('\n  '));
    // Capas por grupo y leyenda: el grupo apaga todo y al volver recupera lo que tenía; la leyenda sale solo si los colores dicen algo
    const capas = await page.evaluate(() => {
      const mal = [], ls = () => [...document.querySelectorAll('#layers [data-l]')].map(c => +c.checked).join(''), g = k => document.querySelector(`#layers [data-g=${k}]`);
      const uno = document.querySelectorAll('#layers [data-l]'); if (uno.length !== 15 || new Set([...uno].map(c => c.dataset.l)).size !== 15) mal.push('no están las 15 capas');
      const antes = ls();
      ['civ', 'eq', 'pip', 'rot'].forEach(k => {
        const hijas = () => [...g(k).closest('.lg').querySelectorAll('[data-l]')].filter(c => c.checked).length, n = hijas();
        g(k).click(); if (n ? hijas() : !hijas()) mal.push(`el grupo ${k} no cambió`);
        g(k).click(); if (hijas() !== n) mal.push(`el grupo ${k} no volvió a lo que tenía`);
      });
      if (ls() !== antes) mal.push('las capas no quedaron como estaban');
      const ley = document.getElementById('leyenda'), U = window.__ctlUI;
      [['obra', 0], ['pid', 7], ['av', 5], ['ab', 3], ['tp', U.TP().packs.length + 2], ['obra', 0]].forEach(([m, n]) => {
        U.setColMode(m); const hay = ley.hidden ? 0 : ley.querySelectorAll('span').length;
        if (hay !== n) mal.push(`leyenda en modo ${m}: ${hay} colores, van ${n}`);
      });
      return mal;
    });
    if (capas.length) throw new Error('Capas y leyenda (src/js/ui/00-visor.js):\n  ' + capas.join('\n  '));
    // Toda la cañería del skid va con su línea: lo que cae en «estructura del skid» queda transparente en Pruebas
    const sueltas = await page.evaluate(() => ['SKID-A', 'SKID-S'].flatMap(id => window.__ctlUI.items.find(i => i.id === id).meshes.filter(m => {
      let capa = null, info = null; for (let p = m; p; p = p.parent) { capa = capa || p.userData.layer; info = info || p.userData.info; }
      return !info && (capa === 'pip' || capa === 'val');
    }).map(m => `${id}: pieza de ${m.userData.layer} en ${m.getWorldPosition(m.position.clone()).toArray().map(v => v.toFixed(2))}`)));
    if (sueltas.length) throw new Error(`Cañería sin línea (src/js/scene/30-skids.js): ${sueltas.length}\n  ` + sueltas.slice(0, 8).join('\n  '));
    // Te de dilución: agua demi hasta la te y diluido desde su centro, en P&ID y en Pruebas; en obra, todo el mismo caño
    const dil = await page.evaluate(() => {
      const U = window.__ctlUI, mal = [], it = id => U.items.find(i => i.id === id), col = m => m.material.color.getHex().toString(16);
      const inf = m => { let p = m; while (p && !p.userData.info) p = p.parent; return (p && p.userData.info) || {}; };
      [['SKA', 'SKA-L01-HRL', 'PEND-SAL-A'], ['SKS', 'SKS-L01-B', 'OBRA-SAL-S']].forEach(([k, salida, obra]) => {
        const te = it(k + '-L01').meshes.filter(m => /^Te de dilución/.test(inf(m).t || '')), de = r => te.find(m => r.test(inf(m).svc));
        const agua = de(/^Agua/), sale = de(/dilu/), ramal = de(/(98|48) %/);
        if (te.length !== 3 || !agua || !sale || !ramal) { mal.push(`${k}: la te no tiene sus tres partes`); return; }
        U.setColMode('tp');
        const c = col(sale), tramo = [...it(salida).meshes, ...it(k + '-L14').meshes, ...it(obra).meshes];
        if (c === col(agua) || tramo.some(m => col(m) !== c)) mal.push(`${k}: en Pruebas lo diluido no va todo de un color propio`);
        U.setColMode('pid'); if (new Set([agua, sale, ramal].map(col)).size !== 3) mal.push(`${k}: en P&ID la te no muestra los tres fluidos`);
        U.setColMode('obra'); if (new Set([agua, sale, ramal].map(col)).size !== 1) mal.push(`${k}: en obra la te cambió de color`);
      });
      U.setColMode('tp'); const ley = document.getElementById('leyenda').textContent;
      if (!/Ácido diluido 2,5–4 %/.test(ley) || !/Soda diluida 3,2–4 %/.test(ley)) mal.push('la leyenda no nombra lo diluido');
      U.setColMode('obra');
      return mal;
    });
    if (dil.length) throw new Error('Te de dilución (src/js/scene/30-skids.js, src/js/ui/50-pruebas.js):\n  ' + dil.join('\n  '));
    // Planillas CSV de Material → Consulta: por línea y por vista; las líneas suman lo mismo que el general
    const plan = await page.evaluate(() => {
      const U = window.__ctlUI, mal = [], q = s => document.querySelector(s), B = window.Blob, dl = HTMLAnchorElement.prototype.click;
      let txt = null, nom = '';
      // el texto se toma al armar el Blob: así corre de un tirón, sin esperar un cuadro de dibujo por planilla
      window.Blob = function (p, o) { txt = p.join(''); return new B(p, o); }; HTMLAnchorElement.prototype.click = function () { nom = this.download; };
      const bajar = b => { txt = null; b.click(); if (txt === null) throw new Error('no bajó nada: ' + b.textContent); return { nom, f: txt.split('\r\n') }; };
      const n = (t, k) => +(t.f[0].match(new RegExp('(\\d+) ' + k)) || [])[1], vista = v => q(`#mqChips [data-v="${v}"]`).click(), top = k => q(`#mqCards [data-csv="${k}"]`);
      const cano = f => f.slice(2).map(r => r.split(';')).filter(r => r[3] === '"Cañería"').reduce((s, r) => s + +r[6].replace(/"/g, '').replace(',', '.'), 0);
      U.setTab('mto'); q('#matSub [data-s=mq]').click();
      try {
        const g = {}, sk = {};
        vista('gen'); for (const k of ['mto', 'cortes', 'uniones']) g[k] = bajar(top(k));
        if (g.mto.f.length - 2 !== U.mtoRows().length || g.mto.f.length < 50) mal.push('el CSV general no trae todos los renglones');
        for (const v of ['A', 'S', 'obra']) { vista(v); for (const k of ['cortes', 'uniones']) sk[k] = (sk[k] || 0) + n(bajar(top(k)), k === 'cortes' ? 'cortes' : 'juntas'); }
        if (sk.cortes !== n(g.cortes, 'cortes') || sk.uniones !== n(g.uniones, 'juntas')) mal.push(`las vistas no suman el general: ${JSON.stringify(sk)}`);
        vista('lin'); let c = 0, u = 0, m = 0;
        for (const ln of document.querySelectorAll('.mq-ln:not(.mq-ex)')) {
          const id = ln.dataset.id, b = k => ln.querySelector(`[data-csv="${k}"]`); if (!ln.querySelector('[data-act=ver]')) continue;
          const t = bajar(b('mto')); m += cano(t.f);
          if (!t.nom.startsWith('MTO-' + id.replace(/[^\w-]+/g, '_'))) mal.push(`${id}: nombre ${t.nom}`);
          for (const k of ['cortes', 'uniones']) if (b(k)) {
            const x = bajar(b(k)); if (!x.f[2].startsWith(`"${id}";`)) mal.push(`${id}: ${k} trae otra línea`);
            if (k === 'cortes') c += n(x, 'cortes'); else u += n(x, 'juntas');
          }
        }
        if (c !== n(g.cortes, 'cortes') || u !== n(g.uniones, 'juntas')) mal.push(`las líneas no suman el general: ${c} cortes, ${u} juntas`);
        if (Math.abs(m - cano(g.mto.f)) > 0.5) mal.push(`caño por línea ${m.toFixed(2)} m, general ${cano(g.mto.f).toFixed(2)} m`);
        vista('gen'); q('#mqQ').value = 'brida 2'; q('#mqQ').dispatchEvent(new Event('input'));
        const b = bajar(top('mto')); if (b.f.length >= g.mto.f.length || top('cortes')) mal.push('la búsqueda no filtra el CSV');
      } catch (e) { mal.push(e.message); }
      window.Blob = B; HTMLAnchorElement.prototype.click = dl; q('#mqQ').value = ''; q('#mqQ').dispatchEvent(new Event('input')); vista('gen'); U.setTab('capas');
      return mal;
    });
    if (plan.length) throw new Error('Planillas CSV (src/js/ui/30-mto.js):\n  ' + plan.join('\n  '));
    // Pendientes: resueltos al final, modificar, eliminar y el JSON de ida y vuelta
    const pend = await page.evaluate(() => {
      const U = window.__ctlUI, mal = [], $ = (q, r = document) => r.querySelector(q), conf = window.confirm, dl = HTMLAnchorElement.prototype.click, cou = URL.createObjectURL;
      const ids = () => [...document.querySelectorAll('#pnList .pn')].map(c => c.dataset.id), card = id => $(`#pnList .pn[data-id="${id}"]`), act = (id, a) => $(`[data-act="${a}"]`, card(id));
      const esp = (n, a, b) => { if (String(a) !== String(b)) mal.push(`${n}: ${a} en vez de ${b}`); };
      const orden = 'P-01,P-02,P-07,P-03,P-04,P-05,P-06';
      let bl = null; URL.createObjectURL = b => { bl = b; return 'blob:x'; }; HTMLAnchorElement.prototype.click = () => {};
      const bajar = () => { U.exportEstado(); return bl.text().then(t => JSON.parse(t)); };
      window.confirm = () => true;
      U.setTab('av'); esp('orden', ids(), orden);
      return bajar().then(inicial => {
        act('P-01', 'res').click(); esp('resuelto al final', ids(), 'P-02,P-07,P-01,P-03,P-04,P-05,P-06');
        if (act('P-01', 'ed') || !act('P-01', 'del')) mal.push('un resuelto tiene que poder eliminarse, no modificarse');
        act('P-01', 'res').click(); esp('vuelta a abierto', ids(), orden);
        act('P-02', 'ed').click();
        const t = $('[data-k="t"]', card('P-02')); t.value = 'Título <b>nuevo</b>'; t.dispatchEvent(new Event('input', { bubbles: true }));
        act('P-01', 'res').click(); esp('lo escrito sigue al tocar otro', $('[data-k="t"]', card('P-02')).value, 'Título <b>nuevo</b>'); act('P-01', 'res').click();
        act('P-02', 'ok').click(); esp('título', $('.pn-t', card('P-02')).textContent, 'Título <b>nuevo</b>');
        act('P-03', 'del').click(); act('P-07', 'del').click(); esp('eliminados', ids(), 'P-01,P-02,P-04,P-05,P-06');
        if (U.pins.some(p => p.P.id === 'P-07')) mal.push('quedó el pin de un eliminado');
        return bajar().then(j => {
          U.importEstado(inicial); esp('un JSON con todos los pendientes los repone', ids(), orden);
          U.importEstado(j); esp('el JSON lleva los eliminados', ids(), 'P-01,P-02,P-04,P-05,P-06');
          esp('el JSON lleva lo modificado', U.PUNCH.find(P => P.id === 'P-02').t, 'Título <b>nuevo</b>');
          U.importEstado(inicial); act('P-02', 'ed').click();
          const o = inicial.pendientes.find(p => p.id === 'P-02'), f = $('[data-k="t"]', card('P-02')); f.value = o.titulo; f.dispatchEvent(new Event('input', { bubbles: true })); act('P-02', 'ok').click();
          return bajar().then(fin => { esp('vuelta al inicio', JSON.stringify([fin.pendientes, fin.pendientes_eliminados]), JSON.stringify([inicial.pendientes, inicial.pendientes_eliminados])); });
        });
      }).then(() => { window.confirm = conf; HTMLAnchorElement.prototype.click = dl; URL.createObjectURL = cou; U.setTab('capas'); return mal; });
    });
    if (pend.length) throw new Error('Pendientes (src/js/ui/40-pendientes.js):\n  ' + pend.join('\n  '));
    // Seguimiento de soldaduras: las mismas juntas del mapa de uniones, sin claves repetidas, y el JSON va y vuelve igual
    const sold = await page.evaluate(() => {
      const U = window.__ctlUI, W = U.soldaduras, L = W.list(), mal = [], $ = id => document.getElementById(id);
      const mapa = U.uniones.list().filter(j => /^(BW|SW|SO|DE)$/.test(j.t)).length;
      if (!L.length || L.length !== mapa) mal.push(`${L.length} soldaduras y el mapa de uniones cuenta ${mapa}`);
      if (new Set(L.map(J => J.key)).size !== L.length) mal.push('hay claves repetidas');
      if (new Set(L.map(J => J.id)).size !== L.length) mal.push('hay números repetidos en una línea');
      if (W.resumen().sin !== L.length) mal.push('arranca con juntas marcadas');
      const viejo = JSON.parse(JSON.stringify(U.comisExport())), [a, b, c] = [L[0], L[50], L[200]];
      $('sdSold').value = 'Prueba <b>"1"</b>'; $('sdFecha').value = '2026-12-22';
      W.set(a.key, { e: 'pre' }); W.set(b.key, { e: 'sol' }); W.set(c.key, { e: 'end' });
      $('sdSold').value = ''; $('sdFecha').value = '';
      if (W.dato(a).s || W.dato(a).f) mal.push('la presentada tomó soldador o fecha');
      if (W.dato(b).s !== 'Prueba <b>"1"</b>' || W.dato(b).f !== '2026-12-22') mal.push('la soldada no tomó soldador y fecha');
      const foto = () => JSON.stringify(L.map(J => [W.estado(J), W.dato(J).s || '', W.dato(J).f || ''])), antes = foto();
      const j = JSON.parse(JSON.stringify(U.comisExport()));
      j.soldaduras[1].pos_mm = j.soldaduras[1].pos_mm.split(',').map((v, i) => i ? v : +v + 4).join(',');   // la maqueta se retocó 4 mm
      L.forEach(J => W.set(J.key, { e: 'sin' })); U.comisImport(j);
      if (foto() !== antes) mal.push('el JSON no vuelve igual');
      delete j.soldaduras; U.comisImport(j);
      if (foto() !== antes) mal.push('un JSON viejo, sin soldaduras, borró lo cargado');
      U.setTab('prb'); U.setPrbSub('sd');
      document.querySelectorAll('#sdList details').forEach(d => { d.open = true; });
      return new Promise(ok => setTimeout(() => {
        if (document.querySelectorAll('#sdList .av-row').length !== L.length) mal.push('la lista no muestra todas las juntas');
        if (document.querySelector('#sdList .av-name small b')) mal.push('el nombre del soldador entra como HTML');
        const fuera = L.filter(J => !J.mesh || [J.mesh.position.x, J.mesh.position.y, J.mesh.position.z, J.mesh.quaternion.w].some(v => !Number.isFinite(v)));
        if (fuera.length) mal.push(`${fuera.length} juntas sin anillo`);
        if (!/Soldaduras/.test($('leyenda').textContent) || $('leyenda').hidden) mal.push('falta la leyenda');
        viejo.soldaduras = []; U.comisImport(viejo); if (W.resumen().sin !== L.length) mal.push('no volvió a cero');
        U.setTab('capas'); if (!$('leyenda').hidden) mal.push('la leyenda quedó puesta al salir');
        ok(mal);
      }, 150));
    });
    if (sold.length) throw new Error('Soldaduras (src/js/ui/52-soldaduras.js):\n  ' + sold.join('\n  '));
    // Legibilidad en el teléfono: letra de 13 px o más, controles de 44 px de alto y nada cortado
    const tamPC = page.viewportSize();
    await page.setViewportSize({ width: 412, height: 839 });
    const leg = await page.evaluate(() => {
      const mal = new Set(), side = document.getElementById('side');
      const mirar = donde => side.querySelectorAll('.in *').forEach(e => {
        const b = e.getBoundingClientRect(); if (!b.width || !e.checkVisibility()) return;
        const cs = getComputedStyle(e), q = `${donde}: ${e.id ? '#' + e.id : e.tagName.toLowerCase() + '.' + e.className}`;
        const txt = [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
        if (txt && parseFloat(cs.fontSize) < 13) mal.add(`${q} letra de ${cs.fontSize}`);
        if (e.matches('button,select,summary,label.chk,input:not([type=checkbox])') && b.height < 43.5) mal.add(`${q} mide ${Math.round(b.height)} px de alto`);
        if (txt && cs.textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1) mal.add(`${q} cortado`);
        if (b.right > side.clientWidth + 1) mal.add(`${q} se sale del panel`);
      });
      document.querySelectorAll('#ctlTabs button').forEach(b => {
        document.getElementById('sideX').click(); b.click();
        const subs = [...document.querySelectorAll(`#tab-${b.dataset.tab} > .chips button:not([data-s=val])`)];
        (subs.length ? subs : [null]).forEach(s => { if (s) s.click(); side.querySelectorAll('#sdList details').forEach((d, i) => { if (i < 3) d.open = true; }); mirar(b.dataset.tab + (s ? ' ' + s.dataset.s : '')); });
        if (subs.length) subs[0].click();
      });
      window.__ctlUI.setTab('capas');
      // Las herramientas: hoja al ancho de la pantalla, sin bloques encimados
      [['valDlg', window.__valvUI], ['prepDlg', window.__prepUI], ['pcfDlg', window.__pcfUI]].forEach(([id, ui]) => {
        if (id === 'prepDlg') ui.open('TP-02'); else ui.open();
        const d = document.getElementById(id), r = d.getBoundingClientRect();
        if (d.hidden || r.left !== 0 || Math.round(r.right) !== innerWidth || Math.round(r.bottom) !== innerHeight) mal.add(`${id} no ocupa el ancho desde abajo`);
        const h = [...d.children].filter(e => e.offsetHeight && !e.matches('.pcf-h,.pcf-foot'));
        h.forEach((e, i) => { if (i && e.getBoundingClientRect().top < h[i - 1].getBoundingClientRect().bottom - 1) mal.add(`${id}: ${h[i - 1].id || h[i - 1].className} se encima con ${e.id || e.className}`); });
        h.forEach(e => { if (getComputedStyle(e).overflowY === 'visible' && e.scrollHeight > e.clientHeight + 3) mal.add(`${id}: ${e.id || e.className} se desborda`); });
        ui.close();
      });
      return [...mal];
    });
    await page.setViewportSize(tamPC);
    if (leg.length) throw new Error('Legibilidad en el teléfono (src/styles.css):\n  ' + leg.slice(0, 20).join('\n  '));
    // Preparación de pruebas: con lo que pide cada tramo (cerrar, cegar, abrir), la presión no se escapa por ningún lado
    const prep = await page.evaluate(() => {
      const R = window.__valvUI.red(), N = R.N, P = window.__prepUI, mal = [], ady = Array.from({ length: N.n }, () => []);
      N.links.forEach(([a, b]) => { ady[a].push(b); ady[b].push(a); });
      const cerca = (n, q) => N.comps[N.of[n]].e.some(e => Math.hypot(e[0] - q[0], e[1] - q[1], e[2] - q[2]) < 12);
      const bocas = window.__ctlUI.bocas.calc().filter(b => b.tipo !== 'cerrada' && b.t !== 'VALVE').map(b => [R.nodoEn(b.id, b.i, b.p), b.id]);
      N.comps.forEach((c, ci) => { if (c.t === 'COUPLING' && ady[N.node(ci, 0)].length === 1) bocas.push([N.node(ci, 0), c.id + ' (cupla)']); });
      window.__ctlUI.TP().packs.forEach(k => {
        const a = P.preparar(k.id);
        if (!a.tramos.length) mal.push(`${k.id}: sin tramos`);
        a.tramos.forEach((t, i) => {
          const q = `${k.id} tramo ${i + 1}: `, W = t.ns, cie = n => t.ciegas.some(c => cerca(n, c.p));
          if (!(t.litros > 0)) mal.push(q + 'sin litros');
          t.abrir.forEach(v => { if (t.cerrar.includes(v)) mal.push(q + v.tag + ' figura abierta y cerrada'); });
          W.forEach(n => ady[n].forEach(m => {
            if (!W.has(m) && !cie(n) && ![n, m].some(x => t.cerrar.includes(R.valOf.get(N.of[x])))) mal.push(`${q}se escapa de ${N.comps[N.of[n]].id} a ${N.comps[N.of[m]].id}`);
          }));
          R.valves.forEach(v => { if (W.has(v.A) !== W.has(v.B) && !t.cerrar.includes(v)) mal.push(q + 'no pide cerrar ' + v.tag); });
          bocas.forEach(([n, id]) => { if (W.has(n) && !cie(n)) mal.push(`${q}boca abierta sin tapar en ${id}`); });
        });
      });
      // límites contra el vaciado: tienen que quedar cerrados
      const c1 = P.preparar('TP-01').tramos.flatMap(t => t.cerrar.map(v => v.tag));
      ['SKA-L02-V2', 'SKA-L03-V1', 'SKS-L02-V2', 'SKS-L03-V1'].forEach(t => { if (!c1.includes(t)) mal.push(`TP-01: no pide cerrar ${t}`); });
      return mal;
    });
    if (prep.length) throw new Error('Preparación de pruebas (src/js/ui/85-preparacion-pruebas.js):\n  ' + prep.slice(0, 20).join('\n  '));
    return foto;
  } finally {
    await browser.close();
  }
}

// Tolerancias: 0,2 mm en posiciones (y lo mismo en los términos de giro y escala de la matriz); 0,001 en cantidades del MTO
const TOL = { piezas: 2e-4, datos: 2e-4, textos: 2e-4, uniones: 2e-4, avance: 0, mto: 1e-3 };
const near = (a, b, t) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) <= (t || 0) + 1e-9);

function comparar(ref, act) {
  const res = {};
  Object.keys(TOL).forEach(grupo => {
    const R = ref[grupo] || [], A = act[grupo] || [], t = TOL[grupo];
    const porClave = new Map();
    R.forEach(e => { if (!porClave.has(e.k)) porClave.set(e.k, []); porClave.get(e.k).push(e.v); });
    const sobran = [], cambian = [];
    const libres = new Map();
    A.forEach(e => {
      const L = porClave.get(e.k);
      if (!L) { sobran.push(e); return; }
      const i = L.findIndex(v => near(v, e.v, t));
      if (i >= 0) L.splice(i, 1);
      else { if (!libres.has(e.k)) libres.set(e.k, []); libres.get(e.k).push(e.v); }
    });
    // misma clave con otros números: se cuentan como "cambian" (movida, otro largo, otra cantidad)
    libres.forEach((vs, k) => {
      const L = porClave.get(k);
      const dist = (a, b) => (a.length !== b.length ? Infinity : a.reduce((m, x, i) => Math.max(m, Math.abs(x - b[i])), 0));
      vs.forEach(v => {
        if (!L.length) { sobran.push({ k, v }); return; }
        let best = 0;
        L.forEach((w, i) => { if (dist(w, v) < dist(L[best], v)) best = i; });
        cambian.push({ k, antes: L.splice(best, 1)[0], ahora: v });
      });
    });
    const faltan = [];
    porClave.forEach((vs, k) => vs.forEach(v => faltan.push({ k, v })));
    res[grupo] = { total: A.length, totalRef: R.length, faltan, sobran, cambian };
  });
  return res;
}

const NOMBRE = { piezas: 'Piezas 3D', datos: 'Datos de inspector', textos: 'Etiquetas', uniones: 'Uniones con espárragos', avance: 'Elementos de avance', mto: 'Renglones de MTO' };
const corto = (s, n = 220) => (s.length > n ? s.slice(0, n) + '…' : s);
const fmtV = v => '[' + v.map(x => (Math.abs(x) >= 100 ? Math.round(x) : x)).join(', ') + ']';

function leerFoto() { return JSON.parse(zlib.gunzipSync(fs.readFileSync(FOTO)).toString('utf8')); }
function guardarFoto(f) {
  const ord = a => a.slice().sort((x, y) => (x.k < y.k ? -1 : x.k > y.k ? 1 : (x.v.join() < y.v.join() ? -1 : 1)));
  const out = {};
  Object.keys(TOL).forEach(g => { out[g] = ord(f[g]); });
  // gzip con fecha fija: el archivo solo cambia si cambia la escena
  const buf = zlib.gzipSync(Buffer.from(JSON.stringify(out)), { level: 9 });
  buf.writeUInt32LE(0, 4);
  fs.writeFileSync(FOTO, buf);
}

(async () => {
  const act = await sacarFoto();
  const resumen = Object.keys(TOL).map(g => `${act[g].length} ${NOMBRE[g].toLowerCase()}`).join(' · ');
  if (ACTUALIZAR || !fs.existsSync(FOTO)) {
    guardarFoto(act);
    console.log(`Foto guardada en ${path.relative(ROOT, FOTO)}: ${resumen}`);
    return;
  }
  const res = comparar(leerFoto(), act);
  let hay = 0;
  Object.entries(res).forEach(([g, r]) => {
    const n = r.faltan.length + r.sobran.length + r.cambian.length;
    if (!n) return;
    hay += n;
    const lim = TODO ? Infinity : 40;
    console.log(`\n${NOMBRE[g]}: ${r.totalRef} antes, ${r.total} ahora · ${r.cambian.length} cambian, ${r.faltan.length} faltan, ${r.sobran.length} nuevas`);
    r.cambian.slice(0, lim).forEach(d => console.log(`  cambia  ${corto(d.k)}\n          antes ${fmtV(d.antes)}\n          ahora ${fmtV(d.ahora)}`));
    r.faltan.slice(0, lim).forEach(d => console.log(`  falta   ${corto(d.k)} ${fmtV(d.v)}`));
    r.sobran.slice(0, lim).forEach(d => console.log(`  nueva   ${corto(d.k)} ${fmtV(d.v)}`));
    const resto = n - Math.min(lim, r.cambian.length) - Math.min(lim, r.faltan.length) - Math.min(lim, r.sobran.length);
    if (resto > 0) console.log(`  … y ${resto} más (con --todo se ven todas)`);
  });
  if (hay) {
    console.log(`\nLa escena cambió (${hay} diferencias). Si el cambio es el que querías: node scripts/test_escena.js --actualizar`);
    process.exit(1);
  }
  console.log(`OK · escena igual a la foto: ${resumen}`);
})().catch(e => { console.error(String(e && e.stack || e)); process.exit(2); });
