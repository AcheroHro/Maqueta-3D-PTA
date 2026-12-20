// @parte ui.js · 05-buscador-medicion-render · buscador de tags, medición 3D, raycast, atajos y render. No corre suelta: build.py junta las partes en orden y saca esta línea.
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
  // Sombras bajo demanda (20/12): el sol y la maqueta están quietos, así que el mapa de sombras solo se vuelve a
  // dibujar cuando cambia algo que no es la cámara (capas, corte, explosión, archivos cargados…). Mover la cámara
  // ya no lo redibuja: eso era la mitad de las llamadas de dibujo de cada cuadro (unas 2.100 de 4.300).
  // Por las dudas, se redibuja igual cada 60 cuadros (cada 15 con flujos o simulador en marcha).
  let shadowDirty = true, shadowAge = 0;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  const requestRender = (n = 2, soloCamara = false) => { renderFrames = Math.max(renderFrames, n); if (!soloCamara) shadowDirty = true; };
  const afterRender = [];   // se llaman después de dibujar (por ejemplo, para esconder rótulos que se pisan)
  window.__requestRender = requestRender;
  controls.addEventListener('change', () => requestRender(2, true));
  ['pointerdown', 'pointerup', 'keydown', 'keyup', 'click', 'input', 'change', 'toggle'].forEach(ev =>
    document.addEventListener(ev, () => requestRender(), { capture: true, passive: true }));
  document.addEventListener('wheel', () => requestRender(2, true), { capture: true, passive: true });
  container.addEventListener('pointermove', () => requestRender(2, true), { passive: true });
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

    if (controls.update()) requestRender(2, true);   // también sigue la inercia (damping) de la cámara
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

    shadowAge++;
    if (shadowDirty || shadowAge >= (flowsRunning() ? 15 : 60)) { renderer.shadowMap.needsUpdate = true; shadowDirty = false; shadowAge = 0; }
    const cam = getActiveCam();
    renderer.render(scene, cam);
    labelRenderer.render(scene, cam);
    for (let i = 0; i < afterRender.length; i++) afterRender[i](cam);
  });

