#!/usr/bin/env node
/*
 * Prueba de lo que va a los planos sin venir de un PCF (src/js/planos-escena.js), sin navegador.
 * Usa piezas de medida conocida: comprueba que cada una se parte en cuerpos convexos sin rellenar huecos ni perder
 * material, que sale en coordenadas de planta y que mover la escena después no cambia lo exportado.
 * Las medidas de los tanques y bombas reales se controlan en scripts/test_escena.js.
 *
 * Uso:  node scripts/test_planos_escena.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
global.window = global; global.self = global;
new Function(fs.readFileSync(path.resolve(__dirname, '../vendor/three-bundle.js'), 'utf8'))();
const THREE = global.THREE;
const E = require('../src/js/planos-escena.js');

const mal = [];
const ok = (n, c, d) => { if (!c) mal.push(`${n}${d === undefined ? '' : ': ' + d}`); };
const cerca = (a, b, t = 0.06) => Math.abs(a - b) <= t;

/* Perfil UPN 100 de 2 m: tres rectángulos, con el hueco libre */
const [h, b, tw, tf] = [0.10, 0.05, 0.006, 0.0085];
const sh = new THREE.Shape();
[[0, 0], [b, 0], [b, tf], [tw, tf], [tw, h - tf], [b, h - tf], [b, h], [0, h]].forEach((p, i) => (i ? sh.lineTo(...p) : sh.moveTo(...p)));
sh.closePath();
const upn = new THREE.ExtrudeGeometry(sh, { depth: 2, bevelEnabled: false });
const area = pts => {   // de un cuerpo prismático: área de su cara en z = 0
  const c = pts.filter(p => Math.abs(p.z) < 1e-6);
  return c.length === 3 ? Math.abs((c[1].x - c[0].x) * (c[2].y - c[0].y) - (c[2].x - c[0].x) * (c[1].y - c[0].y)) / 2 : NaN;
};
const U = E.cuerpos(THREE, upn);
ok('UPN: área del perfil', cerca(U.s.reduce((s, l) => s + area(l.map(k => U.v[k])), 0) * 1e6, (h * tw + 2 * (b - tw) * tf) * 1e6, 0.01));
const enHueco = l => { const c = l.map(k => U.v[k]).reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(l.length); return c.x > tw + 1e-4 && c.y > tf + 1e-4 && c.y < h - tf - 1e-4; };
ok('UPN: hueco libre', !U.s.some(enHueco));

/* Malla suelta con un cubo (convexo) y una L (no convexa) fusionados */
const suelta = g => { const n = g.index ? g.toNonIndexed() : g; const r = new THREE.BufferGeometry(); r.setAttribute('position', n.attributes.position.clone()); return r; };
ok('cubo fusionado: un solo cuerpo', E.cuerpos(THREE, suelta(new THREE.BoxGeometry(1, 2, 3))).s.length === 1);
const L = new THREE.Shape(); [[0, 0], [1, 0], [1, 0.2], [0.2, 0.2], [0.2, 1], [0, 1]].forEach((p, i) => (i ? L.lineTo(...p) : L.moveTo(...p))); L.closePath();
const partesL = E.cuerpos(THREE, suelta(new THREE.ExtrudeGeometry(L, { depth: 0.1, bevelEnabled: false })));
ok('L fusionada: por triángulos', partesL.s.length > 4 && partesL.s.every(l => l.length === 3), partesL.s.length);
ok('toro: un cuerpo por tramo', E.cuerpos(THREE, new THREE.TorusGeometry(0.5, 0.05, 8, 24)).s.length === 24);

/* Datos de una obra inventada: los nombres no son los de la real, para que nada quede escrito a mano en el código */
const cfg = {
  zonas: [{ nombre: 'Norte', area: /norte/i }, { nombre: 'Sur', area: /sur/i }],
  grupos: [
    { nombre: 'Recipientes', capas: ['tk'], tipo: 'equipment', tag: /V-\d+/ },
    { nombre: 'Motores', capas: ['val'], solo: /^Motor/, tipo: 'equipment', tag: /M-\d+/ },
    { nombre: 'Soportes', capas: ['est'], tipo: 'steel', porConjunto: true },
    { nombre: 'Relevado', capas: ['obra'], sinLineas: true, tipo: 'equipment', rotulos: [[/^Toma/, 'TOMA']] }
  ],
  bateas: { capa: 'civ', grupo: 'Bateas', nombre: 'Batea', fondo: { Sur: 280 },
    partes: { Tapial: 'tapial', Piso: 'piso', Franja: 'piso', Canal: 'canaleta', Pozo: 'resumidero' } }
};

/* Escena: qué entra, dónde queda y que el despiece posterior no lo mueva */
const scene = new THREE.Scene(), grupo = new THREE.Group(), linea = new THREE.Group(), conj = new THREE.Group();
conj.userData = { av: { id: 'S1', name: 'Soporte 1', area: 'Norte' } };
grupo.add(conj); scene.add(grupo, linea);
const poner = (g, geo, layer, t, x, y, z, area = 'Área Sur') => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial()); m.position.set(x, y, z); m.userData = t ? { layer, info: { t, area } } : { layer }; g.add(m); return m; };
const cubo = l => new THREE.BoxGeometry(l, l, l);
poner(grupo, new THREE.CylinderGeometry(0.65, 0.65, 1.7, 64), 'tk', 'V-02 · Recipiente', 5.4, 1.594, 0.85);
poner(grupo, cubo(0.1), 'tk', 'Boquilla de V-02', 5.4, 3, 0.85);
poner(grupo, new THREE.BoxGeometry(0.2, 0.4, 0.3), 'val', 'Motor M-7', 1.5, 1, 3, 'Área Norte');
poner(grupo, cubo(0.2), 'val', 'Válvula 2"', 1.5, 1, 4);
poner(linea, cubo(0.2), 'obra', 'Cañería de una línea PCF', 1.5, 1, 5);
poner(grupo, cubo(0.2), 'obra', 'Toma: principal', 3, 1, 5);
poner(grupo, cubo(0.05), 'obra', '', 3.12, 1, 5);            // casquillo sin nombre, pegado a la toma
poner(grupo, cubo(0.2), 'obra', 'Medidor', 9, 1, 5, 'Norte y Sur');
poner(conj, cubo(0.3), 'est', '', 1, 1, 1);
poner(grupo, cubo(0.2), 'civ', 'Muro', 1.5, 1, 6);
scene.updateMatrixWorld(true);
const lista = E.juntar(scene, new Map([['L1', { grp: linea }]]), cfg);
const uno = E.armar(THREE, lista, cfg);
grupo.position.y = 5; scene.updateMatrixWorld(true);
const U2 = E.armar(THREE, lista, cfg), u = id => U2.find(x => x.id === id) || { items: [] };
ok('unidades', U2.map(x => `${x.id}/${x.zona}/${x.items.length}`).join(' ') === 'Recipientes|V-02/Sur/2 Motores|M-7/Norte/1 Soportes|Soporte 1/Norte/1 Relevado|Medidor//1 Relevado|Toma_ principal/Sur/2', U2.map(x => `${x.id}/${x.zona}/${x.items.length}`).join(' '));
ok('el despiece no lo mueve', JSON.stringify(U2) === JSON.stringify(uno));
const eje = (it, k) => { const v = it.solids.flat().map(q => q[k]); return [Math.min(...v), Math.max(...v)]; };
const T = u('Recipientes|V-02').items[0], es = (k, a, b) => { const e = eje(T, k); return cerca(e[0], a) && cerca(e[1], b); };
ok('recipiente en planta: X, Y = −z de la maqueta, Z = altura', es('x', 4750, 6050) && es('y', -1500, -200) && es('z', 744, 2444), [eje(T, 'x'), eje(T, 'y'), eje(T, 'z')]);
ok('centro: el del cuerpo, sin boquillas', T.tag === 'V-02' && JSON.stringify(T.center) === '[5400,-850,1594]' && !u('Recipientes|V-02').items[1].center, JSON.stringify(T.center));
ok('tipo y rótulos', u('Soportes|Soporte 1').items[0].kind === 'steel' && u('Relevado|Toma_ principal').items.every(i => i.tag === 'TOMA') && u('Relevado|Medidor').items[0].tag === undefined);
ok('claves sin «:»', U2.every(x => !x.id.includes(':') && x.items.every(i => !i.id.includes(':'))));

/* Batea: se corta en el fondo, con sus puntos; el resto de la obra civil no va; sin sus partes avisa */
const civ = new THREE.Scene();
const caja = (t, x0, x1, y0, y1, z0, z1) => poner(civ, new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), 'civ', t, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
caja('Tapial', 3.85, 4, -0.55, 0.4, -0.15, 8.2);
caja('Tapial', 6.84, 6.99, -0.55, 0.4, -0.15, 8.2);
caja('Piso', 4, 6.64, 0.28, 0.38, 0, 8.05);
caja('Franja', 6.69, 6.84, 0.23, 0.36, 0, 8.05);
caja('Pozo', 6.5, 6.69, 0, 0.285, 5.25, 5.55);
caja('Base de hormigón', 4, 6.5, -0.55, 0.28, 0, 8.05);
const conCivil = () => { civ.updateMatrixWorld(true); return E.armar(THREE, E.juntar(civ, new Map(), cfg), cfg); };
let aviso = ''; try { conCivil(); } catch (e) { aviso = e.message; }
ok('batea incompleta: avisa', /canaleta/.test(aviso), aviso);
caja('Canal', 6.64, 6.69, 0.23, 0.33, 0, 8.05);
const B = conCivil();
ok('una batea con sus cuatro partes', B.length === 1 && B[0].id === 'Bateas|Batea Sur' && B[0].items.map(i => i.kind).join() === 'civil,civil,civil,civil', B.map(b => b.id));
ok('tapial desde el fondo hasta la corona', eje(B[0].items[0], 'z').join() === '280,400', eje(B[0].items[0], 'z'));
const pt = id => B[0].items[0].points.find(p => p.key === 'b:Batea Sur:' + id).p.join();
ok('puntos de la batea', pt('ext1') === '3850,-8200,400' && pt('int4') === '6840,0,400' && pt('piso1') === '4000,-8050,380' && pt('piso2') === '6840,-8050,360' && pt('res') === '6595,-5400,380', JSON.stringify(B[0].items[0].points));

/* Con el motor: una lámina con el equipo a escala, su rótulo y nada más */
const M = new Function(fs.readFileSync(path.resolve(__dirname, '../vendor/planos-motor.js'), 'utf8') + '\nreturn MaquetaPlanosMotor;')();
const hoja = M.buildOrthoSheets(M.leerCaneria([]).graph, { reference: U2.flatMap(x => x.items), views: ['PLANTA'], docKind: 'plan', dims: [], fixedScale: 50, paper: 'A2' });
ok('lámina sin cañería', hoja.length > 0 && hoja[0].prims.some(p => p.k === 'text' && p.s === 'V-02') && hoja[0].prims.some(p => p.k === 'text' && /1:50/.test(p.s)));
ok('DXF', Buffer.from(M.sheetsToDxfBytes(hoja)).toString('latin1').includes('AC1009'));

if (mal.length) { console.error('Planos ortogonales:\n  ' + mal.join('\n  ')); process.exit(1); }
console.log('OK · Prueba de los planos: perfiles, mallas, coordenadas de planta, zonas, bateas y una lámina con el motor');
