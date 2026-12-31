// @parte ui.js · 30-mto · pestaña Material: MTO automático, consulta rápida y planillas CSV. No corre suelta: build.py junta las partes en orden y saca esta línea.
    /* =================== 2. MTO AUTOMÁTICO =================== */
    const IN = CTL.IN_BY_BORE;   // tabla dimensional única (scene/00-base.js)
    const inch = b => IN[b] || (b ? b + '"' : '');
    const clean = d => String(d || '').replace(/\s*pos\.\s*[\d/]+/gi, '').replace(/\s*\(CUSTOM\)/gi, '').replace(/\s*\((?=[^)]*[a-záéíóúñ]{3})[^)]*\)/g, '').replace(/\s+/g, ' ').trim();
    const catOf = t => t === 'PIPE' ? 'Cañería' : t === 'VALVE' ? 'Válvulas' : t === 'INSTRUMENT' ? 'Instrumentos' : 'Accesorios y bridas';
    const len3 = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const CAT_ORDER = ['Cañería', 'Válvulas', 'Accesorios y bridas', 'Instrumentos', 'Soportes', 'Bulonería B16.5'];
    let MTO = null;
    function buildMTO() {
      const acc = new Map();
      // cada renglón guarda cuánto aporta cada elemento de avance, para poder filtrar por estado (revisión técnica 14/12)
      const add = (area, origen, fuente, cat, desc, dn, qty, unit, item) => {
        const k = [area, origen, cat, desc, dn, unit].join('|');
        const r = acc.get(k) || { area, origen, fuente, cat, desc, dn, qty: 0, unit, ids: {} };
        r.qty += qty; acc.set(k, r);
        const ik = item || '';
        r.ids[ik] = (r.ids[ik] || 0) + qty;
      };
      // a) Skids: componentes PCF realmente dibujados (ya sin las piezas que se sacaron en obra)
      Object.entries(CTL.PCF_USED || {}).forEach(([key, U]) => {
        const area = areaKey(U.area);
        U.list.forEach(c => {
          const spec = c.spec || ((CTL.PCF_ATTR[key] || {})[c.l] || ['', ''])[1];
          const dn = inch(c.b || c.pb);
          const it = `${key === 'S' ? 'SKS' : 'SKA'}-${c.l}`;
          if (c.t === 'PIPE') add(area, 'Skid PCF', 'PCF', 'Cañería', `Caño ${spec}`, dn, len3(c.e[0], c.e[1]) / 1000, 'm', it);
          else add(area, 'Skid PCF', 'PCF', catOf(c.t), clean(c.d), dn, 1, 'u', it);
        });
      });
      // b) Interconexiones con spool PCF del usuario (cada vez que se colocó en la maqueta)
      const spoolTitles = new Set();
      const hasSpoolAncestor = o => { for (let p = o; p && p !== scene; p = p.parent) if (p.userData && p.userData.spoolTag) return true; return false; };
      (CTL.SPOOL_USE || []).forEach(u => {
        const sp = CTL.OBRA_SPOOLS[u.key]; if (!sp) return;
        if (u.t) spoolTitles.add(u.t);
        const area = areaKey(u.area);
        const it = u.tag || titleTag[u.t] || ('SPOOL-' + u.key.toUpperCase());
        const origen = (isExistId(it) || /\(existente\)/i.test(u.t || '')) ? 'Existente' : 'Interconexión obra';
        sp.comps.forEach(c => {
          const bore = (c.e && c.e[0] && c.e[0][3]) || (c.b && c.b[3]) || c.pb || 0;
          const dn = inch(bore);
          if (c.t === 'PIPE' && c.e && c.e.length >= 2) add(area, origen, 'PCF', 'Cañería', `Caño ${c.spec || sp.spec}`, dn, len3(c.e[0], c.e[1]) / 1000, 'm', it);
          else add(area, origen, 'PCF', catOf(c.t), clean(c.desc), dn, 1, 'u', it);
        });
      });
      // c) Interconexiones relevadas en obra (sin PCF): caño y codos medidos sobre el modelo
      const OD = CTL.SP_OD || {};
      const odList = Object.keys(OD).map(Number);
      const relev = new Map();
      scene.traverse(o => {
        if (layerOf(o) !== 'obra' || hasSpoolAncestor(o)) return;
        const i = o.userData && o.userData.info;
        if (!i || !i.tag || !i.t) return;
        if (spoolTitles.has(i.t) || /^PEND-SAL/.test(i.tag) || /^Boquilla|Bandeja/.test(i.t)) return;
        if (!relev.has(i.t)) relev.set(i.t, { t: i.t, area: areaKey(i.area), dn: i.dn || '', tag: i.tag, mto: o.userData.mto });
      });
      relev.forEach(r => {
        const origen = isExistId(r.tag) ? 'Existente' : 'Interconexión obra';
        // soportes: traen su propia lista de materiales [descripción, medida, cantidad]
        if (r.mto) { r.mto.forEach(([d, dn, n]) => add(r.area, origen, 'diseño', 'Soportes', d, dn, n, 'u', r.tag)); return; }
        if (/^Válvula/.test(r.t)) { add(r.area, origen, 'relevado', 'Válvulas', r.t, r.dn, 1, 'u', r.tag); return; }
        if (/Radar|Sensor|Man[oó]metro/.test(r.t)) { add(r.area, origen, 'relevado', 'Instrumentos', r.t, r.dn, 1, 'u', r.tag); return; }
        if (/^Brida ciega|^Cupla/.test(r.t)) { add(r.area, origen, 'relevado', 'Accesorios y bridas', r.t, r.dn, 1, 'u', r.tag); return; }
        // caño y codos de todas las piezas con ese título
        scene.traverse(m => {
          if (!m.isMesh || !m.geometry || hasSpoolAncestor(m)) return;
          let p = m, t = null; while (p && !t) { const i = p.userData && p.userData.info; if (i && i.t) t = i.t; p = p.parent; }
          if (t !== r.t) return;
          const g = m.geometry, pr = g.parameters || {};
          if (g.type === 'CylinderGeometry' && Math.abs(pr.radiusTop - pr.radiusBottom) < 1e-6 && pr.height > 0.03) {
            const b = odList.find(b => Math.abs(OD[b] / 2 - pr.radiusTop) < 0.0015);
            if (b) add(r.area, origen, 'estimado del modelo', 'Cañería', `Caño · ${r.t}`, inch(b), pr.height, 'm', r.tag);
          } else if (g.type === 'TorusGeometry') {
            const b = odList.find(b => Math.abs(OD[b] / 2 - pr.tube) < 0.0015);
            if (b) add(r.area, origen, 'estimado del modelo', 'Accesorios y bridas', `Codo · ${r.t}`, inch(b), 1, 'u', r.tag);
          }
        });
      });
      // d) Bulonería: uniones bridadas encontradas por boltPass()
      const B = (window.__bolts && window.__bolts.list) || [];
      const DIA = { 0.0127: '½"', 0.0159: '⅝"' };
      const FLDN = CTL.FL_TO_LABEL;
      B.forEach(j => {
        const meshes = (j.ms && j.ms.length) ? j.ms : (j.m ? [j.m] : []);
        const candIds = meshes.map(m => meshItem.get(m) || itemOfObj(m)).filter(Boolean);
        let it = candIds.find(id => isExistId(id)) || candIds.find(id => !/^TK-/.test(id)) || candIds[0] || '';
        if (!it) it = j.layer === 'tk' ? (j.x < 3.4 ? 'TK-A' : 'TK-S') : (j.x < 3.4 ? 'SKID-A' : 'SKID-S');
        const itObj = items.get(it);
        const area = itObj ? itObj.area : (j.x < 3.4 ? 'Ácido' : 'Soda');
        const origen = isExistId(it) ? 'Existente' : (j.layer === 'obra' || j.layer === 'tk' ? 'Interconexión obra' : 'Skid PCF');
        const Lmm = Math.ceil(j.L * 1000 / 5) * 5, dia = DIA[j.d] || '';
        const dn = FLDN[Object.keys(FLDN).map(Number).find(k => Math.abs(k - j.od) < 0.002)] || '';
        add(area, origen, 'ASME B16.5', 'Bulonería B16.5', `Espárrago A193 B7 ${dia} × ${Lmm} mm (brida ${dn})`, dia, j.n, 'u', it);
        add(area, origen, 'ASME B16.5', 'Bulonería B16.5', `Tuerca hexagonal A194 2H ${dia}`, dia, 2 * j.n, 'u', it);
      });
      return [...acc.values()].sort((a, b) =>
        (CAT_ORDER.indexOf(a.cat) - CAT_ORDER.indexOf(b.cat)) || a.desc.localeCompare(b.desc, 'es') || a.dn.localeCompare(b.dn, 'es', { numeric: true }) || a.area.localeCompare(b.area));
    }
    // Filtro por estado de avance: «Solo pendientes» = pendiente, presentado o sin relevar; «Solo montados» = montado.
    // Lo que no se puede asignar a un elemento de avance queda solo en «Todos».
    const stMatch = (f, id) => { if (!id || isExistId(id)) return false; const s = stateOf(id); return f === 'mon' ? s === 'mon' : (s === 'pen' || s === 'pre' || s === 'sr'); };
    // Lo que baja cada CSV: una línea (id) o lo que muestra la consulta (General, un skid o Interconexión, con «Solo lo que falta montar»)
    const csvEntra = (id, r) => id ? r.id === id : mqScope(r) && (!MQ.pen || stMatch('pen', r.id));
    const csvTitulo = id => id ? `línea ${id}` : `${{ A: 'skid ácido', S: 'skid soda', obra: 'interconexión' }[MQ.v] || 'general'}${MQ.pen ? ' · solo lo que falta montar' : ''}`;
    const csvNombre = (pre, id) => `${pre}-${(id || { A: 'skid-acido', S: 'skid-soda', obra: 'interconexion' }[MQ.v] || 'general').replace(/[^\w-]+/g, '_')}${!id && MQ.pen ? '-falta-montar' : ''}-${isoHoy()}.csv`;
    function mtoRows(id) {
      const acc = new Map();
      mqAll().forEach(r => {
        const qty = id ? (r.ids[id] || 0)
          : !mqScope(r) || !mqHit(`${r.desc} ${r.dn} ${r.cat}`) ? 0
          : MQ.pen ? Object.entries(r.ids).reduce((s, [k, v]) => s + (stMatch('pen', k) ? v : 0), 0) : r.qty;
        if (qty < 1e-9) return;
        const k = [r.origen, r.cat, r.desc, r.dn, r.unit].join('|');   // junta las dos áreas
        const x = acc.get(k) || Object.assign({}, r, { qty: 0, areas: new Set() });
        x.qty += qty; x.areas.add(r.area); acc.set(k, x);
      });
      return [...acc.values()].map(x => Object.assign(x, { area: [...x.areas].join(' + ') }));
    }
    const fmtQ = r => r.unit === 'm' ? r.qty.toFixed(2).replace('.', ',') : String(Math.round(r.qty));
    function mtoCSV(id) {
      const q = s => `"${String(s).replace(/"/g, '""')}"`;
      const head = ['Área', 'Origen', 'Fuente', 'Categoría', 'Descripción', 'DN', 'Cantidad', 'Unidad'];
      const busca = !id && MQ.q.trim() ? ` · búsqueda: ${MQ.q.trim()}` : '';
      const meta = [`MTO ${META.proyecto || 'skids'} · ${META.planta || ''} · maqueta ${META.version || ''} · ${hoy()} · ${csvTitulo(id)}${busca}`];
      return '\ufeff' + [meta, head].concat(mtoRows(id).map(r => [r.area, r.origen, r.fuente, r.cat, r.desc, r.dn, fmtQ(r), r.unit]))
        .map(f => f.map(q).join(';')).join('\r\n');
    }
    function cutSheetCSV(id) {
      const reg = app.pcfReg;
      const q = s => `"${String(s == null ? '' : s).replace(/"/g, '""')}"`;
      const recs = reg ? [...reg.values()] : [];
      const rows = [];
      const sumByDn = new Map();
      let totalMm = 0;
      recs.sort((a, b) => (areaKey(a.area) + a.group + a.id).localeCompare(areaKey(b.area) + b.group + b.id, 'es', { numeric: true }))
        .forEach(rec => {
          const area = areaKey(rec.area);
          const isEx = isExistId(rec.id);
          const origen = isEx ? 'Existente' : (rec.src === 'skid' ? 'Skid PCF' : 'Interconexión obra');
          if (!csvEntra(id, { id: rec.id, area, origen })) return;
          const stLbl = ST[stateOf(rec.id)] ? ST[stateOf(rec.id)].n : 'Sin relevar';
          let cutN = 0;
          (rec.comps || []).forEach(c => {
            if (c.t !== 'PIPE' || !c.e || c.e.length < 2) return;
            const pts = (c.ew && c.ew.length >= 2) ? c.ew : c.e;
            const lMm = Math.round(len3(pts[0], pts[1]));
            if (lMm < 1) return;
            cutN++;
            totalMm += lMm;
            const dn = inch(c.e[0][3] || 0);
            const spec = c.spec || rec.spec || '';
            rows.push([rec.id, rec.title || rec.ref || '', area, origen, stLbl, String(cutN), dn, String(lMm), spec]);
            const sk = `${dn}|${spec}`;
            const cur = sumByDn.get(sk) || { dn, spec, cuts: 0, mm: 0 };
            cur.cuts++; cur.mm += lMm; sumByDn.set(sk, cur);
          });
        });
      const meta = [`Hoja de cortes por spool · ${META.proyecto || 'skids'} · ${hoy()} · ${csvTitulo(id)} · ${rows.length} cortes · ${(totalMm / 1000).toFixed(2).replace('.', ',')} m netos`];
      const head = ['Spool / Línea', 'Descripción', 'Área', 'Origen', 'Estado', 'Corte N°', 'DN', 'Largo neto (mm)', 'Spec'];
      const lines = [meta.map(q).join(';'), head.map(q).join(';')].concat(rows.map(r => r.map(q).join(';')));
      if (sumByDn.size) {
        lines.push('');
        lines.push(['RESUMEN POR DIÁMETRO Y SPEC', 'DN', 'Spec', 'Cortes', 'Total neto (m)', 'Barras 6 m (estim.)'].map(q).join(';'));
        [...sumByDn.values()]
          .sort((a, b) => a.dn.localeCompare(b.dn, 'es', { numeric: true }) || a.spec.localeCompare(b.spec, 'es'))
          .forEach(s => {
            const mNet = s.mm / 1000;
            lines.push(['', s.dn, s.spec, String(s.cuts), mNet.toFixed(2).replace('.', ','), String(Math.ceil(mNet / 6))].map(q).join(';'));
          });
      }
      return { csv: '﻿' + lines.join('\r\n'), cuts: rows.length, m: totalMm / 1000 };
    }
    /* =================== 2a. MAPA DE UNIONES =================== */
    // Juntas contadas sobre los PCF dibujados (MaquetaPCF.jointMap): cada encuentro de dos piezas es una junta.
    // Un empalme entre dos líneas va a la interconexión de obra (es la soldadura de campo); si no hay, a la primera.
    const WD_LBL = { BW: 'BW', SW: 'SW', SO: 'slip-on', DE: 'deriv.', PE: 'pegadas', RO: 'rosc.', BR: 'bridadas' };
    const WD_NOM = { BW: 'Soldadura a tope (BW)', SW: 'Soldadura socket (SW)', SO: 'Brida slip-on (2 cordones)', DE: 'Derivación soldada sobre caño', PE: 'Pegada CPVC', RO: 'Roscada', BR: 'Bridada' };
    const JT_ORDER = t => Object.keys(WD_LBL).indexOf(t);
    const cordones = (t, n) => t === 'SO' ? 2 * n : /^(BW|SW|DE)$/.test(t) ? n : '';   // pegadas, roscas y bridas no llevan cordón
    let WELDS = null;
    function weldList() {
      if (WELDS) return WELDS;
      const P = window.MaquetaPCF, reg = app.pcfReg;
      if (!P || !P.jointMap || !reg) return (WELDS = []);
      const { rules } = P.compileRules((window.__MAQUETA_DATA__ || {}).PCF_SKEY);
      const origenOf = rec => !rec ? '' : isExistId(rec.id) ? 'Existente' : rec.src === 'skid' ? 'Skid PCF' : 'Interconexión obra';
      const rank = id => { const r = reg.get(id); return !r ? 9 : isExistId(id) ? 3 : r.src === 'skid' ? 2 : 1; };
      WELDS = P.jointMap([...reg.values()], 'planta', { gap: 6, rules }).map(j => {
        const id = j.a === j.b || rank(j.a) <= rank(j.b) ? j.a : j.b, rec = reg.get(id);
        return Object.assign(j, { id, otra: j.a === j.b ? '' : (id === j.a ? j.b : j.a), area: areaKey(rec && rec.area), origen: origenOf(rec), dn: inch(j.bore) });
      }).filter(j => j.origen !== 'Existente');
      // N° de junta dentro de la línea, primero las soldadas: el mismo en el CSV y en Pruebas → Soldaduras
      const n = {};
      WELDS.slice().sort((a, b) => JT_ORDER(a.t) - JT_ORDER(b.t)).forEach(j => { j.nro = n[j.id] = (n[j.id] || 0) + 1; });
      return WELDS;
    }
    const weldCount = L => { const n = {}; L.forEach(j => { n[j.t] = (n[j.t] || 0) + 1; }); return n; };
    const weldShort = (n, slip) => Object.keys(WD_LBL).filter(t => n[t])
      .map(t => `${n[t]} ${WD_LBL[t]}${t === 'SO' && slip ? ` (${2 * n[t]} cordones)` : ''}`).join(' · ');
    const weldStrip = L => L.length ? `<div class="mq-welds"><b>Uniones:</b> ${esc(weldShort(weldCount(L), true))}</div>` : '';
    function weldCSV(id) {
      const q = s => `"${String(s == null ? '' : s).replace(/"/g, '""')}"`;
      const sortId = (a, b) => (a.area + a.id).localeCompare(b.area + b.id, 'es', { numeric: true });
      const rows = weldList().filter(j => csvEntra(id, j))
        .sort((a, b) => sortId(a, b) || JT_ORDER(a.t) - JT_ORDER(b.t));
      const sum = new Map();
      const out = rows.map(j => {
        const it = items.get(j.id), st = ST[stateOf(j.id)] ? ST[stateOf(j.id)].n : 'Sin relevar';
        const k = `${j.t}|${j.dn}`, s = sum.get(k) || { t: j.t, dn: j.dn, bore: j.bore, n: 0 }; s.n++; sum.set(k, s);
        return [j.id, it ? it.name : '', j.area, j.origen, st, j.nro, j.t, WD_NOM[j.t], j.dn, cordones(j.t, 1),
          `${j.ta} ${j.da}`, `${j.tb} ${j.db}`, j.otra, j.p[0], j.p[1], j.p[2]].map(q).join(';');
      });
      const tot = weldCount(rows);
      const lines = [[`Mapa de uniones · ${META.proyecto || 'skids'} · ${hoy()} · ${csvTitulo(id)} · ${rows.length} juntas: ${weldShort(tot, true)}`].map(q).join(';'),
        ['Spool / Línea', 'Descripción', 'Área', 'Origen', 'Estado', 'Junta N°', 'Tipo', 'Unión', 'DN', 'Cordones', 'Pieza A', 'Pieza B', 'Empalme con', 'X (mm)', 'Y (mm)', 'Z (mm)'].map(q).join(';')].concat(out);
      if (sum.size) {
        lines.push('');
        lines.push(['RESUMEN POR TIPO Y DIÁMETRO', 'Tipo', 'Unión', 'DN', 'Juntas', 'Cordones'].map(q).join(';'));
        [...sum.values()].sort((a, b) => JT_ORDER(a.t) - JT_ORDER(b.t) || a.bore - b.bore)
          .forEach(s => lines.push(['', s.t, WD_NOM[s.t], s.dn, s.n, cordones(s.t, s.n)].map(q).join(';')));
      }
      return { csv: '﻿' + lines.join('\r\n'), n: rows.length, tot };
    }
    // Los tres botones: van junto a «Ver en 3D» en cada línea y arriba de la lista en las otras vistas
    const csvBotones = (cortes, uniones) => '<button type="button" class="sm" data-csv="mto">Descargar CSV</button>' +
      (cortes ? '<button type="button" class="sm" data-csv="cortes" title="Largos de corte de caño en mm">Hoja de cortes (CSV)</button>' : '') +
      (uniones ? '<button type="button" class="sm" data-csv="uniones" title="Juntas soldadas, pegadas, roscadas y bridadas">Mapa uniones (CSV)</button>' : '');
    function csvBajar(que, id) {
      const bajar = (pre, csv) => download(csvNombre(pre, id), csv, 'text/csv;charset=utf-8');
      if (que === 'mto') {
        const n = mtoRows(id).length; if (!n) { alertBox('No hay materiales para esta consulta.'); return; }
        bajar('MTO', mtoCSV(id)); alertBox(`Materiales bajados: ${n} renglones (${csvTitulo(id)}).`);
      } else if (que === 'cortes') {
        const c = cutSheetCSV(id); if (!c.cuts) { alertBox('No hay cortes de caño para esta consulta.'); return; }
        bajar('Cortes', c.csv); alertBox(`Hoja de cortes bajada: ${c.cuts} cortes, ${c.m.toFixed(1).replace('.', ',')} m (${csvTitulo(id)}).`);
      } else {
        const u = weldCSV(id); if (!u.n) { alertBox('No hay uniones para esta consulta.'); return; }
        bajar('Uniones', u.csv); alertBox(`Mapa de uniones bajado: ${u.n} juntas (${csvTitulo(id)}).`);
      }
    }

    /* =================== 2b. CONSULTA RÁPIDA DE MATERIALES =================== */
    // Totales por skid, por línea o generales, con buscador. Lee el mismo MTO automático .
    const MQ = { v: 'gen', q: '', pen: false, open: new Set() };
    const mqAll = () => { if (!MTO) MTO = buildMTO(); return MTO; };
    const mqNum = (x, d) => x.toFixed(d).replace('.', ',');
    const mqNorm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/½/g, '1/2').replace(/¼/g, '1/4').replace(/¾/g, '3/4').replace(/⅝/g, '5/8');
    const mqHit = s => { const q = mqNorm(MQ.q.trim()); return !q || q.split(/\s+/).every(w => mqNorm(s).includes(w)); };
    const mqScope = r => r.origen === 'Existente' ? false
      : MQ.v === 'A' ? (r.area === 'Ácido' && r.origen === 'Skid PCF')
      : MQ.v === 'S' ? (r.area === 'Soda' && r.origen === 'Skid PCF')
      : MQ.v === 'obra' ? r.origen === 'Interconexión obra' : true;
    // Reparte cada renglón del MTO por elemento de avance (línea del skid o conjunto de obra)
    function mqByItem() {
      const m = new Map();
      mqAll().forEach(r => Object.entries(r.ids || {}).forEach(([id, q]) => {
        if (MQ.pen && !stMatch('pen', id)) return;
        const k = id || '(sin asignar)';
        const L = m.get(k) || []; L.push({ cat: r.cat, desc: r.desc, dn: r.dn, unit: r.unit, area: r.area, origen: r.origen, qty: q }); m.set(k, L);
      }));
      return m;
    }
    function mqRowsScoped() {
      const out = new Map();
      mqAll().filter(mqScope).forEach(r => {
        const q = MQ.pen ? Object.entries(r.ids || {}).reduce((s, [id, v]) => s + (stMatch('pen', id) ? v : 0), 0) : r.qty;
        if (q < 1e-9) return;
        const k = [r.cat, r.desc, r.dn, r.unit].join('|');
        const x = out.get(k) || { cat: r.cat, desc: r.desc, dn: r.dn, unit: r.unit, qty: 0 };
        x.qty += q; out.set(k, x);
      });
      return [...out.values()];
    }
    function mqRowsExist() {
      const out = new Map();
      mqAll().filter(r => r.origen === 'Existente').forEach(r => {
        const k = [r.cat, r.desc, r.dn, r.unit].join('|');
        const x = out.get(k) || { cat: r.cat, desc: r.desc, dn: r.dn, unit: r.unit, qty: 0 };
        x.qty += r.qty; out.set(k, x);
      });
      return [...out.values()];
    }
    function mqTotals(rows) {
      const t = { can: 0, acc: 0, val: 0, ins: 0, sop: 0, esp: 0, dn: new Map() };
      rows.forEach(r => {
        if (r.cat === 'Cañería') { t.can += r.qty; t.dn.set(r.dn, (t.dn.get(r.dn) || 0) + r.qty); }
        else if (r.cat === 'Válvulas') t.val += r.qty;
        else if (r.cat === 'Instrumentos') t.ins += r.qty;
        else if (r.cat === 'Soportes') t.sop += r.qty;
        else if (r.cat === 'Bulonería B16.5') { if (/^Espárrago/.test(r.desc)) t.esp += r.qty; }
        else t.acc += r.qty;
      });
      return t;
    }
    const mqShort = t => [t.can > 0 ? `${mqNum(t.can, 1)} m caño` : '', t.acc ? `${Math.round(t.acc)} acc.` : '', t.val ? `${Math.round(t.val)} válv.` : '', t.ins ? `${Math.round(t.ins)} instr.` : '', t.sop ? `${Math.round(t.sop)} pzas. de soporte` : '', t.esp ? `${Math.round(t.esp)} esp.` : ''].filter(Boolean).join(' · ') || 'sin material';
    function mqCards(t) {
      const dn = [...t.dn.entries()].sort((a, b) => a[0].localeCompare(b[0], 'es', { numeric: true }))
        .map(([d, m]) => `<span>${esc(d || 's/d')}: <b>${mqNum(m, 1)} m</b></span>`).join('');
      return `<div class="mq-cards">
        <div><b>${mqNum(t.can, 1)}</b><span>m de caño</span></div>
        <div><b>${Math.round(t.acc)}</b><span>accesorios y bridas</span></div>
        <div><b>${Math.round(t.val)}</b><span>válvulas</span></div>
        <div><b>${Math.round(t.esp)}</b><span>espárragos</span></div>
      </div>${dn ? `<div class="mq-dn">${dn}</div>` : ''}`;
    }
    const mqRowHtml = r => `<div class="mto-r"><span class="mto-d">${esc(r.desc)}<small>${esc(r.dn || '')}${r.cat ? ' · ' + esc(r.cat) : ''}</small></span><b>${r.unit === 'm' ? mqNum(r.qty, 2) : Math.round(r.qty)} ${r.unit}</b></div>`;
    const mqSort = (a, b) => (CAT_ORDER.indexOf(a.cat) - CAT_ORDER.indexOf(b.cat)) || a.desc.localeCompare(b.desc, 'es') || String(a.dn).localeCompare(String(b.dn), 'es', { numeric: true });
    function renderMQ() {
      const box = $('mqList'); if (!box) return;
      document.querySelectorAll('#mqChips button').forEach(b => b.classList.toggle('on', b.dataset.v === MQ.v));
      const q = mqNorm(MQ.q.trim());
      const hit = mqHit;
      if (MQ.v !== 'lin') {
        const rows = mqRowsScoped().filter(r => hit(`${r.desc} ${r.dn} ${r.cat}`)).sort(mqSort);
        // las uniones no se filtran por material: con una búsqueda escrita no se muestran
        $('mqCards').innerHTML = mqCards(mqTotals(rows)) + (q ? '' : weldStrip(weldList().filter(j => mqScope(j) && (!MQ.pen || stMatch('pen', j.id))))) +
          (rows.length ? `<div class="row-btn mq-csv">${csvBotones(!q, !q)}</div>` : '');   // cortes y uniones no se filtran por texto
        let html = '', cat = '';
        rows.forEach(r => { if (r.cat !== cat) { cat = r.cat; html += `<div class="mto-c">${esc(cat)}</div>`; } html += mqRowHtml(Object.assign({}, r, { cat: '' })); });
        // Mostrar cañería existente aparte en General / Interconexión (sin sumar a los totales)
        if ((MQ.v === 'gen' || MQ.v === 'obra') && !MQ.pen) {
          const exRows = mqRowsExist().filter(r => hit(`existente ${r.desc} ${r.dn} ${r.cat}`)).sort(mqSort);
          if (exRows.length) {
            html += `<div class="mto-c mq-ex-h">Cañería existente (no suma a totales)</div><div class="mq-ex">${exRows.map(mqRowHtml).join('')}</div>`;
          }
        }
        box.innerHTML = html || '<div class="mto-empty">Sin materiales para esta consulta.</div>';
        return;
      }
      // Por línea
      const by = mqByItem();
      const sortId = (a, b) => {
        const A = items.get(a), B = items.get(b);
        return ((A ? A.area + A.grp : 'zz') + a).localeCompare((B ? B.area + B.grp : 'zz') + b, 'es', { numeric: true });
      };
      const allIds = [...by.keys()];
      const normIds = allIds.filter(id => !isExistId(id)).sort(sortId);
      const exIds = MQ.pen ? [] : allIds.filter(id => isExistId(id)).sort(sortId);
      let all = [], allW = [];
      const wBy = new Map();
      weldList().forEach(j => { if (!MQ.pen || stMatch('pen', j.id)) (wBy.get(j.id) || wBy.set(j.id, []).get(j.id)).push(j); });
      let html = '', grp = '';
      const conCanos = new Set([...(app.pcfReg ? app.pcfReg.values() : [])].filter(r => (r.comps || []).some(c => c.t === 'PIPE')).map(r => r.id));
      const renderLine = (id, isEx) => {
        const it = items.get(id), name = it ? it.name : id;
        let L = by.get(id);
        const lineHit = hit(`${id} ${name}${isEx ? ' existente' : ''}`);
        if (!lineHit) L = L.filter(r => hit(`${r.desc} ${r.dn} ${r.cat}`));
        if (!L.length) return '';
        const W = wBy.get(id) || [];
        if (!isEx) { all = all.concat(L); allW = allW.concat(W); }
        const t = mqTotals(L), open = MQ.open.has(id) || (!!q && !lineHit);
        const merged = new Map();
        L.forEach(r => { const k = [r.cat, r.desc, r.dn, r.unit].join('|'); const x = merged.get(k) || Object.assign({}, r, { qty: 0 }); x.qty += r.qty; merged.set(k, x); });
        return `<div class="mq-ln${open ? ' open' : ''}${isEx ? ' mq-ex' : ''}" data-id="${esc(id)}">
          <button type="button" class="mq-lh" data-act="tg"><b>${esc(id)}</b><span>${esc(name !== id ? name : '')}</span><small>${esc((isEx ? 'Existente (no suma) · ' : '') + mqShort(t))}</small></button>
          <div class="mq-lb">${W.length ? `<div class="mq-welds"><b>Uniones:</b> ${esc(weldShort(weldCount(W), true))}</div>` : ''}${[...merged.values()].sort(mqSort).map(mqRowHtml).join('')}
          ${it ? `<div class="row-btn"><button type="button" class="sm" data-act="ver">Ver en 3D</button>${csvBotones(conCanos.has(id), W.length)}</div>` : ''}</div></div>`;
      };
      normIds.forEach(id => {
        const it = items.get(id);
        const block = renderLine(id, false);
        if (!block) return;
        const g = it ? `${it.grp}` : 'Sin asignar';
        if (g !== grp) { grp = g; html += `<div class="mto-c">${esc(g)}</div>`; }
        html += block;
      });
      if (exIds.length) {
        let exHtml = '';
        exIds.forEach(id => { exHtml += renderLine(id, true); });
        if (exHtml) html += `<div class="mto-c mq-ex-h">Cañería existente (no suma a totales)</div>` + exHtml;
      }
      $('mqCards').innerHTML = mqCards(mqTotals(all)) + (q ? '' : weldStrip(allW));
      box.innerHTML = html || '<div class="mto-empty">Ninguna línea coincide.</div>';
    }
    if ($('mqChips')) {
      $('mqChips').addEventListener('click', e => { const b = e.target.closest('button[data-v]'); if (!b) return; MQ.v = b.dataset.v; renderMQ(); });
      $('mqQ').addEventListener('input', () => { MQ.q = $('mqQ').value; renderMQ(); });
      $('mqPen').addEventListener('change', () => { MQ.pen = $('mqPen').checked; renderMQ(); });
      $('mat-mq').addEventListener('click', e => { const b = e.target.closest('[data-csv]'); if (b) csvBajar(b.dataset.csv, (b.closest('.mq-ln') || { dataset: {} }).dataset.id); });
      $('mqList').addEventListener('click', e => {
        const ln = e.target.closest('.mq-ln'); if (!ln) return;
        const id = ln.dataset.id, act = e.target.closest('[data-act]');
        if (!act) return;
        if (act.dataset.act === 'tg') { MQ.open.has(id) ? MQ.open.delete(id) : MQ.open.add(id); ln.classList.toggle('open'); }
        if (act.dataset.act === 'ver') { const it = items.get(id); if (it) flyToObjs(it.meshes); }
      });
    }
    // Resumen para el inspector: «Materiales: 3,2 m caño · 6 acc. · 2 válv.» del elemento tocado
    function mqItemShort(id) { const L = mqByItem().get(id); return L ? mqShort(mqTotals(L)) : ''; }
    function mqOpenItem(id) {
      MQ.v = 'lin'; MQ.q = ''; MQ.pen = false; MQ.open = new Set([id]);
      if ($('mqQ')) $('mqQ').value = ''; if ($('mqPen')) $('mqPen').checked = false;
      setSideOpen(true); matSub = 'mq'; setTab('mto');
      const el = document.querySelector(`.mq-ln[data-id="${CSS.escape(id)}"]`);
      if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }

