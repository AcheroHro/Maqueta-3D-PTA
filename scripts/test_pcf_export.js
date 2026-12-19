#!/usr/bin/env node
/*
 * Prueba de ida y vuelta del exportador PCF (src/js/pcf-export.js).
 * Exporta cada línea de los skids y cada spool de obra desde src/data (coordenadas originales), vuelve a leer
 * cada archivo y lo compara con el origen: tipos, extremos, centros, derivaciones, diámetros y SKEY.
 * También controla que el archivo sea solo ASCII y que tenga la cabecera que espera Plant 3D.
 * Los archivos se leen con el mismo lector que usa el previsualizador de la maqueta (MaquetaPCF.parse) y,
 * si hay python3, también con scripts/import_pcf.py: los dos tienen que leer exactamente lo mismo.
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

// Cabecera del archivo (el lector no la devuelve: solo referencia, spec y piezas)
const header = text => {
  const head = {};
  text.split(/\r?\n/).forEach(raw => { const m = /^(ISOGEN-FILES|UNITS-[A-Z-]+)\s+(.*)$/.exec(raw); if (m) head[m[1]] = m[2].trim(); });
  return head;
};
const allFiles = [];   // { id, name, text, parsed } para cruzar con import_pcf.py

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
let fails = 0, nFiles = 0, nComps = 0, nFit = 0, nSkip = 0, nMulti = 0;
const RULES = PCF.compileRules(SKEY_CFG).rules, PLANT = PCF.compilePlant(SKEY_CFG);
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
    const head = header(f.text), r = PCF.parse(f.text);
    allFiles.push({ id: line.id, name: f.name, text: f.text, parsed: r });
    if (head['UNITS-BORE'] !== 'INCH' || head['UNITS-CO-ORDS'] !== 'MM') fail(line.id, 'faltan las unidades en la cabecera');
    if (r.ref !== line.id) fail(line.id, 'PIPELINE-REFERENCE distinto del id de la línea');
    if (f.spec && r.spec !== f.spec) fail(line.id, `PIPING-SPEC ${r.spec} en vez de ${f.spec}`);
    // Cada pieza lleva su propio PIPING-SPEC (sin él Plant 3D pone caños y juntas placeholder), en el orden de la línea
    const blocks = f.text.split('\r\n').reduce((acc, l) => { if (/^\S/.test(l)) acc.push([l]); else if (acc.length) acc[acc.length - 1].push(l); return acc; }, [])
      .filter(b => b.some(l => /^\s+(END-POINT|CENTRE-POINT)\b/.test(l)));
    const sinSpec = blocks.filter((b, i) => out.comps[i] && out.comps[i].spec && !b.includes(`    PIPING-SPEC ${out.comps[i].spec}`));
    if (sinSpec.length) fail(line.id, `${f.name}: ${sinSpec.length} pieza(s) sin su PIPING-SPEC (${sinSpec[0][0]}…)`);
    if (r.comps.some((c, i) => out.comps[i] && c.spec !== out.comps[i].spec)) fail(line.id, `${f.name}: el lector no devuelve el spec de cada pieza`);
    if (Object.keys(r.skipped).length) fail(line.id, `${f.name}: el lector dejó piezas afuera: ${JSON.stringify(r.skipped)}`);
    back.push(...r.comps);
  });
  // Un solo PCF por línea, aunque cambie de spec (Plant 3D solo conecta el cambio de spec dentro del mismo archivo)
  if (out.files.length !== 1) fail(line.id, `${out.files.length} archivos en vez de uno`);
  const src = out.comps;
  const ordered = src.map((c, i) => i);
  if (new Set(src.map(c => c.spec)).size > 1) nMulti++;
  if (back.length !== src.length) { fail(line.id, `${back.length} piezas leídas de ${src.length}`); return; }
  // Ajuste al largo de Plant 3D: solo cambian las bridas de largoPlant y los caños pegados a ellas; la cara de la
  // brida y el extremo lejano del caño no se mueven y no aparecen extremos libres nuevos.
  const raw = PCF.prepare(line, 'original', RULES);
  const fit = out.report.stats.plantFit;
  let moved = 0;
  src.forEach((c, i) => {
    const r0 = raw[i], tag = `${line.id} pieza ${i + 1} (${c.t})`;
    const same = c.e.map((p, j) => sameP(p, r0.e[j], 4));
    if (same.every(Boolean)) return;
    const L0 = Math.hypot(...[0, 1, 2].map(a => r0.e[0][a] - r0.e[1][a])), L1 = Math.hypot(...[0, 1, 2].map(a => c.e[0][a] - c.e[1][a]));
    if (c.e.length !== 2) return fail(tag, 'el ajuste al largo de Plant movió una pieza sin dos extremos');
    if (c.t === 'FLANGE') {
      moved++;
      if (same.filter(Boolean).length !== 1) fail(tag, 'la cara de la brida se movió');
      const want = (PLANT.find(x => x.skey === c.skey) || {}).mm;
      if (!want || !close(L1, want)) fail(tag, `brida de ${L1.toFixed(2)} mm, Plant 3D usa ${want} mm`);
    } else if (c.t !== 'PIPE') fail(tag, 'el ajuste al largo de Plant movió una pieza que no es brida ni caño');
    else {
      if (L1 <= L0) fail(tag, 'el caño tendría que alargarse');
      const dir = e => [0, 1, 2].map(a => e[1][a] - e[0][a]);
      const d0 = dir(r0.e), d1 = dir(c.e);
      if ([0, 1, 2].reduce((t, a) => t + d0[a] * d1[a], 0) / (L0 * L1) < 0.999999) fail(tag, 'el caño cambió de dirección');
      c.e.forEach((p, j) => {
        if (same[j]) return;
        const ok = src.some((f, fi) => f.t === 'FLANGE' && f.e.some((q, qj) => sameP(q, p, 3) && !sameP(q, raw[fi].e[qj], 3)));
        if (!ok) fail(tag, 'un extremo del caño se movió sin una brida ajustada al lado');
      });
    }
  });
  if (moved !== fit.n) fail(line.id, `${moved} bridas movidas y el reporte dice ${fit.n}`);
  // Toda brida de largoPlant queda con ese largo o figura en el aviso de las que no se pudieron ajustar
  const long = src.filter(c => c.t === 'FLANGE' && c.e.length === 2 && PLANT.some(x => x.skey === c.skey &&
    Math.hypot(...[0, 1, 2].map(a => c.e[0][a] - c.e[1][a])) > x.mm + PCF.TOL)).length;
  if (long !== fit.skipped.length) fail(line.id, `${long} brida(s) sin el largo de Plant 3D y ${fit.skipped.length} avisada(s)`);
  // Una brida con un solo caño de un lado y ningún caño del otro siempre se puede ajustar
  src.forEach((c, i) => {
    if (c.t !== 'FLANGE' || c.e.length !== 2 || !PLANT.some(x => x.skey === c.skey)) return;
    const L = Math.hypot(...[0, 1, 2].map(a => c.e[0][a] - c.e[1][a]));
    if (L <= PLANT.find(x => x.skey === c.skey).mm + PCF.TOL) return;
    const pipesAt = p => raw.filter((x, j) => j !== i && x.t === 'PIPE' && x.e.some(q => sameP(q, p, 3))).length;
    const np = c.e.map(pipesAt);
    if ((np[0] === 1 && np[1] === 0) || (np[0] === 0 && np[1] === 1)) fail(`${line.id} pieza ${i + 1} (FLANGE)`, 'tiene un caño de un solo lado y no se llevó al largo de Plant 3D');
  });
  if (fit.skipped.length && !out.report.warnings.some(w => /espesor completo/.test(w))) fail(line.id, 'faltó el aviso de las bridas sin ajustar');
  nSkip += fit.skipped.length;
  if (line.id.startsWith('SPOOL-') && fit.n) fail(line.id, 'se ajustaron bridas de un spool que ya viene de Plant 3D');
  const loose0 = PCF.validate(raw).stats.loose.length;
  if (out.report.stats.loose.length !== loose0) fail(line.id, `extremos libres: ${out.report.stats.loose.length} con el ajuste, ${loose0} sin él`);
  nFit += fit.n;

  ordered.forEach((iSrc, k) => {
    const a = line.comps[iSrc], b = back[k], tag = `${line.id} pieza ${iSrc + 1} (${a.t})`;
    nComps++;
    if (a.t !== b.t) return fail(tag, `tipo ${b.t}`);
    const ae = src[iSrc].e;   // extremos ya ajustados al largo de Plant (controlados arriba)
    if (ae.length !== b.e.length || ae.some((p, j) => !sameP(p, b.e[j], 4))) fail(tag, 'extremos distintos');
    if (!!a.c !== !!b.c || (a.c && !sameP(a.c, b.c, 3))) fail(tag, 'centro distinto');
    if (!!a.br !== !!b.b || (a.br && !sameP(a.br, b.b, 4))) fail(tag, 'derivación distinta');
    if (src[iSrc].skey !== b.skey) fail(tag, `SKEY ${b.skey} en vez de ${src[iSrc].skey}`);
    if (a.skey && a.skey !== b.skey) fail(tag, `se perdió el SKEY original ${a.skey}`);
  });
});

// El lector avisa lo que no reconoce en vez de perderlo sin decir nada. Las cabeceras desconocidas (sin puntos) no cuentan.
const MUESTRA = [
  'ISOGEN-FILES ISOGEN.FLS', 'UNITS-BORE INCH', 'UNITS-CO-ORDS MM', 'PIPELINE-REFERENCE MUESTRA', '    PIPING-SPEC SPEC-X',
  'MATERIALS', '    ITEM-CODE 123',
  'FLANGE-BLIND', '    END-POINT 0 0 0 2', '    END-POINT 0 0 20 2',
  'OLET', '    CENTRE-POINT 0 0 100', '    BRANCH1-POINT 0 60 100 0.5', '    SKEY SKSW', '    ITEM-DESCRIPTION SOCKOLET 1/2"',
  'UNION', '    END-POINT 0 0 200 0.5  THDF', '    END-POINT 0 0 224 0.5  THDF',   // Plant 3D agrega el tipo de extremo
  'PLUG', '    END-POINT 0 0 300 0.5', '    END-POINT 0 0 321 0.5',
  'PIPE', '    ITEM-DESCRIPTION CANO SIN PUNTOS',
  'GASKET', '    END-POINT 0 0 0 2', '    END-POINT 0 0 3 2', ''
].join('\r\n');
const MUESTRA_OK = { tipos: 'OLET,UNION,PLUG', skipped: { 'FLANGE-BLIND': 1, 'PIPE (sin geometría)': 1 } };
{
  const r = PCF.parse(MUESTRA);
  if (r.comps.map(c => c.t).join(',') !== MUESTRA_OK.tipos) fail('MUESTRA', `piezas leídas: ${r.comps.map(c => c.t).join(',')}`);
  if (JSON.stringify(r.skipped) !== JSON.stringify(MUESTRA_OK.skipped)) fail('MUESTRA', `no reconocidas: ${JSON.stringify(r.skipped)}`);
  if (r.ref !== 'MUESTRA' || r.spec !== 'SPEC-X') fail('MUESTRA', `referencia ${r.ref} / spec ${r.spec}`);
  const o = r.comps[0];
  if (!o || !sameP(o.c, [0, 0, 100], 3) || !sameP(o.b, [0, 60, 100, 0.5], 4) || o.skey !== 'SKSW' || o.e.length) fail('MUESTRA', 'OLET mal leída');
}

// Cruce con scripts/import_pcf.py: tiene que leer lo mismo que el previsualizador, pieza por pieza
let pyNote = '';
{
  const { spawnSync } = require('child_process');
  const PY = [
    'import json, sys',
    `sys.path.insert(0, ${JSON.stringify(path.join(ROOT, 'scripts'))})`,
    'import import_pcf',
    'out = []',
    'for text in json.load(sys.stdin):',
    '    sk = {}',
    '    r = import_pcf.parse_pcf(text, skipped=sk)',
    '    r["skipped"] = sk',
    '    out.append(r)',
    'json.dump(out, sys.stdout, ensure_ascii=False)'
  ].join('\n');
  const texts = allFiles.map(f => f.text).concat([MUESTRA]);
  const py = spawnSync('python3', ['-c', PY], { input: JSON.stringify(texts), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (py.error && py.error.code === 'ENOENT') pyNote = 'import_pcf.py: no se cruzó (no hay python3)';
  else if (py.status !== 0) fail('import_pcf.py', (py.stderr || String(py.error)).trim().split('\n').pop());
  else {
    const res = JSON.parse(py.stdout), jsAll = allFiles.map(f => f.parsed).concat([PCF.parse(MUESTRA)]);
    const names = allFiles.map(f => f.name).concat(['MUESTRA']);
    const samePts = (a, b) => (!a && !b) || (!!a && !!b && a.length === b.length && a.every((v, i) => close(v, b[i])));
    let nPy = 0;
    res.forEach((p, i) => {
      const j = jsAll[i], tag = `import_pcf.py ${names[i]}`;
      if (p.ref !== j.ref || p.spec !== j.spec) fail(tag, `referencia/spec ${p.ref} / ${p.spec}`);
      if (JSON.stringify(p.skipped) !== JSON.stringify(j.skipped)) fail(tag, `no reconocidas ${JSON.stringify(p.skipped)} en vez de ${JSON.stringify(j.skipped)}`);
      if (p.comps.length !== j.comps.length) return fail(tag, `${p.comps.length} piezas en vez de ${j.comps.length}`);
      p.comps.forEach((pc, k) => {
        const jc = j.comps[k], ctag = `${tag} pieza ${k + 1} (${jc.t})`;
        nPy++;
        if (pc.t !== jc.t || pc.skey !== jc.skey || pc.desc !== jc.desc || pc.spec !== jc.spec) fail(ctag, `tipo/SKEY/descripción/spec: ${pc.t} ${pc.skey} «${pc.desc}» ${pc.spec}`);
        if (pc.e.length !== jc.e.length || pc.e.some((q, m) => !samePts(q, jc.e[m])) || !samePts(pc.c, jc.c) || !samePts(pc.b, jc.b)) fail(ctag, 'puntos distintos');
      });
    });
    pyNote = `import_pcf.py: ${nPy} piezas leídas igual que en la maqueta`;
  }
}

// Fase 2: varias líneas juntas en un ZIP con control.txt (lo que baja el botón con más de una línea elegida)
let zipNote = '';
{
  const { spawnSync } = require('child_process');
  if (PCF.crc32(Uint8Array.from(Buffer.from('123456789'))) !== 0xCBF43926) fail('ZIP', 'CRC32 mal calculado');
  const rota = { id: 'ROTA', title: 'Línea sin piezas', spec: 'X', comps: [] };
  const set = PCF.exportSet(lines.concat([rota]), { mode: 'original', skeyCfg: SKEY_CFG, date: '2000-01-01' });
  if (set.bad.length !== 1 || set.bad[0].id !== 'ROTA') fail('ZIP', `líneas afuera: ${set.bad.map(b => b.id).join(', ') || 'ninguna'} en vez de ROTA`);
  if (set.ok.length !== lines.length || set.files.length !== lines.length) fail('ZIP', `${set.ok.length} líneas / ${set.files.length} archivos en vez de ${lines.length}`);
  if (set.zipName !== `PCF_${lines.length}_lineas_original_2000-01-01.zip`) fail('ZIP', `nombre ${set.zipName}`);
  const piezas = set.ok.reduce((n, it) => n + it.exp.comps.length, 0);
  if (set.tot.pieces !== piezas || set.tot.lines !== lines.length + 1) fail('ZIP', `totales ${set.tot.pieces} piezas / ${set.tot.lines} líneas`);
  if (set.tot.plantFit !== set.ok.reduce((n, it) => n + it.exp.report.stats.plantFit.n, 0)) fail('ZIP', 'total de bridas ajustadas distinto de la suma');
  const ctl = set.control;
  if (!/^[\t\r\n\x20-\x7E]*$/.test(ctl)) fail('ZIP', 'control.txt tiene caracteres que no son ASCII');
  if (/[^\r]\n/.test(ctl)) fail('ZIP', 'control.txt sin fin de línea CRLF');
  if (!ctl.includes('AFUERA ROTA: La linea no tiene piezas.')) fail('ZIP', 'control.txt no avisa la línea que quedó afuera');
  if (!ctl.includes(`Lineas: ${lines.length} (1 afuera por errores) - piezas: ${piezas}`)) fail('ZIP', 'control.txt con totales distintos');
  set.files.forEach(f => { if (!ctl.includes(f.name)) fail('ZIP', `control.txt no nombra ${f.name}`); });
  if (!ctl.includes(`\r\n  ${set.ok[0].id}: ${set.ok[0].exp.comps.length} piezas`)) fail('ZIP', 'control.txt sin la sangría del detalle de cada línea');
  // Duplicados y nombres raros: el ZIP no puede pisar archivos ni llevar rutas
  const extra = [{ name: set.files[0].name, text: 'duplicado' }, { name: '../ruta/peligrosa.pcf', text: 'x' }];
  const entries = set.files.map(f => ({ name: f.name, text: f.text })).concat([{ name: 'control.txt', text: ctl }], extra);
  const z = PCF.zip(entries, new Date(2000, 0, 1, 10, 30, 0));
  const PY = [
    'import base64, io, json, sys, zipfile',
    'z = zipfile.ZipFile(io.BytesIO(base64.b64decode(sys.stdin.read())))',
    'bad = z.testzip()',
    'json.dump({"bad": bad, "items": [{"name": i.filename, "date": list(i.date_time), "stored": i.compress_type == zipfile.ZIP_STORED,',
    '  "text": z.read(i).decode("ascii")} for i in z.infolist()]}, sys.stdout)'
  ].join('\n');
  const py = spawnSync('python3', ['-I', '-c', PY], { input: Buffer.from(z).toString('base64'), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (py.error && py.error.code === 'ENOENT') zipNote = 'ZIP: no se abrió con Python (no hay python3)';
  else if (py.status !== 0) fail('ZIP', 'Python no puede abrir el ZIP: ' + (py.stderr || String(py.error)).trim().split('\n').pop());
  else {
    const r = JSON.parse(py.stdout), names = r.items.map(i => i.name);
    if (r.bad) fail('ZIP', `CRC mal en ${r.bad}`);
    if (r.items.length !== entries.length) fail('ZIP', `${r.items.length} archivos en vez de ${entries.length}`);
    if (new Set(names.map(n => n.toLowerCase())).size !== names.length) fail('ZIP', 'nombres repetidos adentro del ZIP');
    if (names.some(n => /[\\/]|\.\./.test(n))) fail('ZIP', `nombre con ruta: ${names.find(n => /[\\/]|\.\./.test(n))}`);
    if (names[names.length - 2] !== set.files[0].name.replace(/\.pcf$/, '_2.pcf')) fail('ZIP', `el duplicado quedó como ${names[names.length - 2]}`);
    r.items.forEach((it, i) => {
      if (it.text !== entries[i].text) fail('ZIP', `${it.name}: el contenido no es igual al exportado`);
      if (!it.stored || it.date.join(',') !== '2000,1,1,10,30,0') fail('ZIP', `${it.name}: compresión o fecha distinta`);
    });
    zipNote = `ZIP: ${r.items.length} archivos abiertos con Python sin diferencias (${set.files.length} PCF + control.txt + 2 de prueba)`;
  }
}

// Controles puntuales de las reglas de SKEY y del texto ASCII
const { rules } = PCF.compileRules(SKEY_CFG);
const expect = [
  ['VALVE', 'VALV. RETENCION A DIAFRAGMA 3" CL150 RF VALAM pos.71 (L=262)', 'CKFL'],
  ['VALVE', 'VALV. DIAFRAGMA 3" CL150 RF SAUNDERS pos.70', 'VDFL'],
  ['VALVE', 'VALV. ESFERICA 1/2" 1000 WOG ROSCADA BSPT pos.58 (entrada)', 'VBSC'],
  ['VALVE', 'VALV. ESFERICA 2" CL150 RF B16.10 pos.5', 'VBFL'],
  ['VALVE', 'VALV. MARIPOSA 3" WAFER CL150 c/ACT. NEUM. pos.22', ''],
  ['FLANGE', 'BRIDA 3" SO RF CL150 ASME B16.5 A105', 'FLSO'],
  ['FLANGE', 'BRIDA 3" WN RF CL150 SCH40 ASME B16.5 A105', 'FLWN'],
  ['FLANGE', 'BRIDA 1-1/4" VAN STONE CPVC pos.53 (entrada bomba)', 'FLSI'],
  ['FLANGE', 'BRIDA 2" SW RF CL150 ASME B16.5 A105', 'FLSI'],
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

console.log(`${lines.length} líneas · ${nFiles} archivos (${nMulti} con cambio de spec) · ${nComps} piezas comparadas · ${nFit} bridas llevadas al largo de Plant 3D (${nSkip} avisadas sin ajustar)`);
console.log(`SKEY: ${tot.pcf} del PCF original · ${tot.regla} deducidos por regla · ${tot.falta} sin SKEY` +
  (tot.falta ? ` (${Object.entries(missing).map(([t, n]) => `${n} ${t}`).join(', ')})` : ''));
if (pyNote) console.log(pyNote);
if (zipNote) console.log(zipNote);
if (fails) { console.log(`FALLARON ${fails} controles`); process.exit(1); }
console.log('OK · ida y vuelta sin diferencias');
