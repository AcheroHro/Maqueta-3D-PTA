// @parte ui.js · 00-visor · tema, capas, cortes, despiece, vuelo de cámara, flujos y selección. No corre suelta: build.py junta las partes en orden y saca esta línea.
// ui.js — Interacción CAD, buscador P&ID, medidor 3D, cortes, flujos, HTML offline y tema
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
    btnTheme.textContent = dark ? 'Tema claro' : 'Tema oscuro';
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
  // Panel (22/12): en la PC va al costado; en el teléfono sube desde abajo, a media altura o completo
  const movilUI = () => window.matchMedia('(max-width:760px)').matches;
  function setSideOpen(open) {
    sideEl.hidden = !open;
    if (!open) sideEl.classList.remove('full');
    document.body.classList.toggle('side-open', !!open);
    encuadreLibre();
  }
  function setSideFull(on) { sideEl.classList.toggle('full', !!on); encuadreLibre(); }
  // Con el panel a media altura, el centro de la vista pasa al medio de la parte que queda libre
  function encuadreLibre() {
    const w = window.innerWidth, h = window.innerHeight;
    const tapa = movilUI() && !sideEl.hidden && !sideEl.classList.contains('full') ? h - sideEl.getBoundingClientRect().top : 0;
    if (tapa > 0) perspCam.setViewOffset(w, h, 0, tapa / 2, w, h); else perspCam.clearViewOffset();
    if (window.__requestRender) window.__requestRender(2);
  }
  document.getElementById('sideX').addEventListener('click', () => setSideOpen(false));
  {
    // Manija: tocar alterna media/completa; deslizar abajo achica o cierra, arriba agranda
    const cab = document.getElementById('sideHead'), full = () => sideEl.classList.contains('full');
    let y0 = null, dy = 0;
    cab.addEventListener('pointerdown', e => { if (!movilUI() || e.target.closest('#sideX')) return; y0 = e.clientY; dy = 0; cab.setPointerCapture(e.pointerId); });
    cab.addEventListener('pointermove', e => { if (y0 === null) return; dy = e.clientY - y0; sideEl.style.transform = dy > 0 ? `translateY(${dy}px)` : ''; });
    const fin = e => {
      if (y0 === null) return;
      y0 = null; sideEl.style.transform = '';
      if (e.type === 'pointercancel') return;
      if (Math.abs(dy) < 8) setSideFull(!full());
      else if (dy < -30) setSideFull(true);
      else if (dy > 50) { if (full() && dy < window.innerHeight * 0.4) setSideFull(false); else setSideOpen(false); }
    };
    cab.addEventListener('pointerup', fin); cab.addEventListener('pointercancel', fin);
    document.getElementById('sideGrip').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSideFull(!full()); } });
  }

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
      ['view', 'layers', 'legend', 'searchResults', 'flowSimBar', 'avBar', 'avLeg', 'avList', 'mtoTable', 'pnList', 'tpList', 'tqList', 'lzList', 'pcfList', 'pcfRep', 'pcfStatus', 'pcfCount', 'valProd', 'valRep', 'valList', 'valStatus', 'valCount', 'prepSel', 'prepRep', 'prepStatus']
        .forEach(id => { const el = clone.querySelector('#' + id); if (el) el.innerHTML = ''; });
      const pcfC = clone.querySelector('#pcfDlg'); if (pcfC) pcfC.setAttribute('hidden', '');
      const valC = clone.querySelector('#valDlg'); if (valC) valC.setAttribute('hidden', '');
      const prepC = clone.querySelector('#prepDlg'); if (prepC) prepC.setAttribute('hidden', '');
      const infoC = clone.querySelector('#info'); if (infoC) infoC.innerHTML = '';
      const bodyC = clone.querySelector('body'); if (bodyC) bodyC.classList.remove('pcf-open', 'side-open');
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
    infoBox.innerHTML = '';   // el cuadro solo se ve con una pieza elegida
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
    // Cota sobre piso de batea (+mm) o pasillo central: referencia rápida para verificar con cinta en obra
    const cotaPisoOf = pt => {
      if (!pt) return null;
      const x = pt.x, y = pt.y;
      const xAEnd = dims.W + dims.TW;
      const xSStart = dims.W + dims.TW + dims.GAP;
      const oxS = dims.W + 2 * dims.TW + dims.GAP;
      if (x <= xAEnd) {
        const lx = Math.max(0, Math.min(dims.W, x));
        return { mm: Math.round((y - (dims.BASE_ACID + dims.hLocal(lx))) * 1000), ref: 'batea Ácido' };
      }
      if (x >= xSStart) {
        const lx = Math.max(0, Math.min(dims.W, x - oxS));
        return { mm: Math.round((y - (dims.BASE_SODA + dims.hLocal(lx))) * 1000), ref: 'batea Soda' };
      }
      return { mm: Math.round((y - dims.PASILLO_Y) * 1000), ref: 'pasillo' };
    };
    let refPt = worldPt;
    if (topObj && topObj.isObject3D) {
      const bb = new THREE.Box3().setFromObject(topObj);
      if (!bb.isEmpty()) {
        const sz = bb.getSize(new V());
        if (sz.y < 0.85 && sz.length() < 3.0) refPt = bb.getCenter(new V());
      }
    }
    const cotaPiso = cotaPisoOf(refPt || worldPt);
    if (cotaPiso) {
      rows.push(['Cota s/piso', `${cotaPiso.mm >= 0 ? '+' : ''}${cotaPiso.mm} mm (${cotaPiso.ref})`]);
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
      const cpPt = cotaPisoOf(worldPt);
      cotaHtml = `<div class="cota">X: ${gx} · Y planta: ${gy >= 0 ? '+' : ''}${gy} · Z: ${gz} mm &nbsp;|&nbsp; Punto s/${cpPt.ref}: ${cpPt.mm >= 0 ? '+' : ''}${cpPt.mm} mm</div>`;
    }
    infoBox.innerHTML = `
      <div class="i-head">
        <b>${inf.t || 'Elemento'}</b>
        ${inf.tag ? `<span class="i-badge">${inf.tag}</span>` : ''}
        <button type="button" class="i-x" data-info-x aria-label="Cerrar datos">✕</button>
      </div>
      ${simHtml}
      ${inf.d ? `<p>${inf.d}</p>` : ''}
      ${rows.length ? `<div class="i-grid">${rows.map(([k, v]) => `<div><span class="i-k">${k}</span><span class="i-v">${v}</span></div>`).join('')}</div>` : ''}
      ${cotaHtml}`;
  }

  infoBox.addEventListener('click', e => {
    if (e.target.closest('[data-info-x]')) { clearSelection(); return; }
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
    if (movilUI()) setSideOpen(false);   // en el teléfono, el lugar es para la pieza y sus datos
  }

