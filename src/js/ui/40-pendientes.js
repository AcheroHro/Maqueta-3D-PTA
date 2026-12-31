// @parte ui.js · 40-pendientes · pestaña Pend.: punch list. No corre suelta: build.py junta las partes en orden y saca esta línea.
    /* =================== 3. PUNCH LIST =================== */
    const findBy = pred => { const r = []; scene.traverse(o => { const i = o.userData && o.userData.info; if (i && pred(i, o)) r.push(o); }); return r; };
    const byTag = tag => findBy(i => i.tag === tag);
    const PUNCH = [
      { id: 'P-01', t: 'Salida de ácido diluido 3"', d: 'Falta el material (CPVC SCH 80 de 3") y la traza. Después siguen 3 ramas de 3" a agua demi.', resp: 'Atelstam / AES', f: '10/12', objs: () => byTag('PEND-SAL-A') },
      { id: 'P-02', t: 'Válvulas de 3" de salida (ácido y soda)', d: 'No se montaron porque se salían de la batea; el colector termina en la brida. La nueva posición la define Luciano Stroppiana.', resp: 'L. Stroppiana (AES)', f: '12/12', objs: () => findBy(i => /el colector de 3" termina en esta brida/.test(i.d || '')) },
      { id: 'P-03', t: 'Embudo conectado a la descarga L10 (ácido y soda)', d: 'Se sacaron la viga, la ménsula y la abrazadera del embudo. El embudo abierto va conectado a la cañería de descarga L10 (dato del usuario 13/12).', resp: 'L. Stroppiana (AES)', f: '13/12', res0: '13/12/2026', objs: () => findBy(i => /^Embudo abierto/.test(i.t || '')) },
      { id: 'P-04', t: 'Bajada blanca de soda suelta', d: 'Reemplazada y conectada a la brida de 3" con el spool PCF «Soda_diluida-CS150-2in» (resuelto el 14/12).', resp: 'Atelstam', f: '12/12', res0: '14/12/2026', objs: () => byTag('OBRA-SAL-S') },
      { id: 'P-05', t: 'Spool de descarga de soda al canal', d: 'Sacado de la maqueta junto con la tee y el niple: lo reemplaza el PCF de la salida de soda (decisión del usuario 14/12).', resp: 'Atelstam', f: '10/12', res0: '14/12/2026', objs: () => byTag('OBRA-SAL-S') },
      { id: 'P-06', t: 'Spool de vaciado ajustado a la boquilla D del plano', d: 'Para que la punta llegue a D en la posición del plano del tanque, el spool quedó con 465 mm en el tramo hacia el costado, 438 mm en el tramo hacia el tanque y montante de 144 mm (ácido) y 224 mm (soda). Confirmado en obra por vos el 13/12.', resp: 'Atelstam', f: '13/12', res0: '13/12/2026', objs: () => byTag('OBRA-VAC-A').concat(byTag('OBRA-VAC-S')) },
      { id: 'P-07', t: 'Aislación y tracing del skid de soda', d: 'Lo provee e instala Atelstam; falta colocar. La alimentación eléctrica del tracing es de la empresa eléctrica.', resp: 'Atelstam', f: '10/12', objs: () => { const r = []; scene.traverse(o => { if (!o.isMesh || layerOf(o) !== 'ais') return; const c = new THREE.Box3().setFromObject(o).getCenter(new V()); if (c.x > 3.4) r.push(o); }); return r; } }
    ];
    const PK = 'maqueta-skids-punch-v1';
    let pState = store.get(PK, {});
    // Pendientes creados desde la maqueta con «+ Crear pendiente aquí» (revisión técnica 14/12)
    const PU_KEY = 'maqueta-skids-punch-usuario-v1';
    // pendientes creados en la maqueta: se limpian al leerlos (pueden venir de un JSON importado antes de este control)
    const cleanUser = u => {
      const id = u && safeId(u.id); if (!id) return null;
      return { id, t: safeStr(u.t, 120) || 'Pendiente', d: safeStr(u.d, 600), resp: safeStr(u.resp, 60), f: safeStr(u.f, 16), tag: safeStr(u.tag, 40),
        elem: safeStr(u.elem, 160), item: safeId(u.item), pos: safePos(u.pos) };
    };
    let pUser = (Array.isArray(store.get(PU_KEY, [])) ? store.get(PU_KEY, []) : []).map(cleanUser).filter(Boolean);
    const userObjs = u => () => u.tag ? byTag(u.tag) : (u.elem ? findBy(i => i.t === u.elem) : []);
    const toPunch = u => ({ id: u.id, t: u.t, d: u.d || '', resp: u.resp || '-', f: u.f || '', user: true, pos: u.pos, tag: u.tag || '', elem: u.elem || '', item: u.item || '', objs: userObjs(u) });
    pUser.forEach(u => PUNCH.push(toPunch(u)));
    // Modificados y eliminados (22/12): { id: { t, d, resp, f } } para los de la maqueta y { id: { del: true, pos } } para los eliminados
    const PE_KEY = 'maqueta-skids-punch-cambios-v1';
    let pCamb = store.get(PE_KEY, {});
    if (!pCamb || typeof pCamb !== 'object' || Array.isArray(pCamb)) pCamb = {};
    const PUNCH_BASE = PUNCH.filter(P => !P.user).map(P => Object.assign({}, P));
    const textos = x => ({ t: safeStr(x.t, 120).trim() || 'Pendiente', d: safeStr(x.d, 600).trim(), resp: safeStr(x.resp, 60).trim(), f: safeStr(x.f, 16).trim() });
    for (let i = PUNCH.length - 1; i >= 0; i--) {
      const P = PUNCH[i], c = pCamb[P.id]; if (P.user || !c) continue;
      if (c.del) PUNCH.splice(i, 1); else Object.assign(P, textos(c));
    }
    // el número de un pendiente eliminado no se vuelve a usar
    const nextPunchId = () => 'P-' + String([...PUNCH.map(P => P.id), ...PUNCH_BASE.map(P => P.id), ...Object.keys(pCamb)].reduce((m, id) => Math.max(m, parseInt(id.slice(2), 10) || 0), 0) + 1).padStart(2, '0');
    function punchTextos(P, x) {
      Object.assign(P, textos(x));
      if (P.user) { const u = pUser.find(v => v.id === P.id); if (u) Object.assign(u, textos(x)); }
      else {
        const b = PUNCH_BASE.find(v => v.id === P.id);
        if (['t', 'd', 'resp', 'f'].every(k => P[k] === b[k])) delete pCamb[P.id]; else pCamb[P.id] = textos(P);
      }
      pins.forEach(p => { if (p.P === P) p.el.title = `${P.id} · ${P.t}`; });
    }
    function punchQuitar(id) {
      const k = PUNCH.findIndex(P => P.id === id); if (k < 0) return;
      const P = PUNCH[k];
      PUNCH.splice(k, 1); pUser = pUser.filter(u => u.id !== id); delete pState[id];
      pCamb[id] = P.user ? { del: true, pos: P.pos } : { del: true };
      dropPins(id);
    }
    const punchGuardar = () => { store.set(PU_KEY, pUser); store.set(PK, pState); store.set(PE_KEY, pCamb); };
    const isRes = P => pState[P.id] ? !!pState[P.id].res : !!P.res0;
    const resDate = P => (pState[P.id] && pState[P.id].fecha) || (!pState[P.id] && P.res0) || '';
    const pinG = new THREE.Group(); pinG.name = 'punchPins'; scene.add(pinG);
    const pins = [];
    function makePins(P) {
      P.list = P.objs();
      const seen = [];
      const centers = [];
      if (P.pos) centers.push(new V(P.pos[0], P.pos[1] + 0.12, P.pos[2]));
      else P.list.forEach(o => {
        const b = new THREE.Box3().setFromObject(o); if (b.isEmpty()) return;
        const c = b.getCenter(new V()); c.y = b.max.y + 0.12; centers.push(c);
      });
      centers.forEach(c => {
        if (seen.length >= 2 || seen.some(s => s.distanceTo(c) < 0.6)) return;   // un pin por zona, dos como máximo
        seen.push(c);
        const el = document.createElement('button');
        el.className = 'pin'; el.type = 'button';
        el.textContent = P.id.slice(2).replace(/^0/, '');
        el.title = `${P.id} · ${P.t}`;
        el.addEventListener('pointerdown', ev => ev.stopPropagation());
        el.addEventListener('click', ev => { ev.stopPropagation(); setSideOpen(true); setTab('pend'); openPunch(P.id, true); });
        const lab = new CSS2DObject(el); lab.position.copy(c); lab.userData.pin = P.id;
        pinG.add(lab); pins.push({ P, lab, el });
      });
    }
    function dropPins(id) {
      for (let i = pins.length - 1; i >= 0; i--) if (pins[i].P.id === id) {
        pins[i].lab.removeFromParent(); if (pins[i].el.parentNode) pins[i].el.remove(); pins.splice(i, 1);
      }
    }
    PUNCH.forEach(makePins);
    function updatePins() {
      const keep = $('pinKeep') && $('pinKeep').checked;
      const show = curTab === 'av' || keep;
      pins.forEach(({ P, lab, el }) => {
        const res = isRes(P);
        lab.visible = show && !res;
        el.style.display = lab.visible ? '' : 'none';
      });
    }
    let pnForm = null;   // el que se está modificando, con lo escrito hasta ahora
    function renderPunch() {
      const ab = PUNCH.filter(P => !isRes(P)), re = PUNCH.filter(isRes), open = ab.length;
      $('pnCount').textContent = `${open} abiertos de ${PUNCH.length}`;
      if (pnForm && !ab.some(P => P.id === pnForm.id)) pnForm = null;
      const campo = (k, n, max) => `<label>${n}<input type="text" data-k="${k}" maxlength="${max}" value="${esc(pnForm[k])}"></label>`;
      const ficha = P => {
        if (pnForm && pnForm.id === P.id) return `<div class="pn pn-ed" data-id="${esc(P.id)}"><b class="pn-id">${esc(P.id)}</b>
          ${campo('t', 'Título', 120)}<label>Detalle<textarea data-k="d" rows="4" maxlength="600">${esc(pnForm.d)}</textarea></label>
          <div class="pn-2">${campo('resp', 'Responsable', 60)}${campo('f', 'Desde', 16)}</div>
          <div class="pn-b"><button type="button" class="sm on" data-act="ok">Guardar</button><button type="button" class="sm" data-act="no">Cancelar</button></div></div>`;
        const s = { res: isRes(P), fecha: resDate(P) };
        return `<div class="pn${s.res ? ' res' : ''}${P.user ? ' user' : ''}" data-id="${esc(P.id)}">
          <button class="pn-h" data-act="fly"><span class="pn-id">${esc(P.id)}</span><span class="pn-t">${esc(P.t)}</span></button>
          <div class="pn-d">${esc(P.d)}</div>
          <div class="pn-f"><span>${esc(P.resp)} · desde ${esc(P.f)}${s.res ? ' · resuelto ' + esc(s.fecha || '') : ''}</span></div>
          <div class="pn-b">${s.res ? '' : '<button type="button" class="sm" data-act="ed">Modificar</button>'}<button type="button" class="sm" data-act="del">Eliminar</button><label class="chk sm"><input type="checkbox" data-act="res"${s.res ? ' checked' : ''}> Resuelto</label></div></div>`;
      };
      $('pnList').innerHTML = (ab.map(ficha).join('') || '<div class="mto-empty">No hay pendientes abiertos.</div>') +
        (re.length ? `<div class="av-g">Resueltos (${re.length})</div>` + re.map(ficha).join('') : '');
      updatePins();
    }
    function openPunch(id, fly) {
      const card = document.querySelector(`.pn[data-id="${CSS.escape(String(id))}"]`);
      document.querySelectorAll('.pn.sel').forEach(c => c.classList.remove('sel'));
      if (card) { card.classList.add('sel'); if (card.scrollIntoView) card.scrollIntoView({ block: 'nearest' }); }
      const P = PUNCH.find(x => x.id === id);
      if (fly && P && P.list.length) flyToObjs(P.list);
      else if (fly && P && P.pos) { const c = new V(...P.pos); flyTo([c.x + (c.x > 3.5 ? 1.4 : -1.4), c.y + 1.0, c.z - 1.2], [c.x, c.y, c.z], 650); }
    }
    $('pnList').addEventListener('click', e => {
      const card = e.target.closest('.pn'); if (!card) return;
      if (e.target.closest('[data-act="fly"]')) openPunch(card.dataset.id, true);
      if (e.target.closest('[data-act="del"]')) {
        const id = card.dataset.id, P = PUNCH.find(x => x.id === id);
        if (!P || !window.confirm(`¿Eliminar ${id} · ${P.t}?${isRes(P) ? '' : ' Todavía no está resuelto.'}`)) return;
        punchQuitar(id); punchGuardar(); renderPunch();
        alertBox(`Se eliminó el pendiente ${id}.`);
      }
      if (e.target.closest('[data-act="ed"]')) {
        const P = PUNCH.find(x => x.id === card.dataset.id); if (!P) return;
        pnForm = { id: P.id, t: P.t, d: P.d, resp: P.resp === '-' ? '' : P.resp, f: P.f };
        renderPunch();
        const c = $('pnList').querySelector('.pn-ed'); c.scrollIntoView({ block: 'nearest' }); c.querySelector('input').focus({ preventScroll: true });
      }
      if (e.target.closest('[data-act="no"]')) { pnForm = null; renderPunch(); }
      if (e.target.closest('[data-act="ok"]')) {
        const P = PUNCH.find(x => x.id === pnForm.id);
        if (!pnForm.t.trim()) { alertBox('Falta el título del pendiente.'); card.querySelector('input').focus(); return; }
        punchTextos(P, Object.assign({}, pnForm, { resp: pnForm.resp.trim() || '-' })); pnForm = null;
        punchGuardar(); renderPunch();
        alertBox(`Se guardaron los cambios de ${P.id}.`);
      }
    });
    $('pnList').addEventListener('input', e => { if (pnForm && e.target.dataset.k) pnForm[e.target.dataset.k] = e.target.value; });
    $('pnList').addEventListener('change', e => {
      const cb = e.target.closest('[data-act="res"]'); if (!cb) return;
      const id = cb.closest('.pn').dataset.id;
      const P0 = PUNCH.find(x => x.id === id);
      if (cb.checked) pState[id] = P0 && P0.res0 ? undefined : { res: true, fecha: hoy() }; else pState[id] = P0 && P0.res0 ? { res: false } : undefined;
      if (!pState[id]) delete pState[id];
      store.set(PK, pState); renderPunch();
      alertBox(cb.checked ? `${id} resuelto: pasó al final de la lista.` : `${id} volvió a los abiertos.`);
    });
    $('pinKeep').addEventListener('change', updatePins);
    /* ---------- Estado de obra en un solo archivo (revisión técnica 14/12) ----------
       estado-obra-skids-AAAA-MM-DD.json = avance por elemento + pendientes (también los creados en la maqueta).
       Importar lee este archivo y también los viejos avance-skids-*.json y pendientes-skids-*.json. */
    function exportEstado() {
      const out = {
        tipo: 'estado-obra-skids-AES', formato: 2, fecha: hoy(),
        modelo: { proyecto: META.proyecto, planta: META.planta, version: META.version, fecha: META.fecha, responsable: META.responsable },
        avance: { porcentaje: $('avPct').textContent, estados: {} },
        pendientes: PUNCH.map(P => Object.assign({ id: P.id, titulo: P.t, detalle: P.d, responsable: P.resp, desde: P.f, estado: isRes(P) ? 'resuelto' : 'abierto', resuelto_el: isRes(P) ? resDate(P) : '' },
          P.user ? { creado_en_maqueta: true, tag: P.tag, elemento: P.elem, item: P.item, pos: P.pos } : pCamb[P.id] ? { modificado: true } : {})),
        pendientes_eliminados: Object.keys(pCamb).filter(id => pCamb[id].del).map(id => Object.assign({ id }, pCamb[id].pos ? { pos: pCamb[id].pos } : {}))
      };
      itemList.forEach(it => { out.avance.estados[it.id] = { elemento: it.name, estado: ST[stateOf(it.id)].n }; });
      out.comisionado = comisExport();
      out.bocas_aceptadas = bocasExport();
      const cg = cgLocales(); if (cg.length) out.canerias_cargadas = cg;
      download(`estado-obra-skids-${isoHoy()}.json`, JSON.stringify(out, null, 1), 'application/json');
      STORE.lastExport = Date.now(); STORE.dirty = false;
      try { localStorage.setItem(EXP_KEY, String(STORE.lastExport)); } catch (e) { /* sin guardado */ }
      saveChip(); renderStoreBox();
    }
    function importEstado(j) {
      if (!j || typeof j !== 'object') { alertBox('El archivo no tiene datos de esta maqueta.'); return; }
      const est = j.tipo === 'estado-obra-skids-AES' ? (j.avance && j.avance.estados) : (j.tipo === 'avance-skids-AES' || j.estados ? (j.estados || null) : null);
      const pend = j.tipo === 'estado-obra-skids-AES' ? j.pendientes : (j.tipo === 'pendientes-skids-AES' || Array.isArray(j.items) ? j.items : null);
      let nA = 0, nP = 0, nN = 0, nD = 0;
      const nCg = cgImportar(j), idsCg = new Set(cgLocales().map(x => x.id));   // cañerías cargadas en el otro equipo
      const mismaPos = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === 3 && a.every((v, i) => Math.abs(v - b[i]) < 0.002);
      if (est) {
        Object.keys(est).forEach(id => {
          if (!items.has(id) && !idsCg.has(id)) return;
          const v = est[id], name = typeof v === 'string' ? v : v && v.estado;
          const k = ST_KEYS.find(x => x === name || ST[x].n.toLowerCase() === String(name || '').toLowerCase());
          if (k) { if (k === (AV_DEFAULT[id] || 'sr')) delete avUser[id]; else avUser[id] = k; nA++; }
        });
        store.set(AV_KEY, avUser); pcfAvChanged();
        renderAvList(); renderBar(); if (colMode === 'av') { paintAvance(false); paintAvance(true); }
      }
      if (Array.isArray(pend)) {
        pend.forEach(it => {
          const pid = it && safeId(it.id);
          if (!pid) return;   // id vacío o con caracteres raros: se ignora
          let P0 = PUNCH.find(P => P.id === pid);
          const base = !P0 && !it.creado_en_maqueta && PUNCH_BASE.find(P => P.id === pid);
          if (base) {   // eliminado acá, pero vigente en el archivo: vuelve
            P0 = Object.assign({}, base); delete pCamb[pid];
            const k = PUNCH.findIndex(P => P.id.localeCompare(pid, 'es', { numeric: true }) > 0);
            PUNCH.splice(k < 0 ? PUNCH.length : k, 0, P0); makePins(P0);
          }
          const xs = { t: it.titulo, d: it.detalle, resp: it.responsable, f: it.desde };
          if (P0 && (P0.user ? it.creado_en_maqueta && mismaPos(P0.pos, it.pos) : it.modificado)) punchTextos(P0, xs);
          if (!P0 && it.creado_en_maqueta) {
            const u = cleanUser({ id: pid, t: it.titulo, d: it.detalle, resp: it.responsable, f: it.desde, tag: it.tag, elem: it.elemento, item: it.item, pos: it.pos });
            pUser.push(u); P0 = toPunch(u); PUNCH.push(P0); makePins(P0); delete pCamb[pid]; nN++;
          }
          if (!P0) return;
          if (it.estado === 'resuelto') pState[pid] = { res: true, fecha: safeStr(it.resuelto_el, 16) || hoy() };
          else if (P0.res0) pState[pid] = { res: false }; else delete pState[pid];
          nP++;
        });
        // los eliminados en el otro equipo; si acá ese número es de otro pendiente creado en la maqueta, no se toca
        (Array.isArray(j.pendientes_eliminados) ? j.pendientes_eliminados : []).forEach(x => {
          const P = x && PUNCH.find(y => y.id === x.id); if (!P || (P.user && !mismaPos(P.pos, x.pos))) return;
          punchQuitar(P.id); nD++;
        });
        punchGuardar(); renderPunch();
      }
      if (curTab === 'mto' && matSub === 'mq') renderMQ();
      const nC = j.comisionado ? comisImport(j.comisionado) : 0;
      const nB = Array.isArray(j.bocas_aceptadas) ? bocasImport(j.bocas_aceptadas) : 0;
      const parts = [];
      if (nA) parts.push(`${nA} estados de avance`);
      if (nP) parts.push(`${nP} pendientes${nN ? ` (${nN} nuevos)` : ''}${nD ? ` y ${nD} eliminados` : ''}`);
      if (nC) parts.push(`${nC} datos de pruebas, soldaduras, torqueo y lazos`);
      if (nB) parts.push(`${nB} bocas aceptadas`);
      if (nCg) { parts.unshift(cgN(nCg, 'cañería', 'cañerías')); cgVolver(`Se cargaron ${parts.join(' y ')}.`, []); return; }
      alertBox(parts.length ? `Se cargaron ${parts.join(' y ')}.` : 'El archivo no tiene datos de esta maqueta.');
    }

    /* ---------- Inspector: estado de avance y «+ Crear pendiente aquí» (revisión técnica 14/12) ---------- */
    function refreshInspector() {
      if (selTop) onSelectHook(selTop.obj, selTop.inf, selTop.pt);
    }
    onSelectHook = (top, inf, pt) => {
      const old = infoBox.querySelector('.i-ctl'); if (old) old.remove();
      const id = itemOfObj(top);
      const box = document.createElement('div');
      box.className = 'i-ctl';
      if (id) {
        const st = stateOf(id), it = items.get(id);
        box.innerHTML = `<span title="${esc(it ? it.name : id)}"><i class="i-dot" style="background:#${ST[st].c.toString(16).padStart(6, '0')}"></i>Avance</span>` +
          `<select data-id="${esc(id)}" aria-label="Estado de avance">${ST_KEYS.map(k => `<option value="${k}"${k === st ? ' selected' : ''}>${ST[k].n}</option>`).join('')}</select>`;
        const ms = mqItemShort(id);
        if (ms) box.insertAdjacentHTML('beforeend', `<button type="button" class="sm mq-ib" data-act="mq" title="Ver materiales de ${esc(id)}">Materiales: ${esc(ms)}</button>`);
      }
      comisInspector(box, top, inf);
      box.insertAdjacentHTML('beforeend', `<button type="button" class="sm" data-act="np">+ Crear pendiente aquí</button>`);
      infoBox.appendChild(box);
      const sel = box.querySelector('select');
      if (sel) sel.addEventListener('change', () => setState(sel.dataset.id, sel.value));
      const mqB = box.querySelector('[data-act="mq"]'); if (mqB) mqB.addEventListener('click', () => mqOpenItem(id));
      box.querySelector('[data-act="np"]').addEventListener('click', () => {
        if (box.querySelector('.i-pf')) return;
        const f = document.createElement('div');
        f.className = 'i-pf';
        f.innerHTML = `<input type="text" data-k="t" maxlength="120" placeholder="Qué falta (ej.: falta soporte)">` +
          `<input type="text" data-k="r" maxlength="60" placeholder="Responsable (opcional)">` +
          `<div class="row-btn"><button type="button" class="sm" data-act="ok">Guardar pendiente</button><button type="button" class="sm" data-act="no">Cancelar</button></div>`;
        box.appendChild(f);
        const tIn = f.querySelector('[data-k="t"]'); tIn.focus();
        f.querySelector('[data-act="no"]').addEventListener('click', () => f.remove());
        const save = () => {
          const t = tIn.value.trim(); if (!t) { tIn.focus(); return; }
          const p0 = pt || new THREE.Box3().setFromObject(top).getCenter(new V());
          const u = {
            id: nextPunchId(), t, d: `En ${inf && inf.t ? inf.t : 'el elemento'}${inf && inf.tag ? ' (' + inf.tag + ')' : ''}. Creado en la maqueta.`,
            resp: f.querySelector('[data-k="r"]').value.trim(), f: hoy().slice(0, 5),
            tag: (inf && inf.tag) || '', elem: (inf && inf.t) || '', item: id || '',
            pos: [+p0.x.toFixed(3), +p0.y.toFixed(3), +p0.z.toFixed(3)]
          };
          pUser.push(u); store.set(PU_KEY, pUser);
          const P = toPunch(u); PUNCH.push(P); makePins(P); renderPunch();
          f.remove();
          alertBox(`Pendiente ${u.id} creado. Lo ves en Avance.`);
        };
        f.querySelector('[data-act="ok"]').addEventListener('click', save);
        tIn.addEventListener('keydown', e => { if (e.key === 'Enter') save(); });
      });
    };

