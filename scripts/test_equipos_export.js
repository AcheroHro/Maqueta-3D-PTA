#!/usr/bin/env node
/*
 * Prueba del exportador de equipos para planos 2D (src/js/equipos-export.js), sin navegador.
 * Usa piezas de medida conocida: comprueba que cada una se parte en cuerpos convexos sin rellenar huecos ni perder
 * material, que sale en coordenadas de planta y que mover la escena después no cambia lo exportado.
 * Las medidas de los tanques y bombas reales se controlan en scripts/test_escena.js.
 *
 * Uso:  node scripts/test_equipos_export.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
global.window = global; global.self = global;
new Function(fs.readFileSync(path.resolve(__dirname, '../vendor/three-bundle.js'), 'utf8'))();
const THREE = global.THREE;
const E = require('../src/js/equipos-export.js');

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

/* Escena: qué entra, dónde queda y que el despiece posterior no lo mueva */
const scene = new THREE.Scene(), grupo = new THREE.Group(), linea = new THREE.Group();
scene.add(grupo, linea);
const poner = (g, geo, layer, t, x, y, z) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial()); m.position.set(x, y, z); m.userData = { layer, info: { t } }; g.add(m); return m; };
poner(grupo, new THREE.CylinderGeometry(0.65, 0.65, 1.7, 64), 'tk', 'TK-02 · Tanque de prueba', 5.4, 1.594, 0.85);
poner(grupo, new THREE.BoxGeometry(0.1, 0.1, 0.1), 'tk', 'Boquilla', 5.4, 3, 0.85);
poner(grupo, new THREE.BoxGeometry(0.2, 0.4, 0.3), 'val', 'Bomba dosificadora P-1007A', 1.5, 1, 3);
poner(grupo, new THREE.BoxGeometry(0.2, 0.2, 0.2), 'val', 'Válvula esférica 2"', 1.5, 1, 4);
poner(linea, new THREE.BoxGeometry(0.2, 0.2, 0.2), 'obra', 'Cañería de una línea PCF', 1.5, 1, 5);
poner(grupo, new THREE.BoxGeometry(0.2, 0.2, 0.2), 'civ', 'Muro', 1.5, 1, 6);
scene.updateMatrixWorld(true);
const lista = E.juntar(scene, new Map([['L1', { grp: linea }]]));
ok('entran tanque, boquilla y bomba, y nada más', lista.map(x => x.nombre).join('|') === 'TK-02 · Tanque de prueba|Boquilla|Bomba dosificadora P-1007A', lista.map(x => x.nombre).join('|'));
const uno = JSON.stringify(E.armar(THREE, lista, { medio: 3400 }));
grupo.position.y = 5; scene.updateMatrixWorld(true);
const d = E.armar(THREE, lista, { medio: 3400 });
ok('el despiece no lo mueve', JSON.stringify(d) === uno);
const eje = (p, i) => p.v.filter((_, j) => j % 3 === i).map(x => x / 10);
const T = d.piezas[0];
ok('tanque en planta: diámetro 1300', cerca(Math.max(...eje(T, 0)) - Math.min(...eje(T, 0)), 1300));
ok('tanque en planta: Y = −z de la maqueta', cerca((Math.max(...eje(T, 1)) + Math.min(...eje(T, 1))) / 2, -850));
ok('tanque en planta: Z = altura', cerca(Math.min(...eje(T, 2)), 744) && cerca(Math.max(...eje(T, 2)), 2444));
ok('centro del tanque: el del cuerpo, sin boquillas', JSON.stringify(d.equipos.find(e => e.tag === 'TK-02').centro) === '[5400,-850,1594]', JSON.stringify(d.equipos));
ok('lados', d.piezas.map(p => p.lado).join('') === 'SSA');
ok('índices dentro de los puntos', d.piezas.every(p => p.s.every(l => l.every(k => k >= 0 && k * 3 + 2 < p.v.length))));

if (mal.length) { console.error('Exportador de equipos:\n  ' + mal.join('\n  ')); process.exit(1); }
console.log('Exportador de equipos · perfiles, mallas, coordenadas de planta y despiece: OK');
