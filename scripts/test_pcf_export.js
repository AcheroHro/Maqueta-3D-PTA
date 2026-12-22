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

// Unidades: el mismo spool en pulgadas (coordenadas) y mm (diámetros) se lee igual que en mm / pulgadas
const enUnidades = (text, co, bo) => text.split(/\r?\n/).map(l => {
  if (/^UNITS-CO-ORDS/.test(l)) return 'UNITS-CO-ORDS ' + co.name;
  if (/^UNITS-BORE/.test(l)) return 'UNITS-BORE ' + bo.name;
  const m = /^(\s+)(END-POINT|CENTRE-POINT|BRANCH1-POINT)\s+(.*)$/.exec(l);
  if (!m) return l;
  const v = m[3].split(/\s+/);
  return m[1] + m[2] + ' ' + v.map((x, i) => i < 3 ? String(+x / co.k) : i === 3 ? String(bo.f(+x)) : x).join(' ');
}).join('\r\n');
const DN_OF = { 0.5: 15, 0.75: 20, 1: 25, 1.5: 40, 2: 50, 3: 80, 4: 100 };
const UNIT_CASES = [];
{
  const base = allFiles.find(f => /RETORNO|retorno/.test(f.name)) || allFiles[0];
  const ref = PCF.parse(base.text);
  [[{ name: 'INCH', k: 25.4 }, { name: 'MM', f: v => DN_OF[v] || v * 25.4 }], [{ name: 'M', k: 1000 }, { name: 'INCH', f: v => v }]].forEach(([co, bo]) => {
    const txt = enUnidades(base.text, co, bo), r = PCF.parse(txt), tag = `Unidades ${co.name}/${bo.name}`;
    UNIT_CASES.push({ txt, ref });
    if (r.units.coords !== co.name || r.units.bore !== bo.name) fail(tag, `unidades leídas ${JSON.stringify(r.units)}`);
    if (r.comps.length !== ref.comps.length) return fail(tag, `${r.comps.length} piezas en vez de ${ref.comps.length}`);
    const near = (a, b) => (!a && !b) || (!!a && !!b && a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < (i < 3 ? 1e-6 * Math.max(1, Math.abs(v)) : 1e-9)));
    r.comps.forEach((c, k) => { const o = ref.comps[k];
      if (c.e.length !== o.e.length || c.e.some((q, m) => !near(q, o.e[m])) || !near(c.c, o.c) || !near(c.b, o.b)) fail(tag, `pieza ${k + 1} (${c.t}) con otros puntos`); });
  });
  const w = PCF.parse('UNITS-CO-ORDS FEET\r\nPIPE\r\n    END-POINT 0 0 0 1\r\n    END-POINT 1 0 0 1\r\n');
  if (w.warnings.length !== 1 || w.comps[0].e[1][0] !== 1) fail('Unidades', 'una unidad desconocida tiene que avisar y leerse como mm');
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
    '    w = []',
    '    r = import_pcf.parse_pcf(text, skipped=sk, warnings=w)',
    '    r["skipped"] = sk',
    '    r["warnings"] = w',
    '    out.append(r)',
    'json.dump(out, sys.stdout, ensure_ascii=False)'
  ].join('\n');
  const texts = allFiles.map(f => f.text).concat([MUESTRA], UNIT_CASES.map(u => u.txt));
  const py = spawnSync('python3', ['-c', PY], { input: JSON.stringify(texts), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (py.error && py.error.code === 'ENOENT') pyNote = 'import_pcf.py: no se cruzó (no hay python3)';
  else if (py.status !== 0) fail('import_pcf.py', (py.stderr || String(py.error)).trim().split('\n').pop());
  else {
    const res = JSON.parse(py.stdout), jsAll = allFiles.map(f => f.parsed).concat([PCF.parse(MUESTRA)], UNIT_CASES.map(u => PCF.parse(u.txt)));
    const names = allFiles.map(f => f.name).concat(['MUESTRA'], UNIT_CASES.map((u, i) => 'UNIDADES-' + (i + 1)));
    const samePts = (a, b) => (!a && !b) || (!!a && !!b && a.length === b.length && a.every((v, i) => close(v, b[i])));
    let nPy = 0;
    res.forEach((p, i) => {
      const j = jsAll[i], tag = `import_pcf.py ${names[i]}`;
      if (p.ref !== j.ref || p.spec !== j.spec) fail(tag, `referencia/spec ${p.ref} / ${p.spec}`);
      if (JSON.stringify(p.warnings) !== JSON.stringify(j.warnings)) fail(tag, `avisos ${JSON.stringify(p.warnings)}`);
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

// Fase 3: uniones entre líneas (connections) y control.txt con avance, filtro y uniones.
// Cada skid por separado: en coordenadas originales los dos skids caen uno encima del otro.
let connNote = '';
{
  // Uniones esperadas de cada skid (mismo armado en ácido y soda), sacadas de la geometría y revisadas una por una: tes de los cabezales,
  // juntas bridadas entre líneas y los sockolets de L14 sobre el tramo de salida
  const EXPECT = ['01-HRL~14:olet:3', '01~01-HRL:extremo:1', '01~02:extremo:2', '01~03:extremo:1', '01~11:extremo:1', '02~06:extremo:1',
    '03~06:extremo:1', '04~07:extremo:1', '04~08:extremo:1', '04~11:extremo:1', '04~12:extremo:1', '05~07:extremo:1', '05~08:extremo:1',
    '06~09:extremo:2', '06~10:extremo:1', '06~11:extremo:1', '06~12:extremo:1', '07~09:extremo:1', '07~10:extremo:1', '08~09:extremo:1', '08~10:extremo:1'];
  let nJ = 0;
  ['SKA', 'SKS'].forEach(pre => {
    const sk = lines.filter(l => l.id.startsWith(pre + '-'));
    const r = PCF.connections(sk, 'original');
    nJ += r.joints.length;
    const salida = pre === 'SKS' ? '01-B' : '01-HRL';
    const want = EXPECT.map(e => e.replace(/01-HRL/g, salida).replace(/(^|~)(\d[\w-]*)/g, (m, a, n) => `${a}${pre}-L${n}`));
    const cnt = {};
    r.joints.forEach(j => { const k = [j.a, j.b].sort().join('~') + ':' + j.kind; cnt[k] = (cnt[k] || 0) + 1; });
    const got = Object.entries(cnt).map(([k, n]) => `${k}:${n}`).sort();
    const norm = a => a.map(x => x.split(':')).map(([pr, k, n]) => [pr.split('~').sort().join('~'), k, n].join(':')).sort();
    const w = norm(want), g = norm(got);
    w.filter(x => !g.includes(x)).forEach(x => fail('UNIONES', `${pre}: falta ${x}`));
    g.filter(x => !w.includes(x)).forEach(x => fail('UNIONES', `${pre}: sobra ${x}`));
    // Cada unión tiene que estar en los dos lados: el punto cae sobre un extremo (o el eje de un caño) de las dos líneas
    const byId = new Map(sk.map(l => [l.id, PCF.prepare(l, 'original', [])]));
    const onEnd = (cs, p) => cs.some(c => c.e.concat(c.br ? [c.br] : [], c.t === 'OLET' && c.c ? [c.c] : []).some(q => q && Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < PCF.TOL));
    const onPipe = (cs, p) => cs.some(c => {
      if (c.t !== 'PIPE' || c.e.length < 2) return false;
      const [a, b] = c.e, ab = [0, 1, 2].map(i => b[i] - a[i]), L2 = ab.reduce((t, v) => t + v * v, 0);
      const t = Math.max(0, Math.min(1, [0, 1, 2].reduce((u, i) => u + (p[i] - a[i]) * ab[i], 0) / L2));
      return Math.hypot(...[0, 1, 2].map(i => a[i] + ab[i] * t - p[i])) < PCF.TOL;
    });
    r.joints.forEach(j => {
      if (j.a === j.b) fail('UNIONES', `${j.a} unida consigo misma`);
      if (!onEnd(byId.get(j.a), j.p)) fail('UNIONES', `${j.a}~${j.b}: el punto no es de ${j.a}`);
      if (!(j.kind === 'extremo' ? onEnd : onPipe)(byId.get(j.b), j.p)) fail('UNIONES', `${j.a}~${j.b}: el punto no cae en ${j.b}`);
    });
    r.adj.forEach((m, a) => m.forEach((n, b) => { if (r.adj.get(b).get(a) !== n) fail('UNIONES', `${a}~${b} no es simétrica`); }));
    // Una línea corrida 5 m no se une con nada
    const lejos = { id: 'LEJOS', comps: sk[0].comps.map(c => Object.assign({}, c, { e: c.e.map(q => [q[0] + 5000, q[1], q[2], q[3]]), c: c.c && [c.c[0] + 5000, c.c[1], c.c[2]], br: c.br && [c.br[0] + 5000, c.br[1], c.br[2], c.br[3]] })) };
    if (PCF.connections(sk.concat([lejos]), 'original').adj.get('LEJOS').size) fail('UNIONES', 'una línea lejos aparece unida');
    // Derivación sobre caño: un caño que nace en el eje de otro se une; a 30 mm del eje, no
    const host = sk[0].comps.find(c => c.t === 'PIPE' && c.e.length === 2 && Math.hypot(...[0, 1, 2].map(i => c.e[1][i] - c.e[0][i])) > 200);
    const [a, b] = host.e, u = [0, 1, 2].map(i => b[i] - a[i]), mid = [0, 1, 2].map(i => (a[i] + b[i]) / 2);
    const any = Math.abs(u[0]) < Math.abs(u[1]) ? [1, 0, 0] : [0, 1, 0];
    let n = [u[1] * any[2] - u[2] * any[1], u[2] * any[0] - u[0] * any[2], u[0] * any[1] - u[1] * any[0]];
    const nl = Math.hypot(...n); n = n.map(v => v / nl);
    const stub = off => ({ id: 'STUB', comps: [{ t: 'PIPE', d: 'stub', spec: 'X', e: [mid.map((v, i) => v + n[i] * off).concat([1]), mid.map((v, i) => v + n[i] * (off + 500)).concat([1])] }] });
    const j0 = PCF.connections([sk[0], stub(0)], 'original').joints;
    if (j0.length !== 1 || j0[0].kind !== 'sobre caño') fail('UNIONES', `derivación sobre el eje: ${j0.map(j => j.kind).join(',') || 'sin unión'}`);
    if (PCF.connections([sk[0], stub(30)], 'original').joints.length) fail('UNIONES', 'un caño a 30 mm del eje aparece unido');
  });
  // control.txt con avance, filtro y uniones: medio skid de ácido, para que haya uniones adentro y afuera del ZIP
  const ska = lines.filter(l => l.id.startsWith('SKA-')), r = PCF.connections(ska, 'original');
  const parte = ska.filter(l => /-L0[1-6]$/.test(l.id));
  const avance = Object.fromEntries(parte.map((l, i) => [l.id, i % 2 ? 'Pendiente' : 'Montado']));
  const set = PCF.exportSet(parte, { mode: 'original', skeyCfg: SKEY_CFG, date: '2000-01-01', joints: r.joints, avance, filtro: { tag: 'pendientes', label: 'solo pendientes (para fabricar)' } });
  const ids = new Set(parte.map(l => l.id)), inner = r.joints.filter(j => ids.has(j.a) && ids.has(j.b));
  const ctl = set.control;
  if (set.zipName !== `PCF_${parte.length}_lineas_pendientes_original_2000-01-01.zip`) fail('CONTROL', `nombre ${set.zipName}`);
  if (set.tot.joints !== inner.length || !inner.length) fail('CONTROL', `${set.tot.joints} uniones adentro en vez de ${inner.length}`);
  if (!ctl.includes('Filtro de avance: solo pendientes (para fabricar)')) fail('CONTROL', 'no dice el filtro de avance');
  parte.forEach(l => { if (!ctl.includes(`  ${l.id}: ${set.items.find(x => x.id === l.id).exp.comps.length} piezas`) || !ctl.includes(`, avance: ${avance[l.id]}`)) fail('CONTROL', `${l.id} sin su avance`); });
  if (!ctl.includes(`Uniones entre lineas de este ZIP (${inner.length})`)) fail('CONTROL', 'falta la lista de uniones');
  if ((ctl.match(/^  SKA-\S+ <-> SKA-/gm) || []).length !== inner.length) fail('CONTROL', 'la lista de uniones no tiene una fila por unión');
  if (!/Se une con: .*SKA-L11 \[no va en este ZIP\]/.test(ctl)) fail('CONTROL', 'no avisa las líneas unidas que no van en el ZIP');
  if (/ en X -?\d/.test(ctl)) fail('CONTROL', 'con coordenadas originales no tiene que dar la posición de las uniones');
  if (!/^[\t\r\n\x20-\x7E]*$/.test(ctl)) fail('CONTROL', 'control.txt tiene caracteres que no son ASCII');
  connNote = `Uniones: ${nJ} entre líneas de los skids, las esperadas; control.txt con avance, filtro y ${inner.length} uniones a conectar en Plant 3D`;
}

// Bocas abiertas (openEnds): puntas que no se unen con nada, con la luz de junta de los PCF de obra.
// Con los datos del PCF original de cada skid (sin los cambios de obra que hace la maqueta).
let bocNote = '';
{
  const GAP = 6;
  const BASE = ['L01:VALVE:1', 'L04:VALVE:1', 'L05:VALVE:1', 'L06:VALVE:1', 'L10:PIPE:2', 'L10:REDUCER-CONCENTRIC:1', 'L13:PLUG:2',
    'L13:UNION:1', 'L13:VALVE:5', 'L14:CAP:1', 'L14:INSTRUMENT:1', 'L14:VALVE:1'];
  const EXPECT = {
    SKA: BASE.concat(['L01-HRL:FLANGE:1', 'L01-HRL:INSTRUMENT:1', 'L07:COUPLING:2', 'L08:COUPLING:2']),
    SKS: BASE.concat(['L01-B:FLANGE:1', 'L01-B:INSTRUMENT:1', 'L07:COUPLING:1', 'L07:PIPE:1', 'L08:COUPLING:1', 'L08:PIPE:1'])
  };
  let nB = 0;
  ['SKA', 'SKS'].forEach(pre => {
    const sk = lines.filter(l => l.id.startsWith(pre + '-'));
    const o = PCF.openEnds(sk, 'original', { gap: GAP });
    nB += o.length;
    const c = {}; o.forEach(b => { const k = b.id.replace(pre + '-', '') + ':' + b.t; c[k] = (c[k] || 0) + 1; });
    const got = Object.entries(c).map(([k, n]) => k + ':' + n).sort(), want = EXPECT[pre].slice().sort();
    want.filter(x => !got.includes(x)).forEach(x => fail('BOCAS', `${pre}: falta ${x}`));
    got.filter(x => !want.includes(x)).forEach(x => fail('BOCAS', `${pre}: sobra ${x}`));
    // ninguna boca toca otra pieza (de su línea o de otra) a menos de la luz de junta, salvo las ya unidas a ella
    o.forEach(b => { if (b.nearMm != null && b.nearMm < GAP) fail('BOCAS', `${b.id} ${b.t}: otra línea a ${b.nearMm} mm`); });
  });
  // Casos armados: junta de 1,6 mm entre brida y válvula (unidas), cara de brida slip-on a 4,1 mm de la punta de su
  // propio caño (abierta) y otra línea a 5 mm (unida) o a 30 mm (abierta, con la distancia)
  const P = (x, b = 2) => [x, 0, 0, b];
  const L1 = { id: 'J1', comps: [{ t: 'FLANGE', d: 'f', e: [P(0), P(30)] }, { t: 'VALVE', d: 'v', e: [P(31.6), P(200)] }] };
  const o1 = PCF.openEnds([L1], 'original', { gap: GAP }).map(b => b.p[0]).sort((a, b) => a - b);
  if (o1.join() !== '0,200') fail('BOCAS', `junta de 1,6 mm: puntas ${o1.join()}`);
  const L2 = { id: 'J2', comps: [{ t: 'PIPE', d: 'p', e: [P(0), P(100)] }, { t: 'FLANGE', d: 'so', e: [P(104.1), P(100)] }] };
  const o2 = PCF.openEnds([L2], 'original', { gap: GAP }).map(b => b.p[0]).sort((a, b) => a - b);
  if (o2.join() !== '0,104.1') fail('BOCAS', `brida slip-on: puntas ${o2.join()}`);
  const otra = dx => ({ id: 'J3', comps: [{ t: 'PIPE', d: 'q', e: [P(200 + dx), P(400 + dx)] }] });
  const o3 = PCF.openEnds([L1, otra(5)], 'original', { gap: GAP });
  if (o3.some(b => b.p[0] === 200 || b.p[0] === 205)) fail('BOCAS', 'una línea a 5 mm no queda unida');
  const o4 = PCF.openEnds([L1, otra(30)], 'original', { gap: GAP }).find(b => b.id === 'J1' && b.p[0] === 200);
  if (!o4 || o4.near !== 'J3' || o4.nearMm !== 30) fail('BOCAS', `una línea a 30 mm: ${o4 ? o4.near + ' a ' + o4.nearMm : 'no aparece abierta'}`);
  bocNote = `Bocas abiertas: ${nB} en los PCF originales de los skids, las esperadas; junta, brida slip-on y luz entre líneas bien`;
}

// Mapa de uniones (jointMap): juntas por tipo en cada skid y en un spool contado a mano, más casos armados.
let jtNote = '';
{
  const { rules: R } = PCF.compileRules(SKEY_CFG);
  const cnt = J => { const n = {}; J.forEach(j => { n[j.t] = (n[j.t] || 0) + 1; }); return PCF.JT.filter(t => n[t]).map(t => t + ':' + n[t]).join(' '); };
  const EXPECT = { SKA: 'BW:15 SW:26 SO:26 DE:4 PE:114 RO:39 BR:66', SKS: 'BW:19 SW:103 SO:60 DE:4 RO:41 BR:62', 'SPOOL-retorno_acido': 'BW:1 SW:6 SO:2' };
  let nJ = 0;
  Object.entries(EXPECT).forEach(([pre, want]) => {
    const L = lines.filter(l => l.id === pre || l.id.startsWith(pre + '-'));
    const J = PCF.jointMap(L, 'original', { gap: 6, rules: R });
    nJ += J.length;
    if (process.env.JT_PRINT) console.log(pre, cnt(J));
    if (cnt(J) !== want) fail('UNIONES', `${pre}: ${cnt(J)} en vez de ${want}`);
    // cada brida slip-on es una junta SO (no se cuenta dos veces ni se pierde)
    const nSO = L.reduce((s, l) => s + PCF.prepare(l, 'original', R).filter(c => c.skey === 'FLSO').length, 0);
    if (J.filter(j => j.t === 'SO').length !== nSO) fail('UNIONES', `${pre}: ${J.filter(j => j.t === 'SO').length} juntas slip-on para ${nSO} bridas FLSO`);
  });
  // Casos armados (x en mm sobre una recta; el cuarto valor es el diámetro)
  const P = (x, y = 0, b = 2) => [x, y, 0, b];
  const tipos = (ls) => cnt(PCF.jointMap(ls, 'original', { gap: 6, rules: R }));
  const caso = (nombre, ls, want) => { const got = tipos(ls); if (got !== want) fail('UNIONES', `${nombre}: ${got || '(ninguna)'} en vez de ${want}`); };
  caso('brida SO + caño + válvula con junta de 1,6 mm', [{ id: 'A', comps: [
    { t: 'PIPE', d: 'p', e: [P(-100), P(0)] }, { t: 'FLANGE', d: 'BRIDA 2" SO', e: [P(4.1), P(0)] }, { t: 'VALVE', d: 'VALV. 2" RF', e: [P(5.7), P(200)] }] }], 'SO:1 BR:1');
  caso('codo socket CPVC', [{ id: 'B', spec: 'AES-CPVC80', comps: [
    { t: 'PIPE', d: 'p', e: [P(0), P(100)] }, { t: 'ELBOW', d: 'CODO 90 1-1/2" CPVC SCH80 SOCKET', e: [P(100), P(120, 20)] }, { t: 'PIPE', d: 'p', e: [P(120, 20), P(120, 200)] }] }], 'PE:2');
  caso('tee roscada y caño contra caño', [{ id: 'C', comps: [
    { t: 'PIPE', d: 'p', e: [P(0), P(100)] }, { t: 'PIPE', d: 'p', e: [P(100), P(200)] }, { t: 'TEE', d: 'TEE 1/2" ROSCADA BSPT', e: [P(200), P(250)] }, { t: 'PIPE', d: 'p', e: [P(250), P(300)] }] }], 'BW:1 RO:2');
  caso('stub-in: una sola soldadura', [{ id: 'D', comps: [
    { t: 'PIPE', d: 'p', e: [P(0, 0, 4), P(400, 0, 4)] }, { t: 'OLET', d: 'DERIVACION CANO A CANO 3" s/4" (STUB-IN)', e: [], c: [200, 0, 0], br: P(200, 60, 3) },
    { t: 'PIPE', d: 'p', e: [P(200, 60, 3), P(200, 300, 3)] }] }], 'DE:1');
  caso('sockolet: derivación + socket del ramal', [{ id: 'E', comps: [
    { t: 'PIPE', d: 'p', e: [P(0, 0, 3), P(400, 0, 3)] }, { t: 'OLET', d: 'SOCKOLET 1/2" 3000 s/3"', e: [], c: [200, 0, 0], br: P(200, 55, 0.5) },
    { t: 'PIPE', d: 'p', e: [P(200, 55, 0.5), P(200, 200, 0.5)] }] }], 'SW:1 DE:1');
  caso('caños a 3 mm: la luz solo vale entre caras bridadas', [{ id: 'J', comps: [
    { t: 'PIPE', d: 'p', e: [P(0), P(100)] }, { t: 'PIPE', d: 'p', e: [P(103), P(200)] }] }], '');
  caso('línea que llega al medio de otro caño', [{ id: 'F', comps: [{ t: 'PIPE', d: 'p', e: [P(0), P(400)] }] },
    { id: 'G', comps: [{ t: 'PIPE', d: 'p', e: [P(200), P(200, 300)] }] }], 'DE:1');
  const emp = PCF.jointMap([{ id: 'H', comps: [{ t: 'FLANGE', d: 'BRIDA 2" SO', e: [P(0), P(-4.1)] }] },
    { id: 'I', comps: [{ t: 'FLANGE', d: 'BRIDA 2" SO', e: [P(1.6), P(5.7)] }] }], 'original', { gap: 6, rules: R });
  if (emp.length !== 1 || emp[0].t !== 'BR' || emp[0].kind !== 'empalme') fail('UNIONES', `empalme bridado entre líneas: ${JSON.stringify(emp.map(j => j.t + ' ' + j.kind))}`);
  // Red de cañerías: caño – válvula – caño con junta de 3 mm, y un ramal que llega al medio del segundo caño
  const N = PCF.network([{ id: 'J', comps: [{ t: 'PIPE', d: 'p', e: [P(0), P(100)] }, { t: 'VALVE', d: 'v', e: [P(103), P(200)] }, { t: 'PIPE', d: 'p', e: [P(203), P(600)] }] },
    { id: 'K', comps: [{ t: 'PIPE', d: 'p', e: [P(400), P(400, 300)] }] }, { id: 'M', comps: [{ t: 'PIPE', d: 'p', e: [P(640), P(700)] }] }], 'original', { gap: 6 });
  const lk = N.links.map(l => l.slice().sort((x, y) => x - y).join('-')).sort().join(' ');
  if (N.n !== 6 || N.gates.join() !== '1' || lk !== '0-1 2-3 3-4') fail('RED', `nudos ${N.n}, válvulas ${N.gates}, uniones ${lk}`);
  jtNote = `Mapa de uniones: ${nJ} juntas en los dos skids y el retorno de ácido, las esperadas; slip-on, junta, CPVC, rosca, stub-in, sockolet y empalmes bien`;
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
if (connNote) console.log(connNote);
if (bocNote) console.log(bocNote);
if (jtNote) console.log(jtNote);
if (fails) { console.log(`FALLARON ${fails} controles`); process.exit(1); }
console.log('OK · ida y vuelta sin diferencias');
