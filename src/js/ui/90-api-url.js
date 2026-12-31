// @parte ui.js · 90-api-url · API para captura y parámetros de la URL. No corre suelta: build.py junta las partes en orden y saca esta línea.
  /* ---------- API programática para captura 60 fps (frame-capture) y enlaces con estado (?cut=&xray=&explode=) ---------- */
  window.__maquetaView = {
    setCamera(pos, tgt) {
      flyAnim = null;
      const cam = getActiveCam();
      if (pos) cam.position.set(pos[0], pos[1], pos[2]);
      if (tgt) controls.target.set(tgt[0], tgt[1], tgt[2]);
      controls.update();
      requestRender(2, true);   // solo cámara: no redibuja sombras
    },
    orbit(angleRad, radius = 9.5, height = 5.4, tgt = [3.5, 1.1, 4.0]) {
      flyAnim = null;
      const cam = getActiveCam();
      cam.position.set(tgt[0] + Math.cos(angleRad) * radius, height, tgt[2] + Math.sin(angleRad) * radius);
      controls.target.set(tgt[0], tgt[1], tgt[2]);
      controls.update();
      requestRender(2, true);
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
      const nav = document.getElementById('ctlTabs'); if (nav) nav.style.display = disp;
      if (infoEl && !visible) infoEl.style.display = 'none';
      if (bar) bar.style.display = disp;
      window.dispatchEvent(new Event('resize'));
      requestRender(2);
    },
    // Link a esta vista: cámara, pieza elegida y lo que difiere de la vista inicial (colores, flujo, rayos X,
    // despiece, corte y tema). Desde el HTML offline (file:) apunta a la página publicada en GitHub Pages.
    getShareUrl() {
      const meta = window.__MODEL_META || {};
      const base = /^https?:$/.test(location.protocol) ? location.origin + location.pathname : (meta.pagesUrl || SHARE_BASE);
      const qp = new URLSearchParams();
      const f2 = v => (Math.round(v * 100) / 100).toFixed(2).replace(/\.?0+$/, '') || '0';
      const cam = getActiveCam();
      qp.set('cam', [cam.position.x, cam.position.y, cam.position.z].map(f2).join(','));
      qp.set('tgt', [controls.target.x, controls.target.y, controls.target.z].map(f2).join(','));
      const sel = shareSelId();
      if (sel) qp.set('sel', sel);
      const mode = window.__ctlUI && window.__ctlUI.colMode ? window.__ctlUI.colMode() : 'obra';
      if (mode && mode !== 'obra') qp.set('mode', mode);
      const fb = document.querySelector('#flowChips button.on');
      if (fb && fb.dataset.flow && fb.dataset.flow !== 'off') qp.set('flow', fb.dataset.flow);
      if (xrayApi && xrayApi.isActive()) qp.set('xray', '1');
      const ex = explodeApi ? explodeApi.get() : 0;
      if (ex > 0.005) qp.set('explode', String(Math.round(ex * 100) / 100));
      if (secMode.value && secMode.value !== 'none') {
        qp.set('cut', secMode.value);
        qp.set('cutPos', String(Math.round(Number(secPos.value)) / 1000));
        if (secFlip < 0) qp.set('cutFlip', '-1');
        if (secGuideChk && !secGuideChk.checked) qp.set('cutGuide', '0');
      }
      if (isDark) qp.set('theme', 'dark');
      return base + '?' + qp.toString().replace(/%2C/g, ',');
    },
    renderNow(dt = 0) {
      if (dt > 0) updateFlows(dt);
      controls.update();
      const cam = getActiveCam();
      renderer.shadowMap.needsUpdate = true;   // captura de video: cada cuadro con sus sombras al día
      renderer.render(scene, cam);
      labelRenderer.render(scene, cam);
    }
  };

  const SHARE_BASE = 'https://acherohro.github.io/Maqueta-3D-PTA/';
  // Qué pieza va en el link: su tag P&ID o, si no tiene, el elemento de avance (línea o conjunto de obra)
  function shareSelId() {
    if (!selTop) return '';
    const tag = selTop.inf && selTop.inf.tag;
    if (tag && TAG_INDEX.some(e => e.tag === tag)) return tag;
    const id = window.__ctlUI && window.__ctlUI.itemOfObj ? window.__ctlUI.itemOfObj(selTop.obj) : '';
    return id || tag || '';
  }
  // Busca lo que dice ?sel= : primero un tag P&ID, después un elemento de avance
  function shareFind(sel) {
    const e = TAG_INDEX.find(x => x.tag === sel);
    if (e) return { obj: e.obj, layer: e.layer };
    const it = window.__ctlUI && (window.__ctlUI.items || []).find(x => x.id === sel);
    const m = it && it.meshes && it.meshes[0];
    if (!m) return null;
    let o = m; while (o && !(o.userData && o.userData.info)) o = o.parent;
    return { obj: o || m, item: it };
  }
  function shareToast(html, ms) {
    let t = document.getElementById('shareToast');
    if (!t) { t = document.createElement('div'); t.id = 'shareToast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.innerHTML = html; t.classList.add('show');
    clearTimeout(shareToast.tm);
    if (ms) shareToast.tm = setTimeout(() => t.classList.remove('show'), ms);
    return t;
  }
  function copyShareLink() {
    const url = window.__maquetaView.getShareUrl();
    const sel = shareSelId();
    const ok = () => shareToast(`<b>Link copiado</b><span>${sel ? 'Abre esta vista con ' + escHtml(sel) + ' elegido.' : 'Abre esta misma vista.'} Pegalo en WhatsApp o en un mail.</span>`, 3200);
    const manual = () => {
      const t = shareToast('<b>Copiá el link</b><span>El navegador no dejó copiarlo solo: mantené apretado o usá Ctrl+C.</span><input type="text" readonly><button type="button" class="sm">Cerrar</button>', 0);
      const inp = t.querySelector('input'); inp.value = url; inp.focus(); inp.select();
      t.querySelector('button').addEventListener('click', () => t.classList.remove('show'));
    };
    const legacy = () => {
      const ta = document.createElement('textarea'); ta.value = url; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      let done = false; try { done = document.execCommand('copy'); } catch (e) {}
      ta.remove(); done ? ok() : manual();
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(ok, legacy);
    else legacy();
    return url;
  }
  window.__maquetaView.copyShareLink = copyShareLink;
  const btnShare = document.getElementById('btnShare');
  if (btnShare) btnShare.addEventListener('click', copyShareLink);
  // en el inspector, debajo de lo demás: link a esta pieza
  selectHooks.push(() => {
    if (!shareSelId()) return;
    const box = document.createElement('div');
    box.className = 'i-share';
    box.innerHTML = '<button type="button" class="sm" title="Copiar un link que abre la maqueta con esta pieza elegida y este mismo ángulo">Copiar link de esta vista</button>';
    box.querySelector('button').addEventListener('click', copyShareLink);
    infoBox.appendChild(box);
  });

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
    // Link de vista exacta: ?sel=TAG&cam=x,y,z&tgt=x,y,z (la cámara compartida manda sobre el vuelo a la pieza)
    const tri = k => { const a = (qp.get(k) || '').split(',').map(Number); return a.length === 3 && a.every(Number.isFinite) ? a : null; };
    const camA = tri('cam'), tgtA = tri('tgt');
    if (qp.has('sel')) {
      const f = shareFind(qp.get('sel'));
      if (f && f.obj) {
        const e = TAG_INDEX.find(x => x.obj === f.obj);
        if (e) { if (!camA) focusTagEntry(e); else if (e.layer && vis[e.layer] === false) { vis[e.layer] = true; const cb = document.querySelector(`#layers input[data-l="${e.layer}"]`); if (cb) cb.checked = true; applyVis(); } }
        const c = new THREE.Box3().setFromObject(f.obj).getCenter(new V());
        selectObject(f.obj, f.obj.userData.info || {}, c);
        if (!e && !camA) focusObject(f.obj, c);
      }
    }
    if (camA) window.__maquetaView.setCamera(camA, tgtA || [controls.target.x, controls.target.y, controls.target.z]);
  } catch (e) { console.warn('Parámetros de la URL:', e); }
  window.__ready = true;
  try { localStorage.removeItem('maqueta-skids-pcf-armando'); } catch (e) { /* sin guardado */ }   // la maqueta abrió bien con lo cargado
})();

