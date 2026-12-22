// @parte ui.js · 20-capas-avance · pestaña Capas: semáforo de avance. No corre suelta: build.py junta las partes en orden y saca esta línea.
    /* =================== 1. SEMÁFORO DE AVANCE =================== */
    const ST = {
      mon: { n: 'Montado', c: 0x1f9d55, op: 1 },
      pre: { n: 'Presentado / desvío', c: 0xf0a020, op: 1 },
      pen: { n: 'Pendiente', c: 0x22c3d6, op: 0.35 },
      ter: { n: 'Terceros', c: 0x7b8ca6, op: 1 },
      sr: { n: 'Sin relevar', c: 0xd5dae1, op: 0.55 }
    };
    const ST_KEYS = ['mon', 'pre', 'pen', 'ter', 'sr'];
    const stMat = {};
    ST_KEYS.forEach(k => {
      stMat[k] = new THREE.MeshStandardMaterial({ color: ST[k].c, metalness: 0.05, roughness: 0.62, transparent: ST[k].op < 1, opacity: ST[k].op, depthWrite: ST[k].op >= 1 });
    });
    // Avance de obra del usuario al 14/12/2026 (archivo avance-skids-2026-12-14.json que exportó de la maqueta).
    // Lo que no figura queda "Sin relevar".
    const AV_DEFAULT = Object.assign({}, (window.__MAQUETA_DATA__ && window.__MAQUETA_DATA__.AV_DEFAULT) || {});
    const AV_KEY = 'maqueta-skids-avance-v1';
    let avUser = store.get(AV_KEY, {});

    // Elementos de avance: cada línea PCF del skid, cada conjunto de obra, tanques, bases, estructura y aislación
    const items = new Map();
    const titleTag = {};
    scene.traverse(o => { const i = o.userData && o.userData.info; if (i && i.tag && i.t && (layerOf(o) === 'obra' || layerOf(o) === 'bpc')) titleTag[i.t] = i.tag; });
    const lineDesc = ln => {
      const m = /^SK([AS])-(.+)$/.exec(ln); if (!m || !CTL.PCF_ATTR) return '';
      const a = CTL.PCF_ATTR[m[1]] && CTL.PCF_ATTR[m[1]][m[2]];
      return a ? a[0] : '';
    };
    function addItem(id, name, area, grp, mesh) {
      let it = items.get(id);
      if (!it) { it = { id, name, area, grp, meshes: [] }; items.set(id, it); }
      it.meshes.push(mesh);
    }
    function classify(m) {
      let p = m, ln = null, obraT = null, obraTag = null, spTag = null, spT = null, spArea = null, av = null, area = null, ais = false, layer = null;
      while (p && p !== scene) {
        const u = p.userData || {}, i = u.info;
        if (!layer && u.layer) layer = u.layer;
        if (u.layer === 'ais') ais = true;
        if (!spTag && u.spoolTag) { spTag = u.spoolTag; spT = u.spoolTitle || u.spoolTag; spArea = u.spoolArea || ''; }
        if (i) {
          if (!area && i.area) area = i.area;
          if (!ln && i.ln) ln = i.ln;
          if (!obraT && i.t && (i.tag || titleTag[i.t])) { obraT = i.t; obraTag = i.tag || titleTag[i.t]; }
        }
        if (!ln && u.ln) ln = u.ln;
        if (!av && u.av) av = u.av;
        p = p.parent;
      }
      if (layer === 'erg' || layer === 'tie' || layer === 'flow') return;
      if (ais) { addItem('AIS-S', 'Aislación y tracing del skid de soda', 'Soda', 'Skid soda', m); return; }   // solo la soda lleva aislación + tracing
      if (ln) { const k = areaKey(area || (av && av.area)); addItem(ln, `${ln}${lineDesc(ln) ? ' · ' + lineDesc(ln) : ''}`, k, 'Skid ' + k.toLowerCase(), m); return; }
      const tag = spTag || obraTag, title = spTag ? spT : obraT;
      if ((layer === 'obra' || layer === 'bpc') && tag) {
        const k = areaKey(spArea || area);
        const grp = isExistId(tag) ? 'Cañería existente' : (k === 'Común' ? 'Interconexiones comunes' : 'Interconexiones ' + k.toLowerCase());
        addItem(tag, title || tag, k, grp, m);
        return;
      }
      if (av) { addItem(av.id, av.name, av.area, av.grp, m); }
    }
    scene.traverse(m => { if (m.isMesh && !m.isInstancedMesh && !(m.userData && m.userData.bolts)) classify(m); });
    const itemList = [...items.values()].sort((a, b) => (a.area + a.grp + a.id).localeCompare(b.area + b.grp + b.id, 'es'));
    const stateOf = id => avUser[id] || AV_DEFAULT[id] || 'sr';
    const meshItem = new Map();
    itemList.forEach(it => it.meshes.forEach(m => meshItem.set(m, it.id)));
    function itemOfObj(o) {
      let id = null;
      if (o) o.traverse(m => { if (!id && meshItem.has(m)) id = meshItem.get(m); });
      for (let p = o; !id && p; p = p.parent) if (meshItem.has(p)) id = meshItem.get(p);
      return id;
    }

    let colMode = 'obra';
    const saved = new Map();
    // El panel PCF pinta las líneas guardando el material que encuentra: antes de repintar se cierra, así no queda pegado
    const pcfYield = () => { if (window.__pcfUI && window.__pcfUI.isOpen()) window.__pcfUI.close(); };
    function paintAvance(on) {
      pcfYield();
      if (typeof clearSelection === 'function') clearSelection();
      if (on) {
        itemList.forEach(it => {
          const mat = matFor(it.id);
          if (!mat) return;
          const dil = colMode === 'tp' && tpDilMat(it);
          it.meshes.forEach(m => { if (!saved.has(m)) saved.set(m, m.material); m.material = dil && esDiluido(it.id, m) ? dil : mat; });
        });
      } else {
        saved.forEach((mat, m) => { m.material = mat; });
        saved.clear();
      }
    }
    // Revisión técnica 14/12: al cambiar el estado con algo seleccionado, primero se suelta la selección (que guardaba
    // el color viejo), se pinta el estado nuevo y se vuelve a seleccionar. Antes, al soltar la selección volvía el color viejo.
    // Color de cada elemento según el modo: Avance (estado), Pruebas (circuito) o As-Built (confirmado vs estimado)
    const matFor = id => colMode === 'tp' ? tpMatOf(id) : colMode === 'ab' ? abMatOf(id) : stMat[stateOf(id)];
    function repaintItems(ids) {
      if (colMode !== 'av' && colMode !== 'tp' && colMode !== 'ab') return;
      pcfYield();
      const keep = selTop;
      if (typeof clearSelection === 'function') clearSelection();
      ids.forEach(id => {
        const it = items.get(id); if (!it) return;
        const mat = matFor(id); if (!mat) return;
        const dil = colMode === 'tp' && tpDilMat(it);
        it.meshes.forEach(m => { if (!saved.has(m)) saved.set(m, m.material); m.material = dil && esDiluido(id, m) ? dil : mat; });
      });
      if (keep) selectObject(keep.obj, keep.inf, keep.pt);
    }
    // El panel PCF filtra por avance: si está abierto, se entera de cada cambio de estado
    const pcfAvChanged = () => { if (window.__pcfUI && window.__pcfUI.isOpen()) window.__pcfUI.refresh(); };
    function setState(id, k) {
      if (!ST[k] || !items.has(id)) return;
      if (k === (AV_DEFAULT[id] || 'sr')) delete avUser[id]; else avUser[id] = k;
      store.set(AV_KEY, avUser);
      pcfAvChanged();
      const s = document.querySelector(`#avList select[data-id="${(window.CSS && CSS.escape) ? CSS.escape(id) : id}"]`);
      if (s) {
        s.value = stateOf(id);
        const dot = s.parentElement.querySelector('.av-dot'); if (dot) dot.style.background = '#' + ST[stateOf(id)].c.toString(16).padStart(6, '0');
      }
      renderBar();
      if (curTab === 'mto' && matSub === 'mq') renderMQ();
      if (colMode === 'av') repaintItems([id]);
      else if (selTop) refreshInspector();
    }
    const SERVICIO = [['dem', 'Agua demi'], ['a98', 'Ácido 98 %'], ['adil', 'Ácido diluido'], ['s48', 'Soda 48 %'], ['sdil', 'Soda diluida'], ['air', 'Aire'], ['vac', 'Vaciado y drenajes']];
    const leyendaMarcas = { sd: null, tq: null };   // anillos a la vista: mandan sobre el modo de color
    leyendaDe = () => {
      if (leyendaMarcas.sd || leyendaMarcas.tq) return leyendaMarcas.sd || leyendaMarcas.tq;
      const de = o => Object.values(o).map(x => [x.c, x.n]);
      if (colMode === 'av') return { t: 'Avance', f: de(ST) };
      if (colMode === 'ab') return { t: 'As-Built', f: de(AB_ST) };
      if (colMode === 'tp') return { t: 'Circuitos de prueba', f: TP.packs.map(p => [tpColor(p.id), `${p.id} ${p.nombre.split(' (')[0]}`]).concat(tpDilLeyenda()) };
      if (colMode === 'pid' || (simApi && simApi.isActive())) return { t: colMode === 'pid' ? 'P&ID' : 'Flujos', f: SERVICIO.map(([k, n]) => [SVC[k].c, n]) };
      return null;
    };
    function setColMode(k) {
      colMode = k;
      document.querySelectorAll('#colMode button').forEach(b => b.classList.toggle('on', b.dataset.m === k));
      const cb = $('obraCol');
      if (k === 'obra' || k === 'pid') {
        paintAvance(false);
        setObraColors(k === 'obra');
        if (cb) cb.checked = k === 'obra';
      } else {
        paintAvance(false);
        paintAvance(true);
      }
      $('avPinta').checked = k === 'av';
      pintarLeyenda();
      if (window.__requestRender) window.__requestRender(2);
    }
    document.querySelectorAll('#colMode button').forEach(b => b.addEventListener('click', () => setColMode(b.dataset.m)));
    const cbObra = $('obraCol');
    if (cbObra) cbObra.addEventListener('change', () => { if (colMode !== 'av') setColMode(cbObra.checked ? 'obra' : 'pid'); });

    function renderBar() {
      const cnt = { mon: 0, pre: 0, pen: 0, ter: 0, sr: 0 };
      itemList.forEach(it => cnt[stateOf(it.id)]++);
      const tot = itemList.length || 1;
      $('avBar').innerHTML = ST_KEYS.filter(k => cnt[k]).map(k =>
        `<span style="width:${(100 * cnt[k] / tot).toFixed(2)}%;background:#${ST[k].c.toString(16).padStart(6, '0')}${ST[k].op < 1 ? ';opacity:.75' : ''}" title="${ST[k].n}: ${cnt[k]}"></span>`).join('');
      const base = tot - cnt.ter;
      const pct = base ? Math.round(100 * cnt.mon / base) : 0;
      $('avPct').textContent = pct + ' %';
      $('avLeg').innerHTML = ST_KEYS.map(k =>
        `<span><i style="background:#${ST[k].c.toString(16).padStart(6, '0')}"></i>${ST[k].n} <b>${cnt[k]}</b></span>`).join('');
      $('avNote').textContent = cnt.sr
        ? `${cnt.sr} de ${itemList.length} elementos sin relevar: el % se completa con tu lista por línea.`
        : `Montado ${cnt.mon} de ${base} elementos propios (sin contar terceros).`;
    }
    function renderAvList() {
      let html = '', grp = '';
      itemList.forEach(it => {
        if (it.grp !== grp) { grp = it.grp; html += `<div class="av-g">${esc(grp)}</div>`; }
        const st = stateOf(it.id);
        html += `<div class="av-row"><span class="av-dot" style="background:#${ST[st].c.toString(16).padStart(6, '0')}"></span>` +
          `<button class="av-name" data-id="${esc(it.id)}" title="Ver en 3D">${esc(it.name)}</button>` +
          `<select data-id="${esc(it.id)}" aria-label="Estado de ${esc(it.name)}">${ST_KEYS.map(k => `<option value="${k}"${k === st ? ' selected' : ''}>${ST[k].n}</option>`).join('')}</select></div>`;
      });
      $('avList').innerHTML = html;
      $('avCount').textContent = itemList.length;
    }
    $('avList').addEventListener('change', e => {
      const s = e.target.closest('select'); if (!s) return;
      setState(s.dataset.id, s.value);
    });
    $('avList').addEventListener('click', e => {
      const b = e.target.closest('.av-name'); if (!b) return;
      const it = items.get(b.dataset.id); if (it) flyToObjs(it.meshes);
    });
    $('avPinta').addEventListener('change', e => setColMode(e.target.checked ? 'av' : 'obra'));
    $('avImport').addEventListener('click', () => pickJSON(importEstado));
    $('avReset').addEventListener('click', () => {
      avUser = {}; store.set(AV_KEY, avUser); pcfAvChanged();
      renderAvList(); renderBar(); if (colMode === 'av') { paintAvance(false); paintAvance(true); }
      alertBox('Se volvió a los estados cargados en la maqueta.');
    });
    renderAvList(); renderBar(); setColMode('obra');

