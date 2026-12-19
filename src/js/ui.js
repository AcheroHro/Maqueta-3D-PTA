// ui.js — Interacción CAD, buscador P&ID, medidor 3D, cortes, flujos, HTML offline, PNG y tema
(function () {
  const container = document.getElementById('view');
  const app = window.initMaquetaScene(container);
  const {
    THREE, renderer, labelRenderer, scene,
    perspCam, getActiveCam,
    controls, SVC, TAG_INDEX, SNAP_POINTS, ghostMats, allLabels,
    setFlowMode, updateFlows, dims, setObraColors, simApi, explodeApi, xrayApi
  } = app;
  const CSS2DObject = window.CSS2DObject;
  const V = THREE.Vector3;

  /* ---------- Tema Claro / Oscuro manual + sync WebGL ---------- */
  const btnTheme = document.getElementById('btnTheme');
  let isDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  function applyTheme(dark) {
    isDark = dark;
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    scene.background = new THREE.Color(dark ? 0x181b20 : 0xe4e7eb);
    btnTheme.textContent = dark ? '☀' : '☾';
    btnTheme.title = dark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro';
  }
  applyTheme(isDark);
  btnTheme.addEventListener('click', () => applyTheme(!isDark));

  /* ---------- Capas y visibilidad (sin rótulos huérfanos) ---------- */
  const LAYERS = [
    ['civ', 'Bateas y plateas', 1],
    ['env', 'Entorno muros planta', 0],
    ['bas', 'Bases de tanques + PTFE', 1],
    ['tk',  'Tanques TK-01 / TK-02', 1],
    ['est', 'Estructura de skids', 1],
    ['pip', 'Cañerías', 1],
    ['val', 'Válvulas, bombas y embudo', 1],
    ['ais', 'Aislación + tracing Soda (lleva · falta colocar)', 0],
    ['dim', 'Cotas 3D CAD', 0],
    ['erg', 'Ergonomía y mantenimiento', 0],
    ['lab', 'Rótulos principales', 0],
    ['noz', 'Boquillas tanques (A–K)', 0],
    ['obra', 'Obra 10/12: interconexiones y bajadas', 1],
    ['bpc', 'Bandejas eléctricas (empresa eléctrica)', 0],
    ['obraLbl', 'Rótulos de obra 10/12', 0]
  ];
  const vis = {};
  LAYERS.forEach(([k, , on]) => { vis[k] = !!on; });
  let ghost = false;

  const ergBox = document.getElementById('ergBox');
  function applyVis() {
    scene.traverse(o => {
      const l = o.userData.layer;
      if (!l || o.isCSS2DObject) return;
      if (l === 'int') { o.visible = ghost && vis.tk; return; }
      if (vis[l] !== undefined) o.visible = vis[l];
    });
    ergBox.classList.toggle('show', !!vis.erg);
  }

  document.getElementById('layers').innerHTML = LAYERS.map(([k, n]) =>
    `<label class="chk"><input type="checkbox" data-l="${k}" ${vis[k] ? 'checked' : ''}> ${n}</label>`
  ).join('');
  document.getElementById('layers').addEventListener('change', e => {
    const k = e.target.dataset.l;
    if (k) { vis[k] = e.target.checked; applyVis(); }
  });

  function updateGhostMaterials() {
    const isGhost = ghost || !!(simApi && simApi.isActive());
    ghostMats.forEach(m => {
      m.transparent = isGhost;
      m.opacity = isGhost ? 0.24 : 1.0;
      m.depthWrite = !isGhost;
      m.needsUpdate = true;
    });
    // Si un tanque está actualmente seleccionado, reflejar ghost en su material clonado también
    selMats.forEach(([mesh, orig]) => {
      if (ghostMats.includes(orig)) {
        mesh.material.transparent = isGhost;
        mesh.material.opacity = isGhost ? 0.28 : 1.0;
        mesh.material.depthWrite = !isGhost;
        mesh.material.needsUpdate = true;
      }
    });
  }
  document.getElementById('obraCol').addEventListener('change', e => setObraColors(e.target.checked));
  document.getElementById('ghost').addEventListener('change', e => {
    ghost = e.target.checked;
    updateGhostMaterials();
    applyVis();
  });
  const xrayChk = document.getElementById('xrayOn');
  if (xrayChk && xrayApi) {
    xrayChk.addEventListener('change', e => xrayApi.set(e.target.checked));
  }

  document.getElementById('legend').innerHTML = Object.values(SVC).map(s =>
    `<span class="sw" style="background:#${s.c.toString(16).padStart(6, '0')}"></span><span>${s.n}</span>`
  ).join('') + '<span></span><span style="font-size:11.5px">Colores de servicio P&amp;ID: se ven en los flujos animados y al destildar «Colores como en obra».</span>';
  applyVis();

  /* ---------- Cortes X / Y / Z calibrados a ejes reales + plano guía visual 3D ---------- */
  const clipPlane = new THREE.Plane();
  const secMode = document.getElementById('secMode');
  const secPos = document.getElementById('secPos');
  const secVal = document.getElementById('secVal');
  const btnFlip = document.getElementById('btnSecFlip');
  const secGuideChk = document.getElementById('secGuideOn');
  let secFlip = 1;

  // Plano guía translúcido con marco perimetral (excluido de raycast y classify)
  const sectionGuide = new THREE.Group();
  sectionGuide.visible = false;
  sectionGuide.userData.isSectionGuide = true;
  sectionGuide.userData.bolts = 1;
  const sgPlaneGeo = new THREE.PlaneGeometry(1, 1);
  const sgPlaneMat = new THREE.MeshBasicMaterial({
    color: 0x0ea5e9, transparent: true, opacity: 0.11, side: THREE.DoubleSide, depthWrite: false
  });
  const sgPlaneMesh = new THREE.Mesh(sgPlaneGeo, sgPlaneMat);
  sgPlaneMesh.userData.isSectionGuide = true;
  sgPlaneMesh.userData.bolts = 1;
  sgPlaneMesh.raycast = () => {};
  const sgEdges = new THREE.LineSegments(
    new THREE.EdgesGeometry(sgPlaneGeo),
    new THREE.LineBasicMaterial({ color: 0x0284c7, transparent: true, opacity: 0.72 })
  );
  sgEdges.userData.isSectionGuide = true;
  sgEdges.raycast = () => {};
  sectionGuide.add(sgPlaneMesh, sgEdges);
  scene.add(sectionGuide);

  function applySec() {
    const m = secMode.value;
    const f = Number(secPos.value) / 1000;
    const off = m === 'none';
    secPos.disabled = off;
    btnFlip.disabled = off;
    if (off) {
      renderer.clippingPlanes = [];
      secVal.textContent = '—';
      sectionGuide.visible = false;
      if (window.__requestRender) window.__requestRender(2);
      return;
    }
    const cx = dims.TOT / 2 - dims.TW;
    const cz = dims.LZ / 2;
    const cy = 1.45;
    const Wx = dims.TOT + 0.9, Wz = dims.LZ + 0.9, Hy = 4.1;
    let coord = 0, labelTxt = '';
    if (m === 'z') {
      coord = -0.25 + f * (dims.LZ + 0.50);
      clipPlane.set(new V(0, 0, -secFlip), secFlip * coord);
      labelTxt = `Z = ${Math.round(coord * 1000)} mm`;
      sectionGuide.rotation.set(0, 0, 0);
      sectionGuide.scale.set(Wx, Hy, 1);
      sectionGuide.position.set(cx, cy, coord - secFlip * 0.002);
    } else if (m === 'x_acid' || m === 'x_soda') {
      coord = -0.25 + f * (dims.TOT + 0.50);
      clipPlane.set(new V(-secFlip, 0, 0), secFlip * coord);
      labelTxt = `X = ${Math.round(coord * 1000)} mm`;
      sectionGuide.rotation.set(0, Math.PI / 2, 0);
      sectionGuide.scale.set(Wz, Hy, 1);
      sectionGuide.position.set(coord - secFlip * 0.002, cy, cz);
    } else if (m === 'y') {
      coord = -0.45 + f * 3.85;
      clipPlane.set(new V(0, -secFlip, 0), secFlip * coord);
      labelTxt = `Y = ${coord >= 0 ? '+' : ''}${Math.round(coord * 1000)} mm`;
      sectionGuide.rotation.set(Math.PI / 2, 0, 0);
      sectionGuide.scale.set(Wx, Wz, 1);
      sectionGuide.position.set(cx, coord - secFlip * 0.002, cz);
    }
    secVal.textContent = labelTxt;
    renderer.clippingPlanes = [clipPlane];
    sectionGuide.visible = !secGuideChk || secGuideChk.checked;
    if (window.__requestRender) window.__requestRender(2);
  }

  secMode.addEventListener('change', () => {
    const m = secMode.value;
    if (m === 'x_acid') secPos.value = Math.round(((1.40 + 0.25) / (dims.TOT + 0.50)) * 1000);
    else if (m === 'x_soda') secPos.value = Math.round(((5.40 + 0.25) / (dims.TOT + 0.50)) * 1000);
    else if (m === 'z') secPos.value = Math.round(((4.20 + 0.25) / (dims.LZ + 0.50)) * 1000);
    else if (m === 'y') secPos.value = Math.round(((1.20 + 0.45) / 3.85) * 1000);
    applySec();
  });
  secPos.addEventListener('input', applySec);
  btnFlip.addEventListener('click', () => { secFlip *= -1; applySec(); });
  if (secGuideChk) secGuideChk.addEventListener('change', applySec);

  /* ---------- Vista explosionada escalonada (Exploder) ---------- */
  const expSlider = document.getElementById('expSlider');
  const expVal = document.getElementById('expVal');
  const btnExpReset = document.getElementById('btnExpReset');
  function setExplodeUI(t) {
    const clamped = Math.max(0, Math.min(1, Number(t) || 0));
    if (explodeApi) explodeApi.set(clamped);
    const pct = Math.round(clamped * 100);
    if (expSlider) expSlider.value = String(pct);
    if (expVal) expVal.textContent = `${pct} %`;
    if (btnExpReset) btnExpReset.disabled = pct === 0;
  }
  if (expSlider) expSlider.addEventListener('input', e => setExplodeUI(Number(e.target.value) / 100));
  if (btnExpReset) btnExpReset.addEventListener('click', () => setExplodeUI(0));

  /* ---------- Encuadre inicial + Vuelo suave (flyTo) + Panel desplegable ---------- */
  let flyAnim = null;
  function flyTo(posArr, tgtArr, duration = 420) {
    const cam = getActiveCam();
    flyAnim = {
      t0: performance.now(),
      dur: duration,
      p0: cam.position.clone(),
      p1: new V(...posArr),
      c0: controls.target.clone(),
      c1: new V(...tgtArr)
    };
  }
  controls.addEventListener('start', () => { flyAnim = null; });

  const sideEl = document.getElementById('side');
  const btnPanel = document.getElementById('btnPanel');
  function setSideOpen(open) {
    if (sideEl) sideEl.open = !!open;
    if (btnPanel) {
      btnPanel.classList.toggle('on', !!open);
      btnPanel.setAttribute('aria-expanded', String(!!open));
      btnPanel.textContent = open ? 'Capas ▾' : 'Capas ▸';
    }
  }
  if (btnPanel) btnPanel.addEventListener('click', () => setSideOpen(!(sideEl && sideEl.open)));

  const btnHtml = document.getElementById('btnHtml');
  if (btnHtml) {
    btnHtml.addEventListener('click', async () => {
      const fname = `maqueta-skids-dilucion-offline-${new Date().toISOString().slice(0, 10)}.html`;
      const saveText = txt => {
        const blob = new Blob([txt], { type: 'text/html;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = fname;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
      };
      try {
        if (/^https?:$/.test(location.protocol)) {
          const res = await fetch(location.href, { cache: 'no-cache' });
          if (res.ok) { saveText(await res.text()); return; }
        }
      } catch (e) { /* fallback offline */ }
      const clone = document.documentElement.cloneNode(true);
      ['view', 'layers', 'legend', 'searchResults', 'flowSimBar', 'avBar', 'avLeg', 'avList', 'mtoTable', 'pnList', 'tpList', 'tqList', 'lzList', 'pcfList', 'pcfRep', 'pcfStatus', 'pcfCount']
        .forEach(id => { const el = clone.querySelector('#' + id); if (el) el.innerHTML = ''; });
      const pcfC = clone.querySelector('#pcfDlg'); if (pcfC) pcfC.setAttribute('hidden', '');
      const bodyC = clone.querySelector('body'); if (bodyC) bodyC.classList.remove('pcf-open');
      saveText('<!DOCTYPE html>\n' + clone.outerHTML);
    });
  }

  // Encuadre inicial de vista libre
  perspCam.position.set(-3.6, 5.8, -3.2);
  controls.target.set(3.55, 0.75, 4.0);
  controls.update();

  /* ---------- Animación de flujos P&ID + Simulador interactivo (Válvulas y Bombas) ---------- */
  const flowChips = document.getElementById('flowChips');
  const flowSimBar = document.getElementById('flowSimBar');

  function renderFlowSimBar() {
    if (!flowSimBar || !simApi) return;
    if (!simApi.isActive()) {
      flowSimBar.style.display = 'none';
      return;
    }
    const st = simApi.summary();
    flowSimBar.style.display = 'flex';
    const alertHtml = st.allEmpty
      ? `<div class="flow-sim-alert"><span>Tanques vacíos · Simulación detenida</span></div>`
      : (st.anyEmpty
        ? `<div class="flow-sim-alert"><span>${st.tanks.filter(t => t.empty).map(t => t.tag).join(' y ')} vacío</span><span>Rellená para continuar</span></div>`
        : '');
    const tanksHtml = (st.tanks || []).map(t => {
      const hex = '#' + t.color.toString(16).padStart(6, '0');
      return `
        <div class="flow-tk${t.empty ? ' empty' : ''}" title="${t.tag} · ${t.name}: ${t.pct}%">
          <div class="flow-tk-top">
            <span>${t.tag} ${t.chem === 'acid' ? 'Ácido' : 'Soda'}</span>
            <span>${t.empty ? 'VACÍO' : t.pct + '%'}</span>
          </div>
          <div class="flow-tk-bar"><div class="flow-tk-fill" style="width:${t.pct}%;background:${hex}"></div></div>
        </div>`;
    }).join('');
    flowSimBar.innerHTML = `
      <div class="flow-sim-h">
        <span>Nivel tanques · Bombas</span>
        <span>${st.closedValves ? `${st.closedValves} válv. cerrada${st.closedValves > 1 ? 's' : ''}` : 'Todas abiertas'}</span>
      </div>
      <div class="flow-sim-tanks">${tanksHtml}</div>
      ${alertHtml}
      <div class="flow-sim-pumps">
        ${st.pumps.map(p => `
          <button type="button" data-sim-pump="${p.tag}" class="${p.running ? 'p-on' : 'p-off'}" title="${p.tankEmpty ? 'Tanque vacío: rellená antes de encender ' + p.tag : (p.running ? 'Apagar bomba' : 'Encender bomba') + ' ' + p.tag}">
            <span>${p.tag}</span><span>${p.running ? 'ON' : (p.tankEmpty ? 'VACÍO' : 'OFF')}</span>
          </button>`).join('')}
      </div>
      <div class="flow-sim-foot">
        <span>Tocá válvula o bomba</span>
        <div class="flow-sim-btns">
          <button type="button" id="simRefillBtn" class="${st.anyEmpty ? 'refill-hot' : ''}" title="Rellenar ambos tanques al 100%">Rellenar</button>
          <button type="button" id="simResetBtn" title="Rellenar tanques, abrir válvulas y restaurar bombas A">Reset</button>
        </div>
      </div>`;
  }

  if (flowSimBar && simApi) {
    flowSimBar.addEventListener('click', e => {
      const pBtn = e.target.closest('button[data-sim-pump]');
      if (pBtn) {
        simApi.togglePump(pBtn.dataset.simPump);
        return;
      }
      if (e.target.closest('#simRefillBtn')) {
        simApi.refillTanks('all');
        return;
      }
      if (e.target.closest('#simResetBtn')) {
        simApi.reset();
      }
    });
    simApi.onChange(() => {
      renderFlowSimBar();
      if (selTop && selTop.obj) {
        formatInfo(selTop.inf, selTop.pt, selTop.obj);
        runSelectHooks(selTop.obj, selTop.inf, selTop.pt);
      }
    });
    if (simApi.onModeChange) {
      simApi.onModeChange(() => {
        updateGhostMaterials();
        applyVis();
      });
    }
  }

  flowChips.addEventListener('click', e => {
    const btn = e.target.closest('button[data-flow]');
    if (!btn) return;
    const mode = btn.dataset.flow;
    setFlowMode(mode);
    flowChips.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === btn));
    renderFlowSimBar();
    if (selTop && selTop.obj) {
      formatInfo(selTop.inf, selTop.pt, selTop.obj);
      runSelectHooks(selTop.obj, selTop.inf, selTop.pt);
    }
  });

  /* ---------- Selección sin fuga de memoria GPU + Inspector Técnico ---------- */
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const infoBox = document.getElementById('info');
  let selMats = []; // [mesh, origMat]
  let selTop = null;          // { obj, inf, pt } de lo seleccionado (revisión técnica 14/12)
  let onSelectHook = null;    // el panel de Control de Obra agrega el selector de estado al inspector
  const selectHooks = [];     // otros agregados al inspector (botón «Exportar PCF de esta línea»)
  let pickHook = null;        // si devuelve true, el toque lo usa otra herramienta (elegir la línea a exportar en PCF)
  function runSelectHooks(top, inf, pt) {
    if (onSelectHook) onSelectHook(top, inf, pt);
    selectHooks.forEach(h => h(top, inf, pt));
  }

  function clearSelection() {
    selMats.forEach(([m, orig]) => {
      if (m.material && m.material !== orig) m.material.dispose();
      m.material = orig;
    });
    selMats = [];
    selTop = null;
  }

  function formatInfo(inf, worldPt, topObj) {
    if (!inf) {
      infoBox.innerHTML = '<b>Tocá un elemento</b><p>No hay información registrada en ese punto.</p>';
      return;
    }
    const rows = [];
    if (inf.area) rows.push(['Sector / Batea', inf.area]);
    if (inf.svc)  rows.push(['Servicio', inf.svc]);
    if (inf.dn)   rows.push(['Diámetro / Dim.', inf.dn]);
    const pipeLen = (topObj && topObj.userData && typeof topObj.userData.pipeLen === 'number') ? topObj.userData.pipeLen : null;
    if (pipeLen !== null) {
      const lMm = Math.round(pipeLen * 1000);
      rows.push(['Largo caño', lMm >= 1000 ? `${lMm} mm (${pipeLen.toFixed(2).replace('.', ',')} m)` : `${lMm} mm`]);
    }
    if (inf.mat)  rows.push(['Material', inf.mat]);
    if (inf.pq)   rows.push(['P / Q diseño', inf.pq]);
    if (inf.bom)  rows.push(['Pos. BOM', inf.bom]);

    // Control interactivo de válvula (Abrir/Cerrar) o bomba (Encender/Apagar) cuando Flujos P&ID está activo
    let simHtml = '';
    if (simApi && simApi.isActive() && topObj && topObj.userData) {
      const vid = topObj.userData.simValveId;
      const pid = topObj.userData.simPumpId;
      if (vid) {
        const v = simApi.getValve(vid);
        if (v) {
          simHtml = `<div class="sim-ctrl">
            <span class="sim-st ${v.open ? 'ok' : 'blk'}"><span class="sim-dot"></span>${v.open ? 'ABIERTA (pasa flujo)' : 'CERRADA (bloqueada)'}</span>
            <button type="button" class="sim-btn ${v.open ? 'to-close' : 'to-open'}" data-sim-toggle-valve="${v.id}">${v.open ? 'Cerrar válvula' : 'Abrir válvula'}</button>
          </div>`;
        }
      } else if (pid) {
        const p = simApi.getPump(pid);
        if (p) {
          simHtml = `<div class="sim-ctrl">
            <span class="sim-st ${p.running ? 'ok' : 'blk'}"><span class="sim-dot"></span>${p.running ? 'ENCENDIDA (impulsando)' : 'APAGADA (detenida)'}</span>
            <button type="button" class="sim-btn ${p.running ? 'to-close' : 'to-open'}" data-sim-toggle-pump="${p.id}">${p.running ? 'Apagar bomba' : 'Encender bomba'}</button>
          </div>`;
        }
      }
    }

    let cotaHtml = '';
    if (worldPt) {
      const gx = Math.round(worldPt.x * 1000);
      const gy = Math.round(worldPt.y * 1000);
      const gz = Math.round(worldPt.z * 1000);
      const isSodaSide = worldPt.x > 3.5;
      const lx = isSodaSide ? worldPt.x - 4.0 : worldPt.x;
      const baseRef = isSodaSide ? dims.BASE_SODA : dims.BASE_ACID;
      const hPl = Math.round((worldPt.y - (baseRef + dims.hLocal(lx))) * 1000);
      cotaHtml = `<div class="cota">X: ${gx} · Y planta: ${gy >= 0 ? '+' : ''}${gy} · Z: ${gz} mm &nbsp;|&nbsp; H s/platea: ${hPl >= 0 ? '+' : ''}${hPl} mm</div>`;
    }
    infoBox.innerHTML = `
      <div class="i-head">
        <b>${inf.t || 'Elemento'}</b>
        ${inf.tag ? `<span class="i-badge">${inf.tag}</span>` : ''}
      </div>
      ${simHtml}
      ${inf.d ? `<p>${inf.d}</p>` : ''}
      ${rows.length ? `<div class="i-grid">${rows.map(([k, v]) => `<div><span class="i-k">${k}</span><span class="i-v">${v}</span></div>`).join('')}</div>` : ''}
      ${cotaHtml}`;
  }

  infoBox.addEventListener('click', e => {
    if (!simApi) return;
    const vBtn = e.target.closest('button[data-sim-toggle-valve]');
    if (vBtn) {
      simApi.toggleValve(vBtn.dataset.simToggleValve);
      return;
    }
    const pBtn = e.target.closest('button[data-sim-toggle-pump]');
    if (pBtn) {
      simApi.togglePump(pBtn.dataset.simTogglePump);
    }
  });

  function selectObject(topObj, inf, worldPt) {
    clearSelection();
    topObj.traverse(m => {
      if (m.isMesh && m.material) {
        const orig = m.material;
        selMats.push([m, orig]);
        const cl = orig.clone();
        cl.emissive = new THREE.Color(0xff4f00);
        cl.emissiveIntensity = 0.55;
        m.material = cl;
      }
    });
    formatInfo(inf, worldPt, topObj);
    selTop = { obj: topObj, inf, pt: worldPt ? worldPt.clone() : null };
    runSelectHooks(topObj, inf, worldPt);
  }

  /* ---------- Buscador de Tags P&ID / BOM ---------- */
  const searchInput = document.getElementById('tagSearch');
  const searchClear = document.getElementById('searchClear');
  const searchResults = document.getElementById('searchResults');

  function focusTagEntry(entry) {
    // Asegurar que la capa esté visible
    if (entry.layer && vis[entry.layer] === false) {
      vis[entry.layer] = true;
      const cb = document.querySelector(`#layers input[data-l="${entry.layer}"]`);
      if (cb) cb.checked = true;
      applyVis();
    }
    const box3 = new THREE.Box3().setFromObject(entry.obj);
    const center = new V();
    const sz = new V();
    box3.getCenter(center);
    box3.getSize(sz);
    const dist = Math.max(1.35, sz.length() * 1.65);
    const sideDir = center.x > 3.5 ? 1 : -1;
    const camPos = center.clone().add(new V(sideDir * dist * 0.72, dist * 0.42, -dist * 0.58));
    flyTo([camPos.x, Math.max(0.25, camPos.y), camPos.z], [center.x, center.y, center.z]);
    selectObject(entry.obj, entry.obj.userData.info, center);
  }

  function renderSearch() {
    const q = searchInput.value.trim().toLowerCase();
    searchClear.classList.toggle('show', q.length > 0);
    if (!q) { searchResults.classList.remove('show'); searchResults.innerHTML = ''; return; }
    const hits = TAG_INDEX.filter(e =>
      e.tag.toLowerCase().includes(q) ||
      e.title.toLowerCase().includes(q) ||
      e.area.toLowerCase().includes(q) ||
      e.posBOM.toLowerCase().includes(q) ||
      e.svc.toLowerCase().includes(q)
    ).slice(0, 18);

    if (!hits.length) {
      searchResults.innerHTML = '<div class="sr-item"><span class="sr-sub">Sin coincidencias</span></div>';
    } else {
      searchResults.innerHTML = hits.map((h, i) => `
        <div class="sr-item" data-idx="${i}">
          <div class="sr-top"><span>${h.title}</span><span class="sr-tag">${h.tag}</span></div>
          <div class="sr-sub">${[h.area, h.dn, h.posBOM].filter(Boolean).join(' · ')}</div>
        </div>`).join('');
      searchResults._hits = hits;
    }
    searchResults.classList.add('show');
  }
  searchInput.addEventListener('input', renderSearch);
  searchClear.addEventListener('click', () => { searchInput.value = ''; renderSearch(); searchInput.focus(); });
  searchResults.addEventListener('click', e => {
    const item = e.target.closest('.sr-item[data-idx]');
    if (!item || !searchResults._hits) return;
    focusTagEntry(searchResults._hits[Number(item.dataset.idx)]);
    searchResults.classList.remove('show');
  });

  /* ---------- Herramienta de Medición 3D Punto a Punto (con Snap) ---------- */
  const btnMeasure = document.getElementById('btnMeasure');
  const measHud = document.getElementById('measHud');
  const measText = document.getElementById('measText');
  const btnMeasClear = document.getElementById('btnMeasClear');
  const btnMeasExit = document.getElementById('btnMeasExit');

  const measGroup = new THREE.Group();
  scene.add(measGroup);
  const measLabels = [];
  let measuring = false;
  let measP1 = null;
  let measP1Name = '';

  const snapRing = new THREE.Mesh(
    new THREE.RingGeometry(0.032, 0.048, 24),
    new THREE.MeshBasicMaterial({ color: 0xff4f00, side: THREE.DoubleSide, depthTest: false })
  );
  snapRing.renderOrder = 25;
  snapRing.visible = false;
  scene.add(snapRing);

  const mDotGeo = new THREE.SphereGeometry(0.022, 14, 10);
  const mDotMat = new THREE.MeshBasicMaterial({ color: 0xff4f00, depthTest: false });
  const mLineMat = new THREE.LineBasicMaterial({ color: 0xff4f00, depthTest: false });
  const mDeltaMat = new THREE.LineDashedMaterial({ color: 0x38bdf8, dashSize: 0.05, gapSize: 0.03, depthTest: false });

  function setMeasureMode(on) {
    measuring = on;
    measP1 = null;
    snapRing.visible = false;
    container.classList.toggle('measuring', on);
    btnMeasure.classList.toggle('on', on);
    measHud.classList.toggle('show', on);
    if (on) measText.textContent = 'Click en Punto 1 (snap automático a bridas/boquillas)';
  }

  function clearMeasurements() {
    while (measGroup.children.length) {
      const ch = measGroup.children[0];
      if (ch.geometry && ch.geometry !== mDotGeo) ch.geometry.dispose();
      measGroup.remove(ch);
    }
    measLabels.forEach(l => l.parent && l.parent.remove(l));
    measLabels.length = 0;
    measP1 = null;
    if (measuring) measText.textContent = 'Mediciones limpiadas · Click en Punto 1';
  }

  function findSnap(pt) {
    let best = null, bestD = 0.16; // radio snap 160 mm
    for (let i = 0; i < SNAP_POINTS.length; i++) {
      const d = SNAP_POINTS[i].pos.distanceTo(pt);
      if (d < bestD) { bestD = d; best = SNAP_POINTS[i]; }
    }
    return best;
  }

  function addMeasurement(p1, p2, name1, name2) {
    const dot1 = new THREE.Mesh(mDotGeo, mDotMat); dot1.position.copy(p1); dot1.renderOrder = 20;
    const dot2 = new THREE.Mesh(mDotGeo, mDotMat); dot2.position.copy(p2); dot2.renderOrder = 20;
    measGroup.add(dot1, dot2);

    const mainLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([p1, p2]), mLineMat);
    mainLine.renderOrder = 20;
    measGroup.add(mainLine);

    // Proyecciones ortogonales ΔX, ΔY, ΔZ
    const px = new V(p2.x, p1.y, p1.z);
    const pxy = new V(p2.x, p2.y, p1.z);
    const dLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([p1, px, pxy, p2]), mDeltaMat);
    dLine.computeLineDistances();
    dLine.renderOrder = 19;
    measGroup.add(dLine);

    const dist = Math.round(p1.distanceTo(p2) * 1000);
    const dx = Math.round(Math.abs(p2.x - p1.x) * 1000);
    const dy = Math.round(Math.abs(p2.y - p1.y) * 1000);
    const dz = Math.round(Math.abs(p2.z - p1.z) * 1000);
    const div = document.createElement('div');
    div.className = 'lbl meas';
    div.textContent = `${dist} mm (ΔX ${dx} · ΔY ${dy} · ΔZ ${dz})`;
    const lbl = new CSS2DObject(div);
    lbl.position.copy(p1).lerp(p2, 0.5).add(new V(0, 0.08, 0));
    measGroup.add(lbl);
    measLabels.push(lbl);

    const ptsDesc = [name1, name2].filter(Boolean).join(' → ');
    measText.textContent = `L = ${dist} mm | ΔX ${dx} · ΔY ${dy} · ΔZ ${dz} mm${ptsDesc ? ' · ' + ptsDesc : ''}`;
  }

  btnMeasure.addEventListener('click', () => setMeasureMode(!measuring));
  btnMeasClear.addEventListener('click', clearMeasurements);
  btnMeasExit.addEventListener('click', () => setMeasureMode(false));

  /* ---------- Raycast común (Selección + Medición + Snap preview · optimizado para táctil) ---------- */
  if (THREE.TOUCH && controls && controls.touches) {
    controls.touches.ONE = THREE.TOUCH.ROTATE;
    controls.touches.TWO = THREE.TOUCH.DOLLY_PAN;
    controls.rotateSpeed = 0.85;
  }

  const XRAY_SKIP_LAYERS = new Set(['civ', 'env', 'bas', 'tk', 'est']);
  const BG_LAYERS = new Set(['civ', 'env']);
  function hitLayerOf(obj) {
    for (let o = obj; o; o = o.parent) {
      if (o.userData && o.userData.layer) return o.userData.layer;
    }
    return null;
  }

  function raycastAt(clientX, clientY) {
    const r = renderer.domElement.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return [];
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, getActiveCam());
    const cp = renderer.clippingPlanes[0];
    const xrayOn = !!(xrayApi && xrayApi.isActive());
    return ray.intersectObjects(scene.children, true).filter(h => {
      if (h.object === snapRing) return false;
      let o = h.object;
      let lyr = null;
      while (o) {
        if (!o.visible || o === measGroup) return false;
        if (o.userData) {
          if (o.userData.noRay || o.userData.isSectionGuide || o.userData.layer === 'erg' || o.userData.layer === 'dim') return false;
          if (!lyr && o.userData.layer) lyr = o.userData.layer;
        }
        o = o.parent;
      }
      if (xrayOn && lyr && XRAY_SKIP_LAYERS.has(lyr)) return false;
      return !cp || cp.distanceToPoint(h.point) >= 0;
    });
  }

  // En pantallas táctiles, un rayo de 1 px suele errar cañerías finas (½"–1") o válvulas chicas:
  // si el centro falla o cae en hormigón de fondo, muestrea un anillo radial de ±10 px y ±20 px priorizando equipos/cañerías.
  const TOUCH_RING_DIRS = [
    [1, 0], [-1, 0], [0, 1], [0, -1],
    [0.707, 0.707], [-0.707, 0.707], [0.707, -0.707], [-0.707, -0.707]
  ];
  function isForegroundHit(h) {
    if (!h) return false;
    const lyr = hitLayerOf(h.object);
    return !lyr || !BG_LAYERS.has(lyr);
  }
  function raycastTouchAware(clientX, clientY, isTouch) {
    const centerHits = raycastAt(clientX, clientY);
    if (!isTouch) return centerHits;
    if (centerHits.length && isForegroundHit(centerHits[0])) return centerHits;

    let bestFg = null;
    let bestAny = centerHits.length ? centerHits : null;
    for (const rad of [10, 20]) {
      for (let i = 0; i < TOUCH_RING_DIRS.length; i++) {
        const [dx, dy] = TOUCH_RING_DIRS[i];
        const hits = raycastAt(clientX + dx * rad, clientY + dy * rad);
        if (!hits.length) continue;
        if (!bestAny) bestAny = hits;
        if (isForegroundHit(hits[0])) {
          if (!bestFg || hits[0].distance < bestFg[0].distance) bestFg = hits;
        }
      }
      if (bestFg) return bestFg;
    }
    return bestAny || [];
  }

  function showTapRipple(x, y) {
    const el = document.createElement('div');
    el.className = 'tap-ripple';
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 280);
  }

  function focusObject(obj, hitPt) {
    const box3 = new THREE.Box3().setFromObject(obj);
    if (box3.isEmpty()) return;
    const center = box3.getCenter(new V());
    const size = box3.getSize(new V());
    const dist = Math.max(1.35, Math.min(8.5, size.length() * 1.9));
    const cam = getActiveCam();
    const dir = cam.position.clone().sub(controls.target);
    if (dir.lengthSq() < 1e-4) dir.set(1, 0.6, 1);
    dir.normalize();
    const target = hitPt && size.length() > 3.5 ? hitPt : center;
    const newPos = target.clone().addScaledVector(dir, dist);
    newPos.y = Math.max(0.45, newPos.y);
    flyTo([newPos.x, newPos.y, newPos.z], [target.x, target.y, target.z], 380);
  }

  const activePointers = new Map();
  let gestureMultiTouch = false;
  let lastTap = { t: 0, x: 0, y: 0, obj: null };

  renderer.domElement.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now(), type: e.pointerType });
    if (activePointers.size > 1) gestureMultiTouch = true;
  });

  renderer.domElement.addEventListener('pointercancel', e => {
    activePointers.delete(e.pointerId);
    if (activePointers.size === 0) gestureMultiTouch = false;
  });

  renderer.domElement.addEventListener('pointermove', e => {
    if (!measuring || activePointers.size > 1) return;
    const hits = raycastAt(e.clientX, e.clientY);
    if (!hits.length) { snapRing.visible = false; return; }
    const sn = findSnap(hits[0].point);
    if (sn) {
      snapRing.position.copy(sn.pos);
      snapRing.quaternion.copy(getActiveCam().quaternion);
      snapRing.visible = true;
    } else {
      snapRing.visible = false;
    }
  });

  renderer.domElement.addEventListener('pointerup', e => {
    const start = activePointers.get(e.pointerId);
    activePointers.delete(e.pointerId);
    const wasMulti = gestureMultiTouch;
    if (activePointers.size === 0) gestureMultiTouch = false;
    if (!start || wasMulti) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const isTouch = e.pointerType === 'touch';
    const maxMove = isTouch ? 14 : 6;
    const maxMs = isTouch ? 450 : 600;
    const moved = Math.hypot(e.clientX - start.x, e.clientY - start.y);
    const elapsed = performance.now() - start.t;
    if (moved > maxMove || elapsed > maxMs) return;

    if (isTouch) showTapRipple(e.clientX, e.clientY);
    const hits = raycastTouchAware(e.clientX, e.clientY, isTouch);

    if (measuring) {
      if (!hits.length) return;
      const sn = findSnap(hits[0].point);
      const pt = sn ? sn.pos.clone() : hits[0].point.clone();
      const sName = sn ? sn.label : '';
      if (!measP1) {
        measP1 = pt;
        measP1Name = sName;
        const d1 = new THREE.Mesh(mDotGeo, mDotMat);
        d1.position.copy(pt);
        d1.renderOrder = 20;
        measGroup.add(d1);
        measText.textContent = `Punto 1 fijado${sName ? ' (' + sName + ')' : ''} · Tocá el Punto 2`;
      } else {
        addMeasurement(measP1, pt, measP1Name, sName);
        measP1 = null;
        measP1Name = '';
      }
      return;
    }

    clearSelection();
    if (!hits.length) {
      infoBox.innerHTML = '<b>Tocá un elemento</b><p>Arrastrá para rotar · rueda/pellizco para zoom · doble toque para enfocar · 2 dedos o clic derecho para desplazar.</p>';
      lastTap = { t: 0, x: 0, y: 0, obj: null };
      return;
    }
    let inf = null, top = null, hitPt = hits[0].point;
    for (let i = 0; i < hits.length; i++) {
      let o = hits[i].object;
      while (o) {
        if (o.userData && o.userData.simBeaconOf) {
          const rec = o.userData.simBeaconOf;
          top = rec.obj;
          inf = rec.obj.userData && rec.obj.userData.info;
          hitPt = rec.pos.clone();
          break;
        }
        if (o.userData && o.userData.info) {
          inf = o.userData.info;
          top = o;
          hitPt = hits[i].point;
          break;
        }
        o = o.parent;
      }
      if (inf) break;
    }
    if (!top) top = hits[0].object;
    if (pickHook && pickHook(hits)) return;
    selectObject(top, inf, hitPt);

    // Doble toque (en celular o mouse) enfoca suavemente el elemento seleccionado
    const nowT = performance.now();
    const isDblTap = lastTap.obj === top && (nowT - lastTap.t) < 340 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 32;
    if (isDblTap) {
      focusObject(top, hitPt);
      lastTap = { t: 0, x: 0, y: 0, obj: null };
    } else {
      lastTap = { t: nowT, x: e.clientX, y: e.clientY, obj: top };
    }
  });

  /* ---------- Exportación PNG HD ---------- */
  // Revisión técnica 14/12: el PNG lleva lo que se ve en pantalla de los rótulos (cotas, pines, medidor, etiquetas)
  // y un cajetín con planta, fecha, vista, % de avance y versión del modelo.
  function rrect(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function drawCssLabels(ctx, k, layerRect) {
    const els = labelRenderer.domElement.querySelectorAll(':scope > *');
    els.forEach(el => {
      if (el.style.display === 'none') return;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') return;
      const x = (r.left - layerRect.left) * k, y = (r.top - layerRect.top) * k, w = r.width * k, h = r.height * k;
      if (x > ctx.canvas.width || y > ctx.canvas.height || x + w < 0 || y + h < 0) return;
      const rad = (parseFloat(cs.borderTopLeftRadius) || 0) * k;
      ctx.save();
      ctx.globalAlpha = parseFloat(cs.opacity || '1');
      rrect(ctx, x, y, w, h, rad);
      if (cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent') { ctx.fillStyle = cs.backgroundColor; ctx.fill(); }
      const bw = parseFloat(cs.borderTopWidth) || 0;
      if (bw > 0 && cs.borderTopStyle !== 'none') {
        ctx.lineWidth = bw * k; ctx.strokeStyle = cs.borderTopColor;
        if (cs.borderTopStyle === 'dashed') ctx.setLineDash([3 * k, 2 * k]);
        ctx.stroke(); ctx.setLineDash([]);
      }
      const fs = (parseFloat(cs.fontSize) || 11) * k;
      ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${fs}px ${cs.fontFamily}`;
      ctx.fillStyle = cs.color; ctx.textBaseline = 'middle';
      const lines = (el.innerText || el.textContent || '').split('\n').map(s => s.trim()).filter(Boolean);
      const lh = (parseFloat(cs.lineHeight) || fs / k * 1.2) * k;
      const pl = (parseFloat(cs.paddingLeft) || 0) * k;
      const center = cs.textAlign === 'center' || el.classList.contains('pin');
      lines.forEach((t, i) => {
        const yy = y + h / 2 + (i - (lines.length - 1) / 2) * lh;
        if (center) { ctx.textAlign = 'center'; ctx.fillText(t, x + w / 2, yy); }
        else { ctx.textAlign = 'left'; ctx.fillText(t, x + pl + bw * k, yy); }
      });
      ctx.restore();
    });
  }
  function drawTitleBlock(ctx, k) {
    const meta = window.__MODEL_META || {};
    const vista = 'Vista libre';
    const pctEl = document.getElementById('avPct');
    const leg = window.__ctlUI && window.__ctlUI.pngLegend ? window.__ctlUI.pngLegend() : null;
    const rows = [
      ['AES San Nicolás · Planta de Agua', 700, 13],
      [meta.proyecto || 'Skids de dilución ácido y soda', 600, 11.5],
      [`Fecha: ${new Date().toLocaleDateString('es-AR')}   ·   Vista: ${vista}${leg ? '   ·   Modo: ' + leg.title : ''}`, 400, 11],
      [`Avance de obra: ${pctEl ? pctEl.textContent : '-'}  (${meta.estadoObra || ''})`, 400, 11],
      [`Maqueta versión ${meta.version || ''} · ${meta.responsable || ''}`, 400, 10]
    ];
    const pad = 10 * k, lh = 17 * k;
    ctx.save();
    let w = 0;
    rows.forEach(([t, fw, fs]) => { ctx.font = `${fw} ${fs * k}px system-ui, Segoe UI, Arial, sans-serif`; w = Math.max(w, ctx.measureText(t).width); });
    w += 2 * pad; const h = rows.length * lh + 2 * pad - 4 * k;
    const x = ctx.canvas.width - w - 12 * k, y = ctx.canvas.height - h - 12 * k;
    ctx.fillStyle = 'rgba(255,255,255,0.94)'; ctx.strokeStyle = '#14171a'; ctx.lineWidth = 1.5 * k;
    ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h);
    ctx.beginPath(); ctx.moveTo(x, y + pad + lh * 2 - 3 * k); ctx.lineTo(x + w, y + pad + lh * 2 - 3 * k); ctx.lineWidth = 1 * k; ctx.stroke();
    ctx.fillStyle = '#14171a'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    rows.forEach(([t, fw, fs], i) => { ctx.font = `${fw} ${fs * k}px system-ui, Segoe UI, Arial, sans-serif`; ctx.fillText(t, x + pad, y + pad + lh * (i + 0.5) - 2 * k); });

    if (leg && leg.items && leg.items.length) {
      const lPad = 8 * k, lLh = 15 * k, sw = 10 * k;
      let lw = 0;
      ctx.font = `600 ${11 * k}px system-ui, Segoe UI, Arial, sans-serif`;
      lw = Math.max(lw, ctx.measureText(leg.title).width);
      ctx.font = `400 ${10.5 * k}px system-ui, Segoe UI, Arial, sans-serif`;
      leg.items.forEach(it => { lw = Math.max(lw, sw + 6 * k + ctx.measureText(it.label).width); });
      lw += 2 * lPad;
      const lhTot = (leg.items.length + 1) * lLh + 2 * lPad - 2 * k;
      const lx = ctx.canvas.width - lw - 12 * k, ly = y - lhTot - 8 * k;
      if (ly > 8 * k) {
        ctx.fillStyle = 'rgba(255,255,255,0.94)'; ctx.strokeStyle = '#14171a'; ctx.lineWidth = 1.2 * k;
        ctx.fillRect(lx, ly, lw, lhTot); ctx.strokeRect(lx, ly, lw, lhTot);
        ctx.fillStyle = '#14171a'; ctx.font = `600 ${11 * k}px system-ui, Segoe UI, Arial, sans-serif`;
        ctx.fillText(leg.title, lx + lPad, ly + lPad + lLh * 0.5 - 1 * k);
        ctx.font = `400 ${10.5 * k}px system-ui, Segoe UI, Arial, sans-serif`;
        leg.items.forEach((it, i) => {
          const yy = ly + lPad + lLh * (i + 1.5) - 1 * k;
          ctx.fillStyle = it.color;
          ctx.fillRect(lx + lPad, yy - sw / 2, sw, sw);
          ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 0.8 * k;
          ctx.strokeRect(lx + lPad, yy - sw / 2, sw, sw);
          ctx.fillStyle = '#14171a';
          ctx.fillText(it.label, lx + lPad + sw + 6 * k, yy);
        });
      }
    }
    ctx.restore();
    return vista;
  }
  document.getElementById('btnPng').addEventListener('click', () => {
    const prevDpr = renderer.getPixelRatio();
    renderer.setPixelRatio(Math.min(2.5, (window.devicePixelRatio || 1) * 1.5));
    const cam = getActiveCam();
    renderer.render(scene, cam);
    labelRenderer.render(scene, cam);
    const src = renderer.domElement;
    let url, vista = '';
    const cv = document.createElement('canvas');
    cv.width = src.width; cv.height = src.height;
    const ctx = cv.getContext && cv.getContext('2d');
    if (ctx) {
      ctx.drawImage(src, 0, 0);
      const lr = labelRenderer.domElement.getBoundingClientRect();
      const k = lr.width ? cv.width / lr.width : 1;
      try { drawCssLabels(ctx, k, lr); } catch (e) { console.warn('Rótulos en PNG:', e); }
      vista = drawTitleBlock(ctx, k);
      url = cv.toDataURL('image/png');
    } else {
      url = src.toDataURL('image/png');
    }
    renderer.setPixelRatio(prevDpr);
    if (window.__requestRender) window.__requestRender(3);
    const a = document.createElement('a');
    a.href = url;
    const slug = String(vista || 'vista').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
    a.download = `maqueta-skids-AES-${new Date().toISOString().slice(0, 10)}-${slug}.png`;
    a.click();
  });

  /* ---------- Atajos de teclado ---------- */
  window.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    const k = e.key.toLowerCase();
    if (k === 'm') setMeasureMode(!measuring);
    else if (k === 'escape') {
      if (measuring) setMeasureMode(false);
      else { clearSelection(); searchResults.classList.remove('show'); }
    }
  });

  /* ---------- Resize y Loop de render ---------- */
  function resize() {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    renderer.setSize(w, h);
    labelRenderer.setSize(w, h);
    perspCam.aspect = w / h;
    perspCam.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(container);
  resize();

  if (window.matchMedia('(max-width:760px)').matches) {
    setSideOpen(false);
  }

  const wp = new V();
  let lastT = performance.now();
  // Render bajo demanda (revisión técnica 14/12): se dibuja solo cuando algo cambia (cámara, capas, corte, selección,
  // paneles) o mientras hay animación (vuelo de cámara o flujos). Quieto, la placa de video descansa.
  let renderFrames = 3;
  const requestRender = (n = 2) => { renderFrames = Math.max(renderFrames, n); };
  const afterRender = [];   // se llaman después de dibujar (por ejemplo, para esconder rótulos que se pisan)
  window.__requestRender = requestRender;
  controls.addEventListener('change', () => requestRender());
  ['pointerdown', 'pointerup', 'wheel', 'keydown', 'keyup', 'click', 'input', 'change', 'toggle'].forEach(ev =>
    document.addEventListener(ev, () => requestRender(), { capture: true, passive: true }));
  container.addEventListener('pointermove', () => requestRender(), { passive: true });
  window.addEventListener('resize', () => requestRender(3));
  const flowsRunning = () => !!window.__flowsOn;   // lo marca setFlowMode
  renderer.setAnimationLoop(now => {
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;

    if (flyAnim) {
      const u = Math.min(1, (now - flyAnim.t0) / flyAnim.dur);
      const ease = 1 - Math.pow(1 - u, 3);
      const cam = getActiveCam();
      cam.position.lerpVectors(flyAnim.p0, flyAnim.p1, ease);
      controls.target.lerpVectors(flyAnim.c0, flyAnim.c1, ease);
      if (u >= 1) flyAnim = null;
    }

    if (controls.update()) requestRender();   // también sigue la inercia (damping) de la cámara
    if (!flyAnim && !flowsRunning() && renderFrames <= 0) return;
    if (renderFrames > 0) renderFrames--;
    updateFlows(dt);

    // Visibilidad limpia de etiquetas (sin huérfanos y respetando plano de corte)
    const cp = renderer.clippingPlanes[0];
    for (let i = 0; i < allLabels.length; i++) {
      const it = allLabels[i];
      const layerOn = !!vis[it.layer] && (!it.parentLayer || !!vis[it.parentLayer]);
      if (!layerOn) {
        it.obj.visible = false;
        it.obj.element.style.display = 'none';
        continue;
      }
      const inClip = !cp || cp.distanceToPoint(it.obj.getWorldPosition(wp)) >= 0;
      it.obj.visible = inClip;
      it.obj.element.style.display = inClip ? '' : 'none';
    }

    const cam = getActiveCam();
    renderer.render(scene, cam);
    labelRenderer.render(scene, cam);
    for (let i = 0; i < afterRender.length; i++) afterRender[i](cam);
  });

  /* =====================================================================================
     PANEL DE CONTROL DE OBRA (pedido del usuario 13/12/2026)
     · Pestañas Capas / MTO / Pend.
     · Semáforo de avance: En obra / P&ID / Avance (Montado, Presentado-desvío, Pendiente, Terceros, Sin relevar)
     · MTO en vivo desde los PCF de los skids, los spools PCF de interconexión, lo relevado en obra y la bulonería B16.5
     · Punch list P-01..P-07 con pines numerados, vuelo de cámara y respaldo JSON
     Los estados se guardan en el navegador (localStorage) y se pueden exportar / importar en JSON.
     ===================================================================================== */
  (function controlObra() {
    const CTL = window.__ctl || {};
    const $ = id => document.getElementById(id);
    // Guardado en el navegador. Fase 4 (pedido del usuario 14/12): se prueba al abrir si el navegador deja guardar,
    // se recuerda cuándo se guardó por última vez (al reabrir se ve «Recuperado lo guardado el …») y, si no deja
    // guardar o la maqueta se abrió como archivo, se avisa y se ofrece bajar el estado de obra en JSON.
    const LAST_KEY = 'maqueta-skids-ultimo-guardado-v1', EXP_KEY = 'maqueta-skids-ultimo-export-v1';
    const STORE = { ok: false, prev: null, lastExport: null, dirty: false, mem: {} };
    try {
      localStorage.setItem('__maqueta_prueba', '1');
      STORE.ok = localStorage.getItem('__maqueta_prueba') === '1';
      localStorage.removeItem('__maqueta_prueba');
      STORE.prev = localStorage.getItem(LAST_KEY);
      STORE.lastExport = localStorage.getItem(EXP_KEY);
    } catch (e) { STORE.ok = false; }
    const PROTO = (location && location.protocol) || '';
    const AS_FILE = PROTO === 'file:' || PROTO === 'content:' || (location && location.origin === 'null');
    const store = {
      get(k, d) {
        if (k in STORE.mem) return JSON.parse(STORE.mem[k]);
        try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; }
      },
      set(k, v) {
        const txt = JSON.stringify(v);
        STORE.mem[k] = txt; STORE.dirty = true;   // siempre queda en memoria mientras la página esté abierta
        try {
          localStorage.setItem(k, txt);
          localStorage.setItem(LAST_KEY, new Date().toISOString());
          if (localStorage.getItem(k) !== txt) throw new Error('no quedó');
          delete STORE.mem[k]; STORE.ok = true; savedNote(true);
        }
        catch (e) { STORE.ok = false; savedNote(false); }
      }
    };
    // Autoguardado (revisión técnica 14/12): avance, pendientes y márgenes quedan guardados en este navegador al cambiarlos.
    const hhmm = d => d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
    const ddmm = d => d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' });
    function savedNote(ok) {
      const txt = ok ? `Guardado en este navegador · ${hhmm(new Date())}`
        : 'Este navegador no deja guardar: lo que cambiaste se pierde al cerrar. Bajá el estado de obra (JSON) antes de salir.';
      document.querySelectorAll('#ctlSaved, .ctl-saved').forEach(el => { el.textContent = txt; el.classList.toggle('bad', !ok); });
      saveChip();
    }
    // Botón «Bajar JSON» junto a Capas: se resalta en ámbar cuando no hay guardado persistente o hay cambios sin bajar
    function saveChip() {
      const b = document.getElementById('saveChip'); if (!b) return;
      const warn = !STORE.ok || (AS_FILE && STORE.dirty);
      b.hidden = false;
      b.classList.toggle('warn', warn);
      b.textContent = warn ? 'Bajar JSON ●' : 'Bajar JSON';
      b.title = !STORE.ok
        ? 'Este navegador no deja guardar: tocá para bajar el estado de obra en JSON'
        : warn
          ? 'Hay cambios sin bajar a archivo: tocá para descargar el estado de obra en JSON'
          : 'Descargar el estado de obra completo en JSON';
      if (window.__requestRender) window.__requestRender(1);
    }
    function storageStatusText() {
      if (!STORE.ok) return 'Este navegador no deja guardar (pasa en algunos celulares al abrir el HTML desde un archivo o desde otra app). Lo que cambies dura mientras la página esté abierta: bajá el estado de obra en JSON al terminar y la próxima vez cargalo con Importar.';
      const prev = STORE.prev ? new Date(STORE.prev) : null;
      const rec = prev && !isNaN(prev) ? `Recuperado lo guardado el ${ddmm(prev)} a las ${hhmm(prev)}. ` : 'Todavía no hay nada guardado en este navegador. ';
      const file = AS_FILE ? 'Abriste la maqueta como archivo: en el celular, Chrome a veces no conserva lo guardado entre aperturas. Para comprobarlo, cambiá algo, cerrá y volvé a abrir: si en este recuadro dice «Recuperado lo guardado…», quedó. Si no, bajá el JSON al terminar.' : 'Queda solo en este navegador y en este equipo; para pasarlo a otro, bajá el JSON.';
      return rec + file;
    }
    const META = window.__MODEL_META || {};
    const isoHoy = () => new Date().toISOString().slice(0, 10);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const areaKey = a => {
      const s = a || '';
      if (/com[uú]n/i.test(s) || (/soda/i.test(s) && /[áa]cido/i.test(s))) return 'Común';
      if (/soda/i.test(s)) return 'Soda';
      if (/[áa]cido/i.test(s)) return 'Ácido';
      return 'Común';
    };
    const isExistId = id => /^EXIST-/i.test(id || '');
    const hoy = () => new Date().toLocaleDateString('es-AR');
    function download(name, text, type) {
      const blob = new Blob([text], { type });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = name;
      document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    }
    function pickJSON(cb) {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = '.json,application/json';
      inp.onchange = () => {
        const f = inp.files && inp.files[0]; if (!f) return;
        const r = new FileReader();
        r.onload = () => { try { cb(JSON.parse(r.result)); } catch (e) { alertBox('El archivo no es un JSON válido.'); } if (window.__requestRender) window.__requestRender(3); };
        r.readAsText(f);
      };
      inp.click();
    }
    function alertBox(msg) {
      const el = $('ctlMsg'); if (!el) return;
      el.textContent = msg; el.classList.add('show');
      clearTimeout(alertBox._t); alertBox._t = setTimeout(() => el.classList.remove('show'), 3200);
    }
    function layerOf(o) { let p = o; while (p) { if (p.userData && p.userData.layer) return p.userData.layer; p = p.parent; } return null; }
    function showLayer(l) {
      if (!l || vis[l] !== false) return;
      vis[l] = true;
      const cb = document.querySelector(`#layers input[data-l="${l}"]`);
      if (cb) cb.checked = true;
      applyVis();
    }
    function flyToObjs(objs) {
      if (!objs.length) return;
      objs.forEach(o => showLayer(layerOf(o)));
      const box = new THREE.Box3();
      objs.forEach(o => box.expandByObject(o));
      const c = box.getCenter(new V()), sz = box.getSize(new V());
      const dist = Math.max(1.6, sz.length() * 1.35);
      const sideDir = c.x > 3.5 ? 1 : -1;
      const p = c.clone().add(new V(sideDir * dist * 0.72, dist * 0.45, -dist * 0.55));
      flyTo([p.x, Math.max(0.3, p.y), p.z], [c.x, c.y, c.z], 650);
      let o0 = objs[0];   // se selecciona la pieza con información más cercana (así aparece el inspector con su estado)
      while (o0 && !(o0.userData && o0.userData.info)) o0 = o0.parent;
      if (o0) selectObject(o0, o0.userData.info, c);
    }

    /* ---------------- Pestañas ---------------- */
    const tabs = [...document.querySelectorAll('#ctlTabs button')];
    let curTab = 'capas';
    function setTab(t) {
      curTab = t;
      tabs.forEach(b => { const on = b.dataset.tab === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
      document.querySelectorAll('.tabp').forEach(p => { p.hidden = p.id !== 'tab-' + t; });
      if (t === 'mto') { renderMTO(); renderMQ(); }
      updatePins();
      comisTab(t);
    }
    tabs.forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)));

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
        if (!av && u.av) av = u.av;
        p = p.parent;
      }
      if (layer === 'erg' || layer === 'tie' || layer === 'flow') return;
      if (ais) { addItem('AIS-S', 'Aislación y tracing del skid de soda', 'Soda', 'Skid soda', m); return; }   // solo la soda lleva aislación + tracing
      if (ln) { const k = areaKey(area); addItem(ln, `${ln}${lineDesc(ln) ? ' · ' + lineDesc(ln) : ''}`, k, 'Skid ' + k.toLowerCase(), m); return; }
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
          it.meshes.forEach(m => { if (!saved.has(m)) saved.set(m, m.material); m.material = mat; });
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
        it.meshes.forEach(m => { if (!saved.has(m)) saved.set(m, m.material); m.material = mat; });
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
      MTO_DIRTY = true; if (curTab === 'mto') renderMTO();
      if (colMode === 'av') repaintItems([id]);
      else if (selTop) refreshInspector();
    }
    let MTO_DIRTY = false;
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
      $('avBox').classList.toggle('dim', k !== 'av');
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
    $('avExport').addEventListener('click', () => exportEstado());
    $('avImport').addEventListener('click', () => pickJSON(importEstado));
    $('avReset').addEventListener('click', () => {
      avUser = {}; store.set(AV_KEY, avUser); pcfAvChanged();
      renderAvList(); renderBar(); if (colMode === 'av') { paintAvance(false); paintAvance(true); }
      alertBox('Se volvió a los estados cargados en la maqueta.');
    });
    renderAvList(); renderBar(); setColMode('obra');

    /* =================== 2. MTO AUTOMÁTICO =================== */
    const IN = { 0.5: '½"', 0.75: '¾"', 1: '1"', 1.25: '1¼"', 1.5: '1½"', 2: '2"', 3: '3"', 4: '4"' };
    const inch = b => IN[b] || (b ? b + '"' : '');
    const clean = d => String(d || '').replace(/\s*pos\.\s*[\d/]+/gi, '').replace(/\s*\(CUSTOM\)/gi, '').replace(/\s*\((?=[^)]*[a-záéíóúñ]{3})[^)]*\)/g, '').replace(/\s+/g, ' ').trim();
    const catOf = t => t === 'PIPE' ? 'Cañería' : t === 'VALVE' ? 'Válvulas' : t === 'INSTRUMENT' ? 'Instrumentos' : 'Accesorios y bridas';
    const len3 = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const CAT_ORDER = ['Cañería', 'Válvulas', 'Accesorios y bridas', 'Instrumentos', 'Bulonería B16.5'];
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
          const spec = ((CTL.PCF_ATTR[key] || {})[c.l] || ['', ''])[1];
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
        if (!relev.has(i.t)) relev.set(i.t, { t: i.t, area: areaKey(i.area), dn: i.dn || '', tag: i.tag });
      });
      relev.forEach(r => {
        const origen = isExistId(r.tag) ? 'Existente' : 'Interconexión obra';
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
      const FLDN = { 0.089: '½"', 0.099: '¾"', 0.108: '1"', 0.117: '1¼"', 0.127: '1½"', 0.152: '2"', 0.190: '3"', 0.229: '4"' };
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
    function mtoRows() {
      if (!MTO) MTO = buildMTO();
      const fa = $('mtoArea').value, fo = $('mtoOrigen').value, fe = ($('mtoEstado') && $('mtoEstado').value) || 'all';
      let rows = MTO.filter(r => (fa === 'all' || r.area === fa) && (fo === 'all' ? r.origen !== 'Existente' : r.origen === fo));
      if (fe !== 'all') rows = rows.map(r => {
        const q = Object.entries(r.ids || {}).reduce((s, [id, v]) => s + (stMatch(fe, id) ? v : 0), 0);
        return Object.assign({}, r, { qty: q });
      }).filter(r => r.qty > 1e-9);
      // juntar áreas cuando se ve "Todas"
      if (fa !== 'all') return rows;
      const acc = new Map();
      rows.forEach(r => {
        const k = [r.origen, r.cat, r.desc, r.dn, r.unit].join('|');
        const x = acc.get(k) || Object.assign({}, r, { qty: 0, areas: new Set() });
        x.qty += r.qty; x.areas.add(r.area); acc.set(k, x);
      });
      return [...acc.values()].map(x => Object.assign(x, { area: [...x.areas].join(' + ') }));
    }
    const fmtQ = r => r.unit === 'm' ? r.qty.toFixed(2).replace('.', ',') : String(Math.round(r.qty));
    function renderMTO() {
      const rows = mtoRows();
      if (!rows.length) {
        $('mtoTable').innerHTML = `<div class="mto-empty">${$('mtoArea').value === 'Común' ? 'No hay ítems comunes a las dos bateas en la maqueta actual.' : 'Sin ítems para este filtro.'}</div>`;
        $('mtoSum').textContent = ''; return;
      }
      let html = '', cat = '';
      rows.forEach(r => {
        if (r.cat !== cat) {
          cat = r.cat;
          const tot = rows.filter(x => x.cat === cat).reduce((s, x) => s + x.qty, 0);
          html += `<div class="mto-c">${esc(cat)}<span>${cat === 'Cañería' ? tot.toFixed(1).replace('.', ',') + ' m' : Math.round(tot) + ' u'}</span></div>`;
        }
        html += `<div class="mto-r"><span class="mto-d">${esc(r.desc)}${r.fuente !== 'PCF' && r.fuente !== 'ASME B16.5' ? ' <em>(' + esc(r.fuente) + ')</em>' : ''}<small>${esc(r.dn)} · ${esc(r.area)} · ${esc(r.origen)}</small></span><b>${fmtQ(r)} ${r.unit}</b></div>`;
      });
      $('mtoTable').innerHTML = html;
      const m = rows.filter(r => r.cat === 'Cañería').reduce((s, r) => s + r.qty, 0);
      $('mtoSum').textContent = `${rows.length} renglones · ${m.toFixed(1).replace('.', ',')} m de caño`;
    }
    // Margen de desperdicio por tipo, solo para el CSV (revisión técnica 14/12). Se guarda en el navegador.
    const MG_KEY = 'maqueta-skids-mto-margen-v1';
    const mg = Object.assign({ can: 0, acc: 0, bul: 0 }, store.get(MG_KEY, {}));
    [['mgCan', 'can'], ['mgAcc', 'acc'], ['mgBul', 'bul']].forEach(([id, k]) => {
      const el = $(id); if (!el) return;
      el.value = mg[k];
      el.addEventListener('change', () => { mg[k] = Math.max(0, Math.min(50, parseFloat(el.value) || 0)); el.value = mg[k]; store.set(MG_KEY, mg); });
    });
    const mgOf = r => r.cat === 'Cañería' ? mg.can : r.cat === 'Accesorios y bridas' ? mg.acc : r.cat === 'Bulonería B16.5' ? mg.bul : 0;
    function mtoCSV() {
      const rows = mtoRows();
      const q = s => `"${String(s).replace(/"/g, '""')}"`;
      const withMg = mg.can > 0 || mg.acc > 0 || mg.bul > 0;
      const head = ['Área', 'Origen', 'Fuente', 'Categoría', 'Descripción', 'DN', 'Cantidad', 'Unidad'].concat(withMg ? ['Desperdicio %', 'Cantidad con desperdicio'] : []);
      const fe = $('mtoEstado') ? $('mtoEstado').options[$('mtoEstado').selectedIndex].text : 'Todos';
      const meta = [`MTO ${META.proyecto || 'skids'} · ${META.planta || ''} · maqueta ${META.version || ''} · ${hoy()} · estado: ${fe}`];
      const lines = [meta.map(q).join(';'), head.map(q).join(';')].concat(rows.map(r => {
        const base = [r.area, r.origen, r.fuente, r.cat, r.desc, r.dn, fmtQ(r), r.unit];
        if (withMg) {
          const m = mgOf(r), qq = r.qty * (1 + m / 100);
          base.push(String(m), r.unit === 'm' ? qq.toFixed(2).replace('.', ',') : String(Math.ceil(qq - 1e-9)));
        }
        return base.map(q).join(';');
      }));
      return '﻿' + lines.join('\r\n');
    }
    $('mtoArea').addEventListener('change', renderMTO);
    $('mtoOrigen').addEventListener('change', renderMTO);
    if ($('mtoEstado')) $('mtoEstado').addEventListener('change', renderMTO);
    $('mtoCsv').addEventListener('click', () => download(`MTO-skids-AES-${isoHoy()}.csv`, mtoCSV(), 'text/csv;charset=utf-8'));
    $('mtoCopy').addEventListener('click', () => {
      const txt = mtoCSV().replace(/^﻿/, '');
      const done = () => alertBox('CSV copiado: pegalo en Excel o en la planilla.');
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, () => fallback());
      else fallback();
      function fallback() {
        const ta = document.createElement('textarea'); ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); done(); } catch (e) { alertBox('No se pudo copiar; usá Descargar CSV.'); }
        ta.remove();
      }
    });


    /* =================== 2b. CONSULTA RÁPIDA DE MATERIALES =================== */
    // Totales por skid, por línea o generales, con buscador. Lee el mismo MTO automático (sin margen de desperdicio).
    const MQ = { v: 'gen', q: '', pen: false, open: new Set() };
    const mqAll = () => { if (!MTO) MTO = buildMTO(); return MTO; };
    const mqNum = (x, d) => x.toFixed(d).replace('.', ',');
    const mqNorm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/½/g, '1/2').replace(/¼/g, '1/4').replace(/¾/g, '3/4').replace(/⅝/g, '5/8');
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
      const t = { can: 0, acc: 0, val: 0, ins: 0, esp: 0, dn: new Map() };
      rows.forEach(r => {
        if (r.cat === 'Cañería') { t.can += r.qty; t.dn.set(r.dn, (t.dn.get(r.dn) || 0) + r.qty); }
        else if (r.cat === 'Válvulas') t.val += r.qty;
        else if (r.cat === 'Instrumentos') t.ins += r.qty;
        else if (r.cat === 'Bulonería B16.5') { if (/^Espárrago/.test(r.desc)) t.esp += r.qty; }
        else t.acc += r.qty;
      });
      return t;
    }
    const mqShort = t => [t.can > 0 ? `${mqNum(t.can, 1)} m caño` : '', t.acc ? `${Math.round(t.acc)} acc.` : '', t.val ? `${Math.round(t.val)} válv.` : '', t.ins ? `${Math.round(t.ins)} instr.` : '', t.esp ? `${Math.round(t.esp)} esp.` : ''].filter(Boolean).join(' · ') || 'sin material';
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
      const hit = s => !q || q.split(/\s+/).every(w => mqNorm(s).includes(w));
      if (MQ.v !== 'lin') {
        const rows = mqRowsScoped().filter(r => hit(`${r.desc} ${r.dn} ${r.cat}`)).sort(mqSort);
        $('mqCards').innerHTML = mqCards(mqTotals(rows));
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
      let all = [];
      let html = '', grp = '';
      const renderLine = (id, isEx) => {
        const it = items.get(id), name = it ? it.name : id;
        let L = by.get(id);
        const lineHit = hit(`${id} ${name}${isEx ? ' existente' : ''}`);
        if (!lineHit) L = L.filter(r => hit(`${r.desc} ${r.dn} ${r.cat}`));
        if (!L.length) return '';
        if (!isEx) all = all.concat(L);
        const t = mqTotals(L), open = MQ.open.has(id) || (!!q && !lineHit);
        const merged = new Map();
        L.forEach(r => { const k = [r.cat, r.desc, r.dn, r.unit].join('|'); const x = merged.get(k) || Object.assign({}, r, { qty: 0 }); x.qty += r.qty; merged.set(k, x); });
        return `<div class="mq-ln${open ? ' open' : ''}${isEx ? ' mq-ex' : ''}" data-id="${esc(id)}">
          <button type="button" class="mq-lh" data-act="tg"><b>${esc(id)}</b><span>${esc(name !== id ? name : '')}</span><small>${esc((isEx ? 'Existente (no suma) · ' : '') + mqShort(t))}</small></button>
          <div class="mq-lb">${[...merged.values()].sort(mqSort).map(mqRowHtml).join('')}
          ${it ? `<div class="row-btn"><button type="button" class="sm" data-act="ver">Ver en 3D</button></div>` : ''}</div></div>`;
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
      $('mqCards').innerHTML = mqCards(mqTotals(all));
      box.innerHTML = html || '<div class="mto-empty">Ninguna línea coincide.</div>';
    }
    if ($('mqChips')) {
      $('mqChips').addEventListener('click', e => { const b = e.target.closest('button[data-v]'); if (!b) return; MQ.v = b.dataset.v; renderMQ(); });
      $('mqQ').addEventListener('input', () => { MQ.q = $('mqQ').value; renderMQ(); });
      $('mqPen').addEventListener('change', () => { MQ.pen = $('mqPen').checked; renderMQ(); });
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
      setTab('mto');
      const el = document.querySelector(`.mq-ln[data-id="${CSS.escape(id)}"]`);
      if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }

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
    let pUser = store.get(PU_KEY, []);
    const userObjs = u => () => u.tag ? byTag(u.tag) : (u.elem ? findBy(i => i.t === u.elem) : []);
    const toPunch = u => ({ id: u.id, t: u.t, d: u.d || '', resp: u.resp || '-', f: u.f || '', user: true, pos: u.pos, tag: u.tag || '', elem: u.elem || '', item: u.item || '', objs: userObjs(u) });
    pUser.forEach(u => PUNCH.push(toPunch(u)));
    const nextPunchId = () => 'P-' + String(PUNCH.reduce((m, P) => Math.max(m, parseInt(P.id.slice(2), 10) || 0), 0) + 1).padStart(2, '0');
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
      const show = curTab === 'pend' || keep;
      pins.forEach(({ P, lab, el }) => {
        const res = isRes(P);
        lab.visible = show && !res;
        el.style.display = lab.visible ? '' : 'none';
      });
    }
    function renderPunch() {
      const open = PUNCH.filter(P => !isRes(P)).length;
      $('pnCount').textContent = `${open} abiertos de ${PUNCH.length}`;
      $('pnList').innerHTML = PUNCH.map(P => {
        const s = { res: isRes(P), fecha: resDate(P) };
        return `<div class="pn${s.res ? ' res' : ''}${P.user ? ' user' : ''}" data-id="${P.id}">
          <button class="pn-h" data-act="fly"><span class="pn-id">${P.id}</span><span class="pn-t">${esc(P.t)}</span></button>
          <div class="pn-d">${esc(P.d)}</div>
          <div class="pn-f"><span>${esc(P.resp)} · desde ${P.f}${s.res ? ' · resuelto ' + esc(s.fecha || '') : ''}</span>
          <span>${P.user ? '<button type="button" class="sm" data-act="del" title="Borrar este pendiente creado en la maqueta">Borrar</button> ' : ''}<label class="chk sm"><input type="checkbox" data-act="res"${s.res ? ' checked' : ''}> Resuelto</label></span></div></div>`;
      }).join('');
      updatePins();
    }
    function openPunch(id, fly) {
      const card = document.querySelector(`.pn[data-id="${id}"]`);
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
        const id = card.dataset.id;
        const k = PUNCH.findIndex(P => P.id === id && P.user); if (k < 0) return;
        PUNCH.splice(k, 1); pUser = pUser.filter(u => u.id !== id); delete pState[id];
        store.set(PU_KEY, pUser); store.set(PK, pState); dropPins(id); renderPunch();
        alertBox(`Se borró el pendiente ${id}.`);
      }
    });
    $('pnList').addEventListener('change', e => {
      const cb = e.target.closest('[data-act="res"]'); if (!cb) return;
      const id = cb.closest('.pn').dataset.id;
      const P0 = PUNCH.find(x => x.id === id);
      if (cb.checked) pState[id] = P0 && P0.res0 ? undefined : { res: true, fecha: hoy() }; else pState[id] = P0 && P0.res0 ? { res: false } : undefined;
      if (!pState[id]) delete pState[id];
      store.set(PK, pState); renderPunch();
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
          P.user ? { creado_en_maqueta: true, tag: P.tag, elemento: P.elem, item: P.item, pos: P.pos } : {}))
      };
      itemList.forEach(it => { out.avance.estados[it.id] = { elemento: it.name, estado: ST[stateOf(it.id)].n }; });
      out.comisionado = comisExport();
      download(`estado-obra-skids-${isoHoy()}.json`, JSON.stringify(out, null, 1), 'application/json');
      STORE.lastExport = Date.now(); STORE.dirty = false;
      try { localStorage.setItem(EXP_KEY, String(STORE.lastExport)); } catch (e) { /* sin guardado */ }
      saveChip(); renderStoreBox();
    }
    function importEstado(j) {
      if (!j || typeof j !== 'object') { alertBox('El archivo no tiene datos de esta maqueta.'); return; }
      const est = j.tipo === 'estado-obra-skids-AES' ? (j.avance && j.avance.estados) : (j.tipo === 'avance-skids-AES' || j.estados ? (j.estados || null) : null);
      const pend = j.tipo === 'estado-obra-skids-AES' ? j.pendientes : (j.tipo === 'pendientes-skids-AES' || Array.isArray(j.items) ? j.items : null);
      let nA = 0, nP = 0, nN = 0;
      if (est) {
        Object.keys(est).forEach(id => {
          if (!items.has(id)) return;
          const v = est[id], name = typeof v === 'string' ? v : v && v.estado;
          const k = ST_KEYS.find(x => x === name || ST[x].n.toLowerCase() === String(name || '').toLowerCase());
          if (k) { if (k === (AV_DEFAULT[id] || 'sr')) delete avUser[id]; else avUser[id] = k; nA++; }
        });
        store.set(AV_KEY, avUser); pcfAvChanged();
        renderAvList(); renderBar(); if (colMode === 'av') { paintAvance(false); paintAvance(true); }
      }
      if (Array.isArray(pend)) {
        pend.forEach(it => {
          if (!it || !it.id) return;
          let P0 = PUNCH.find(P => P.id === it.id);
          if (!P0 && it.creado_en_maqueta) {
            const u = { id: it.id, t: it.titulo || 'Pendiente', d: it.detalle || '', resp: it.responsable || '', f: it.desde || '', tag: it.tag || '', elem: it.elemento || '', item: it.item || '', pos: Array.isArray(it.pos) ? it.pos : null };
            pUser.push(u); P0 = toPunch(u); PUNCH.push(P0); makePins(P0); nN++;
          }
          if (!P0) return;
          if (it.estado === 'resuelto') pState[it.id] = { res: true, fecha: it.resuelto_el || hoy() };
          else if (P0.res0) pState[it.id] = { res: false }; else delete pState[it.id];
          nP++;
        });
        store.set(PU_KEY, pUser); store.set(PK, pState); renderPunch();
      }
      MTO_DIRTY = true; if (curTab === 'mto') renderMTO();
      const nC = j.comisionado ? comisImport(j.comisionado) : 0;
      const parts = [];
      if (nA) parts.push(`${nA} estados de avance`);
      if (nP) parts.push(`${nP} pendientes${nN ? ` (${nN} nuevos)` : ''}`);
      if (nC) parts.push(`${nC} datos de pruebas, torqueo y lazos`);
      alertBox(parts.length ? `Se cargaron ${parts.join(' y ')}.` : 'El archivo no tiene datos de esta maqueta.');
    }
    $('pnExport').addEventListener('click', () => exportEstado());
    $('pnImport').addEventListener('click', () => pickJSON(importEstado));
    if ($('prbExport')) $('prbExport').addEventListener('click', () => exportEstado());
    if ($('prbImport')) $('prbImport').addEventListener('click', () => pickJSON(importEstado));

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
          alertBox(`Pendiente ${u.id} creado. Lo ves en la pestaña Pend.`);
        };
        f.querySelector('[data-act="ok"]').addEventListener('click', save);
        tIn.addEventListener('keydown', e => { if (e.key === 'Enter') save(); });
      });
    };

    /* =================== 4. COMISIONADO (fase 4 de la revisión técnica, pedido del usuario 14/12) ===================
       a) Circuitos de prueba hidráulica (test packs): cada línea o interconexión va a un circuito. La asignación inicial
          es una PROPUESTA por fluido (no la dio el usuario) y queda marcada así hasta que él la confirme. Presión y
          fluido de prueba quedan vacíos para que los cargue él. Se pintan en 3D con el modo «Pruebas».
       b) Torqueo: un ID por unión bridada (J-01..J-N) a partir de las uniones que encuentra boltPass(); el estado se
          guarda por la posición de la unión (así no se pierde si cambia la numeración).
       c) Lazos (loop check): instrumentos y bombas con tag, con montaje, cableado (empresa eléctrica) y prueba funcional.
       Todo va al mismo archivo de obra JSON y al guardado del navegador. */
    const PRB_KEY = 'maqueta-skids-pruebas-v1', TQ_KEY = 'maqueta-skids-torqueo-v1', LZ_KEY = 'maqueta-skids-lazos-v1';
    const TP_COL = [0x2f7ed8, 0xd8452f, 0xe0b000, 0x8a4fd1, 0x1aa39a, 0xd17a22, 0x5a8f29, 0xc2417f];
    const TPST = { pen: 'Pendiente', run: 'En prueba', ok: 'Aprobado' };
    // Propuesta por fluido (a confirmar por el usuario). Lo que no figura queda «Sin asignar».
    const TP_PROP = {
      'TP-01': { n: 'Agua demi (cabezal, bypass y salida diluida)', ids: /^(SK[AS]-L0[123](-HRL|-B)?|PEND-SAL-A|OBRA-SAL-S)$/ },
      'TP-02': { n: 'Ácido sulfúrico 98 %', ids: /^(SKA-L(04|05|07|08|11|12|14)|OBRA-(SUC|RED|RET|E|ALIM)-A)$/ },
      'TP-03': { n: 'Soda cáustica 48 %', ids: /^(SKS-L(04|05|07|08|11|12|14)|OBRA-(SUC|RED|RET|E|ALIM)-S)$/ },
      'TP-04': { n: 'Vaciado, drenajes y rebalse', ids: /^(SK[AS]-L(06|09|10)|OBRA-(VAC|REB|DESC|HV-DESC)-[AS]|TK-0[12]-D|PEND-DESC-S)$/ }
    };
    const TP_ITEMS = itemList.filter(it => !/^(TK|BASE|SKID)-[AS]$|^AIS-|^OBRA-BPC/.test(it.id));
    function tpDefault() {
      const asig = {};
      TP_ITEMS.forEach(it => { const k = Object.keys(TP_PROP).find(k => TP_PROP[k].ids.test(it.id)); if (k) asig[it.id] = k; });
      return {
        packs: Object.keys(TP_PROP).map(id => ({ id, nombre: TP_PROP[id].n, fluido: '', presion: '', estado: 'pen', fecha: '', notas: '' })),
        asig, confirmada: ''
      };
    }
    let TP = Object.assign(tpDefault(), store.get(PRB_KEY, {}));
    const tpSave = () => { store.set(PRB_KEY, TP); };
    const tpColor = id => { const k = TP.packs.findIndex(p => p.id === id); return k < 0 ? 0x999999 : TP_COL[k % TP_COL.length]; };
    const tpMats = {};
    const tpGhost = new THREE.MeshStandardMaterial({ color: 0xc9ced6, metalness: 0, roughness: 0.8, transparent: true, opacity: 0.18, depthWrite: false });
    function tpMatOf(id) {
      if (!TP_ITEMS.some(it => it.id === id)) return tpGhost;
      const p = TP.asig[id]; if (!p) return tpGhost;
      const pk = TP.packs.find(x => x.id === p);
      const key = p + '|' + (pk ? pk.estado : '');
      if (!tpMats[key]) tpMats[key] = new THREE.MeshStandardMaterial({ color: tpColor(p), metalness: 0.05, roughness: 0.6, emissive: pk && pk.estado === 'run' ? 0x331100 : 0x000000 });
      return tpMats[key];
    }
    const hex = c => '#' + c.toString(16).padStart(6, '0');
    function renderTP() {
      const box = $('tpList'); if (!box) return;
      const nAs = TP_ITEMS.filter(it => TP.asig[it.id]).length;
      $('tpNote').innerHTML = TP.confirmada
        ? `Asignación confirmada por vos el ${esc(TP.confirmada)}. ${nAs} de ${TP_ITEMS.length} líneas en algún circuito.`
        : `<b>Propuesta mía por fluido, a confirmar:</b> revisá qué línea va en cada circuito y tocá «Confirmar asignación». ${nAs} de ${TP_ITEMS.length} líneas asignadas.`;
      $('tpConfirm').hidden = !!TP.confirmada;
      const opts = sel => `<option value="">Sin asignar</option>` + TP.packs.map(p => `<option value="${p.id}"${p.id === sel ? ' selected' : ''}>${esc(p.id)}</option>`).join('');
      const rowsOf = pid => TP_ITEMS.filter(it => (TP.asig[it.id] || '') === pid).map(it =>
        `<div class="tp-l"><button type="button" class="av-name" data-fly="${esc(it.id)}" title="Ver en 3D">${esc(it.name)}</button><select data-asig="${esc(it.id)}" aria-label="Circuito de ${esc(it.name)}">${opts(pid)}</select></div>`).join('');
      box.innerHTML = TP.packs.map(p => {
        const n = TP_ITEMS.filter(it => TP.asig[it.id] === p.id).length;
        return `<div class="tp" data-tp="${p.id}">
          <div class="tp-h"><i style="background:${hex(tpColor(p.id))}"></i><b>${esc(p.id)}</b><input type="text" data-k="nombre" value="${esc(p.nombre)}" aria-label="Nombre del circuito"></div>
          <div class="tp-g">
            <label>Fluido de prueba<input type="text" data-k="fluido" value="${esc(p.fluido)}" placeholder="a completar"></label>
            <label>Presión de prueba<input type="text" data-k="presion" value="${esc(p.presion)}" placeholder="a completar (kg/cm²)"></label>
            <label>Estado<select data-k="estado">${Object.keys(TPST).map(k => `<option value="${k}"${k === p.estado ? ' selected' : ''}>${TPST[k]}</option>`).join('')}</select></label>
            <label>Aprobado el<input type="text" data-k="fecha" value="${esc(p.fecha)}" placeholder="—"></label>
          </div>
          <label class="tp-n">Límites, bridas ciegas, venteos y drenajes<input type="text" data-k="notas" value="${esc(p.notas)}" placeholder="a completar"></label>
          <details><summary>${n} líneas · ver y mover</summary>${rowsOf(p.id) || '<div class="mto-empty">Sin líneas.</div>'}</details>
          <div class="row-btn"><button type="button" class="sm" data-act="show">Ver en 3D</button>${n ? '' : '<button type="button" class="sm" data-act="delTp">Borrar circuito</button>'}</div>
        </div>`;
      }).join('') + `<div class="tp" data-tp=""><div class="tp-h"><i style="background:#c9ced6"></i><b>Sin asignar</b></div>
          <details><summary>${TP_ITEMS.length - nAs} líneas</summary>${rowsOf('') || '<div class="mto-empty">Todas las líneas tienen circuito.</div>'}</details></div>`;
    }
    function tpRepaint() { if (colMode === 'tp') { paintAvance(false); paintAvance(true); } if (window.__requestRender) window.__requestRender(2); }
    function tpSet(pid, k, v) {
      const p = TP.packs.find(x => x.id === pid); if (!p) return;
      p[k] = v;
      if (k === 'estado') { p.fecha = v === 'ok' ? (p.fecha || hoy()) : ''; renderTP(); tpRepaint(); }
      tpSave();
    }
    $('tpList').addEventListener('change', e => {
      const t = e.target;
      if (t.dataset.asig !== undefined) {
        if (t.value) TP.asig[t.dataset.asig] = t.value; else delete TP.asig[t.dataset.asig];
        tpSave(); renderTP(); tpRepaint(); return;
      }
      const card = t.closest('.tp'); if (card && t.dataset.k) tpSet(card.dataset.tp, t.dataset.k, t.value);
    });
    $('tpList').addEventListener('click', e => {
      const b = e.target.closest('[data-fly]');
      if (b) { const it = items.get(b.dataset.fly); if (it) flyToObjs(it.meshes); return; }
      const card = e.target.closest('.tp'); if (!card) return;
      if (e.target.closest('[data-act="show"]')) {
        if (colMode !== 'tp') setColMode('tp');
        const ms = []; TP_ITEMS.forEach(it => { if (TP.asig[it.id] === card.dataset.tp) ms.push(...it.meshes); });
        if (ms.length) flyToObjs(ms);
      }
      if (e.target.closest('[data-act="delTp"]')) {
        TP.packs = TP.packs.filter(p => p.id !== card.dataset.tp); tpSave(); renderTP(); tpRepaint();
      }
    });
    $('tpAdd').addEventListener('click', () => {
      const n = TP.packs.reduce((m, p) => Math.max(m, parseInt(p.id.slice(3), 10) || 0), 0) + 1;
      TP.packs.push({ id: 'TP-' + String(n).padStart(2, '0'), nombre: 'Circuito nuevo', fluido: '', presion: '', estado: 'pen', fecha: '', notas: '' });
      tpSave(); renderTP();
    });
    $('tpConfirm').addEventListener('click', () => { TP.confirmada = hoy(); tpSave(); renderTP(); alertBox('Asignación de circuitos confirmada.'); });
    $('tpReset').addEventListener('click', () => {
      const keep = TP.packs; TP = tpDefault();
      TP.packs = TP.packs.map(p => Object.assign(p, (keep.find(k => k.id === p.id) || {}), { nombre: (keep.find(k => k.id === p.id) || p).nombre }));
      tpSave(); renderTP(); tpRepaint(); alertBox('Se volvió a la asignación propuesta por fluido (los datos de cada circuito se mantienen).');
    });

    /* ---- b) Torqueo de uniones bridadas ---- */
    const TQST = { sin: ['Sin marcar', 0x9aa3ad], pre: ['Presentada', 0xf0a020], tq: ['Torqueada', 0x2f7ed8], ver: ['Verificada', 0x1f9d55] };
    const TQ_KEYS = Object.keys(TQST);
    const FLDN2 = { 0.089: '½"', 0.099: '¾"', 0.108: '1"', 0.117: '1¼"', 0.127: '1½"', 0.152: '2"', 0.190: '3"', 0.229: '4"' };
    const DIA2 = { 0.0127: '½"', 0.0159: '⅝"' };
    const mmKey = p => [p.x, p.y, p.z].map(v => Math.round(v * 1000)).join(',');
    const JNT = ((window.__bolts && window.__bolts.list) || []).filter(j => j.p).map(j => {
      const it = j.m ? (meshItem.get(j.m) || itemOfObj(j.m)) : null;
      const itm = it && items.get(it);
      return {
        j, key: mmKey(j.p), item: it || '', itemName: itm ? itm.name : (j.layer === 'val' ? 'Brida de válvula / equipo' : 'Unión bridada'),
        area: itm ? itm.area : (j.p.x < 3.4 ? 'Ácido' : 'Soda'),
        dn: FLDN2[Object.keys(FLDN2).map(Number).find(k => Math.abs(k - j.od) < 0.002)] || '',
        bolts: `${j.n} esp. ${DIA2[j.d] || ''}`
      };
    }).sort((a, b) => (a.area === b.area ? 0 : a.area === 'Ácido' ? -1 : 1) || a.item.localeCompare(b.item, 'es', { numeric: true }) ||
      (b.j.p.y - a.j.p.y) || (a.j.p.z - b.j.p.z) || (a.j.p.x - b.j.p.x));
    JNT.forEach((J, i) => { J.id = 'J-' + String(i + 1).padStart(JNT.length > 99 ? 3 : 2, '0'); });
    let tqUser = store.get(TQ_KEY, {});
    {
      const exactKeys = new Set(JNT.map(J => J.key));
      let migrated = false;
      Object.keys(tqUser).forEach(k => {
        if (exactKeys.has(k)) return;
        const p = String(k).split(',').map(Number);
        if (p.length !== 3 || p.some(isNaN)) return;
        let best = null, bd = 11;
        JNT.forEach(x => {
          const q = x.key.split(',').map(Number);
          const d = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
          if (d < bd) { bd = d; best = x; }
        });
        if (best && !tqUser[best.key]) { tqUser[best.key] = tqUser[k]; delete tqUser[k]; migrated = true; }
      });
      if (migrated) store.set(TQ_KEY, tqUser);
    }
    const tqOf = J => tqUser[J.key] || 'sin';
    const tqMat = {};
    TQ_KEYS.forEach(k => { tqMat[k] = new THREE.MeshStandardMaterial({ color: TQST[k][1], metalness: 0.2, roughness: 0.45, emissive: TQST[k][1], emissiveIntensity: 0.25 }); });
    let tqG = null;
    function tqMarkers(show) {
      if (show && !tqG) {   // se crean recién la primera vez que se muestran (la escena base no cambia)
        tqG = new THREE.Group(); tqG.name = 'torqueo';
        JNT.forEach(J => {
          const r = J.j.od / 2 + 0.012;
          const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.007, 8, 32), tqMat[tqOf(J)]);
          m.position.copy(J.j.p); m.quaternion.setFromUnitVectors(new V(0, 0, 1), J.j.ax.clone().normalize());
          m.userData.joint = J.key;
          m.userData.info = { t: `Unión bridada ${J.id}`, tag: J.id, area: J.area, dn: J.dn, d: `${J.itemName} · brida ${J.dn} · ${J.bolts}. Estado de torqueo: ${TQST[tqOf(J)][0]}.` };
          J.mesh = m; tqG.add(m);
        });
        scene.add(tqG);
      }
      if (tqG) tqG.visible = !!show;
      if (window.__requestRender) window.__requestRender(2);
    }
    function tqSet(key, k) {
      if (!TQST[k]) return;
      if (k === 'sin') delete tqUser[key]; else tqUser[key] = k;
      store.set(TQ_KEY, tqUser);
      const J = JNT.find(x => x.key === key);
      if (J && J.mesh) {
        const isSel = selTop && selTop.obj === J.mesh;
        if (isSel) clearSelection();
        J.mesh.material = tqMat[k];
        J.mesh.userData.info.d = J.mesh.userData.info.d.replace(/Estado de torqueo: .*$/, `Estado de torqueo: ${TQST[k][0]}.`);
        if (isSel) selectObject(J.mesh, J.mesh.userData.info, J.j.p);
      }
      renderTQ();
    }
    function renderTQ() {
      const box = $('tqList'); if (!box) return;
      const fa = $('tqArea').value, fe = $('tqEstado').value;
      const L = JNT.filter(J => (fa === 'all' || J.area === fa) && (fe === 'all' || (fe === 'no' ? tqOf(J) !== 'ver' : tqOf(J) === fe)));
      const cnt = {}; TQ_KEYS.forEach(k => { cnt[k] = 0; }); JNT.forEach(J => cnt[tqOf(J)]++);
      $('tqSum').innerHTML = TQ_KEYS.map(k => `<span><i style="background:${hex(TQST[k][1])}"></i>${TQST[k][0]} <b>${cnt[k]}</b></span>`).join('') + ` <span>de ${JNT.length} uniones</span>`;
      let html = '', g = null;
      L.forEach(J => {
        const gk = J.area + '|' + J.item;
        if (gk !== g) {
          g = gk;
          html += `<div class="av-g tq-g"><span>${esc(J.area)} · ${esc(J.itemName)}</span><select data-all="${esc(gk)}" aria-label="Marcar toda la línea"><option value="">Toda la línea…</option>${TQ_KEYS.map(k => `<option value="${k}">${TQST[k][0]}</option>`).join('')}</select></div>`;
        }
        const st = tqOf(J);
        html += `<div class="av-row"><span class="av-dot" style="background:${hex(TQST[st][1])}"></span><button type="button" class="av-name" data-j="${J.key}" title="Ver en 3D"><b>${J.id}</b> · brida ${esc(J.dn)} · ${esc(J.bolts)}</button>` +
          `<select data-j="${J.key}" aria-label="Torqueo ${J.id}">${TQ_KEYS.map(k => `<option value="${k}"${k === st ? ' selected' : ''}>${TQST[k][0]}</option>`).join('')}</select></div>`;
      });
      box.innerHTML = html || '<div class="mto-empty">Ninguna unión con este filtro.</div>';
    }
    $('tqList').addEventListener('change', e => {
      const s = e.target;
      if (s.dataset.all !== undefined && s.value) {
        const [a, it] = s.dataset.all.split('|');
        JNT.filter(J => J.area === a && J.item === it).forEach(J => { if (s.value === 'sin') delete tqUser[J.key]; else tqUser[J.key] = s.value; if (J.mesh) J.mesh.material = tqMat[tqOf(J)]; });
        store.set(TQ_KEY, tqUser); renderTQ(); if (window.__requestRender) window.__requestRender(2); return;
      }
      if (s.dataset.j) tqSet(s.dataset.j, s.value);
    });
    $('tqList').addEventListener('click', e => {
      const b = e.target.closest('button[data-j]'); if (!b) return;
      const J = JNT.find(x => x.key === b.dataset.j); if (!J) return;
      tqMarkers(true);
      flyToObjs([J.mesh]);
    });
    $('tqArea').addEventListener('change', renderTQ);
    $('tqEstado').addEventListener('change', renderTQ);

    /* ---- c) Lazos de instrumentos (loop check) ---- */
    const LZT = [
      [/^FV[-_]/, 'FV', 'Válvula reguladora'], [/^FT[-_]/, 'FT', 'Caudalímetro'], [/^CV[-_]/, 'CV', 'Válvula automática'],
      [/^PI[-_]/, 'PI', 'Manómetro'], [/^(CT|AT|QT)[-_]/, 'CT', 'Celda de concentración'], [/^(LT[-_]|OBRA-LT-)/, 'LT', 'Radar de nivel'],
      [/^(TE|TT)[-_]|^OBRA-TE-J-/, 'TE', 'Sensor de temperatura'], [/^(LSLL[-_]|OBRA-LSLL-)/, 'LSLL', 'Nivel muy bajo'],
      [/^P-\d+[A-Z]?$/, 'Bomba', 'Bomba dosificadora']
    ];
    const LZ = [];
    {
      const seen = new Map();
      scene.traverse(o => {
        const i = o.userData && o.userData.info; if (!i || !i.tag) return;
        const t = LZT.find(x => x[0].test(i.tag)); if (!t) return;
        if (!seen.has(i.tag)) { const z = { tag: i.tag, tipo: t[1], name: i.t || t[2], area: areaKey(i.area), objs: [] }; seen.set(i.tag, z); LZ.push(z); }
        const z = seen.get(i.tag);
        if (!z.objs.some(p => { let q = o; while (q) { if (q === p) return true; q = q.parent; } return false; })) z.objs.push(o);
      });
      LZ.forEach(z => { z.item = itemOfObj(z.objs[0]) || ''; });
      const ord = LZT.map(x => x[1]);
      LZ.sort((a, b) => (a.area === b.area ? 0 : a.area === 'Ácido' ? -1 : 1) || ord.indexOf(a.tipo) - ord.indexOf(b.tipo) || a.tag.localeCompare(b.tag, 'es', { numeric: true }));
    }
    const LZF = {
      mon: { n: 'Montaje', o: { pen: 'Pendiente', mon: 'Montado' } },
      cab: { n: 'Cableado (empresa eléctrica)', o: { pen: 'Pendiente', ok: 'Hecho', na: 'No lleva' } },
      pf: { n: 'Prueba funcional', o: { pen: 'Pendiente', ok: 'OK', obs: 'Con observación' } }
    };
    let lzUser = store.get(LZ_KEY, {});
    // valor inicial: el montaje sale del avance del elemento que lo contiene (marcado «según avance»); el manómetro no se cablea
    const lzDef = (z, k) => k === 'mon' ? (z.item && stateOf(z.item) === 'mon' ? 'mon' : 'pen') : k === 'cab' && z.tipo === 'PI' ? 'na' : 'pen';
    const lzOf = (z, k) => (lzUser[z.tag] && lzUser[z.tag][k]) || lzDef(z, k);
    const lzDone = z => lzOf(z, 'mon') === 'mon' && (lzOf(z, 'cab') === 'ok' || lzOf(z, 'cab') === 'na') && lzOf(z, 'pf') === 'ok';
    function renderLZ() {
      const box = $('lzList'); if (!box) return;
      const ft = $('lzTipo').value, solo = $('lzPend').checked;
      const L = LZ.filter(z => (ft === 'all' || z.tipo === ft) && (!solo || !lzDone(z)));
      $('lzSum').textContent = `${LZ.filter(lzDone).length} de ${LZ.length} lazos completos (montado, cableado y prueba OK)`;
      let html = '', a = null;
      L.forEach(z => {
        if (z.area !== a) { a = z.area; html += `<div class="av-g">${esc(a)}</div>`; }
        const u = lzUser[z.tag] || {};
        html += `<div class="lz${lzDone(z) ? ' done' : ''}"><button type="button" class="av-name" data-lz="${esc(z.tag)}" title="Ver en 3D"><b>${esc(z.tag)}</b> · ${esc(z.name)}</button><div class="lz-g">` +
          Object.keys(LZF).map(k => `<label>${LZF[k].n}${k === 'mon' && !u.mon ? ' <em>(según avance)</em>' : ''}<select data-lz="${esc(z.tag)}" data-k="${k}">${Object.keys(LZF[k].o).map(v => `<option value="${v}"${v === lzOf(z, k) ? ' selected' : ''}>${LZF[k].o[v]}</option>`).join('')}</select></label>`).join('') +
          `</div></div>`;
      });
      box.innerHTML = html || '<div class="mto-empty">Ningún instrumento con este filtro.</div>';
    }
    {
      const tipos = [...new Set(LZ.map(z => z.tipo))];
      $('lzTipo').innerHTML = '<option value="all">Todos</option>' + tipos.map(t => `<option value="${t}">${t === 'Bomba' ? 'Bombas' : t}</option>`).join('');
    }
    function lzSet(tag, k, v) {
      const z = LZ.find(x => x.tag === tag); if (!z) return;
      const u = lzUser[tag] || (lzUser[tag] = {});
      u[k] = v;
      store.set(LZ_KEY, lzUser); renderLZ();
    }
    $('lzList').addEventListener('change', e => { const s = e.target.closest('select'); if (s) lzSet(s.dataset.lz, s.dataset.k, s.value); });
    $('lzList').addEventListener('click', e => {
      const b = e.target.closest('button[data-lz]'); if (!b) return;
      const z = LZ.find(x => x.tag === b.dataset.lz); if (z) flyToObjs(z.objs);
    });
    $('lzTipo').addEventListener('change', renderLZ);
    $('lzPend').addEventListener('change', renderLZ);

    /* ---- Sub-pestañas de Pruebas y cambio de color al entrar/salir ---- */
    let prbSub = 'tp', colBefore = null;
    function setPrbSub(k) {
      prbSub = k;
      document.querySelectorAll('#prbSub button').forEach(b => b.classList.toggle('on', b.dataset.s === k));
      ['tp', 'tq', 'lz'].forEach(x => { const p = $('prb-' + x); if (p) p.hidden = x !== k; });
      if (curTab !== 'prb') return;
      if (k === 'tp') { if (colMode !== 'tp') { colBefore = colBefore || colMode; setColMode('tp'); } renderTP(); }
      else if (colMode === 'tp' && colBefore) { setColMode(colBefore); colBefore = null; }
      tqMarkers(k === 'tq' || ($('tqKeep') && $('tqKeep').checked));
      if (k === 'tq') renderTQ();
      if (k === 'lz') renderLZ();
    }
    document.querySelectorAll('#prbSub button').forEach(b => b.addEventListener('click', () => setPrbSub(b.dataset.s)));
    if ($('tqKeep')) $('tqKeep').addEventListener('change', () => tqMarkers(prbSub === 'tq' && curTab === 'prb' || $('tqKeep').checked));
    function comisTab(t) {
      if (typeof prbSub === 'undefined') return;
      if (t === 'prb') { setPrbSub(prbSub); renderStoreBox(); return; }
      if (colMode === 'tp' && colBefore) { setColMode(colBefore); colBefore = null; }
      tqMarkers(!!($('tqKeep') && $('tqKeep').checked));
    }
    function renderStoreBox() { document.querySelectorAll('.ctl-store').forEach(el => { el.textContent = storageStatusText(); el.classList.toggle('bad', !STORE.ok); }); }

    // estado de comisionado para el archivo de obra JSON
    function comisExport() {
      return {
        circuitos: TP.packs.map(p => Object.assign({}, p, { lineas: TP_ITEMS.filter(it => TP.asig[it.id] === p.id).map(it => it.id) })),
        asignacion: TP.confirmada ? `confirmada el ${TP.confirmada}` : 'propuesta por fluido, sin confirmar',
        sin_asignar: TP_ITEMS.filter(it => !TP.asig[it.id]).map(it => it.id),
        torqueo: JNT.map(J => ({ id: J.id, estado: TQST[tqOf(J)][0], elemento: J.itemName, brida: J.dn, esparragos: J.bolts, pos_mm: J.key })),
        lazos: LZ.map(z => ({ tag: z.tag, tipo: z.tipo, elemento: z.name, area: z.area, montaje: LZF.mon.o[lzOf(z, 'mon')], cableado: LZF.cab.o[lzOf(z, 'cab')], prueba: LZF.pf.o[lzOf(z, 'pf')] }))
      };
    }
    function comisImport(c) {
      if (!c || typeof c !== 'object') return 0;
      let n = 0;
      if (Array.isArray(c.circuitos)) {
        TP.packs = c.circuitos.filter(p => p && p.id).map(p => ({ id: p.id, nombre: p.nombre || p.id, fluido: p.fluido || '', presion: p.presion || '', estado: TPST[p.estado] ? p.estado : 'pen', fecha: p.fecha || '', notas: p.notas || '' }));
        TP.asig = {};
        c.circuitos.forEach(p => (p.lineas || []).forEach(id => { if (items.has(id)) TP.asig[id] = p.id; }));
        TP.confirmada = /^confirmada el (.+)$/.exec(c.asignacion || '') ? RegExp.$1 : '';
        tpSave(); n += TP.packs.length;
      }
      if (Array.isArray(c.torqueo)) {
        const byName = n2 => TQ_KEYS.find(k => TQST[k][0].toLowerCase() === String(n2 || '').toLowerCase()) || 'sin';
        tqUser = {};
        c.torqueo.forEach(t => {
          if (!t || !t.pos_mm) return;
          let J = JNT.find(x => x.key === t.pos_mm);
          if (!J) {   // si la unión se movió unos milímetros, se busca la más cercana (hasta 10 mm)
            const p = String(t.pos_mm).split(',').map(Number);
            let best = null, bd = 11;
            JNT.forEach(x => { const q = x.key.split(',').map(Number); const d = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); if (d < bd) { bd = d; best = x; } });
            J = best;
          }
          const k = byName(t.estado);
          if (J && k !== 'sin') { tqUser[J.key] = k; n++; }
        });
        store.set(TQ_KEY, tqUser);
        JNT.forEach(J => { if (J.mesh) J.mesh.material = tqMat[tqOf(J)]; });
      }
      if (Array.isArray(c.lazos)) {
        lzUser = {};
        c.lazos.forEach(z => {
          const Z = z && LZ.find(x => x.tag === z.tag); if (!Z) return;
          const back = (k, txt) => Object.keys(LZF[k].o).find(v => LZF[k].o[v] === txt);
          const u = {};
          [['mon', 'montaje'], ['cab', 'cableado'], ['pf', 'prueba']].forEach(([k, f]) => { const v = back(k, z[f]); if (v && v !== lzDef(Z, k)) u[k] = v; });
          if (Object.keys(u).length) lzUser[Z.tag] = u;
          n++;
        });
        store.set(LZ_KEY, lzUser);
      }
      renderTP(); renderTQ(); renderLZ(); tpRepaint();
      return n;
    }
    // inspector: estado de torqueo al tocar una unión, y lazo al tocar un instrumento
    function comisInspector(box, top, inf) {
      if (top && top.userData && top.userData.joint) {
        const J = JNT.find(x => x.key === top.userData.joint); if (!J) return;
        const w = document.createElement('div'); w.className = 'i-row';
        w.innerHTML = `<span>Torqueo</span><select aria-label="Torqueo ${J.id}">${TQ_KEYS.map(k => `<option value="${k}"${k === tqOf(J) ? ' selected' : ''}>${TQST[k][0]}</option>`).join('')}</select>`;
        box.appendChild(w);
        w.querySelector('select').addEventListener('change', e => tqSet(J.key, e.target.value));
        return;
      }
      const z = inf && inf.tag && LZ.find(x => x.tag === inf.tag); if (!z) return;
      const w = document.createElement('div'); w.className = 'i-row';
      w.innerHTML = `<span>Prueba de lazo</span><select aria-label="Prueba funcional ${esc(z.tag)}">${Object.keys(LZF.pf.o).map(v => `<option value="${v}"${v === lzOf(z, 'pf') ? ' selected' : ''}>${LZF.pf.o[v]}</option>`).join('')}</select>`;
      box.appendChild(w);
      w.querySelector('select').addEventListener('change', e => lzSet(z.tag, 'pf', e.target.value));
    }
    // Exportaciones CSV y ficha imprimible de Comisionado (Circuitos, Torqueo y Lazos)
    const csvCell = s => `"${String(s == null ? '' : s).replace(/"/g, '""')}"`;
    const csvBuild = (title, head, rows) => '\ufeff' + [
      [title].map(csvCell).join(';'),
      head.map(csvCell).join(';')
    ].concat(rows.map(r => r.map(csvCell).join(';'))).join('\r\n');

    function tpCSV() {
      const rows = TP.packs.map(p => {
        const lns = TP_ITEMS.filter(it => TP.asig[it.id] === p.id).map(it => it.id);
        return [p.id, p.nombre, p.fluido, p.presion, TPST[p.estado] || p.estado, p.fecha, lns.length, lns.join(', '), p.notas];
      });
      return csvBuild(
        `Circuitos de prueba · ${META.proyecto || ''} · ${META.planta || ''} · ${hoy()}`,
        ['Circuito', 'Nombre', 'Fluido de prueba', 'Presión', 'Estado', 'Aprobado el', 'Cant. líneas', 'Líneas', 'Límites / Notas'],
        rows
      );
    }
    function tqCSV() {
      const rows = JNT.map(J => [J.id, J.area, J.itemName, J.dn, J.bolts, TQST[tqOf(J)][0], J.key]);
      return csvBuild(
        `Torqueo de uniones bridadas · ${META.proyecto || ''} · ${META.planta || ''} · ${hoy()}`,
        ['ID', 'Área', 'Elemento / Línea', 'Brida DN', 'Bulonería', 'Estado', 'Posición (mm)'],
        rows
      );
    }
    function lzCSV() {
      const rows = LZ.map(z => [
        z.tag, z.tipo, z.name, z.area,
        LZF.mon.o[lzOf(z, 'mon')], LZF.cab.o[lzOf(z, 'cab')], LZF.pf.o[lzOf(z, 'pf')],
        lzDone(z) ? 'Completo' : 'Pendiente'
      ]);
      return csvBuild(
        `Prueba de lazos (Loop Check) · ${META.proyecto || ''} · ${META.planta || ''} · ${hoy()}`,
        ['Tag', 'Tipo', 'Elemento', 'Área', 'Montaje', 'Cableado (emp. eléctrica)', 'Prueba funcional', 'Estado lazo'],
        rows
      );
    }
    function printComisReport() {
      const w = window.open('', '_blank', 'width=960,height=780');
      if (!w) { alertBox('El navegador bloqueó la ventana emergente de impresión.'); return; }
      const tpRows = TP.packs.map(p => {
        const lns = TP_ITEMS.filter(it => TP.asig[it.id] === p.id).map(it => it.id).join(', ') || '—';
        return `<tr><td><b>${esc(p.id)}</b></td><td>${esc(p.nombre)}</td><td>${esc(p.fluido || '—')}</td><td>${esc(p.presion || '—')}</td><td>${esc(TPST[p.estado] || p.estado)}</td><td>${esc(p.fecha || '—')}</td><td>${esc(lns)}</td><td>${esc(p.notas || '—')}</td></tr>`;
      }).join('');
      const tqCnt = {}; TQ_KEYS.forEach(k => { tqCnt[k] = 0; }); JNT.forEach(J => tqCnt[tqOf(J)]++);
      const tqRows = JNT.map(J => `<tr><td><b>${esc(J.id)}</b></td><td>${esc(J.area)}</td><td>${esc(J.itemName)}</td><td>${esc(J.dn)}</td><td>${esc(J.bolts)}</td><td>${esc(TQST[tqOf(J)][0])}</td></tr>`).join('');
      const lzRows = LZ.map(z => `<tr><td><b>${esc(z.tag)}</b></td><td>${esc(z.tipo)}</td><td>${esc(z.name)}</td><td>${esc(z.area)}</td><td>${esc(LZF.mon.o[lzOf(z, 'mon')])}</td><td>${esc(LZF.cab.o[lzOf(z, 'cab')])}</td><td>${esc(LZF.pf.o[lzOf(z, 'pf')])}</td></tr>`).join('');
      const doc = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Dossier Comisionado · ${esc(META.proyecto || '')}</title>
<style>
  body{font:12px/1.4 'Segoe UI',Arial,sans-serif;color:#111;margin:20px}
  h1{font-size:16px;margin:0 0 4px}
  .meta{color:#444;margin-bottom:14px;font-size:11px;border-bottom:2px solid #111;padding-bottom:8px}
  h2{font-size:13px;margin:18px 0 6px;border-bottom:1px solid #bbb;padding-bottom:3px}
  table{width:100%;border-collapse:collapse;font-size:11px;margin-bottom:10px}
  th,td{border:1px solid #cbd5e1;padding:4px 6px;text-align:left;vertical-align:top}
  th{background:#f1f5f9;font-weight:600}
  .sum{font-size:11px;margin:4px 0 8px;color:#334155}
  .noprint{margin-bottom:12px}
  @media print{.noprint{display:none} body{margin:10mm} h2{page-break-after:avoid}}
</style></head><body>
<div class="noprint"><button onclick="window.print()">Imprimir / Guardar PDF</button></div>
<h1>Dossier de Precomisionado y Pruebas · ${esc(META.proyecto || '')}</h1>
<div class="meta">${esc(META.planta || '')} · Fecha: ${esc(hoy())} · Avance general: ${esc($('avPct') ? $('avPct').textContent : '-')} · Maqueta ${esc(META.version || '')} · ${esc(META.responsable || '')}</div>
<h2>1. Circuitos de prueba hidráulica (Test Packs)</h2>
<div class="sum">Asignación: ${TP.confirmada ? 'confirmada el ' + esc(TP.confirmada) : 'propuesta por fluido (pendiente de confirmar)'}</div>
<table><thead><tr><th>ID</th><th>Circuito</th><th>Fluido</th><th>Presión</th><th>Estado</th><th>Aprobado</th><th>Líneas</th><th>Notas / Límites</th></tr></thead><tbody>${tpRows}</tbody></table>
<h2>2. Prueba de lazos (Loop Check)</h2>
<div class="sum">${LZ.filter(lzDone).length} de ${LZ.length} lazos completos.</div>
<table><thead><tr><th>Tag</th><th>Tipo</th><th>Elemento</th><th>Área</th><th>Montaje</th><th>Cableado (Eléc.)</th><th>Prueba funcional</th></tr></thead><tbody>${lzRows}</tbody></table>
<h2>3. Torqueo de uniones bridadas (${JNT.length} uniones)</h2>
<div class="sum">${TQ_KEYS.map(k => `${TQST[k][0]}: ${tqCnt[k]}`).join(' · ')}</div>
<table><thead><tr><th>ID</th><th>Área</th><th>Elemento / Línea</th><th>DN</th><th>Bulonería</th><th>Estado</th></tr></thead><tbody>${tqRows}</tbody></table>
</body></html>`;
      w.document.open(); w.document.write(doc); w.document.close();
      w.focus();
    }
    if ($('tpCsv')) $('tpCsv').addEventListener('click', () => download(`Circuitos-Prueba-skids-AES-${isoHoy()}.csv`, tpCSV(), 'text/csv;charset=utf-8'));
    if ($('tqCsv')) $('tqCsv').addEventListener('click', () => download(`Torqueo-Bridas-skids-AES-${isoHoy()}.csv`, tqCSV(), 'text/csv;charset=utf-8'));
    if ($('lzCsv')) $('lzCsv').addEventListener('click', () => download(`Lazos-LoopCheck-skids-AES-${isoHoy()}.csv`, lzCSV(), 'text/csv;charset=utf-8'));
    if ($('prbPrint')) $('prbPrint').addEventListener('click', printComisReport);

    renderTP(); renderTQ(); renderLZ();
    const sc0 = document.getElementById('saveChip');
    if (sc0) sc0.addEventListener('click', () => exportEstado());
    // si no se puede guardar y quedaron cambios sin bajar, el navegador pregunta antes de cerrar la página
    window.addEventListener('beforeunload', e => { if (STORE.dirty && (!STORE.ok || AS_FILE)) { e.preventDefault(); e.returnValue = ''; } });
    renderStoreBox(); saveChip();
    if (!STORE.ok) setTimeout(() => alertBox('Este navegador no deja guardar: al terminar, bajá el estado de obra en JSON.'), 400);

    /* =================== 5. MODO AS-BUILT, LEYENDA PNG Y PREVISUALIZADOR PCF =================== */
    const AB_ST = {
      ok:  { n: 'Confirmado / PCF', c: 0x1f9d55, op: 1 },
      est: { n: 'Estimado / a confirmar', c: 0xf0a020, op: 1 },
      pen: { n: 'Pendiente de montaje', c: 0x22c3d6, op: 0.35 }
    };
    const abMat = {};
    Object.keys(AB_ST).forEach(k => {
      abMat[k] = new THREE.MeshStandardMaterial({ color: AB_ST[k].c, metalness: 0.05, roughness: 0.62, transparent: AB_ST[k].op < 1, opacity: AB_ST[k].op, depthWrite: AB_ST[k].op >= 1 });
    });
    const spoolTagSet = new Set((CTL.SPOOL_USE || []).map(u => u.tag || titleTag[u.t] || '').filter(Boolean));
    const EST_RE = /estimad|a confirmar|aproximad|deducid|verificar/i;
    const abCache = {};
    function abStateOf(id) {
      if (stateOf(id) === 'pen' || /^PEND-/.test(id)) return 'pen';
      if (abCache[id]) return abCache[id];
      if (/^(SK[AS]-L|TK-|BASE-|SKID-)/.test(id) || spoolTagSet.has(id)) return (abCache[id] = 'ok');
      const it = items.get(id);
      let isEst = false;
      if (it) {
        for (let i = 0; i < it.meshes.length; i++) {
          let p = it.meshes[i];
          while (p && p !== scene) {
            const inf = p.userData && p.userData.info;
            if (inf && (EST_RE.test(inf.d || '') || EST_RE.test(inf.t || ''))) { isEst = true; break; }
            p = p.parent;
          }
          if (isEst) break;
        }
      }
      return (abCache[id] = isEst ? 'est' : 'ok');
    }
    function abMatOf(id) { return abMat[abStateOf(id)]; }

    function pngLegend() {
      if (colMode === 'av') {
        const cnt = { mon: 0, pre: 0, pen: 0, ter: 0, sr: 0 };
        itemList.forEach(it => cnt[stateOf(it.id)]++);
        return {
          title: 'Avance de obra',
          items: ST_KEYS.filter(k => cnt[k]).map(k => ({ color: hex(ST[k].c), label: `${ST[k].n}: ${cnt[k]}` }))
        };
      }
      if (colMode === 'tp') {
        return {
          title: 'Circuitos de prueba',
          items: TP.packs.map(p => {
            const n = TP_ITEMS.filter(it => TP.asig[it.id] === p.id).length;
            return { color: hex(tpColor(p.id)), label: `${p.id} · ${p.nombre.slice(0, 32)} (${n})` };
          })
        };
      }
      if (colMode === 'ab') {
        const cnt = { ok: 0, est: 0, pen: 0 };
        itemList.forEach(it => cnt[abStateOf(it.id)]++);
        return {
          title: 'Verificación As-Built',
          items: Object.keys(AB_ST).filter(k => cnt[k]).map(k => ({ color: hex(AB_ST[k].c), label: `${AB_ST[k].n}: ${cnt[k]}` }))
        };
      }
      if (tqG && tqG.visible) {
        const cnt = {}; TQ_KEYS.forEach(k => { cnt[k] = 0; }); JNT.forEach(J => cnt[tqOf(J)]++);
        return {
          title: 'Torqueo de bridas',
          items: TQ_KEYS.filter(k => cnt[k]).map(k => ({ color: hex(TQST[k][1]), label: `${TQST[k][0]}: ${cnt[k]}` }))
        };
      }
      return null;
    }

    /* ---- Previsualizador drag & drop de archivos .pcf en 3D ---- */
    const pcfDrop = $('pcfDrop'), pcfPrevStatus = $('pcfPrevStatus'), pcfPrevCtrls = $('pcfPrevCtrls');
    let pcfPrevGroup = null, pcfRotStep = 0;
    const PCF_MAT = new THREE.MeshStandardMaterial({ color: 0xd946ef, metalness: 0.2, roughness: 0.4, emissive: 0x581c87, emissiveIntensity: 0.25 });
    const PCF_UP = new V(0, 1, 0);
    const PCF_OD = CTL.SP_OD || { 0.5: 0.0213, 0.75: 0.0267, 1: 0.0334, 1.25: 0.0422, 1.5: 0.0483, 2: 0.0603, 3: 0.0889, 4: 0.1143 };
    const PCF_FL = { 0.5: 0.089, 0.75: 0.099, 1: 0.108, 1.25: 0.117, 1.5: 0.127, 2: 0.152, 3: 0.190, 4: 0.229 };

    function clearPcfPreview() {
      if (pcfPrevGroup) {
        pcfPrevGroup.traverse(m => { if (m.isMesh && m.geometry) m.geometry.dispose(); });
        scene.remove(pcfPrevGroup);
        pcfPrevGroup = null;
      }
      if (pcfPrevCtrls) pcfPrevCtrls.hidden = true;
      if (pcfPrevStatus) pcfPrevStatus.textContent = '';
      if (window.__requestRender) window.__requestRender(2);
    }
    function applyPcfTransform() {
      if (!pcfPrevGroup) return;
      const ox = (parseFloat($('pcfOx').value) || 0) / 1000;
      const oy = (parseFloat($('pcfOy').value) || 0) / 1000;
      const oz = (parseFloat($('pcfOz').value) || 0) / 1000;
      pcfPrevGroup.position.set(ox, oy, oz);
      pcfPrevGroup.rotation.set(0, pcfRotStep * Math.PI / 2, 0);
      if (window.__requestRender) window.__requestRender(2);
    }
    function loadPcfPreview(name, text) {
      clearPcfPreview();
      // Mismo lector que la prueba de ida y vuelta (src/js/pcf-export.js) y que scripts/import_pcf.py
      const parsed = window.MaquetaPCF.parse(text), comps = parsed.comps;
      const skipped = Object.keys(parsed.skipped).map(k => `${parsed.skipped[k]} ${k}`).join(', ');
      if (!comps.length) { alertBox(`No se encontraron componentes válidos en el archivo .pcf.${skipped ? ` Piezas no reconocidas: ${skipped}.` : ''}`); return; }
      // Centrar en el primer punto del PCF para ubicarlo fácil con los controles X/Y/Z (una OLET no tiene extremos: usa su centro)
      const p0 = comps[0].e[0] || comps[0].c;
      const P = a => new V((a[0] - p0[0]) / 1000, (a[2] - p0[2]) / 1000, -(a[1] - p0[1]) / 1000);
      const grp = new THREE.Group();
      grp.name = 'pcfPreview';
      const addCyl = (a, b, r1, r2, desc, isPipe = false) => {
        const d = new V().subVectors(b, a), L = d.length();
        if (L < 1e-4) return;
        const m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, L, 18), PCF_MAT);
        if (isPipe) m.userData.pipeLen = L;
        m.position.copy(a).addScaledVector(d, 0.5);
        m.quaternion.setFromUnitVectors(PCF_UP, d.normalize());
        m.userData.info = { t: `Preview PCF · ${name}`, d: desc || 'Componente PCF en previsualización' };
        grp.add(m);
      };
      const odOf = dn => PCF_OD[dn] || dn * 0.0254 * 1.15;
      comps.forEach(c => {
        if (c.t === 'OLET') {
          // Sin extremos: cuerpo desde el centro (sobre el caño principal) hasta la boca de la derivación
          const bn = c.b[3] || 0.5;
          addCyl(P(c.c), P(c.b), odOf(bn) * 0.75, odOf(bn) * 0.75, c.desc || 'Olet PCF');
          return;
        }
        const dn = c.e[0][3] || 2;
        const od = odOf(dn);
        const a = P(c.e[0]), b = c.e[1] ? P(c.e[1]) : a;
        if (c.t === 'FLANGE') {
          const d = a.clone().sub(b), L = Math.max(d.length(), 0.02);
          addCyl(b, b.clone().addScaledVector(d.length() > 1e-4 ? d.normalize() : PCF_UP, L), (PCF_FL[dn] || od * 2.5) / 2, (PCF_FL[dn] || od * 2.5) / 2, c.desc || 'Brida PCF');
        } else if (/^REDUCER/.test(c.t) && c.e.length >= 2) {
          const od2 = PCF_OD[c.e[1][3]] || (c.e[1][3] || dn) * 0.0254 * 1.15;
          addCyl(a, b, od / 2, od2 / 2, c.desc || 'Reducción PCF');
        } else if (c.t === 'ELBOW' && c.c) {
          const C = P(c.c);
          addCyl(a, C, od / 2, od / 2, c.desc || 'Codo PCF');
          addCyl(C, b, od / 2, od / 2, c.desc || 'Codo PCF');
        } else if (c.t === 'TEE' && c.c && c.b) {
          addCyl(a, b, od * 0.65, od * 0.65, c.desc || 'Tee PCF');
          addCyl(P(c.c), P(c.b), od * 0.65, od * 0.65, c.desc || 'Tee PCF');
        } else if (c.t === 'VALVE') {
          addCyl(a, b, od * 0.9, od * 0.9, c.desc || 'Válvula PCF');
        } else if (c.t === 'UNION') {
          addCyl(a, b, od * 0.8, od * 0.8, c.desc || 'Unión doble PCF');
        } else if (c.t === 'COUPLING') {
          addCyl(a, b, od * 0.66, od * 0.66, c.desc || 'Cupla PCF');
        } else if (c.t === 'CAP' || c.t === 'PLUG') {
          addCyl(a, b, od * 0.62, od * 0.62, c.desc || (c.t === 'CAP' ? 'Casquete PCF' : 'Tapón PCF'));
        } else if (c.e.length >= 2) {
          addCyl(a, b, od / 2, od / 2, c.desc || (c.t === 'PIPE' ? 'Caño PCF' : `${c.t} PCF`), c.t === 'PIPE');
        }
      });
      pcfPrevGroup = grp;
      pcfRotStep = 0;
      scene.add(pcfPrevGroup);
      applyPcfTransform();
      if (pcfPrevCtrls) pcfPrevCtrls.hidden = false;
      if (pcfPrevStatus) pcfPrevStatus.textContent = `Cargado: ${name} (${comps.length} piezas en magenta). Ajustá X/Y/Z o rotá para verificar.${skipped ? ` Quedaron afuera, sin reconocer: ${skipped}.` : ''}`;
      flyToObjs([pcfPrevGroup]);
    }
    if (pcfDrop) {
      const readPcfFile = f => {
        if (!f) return;
        const r = new FileReader();
        r.onload = () => loadPcfPreview(f.name, String(r.result || ''));
        r.readAsText(f);
      };
      pcfDrop.addEventListener('click', () => {
        const inp = document.createElement('input');
        inp.type = 'file'; inp.accept = '.pcf,.txt';
        inp.onchange = () => readPcfFile(inp.files && inp.files[0]);
        inp.click();
      });
      pcfDrop.addEventListener('dragover', e => { e.preventDefault(); pcfDrop.style.borderColor = 'var(--acc)'; });
      pcfDrop.addEventListener('dragleave', () => { pcfDrop.style.borderColor = 'var(--line)'; });
      pcfDrop.addEventListener('drop', e => {
        e.preventDefault(); pcfDrop.style.borderColor = 'var(--line)';
        readPcfFile(e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]);
      });
      ['pcfOx', 'pcfOy', 'pcfOz'].forEach(id => { if ($(id)) $(id).addEventListener('input', applyPcfTransform); });
      if ($('pcfRotY')) $('pcfRotY').addEventListener('click', () => { pcfRotStep = (pcfRotStep + 1) % 4; applyPcfTransform(); });
      if ($('pcfFit')) $('pcfFit').addEventListener('click', () => { if (pcfPrevGroup) flyToObjs([pcfPrevGroup]); });
      if ($('pcfClear')) $('pcfClear').addEventListener('click', clearPcfPreview);
    }

    renderPunch();
    setTab('capas');
    const avStates = ST_KEYS.map(k => ({ k, n: ST[k].n, c: '#' + ST[k].c.toString(16).padStart(6, '0') }));
    window.__ctlUI = { items: itemList, PUNCH, pins, buildMTO, setColMode, setTab, stateOf, setState, avStates, exportEstado, importEstado, mtoRows, mtoCSV, itemOfObj, TP: () => TP, JNT, LZ, comisExport, comisImport, setPrbSub, STORE, tqSet, lzSet, tpMatOf, abStateOf, pngLegend };
    document.querySelectorAll('#ctlSaved, .ctl-saved').forEach(el => { el.textContent = storageStatusText(); el.classList.toggle('bad', !STORE.ok); });
  })();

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
      const hdr = document.querySelector('header'), sideR = sideEl && sideEl.open ? sideEl.getBoundingClientRect() : null;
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
      const cam = getActiveCam();
      const d = p.distanceTo(c), visH = 2 * d * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2), visW = visH * cam.aspect;
      const fwd = c.clone().sub(p).normalize(), right = new V().crossVectors(fwd, new V(0, 1, 0)).normalize();
      const up = new V().crossVectors(right, fwd);
      const dx = (A.left + A.right) / 2 - vw / 2, dy = (A.top + A.bottom) / 2 - vh / 2;   // px desde el centro de la pantalla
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
    function close() {
      if (dlg.hidden) return;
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
    btn.addEventListener('click', () => { if (dlg.hidden) open(); else close(); });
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
      open, close, isOpen: () => !dlg.hidden, toggle, select, setLine, lineOf, refresh, setFilter, addConnected,
      filter: () => avf, connections: () => conn(), neighbors: id => [...neighbors(id)].map(([k, n]) => ({ id: k, n })),
      selection: () => IDS.filter(id => sel.has(id)), current: () => focus, lastSet: () => lastSet,
      lastExport: () => { const it = lastSet && lastSet.items.find(x => x.id === focus); return it ? it.exp : null; },
      labels: () => [...labs].map(([id, L]) => ({ id, el: L.el }))
    };
  })();

  /* ---------- API programática para captura 60 fps (frame-capture) y enlaces con estado (?cut=&xray=&explode=) ---------- */
  window.__maquetaView = {
    setCamera(pos, tgt) {
      flyAnim = null;
      const cam = getActiveCam();
      if (pos) cam.position.set(pos[0], pos[1], pos[2]);
      if (tgt) controls.target.set(tgt[0], tgt[1], tgt[2]);
      controls.update();
      requestRender(2);
    },
    orbit(angleRad, radius = 9.5, height = 5.4, tgt = [3.5, 1.1, 4.0]) {
      flyAnim = null;
      const cam = getActiveCam();
      cam.position.set(tgt[0] + Math.cos(angleRad) * radius, height, tgt[2] + Math.sin(angleRad) * radius);
      controls.target.set(tgt[0], tgt[1], tgt[2]);
      controls.update();
      requestRender(2);
    },
    setExplode(t) { setExplodeUI(t); },
    setXray(on) {
      if (xrayChk) xrayChk.checked = !!on;
      if (xrayApi) xrayApi.set(!!on);
    },
    setSection(mode = 'none', pos01 = 0.5, flip = 1, showGuide = true) {
      secMode.value = mode;
      secFlip = flip < 0 ? -1 : 1;
      secPos.value = String(Math.round(Math.max(0, Math.min(1, pos01)) * 1000));
      if (secGuideChk) secGuideChk.checked = !!showGuide;
      applySec();
    },
    setFlow(mode = 'off') {
      setFlowMode(mode);
      document.querySelectorAll('#flowChips button').forEach(b => b.classList.toggle('on', b.dataset.flow === mode));
    },
    setColorMode(mode = 'obra') {
      if (window.__ctlUI && window.__ctlUI.setColMode) window.__ctlUI.setColMode(mode);
    },
    setTheme(dark) { applyTheme(!!dark); requestRender(2); },
    setPanelOpen(open) { if (typeof setSideOpen === 'function') setSideOpen(!!open); },
    setHudVisible(visible) {
      const disp = visible ? '' : 'none';
      const hdr = document.querySelector('header');
      const side = document.getElementById('side');
      const infoEl = document.getElementById('info');
      const bar = document.querySelector('.bar, #bar, .vbar');
      if (hdr) hdr.style.display = disp;
      if (side) side.style.display = disp;
      if (infoEl && !visible) infoEl.style.display = 'none';
      if (bar) bar.style.display = disp;
      window.dispatchEvent(new Event('resize'));
      requestRender(2);
    },
    renderNow(dt = 0) {
      if (dt > 0) updateFlows(dt);
      controls.update();
      const cam = getActiveCam();
      renderer.render(scene, cam);
      labelRenderer.render(scene, cam);
    }
  };

  // Parámetros URL opcionales: ?cut=z&cutPos=0.5&xray=1&explode=0.6&flow=all&mode=av&panel=0&hud=0
  try {
    const qp = new URLSearchParams(window.location.search);
    if (qp.has('hud') && qp.get('hud') === '0') window.__maquetaView.setHudVisible(false);
    else if (qp.has('panel') && qp.get('panel') === '0') window.__maquetaView.setPanelOpen(false);
    if (qp.has('theme')) window.__maquetaView.setTheme(qp.get('theme') === 'dark');
    if (qp.has('mode')) window.__maquetaView.setColorMode(qp.get('mode'));
    if (qp.has('flow')) window.__maquetaView.setFlow(qp.get('flow'));
    if (qp.has('xray')) window.__maquetaView.setXray(qp.get('xray') === '1' || qp.get('xray') === 'true');
    if (qp.has('explode')) window.__maquetaView.setExplode(parseFloat(qp.get('explode')) || 0);
    if (qp.has('cut') && qp.get('cut') !== 'none') {
      const cutPos = qp.has('cutPos') ? parseFloat(qp.get('cutPos')) : 0.5;
      const flip = qp.get('cutFlip') === '-1' ? -1 : 1;
      window.__maquetaView.setSection(qp.get('cut'), isNaN(cutPos) ? 0.5 : cutPos, flip, qp.get('cutGuide') !== '0');
    }
  } catch (e) {}
  window.__ready = true;
})();

