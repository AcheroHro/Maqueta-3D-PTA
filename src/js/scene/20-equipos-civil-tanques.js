// @parte scene.js · 20-equipos-civil-tanques · obra civil, base metálica y tanques TK-01 / TK-02. No corre suelta: build.py junta las partes en orden y saca esta línea.
  /* ========================================================================
     1. OBRA CIVIL: BATEAS, PLATEAS (WA0001) + DIFERENCIA DE COTA (AE-72-PP-000918)
     ======================================================================== */
  const W = 2.84, LZ = OBRA_CFG.bateaLargo, TW = 0.15, GAP = 0.86;   // largo interno 8050 (medido por el usuario 12/12)
  const TOT = 2 * W + 4 * TW + GAP; // 7.14 m
  const WALL_TOP = 0.40;            // +400 mm corona muros ambas bateas
  const PASILLO_Y = 0.20;           // +200 mm pasillo central
  const BASE_ACID = OBRA_CFG.fondoBateaAcido;           // ±0 fondo batea Ácido: 400 mm bajo la corona del tapial (dato de obra 10/12/2026)
  const BASE_SODA = OBRA_CFG.fondoBateaSoda;           // +280 fondo batea Soda: 120 mm bajo la corona del tapial (dato de obra 10/12/2026) · 280 mm más alta
  const SLAB_BOT = -0.55;

  const hLocal = x => 0.12 - 0.04 * Math.max(0, Math.min(x, 2.64)) / 2.64; // +12 cm -> +8 cm (1,4% s/WA0001)

  const civil = new THREE.Group();
  scene.add(civil);

  function buildBatea(ox, baseY, name, tagPrefix, zSum = 5.40) {
    const zS0 = zSum - 0.15, zS1 = zSum + 0.15;
    const g = new THREE.Group();
    g.position.x = ox;
    civil.add(g);

    const wallH_int = Math.round((WALL_TOP - baseY) * 1000);
    const wi = {
      t: 'Muro perimetral de batea',
      area: name,
      d: `Espesor 150 mm · corona +400 mm · altura interior s/base ${wallH_int} mm`,
      mat: 'Hormigón armado'
    };

    // Base existente dividida sin superposición con rebaje de 30×5 cm bajo canal (cero z-fighting!)
    const hMain = baseY - SLAB_BOT;
    put(g, at(box(2.54, hMain, LZ, OLD), 1.27, SLAB_BOT + hMain / 2, LZ / 2), {
      t: 'Base de hormigón existente',
      area: name,
      d: `Cota base ${baseY >= 0 ? '+' : ''}${Math.round(baseY * 1000)} mm planta · saneada bajo platea nueva`,
      mat: 'H°A° existente'
    }, 'civ');

    const hRecBase = (baseY - 0.05) - SLAB_BOT;
    put(g, at(box(0.30, hRecBase, LZ, OLD), 2.69, SLAB_BOT + hRecBase / 2, LZ / 2), {
      t: 'Base saneada bajo rebaje 30 × 5 cm',
      area: name,
      d: `Rebaje de 50 mm bajo canal embebido para garantizar ≥ 80 mm de espesor estructural`,
      mat: 'H°A° existente'
    }, 'civ');

    // 4 muros estrictamente por fuera del interior 0..W, 0..LZ (cero z-fighting!)
    const hWall = WALL_TOP - SLAB_BOT;
    const yWall = SLAB_BOT + hWall / 2;
    put(g, at(box(TW, hWall, LZ + 2 * TW, WALL), -TW / 2, yWall, LZ / 2), wi, 'civ');
    put(g, at(box(TW, hWall, LZ + 2 * TW, WALL), W + TW / 2, yWall, LZ / 2), wi, 'civ');
    put(g, at(box(W, hWall, TW, WALL), W / 2, yWall, -TW / 2), wi, 'civ');
    put(g, at(box(W, hWall, TW, WALL), W / 2, yWall, LZ + TW / 2), wi, 'civ');

    // Platea nueva con pendiente transversal 1,4 % (X = 0..2,64 m) hacia la canaleta de descarga de 50 mm
    const pInfo = {
      tag: tagPrefix + '-PLATEA',
      t: 'Platea nueva con pendiente única',
      area: name,
      d: `Espesor 12 → 8 cm (i = 1,4 % s/WA0001) hacia la canaleta de descarga de 50 mm · doble malla Q335 + sep. Fe Ø8`,
      mat: 'Hormigón H-30 + Q335'
    };
    put(g, sloped(0, 2.50, 0, LZ, baseY, baseY + 0.12, baseY + 0.082, baseY + 0.12, baseY + 0.082, CONC), pInfo, 'civ');
    // Franja de platea entre X = 2,50..2,64 m (interrumpida en el resumidero)
    put(g, sloped(2.50, 2.64, 0, zS0, baseY - 0.05, baseY + 0.082, baseY + 0.08, baseY + 0.082, baseY + 0.08, CONC), pInfo, 'civ');
    put(g, sloped(2.50, 2.64, zS1, LZ, baseY - 0.05, baseY + 0.082, baseY + 0.08, baseY + 0.082, baseY + 0.08, CONC), pInfo, 'civ');

    // Franja de hormigón de 150 mm entre la canaleta (X = 2,69 m) y la cara interior del tapial derecho (X = 2,84 m)
    const franjaInfo = {
      t: 'Franja de piso junto al tapial (150 mm)',
      area: name,
      d: 'Separación de 150 mm entre la cara interior del tapial derecho y la canaleta de descarga de 50 mm (fotos reales 12/12/2026)',
      mat: 'Hormigón H-30'
    };
    put(g, sloped(2.69, W, 0, LZ, baseY - 0.05, baseY + 0.08, baseY + 0.08, baseY + 0.08, baseY + 0.08, CONC), franjaInfo, 'civ');

    // Canaleta de descarga real: ancho 50 mm (X = 2,64..2,69 m), a 150 mm del tapial derecho, todo el largo (~8 m) con pendiente hacia el resumidero
    const mCanal = M(0x5c6066, { roughness: 0.90, side: THREE.DoubleSide });
    const mEdge  = M(0x43464b, { roughness: 0.88 });
    const cInfo = {
      tag: tagPrefix + '-CANAL',
      t: 'Canaleta de descarga 50 mm',
      area: name,
      d: 'Canaleta rehundida de 50 mm de ancho ubicada a 150 mm del tapial derecho, a lo largo de toda la batea (~8 m), con pendiente longitudinal hacia el resumidero (fotos reales 12/12/2026)',
      mat: 'Hormigón rehundido'
    };
    // Fondo inclinado de la canaleta hacia el resumidero (profundidad 25 mm en extremos → 60 mm en resumidero)
    put(g, sloped(2.64, 2.69, 0, zS0, baseY - 0.05, baseY + 0.055, baseY + 0.055, baseY + 0.020, baseY + 0.020, mCanal), cInfo, 'civ');
    put(g, sloped(2.64, 2.69, zS1, LZ, baseY - 0.05, baseY + 0.025, baseY + 0.025, baseY + 0.055, baseY + 0.055, mCanal), cInfo, 'civ');
    // Paredes laterales interiores de la canaleta de 50 mm para resaltar el calado en toda la longitud
    [2.642, 2.688].forEach(cx => {
      put(g, at(box(0.004, 0.055, zS0, mEdge), cx, baseY + 0.052, zS0 / 2), null, 'civ');
      put(g, at(box(0.004, 0.055, LZ - zS1, mEdge), cx, baseY + 0.052, zS1 + (LZ - zS1) / 2), null, 'civ');
    });

    // Resumidero conectado a la canaleta de 50 mm (X = 2,50..2,69 m) + rejilla metálica
    put(g, at(box(0.19, 0.28, 0.30, M(0x1f2226)), 2.595, baseY - 0.135, zSum), {
      tag: tagPrefix + '-SUM',
      t: 'Resumidero de batea',
      area: name,
      d: `Resumidero conectado a la canaleta de descarga de 50 mm (a ${zSum.toFixed(2).replace('.', ',')} m del muro cabecera)`
    }, 'civ');

    const gr = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const bar = at(box(0.006, 0.016, 0.295, GRATE), 2.515 + i * 0.032, baseY + 0.072, zSum);
      bar.castShadow = bar.receiveShadow = true;
      gr.add(bar);
    }
    detMerge(gr);
    gr.userData.layer = 'civ';
    registerTag(gr, { t: 'Reja / tapa de resumidero', area: name, d: 'Rejilla metálica desmontable sobre resumidero en la canaleta de descarga de 50 mm' }, 'civ');
    g.add(gr);

    label(g, `${name} (${baseY >= 0 ? '+' : ''}${Math.round(baseY * 1000)})`, new V(W / 2, WALL_TOP + 0.14, LZ - 0.35), 'lbl big', 'lab', 'civ');
    return g;
  }

  buildBatea(0, BASE_ACID, 'Batea Ácido Sulfúrico', 'BAT-A', 5.40);
  buildBatea(W + 2 * TW + GAP, BASE_SODA, 'Batea Soda Cáustica', 'BAT-S', 5.40);

  // Pasillo central de circulación (+200 mm, ancho 0,86 m)
  const hPas = PASILLO_Y - SLAB_BOT;
  put(civil, at(box(GAP, hPas, LZ + 2 * TW, OLD), W + TW + GAP / 2, SLAB_BOT + hPas / 2, LZ / 2), {
    tag: 'PASILLO',
    t: 'Pasillo central de circulación',
    area: 'Obra Civil',
    d: 'Ancho 860 mm entre caras exteriores de bateas · cota +200 mm planta (200 mm bajo corona de muros)'
  }, 'civ');

  // Entorno planta opcional (AE-72-PP-000918: muros ladrillo izq. 600 / cabecera 700, H°A° der. 700)
  const envG = new THREE.Group();
  scene.add(envG);
  const envFloorH = PASILLO_Y - SLAB_BOT;
  // Piso exterior perimetral (+200 mm)
  put(envG, at(box(0.60, envFloorH, LZ + 2 * TW + 0.70, OLD), -TW - 0.30, SLAB_BOT + envFloorH / 2, (LZ - 0.70) / 2), { t: 'Piso planta existente (+200)', area: 'Entorno', d: 'Separación 600 mm a muro ladrillo izq.' }, 'env');
  put(envG, at(box(TOT + 0.70, envFloorH, 0.70, OLD), TOT / 2 - TW + 0.35, SLAB_BOT + envFloorH / 2, -TW - 0.35), { t: 'Piso planta existente (+200)', area: 'Entorno', d: 'Separación 700 mm a muro cabecera' }, 'env');
  put(envG, at(box(0.70, envFloorH, LZ + 2 * TW, OLD), TOT - TW + 0.35, SLAB_BOT + envFloorH / 2, LZ / 2), { t: 'Piso planta existente (+200)', area: 'Entorno', d: 'Separación 700 mm a estructura H°A°' }, 'env');
  // Muros existentes colindantes (altura de referencia 2,60 m sobre +200)
  put(envG, at(box(0.20, 2.60, LZ + 2 * TW + 0.90, ENV_M), -TW - 0.70, PASILLO_Y + 1.30, (LZ - 0.70) / 2), { t: 'Muro de mampostería existente (izq.)', area: 'Entorno', d: 'A 600 mm de cara exterior Batea Ácido (AE-72-PP-000918)' }, 'env');
  put(envG, at(box(TOT + 1.50, 2.60, 0.20, ENV_M), TOT / 2 - TW + 0.05, PASILLO_Y + 1.30, -TW - 0.80), { t: 'Muro de mampostería existente (cabecera)', area: 'Entorno', d: 'A 700 mm de cara exterior cabecera de bateas' }, 'env');
  put(envG, at(box(0.30, 2.60, LZ + 2 * TW, ENV_H), TOT - TW + 0.85, PASILLO_Y + 1.30, LZ / 2), { t: 'Estructura de H°A° existente (der.)', area: 'Entorno', d: 'A 700 mm de cara exterior Batea Soda (AE-72-PP-000918)' }, 'env');

  /* ========================================================================
     2. BASE METÁLICA DE TANQUE (AE-72-000984) + PLACAS PTFE +50 ACUÑADAS
     ======================================================================== */
  function buildTankBase(g, tx, areaName, tagPrefix, drop = 0) {
    const b = new THREE.Group();
    g.add(b);
    const GR = OBRA_CFG.ptfeTanque;  // PTFE 3 mm (dato del usuario 12/12/2026; el plano decía +50)
    const PL = 0.0095; // Chapa 3/8"
    const LEG = 0.250; // Pata UPN 120 L=250
    const U = 0.120;   // Marco UPN 120
    const TOP = GR + PL + LEG + U + drop; // marco a la cota que pide la boquilla D (obra 12/12)
    const yU = TOP - U / 2;
    const hCenter = hLocal(tx);

    // Pos. 1: Marco perimetral 1400 × 1400 mm (UPN 120, alma afuera, alas adentro)
    const p1 = { t: 'Marco perimetral UPN 120 L=1400', area: areaName, bom: 'Pos. 1 (4 pzs)', mat: 'Acero F-24', d: 'Parrilla cuadrada 1400 × 1400 mm · tope apoyo TK a +429,5 mm sobre eje platea' };
    upn(b, 120, 1.40, 'x', new V(0, yU, -0.70), 1, p1, 'bas');
    upn(b, 120, 1.40, 'x', new V(0, yU, 0.70), -1, p1, 'bas');
    upn(b, 120, 1.384, 'z', new V(-0.70, yU, 0), 1, p1, 'bas');
    upn(b, 120, 1.384, 'z', new V(0.70, yU, 0), -1, p1, 'bas');

    // Pos. 2: 3 vigas interiores UPN 120 L=1384 (entre almas perimetrales, sin z-fighting)
    const p2 = { t: 'Viga interior UPN 120 L=1385', area: areaName, bom: 'Pos. 2 (3 pzs)', mat: 'Acero F-24', d: 'Separación modular 350 mm entre ejes' };
    [-0.35, 0, 0.35].forEach(x => upn(b, 120, 1.384, 'z', new V(x - 0.0035, yU, 0), 1, p2, 'bas'));

    // Pos. 3: 12 travesaños interiores UPN 120 ajustados exactamente entre almas (sin superposición)
    const p3 = { t: 'Travesaño interior UPN 120 L=365', area: areaName, bom: 'Pos. 3 (12 pzs)', mat: 'Acero F-24', d: 'Grilla interior 350 × 350 mm' };
    [[-0.692, -0.355], [-0.345, -0.005], [0.005, 0.345], [0.355, 0.692]].forEach(([a, c]) =>
      [-0.35, 0, 0.35].forEach(z => upn(b, 120, c - a - 0.004, 'x', new V((a + c) / 2, yU, z - 0.0035), 1, p3, 'bas'))
    );

    // Pos. 5: 4 chapas esquina 265 × 265 × 3/8" a 45° sobre Ø1428 (enrasadas sin z-fighting + bulón M16)
    [[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(([sx, sz]) => {
      const r = 0.714 / Math.SQRT2;
      put(b, at(box(0.265, PL, 0.265, FRAME), sx * r, TOP - PL / 2 + 0.0012, sz * r), {
        t: 'Chapa esquina 265 × 265 × 3/8"',
        area: areaName,
        bom: 'Pos. 5 (4 pzs)',
        mat: 'Chapa F-24 9,5 mm',
        d: 'Enrasada al plano de apoyo del tanque · agujero Ø20 sobre Ø1428 mm alineado con Pos. 4 del tanque'
      }, 'bas');
      // Bulón M16 vinculando chapa Pos.5 con oreja de anclaje Pos.4 del tanque
      put(b, at(cylY(0.008, 0.125, INOX), sx * r, TOP + 0.052, sz * r), {
        t: 'Perno de anclaje tanque M16',
        area: areaName,
        d: 'Vincula oreja Pos. 4 del tanque (Ø18) con chapa Pos. 5 de base (Ø20) sobre Ø1428'
      }, 'bas');
      put(b, at(cylY(0.015, 0.012, INOX), sx * r, TOP + 0.102, sz * r), null, 'bas');
      put(b, at(cylY(0.015, 0.012, INOX), sx * r, TOP - PL - 0.006, sz * r), null, 'bas');
    });

    // Pos. 4 (4 patas UPN 120 L=250) + Pos. 6 (chapas base 155×220) + PTFE +50 acuñado + Pos. 7 (16 FBN II 12/50)
    [[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(([sx, sz]) => {
      // Centrado bajo marco perimetral sin voladizo exterior (X = ±0,620, Z = ±0,590)
      const cx = sx * 0.620;
      const cz = sz * 0.590;
      const x0 = cx - 0.0775, x1 = cx + 0.0775;
      const z0 = cz - 0.110,  z1 = cz + 0.110;
      // Altura real de la platea bajo los bordes X0 y X1 de la placa PTFE (relativa a hCenter)
      const b0 = hLocal(tx + x0) - hCenter;
      const b1 = hLocal(tx + x1) - hCenter;
      const bT = Math.max(b0, b1);                      // punto alto de la platea bajo la chapa
      const gap = Math.round(Math.abs(b0 - b1) * 1000);  // luz del lado bajo (pendiente 1,4 % en 155 mm)
      const legL = TOP - U - (bT + GR + PL);             // pata cortada a medida

      // Placa PTFE +50 acuñada a la pendiente 1,4 % (cero flotación, cero penetración!)
      put(b, slopedBox(x0, x1, z0, z1, bT, bT, bT, bT, bT + GR, bT + GR, bT + GR, bT + GR, PTFE), {
        tag: tagPrefix + '-PTFE',
        t: 'Placa de PTFE 3 mm (obra)',
        area: areaName,
        bom: 'Suplemento PTFE (4 pzs)',
        mat: 'PTFE virgen mecanizado',
        d: `155 × 220 mm · espesor 3 mm (dato del usuario 12/12/2026). Plana, apoyada en el punto alto de la platea; por la pendiente de 1,4 % queda una luz de ~${gap} mm en el borde bajo.`
      }, 'bas');

      // Chapa base Pos. 6 (155 × 220 × 3/8")
      put(b, at(box(0.155, PL, 0.220, FRAME), cx, bT + GR + PL / 2, cz), {
        t: 'Placa base de pata 155 × 220 × 3/8"',
        area: areaName,
        bom: 'Pos. 6 (4 pzs)',
        mat: 'Chapa F-24 9,5 mm',
        d: 'Centrada en pata UPN 120 · 4 agujeros Ø14 a 105 × 170 mm'
      }, 'bas');

      // Pata vertical UPN 120 L=250 (Pos. 4 — 4 piezas reales, corregido error BOM que decía 12)
      upn(b, 120, legL, 'y', new V(cx - sx * 0.0275, bT + GR + PL + legL / 2, cz), sx > 0 ? 1 : -1, {
        t: `Pata UPN 120 L=${Math.round(legL * 1000)}`,
        area: areaName,
        bom: 'Pos. 4 (4 pzs)',
        mat: 'Acero F-24',
        d: `Apoyada sobre Pos. 6 y soldada bajo marco perimetral Pos. 1. Plano: L=250; en el modelo queda L=${Math.round(legL * 1000)} para que la boquilla D quede a 400 mm del piso (medida del usuario 12/12) con el PTFE de 3 mm. Largo confirmado en obra por el usuario (13/12): 241 y 222 mm.`
      }, 'bas');

      // 4 anclajes Fischer FBN II 12/50 (Ø12 × 146 mm) atravesando chapa + PTFE y empotrando en hormigón!
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, c]) => {
        const ax = cx + a * 0.0525;
        const az = cz + c * 0.085;
        const boltTop = bT + GR + PL + 0.022;
        const boltLen = 0.146; // largo real FBN II 12/50
        put(b, at(cylY(0.006, boltLen, STEEL), ax, boltTop - boltLen / 2, az), {
          t: 'Anclaje mecánico Fischer FBN II 12/50',
          area: areaName,
          bom: 'Pos. 7 (16 pzs)',
          mat: 'Acero cincado Ø12 × 146 mm',
          d: 'Atraviesa chapa 3/8" + placa PTFE acuñada y empotra ~65 mm en platea H-30'
        }, 'bas');
        put(b, at(cylY(0.011, 0.010, STEEL), ax, bT + GR + PL + 0.005, az), null, 'bas');
      });
    });

    return TOP;
  }

  /* ========================================================================
     3. TANQUES TK-01 / TK-02 (CTSN-EN-DWG-260319-MEC02 — COTAS COHERENTES)
     ======================================================================== */
  // Convención angular: 0° = -X (guía alta), 90° = -Z (cabecera), 180° = +X (canal), 270° = +Z (skid)
  const tdir = th => new V(Math.sin(th * Math.PI / 180), 0, -Math.cos(th * Math.PI / 180)).applyAxisAngle(UP, Math.PI / 2);

  const SIM_TANKS = {}; // 'acid' | 'soda' -> { tag, name, chem, level, maxH, group, body, surface, empty, draining, color }

  function buildTank(g, tagCode, name, isSoda, areaName) {
    const t = new THREE.Group();
    t.userData.layer = 'tk';
    g.add(t);
    const R = 0.650, H = 1.700;

    const shellM = WHITE.clone();
    shellM.side = THREE.DoubleSide;
    ghostMats.push(shellM);

    // Volumen interno de líquido para simulación P&ID (arranca al 100%, visible al activar flujos)
    const chemKey = isSoda ? 'soda' : 'acid';
    const liqCol = isSoda ? SVC.s48.c : SVC.a98.c;
    const liqR = R - 0.016;
    const liqMaxH = 1.500; // nivel máximo útil hasta rebalse (+1500 mm)
    const liqGroup = new THREE.Group();
    liqGroup.visible = false;
    liqGroup.userData.noRay = true;
    const liqBodyMat = new THREE.MeshStandardMaterial({
      color: liqCol, emissive: liqCol, emissiveIntensity: 0.28,
      transparent: true, opacity: 0.78, roughness: 0.22, metalness: 0.05, depthWrite: false
    });
    const liqSurfMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(liqCol).lerp(new THREE.Color(0xffffff), 0.32),
      transparent: true, opacity: 0.90, side: THREE.DoubleSide, depthWrite: false
    });
    const liqBody = new THREE.Mesh(new THREE.CylinderGeometry(liqR, liqR, 1.0, 48), liqBodyMat);
    liqBody.renderOrder = 3;
    const liqSurf = new THREE.Mesh(new THREE.CircleGeometry(liqR, 48), liqSurfMat);
    liqSurf.rotation.x = -Math.PI / 2;
    liqSurf.renderOrder = 4;
    liqGroup.add(liqBody, liqSurf);
    t.add(liqGroup);
    SIM_TANKS[chemKey] = {
      tag: tagCode, name: isSoda ? 'Soda 48%' : 'Ácido 98%', chem: chemKey,
      level: 1.0, maxH: liqMaxH, group: liqGroup, body: liqBody, surface: liqSurf,
      empty: false, draining: false, color: liqCol
    };

    const ti = {
      tag: tagCode,
      t: `${tagCode} · ${name}`,
      area: areaName,
      svc: isSoda ? SVC.s48.n : SVC.a98.n,
      dn: 'Ø1300 ext × H 1700 mm',
      mat: 'SA 285 Gr.C (1/4")',
      pq: 'V útil = 1,3 m³ · ATM · 20/50 °C',
      d: 'Cilíndrico vertical fondo plano y techo abulonado removible · gemelos mecánicos (CTSN-EN-DWG-260319-MEC02)'
    };

    put(t, at(new THREE.Mesh(new THREE.CylinderGeometry(R, R, H, 72, 1, true), shellM), 0, H / 2, 0), ti, 'tk');
    put(t, at(cylY(R, 0.0064, shellM), 0, 0.0032, 0), { t: 'Fondo plano 1/4"', area: areaName, mat: 'SA 285 Gr.C' }, 'tk');

    // Aro superior L 50×50×5 (DoubleSide, sin z-fighting con junta)
    put(t, at(new THREE.Mesh(new THREE.CylinderGeometry(R + 0.001, R + 0.001, 0.05, 72, 1, true), STEEL_DS), 0, H - 0.025, 0), {
      t: 'Perfil L 50 × 50 × 5', area: areaName, d: 'Aro superior de apoyo de tapa abulonada'
    }, 'tk');
    const ringGeo = new THREE.RingGeometry(R, R + 0.05, 72);
    const ringMesh = put(t, at(new THREE.Mesh(ringGeo, STEEL_DS), 0, H - 0.001, 0), { t: 'Ala superior Perfil L 50×50×5', area: areaName }, 'tk');
    ringMesh.rotation.x = -Math.PI / 2;

    // Junta anular hueca de PTFE expandido (Ø1345 ext × Ø1300 int × 3 mm — NO tapa vista translúcida!)
    const gShape = new THREE.Shape();
    gShape.absarc(0, 0, 0.6725, 0, Math.PI * 2, false);
    const gHole = new THREE.Path();
    gHole.absarc(0, 0, 0.650, 0, Math.PI * 2, true);
    gShape.holes.push(gHole);
    const gGeo = new THREE.ExtrudeGeometry(gShape, { depth: 0.003, bevelEnabled: false, curveSegments: 64 });
    gGeo.rotateX(-Math.PI / 2);
    put(t, at(new THREE.Mesh(gGeo, GASK), 0, H + 0.0005, 0), {
      t: 'Junta anular PTFE expandido', area: areaName, d: 'Ø ext. 1345 × Ø int. 1300 × 3 mm (anular)'
    }, 'tk');

    // Tapa plana abulonada + 16 bulones sobre Ø1360
    const lidM = WHITE.clone();
    lidM.side = THREE.DoubleSide;
    ghostMats.push(lidM);
    put(t, at(cylY(R + 0.05, 0.0064, lidM), 0, H + 0.007, 0), {
      t: 'Tapa plana abulonada 1/4"', area: areaName, mat: 'SA 285 Gr.C', d: '16 agujeros Ø13 equirrepartidos sobre Ø1360 mm'
    }, 'tk');

    for (let i = 0; i < 16; i++) {
      const d = tdir(i * 22.5 + 11.25).multiplyScalar(0.680);
      put(t, at(cylY(0.006, 0.04, STEEL), d.x, H, d.z), { t: 'Bulón de tapa SA 193 B7', area: areaName, d: '16 bulones sobre Ø1360' }, 'tk');
      put(t, at(cylY(0.011, 0.008, STEEL), d.x, H + 0.014, d.z), null, 'tk');
    }

    // Franjas de identificación (+1200..+1500) — CORREGIDAS con fotos de obra 10/12/2026 y cartel de colores de la planta:
    //   Soda cáustica 48 %: Violeta / Amarillo / Violeta  ·  Ácido sulfúrico 98 %: Violeta / Rojo / Violeta
    const bandMid = isSoda ? YEL : RED;
    const bandDesc = isSoda
      ? 'Violeta / Amarillo / Violeta (Soda cáustica 48 % · cartel de colores de la planta · visto en obra 10/12/2026)'
      : 'Violeta / Rojo / Violeta (Ácido sulfúrico 98 % · cartel de colores de la planta · visto en obra 10/12/2026)';
    [[1.2, VIO], [1.3, bandMid], [1.4, VIO]].forEach(([y, mat]) => {
      const bm = mat.clone();
      bm.side = THREE.DoubleSide;
      ghostMats.push(bm);
      put(t, at(new THREE.Mesh(new THREE.CylinderGeometry(R + 0.0022, R + 0.0022, 0.10, 72, 1, true), bm), 0, y + 0.05, 0), {
        t: 'Franja de identificación química', area: areaName, d: '3 franjas de 100 mm (+1200..+1500) · ' + bandDesc
      }, 'tk');
    });

    // Boquillas laterales (cotas geométricamente coherentes confirmadas por usuario!)
    const nOD = { '3/4"': 0.0267, '1"': 0.0334, '1 1/4"': 0.0422, '1 1/2"': 0.0483, '2"': 0.0603 };
    const nFL = { '3/4"': 0.099,  '1"': 0.108,  '1 1/4"': 0.117,  '1 1/2"': 0.127,  '2"': 0.152 };
    const NOZZLES = [
      ['A',  135, 1.590, '1"',     'Entrada químico · buzo interno hasta +100 mm'],
      ['G1', 300, 1.390, '3/4"',   'Indicador externo nivel superior (cota corregida +1390)'],
      ['H',  210, 1.536, '1"',     'Retorno desde skid (¡nota: skid sale en 1½" → req. red. 1½"×1"!)'],
      ['C',  240, 0.348, '1 1/2"', 'Rebalse · tubo interno con embudo a +1500 mm'],
      ['B',  270, 0.198, '1 1/4"', 'Salida a skid · codo interno a +63 mm (¡nota: skid entra en 1½"!)'],
      ['G2', 300, 0.200, '3/4"',   'Indicador externo nivel inferior'],
      ['J',  150, 0.350, '2"',     'Sensor de temperatura'],
      ['D',  210, 0.035, '1"',     'Vaciado de fondo · 100 mm int. / 200 mm ext.']
    ];

    NOZZLES.forEach(([L, th, y, dn, desc]) => {
      const d = tdir(th);
      const a = d.clone().multiplyScalar(R - 0.01).setY(y);
      const b = d.clone().multiplyScalar(R + (L === 'D' ? 0.20 : 0.10)).setY(y); // proyección 750 al CL (850 en D)
      const info = {
        tag: `${tagCode}-${L}`,
        t: `Boquilla ${L} (${tagCode})`,
        area: areaName,
        dn: `${dn} · 150# RF Sch.80`,
        mat: 'SA 105 / SA 53 Gr.A',
        d: `${desc} · orientación ${th}° · elevación +${Math.round(y * 1000)} mm s/fondo`
      };
      pipe(t, a, b, nOD[dn], STEEL, info, 'tk');
      const fl = new THREE.Mesh(new THREE.CylinderGeometry(nFL[dn] / 2, nFL[dn] / 2, 0.02, 24), STEEL);
      fl.position.copy(b);
      fl.quaternion.setFromUnitVectors(UP, d);
      put(t, fl, { ...info, tag: undefined }, 'tk');
      addSnap(t, b, `${tagCode} Boquilla ${L} (${dn})`);
      label(t, L, b.clone().add(d.clone().multiplyScalar(0.065)).setY(y + 0.065), 'lbl noz', 'noz', 'tk');
    });

    // Boquilla K (90°, +200 mm, media cupla 1" Cl.3000)
    {
      const d = tdir(90), p = d.clone().multiplyScalar(R + 0.02).setY(0.20);
      const kInfo = { tag: `${tagCode}-K`, t: `Boquilla K (${tagCode})`, area: areaName, dn: '1" Cl.3000 BSP', d: 'Sensor de nivel muy bajo · 90° · +200 mm' };
      const km = put(t, at(cylY(0.022, 0.042, STEEL), p.x, p.y, p.z), kInfo, 'tk');
      km.quaternion.setFromUnitVectors(UP, d);
      addSnap(t, p, `${tagCode} Boquilla K (1")`);
      label(t, 'K', p.clone().add(d.clone().multiplyScalar(0.075)).setY(0.265), 'lbl noz', 'noz', 'tk');
    }

    // Boquillas en tapa E (2", R=350 a 90°) y F (1", centro)
    [
      ['E', 0.35, 270, '2"', 'Retorno del skid (tapa girada en obra 12/12)', 0.152],
      ['F', 0,    0,  '1"', 'Venteo atmosférico', 0.108]
    ].forEach(([L, r, th, dn, desc, f]) => {
      const d = tdir(th).multiplyScalar(r);
      const topPos = new V(d.x, H + 0.10, d.z);
      const info = { tag: `${tagCode}-${L}`, t: `Boquilla ${L} (${tagCode})`, area: areaName, dn: `${dn} · 150# RF`, d: `${desc} · en tapa · cuello 100 mm` };
      pipe(t, new V(d.x, H, d.z), topPos, nOD[dn], STEEL, info, 'tk');
      put(t, at(cylY(f / 2, 0.02, STEEL), d.x, H + 0.10, d.z), { ...info, tag: undefined }, 'tk');
      addSnap(t, topPos, `${tagCode} Boquilla ${L} (${dn})`);
      label(t, L, new V(d.x, H + 0.18, d.z), 'lbl noz', 'noz', 'tk');
    });

    const rotY = (m, d) => { m.rotation.y = Math.atan2(d.x, d.z); };

    // Pos. 1: 2 orejas de izaje (90° y 270°)
    [90, 270].forEach(th => {
      const d = tdir(th), p = d.clone().multiplyScalar(R + 0.032).setY(H - 0.075);
      const o = put(t, at(box(0.0095, 0.10, 0.068, STEEL), p.x, p.y, p.z), { t: 'Oreja de izaje', area: areaName, bom: 'Pos. 1 (2 pzs)', d: 'Chapa 3/8" + ref. 3/16", agujero Ø26' }, 'tk');
      rotY(o, d);
      const e = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.009, 8, 20), STEEL);
      e.position.copy(d.clone().multiplyScalar(R + 0.068).setY(H - 0.055));
      e.rotation.y = Math.atan2(d.x, d.z) + Math.PI / 2;
      put(t, e, null, 'tk');
    });

    // Pos. 2: Apoyo para desecador a 180°, +750 mm (cota coherente corregida!)
    {
      const d = tdir(180), p = d.clone().multiplyScalar(R + 0.155).setY(0.750);
      const s = put(t, at(box(0.30, 0.0064, 0.315, STEEL), p.x, p.y, p.z), {
        tag: `${tagCode}-DESEC`, t: 'Apoyo para desecador', area: areaName, bom: 'Pos. 2',
        d: 'Ménsula 315 × 300 × 1/4" a 180° · +750 mm s/fondo (corregida) · 4 ag. Ø10'
      }, 'tk');
      rotY(s, d);
      const q = d.clone().multiplyScalar(R + 0.105).setY(0.650);
      const gu = put(t, at(box(0.0064, 0.195, 0.21, STEEL), q.x, q.y, q.z), null, 'tk');
      rotY(gu, d);
    }

    // Pos. 3: Placa de identificación a 0°, +700 mm CON ALAS DE 45 mm soldadas al cuerpo (cero flotación!)
    {
      const d = tdir(0), p = d.clone().multiplyScalar(R + 0.045).setY(0.70);
      const pl = put(t, at(box(0.27, 0.20, 0.004, INOX), p.x, p.y, p.z), {
        t: 'Placa de identificación', area: areaName, bom: 'Pos. 3', mat: 'Ac. Inoxidable',
        d: '270 × 200 × 1/8" con alas laterales de 45 mm soldadas a envolvente · 0° · +700 mm'
      }, 'tk');
      rotY(pl, d);
      // Alas laterales 45 mm vinculando placa a envolvente
      const tang = new V(-d.z, 0, d.x);
      [-0.132, 0.132].forEach(off => {
        const wp = d.clone().multiplyScalar(R + 0.020).addScaledVector(tang, off).setY(0.70);
        const wing = put(t, at(box(0.004, 0.195, 0.052, STEEL), wp.x, wp.y, wp.z), null, 'tk');
        rotY(wing, d);
      });
    }

    // Pos. 4: 4 orejas de anclaje a 45/135/225/315 sobre Ø1428 mm (alineado con Pos. 5 de base!)
    [45, 135, 225, 315].forEach(th => {
      const d = tdir(th), p = d.clone().multiplyScalar(R + 0.068).setY(0.090);
      const s = put(t, at(box(0.11, 0.0095, 0.135, STEEL), p.x, p.y, p.z), {
        t: 'Oreja de anclaje tanque', area: areaName, bom: 'Pos. 4 (4 pzs)',
        d: 'Ménsula 3/8" a +90 mm + cartelas 1/4" · agujero Ø18 sobre Ø1428 mm alineado con base'
      }, 'tk');
      rotY(s, d);
      const tang = new V(-d.z, 0, d.x);
      [-0.045, 0.045].forEach(off => {
        const q = d.clone().multiplyScalar(R + 0.048).addScaledVector(tang, off).setY(0.045);
        const c = put(t, at(box(0.0064, 0.088, 0.095, STEEL), q.x, q.y, q.z), null, 'tk');
        rotY(c, d);
      });
    });

    // Pos. 5: Puesta a tierra (~130°, +50 mm)
    {
      const d = tdir(130), p = d.clone().multiplyScalar(R + 0.032).setY(0.050);
      const pt = put(t, at(box(0.0064, 0.050, 0.065, M(0xc47b3a, { metalness: 0.7 })), p.x, p.y, p.z), {
        t: 'Borne puesta a tierra', area: areaName, bom: 'Pos. 5', d: 'Planchuela 2" × 1/4" (50 × 65 mm) a 130° · agujero Ø15'
      }, 'tk');
      rotY(pt, d);
    }

    // Internos del tanque — TODOS con layer='int' explícito (no dependen de 'pip'!)
    const ins = new THREE.Group();
    ins.userData.layer = 'int';
    t.add(ins);
    {
      const d = tdir(240), x = d.clone().multiplyScalar(0.50);
      run(ins, [d.clone().multiplyScalar(R).setY(0.348), x.clone().setY(0.348), x.clone().setY(1.40)], 40, STEEL, {
        t: 'Caño interno de rebalse (C)', area: areaName, dn: '1½" Sch.80', d: 'Sube en R=500 hasta embudo Ø120 con borde en +1500 mm'
      }, 'int');
      put(ins, at(new THREE.Mesh(new THREE.CylinderGeometry(0.060, 0.024, 0.10, 22, 1, true), STEEL_DS), x.x, 1.45, x.z), {
        t: 'Embudo de rebalse', area: areaName, d: 'Ø120 × H 100 mm · nivel máximo +1500 mm'
      }, 'int');
      const s = x.clone().add(d.clone().multiplyScalar(0.075)).setY(1.25);
      const br = put(ins, at(box(0.076, 0.0064, 0.14, STEEL), s.x, s.y, s.z), { t: 'Soporte interno rebalse', area: areaName, d: 'PL 3" × 1/4" × 76 a +1250' }, 'int');
      rotY(br, d);
    }
    {
      const d = tdir(135), x = d.clone().multiplyScalar(0.50);
      run(ins, [d.clone().multiplyScalar(R).setY(1.590), x.clone().setY(1.590), x.clone().setY(0.100)], 25, STEEL, {
        t: 'Caño buzo de entrada (A)', area: areaName, dn: '1" Sch.80', d: 'Baja en R=500 hasta +100 mm (corte 45°) · orificio antisifón Ø20'
      }, 'int');
      const s = x.clone().add(d.clone().multiplyScalar(0.075)).setY(0.40);
      const br = put(ins, at(box(0.083, 0.0064, 0.14, STEEL), s.x, s.y, s.z), { t: 'Soporte interno buzo', area: areaName, d: 'PL 3" × 1/4" × 83 a +400' }, 'int');
      rotY(br, d);
    }
    {
      const d = tdir(270), x = d.clone().multiplyScalar(0.53);
      run(ins, [d.clone().multiplyScalar(R).setY(0.198), x.clone().setY(0.198), x.clone().setY(0.063)], 32, STEEL, {
        t: 'Succión interna (B)', area: areaName, dn: '1¼" Sch.80', d: 'Codo interno hacia abajo 135 mm (extremo a +63 mm del fondo)'
      }, 'int');
    }
    {
      const d = tdir(210);
      pipe(ins, d.clone().multiplyScalar(R).setY(0.035), d.clone().multiplyScalar(R - 0.10).setY(0.035), 25, STEEL, {
        t: 'Tramo interno vaciado (D)', area: areaName, dn: '1" Sch.80', d: 'Penetra 100 mm rasante al fondo'
      }, 'int');
    }

    label(t, `${tagCode} · ${isSoda ? 'Soda 48%' : 'Ácido 98%'}`, new V(0, H + 0.42, 0), 'lbl big', 'lab', 'tk');
    return t;
  }

