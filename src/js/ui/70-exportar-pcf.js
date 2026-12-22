// @parte ui.js · 70-exportar-pcf · panel Exportar PCF. No corre suelta: build.py junta las partes en orden y saca esta línea.
  /* ---------- Exportar PCF (fase 1 y 2, 19/12): líneas de skid y spools de obra, tal como están en la maqueta ----------
     Con el panel abierto, cada toque en una cañería, en su rótulo o en la lista suma o saca la línea completa.
     Cada línea se pinta de un color y las elegidas en magenta. Una línea baja como .pcf; varias, en un .zip con un
     control.txt. Cada línea sale en su propio PCF (con su número de línea): las uniones entre líneas se conectan en
     Plant 3D después de importar. */
  (function pcfExportUI() {
    const REG = app.pcfReg, PCF = window.MaquetaPCF;
    const dlg = document.getElementById('pcfDlg'), btn = document.getElementById('btnPcf');
    if (!dlg || !btn) return;
    if (!REG || !REG.size || !PCF) { btn.hidden = true; return; }
    const $ = id => document.getElementById(id);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const SKEY_CFG = (window.__MAQUETA_DATA__ && window.__MAQUETA_DATA__.PCF_SKEY) || {};
    const MODE_KEY = 'maqueta-pcf-coordenadas-v1', VIEW_KEY = 'maqueta-pcf-vista-v1';
    const MODE_NOTE = {
      planta: 'Todas las líneas en un mismo sistema: mm, Z hacia arriba, origen de la maqueta. Sirve para juntar skids y spools en un modelo de planta.',
      original: 'Las coordenadas del PCF de origen (el del skid o el del spool). Sirve para reimportar en el mismo modelo del que salió.'
    };
    const isMobile = () => window.matchMedia('(max-width:760px)').matches;
    let mode = 'planta';
    try { if (localStorage.getItem(MODE_KEY) === 'original') mode = 'original'; } catch (e) { /* sin guardado */ }
    const view = { colors: true, labels: !isMobile() };
    try { Object.assign(view, JSON.parse(localStorage.getItem(VIEW_KEY) || '{}')); } catch (e) { /* sin guardado */ }
    const saveView = () => { try { localStorage.setItem(VIEW_KEY, JSON.stringify(view)); } catch (e) { /* sin guardado */ } };

    const IDS = [...REG.keys()];
    const GROUPS = new Map();
    IDS.forEach(id => { const g = REG.get(id).group || 'Otras'; if (!GROUPS.has(g)) GROUPS.set(g, []); GROUPS.get(g).push(id); });
    const sel = new Set();   // líneas elegidas
    let focus = null;        // la línea cuyo control se ve en detalle

    /* ---- Fase 3: avance de obra de cada línea (semáforo del Control de Obra) y uniones entre líneas ---- */
    const CTL = window.__ctlUI;
    const AVS = CTL && CTL.stateOf && CTL.avStates ? new Map(CTL.avStates.map(x => [x.k, x])) : null;
    const AV_FILTERS = [
      { k: 'all', label: 'Todo el avance', tag: '' },
      { k: 'pen', label: 'Solo pendientes (para fabricar)', tag: 'pendientes' },
      { k: 'mon', label: 'Solo montadas (as-built)', tag: 'montadas' },
      { k: 'pre', label: 'Solo presentadas / con desvío', tag: 'presentadas' },
      { k: 'sr', label: 'Solo sin relevar', tag: 'sin_relevar' },
      { k: 'ter', label: 'Solo de terceros', tag: 'terceros' }
    ];
    let avf = 'all';
    const avOf = id => (AVS && AVS.get(CTL.stateOf(id))) || null;
    const passes = id => avf === 'all' || !AVS || CTL.stateOf(id) === avf;
    const avfOf = k => AV_FILTERS.find(f => f.k === k) || AV_FILTERS[0];
    // Uniones en coordenadas de planta: ahí los skids y los spools quedan en su lugar real
    let CONN = null;
    const conn = () => CONN || (CONN = PCF.connections([...REG.values()], 'planta'));
    const neighbors = id => (conn().adj.get(id) || new Map());
    let lastSet = null, xrayPrev = null, objsOf = null;
    const meshCache = new Map(), saved = new Map();   // malla → material original mientras el panel está abierto
    const HL = new THREE.MeshStandardMaterial({ color: 0xd946ef, emissive: 0x7e22ce, emissiveIntensity: 0.55, metalness: 0.1, roughness: 0.45 });
    // Un color por línea (sin violetas ni rosas, que quedan para las elegidas); las vecinas en la lista no se repiten
    const PALETTE = [0x0ea5e9, 0xf59e0b, 0x10b981, 0xef4444, 0x3b82f6, 0x84cc16, 0xf97316, 0x14b8a6, 0xeab308, 0x06b6d4, 0x22c55e, 0x64748b];
    const PAL_MAT = PALETTE.map(c => new THREE.MeshStandardMaterial({ color: c, metalness: 0.15, roughness: 0.5 }));
    const palIdx = new Map(IDS.map((id, i) => [id, i % PALETTE.length]));
    const colorOf = id => '#' + PALETTE[palIdx.get(id) || 0].toString(16).padStart(6, '0');

    // Línea PCF a la que pertenece un objeto 3D: spools por su grupo, piezas de skid por la línea de su información
    function lineOf(o) {
      while (o) {
        const ud = o.userData || {};
        if (ud.pcfLine && REG.has(ud.pcfLine)) return ud.pcfLine;
        if (ud.info && ud.info.ln && REG.has(ud.info.ln)) return ud.info.ln;
        o = o.parent;
      }
      return null;
    }
    function objsOfLine(id) {
      if (!objsOf) {
        objsOf = new Map();
        const add = (k, o) => { if (!objsOf.has(k)) objsOf.set(k, []); objsOf.get(k).push(o); };
        scene.traverse(o => {
          const ud = o.userData || {};
          if (ud.pcfLine && REG.has(ud.pcfLine)) add(ud.pcfLine, o);
          else if (ud.info && ud.info.ln && REG.has(ud.info.ln) && !(o.parent && lineOf(o.parent) === ud.info.ln)) add(ud.info.ln, o);
        });
      }
      return objsOf.get(id) || [];
    }
    function meshesOf(id) {
      if (!meshCache.has(id)) {
        const out = [], seen = new Set();
        objsOfLine(id).forEach(o => o.traverse(m => {
          if (!m.isMesh || m.isInstancedMesh || !m.material || Array.isArray(m.material) || seen.has(m)) return;
          seen.add(m); out.push(m);
        }));
        meshCache.set(id, out);
      }
      return meshCache.get(id);
    }

    /* ---- Colores ---- */
    function paint() {
      IDS.forEach(id => {
        const mat = sel.has(id) ? HL : view.colors && passes(id) ? PAL_MAT[palIdx.get(id)] : null;
        meshesOf(id).forEach(m => {
          if (mat) { if (!saved.has(m)) saved.set(m, m.material); m.material = mat; }
          else if (saved.has(m)) { m.material = saved.get(m); saved.delete(m); }
        });
      });
      requestRender(3);
    }
    function unpaint() {
      saved.forEach((mat, m) => { m.material = mat; });
      saved.clear();
    }
    // Si la cañería, las válvulas u obra están ocultas, se prenden para ver lo que se exporta
    function ensureVisible(id) {
      let changed = false;
      objsOfLine(id).forEach(o => {
        let p = o; while (p && !(p.userData && p.userData.layer)) p = p.parent;
        const l = p && p.userData.layer;
        if ((l === 'pip' || l === 'val' || l === 'obra') && vis[l] === false) {
          vis[l] = true; changed = true;
          const cb = document.querySelector(`#layers input[data-l="${l}"]`); if (cb) cb.checked = true;
        }
      });
      if (changed) applyVis();
    }
    const shown = id => objsOfLine(id).some(o => { for (let p = o; p; p = p.parent) if (p.visible === false) return false; return true; });

    /* ---- Rótulos con el tag de cada línea (se tocan igual que la cañería; los que se pisan se esconden) ---- */
    const labG = new THREE.Group(); labG.name = 'pcfLabels';
    const labs = new Map();
    function anchorOf(id) {
      const ms = meshesOf(id);
      if (!ms.length) return null;
      const all = new THREE.Box3(), boxes = [];
      ms.forEach(m => { const b = new THREE.Box3().setFromObject(m); if (!b.isEmpty()) { boxes.push(b); all.union(b); } });
      if (all.isEmpty()) return null;
      const c = all.getCenter(new V());
      let best = null, bd = Infinity;
      boxes.forEach(b => { const bc = b.getCenter(new V()), d = bc.distanceToSquared(c); if (d < bd) { bd = d; best = bc; } });
      return best.add(new V(0, 0.07, 0));   // sobre la pieza más cercana al centro de la línea
    }
    function buildLabels() {
      if (labs.size) return;
      IDS.forEach(id => {
        const p = anchorOf(id); if (!p) return;
        const r = REG.get(id), el = document.createElement('button');
        el.type = 'button'; el.className = 'pcf-lab'; el.textContent = id;
        el.style.setProperty('--c', colorOf(id));
        el.title = `${id}${r.title ? ' · ' + r.title : ''} · tocá para sumarla o sacarla`;
        el.addEventListener('pointerdown', ev => ev.stopPropagation());
        el.addEventListener('click', ev => { ev.stopPropagation(); toggle(id); });
        const obj = new CSS2DObject(el); obj.position.copy(p); obj.visible = false;
        labG.add(obj); labs.set(id, { obj, el, w: 0, h: 0 });
      });
      scene.add(labG);
    }
    function showLabels(on) {
      if (on) buildLabels();
      labs.forEach(L => { L.obj.visible = !!on; if (!on) L.el.style.display = 'none'; });
      requestRender(3);
    }
    const pv = new V();
    function declutter(cam) {
      if (dlg.hidden || !view.labels || !labs.size) return;
      const W = labelRenderer.domElement.clientWidth, H = labelRenderer.domElement.clientHeight;
      const order = IDS.slice().sort((a, b) => (b === focus) - (a === focus) || sel.has(b) - sel.has(a));
      const placed = [];
      order.forEach(id => {
        const L = labs.get(id); if (!L) return;
        const on = sel.has(id);
        L.el.classList.toggle('on', on);
        const vis0 = passes(id) && shown(id);
        if (L.obj.visible !== vis0) { L.obj.visible = vis0; requestRender(1); }
        if (!vis0) return;
        pv.copy(L.obj.position).project(cam);
        if (pv.z < -1 || pv.z > 1) return;
        if (!L.w && L.el.offsetWidth) { L.w = L.el.offsetWidth; L.h = L.el.offsetHeight; }
        const x = (pv.x + 1) / 2 * W, y = (1 - pv.y) / 2 * H, w = (L.w || 64) / 2 + 2, h = (L.h || 18) / 2 + 1;
        const r = [x - w, y - h, x + w, y + h];
        const hit = placed.some(q => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1]);
        // Se ubican primero la enfocada (siempre) y las elegidas; el resto se esconde si pisa a otro rótulo
        const keep = !hit || id === focus;
        L.el.style.visibility = keep ? '' : 'hidden';
        if (keep) placed.push(r);
      });
    }
    afterRender.push(declutter);

    function frame(objs) {
      const box = new THREE.Box3();
      objs.forEach(o => box.expandByObject(o));
      if (box.isEmpty()) return;
      const c = box.getCenter(new V()), sz = box.getSize(new V());
      // La línea se encuadra en el área libre de la vista: entre el encabezado, el panel de capas y este panel
      // (abajo en el celular, a la derecha en la PC). Se aleja la cámara lo que haga falta para que entre completa.
      const vw = window.innerWidth, vh = window.innerHeight, rect = dlg.getBoundingClientRect();
      const hdr = document.querySelector('header'), sideR = sideEl && !sideEl.hidden ? sideEl.getBoundingClientRect() : null;
      const sheet = rect.height > 0 && rect.top > vh * 0.3;
      const A = {
        top: hdr ? hdr.getBoundingClientRect().bottom : 0,
        bottom: sheet ? rect.top : vh,
        left: sideR && sideR.width && !sheet ? sideR.right : 0,
        right: !sheet && rect.height > 0 && rect.left > vw * 0.5 ? rect.left : vw
      };
      const fit = Math.min(1.8, Math.max(1, vw / Math.max(1, A.right - A.left), vh / Math.max(1, A.bottom - A.top)));
      const dist = Math.max(1.6, sz.length() * 1.35) * fit;
      const side = c.x > 3.5 ? 1 : -1;
      const p = c.clone().add(new V(side * dist * 0.72, dist * 0.45, -dist * 0.55));
      encuadreLibre();   // en el teléfono ya corre el centro a la parte libre: acá se suma solo lo que falta
      const cam = getActiveCam(), corrido = cam.view && cam.view.enabled ? cam.view.offsetY : 0;
      const d = p.distanceTo(c), visH = 2 * d * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2), visW = visH * cam.aspect;
      const fwd = c.clone().sub(p).normalize(), right = new V().crossVectors(fwd, new V(0, 1, 0)).normalize();
      const up = new V().crossVectors(right, fwd);
      const dx = (A.left + A.right) / 2 - vw / 2, dy = (A.top + A.bottom) / 2 - (vh / 2 - corrido);   // px desde donde cae el centro de la vista
      const shift = right.multiplyScalar(-dx / vw * visW).addScaledVector(up, dy / vh * visH);
      p.add(shift); c.add(shift);
      flyTo([p.x, Math.max(0.3, p.y), p.z], [c.x, c.y, c.z], 650);
    }
    function setXray(on) {
      if (!xrayApi) return;
      if (xrayChk) xrayChk.checked = !!on;
      xrayApi.set(!!on);
    }

    /* ---- Lista con casillas, agrupada por skid ---- */
    function filtered(ids) {
      ids = ids.filter(passes);
      const q = norm($('pcfFilter').value).trim();
      if (!q) return ids;
      return ids.filter(id => { const r = REG.get(id); return norm(`${id} ${r.title || ''} ${r.area || ''} ${r.spec || ''}`).includes(q); });
    }
    const pool = ids => ids.filter(passes);   // las que se pueden elegir con el filtro de avance
    function renderList() {
      let html = '';
      GROUPS.forEach((ids, g) => {
        const vis1 = filtered(ids); if (!vis1.length) return;
        const P = pool(ids), n = P.filter(id => sel.has(id)).length;
        html += `<div class="pcf-g"><label><input type="checkbox" data-g="${esc(g)}"${P.length && n === P.length ? ' checked' : ''}> <b>${esc(g)}</b></label><span>${n} de ${P.length}</span></div>` +
          vis1.map(id => {
            const r = REG.get(id), on = sel.has(id), av = avOf(id);
            return `<div class="pcf-it${on ? ' on' : ''}${id === focus ? ' fo' : ''}">` +
              `<label><input type="checkbox" data-id="${esc(id)}"${on ? ' checked' : ''}><i style="background:${colorOf(id)}"></i>` +
              `<b>${esc(id)}</b>${av ? `<em class="pcf-st" style="--s:${av.c}" title="Avance de obra: ${esc(av.n)}">${esc(av.n)}</em>` : ''}` +
              `<small>${esc(r.title || '')} · ${r.comps.length} p.</small></label>` +
              `<button type="button" class="sm icon-btn" data-fly="${esc(id)}" title="Ver ${esc(id)} en la maqueta" aria-label="Ver ${esc(id)} en la maqueta">⌖</button></div>`;
          }).join('');
      });
      const box = $('pcfList');
      box.innerHTML = html || `<p class="pcf-hint">${avf === 'all' ? 'Ninguna línea coincide con la búsqueda.' : `Ninguna línea ${esc(avfOf(avf).label.replace(/^Solo /, '').replace(/ \(.*\)$/, ''))}${$('pcfFilter').value ? ' coincide con la búsqueda' : ''}.`}</p>`;
      box.querySelectorAll('input[data-g]').forEach(cb => {
        const P = pool(GROUPS.get(cb.dataset.g)), n = P.filter(id => sel.has(id)).length;
        cb.indeterminate = n > 0 && n < P.length;
      });
      $('pcfConn').disabled = !sel.size;
    }

    /* ---- Control antes de bajar ---- */
    // Líneas unidas a esta: tocar una la suma o la saca. Las uniones se conectan en Plant 3D después de importar.
    function nbHtml(id) {
      const nb = [...neighbors(id)];
      if (!nb.length) return '—<small> (ninguna otra línea: termina en equipos, tanques o extremos libres)</small>';
      return `<span class="pcf-nbs">${nb.map(([k, n]) => {
        const av = avOf(k), off = !passes(k);
        return `<button type="button" class="pcf-nb${sel.has(k) ? ' on' : ''}${off ? ' off' : ''}" data-nb="${esc(k)}" title="${esc(k)}${av ? ' · ' + esc(av.n) : ''}${off ? ' · no pasa el filtro de avance' : sel.has(k) ? ' · elegida: tocá para sacarla' : ' · tocá para sumarla'}">` +
          `<i style="background:${colorOf(k)}"></i>${esc(k)}${n > 1 ? ` ×${n}` : ''}</button>`;
      }).join('')}</span>`;
    }
    function detailHtml(exp, r) {
      const R = exp.report, S = R.stats, sk = S.skeyCount;
      const types = Object.entries(S.byType).map(([t, n]) => `${n} ${t}`).join(' · ');
      const pipes = Object.entries(S.pipeMm).sort((a, b) => +b[0] - +a[0]).map(([b, mm]) => `${b}": ${(mm / 1000).toFixed(2)} m`).join(' · ') || '—';
      const looseList = S.loose.slice(0, 8).map(x => `<li>${esc(x.t)} · ${esc(x.d || 'sin descripción')}</li>`).join('') +
        (S.loose.length > 8 ? `<li>… y ${S.loose.length - 8} más</li>` : '');
      return `<div class="pcf-meta"><b>${esc(r.id)}</b>${r.title ? ' · ' + esc(r.title) : ''}${r.area ? `<br><span>${esc(r.area)}</span>` : ''}</div>` +
        (R.errors.length ? `<ul class="pcf-err">${R.errors.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '') +
        (R.warnings.length ? `<ul class="pcf-warn">${R.warnings.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '') +
        `<div class="pcf-grid">` +
          `<span>Piezas</span><span>${esc(types)}</span>` +
          `<span>Caño</span><span>${esc(pipes)}</span>` +
          (S.plantFit && S.plantFit.n ? `<span>Bridas SO</span><span>${S.plantFit.n} con el largo de Plant 3D: el caño entra en la brida y suma ${Math.round(S.plantFit.addMm)} mm</span>` : '') +
          `<span>SKEY</span><span>${sk.pcf} del PCF original · ${sk.regla} deducidos (confirmar en la importación piloto) · ${sk.falta} sin SKEY</span>` +
          `<span>Extremos libres</span><span>${S.loose.length}<small> (deben ser solo los límites de la línea, boquillas, instrumentos, venteos y tapones)</small></span>` +
          `<span>Se une con</span><span>${nbHtml(r.id)}</span>` +
        `</div>` +
        (looseList ? `<ul class="pcf-loose">${looseList}</ul>` : '');
    }
    function render() {
      $('pcfModeNote').textContent = MODE_NOTE[mode];
      const ids = IDS.filter(id => sel.has(id));
      $('pcfCount').textContent = ids.length ? `${ids.length} elegida${ids.length > 1 ? 's' : ''}` : '';
      if (!ids.length) {
        lastSet = null;
        $('pcfRep').innerHTML = '<p class="pcf-hint">Con este panel abierto, tocá las cañerías que quieras exportar (o sus rótulos, o marcalas en la lista): quedan en magenta y acá aparece el control antes de bajarlas.</p>';
        $('pcfGo').disabled = true;
        $('pcfGo').textContent = 'Descargar PCF';
        return;
      }
      const avance = {};
      ids.forEach(id => { const av = avOf(id); if (av) avance[id] = av.n; });
      const F = avfOf(avf);
      lastSet = PCF.exportSet(ids.map(id => REG.get(id)), { mode, skeyCfg: SKEY_CFG, joints: conn().joints, avance, filtro: F.tag ? { tag: F.tag, label: F.label.toLowerCase() } : null });
      if (!focus || !sel.has(focus)) focus = ids[ids.length - 1];
      const T = lastSet.tot, it = lastSet.items.find(x => x.id === focus);
      let html = '';
      if (ids.length > 1) {
        const pipes = Object.entries(T.pipeMm).sort((a, b) => +b[0] - +a[0]).map(([b, mm]) => `${b}": ${(mm / 1000).toFixed(2)} m`).join(' · ') || '—';
        html += `<div class="pcf-meta"><b>${ids.length} líneas</b> · ${T.pieces} piezas</div>` +
          (lastSet.bad.length ? `<ul class="pcf-err"><li>${lastSet.bad.length} con errores, quedan afuera: ${lastSet.bad.map(b => esc(b.id)).join(', ')}</li></ul>` : '') +
          `<div class="pcf-grid"><span>Caño</span><span>${esc(pipes)}</span>` +
          `<span>SKEY</span><span>${T.skey.pcf} del PCF original · ${T.skey.regla} deducidos · ${T.skey.falta} sin SKEY</span>` +
          `<span>Extremos libres</span><span>${T.loose}<small> en total</small></span>` +
          `<span>Uniones</span><span>${T.joints} entre las elegidas<small>: quedan abiertas al importar y se conectan en Plant 3D (van listadas en control.txt)</small></span></div>` +
          `<div class="pcf-rows">${lastSet.items.map(x => {
            const R = x.exp.report;
            return `<button type="button" class="pcf-row${x.id === focus ? ' fo' : ''}${R.errors.length ? ' err' : ''}" data-focus="${esc(x.id)}">` +
              `<i style="background:${colorOf(x.id)}"></i><b>${esc(x.id)}</b><span>${x.avance ? esc(x.avance) + ' · ' : ''}${x.exp.comps.length} p. · ${R.stats.loose.length} libres` +
              `${R.warnings.length ? ` · ${R.warnings.length} aviso${R.warnings.length > 1 ? 's' : ''}` : ''}${R.errors.length ? ' · con errores' : ''}</span></button>`;
          }).join('')}</div>` +
          `<div class="pcf-sub">Control de ${esc(focus)}</div>`;
      }
      html += detailHtml(it.exp, REG.get(focus));
      const zipped = lastSet.ok.length > 1;
      html += `<div class="pcf-files">${zipped
        ? `<code>${esc(lastSet.zipName)}</code> <span>(${lastSet.files.length} PCF + control.txt)</span>`
        : lastSet.files.map(f => `<code>${esc(f.name)}</code> <span>(${f.n} piezas)</span>`).join('<br>')}</div>`;
      $('pcfRep').innerHTML = html;
      $('pcfGo').disabled = !lastSet.ok.length;
      $('pcfGo').textContent = zipped ? `Descargar ZIP (${lastSet.files.length} PCF)` : 'Descargar PCF';
    }

    function update() { paint(); renderList(); render(); requestRender(3); }
    function blocked(id) {
      const av = avOf(id);
      $('pcfStatus').textContent = `${id} está «${av ? av.n : '?'}»: con «${avfOf(avf).label}» no se suma. Cambiá el filtro de avance para elegirla.`;
    }
    function toggle(id, fly) {
      if (!REG.has(id)) return;
      if (!sel.has(id) && !passes(id)) { blocked(id); return; }
      if (sel.has(id)) { sel.delete(id); if (focus === id) focus = IDS.filter(x => sel.has(x)).pop() || null; }
      else { sel.add(id); focus = id; ensureVisible(id); }
      $('pcfStatus').textContent = `${id} ${sel.has(id) ? 'sumada' : 'sacada'}.`;
      update();
      if (fly && sel.has(id)) frame(objsOfLine(id));
    }
    function select(ids, on) {
      ids = ids.filter(id => REG.has(id) && (!on || passes(id)));
      ids.forEach(id => { if (on) { sel.add(id); ensureVisible(id); } else sel.delete(id); });
      if (on && ids.length) focus = ids[ids.length - 1];
      if (focus && !sel.has(focus)) focus = IDS.filter(x => sel.has(x)).pop() || null;
      update();
    }
    // «Seleccionar lo conectado»: suma las líneas que se unen con las elegidas. Cada toque avanza un tramo, así se
    // sigue la cañería de un skid a sus spools sin elegir de golpe todo el skid (dentro de un skid todo se une).
    function addConnected() {
      const add = [], skip = [];
      IDS.filter(id => sel.has(id)).forEach(id => neighbors(id).forEach((n, k) => {
        if (sel.has(k) || add.includes(k) || skip.includes(k)) return;
        (passes(k) ? add : skip).push(k);
      }));
      if (!add.length) {
        $('pcfStatus').textContent = skip.length ? `Las líneas unidas que faltan (${skip.join(', ')}) no pasan el filtro de avance.` : 'No hay más líneas unidas a las elegidas: la cañería termina en equipos, tanques o extremos libres.';
        return;
      }
      add.forEach(id => { sel.add(id); ensureVisible(id); });
      update();
      frame(IDS.filter(id => sel.has(id)).flatMap(objsOfLine));
      const n = add.length, pl = n > 1 ? 's' : '';
      $('pcfStatus').textContent = `Sumada${pl} ${n} línea${pl} unida${pl} a las elegidas: ${add.join(', ')}${skip.length ? ` · ${skip.length} queda${skip.length > 1 ? 'n' : ''} afuera por el filtro de avance` : ''}. Tocá «+ Conectadas» de nuevo para seguir la cañería.`;
    }
    // Saca de la selección las que no pasan el filtro (al cambiar el filtro o el avance de una línea)
    function enforce() {
      const out = IDS.filter(id => sel.has(id) && !passes(id));
      out.forEach(id => sel.delete(id));
      if (focus && !sel.has(focus)) focus = IDS.filter(x => sel.has(x)).pop() || null;
      return out;
    }
    function avOptions() {
      const sel0 = $('pcfAv');
      if (!AVS) { sel0.hidden = true; return; }
      sel0.innerHTML = AV_FILTERS.map(f => {
        const n = f.k === 'all' ? IDS.length : IDS.filter(id => CTL.stateOf(id) === f.k).length;
        return `<option value="${f.k}"${f.k === avf ? ' selected' : ''}>${esc(f.label)} · ${n}</option>`;
      }).join('');
    }
    function setFilter(k) {
      avf = avfOf(k).k;
      $('pcfAv').value = avf;
      const out = enforce();
      update();
      $('pcfStatus').textContent = out.length ? `Se sacaron ${out.length} elegida${out.length > 1 ? 's' : ''} que no ${out.length > 1 ? 'pasan' : 'pasa'} el filtro: ${out.join(', ')}.` : '';
    }
    function refresh() {
      if (dlg.hidden) return;
      avOptions();
      const out = enforce();
      update();
      if (out.length) $('pcfStatus').textContent = `Cambió el avance: se sacaron ${out.join(', ')} porque ya no ${out.length > 1 ? 'pasan' : 'pasa'} el filtro.`;
    }
    function setLine(id, fly) {
      sel.clear(); focus = null;
      if (id && REG.has(id)) { sel.add(id); focus = id; ensureVisible(id); }
      update();
      if (fly && focus) frame(objsOfLine(focus));
    }
    function open(id) {
      if (id && isMin()) setMin(false);
      if (dlg.hidden) {
        dlg.hidden = false;
        document.body.classList.add('pcf-open');
        btn.classList.add('on');
        pickHook = onPick;
        if (isMobile()) setSideOpen(false);
        clearSelection();
        avOptions();
        if (id && REG.has(id) && !passes(id)) { avf = 'all'; $('pcfAv').value = 'all'; enforce(); }
        xrayPrev = xrayChk ? xrayChk.checked : null;
        if ($('pcfXray').checked) setXray(true);
        showLabels(view.labels);
        if (id && REG.has(id)) { setLine(id, true); return; }
      } else if (id && REG.has(id)) {
        if (!passes(id)) { avf = 'all'; $('pcfAv').value = 'all'; }
        sel.add(id); focus = id; ensureVisible(id); update(); frame(objsOfLine(id)); return;
      }
      update();
    }
    // Minimizar (20/12): el panel queda como una barra chica; la selección, los colores y los toques siguen igual
    function setMin(on) {
      on = !!on;
      dlg.classList.toggle('min', on);
      $('pcfMin').textContent = on ? 'Ver lista' : 'Minimizar';
      $('pcfMin').setAttribute('aria-expanded', on ? 'false' : 'true');
      if (on) $('pcfStatus').textContent = sel.size ? 'Tocá más cañerías para sumar o sacar líneas.' : 'Tocá las cañerías que quieras exportar.';
      requestRender(2);
    }
    const isMin = () => dlg.classList.contains('min');
    function close() {
      if (dlg.hidden) return;
      setMin(false);
      dlg.hidden = true;
      document.body.classList.remove('pcf-open');
      btn.classList.remove('on');
      pickHook = null;
      unpaint();
      showLabels(false);
      if (xrayPrev !== null) setXray(xrayPrev);
      requestRender(3);
    }
    function onPick(hits) {
      for (const h of hits) {
        const id = lineOf(h.object);
        if (id) { toggle(id); return true; }
      }
      $('pcfStatus').textContent = 'Eso no es una línea exportable: tocá una cañería de un skid o un spool de obra.';
      return true;   // con el panel abierto el toque no selecciona otras cosas
    }
    function download(name, data, type) {
      const blob = new Blob([data], { type });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = name;
      document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    }

    document.querySelectorAll('input[name="pcfMode"]').forEach(inp => {
      inp.checked = inp.value === mode;
      inp.addEventListener('change', () => {
        if (!inp.checked) return;
        mode = inp.value === 'original' ? 'original' : 'planta';
        try { localStorage.setItem(MODE_KEY, mode); } catch (e) { /* sin guardado */ }
        render();
      });
    });
    $('pcfColors').checked = view.colors;
    $('pcfLabels').checked = view.labels;
    $('pcfColors').addEventListener('change', e => { view.colors = e.target.checked; saveView(); paint(); });
    $('pcfLabels').addEventListener('change', e => { view.labels = e.target.checked; saveView(); showLabels(view.labels); });
    $('pcfXray').addEventListener('change', e => setXray(e.target.checked));
    $('pcfFilter').addEventListener('input', renderList);
    $('pcfNone').addEventListener('click', () => { sel.clear(); focus = null; $('pcfStatus').textContent = ''; update(); });
    $('pcfConn').addEventListener('click', addConnected);
    $('pcfAv').addEventListener('change', e => setFilter(e.target.value));
    $('pcfList').addEventListener('change', e => {
      const t = e.target;
      if (t.dataset.id) { toggle(t.dataset.id); return; }
      if (t.dataset.g) {
        const ids = filtered(GROUPS.get(t.dataset.g) || []);
        const all = ids.every(id => sel.has(id));
        select(ids, !all);
        if (!all) frame(ids.flatMap(objsOfLine));
        $('pcfStatus').textContent = `${t.dataset.g}: ${all ? 'sacada' : 'sumada'}${ids.length > 1 ? 's' : ''} ${ids.length} línea${ids.length > 1 ? 's' : ''}.`;
      }
    });
    $('pcfList').addEventListener('click', e => {
      const b = e.target.closest('[data-fly]'); if (!b) return;
      const id = b.dataset.fly;
      if (!sel.has(id)) toggle(id, true); else { focus = id; ensureVisible(id); renderList(); render(); frame(objsOfLine(id)); }
    });
    $('pcfRep').addEventListener('click', e => {
      const nb = e.target.closest('[data-nb]');
      if (nb) { toggle(nb.dataset.nb); return; }
      const b = e.target.closest('[data-focus]'); if (!b) return;
      focus = b.dataset.focus; renderList(); render(); frame(objsOfLine(focus)); requestRender(3);
    });
    btn.addEventListener('click', () => { if (dlg.hidden) open(); else if (isMin()) setMin(false); else close(); });
    $('pcfMin').addEventListener('click', () => setMin(!isMin()));
    $('pcfClose').addEventListener('click', close);
    $('pcfGo').addEventListener('click', () => {
      if (!lastSet || !lastSet.ok.length) return;
      const out = lastSet.bad.length ? ` · quedaron afuera por errores: ${lastSet.bad.map(b => b.id).join(', ')}` : '';
      if (lastSet.ok.length === 1 && lastSet.files.length === 1) {
        const f = lastSet.files[0];
        download(f.name, f.text, 'application/octet-stream');
        $('pcfStatus').textContent = `Bajado: ${f.name}${out}`;
        return;
      }
      const bytes = PCF.zip(lastSet.files.concat([{ name: 'control.txt', text: lastSet.control }]), new Date());
      download(lastSet.zipName, bytes, 'application/zip');
      $('pcfStatus').textContent = `Bajado: ${lastSet.zipName} (${lastSet.files.length} PCF + control.txt)${out}`;
    });
    window.addEventListener('keydown', e => { if (e.key === 'Escape' && !dlg.hidden) close(); });
    // Inspector: atajo para exportar la línea de la pieza tocada
    selectHooks.push(top => {
      const old = infoBox.querySelector('.i-pcf'); if (old) old.remove();
      const id = top && lineOf(top);
      if (!id) return;
      const box = document.createElement('div');
      box.className = 'i-pcf';
      box.innerHTML = `<button type="button" class="sm">Exportar PCF de esta línea (${esc(id)})</button>`;
      box.querySelector('button').addEventListener('click', () => open(id));
      infoBox.appendChild(box);
    });
    window.__pcfUI = {
      open, close, isOpen: () => !dlg.hidden, minimize: setMin, isMinimized: isMin, toggle, select, setLine, lineOf, refresh, setFilter, addConnected,
      filter: () => avf, connections: () => conn(), neighbors: id => [...neighbors(id)].map(([k, n]) => ({ id: k, n })),
      selection: () => IDS.filter(id => sel.has(id)), current: () => focus, lastSet: () => lastSet,
      lastExport: () => { const it = lastSet && lastSet.items.find(x => x.id === focus); return it ? it.exp : null; },
      labels: () => [...labs].map(([id, L]) => ({ id, el: L.el }))
    };
  })();

