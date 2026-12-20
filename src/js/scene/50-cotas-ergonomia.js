// @parte scene.js · 50-cotas-ergonomia · cotas 3D y verificación de ergonomía. No corre suelta: build.py junta las partes en orden y saca esta línea.
  /* ========================================================================
     6. COTAS 3D TOGGLEABLES (dim)
     ======================================================================== */
  const dimGroup = new THREE.Group();
  dimGroup.userData.layer = 'dim';
  scene.add(dimGroup);

  const dimLineMat = new THREE.LineBasicMaterial({ color: 0xf59e0b, depthTest: false });
  function addDim3D(p1, p2, text, offsetVec = new V(0, 0, 0)) {
    const a = p1.clone().add(offsetVec);
    const b = p2.clone().add(offsetVec);
    const pts = [p1, a, a, b, b, p2];
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const line = new THREE.LineSegments(geo, dimLineMat);
    line.renderOrder = 10;
    line.userData.layer = 'dim';
    dimGroup.add(line);

    // Ticks en extremos
    const mid = a.clone().lerp(b, 0.5);
    label(dimGroup, text, mid, 'lbl dim', 'dim');
  }

  // Cotas principales de ingeniería
  addDim3D(new V(0, WALL_TOP, -0.15), new V(W, WALL_TOP, -0.15), '2840 mm (int.)', new V(0, 0.25, -0.35));
  addDim3D(new V(W + TW, PASILLO_Y, -0.15), new V(W + TW + GAP, PASILLO_Y, -0.15), 'Pasillo 860 mm', new V(0, 0.45, -0.35));
  addDim3D(new V(4.0, WALL_TOP, -0.15), new V(4.0 + W, WALL_TOP, -0.15), '2840 mm (int.)', new V(0, 0.25, -0.35));
  addDim3D(new V(-0.15, WALL_TOP, 0), new V(-0.15, WALL_TOP, LZ), '8050 mm (int.)', new V(-0.55, 0.15, 0));
  addDim3D(new V(1.60, BASE_ACID + hLocal(1.60) + 2.082, 2.158), new V(1.60, BASE_ACID + hLocal(1.60) + 2.082, 2.158 + 5.925), 'Skid 5925 mm', new V(-0.55, 0.35, 0));   // corrida con el skid en obra (+200 / +213 mm)
  // Diferencia de nivel Ácido (-300) vs Soda (+200)
  addDim3D(new V(W, BASE_ACID, LZ + 0.15), new V(W, BASE_SODA, LZ + 0.15), 'ΔH Soda +280 mm (obra)', new V(0.58, 0, 0.42));
  // Altura línea superior Agua Demi Ácido
  const yAcidPl = BASE_ACID + hLocal(1.40);
  addDim3D(new V(1.40, yAcidPl, 2.158), new V(1.40, yAcidPl + SHIM_BASE + 2.067, 2.158), '+2067 mm (AD)', new V(-0.55, 0, 0));
  // Sumidero
  addDim3D(new V(2.74, BASE_ACID + 0.06, 0), new V(2.74, BASE_ACID + 0.06, 5.40), 'Sumidero 5400 mm', new V(0, 0.50, 0));

  /* ========================================================================
     7. VERIFICACIÓN DE ERGONOMÍA, MANTENIMIENTO E INTERFERENCIAS (erg)
     ======================================================================== */
  const ergGroup = new THREE.Group();
  ergGroup.userData.layer = 'erg';
  scene.add(ergGroup);

  const ergGreen = M(0x22c55e, { transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide });
  const ergAmber = M(0xf59e0b, { transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
  const ergRed   = M(0xef4444, { transparent: true, opacity: 0.35, depthWrite: false });

  SETS.forEach(S => {
    const yPl = S.baseY + hLocal(0.55);
    // Pasillo libre de operación (X = 0..1.05 m a lo largo del skid)
    const aisle = box(1.02, 1.95, 6.0, ergGreen);
    aisle.position.set(S.ox + 0.52, yPl + 0.975, 4.90);
    aisle.castShadow = aisle.receiveShadow = false;
    ergGroup.add(aisle);
    label(ergGroup, 'Pasillo operación libre 1,05 m', new V(S.ox + 0.52, yPl + 2.02, 4.90), 'lbl erg', 'erg');

    // Clearance de extracción de bombas (600 mm hacia el lado operación), ubicada sobre cada bomba real (corrección 13/12)
    S.sg.updateMatrixWorld(true);
    const pumps = [];
    S.sg.traverse(o => { const i = o.userData && o.userData.info; if (i && /^Bomba dosificadora/.test(i.t || '')) pumps.push(o.getWorldPosition(new V())); });
    pumps.sort((a, b) => a.z - b.z);
    pumps.forEach((pw, i) => {
      const bz = pw.z;
      const cl = box(0.60, 0.70, 0.55, ergAmber);
      cl.position.set(pw.x - 0.45, pw.y + 0.213, bz);
      cl.castShadow = cl.receiveShadow = false;
      ergGroup.add(cl);
      if (i === 0) label(ergGroup, 'Clearance extracción bombas', new V(pw.x - 0.45, pw.y + 0.643, bz), 'lbl erg', 'erg');
    });
    // Válvulas manuales de los PCF a más de 1,8 m del piso: halo rojo de ergonomía
    S.sg.traverse(o => {
      const i = o.userData && o.userData.info;
      if (!i || o.parent !== S.sg || !/^Válvula (diafragma|esférica) /.test(i.t || '')) return;
      const wp = o.getWorldPosition(new V());
      if (wp.y - (S.baseY + hLocal(wp.x - S.ox)) > 1.8) ergMarkers.push({ group: S.sg, pos: o.position.clone().add(new V(0, 0.14, 0)), text: 'H > 1,8 m' });
    });

    // Alerta transición DN en Tie-Ins Tanque ↔ Skid
    const yAlert = S.baseY + hLocal(1.40) + 0.75;

  });

  // Resolver matrices del mundo para snap points, flujos y halos ergonómicos
  scene.updateMatrixWorld(true);

  pendingSnaps.forEach(sp => {
    const wp = sp.localPos.clone().applyMatrix4(sp.group.matrixWorld);
    SNAP_POINTS.push({ pos: wp, label: sp.label });
  });

  ergMarkers.forEach(em => {
    const wp = em.pos.clone().applyMatrix4(em.group.matrixWorld);
    const halo = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), ergRed);
    halo.position.copy(wp);
    halo.castShadow = halo.receiveShadow = false;
    ergGroup.add(halo);
  });

