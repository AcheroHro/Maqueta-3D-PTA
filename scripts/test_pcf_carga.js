#!/usr/bin/env node
/* Prueba de «Cargar una cañería» (src/js/pcf-carga.js), sin navegador: lectura, unidades, piezas que no se leen, ZIP con y sin
 * compresión, a qué línea corresponde, coordenadas de planta u originales, dónde cae y qué se guarda.
 * Usa los spools de obra-spools.json corridos a un lugar conocido. La carga completa en la página la prueba test_escena.js. */
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib'), assert = require('assert');
const PCF = require('../src/js/pcf-export.js'), C = require('../src/js/pcf-carga.js');
const D = f => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'data', f), 'utf8'));
const SP = D('obra-spools.json'), skeyCfg = D('pcf-skey.json');
const O = [1234.5, -4321.5, 678.25], pl = p => [O[0] - p[1], O[1] + p[0], O[2] + p[2]];   // girado 90° y corrido
const rec = (id, k) => { const comps = PCF.fromSpool(SP[k]); comps.forEach(c => { c.ew = c.e.map(p => pl(p).concat(p[3])); c.cw = c.c && pl(c.c); c.brw = c.br && pl(c.br).concat(c.br[3]); });
  return { id, area: 'Batea 2 · Soda', comps, tr: [[0, 0, 0], [1000, 0, 0], [0, 1000, 0], [0, 0, 1000]].map(pl) }; };
const R = rec('OBRA-X', 'alimentacion_soda'), ctx = () => ({ recs: [R], skeyCfg, snaps: [] });
const exp = (r, mode) => PCF.exportLine(r, { mode, skeyCfg }).files[0].text;
const uno = (t, n = 'a.pcf', o) => C.analizar(C.leer(n, t)[0], ctx(), o);
const cab = (ref, u = 'UNITS-BORE INCH\nUNITS-CO-ORDS MM\n') => `${u}PIPELINE-REFERENCE ${ref}\n    PIPING-SPEC AES-CS150-A53\n`;
const P = (a, b, d = 2) => `PIPE\n    END-POINT ${a.join(' ')} ${d}\n    END-POINT ${b.join(' ')} ${d}\n    ITEM-DESCRIPTION PIPE\n`;

(async () => {
  // la misma línea vuelve igual, en planta y en sus coordenadas originales
  let r = uno(exp(R, 'planta')); assert.equal(r.modo, 'igual'); assert.equal(r.destino, 'OBRA-X');
  r = uno(exp(R, 'original')); assert.equal(r.coords, 'originales'); assert.equal(r.modo, 'igual');
  // sin el nombre, la reconoce por el lugar
  r = uno(exp(R, 'planta').replace(/PIPELINE-REFERENCE .*/, 'PIPELINE-REFERENCE OTRA')); assert.equal(r.destino, 'OBRA-X');
  // una boca libre de la línea, y una cañería nueva que sale de ahí
  const fin = C.bocasLibres(R.comps.map(c => ({ t: c.t, e: c.ew, c: c.cw, b: c.brw })))[0].p.slice(0, 3), mas = [fin[0], fin[1], fin[2] - 500];
  r = uno(cab('NUEVA 01') + P(fin, mas)); assert.equal(r.modo, 'nueva'); assert.equal(r.id, 'NUEVA-01'); assert.ok(r.ubicada); assert.equal(r.con[0].id, 'OBRA-X'); assert.ok(Math.abs(r.metros - 0.5) < 1e-6);
  // Hro-plant-3d: la vecina entera más lo nuevo con el mismo número → solo lo nuevo, como línea aparte; o reemplazo si se pide
  const junto = exp(R, 'planta') + P(fin, mas).replace(/\n/g, '\r\n');
  r = uno(junto); assert.equal(r.modo, 'nueva'); assert.equal(r.comps.length, 1); assert.equal(r.id, 'OBRA-X-2');
  r = uno(junto, 'a.pcf', { destino: 'OBRA-X' }); assert.equal(r.modo, 'reemplaza'); assert.deepEqual(r.n, { iguales: R.comps.length, lugar: R.comps.length, nuevas: 1, faltan: 0, distintas: 0 });
  // dibujada desde el cero: no se ubica sola; puesta a mano, sí
  const cero = cab('NUEVA') + P([0, 0, 0], [0, 0, -500]);
  r = uno(cero); assert.equal(r.ubicada, false); assert.match(r.falta, /coordenadas de planta/);
  const s = C.leer('a.pcf', cero)[0]; s.comps = C.arrimar(C.mover(s.comps, p => p.slice(0, 3).map((v, k) => Math.round(v + fin[k]))), [R], []);
  r = C.analizar(s, ctx(), { ubicada: true }); assert.ok(r.ubicada && r.con.length === 1);
  // unidades: pulgadas y metros se pasan; sin unidad o desconocida no se carga
  const en = (k, u, b = 'INCH') => uno(cab('NUEVA', `UNITS-BORE ${b}\nUNITS-CO-ORDS ${u}\n`) + P(fin.map(v => v / k), mas.map(v => v / k), b === 'MM' ? 50 : 2));
  [[25.4, 'INCH'], [1000, 'M'], [1, 'MM', 'MM']].forEach(a => { const x = en(...a); assert.ok(x.ubicada, a[1]); assert.equal(x.comps[0].e[0][3], 2); assert.ok(Math.abs(x.metros - 0.5) < 1e-5); });
  assert.equal(en(1, 'CODOS').modo, 'error'); assert.equal(uno(cab('X', '') + P(fin, mas)).modo, 'error');
  assert.equal(uno(cab('X') + P(['a', 0, 0], mas)).modo, 'error'); assert.equal(uno(cab('X')).modo, 'error');
  // piezas: la brida ciega entra y sale con su nombre; lo que no se lee y los soportes se avisan
  const ciega = `FLANGE-BLIND\n    END-POINT ${mas.join(' ')} 2\n    END-POINT ${mas[0]} ${mas[1]} ${mas[2] - 20} 2\n    SKEY FLBL\n`;
  r = uno(cab('N') + P(fin, mas) + ciega + 'CROSS\n    END-POINT 0 0 0 2\nELBOW\n    END-POINT 0 0 0 2\n    END-POINT 9 9 9 2\nSUPPORT\n    CO-ORDS 0 0 0 2\n');
  assert.equal(r.comps.length, 2); assert.equal(r.afuera, 2); assert.match(r.avisos.join(), /1 CROSS.*1 codo sin/); assert.match(r.avisos.join(), /1 soporte/);
  assert.match(PCF.writePcf('N', '', PCF.fromSpool(r).map(c => c)), /^FLANGE-BLIND/m);
  // varias líneas en un archivo
  assert.deepEqual(C.leer('a.pcf', cab('UNO') + P(fin, mas) + 'PIPELINE-REFERENCE DOS\n' + P(mas, fin)).map(x => [x.ref, x.comps.length, x.errores.length]), [['UNO', 1, 0], ['DOS', 1, 0]]);
  // ZIP de la maqueta, comprimido y cortado
  const files = [{ name: 'a.pcf', text: cab('A') + P(fin, mas) }, { name: 'control.txt', text: 'x' }], z = PCF.zip(files);
  assert.ok(C.esZip(z)); assert.deepEqual((await C.abrirZip(z)).map(x => x.text), [files[0].text]);
  await assert.rejects(C.abrirZip(z.slice(0, z.length - 40)), /dañado/); await assert.rejects(C.abrirZip(PCF.zip([files[1]])), /ningún PCF/);
  const raw = Buffer.from(files[0].text), def = zlib.deflateRawSync(raw), n = Buffer.from('a.pcf'), lh = Buffer.alloc(30), ch = Buffer.alloc(46), eo = Buffer.alloc(22), crc = PCF.crc32(raw);
  lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(8, 8); lh.writeUInt16LE(n.length, 26);
  ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(def.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(n.length, 28);
  eo.writeUInt32LE(0x06054b50, 0); eo.writeUInt16LE(1, 10); eo.writeUInt32LE(30 + n.length + def.length, 16);
  assert.equal((await C.abrirZip(new Uint8Array(Buffer.concat([lh, n, def, ch, n, eo]))))[0].text, files[0].text);
  // guardado: lo que no tiene el formato se descarta y entre dos vale la más nueva
  const g = f => ({ id: 'N-1', fecha: f, area: 'Soda', comps: uno(cab('N') + P(fin, mas)).comps });
  assert.equal(C.sanear({ id: '<b>', comps: g('').comps }), null); assert.equal(C.sanear({ id: 'A', comps: [{ t: 'PIPE', e: [[0, 0, 0, 1]] }] }), null);
  const j = C.juntar([g('2026-12-31T10:00:00Z')], [g('2026-12-30T10:00:00Z')]); assert.equal(j.length, 1); assert.match(j[0].fecha, /^2026-12-31/);
  // la cara de la brida es la que no toca el caño
  const cs = C.leer('a', cab('N') + P(fin, mas) + ciega)[0].comps; assert.equal(C.cara(cs[1], cs, 0), 1);
  console.log('OK · carga de PCF: reconoce, ubica, convierte unidades, avisa y abre ZIP');
})().catch(e => { console.error(e); process.exit(1); });
