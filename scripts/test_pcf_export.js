#!/usr/bin/env node
/*
 * Prueba de ida y vuelta del exportador PCF (src/js/pcf-export.js).
 * Exporta cada línea de los skids y cada spool de obra desde src/data (coordenadas originales), vuelve a leer
 * cada archivo y lo compara con el origen: tipos, extremos, centros, derivaciones, diámetros y SKEY.
 * También controla que el archivo sea solo ASCII y que tenga la cabecera que espera Plant 3D.
 *
 * Uso:  node scripts/test_pcf_export.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const PCF = require('../src/js/pcf-export.js');

const ROOT = path.resolve(__dirname, '..');
const readJson = rel => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const SK = readJson('src/data/pcf-skids.json');
const SPOOLS = readJson('src/data/obra-spools.json');
const SKEY_CFG = readJson('src/data/pcf-skey.json');

// Lector mínimo, solo para esta prueba
function readPcf(text) {
  const head = {}, comps = [];
  let cur = null;
  text.split(/\r?\n/).forEach(raw => {
    if (!raw.trim()) return;
    const parts = raw.trim().split(/\s+/), kw = parts[0];
    if (!/^\s/.test(raw)) {
      cur = null;
      if (/^(ISOGEN-FILES|UNITS-|PIPELINE-REFERENCE)/.test(kw)) head[kw] = parts.slice(1).join(' ');
      else { cur = { t: kw, e: [], c: null, br: null, skey: '', d: '' }; comps.push(cur); }
    } else if (!cur) {
      if (kw === 'PIPING-SPEC') head.spec = parts.slice(1).join(' ');
    } else if (kw === 'END-POINT') cur.e.push(parts.slice(1, 5).map(Number));
    else if (kw === 'CENTRE-POINT') cur.c = parts.slice(1, 4).map(Number);
    else if (kw === 'BRANCH1-POINT') cur.br = parts.slice(1, 5).map(Number);
    else if (kw === 'SKEY') cur.skey = parts[1];
    else if (kw === 'ITEM-DESCRIPTION') cur.d = parts.slice(1).join(' ');
  });
  return { head, comps };
}

const lines = [];
['A', 'S'].forEach(k => {
  const pre = k === 'S' ? 'SKS' : 'SKA';
  const byLine = new Map();
  SK[k].forEach(c => { if (!byLine.has(c.l)) byLine.set(c.l, []); byLine.get(c.l).push(c); });
  byLine.forEach((cs, l) => lines.push({ id: `${pre}-${l}`, spec: 'SPEC-PRUEBA', comps: PCF.fromSkid(cs, 'SPEC-PRUEBA') }));
});
Object.entries(SPOOLS).forEach(([key, sp]) => lines.push({ id: `SPOOL-${key}`, spec: sp.spec, comps: PCF.fromSpool(sp) }));

const close = (a, b) => Math.abs(a - b) < 1e-3;
const sameP = (a, b, n) => !!a && !!b && a.length >= n && b.length >= n && a.slice(0, n).every((v, i) => close(v, b[i]));
let fails = 0, nFiles = 0, nComps = 0;
const tot = { pcf: 0, regla: 0, falta: 0 }, missing = {};
const fail = (id, msg) => { fails++; console.log(`  FALLA ${id}: ${msg}`); };

lines.forEach(line => {
  const out = PCF.exportLine(line, { mode: 'original', skeyCfg: SKEY_CFG, date: '2000-01-01' });
  if (out.report.errors.length) fail(line.id, out.report.errors.join(' | '));
  Object.keys(tot).forEach(k => { tot[k] += out.report.stats.skeyCount[k]; });
  Object.entries(out.report.stats.missingSkey).forEach(([t, n]) => { missing[t] = (missing[t] || 0) + n; });
  const back = [];
  out.files.forEach(f => {
    nFiles++;
    if (!/^[\t\r\n\x20-\x7E]*$/.test(f.text)) fail(line.id, `${f.name} tiene caracteres que no son ASCII`);
    if (!/^[A-Za-z0-9._-]+\.pcf$/.test(f.name)) fail(line.id, `nombre de archivo raro: ${f.name}`);
    const r = readPcf(f.text);
    if (r.head['UNITS-BORE'] !== 'INCH' || r.head['UNITS-CO-ORDS'] !== 'MM') fail(line.id, 'faltan las unidades en la cabecera');
    if (r.head['PIPELINE-REFERENCE'] !== line.id) fail(line.id, 'PIPELINE-REFERENCE distinto del id de la línea');
    if (f.spec && r.head.spec !== f.spec) fail(line.id, `PIPING-SPEC ${r.head.spec} en vez de ${f.spec}`);
    back.push(...r.comps.map(c => Object.assign(c, { spec: f.spec })));
  });
  // Los archivos de una línea con varios specs se comparan contra el origen en el mismo orden relativo
  const src = out.comps;
  const ordered = [];
  out.files.forEach(f => src.forEach((c, i) => { if (c.spec === f.spec) ordered.push(i); }));
  if (back.length !== src.length) { fail(line.id, `${back.length} piezas leídas de ${src.length}`); return; }
  ordered.forEach((iSrc, k) => {
    const a = line.comps[iSrc], b = back[k], tag = `${line.id} pieza ${iSrc + 1} (${a.t})`;
    nComps++;
    if (a.t !== b.t) return fail(tag, `tipo ${b.t}`);
    if (a.e.length !== b.e.length || a.e.some((p, j) => !sameP(p, b.e[j], 4))) fail(tag, 'extremos distintos');
    if (!!a.c !== !!b.c || (a.c && !sameP(a.c, b.c, 3))) fail(tag, 'centro distinto');
    if (!!a.br !== !!b.br || (a.br && !sameP(a.br, b.br, 4))) fail(tag, 'derivación distinta');
    if (src[iSrc].skey !== b.skey) fail(tag, `SKEY ${b.skey} en vez de ${src[iSrc].skey}`);
    if (a.skey && a.skey !== b.skey) fail(tag, `se perdió el SKEY original ${a.skey}`);
  });
});

// Controles puntuales de las reglas de SKEY y del texto ASCII
const { rules } = PCF.compileRules(SKEY_CFG);
const expect = [
  ['VALVE', 'VALV. RETENCION A DIAFRAGMA 3" CL150 RF VALAM pos.71 (L=262)', 'VCFL'],
  ['VALVE', 'VALV. DIAFRAGMA 3" CL150 RF SAUNDERS pos.70', 'VDFL'],
  ['VALVE', 'VALV. ESFERICA 1/2" 1000 WOG ROSCADA BSPT pos.58 (entrada)', 'VBSC'],
  ['VALVE', 'VALV. ESFERICA 2" CL150 RF B16.10 pos.5', 'VBFL'],
  ['VALVE', 'VALV. MARIPOSA 3" WAFER CL150 c/ACT. NEUM. pos.22', ''],
  ['FLANGE', 'BRIDA 3" SO RF CL150 ASME B16.5 A105', 'FLSO'],
  ['FLANGE', 'BRIDA 3" WN RF CL150 SCH40 ASME B16.5 A105', 'FLWN'],
  ['FLANGE', 'BRIDA 1-1/4" VAN STONE CPVC pos.53 (entrada bomba)', 'FLLJ'],
  ['ELBOW', 'CODO 90 1/2" ROSCADO CL.3000 BSPT ASTM A105 pos.62', 'ELSC'],
  ['ELBOW', 'CODO 90 DEG 2" SW 3000 pos.8', 'ELSW'],
  ['TEE', 'TD-1041: TEE 3" BW SCH40 B16.9 (dilucion)', 'TEBW'],
  ['OLET', 'SOCKOLET 1/2" 3000 MSS SP-97 s/3" pos.27 - PI', 'SKSW'],
  ['OLET', 'DERIVACION CANO A CANO 3" s/4" (STUB-IN) PARA CELDA', '']
];
expect.forEach(([t, d, want]) => {
  const got = PCF.skeyFor({ t, d, skey: '' }, rules).skey;
  if (got !== want) fail('SKEY', `${t} «${d}» → ${got || '(sin)'} en vez de ${want || '(sin)'}`);
});
const asc = PCF.toAscii('Válvula 1½" a 90° · Peñón «test»');
if (asc !== 'Valvula 1-1/2" a 90 DEG - Penon "test"') fail('ASCII', asc);

console.log(`${lines.length} líneas · ${nFiles} archivos · ${nComps} piezas comparadas`);
console.log(`SKEY: ${tot.pcf} del PCF original · ${tot.regla} deducidos por regla · ${tot.falta} sin SKEY` +
  (tot.falta ? ` (${Object.entries(missing).map(([t, n]) => `${n} ${t}`).join(', ')})` : ''));
if (fails) { console.log(`FALLARON ${fails} controles`); process.exit(1); }
console.log('OK · ida y vuelta sin diferencias');
