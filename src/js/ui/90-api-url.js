// @parte ui.js · 90-api-url · API para captura y parámetros de la URL. No corre suelta: build.py junta las partes en orden y saca esta línea.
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

