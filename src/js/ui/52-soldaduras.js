// @parte ui.js · 52-soldaduras · pestaña Pruebas: seguimiento de soldaduras junta por junta. No corre suelta: build.py junta las partes en orden y saca esta línea.
    /* =================== 4b. SOLDADURAS (22/12/2026) ===================
       Las juntas salen del mapa de uniones (weldList): BW, SW, slip-on y derivaciones. Pegadas, roscadas y bridadas no van acá.
       Cada junta guarda estado, soldador y fecha, por línea + tipo + posición: si cambia la numeración, el dato no se corre.
       El N° es el mismo «Junta N°» del CSV del mapa de uniones. */
    const SD_KEY = 'maqueta-skids-soldaduras-v1';
    const SDST = { sin: ['Sin marcar', 0x4b5563], pre: ['Presentada', 0xf0a020], sol: ['Soldada', 0x2f7ed8], end: ['END aprobado', 0x1f9d55] };
    const SD_KEYS = Object.keys(SDST);
    const SD_TIPO = { BW: 'a tope (BW)', SW: 'socket (SW)', SO: 'slip-on', DE: 'derivación' };
    const SD_PIEZA = { PIPE: 'caño', ELBOW: 'codo', BEND: 'curva', TEE: 'tee', FLANGE: 'brida', OLET: 'derivación', COUPLING: 'cupla', CAP: 'casquete', VALVE: 'válvula',
      INSTRUMENT: 'instrumento', UNION: 'unión doble', PLUG: 'tapón', 'REDUCER-CONCENTRIC': 'reducción', 'REDUCER-ECCENTRIC': 'reducción excéntrica', CROSS: 'cruz' };
    const SD_NEAR = 10;   // mm: una junta corrida menos que esto sigue siendo la misma
    const sdPieza = t => SD_PIEZA[t] || String(t || '').toLowerCase();
    const sdEstado = k => Object.prototype.hasOwnProperty.call(SDST, k);
    const sdFecha = f => /^\d{4}-\d{2}-\d{2}$/.test(f || '') ? f : '';
    const sdDia = f => f ? f.split('-').reverse().join('/') : '';
    let SD = null, sdUser = store.get(SD_KEY, {});
    if (!sdUser || typeof sdUser !== 'object') sdUser = {};

    function sdCerca(id, t, p, d0) {
      let best = null, bd = d0;
      SD.forEach(J => { if (J.linea !== id || J.t !== t) return; const d = Math.hypot(...J.p.map((v, a) => v - p[a])); if (d < bd) { bd = d; best = J; } });
      return best;
    }
    function sdList() {
      if (SD) return SD;
      const vistas = {};
      SD = weldList().filter(j => SD_TIPO[j.t]).map(j => {
        let key = `${j.id}|${j.t}|${j.p.map(Math.round).join(',')}`;
        vistas[key] = (vistas[key] || 0) + 1;
        if (vistas[key] > 1) key += '#' + vistas[key];     // dos soldaduras en el mismo punto (cupla y casquete)
        const it = items.get(j.id);
        return { key, linea: j.id, nombre: it ? it.name : j.id, area: j.area, origen: j.origen, t: j.t, nro: j.nro, id: `${j.id} · S${String(j.nro).padStart(2, '0')}`, corto: `S${String(j.nro).padStart(2, '0')}`,
          dn: inch(j.rb || j.bore), pulg: j.rb || j.bore, piezas: `${sdPieza(j.ta)} con ${sdPieza(j.tb)}`, otra: j.otra, p: j.p, ax: j.ax, bore: j.bore, rb: j.rb || j.bore };
      }).sort((a, b) => (a.area + a.linea).localeCompare(b.area + b.linea, 'es', { numeric: true }) || a.nro - b.nro);
      // lo guardado antes de un retoque de la maqueta se pasa a la junta más cercana de la misma línea y tipo
      const claves = new Set(SD.map(J => J.key)); let movio = false;
      Object.keys(sdUser).forEach(k => {
        if (claves.has(k)) return;
        const [id, t, xyz] = k.split('|'), p = String(xyz || '').split('#')[0].split(',').map(Number);
        if (p.length !== 3 || p.some(isNaN)) return;
        const J = sdCerca(id, t, p, SD_NEAR);
        if (J && !sdUser[J.key]) { sdUser[J.key] = sdUser[k]; delete sdUser[k]; movio = true; }
      });
      if (movio) store.set(SD_KEY, sdUser);
      return SD;
    }
    const sdOf = J => (sdUser[J.key] && sdEstado(sdUser[J.key].e) ? sdUser[J.key].e : 'sin');
    const sdDato = J => sdUser[J.key] || {};
    const sdHecha = J => sdOf(J) === 'sol' || sdOf(J) === 'end';
    function sdResumen(L) {
      const r = { n: L.length, pulg: 0, pulgOk: 0 }; SD_KEYS.forEach(k => { r[k] = 0; });
      L.forEach(J => { r[sdOf(J)]++; r.pulg += J.pulg; if (sdHecha(J)) r.pulgOk += J.pulg; });
      r.hechas = r.sol + r.end;
      return r;
    }
    const sdNum = x => mqNum(x, x % 1 ? 1 : 0);

    /* ---- Filtros ---- */
    function sdFiltro() {
      const a = $('sdArea').value, o = $('sdOrigen').value, t = $('sdTipo').value, e = $('sdEstado').value;
      return sdList().filter(J => (a === 'all' || J.area === a) && (o === 'all' || J.origen === o) && (t === 'all' || J.t === t) &&
        (e === 'all' || (e === 'falta' ? !sdHecha(J) : e === 'noend' ? sdOf(J) !== 'end' : sdOf(J) === e)));
    }

    /* ---- Anillos en 3D (se crean recién al mostrarlos; siguen a los filtros) ---- */
    const sdMat = {};
    SD_KEYS.forEach(k => { sdMat[k] = new THREE.MeshStandardMaterial({ color: SDST[k][1], metalness: 0.1, roughness: 0.5, emissive: SDST[k][1], emissiveIntensity: 0.35 }); });
    let sdG = null;
    const sdInfoTxt = J => {
      const d = sdDato(J);
      return `${J.nombre} · ${J.piezas}${J.otra ? ` (empalme con ${J.otra})` : ''}. Estado: ${SDST[sdOf(J)][0]}${d.s ? ` · soldador ${d.s}` : ''}${d.f ? ` · ${sdDia(d.f)}` : ''}.`;
    };
    function sdMarkers(show) {
      if (show && !sdG) {
        sdG = new THREE.Group(); sdG.name = 'soldaduras';
        const OD = CTL.SP_OD || {}, geos = {};
        sdList().forEach(J => {
          // el anillo abraza el accesorio: en el socket y la slip-on la junta queda dentro de la pieza
          const od = OD[J.rb] || 0.03, r = od / 2 * (J.t === 'BW' ? 1 : 1.22) + 0.006, g = r.toFixed(4);
          const geo = geos[g] || (geos[g] = new THREE.TorusGeometry(r, 0.0065, 8, 28));
          const ax = J.ax ? new V(J.ax[0], J.ax[2], -J.ax[1]) : new V(0, 1, 0);
          const m = new THREE.Mesh(geo, sdMat[sdOf(J)]);
          m.position.copy(plantToWorld(J.p));
          // la derivación se dibuja sobre la pared del caño y la slip-on atrás de la brida, donde está el cordón
          if (J.t === 'DE') m.position.addScaledVector(ax, (OD[J.bore] || 0.03) / 2 + 0.004); else if (J.t === 'SO') m.position.addScaledVector(ax, 0.022);
          m.quaternion.setFromUnitVectors(new V(0, 0, 1), ax);
          m.userData.weld = J.key;
          m.userData.info = { t: `Soldadura ${J.id}`, tag: J.corto, area: J.area, dn: J.dn, d: sdInfoTxt(J) };
          J.mesh = m; sdG.add(m);
        });
        scene.add(sdG);
      }
      if (sdG) { sdG.visible = !!show; if (show) { const ver = new Set(sdFiltro()); sdList().forEach(J => { J.mesh.visible = ver.has(J); }); } }
      leyendaMarcas.sd = show ? { t: 'Soldaduras', f: SD_KEYS.map(k => [SDST[k][1], SDST[k][0]]) } : null;
      pintarLeyenda();
      if (window.__requestRender) window.__requestRender(2);
    }
    function sdPintar(L) {
      const sel = selTop && L.find(J => J.mesh === selTop.obj);
      if (sel) clearSelection();
      L.forEach(J => { if (J.mesh) { J.mesh.material = sdMat[sdOf(J)]; J.mesh.userData.info.d = sdInfoTxt(J); } });
      if (sel) selectObject(sel.mesh, sel.mesh.userData.info, sel.mesh.position);
      if (window.__requestRender) window.__requestRender(2);
    }

    /* ---- Cambios ---- */
    // Al pasar a Soldada o END se copian el soldador y la fecha de arriba, solo si la junta no los tenía
    function sdMarcar(J, k) {
      if (!sdEstado(k)) return;
      if (k === 'sin') { delete sdUser[J.key]; return; }
      if (k === 'pre') { sdUser[J.key] = { e: k }; return; }   // vuelve a presentarse (o se rehace): soldador y fecha se cargan de nuevo
      const u = Object.assign({}, sdUser[J.key], { e: k });
      if (k === 'sol' || k === 'end') {
        const s = safeStr($('sdSold').value, 40).trim(), f = sdFecha($('sdFecha').value);
        if (!u.s && s) u.s = s;
        if (!u.f && f) u.f = f;
      }
      sdUser[J.key] = u;
    }
    function sdGuardar(L) { store.set(SD_KEY, sdUser); sdPintar(L); renderSD(); }
    function sdSet(key, c) {
      const J = sdList().find(x => x.key === key); if (!J) return;
      if (c.e !== undefined) sdMarcar(J, c.e);
      if (sdUser[key] && sdHecha(J)) {
        if (c.s !== undefined) { const s = safeStr(c.s, 40).trim(); if (s) sdUser[key].s = s; else delete sdUser[key].s; }
        if (c.f !== undefined) { const f = sdFecha(c.f); if (f) sdUser[key].f = f; else delete sdUser[key].f; }
      }
      sdGuardar([J]);
    }

    /* ---- Lista: una fila por línea; las juntas se arman al abrirla ---- */
    const sdAbiertas = new Set();
    const sdOpts = k => SD_KEYS.map(x => `<option value="${x}"${x === k ? ' selected' : ''}>${SDST[x][0]}</option>`).join('');
    function sdFila(J) {
      const st = sdOf(J), d = sdDato(J), quien = [d.s, sdDia(d.f)].filter(Boolean).join(' · ');
      return `<div class="av-row"><span class="av-dot" style="background:${hex(SDST[st][1])}"></span><button type="button" class="av-name" data-w="${esc(J.key)}" title="Ver en 3D"><span><b>${J.corto}</b> · ${esc(J.dn)} ${esc(SD_TIPO[J.t])}` +
        `<small>${esc(J.piezas)}${J.otra ? ' · empalme con ' + esc(J.otra) : ''}${quien ? `<br>${esc(quien)}` : ''}</small></span></button>` +
        `<select data-w="${esc(J.key)}" aria-label="Estado de ${esc(J.id)}">${sdOpts(st)}</select></div>`;
    }
    const sdFilas = L => `<div class="sd-todas"><span>Marcar las ${L.length} que se ven</span><select data-linea="${esc(L[0].linea)}" aria-label="Marcar todas las juntas de ${esc(L[0].linea)}"><option value="">Elegir…</option>${SD_KEYS.map(k => `<option value="${k}">${SDST[k][0]}</option>`).join('')}</select></div>` + L.map(sdFila).join('');
    function sdPorLinea() { const m = new Map(); sdFiltro().forEach(J => { (m.get(J.linea) || m.set(J.linea, []).get(J.linea)).push(J); }); return m; }
    function renderSD() {
      const box = $('sdList'); if (!box || curTab !== 'prb' || prbSub !== 'sd') return;
      const t = sdResumen(sdList()), nf = ['sdArea', 'sdOrigen', 'sdTipo', 'sdEstado'].filter(x => $(x).value !== 'all').length;
      $('sdFiltN').textContent = nf ? `${nf} puesto${nf > 1 ? 's' : ''} · ${sdFiltro().length} juntas` : 'ninguno';
      $('sdSum').innerHTML = SD_KEYS.map(k => `<span><i style="background:${hex(SDST[k][1])}"></i>${SDST[k][0]} <b>${t[k]}</b></span>`).join('') +
        ` <span>de ${t.n} soldaduras · <b>${sdNum(t.pulgOk)}</b> de ${sdNum(t.pulg)} pulgadas soldadas</span>`;
      $('sdQuienes').innerHTML = [...new Set(Object.values(sdUser).map(u => u && u.s).filter(Boolean))].sort().map(s => `<option value="${esc(s)}"></option>`).join('');
      const M = sdPorLinea();
      box.innerHTML = [...M].map(([id, L]) => {
        const r = sdResumen(L);
        return `<details class="sd-l" data-linea="${esc(id)}"${sdAbiertas.has(id) ? ' open' : ''}><summary><span>${esc(L[0].nombre)}<small>${esc(L[0].area)} · ${r.hechas} de ${r.n} soldadas${r.end ? ` · ${r.end} con END` : ''}</small></span></summary><div>${sdAbiertas.has(id) ? sdFilas(L) : ''}</div></details>`;
      }).join('') || '<div class="mto-empty">Ninguna soldadura con este filtro.</div>';
      if (sdG && sdG.visible) sdMarkers(true);
    }
    $('sdList').addEventListener('toggle', e => {
      const d = e.target; if (!d.dataset || !d.dataset.linea) return;
      const id = d.dataset.linea;
      if (!d.open) { sdAbiertas.delete(id); return; }
      if (sdAbiertas.has(id)) return;
      sdAbiertas.add(id);
      d.lastElementChild.innerHTML = sdFilas(sdPorLinea().get(id) || []);
    }, true);
    $('sdList').addEventListener('change', e => {
      const s = e.target;
      if (s.dataset.w) { sdSet(s.dataset.w, { e: s.value }); return; }
      if (!s.dataset.linea || !s.value) return;
      const L = sdPorLinea().get(s.dataset.linea) || [], conDatos = L.filter(J => sdUser[J.key]).length;
      if (s.value === 'sin' && conDatos && !window.confirm(`Se borran el estado, el soldador y la fecha de ${conDatos} juntas de ${s.dataset.linea}. ¿Seguir?`)) { s.value = ''; return; }
      L.forEach(J => sdMarcar(J, s.value));
      sdGuardar(L);
    });
    $('sdList').addEventListener('click', e => {
      const b = e.target.closest('button[data-w]'); if (!b) return;
      sdMarkers(true);
      const J = sdList().find(x => x.key === b.dataset.w); if (J) flyToObjs([J.mesh]);
    });
    ['sdArea', 'sdOrigen', 'sdTipo', 'sdEstado'].forEach(x => $(x).addEventListener('change', renderSD));
    $('sdKeep').addEventListener('change', () => sdMarkers($('sdKeep').checked || (curTab === 'prb' && prbSub === 'sd')));
    $('sdCsv').addEventListener('click', () => download(`Soldaduras-skids-AES-${isoHoy()}.csv`, sdCSV(), 'text/csv;charset=utf-8'));

    /* ---- Cuadro de datos al tocar un anillo ---- */
    function sdInspector(box, key) {
      const J = sdList().find(x => x.key === key); if (!J) return;
      const d = sdDato(J), w = document.createElement('div'); w.className = 'sd-i';
      w.innerHTML = `<label>Estado<select data-c="e">${sdOpts(sdOf(J))}</select></label>` + (!sdHecha(J) ? '' :
        `<label>Soldador<input type="text" data-c="s" maxlength="40" list="sdQuienes" value="${esc(d.s || '')}" placeholder="nombre o cuño" autocomplete="off"></label><label>Fecha<input type="date" data-c="f" value="${esc(d.f || '')}"></label>`);
      box.appendChild(w);
      w.addEventListener('change', e => sdSet(J.key, { [e.target.dataset.c]: e.target.value }));
    }

    /* ---- Planilla, JSON e informe ---- */
    function sdCSV() {
      const L = sdFiltro(), r = sdResumen(L);
      return csvBuild(`Seguimiento de soldaduras · ${META.proyecto || ''} · ${META.planta || ''} · ${hoy()} · ${r.hechas} de ${r.n} soldadas · ${sdNum(r.pulgOk)} de ${sdNum(r.pulg)} pulgadas`,
        ['Línea', 'Descripción', 'Área', 'Origen', 'Junta', 'Tipo', 'DN', 'Piezas', 'Empalme con', 'Estado', 'Soldador', 'Fecha', 'X (mm)', 'Y (mm)', 'Z (mm)'],
        L.map(J => { const d = sdDato(J); return [J.linea, J.nombre, J.area, J.origen, J.corto, J.t, J.dn, J.piezas, J.otra, SDST[sdOf(J)][0], d.s || '', sdDia(d.f), J.p[0], J.p[1], J.p[2]]; }));
    }
    const sdExport = () => sdList().filter(J => sdUser[J.key]).map(J => { const d = sdDato(J); return { linea: J.linea, junta: J.corto, tipo: J.t, dn: J.dn, estado: SDST[sdOf(J)][0], soldador: d.s || '', fecha: d.f || '', pos_mm: J.key.split('|')[2] }; });
    function sdImport(a) {
      sdList(); sdUser = {}; let n = 0;
      a.forEach(x => {
        if (!x || typeof x !== 'object') return;
        const k = SD_KEYS.find(y => SDST[y][0] === x.estado); if (!k || k === 'sin') return;
        const p = String(x.pos_mm || '').split('#')[0].split(',').map(Number); if (p.length !== 3 || p.some(isNaN)) return;
        const J = SD.find(y => y.key === `${x.linea}|${x.tipo}|${x.pos_mm}`) || sdCerca(x.linea, x.tipo, p, SD_NEAR);
        if (!J || sdUser[J.key]) return;
        const u = { e: k }, s = safeStr(x.soldador, 40).trim(), f = sdFecha(x.fecha);
        if (s) u.s = s; if (f) u.f = f;
        sdUser[J.key] = u; n++;
      });
      store.set(SD_KEY, sdUser); sdPintar(SD); renderSD();
      return n;
    }
    // resumen por línea para la ficha imprimible
    function sdTabla() {
      const m = new Map(); sdList().forEach(J => { (m.get(J.linea) || m.set(J.linea, []).get(J.linea)).push(J); });
      return [...m].map(([id, L]) => {
        const r = sdResumen(L), q = [...new Set(L.map(J => sdDato(J).s).filter(Boolean))].join(', ');
        return `<tr><td><b>${esc(id)}</b></td><td>${esc(L[0].area)}</td><td>${r.n}</td><td>${r.pre}</td><td>${r.sol}</td><td>${r.end}</td><td>${sdNum(r.pulgOk)} / ${sdNum(r.pulg)}</td><td>${esc(q || '—')}</td></tr>`;
      }).join('');
    }
