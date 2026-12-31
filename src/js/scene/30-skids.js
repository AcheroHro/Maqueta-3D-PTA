// @parte scene.js · 30-skids · skids de dilución, implantación y skids desde los PCF de Plant 3D. No corre suelta: build.py junta las partes en orden y saca esta línea.
  /* ========================================================================
     4. SKIDS DE DILUCIÓN (AE-63-PP-000867/879/881/882/885 + PD-000866)
        — CERO COLISIONES, EMBUDO ABIERTO CENTRAL, B=1205 SODA, AIRE 1/2",
          VÁLVULA SALIDA VACIADO, TIE-INS ACOTADOS Y FLUJOS P&ID
     ======================================================================== */
  const pendingFlows = []; // { group, mode, chem, color, pts, speed }
  const ergMarkers = [];   // { group, pos, text, type }

  function buildSkid(g, v, tx, areaName) {
    const s = new THREE.Group();
    g.add(s);

    const I = 200;      // Plano frontal / operación (+Z_skid → -X_global hacia guía alta)
    const P = -200;     // Plano trasero / purga-aire (-Z_skid → +X_global hacia canal)
    const H = v.H;      // 208 Ácido | 129 Soda
    const R = v.R;      // 1513 Ácido | 1593 Soda (B=1205 corregida!)
    const BY = v.BY;    // 1805 Ácido | 1807 Soda
    const MN = 2067;    // Línea superior Agua Demi / Dilución
    const AH = 1320;    // Colector Aire Instrumentos 1/2"
    const AI = 1200;    // Entrada Aire Instrumentos 1/2"
    const DIS = 1132;   // Ramal alivio/purga bombas hacia embudo
    const SUC = 587;    // Purga succión bombas
    const PB = 737;     // Plano superior chapa apoyo bombas (84j)
    const VL = 415;     // Altura válvulas diafragma verticales
    const PHEAD = 165;  // Plano Z del cabezal hidráulico Grundfos DMX (delante del pedestal 84h/84i → 0 colisión!)
    const FUN_X = 1508; // Eje embudo abierto central (f0 + 1272,5 = 1508,5 mm s/000885)
    const FUN_TOP = H + 875; // Borde superior embudo abierto (+1083 Ácido / +1004 Soda)

    const ac = v.soda ? 'A53B Sch.40 + Tracing/Aisl.' : 'CPVC Sch.80';
    const dilMat = v.soda ? 'A53B Sch.40' : 'A53B Sch.40 + HRL 4 mm';
    const c98 = M(SVC[v.k98].c), cdem = M(SVC.dem.c), cdil = M(SVC[v.kdil].c), cair = M(SVC.air.c), cvac = M(SVC.vac.c);
    const n98 = SVC[v.k98].n, ndil = SVC[v.kdil].n;
    const dv = v.soda ? 'Saunders tipo A · Hypalón (HRL s/BOM)' : 'Saunders tipo A · Vitón (HRL)';
    const X = new V(1, 0, 0), Y = new V(0, 1, 0), op = { op: 1 }, opd = { op: 1, down: 1 };

    const T = (t, d, extra = {}) => Object.assign({ t, d, area: areaName }, extra);
    const vv = (x, y, z, dn, t, d, extra = {}) => comp(s, 'diaph', mm(x, y, z), Y, dn, T(t, d, extra));

    // ===== ESTRUCTURA (AE-63-PP-000885) con calzas PTFE niveladas a pendiente 1,4 %
    const f0 = 236;
    const extAcid = v.soda ? 0 : 361; // modif. 16/12 Skid Ácido: alargue larguero UPN 100 y Col. 4 al centro del niple 3" L=91 mm (X=5682 mm)
    const baseLen = 5135 + extAcid;
    const cols = [f0 + 50, f0 + 1480, f0 + 2800, f0 + 5085 + extAcid]; // Ácido Col.4 = 5682 mm (niple 3" 5637..5728); Soda = 5321 mm
    const pumpXs = [841, 2137];
    const hCenter = hLocal(tx);
    const SHIM_BASE = OBRA_CFG.ptfeSkid; // skid PTFE 3 mm (dato del usuario 12/12/2026) · antes NPT+0 a +15 mm sobre hLocal(tx) → calza PTFE 10..20 mm acuñada

    // Larguero longitudinal base 84a: UPN 100 real (alma arriba en +50, alas abajo tocando 0)
    upn(s, 100, baseLen / 1000, 'x_down', new V((f0 + baseLen / 2) / 1000, 0.050, 0), 1, T(`Larguero base UPN 100 L=${baseLen}`, `Pos. 84a · alma arriba, alas abajo · sobre NPT+0 del skid${extAcid ? ' (extendido en obra hacia salida ácido diluido)' : ''}`, { bom: 'Pos. 84a', mat: 'Acero F-24' }), 'est');

    // Travesaños 84b (8 pares = 16 semitravesaños que NO se superponen a 84a) + orejas 84c + calzas PTFE + anclajes Fischer
    const crossXs = [...cols, pumpXs[0] - 80, pumpXs[0] + 80, pumpXs[1] - 80, pumpXs[1] + 80];
    crossXs.forEach((x, idx) => {
      const xm = x / 1000;
      // Semitravesaños UPN 100 L=200 a cada lado del larguero (|Z| = 0.052..0.250 → cero z-fighting con 84a!)
      [-1, 1].forEach(sz => {
        upn(s, 100, 0.198, 'z_down', new V(xm, 0.050, sz * 0.151), 1, T('Semitravesaño UPN 100 L=200', 'Pos. 84b · 16 piezas (8 pares)', { bom: 'Pos. 84b', mat: 'Acero F-24' }), 'est');
        // Oreja de anclaje PNL 2"×1/4" (|Z| = 0.250..0.300)
        put(s, at(box(0.095, 0.008, 0.052, FRAME), xm, 0.004, sz * 0.275), T('Oreja de anclaje PNL 2"×1/4"', 'Pos. 84c · agujero Ø12 a ±280 mm (560 entre ejes)', { bom: 'Pos. 84c' }), 'est');
        // Varilla anclaje químico Fischer M10×120 empotrando en hormigón
        put(s, at(cylY(0.0055, 0.120, STEEL), xm, -0.042, sz * 0.280), T('Anclaje químico Fischer FIS VS 300 T', 'Pos. 85/86 · varilla M10 × 120 mm (empotramiento 100 mm)', { bom: 'Pos. 85/86' }), 'est');
        put(s, at(cylY(0.010, 0.008, STEEL), xm, 0.012, sz * 0.280), null, 'est');
      });

      // Calza PTFE acuñada bajo cada travesaño copiando la pendiente transversal 1,4 %
      // En skid rotado -pi/2: x_global = tx - z_skid
      const z0 = -0.30, z1 = 0.30;
      const bZ0 = -SHIM_BASE, bZ1 = -SHIM_BASE;   // PTFE plano 3 mm (corrección 13/12: con 3 mm no copia la pendiente)
      put(s, slopedBox(xm - 0.052, xm + 0.052, z0, z1, bZ0, bZ0, bZ1, bZ1, 0, 0, 0, 0, PTFE), T('Suplemento PTFE de skid 3 mm', 'Plano de 3 mm bajo travesaño (dato del usuario 12/12/2026). Con 3 mm no copia la pendiente de 1,4 %: en el borde alto la platea queda unos 1,5 mm sobre el apoyo dibujado; se dejó la altura del skid como está para no mover las conexiones medidas en obra.', { mat: 'PTFE mecanizado' }), 'est');
    });

    // 4 Columnas UPN 100 + Ménsulas SOLO donde existen cañerías (cero U-bolts vacíos!)
    const ub = (x, y, z, dn) => {
      const t = new THREE.Mesh(new THREE.TorusGeometry(OD[dn] / 2 + 0.006, 0.0045, 6, 20, Math.PI), STEEL);
      t.rotation.y = Math.PI / 2;
      put(s, at(t, x / 1000, y / 1000, z / 1000), T('Grampa U-bolt', 'Pos. 64/65/66 · serie STD'), 'est');
    };
    const arm = (x, y, side, info) => put(s, at(box(0.05, 0.05, 0.30, FRAME), x / 1000, (y - 25) / 1000, side * 0.15), info, 'est');

    cols.forEach((x, ci) => {
      upn(s, 100, 2.085, 'y', new V(x / 1000 - 0.025, 0.05 + 1.0425, 0), 1, T(`Columna ${ci + 1} UPN 100 L=2085`, `Pos. 84g · tope +2135 mm · X=${x} mm`, { bom: 'Pos. 84g', mat: 'Acero F-24' }), 'est');

      // Nivel Agua Demi / Dilución (las 4 columnas)
      const dnTop = ci < 2 ? 50 : 80;
      arm(x, MN - OD[dnTop] / 2, 1, T('Ménsula PNL 2" L=350 (Agua/Dilución)', 'Pos. 84f · nivel +2067 mm', { bom: 'Pos. 84f' }));
      ub(x, MN, I, dnTop);

      // Nivel Impulsión (solo Cols 1, 2, 3 — la impulsión termina en x=4372)
      if (ci < 3) {
        arm(x, R - OD[40] / 2, 1, T('Ménsula PNL 2" L=350 (Impulsión)', `Pos. 84f · nivel +${R} mm${v.soda ? ' (cota B=1205 corregida)' : ''}`, { bom: 'Pos. 84f' }));
        ub(x, R, I, 40);
      }

      // Nivel inferior Admisión / Colector Vaciado:
      if (ci < 2) {
        // Cols 1 y 2 tienen admisión (+I) y vaciado (-P)
        put(s, at(box(0.05, 0.05, 0.60, FRAME), x / 1000, (H - OD[40] / 2 - 25) / 1000, 0), T('Travesaño PNL 2" L=600', `Pos. 84d · admisión y colector vaciado (+${H} mm)`, { bom: 'Pos. 84d' }), 'est');
        ub(x, H, I, 40);
        ub(x, H, P, 40);
      } else if (ci === 2) {
        // Col 3 (x=3036): solo colector vaciado (-P), admisión termina en x=2137!
        arm(x, H - OD[40] / 2, -1, T('Ménsula PNL 2" (Colector vaciado)', `Pos. 84d · soporte colector vaciado (+${H} mm)`, { bom: 'Pos. 84d' }));
        ub(x, H, P, 40);
      }

      // Nivel Aire Instrumentos (Cols 1, 2, 3 — termina en x=3182)
      if (ci < 3) {
        arm(x, AH - OD[15] / 2, -1, T('Ménsula PNL 2" L=350 (Aire 1/2")', `Pos. 84f · cabezal aire +${AH} mm`, { bom: 'Pos. 84f' }));
        ub(x, AH, P, 15);
      }
    });

    // Placa soporte FRL (Pos. 84e) vinculada físicamente desde Columna 1 hasta detrás del FRL en Z = -165 (cero flotación!)
    put(s, at(box(0.04, 0.04, 0.165, FRAME), cols[0] / 1000, AI / 1000, -0.0825), T('Brazo soporte FRL', 'Pos. 84e · brazo desde Col. 1 al plano de aire Z=-200'), 'est');
    put(s, at(box(0.095, 0.11, 0.008, FRAME), 0.312, AI / 1000, -0.162), T('Placa soporte FRL 80 × 100', 'Pos. 84e · 2 agujeros Ø6 a 80 mm · montaje directo del FRL', { bom: 'Pos. 84e' }), 'est');

    // Pedestales de bombas (84h/84i/84j) en x = 841, 2137 — sin colisiones con cañerías
    pumpXs.forEach((x, idx) => {
      [[-70, -95], [70, -95], [-70, 95], [70, 95]].forEach(([dx, dz]) =>
        put(s, at(box(0.048, (PB - 62) / 1000, 0.048, FRAME), (x + dx) / 1000, (50 + (PB - 62) / 2) / 1000, dz / 1000), T(`Pata pedestal bomba ${idx === 0 ? v.pa : v.pb}`, 'Pos. 84h · PNL 2"×1/4" L=675 mm', { bom: 'Pos. 84h' }), 'est')
      );
      [220, 470].forEach(y =>
        put(s, at(box(0.19, 0.0095, 0.19, FRAME), x / 1000, y / 1000, 0), T('Chapa rigidizadora 190 × 190 × 3/8"', 'Pos. 84i · refuerzo intermedio pedestal', { bom: 'Pos. 84i' }), 'est')
      );
      put(s, at(box(0.19, 0.012, 0.19, FRAME), x / 1000, (PB - 6) / 1000, 0), T('Chapa soporte de bomba 190 × 190', 'Pos. 84j · plano de apoyo bomba en +737 mm · 4 ag. Ø10 (136×140)', { bom: 'Pos. 84j' }), 'est');
    });

    // Soporte de embudo abierto central (84k + 84l) detrás del embudo en Z = -265 (cero colisión!)
    // 13/12: ménsula 84k y viga 84l soporte del embudo eliminadas (pedido del usuario); el soporte lo define L. Stroppiana
    // Abrazadera envolvente limpia alrededor del cuello del embudo (sin atravesarlo)
    const fClamp = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.007, 8, 28), STEEL);
    fClamp.rotation.x = Math.PI / 2;
    // 13/12: abrazadera del embudo sacada; el embudo va conectado a la cañería de descarga L10 (dato del usuario)

    // ===== AGUA DEMI → DILUCIÓN (plano operación Z=+200, Y=+2067)
    const pfx = v.soda ? 'S' : 'A';
    const mi = T('Línea Agua Desmineralizada', `2" → 1½" → 3" Sch.40 A53B · +2067 mm · Q = ${v.qad}`, { svc: SVC.dem.n, dn: '2"–3"', mat: 'A53B Sch.40', pq: `${v.qad} @ 4,5 kg/cm²` });
    const md = T(`Línea Dilución · ${ndil}`, `3" → 4" → 3" ${dilMat} · +2067 mm · Q = ${v.qout}`, { svc: ndil, dn: '3"–4"', mat: dilMat, pq: `${v.qout} @ 4,5 kg/cm²` });
    const pm = x => mm(x, MN, I);

    run(s, [pm(0), pm(1940)], 50, cdem, mi);
    reducer(s, pm(1940), pm(2045), 50, 40, cdem, T('Reducción 2" × 1½"', 'Pos. 11 · transición a caudalímetro Vortex', { bom: 'Pos. 11', dn: '2"×1½"' }));
    run(s, [pm(2045), pm(2900)], 40, cdem, T('Tramo recto 1½" Vortex', 'Pos. 12 · 600 mm aguas arriba + 200 mm aguas abajo', { dn: '1½"', mat: 'A53B Sch.40' }));
    reducer(s, pm(2900), pm(2990), 40, 80, cdem, T('Reducción concéntrica 3" × 1½"', 'Pos. 17', { bom: 'Pos. 17', dn: '3"×1½"' }));
    run(s, [pm(2990), pm(4372)], 80, cdem, mi);
    run(s, [pm(4372), pm(4737)], 80, cdil, md);
    reducer(s, pm(4737), pm(4840), 80, 100, cdil, T('Reducción excéntrica 4" × 3"', 'Pos. 34', { bom: 'Pos. 34', dn: '4"×3"' }));
    run(s, [pm(4840), pm(5150)], 100, cdil, T('Tramo 4" celda de concentración', 'Pos. 35 · aloja sensor inductivo E+H CL50D', { bom: 'Pos. 35', dn: '4"', mat: dilMat }));
    reducer(s, pm(5150), pm(5240), 100, 80, cdil, T('Reducción excéntrica 4" × 3"', 'Pos. 34', { bom: 'Pos. 34', dn: '4"×3"' }));
    run(s, [pm(5240), pm(5925)], 80, cdil, md);

    // Tie-in Entrada Agua Demi (AD1 / AD2)
    comp(s, 'tie', pm(8), X, 50, T(`Límite Batería ${v.adTag}`, `Entrada Agua Demi · brida 2" 150# RF (Pos. 2)`, { tag: `TI-${v.adTag}`, svc: SVC.dem.n, dn: '2" 150# RF', pq: `${v.qad} @ 4,5 kg/cm²`, bom: 'Pos. 2' }), { layer: 'tie' });
    addSnap(s, pm(8), `Tie-In ${v.adTag} (2")`);
    label(s, `TI ${v.adTag} (2")`, mm(-90, MN + 125, I), 'lbl ti', 'tie');

    comp(s, 'ball', pm(107), X, 50, T('Válvula esférica manual 2"', 'Bloqueo entrada agua demi · Valbol 82 · E1BAC304T', { tag: `HV-${pfx}01`, dn: '2"', bom: 'Pos. 5' }), opd);
    comp(s, 'actball', pm(523), X, 50, T(`Válvula ON/OFF ${v.cvAd}`, 'Esférica 2" actuador neumático doble efecto + caja manual', { tag: v.cvAd, dn: '2"', bom: 'Pos. 6', svc: SVC.dem.n }));
    comp(s, 'tee', pm(756), X, 50, T('Tee 2" derivación bypass', 'Pos. 7', { bom: 'Pos. 7', dn: '2"' }));
    comp(s, 'ball', pm(987), X, 50, T('Bloqueo pre-reguladora 2"', 'E1BAC304T', { tag: `HV-${pfx}02`, dn: '2"', bom: 'Pos. 5' }), opd);
    comp(s, 'globe', pm(1206), X, 50, T(`Válvula reguladora ${v.fv}`, 'Samson 3241 NPS 2 CF8M + actuador 3277-120 + pos. 3730-0', { tag: v.fv, dn: '2"', bom: 'Pos. 9', svc: SVC.dem.n, pq: v.qad }));
    comp(s, 'ball', pm(1564), X, 50, T('Bloqueo post-reguladora 2"', 'E1BAC304T', { tag: `HV-${pfx}03`, dn: '2"', bom: 'Pos. 5' }), opd);
    comp(s, 'tee', pm(1874), X, 50, T('Tee 2" retorno bypass', 'Pos. 7', { bom: 'Pos. 7', dn: '2"' }));
    comp(s, 'vortex', pm(2685), X, 40, T(`Caudalímetro Vortex ${v.ft}`, 'E+H Prowirl D 200 1½" wafer · lazo control caudal FC', { tag: v.ft, dn: '1½" wafer', bom: 'Pos. 16', svc: SVC.dem.n }));
    comp(s, 'tee', pm(3229), X, 80, T('Tee 3"×1½" drenaje agua demi', 'Bajada a colector vaciado', { dn: '3"×1½"' }));
    comp(s, 'butterfly', pm(3467), X, 80, T(`Válvula mariposa ON/OFF ${v.cvBf}`, 'Valbol CBL 3" wafer NC · actuador neumático + ZSA/ZSC', { tag: v.cvBf, dn: '3" wafer', bom: 'Pos. 22', svc: SVC.dem.n }));
    comp(s, 'diaph', pm(3811), X, 80, T('Válvula diafragma 3" bloqueo', `${dv} · volante frente operación`, { tag: `HV-${pfx}04`, dn: '3"', bom: 'Pos. 24' }), op);
    comp(s, 'check', pm(4070), X, 80, T('Válvula retención 3"', v.soda ? 'Clapeta wafer R2WH1304 (Pos. 71)' : 'Diafragma ebonitada RD2BH2V (Pos. 25)', { tag: `CK-${pfx}01`, dn: '3"', bom: v.soda ? 'Pos. 71' : 'Pos. 25' }));
    comp(s, 'tee', pm(4372), X, 80, T(`Te de dilución ${v.td}`, `ASTM A536 Cl.125 · ${v.soda ? 'sin ebonitar' : 'HRL 4 mm'} · punto de mezcla`, { tag: v.td, dn: '3"', bom: 'Pos. 26', svc: ndil }));
    comp(s, 'gauge', pm(4635), X, 80, T(`Manómetro ${v.pi}`, 'Ashcroft 45 0–10 kg/cm² + amortiguador AM1 + sello PTFE 69M + válv. ½"', { tag: v.pi, dn: '½"', bom: 'Pos. 30–33', pq: '0–10 kg/cm²' }));
    comp(s, 'cell', pm(4908), X, 100, T(`Celda concentración ${v.ct}`, 'E+H CL50D-AA6D21 en caño 4" con brida ciega 3" Cl.300', { tag: v.ct, dn: '4" / brida 3"', bom: 'Pos. 36–37', svc: ndil }));
    comp(s, 'tap', pm(5089), X, 15, T(`Toma de muestra ${pfx}`, 'Válvula diafragma ½" + cupla y tapón', { tag: `SC-${pfx}`, dn: '½"', bom: 'Pos. 30/38' }));
    comp(s, 'diaph', pm(5621), X, 80, T('Válvula diafragma 3" salida', `${dv} · bloqueo salida a proceso`, { tag: `HV-${pfx}05`, dn: '3"', bom: 'Pos. 24' }), op);
    comp(s, 'tap', pm(5826), X, 15, T('Venteo salida', 'Cupla ½" S3000 + tapón', { dn: '½"', bom: 'Pos. 38/39' }));

    // Tie-in Salida Diluida (AD+AS / AD+SC)
    comp(s, 'tie', pm(5915), X, 80, T(`Límite Batería ${v.outTag}`, `Salida ${v.out} · brida 3" 150# RF`, { tag: `TI-${v.outTag}`, svc: ndil, dn: '3" 150# RF', mat: dilMat, pq: `${v.qout} @ 4,5 kg/cm²` }), { layer: 'tie' });
    addSnap(s, pm(5915), `Tie-In ${v.outTag} (3")`);
    label(s, `TI ${v.outTag} (3")`, mm(6040, MN + 125, I), 'lbl ti', 'tie');

    // Bypass reguladora
    run(s, [pm(756), mm(756, BY, I), mm(1874, BY, I), pm(1874)], 50, cdem, T('Bypass reguladora 2"', `Eje +${BY} mm`, { dn: '2"', mat: 'A53B Sch.40' }));
    comp(s, 'ball', mm(1206, BY, I), X, 50, T('Válvula esférica 2" bypass', 'E1BAC304T', { tag: `HV-${pfx}BY`, dn: '2"', bom: 'Pos. 5' }), opd);

    // Alertas ergonómicas para válvulas manuales en línea superior (+2067 mm > 1800 mm)

    // ===== COLECTOR DE VACIADO (plano trasero Z=-200, cota H) + VÁLVULA SALIDA CONFIRMADA (#7)
    const cvInfo = T('Colector de vaciado', `1½" ${ac} · +${H} mm · recibe purgas y embudo central`, { svc: SVC.vac.n, dn: '1½"', mat: ac });
    run(s, [mm(0, H, P), mm(4372, H, P)], 40, cvac, cvInfo);
    comp(s, 'tie', mm(8, H, P), X, 40, T(`Límite Batería Vaciado (${pfx})`, `Salida Colector Vaciado · brida 1½" 150# RF`, { tag: `TI-VAC-${pfx}`, svc: SVC.vac.n, dn: '1½" 150# RF', mat: ac }), { layer: 'tie' });
    addSnap(s, mm(8, H, P), `Tie-In Vaciado ${pfx} (1½")`);
    label(s, `TI VAC (1½")`, mm(-90, H - 70, P), 'lbl ti', 'tie');

    // Válvula fantasma de salida en Colector de Vaciado (incluida según confirmación usuario #7!)
    comp(s, 'diaph', mm(113, H, P), X, 40, T('Válvula diafragma 1½" salida vaciado', `Bloqueo salida colector vaciado · ${dv} (Planta B-B)`, { tag: `HV-VAC-${pfx}`, dn: '1½"', bom: 'Pos. 47/73' }));

    // Helper bajada a colector sin colisionar con línea de impulsión (Z = +105 detrás de impulsión Z = +200!)
    const toColBehind = (x, yTop, lab, tagV) => {
      const zMid = 105; // 95 mm detrás de Z=+200 → CERO colisión con impulsión!
      run(s, [mm(x, yTop, I), mm(x, yTop - 95, I), mm(x, yTop - 95, zMid), mm(x, H, zMid), mm(x, H, P)], 40, cvac, T(`Drenaje ${lab}`, '1½" hacia colector de vaciado (ruteado sin interferir impulsión)', { dn: '1½"' }));
      vv(x, VL, zMid, 40, `Válvula drenaje ${lab}`, `1½" · ${dv}`, { tag: tagV, dn: '1½"', bom: 'Pos. 47/73' });
      comp(s, 'tee', mm(x, H, P), X, 40, T('Tee 1½" colector', 'Pos. 44', { dn: '1½"' }));
      pendingFlows.push({ group: s, mode: 'vac', chem: v.soda ? 'soda' : 'acid', color: SVC.vac.c, pts: [mm(x, yTop, I), mm(x, yTop - 95, I), mm(x, yTop - 95, zMid), mm(x, H, zMid), mm(x, H, P), mm(8, H, P)], speed: 0.65 });
    };

    // Bajada drenaje bypass Agua Demi (1½" continuo, sin salto DN25→DN40)
    run(s, [mm(1874, BY, I), mm(2400, BY, I)], 40, cdem, T('Derivación drenaje bypass', '1½" Sch.40 A53B (con red. 2"×1½")', { dn: '1½"' }));
    toColBehind(2400, BY, 'bypass Agua Demi', `HV-DR1-${pfx}`);
    // Bajada drenaje línea 3" post-Vortex
    toColBehind(3229, MN, 'línea 3" Agua Demi', `HV-DR2-${pfx}`);

    // ===== ADMISIÓN QUÍMICO CONCENTRADO (plano operación Z=+200, cota H)
    const chemCode = v.soda ? 'SC' : 'AS';
    run(s, [mm(0, H, I), mm(2137, H, I)], 40, c98, T(`Admisión ${n98} (${chemCode})`, `1½" ${ac} · +${H} mm · P = 1 kg/cm²`, { svc: n98, dn: '1½"', mat: ac, pq: `${v.qp} @ 1 kg/cm²` }));
    comp(s, 'tie', mm(8, H, I), X, 40, T(`Límite Batería ${chemCode}`, `Entrada ${n98} desde tanque · brida 1½" 150# RF (nota: boquilla B tanque es 1¼")`, { tag: `TI-${chemCode}`, svc: n98, dn: '1½" 150# RF', mat: ac, pq: `${v.qp} @ 1 kg/cm²`, bom: 'Pos. 45' }), { layer: 'tie' });
    addSnap(s, mm(8, H, I), `Tie-In ${chemCode} (1½")`);
    label(s, `TI ${chemCode} (1½")`, mm(-90, H + 115, I), 'lbl ti', 'tie');
    comp(s, 'diaph', mm(113, H, I), X, 40, T(`Bloqueo admisión ${chemCode}`, `1½" · ${dv}`, { tag: `HV-${chemCode}`, dn: '1½"', bom: 'Pos. 47/73' }));

    // ===== BOMBAS DOSIFICADORAS (P-1007A/B y P-1057A/B) — APOYADAS EN +737, CABEZAL EN Z=+165 (CERO COLISIÓN!)
    [[841, 1126, 1093, v.pa], [2137, 1852, 1882, v.pb]].forEach(([x, xPurge, xv, tag], idx) => {
      // Succión: desde colector (x, H, +200) → (x, H, +165) → sube por delante del pedestal hasta cabezal (+770)
      run(s, [mm(x, H, I), mm(x, H, PHEAD), mm(x, 775, PHEAD)], 40, c98, T(`Succión bomba ${tag}`, `1½" ${ac} + red. 1½"×1¼" · eje cabezal Z=+165 mm`, { svc: n98, dn: '1½"→1¼"', mat: ac }));
      vv(x, VL, PHEAD, 40, `Válvula succión ${tag}`, `1½" · ${dv}`, { tag: `HV-S-${tag}`, dn: '1½"', bom: 'Pos. 47/73' });

      // Purga de succión hacia colector trasero
      run(s, [mm(x, SUC, PHEAD), mm(xPurge, SUC, PHEAD), mm(xPurge, SUC, P), mm(xPurge, H, P)], 40, cvac, T(`Purga succión ${tag}`, '1½" hacia colector de vaciado', { dn: '1½"' }));
      vv(xPurge, VL, P, 40, `Válvula purga succión ${tag}`, `1½" · ${dv}`, { tag: `HV-PS-${tag}`, dn: '1½"', bom: 'Pos. 47/73' });
      comp(s, 'tee', mm(xPurge, H, P), X, 40, T('Tee 1½" colector', 'Pos. 44', { dn: '1½"' }));

      // Bomba Grundfos DMX 460-6B: base apoyada FLUSH sobre chapa 84j en Y = PB (+737 mm!)
      const p = new THREE.Group();
      p.position.set(x / 1000, PB / 1000, 0);
      registerTag(p, T(`Bomba dosificadora ${tag}`, v.soda
        ? `Grundfos DMX 460-6B (BOM) · P&ID: ${v.qp} @ 10 kg/cm² · apoyada flush en +737 mm · admisión inferior bridada 1¼" y emisión superior ¾" roscada a cupla red. ¾"×1½" SW (fotos reales 15/12/2026)`
        : `Grundfos DMX 460-6B (BOM) · P&ID: ${v.qp} @ 10 kg/cm² · apoyada flush en +737 mm`, {
        tag, svc: n98, dn: v.soda ? 'Adm. 1¼" brida · Emis. ¾" rosca→1½" SW' : '1¼" conex.', bom: v.soda ? 'Pos. 79' : 'Pos. 51', pq: `${v.qp} @ 10 bar (BOM 6 bar)`
      }), 'val');

      // 14/12–15/12 (fotos reales): Grundfos DMX con motor, caja de engranajes y adaptador negros; cabezal PVDF blanco
      const pBlue = M(0x1a1c1f, { metalness: 0.15, roughness: 0.4 });
      const pGreen = M(0x1d1f22, { metalness: 0.15, roughness: 0.42 });
      const pHead = M(0xf0f0ec, { metalness: 0.0, roughness: 0.42 });
      const pFlGry = M(0x50565e, { metalness: 0.12, roughness: 0.50 });
      const zHead = v.soda ? 0.200 : PHEAD / 1000;   // en Soda, cabezal coaxial con la línea L07/L08 (Z=+200 mm)
      // Base y caja de engranajes apoyada directamente en Y=0 (= +737 mm)
      p.add(at(box(0.165, 0.014, 0.175, BODY), 0, 0.007, 0));
      p.add(at(box(0.155, 0.170, 0.185, pBlue), 0, 0.098, -0.005));
      if (v.soda) {
        // Tapón amarillo de llenado de aceite sobre la caja de engranajes (foto 15/12)
        p.add(at(cylY(0.014, 0.014, M(0xe8be1a, { roughness: 0.38 })), -0.042, 0.188, 0.045));
      }
      // Cuello adaptador hidráulico negro hacia cabezal frontal
      const neckLen = v.soda ? 0.115 : 0.075;
      const neckZ = v.soda ? 0.120 : 0.105;
      p.add(at(cylZ(0.046, neckLen, BODY), 0, 0.120, neckZ));
      // Cabezal hidráulico PVDF blanco (anillo trasero negro + tambor blanco + tapa frontal negra + 6 bulones allen inox)
      p.add(at(cylZ(0.078, 0.012, pBlue), 0, 0.120, zHead - 0.036));
      p.add(at(cylZ(0.076, 0.068, pHead), 0, 0.120, zHead));
      // Puertos inferior (admisión 1¼") y superior (emisión ¾" roscada con tuerca blanca en Soda)
      if (v.soda) {
        p.add(at(cylY(0.026, 0.094, pHead), 0, 0.009, zHead));                      // cuello PVDF blanco inferior hacia brida 1¼" (hasta z=699 mm)
        p.add(at(cylY(0.025, 0.030, pHead), 0, 0.214, zHead));                      // tuerca unión blanca ¾" en tope del cabezal (hasta z=966 mm)
      } else {
        p.add(at(cylY(0.028, 0.168, pHead), 0, 0.120, zHead));
      }
      // Tapa frontal negra con 6 tornillos allen inox
      p.add(at(cylZ(0.070, 0.012, pBlue), 0, 0.120, zHead + 0.039));
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3 + Math.PI / 6;
        p.add(at(cylZ(0.0075, 0.008, INOX), Math.cos(a) * 0.054, 0.120 + Math.sin(a) * 0.054, zHead + 0.049));
      }
      // Torreta cilíndrica negra de purga/alivio sobre el adaptador hidráulico (fotos 15/12)
      p.add(at(box(0.044, 0.010, 0.044, pBlue), 0, 0.168, neckZ + 0.005));
      p.add(at(cylY(0.018, 0.074, pBlue), 0, 0.208, neckZ + 0.005));
      // Actuador eléctrico de carrera ARIS inclinado al costado de la caja (con soporte abierto, etiqueta blanca y botón rojo)
      if (v.soda) {
        const aris = new THREE.Group();
        aris.position.set(0.118, 0.115, 0.015);
        aris.rotation.z = -0.38;
        aris.add(at(box(0.036, 0.010, 0.068, pBlue), -0.036, 0.028, 0));            // soporte abierto superior
        aris.add(at(box(0.036, 0.010, 0.068, pBlue), -0.036, -0.028, 0));           // soporte abierto inferior
        aris.add(at(box(0.068, 0.112, 0.105, pBlue), 0.010, 0, 0));                 // cuerpo caja ARIS
        aris.add(at(box(0.003, 0.076, 0.058, M(0xededeb, { roughness: 0.4 })), 0.0455, 0.004, 0));  // etiqueta blanca
        aris.add(at(cylX(0.0045, 0.005, M(0xd9302a, { roughness: 0.35 })), 0.0465, -0.018, 0.036)); // botón rojo
        p.add(aris);
      } else {
        p.add(at(box(0.05, 0.09, 0.105, pBlue), 0.103, 0.11, 0.01));
        p.add(at(box(0.002, 0.06, 0.07, M(0xe6e7e4, { roughness: 0.4 })), 0.129, 0.115, 0.01));
      }
      // Motor eléctrico vertical superior (Y = 0.18..0.41 sobre PB)
      // Motor TEFC (totalmente cerrado, ventilación exterior): brida C, carcasa aleteada, escudo, cubreventilador
      // con rejilla, caja de bornes con tapa y prensacable, placa de características y cáncamo (detalle 13/12)
      const zM = -0.025;
      p.add(at(cylY(0.058, 0.02, pGreen, 0.05), 0, 0.192, zM));                  // brida C / adaptador
      if (!DET.finGeo) {
        const sh = new THREE.Shape(), N = 28, r0 = 0.064, r1 = 0.078;
        for (let k = 0; k < N; k++) {
          const a = k * Math.PI * 2 / N, wr = 0.0032 / r0, wt = 0.0022 / r1;
          const P = (r, q) => [Math.cos(q) * r, Math.sin(q) * r];
          const pts = [P(r0, a - wr), P(r1, a - wt), P(r1, a + wt), P(r0, a + wr), P(r0, a + Math.PI / N)];
          pts.forEach(([x, y], i) => (k === 0 && i === 0 ? sh.moveTo(x, y) : sh.lineTo(x, y)));
        }
        sh.closePath();
        DET.finGeo = new THREE.ExtrudeGeometry(sh, { depth: 0.16, bevelEnabled: false, curveSegments: 1 });
        DET.finGeo.rotateX(-Math.PI / 2);
      }
      p.add(at(new THREE.Mesh(DET.finGeo, pGreen), 0, 0.202, zM));              // carcasa aleteada 28 aletas
      p.add(at(cylY(0.066, 0.014, pGreen), 0, 0.369, zM));                      // escudo lado ventilador
      p.add(at(cylY(0.075, 0.042, pGreen), 0, 0.397, zM));                      // cubreventilador
      const grBlk = M(0x1c1f22, { metalness: 0.1, roughness: 0.55 });
      p.add(at(cylY(0.064, 0.002, grBlk), 0, 0.4185, zM));                     // rejilla
      [0.058, 0.044, 0.03, 0.016].forEach(r => {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0022, 6, 28), pGreen);
        ring.rotation.x = Math.PI / 2; p.add(at(ring, 0, 0.42, zM));
      });
      p.add(at(box(0.13, 0.003, 0.005, pGreen), 0, 0.42, zM));
      p.add(at(box(0.005, 0.003, 0.13, pGreen), 0, 0.42, zM));
      p.add(at(box(0.056, 0.068, 0.062, pGreen), 0.094, 0.27, zM));            // caja de bornes
      p.add(at(box(0.062, 0.008, 0.068, pGreen), 0.094, 0.308, zM));           // tapa
      p.add(at(cylY(0.008, 0.022, M(0x5b6168)), 0.094, 0.226, zM));             // prensacable
      p.add(at(box(0.002, 0.034, 0.05, M(0xc8cfd6, { metalness: 0.9, roughness: 0.22 })), -0.0795, 0.29, zM)); // placa
      const eye = new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0035, 6, 16), M(0x9aa2a8, { metalness: 0.88, roughness: 0.32 }));
      p.add(at(eye, 0, 0.372, zM - 0.075));                                      // cáncamo
      DET.merge(p);
      p.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
      s.add(p);
      addSnap(s, mm(x, PB + 120, PHEAD), `Cabezal Bomba ${tag}`);
      label(s, tag, mm(x, PB + 485, 0), 'lbl', 'lab', 'val');

      // Descarga bomba: desde tope cabezal (Y = 942, Z = +165) → sube a R → entra en Z = +200
      run(s, [mm(x, 940, PHEAD), mm(x, R, PHEAD), mm(x, R, I)], 40, c98, T(`Descarga bomba ${tag}`, `1½" ${ac} · P = 10 kg/cm²`, { svc: n98, dn: '1½"', mat: ac, pq: `${v.qp} @ 10 kg/cm²` }));
      vv(x, 1320, PHEAD, 40, `Válvula descarga ${tag}`, `1½" · ${dv}`, { tag: `HV-D-${tag}`, dn: '1½"', bom: 'Pos. 47/73' });
      comp(s, 'tee', mm(x, DIS, PHEAD), Y, 40, T('Tee 1½" alivio a embudo', 'Pos. 44', { dn: '1½"' }));
      comp(s, 'tee', mm(x, R, I), X, 40, T('Tee 1½" colector impulsión', 'Pos. 44', { dn: '1½"' }));

      // Ramal de alivio/purga de descarga hacia el EMBUDO ABIERTO CENTRAL (Z = -200) con caída libre (air gap!)
      const dropX = idx === 0 ? FUN_X - 36 : FUN_X + 36;
      const ptsRel = [
        mm(x, DIS, PHEAD),
        mm(x, DIS, I),
        mm(dropX, DIS, I),
        mm(dropX, DIS, P),
        mm(dropX, FUN_TOP + 45, P) // air gap de 45 mm sobre el borde del embudo abierto!
      ];
      run(s, ptsRel, 40, c98, T(`Alivio / calibración ${tag} a embudo`, '1½" · descarga visible con salto de aire sobre embudo abierto central', { svc: n98, dn: '1½"', mat: ac }));
      comp(s, 'diaph', mm(xv, DIS, I), X, 40, T(`Válvula alivio ${tag}`, `1½" · ${dv} · hacia embudo central`, { tag: `HV-AL-${tag}`, dn: '1½"', bom: 'Pos. 47/73' }), op);

      // Flujos P&ID de dilución y retorno para AMBAS bombas (A y B), controlados por encendido/apagado de bomba y válvulas
      const ch = v.soda ? 'soda' : 'acid';
      pendingFlows.push({
        id: `pump_${tag}_dil`, parentId: `suc_${ch}_dil`, pumpTag: tag,
        group: s, mode: 'dil', chem: ch, color: SVC[v.k98].c,
        pts: [mm(8, H, I), mm(x, H, I), mm(x, H, PHEAD), mm(x, R, PHEAD), mm(x, R, I), mm(4372, R, I), mm(4372, MN, I)],
        speed: 0.72
      });
      pendingFlows.push({
        id: `pump_${tag}_ret`, parentId: `suc_${ch}_ret`, pumpTag: tag,
        group: s, mode: 'ret', chem: ch, color: SVC[v.k98].c,
        pts: [mm(8, H, I), mm(x, H, I), mm(x, H, PHEAD), mm(x, R, PHEAD), mm(x, R, I), mm(8, R, I)],
        speed: 0.78
      });
      pendingFlows.push({
        id: `pump_${tag}_vac`, pumpTag: tag,
        group: s, mode: 'vac', chem: ch, color: SVC[v.k98].c,
        pts: [...ptsRel, mm(FUN_X, FUN_TOP - 150, P), mm(FUN_X, H, P), mm(8, H, P)],
        speed: 0.62
      });
    });

    // ===== EMBUDO ABIERTO CENTRAL (corregido s/P&ID 000866 y Montaje 000879/000882!)
    {
      const fg = new THREE.Group();
      const fInfo = T('Embudo abierto central de purga/alivio', v.soda ? 'Reducciones 6"×3" + 3"×1½" A234 WPB · descarga abierta con salto de aire a colector vaciado' : 'Reducciones 6"×2" + 2"×1½" CPVC Sch.80 · descarga abierta con salto de aire a colector vaciado', {
        tag: `EMB-${pfx}`, svc: SVC.vac.n, dn: '6" → 1½"', mat: v.soda ? 'A234 WPB' : 'CPVC Sch.80', bom: v.soda ? 'Pos. 81/82' : 'Pos. 55/56'
      });
      const fMat = v.soda ? STEEL_DS : M(0x88939e, { roughness: 0.45, side: THREE.DoubleSide });
      // Cuerpo cilíndrico superior 6" (Ø168 mm, hueco abierto arriba)
      const hCyl = 0.13, hCone1 = 0.11, hCone2 = 0.08;
      fg.add(at(cylY(0.084, hCyl, fMat, 0.084, true), 0, -hCyl / 2, 0));
      // Borde superior anular
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.084, 0.005, 8, 28), fMat);
      rim.rotation.x = Math.PI / 2;
      fg.add(rim);
      // Fondo oscuro visible dentro del embudo
      fg.add(at(cylY(0.079, 0.004, DARK_IN), 0, -hCyl + 0.01, 0));
      // Reducción 6"×2"/3" + reducción a 1½"
      fg.add(at(cylY(0.036, hCone1, fMat, 0.084, false), 0, -hCyl - hCone1 / 2, 0));
      fg.add(at(cylY(0.024, hCone2, fMat, 0.036, false), 0, -hCyl - hCone1 - hCone2 / 2, 0));
      fg.position.copy(mm(FUN_X, FUN_TOP, P));
      fg.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
      if (!SKID_PCF_SKIP) {   // el embudo sale del PCF (L10) desde el 13/12; ya no se arma acá
        registerTag(fg, fInfo, 'val');
        s.add(fg);
      }

      // Bajada desde embudo a colector de vaciado con válvula manual 1½"
      run(s, [mm(FUN_X, FUN_TOP - 320, P), mm(FUN_X, H, P)], 40, cvac, T('Descarga embudo a colector', '1½" con válvula diafragma manual', { dn: '1½"' }));
      vv(FUN_X, VL, P, 40, 'Válvula descarga embudo central', `1½" · ${dv}`, { tag: `HV-EMB-${pfx}`, dn: '1½"', bom: 'Pos. 47/73' });
      comp(s, 'tee', mm(FUN_X, H, P), X, 40, T('Tee 1½" colector (embudo)', 'Pos. 44', { dn: '1½"' }));
      label(s, `Embudo ${pfx}`, mm(FUN_X, FUN_TOP + 130, P - 70), 'lbl', 'lab', 'val');
    }

    // ===== IMPULSIÓN / RETORNO (plano operación Z=+200, cota R = +1513 Ácido / +1593 Soda)
    const ri = T(`Impulsión / Retorno ${n98}`, `1½" ${ac} · +${R} mm · Q = ${v.qp} · P = 10 kg/cm²`, { svc: n98, dn: '1½"', mat: ac, pq: `${v.qp} @ 10 kg/cm²` });
    run(s, [mm(0, R, I), mm(4372, R, I)], 40, c98, ri);

    // Tie-in Retorno a Tanque
    comp(s, 'tie', mm(8, R, I), X, 40, T(`Límite Batería Retorno (${pfx})`, `Retorno ${n98} hacia tanque · brida 1½" 150# RF (nota: boquilla H tanque es 1")`, { tag: `TI-RET-${pfx}`, svc: n98, dn: '1½" 150# RF', mat: ac }), { layer: 'tie' });
    addSnap(s, mm(8, R, I), `Tie-In Retorno ${pfx} (1½")`);
    label(s, `TI RET (1½")`, mm(-90, R + 100, I), 'lbl ti', 'tie');

    comp(s, 'diaph', mm(113, R, I), X, 40, T(`Válvula automática retorno ${v.cvRet}`, 'Diafragma 1½" NC neumática · retorno a tanque', { tag: v.cvRet, dn: '1½"', bom: 'Pos. 50/75', svc: n98 }), { act: 1 });
    comp(s, 'diaph', mm(551, R, I), X, 40, T('Válvula bloqueo retorno 1½"', dv, { tag: `HV-RET-${pfx}`, dn: '1½"', bom: 'Pos. 47/73' }), op);
    comp(s, 'diaph', mm(3361, R, I), X, 40, T('Bloqueo pre-dosificación 1½"', dv, { tag: `HV-INJ1-${pfx}`, dn: '1½"', bom: 'Pos. 47/73' }), op);
    comp(s, 'tee', mm(3547, R, I), X, 40, T('Tee 1½" purga impulsión', 'Pos. 44', { dn: '1½"' }));
    toColBehind(3547, R, 'línea impulsión', `HV-DRI-${pfx}`);
    comp(s, 'diaph', mm(3739, R, I), X, 40, T(`Válvula automática inyección ${v.cvInj}`, 'Diafragma 1½" NC neumática · dosificación a Te dilución', { tag: v.cvInj, dn: '1½"', bom: 'Pos. 50/75', svc: n98 }), { act: 1 });
    comp(s, 'diaph', mm(3949, R, I), X, 40, T('Bloqueo post-dosificación 1½"', dv, { tag: `HV-INJ2-${pfx}`, dn: '1½"', bom: 'Pos. 47/73' }), op);
    comp(s, 'check', mm(4106, R, I), X, 40, T('Retención impulsión 1½"', v.soda ? 'Clapeta wafer R2WH1304 (Pos. 74)' : 'Diafragma ebonitada RD2BH1V (Pos. 49)', { tag: `CK-${pfx}02`, dn: '1½"', bom: v.soda ? 'Pos. 74' : 'Pos. 49' }));
    comp(s, 'tee', mm(4372, R, I), X, 40, T('Tee 1½" base subida dilución', 'Pos. 44', { dn: '1½"' }));
    run(s, [mm(4372, R, I), mm(4372, MN, I)], 40, c98, T('Subida concentrado a Te de dilución', `1½" ${ac} con red. 3"×1½"`));
    comp(s, 'vaina', mm(4372, 1893, I), Y, 80, T(`Vaina de dilución (${v.td})`, 'AISI 316 vertical coaxial · brida 3" + buje 3"×1½" (corregida)', { tag: `VN-${pfx}`, dn: '3"×1½"', mat: 'AISI 316', bom: v.soda ? 'Pos. 87' : 'Pos. 40' }));
    run(s, [mm(4372, R, I), mm(4372, H, I), mm(4372, H, P)], 40, cvac, T('Drenaje subida dilución', '1½" hacia colector vaciado'));
    vv(4372, 1300, I, 40, 'Válvula drenaje subida dilución', `1½" · ${dv}`, { tag: `HV-DRTD-${pfx}`, dn: '1½"', bom: 'Pos. 47/73' });

    // ===== AISLACIÓN TÉRMICA + TRACEADO ELÉCTRICO (SOLO SODA — segmentada sin cortar válvulas ni ménsulas!)
    if (v.soda) {
      const ii = T('Aislación lana mineral 25 mm + tracing eléctrico', 'Cobertura chapa aluminio Ø98 mm + cinta calefactora autorregulante (Pos. 89–96)', { bom: 'Pos. 89–96', mat: 'Lana mineral 25 mm + Al' });
      const jk = (a, b) => {
        pipe(s, a, b, 0.098, INS, ii, 'ais');
        // Línea fina roja de traceado eléctrico adosada al caño
        const trA = a.clone().add(new V(0, -0.028, 0));
        const trB = b.clone().add(new V(0, -0.028, 0));
        pipe(s, trA, trB, 0.008, TRACE, { ...ii, tag: undefined }, 'ais');
      };
      // Segmentos limpios evitando cuerpos de válvulas y columnas (cols: 286, 1716, 3036)
      jk(mm(340, H, I), mm(800, H, I));
      jk(mm(885, H, I), mm(1660, H, I));
      jk(mm(1770, H, I), mm(2100, H, I));
      // Impulsión
      jk(mm(650, R, I), mm(1660, R, I));
      jk(mm(1770, R, I), mm(2980, R, I));
      jk(mm(3090, R, I), mm(3260, R, I));
      jk(mm(4210, R, I), mm(4330, R, I));
      jk(mm(4372, R + 60, I), mm(4372, 1820, I));
      // Colector vaciado
      jk(mm(340, H, P), mm(1080, H, P));
      jk(mm(1170, H, P), mm(1465, H, P));
      jk(mm(1550, H, P), mm(1660, H, P));
      jk(mm(1770, H, P), mm(2980, H, P));
      jk(mm(3090, H, P), mm(4330, H, P));
      // Tramos verticales bombas
      pumpXs.forEach(x => {
        jk(mm(x, H + 50, PHEAD), mm(x, VL - 110, PHEAD));
        jk(mm(x, VL + 110, PHEAD), mm(x, 735, PHEAD));
        jk(mm(x, 975, PHEAD), mm(x, DIS - 55, PHEAD));
        jk(mm(x, 1425, PHEAD), mm(x, R - 50, PHEAD));
      });
    }

    // ===== AIRE DE INSTRUMENTOS ½" (plano trasero Z=-200, tapones en extremos, FRL en placa 84e)
    const aiInfo = T(`Aire de instrumentos (${v.aiTag})`, '½" Sch.40 A53B (s/BOM y Constructivo 000885) · 6 kg/cm² → regulado 4–6 bar', { svc: SVC.air.n, dn: '½"', mat: 'A53B Sch.40', pq: '6 → 4–6 bar' });
    run(s, [mm(0, AI, P), mm(581, AI, P), mm(581, AH, P)], 15, cair, aiInfo);
    run(s, [mm(105, AH, P), mm(3182, AH, P)], 15, cair, aiInfo);
    // Tapones extremos en cabezal de aire (cero extremos abiertos!)
    comp(s, 'cap', mm(105, AH, P), X, 15, T('Tapón ½" extremo cabezal aire', 'Cierre extremo izquierdo cabezal AI', { dn: '½"' }));
    comp(s, 'cap', mm(3182, AH, P), X, 15, T('Tapón ½" extremo cabezal aire', 'Cierre extremo derecho cabezal AI', { dn: '½"' }));
    comp(s, 'tie', mm(8, AI, P), X, 15, T(`Límite Batería ${v.aiTag}`, 'Entrada Aire Instrumentos · ½" BSPT (Pos. 57)', { tag: `TI-${v.aiTag}`, svc: SVC.air.n, dn: '½" BSPT', pq: '6 kg/cm²' }), { layer: 'tie' });
    addSnap(s, mm(8, AI, P), `Tie-In ${v.aiTag} (½")`);
    label(s, `TI ${v.aiTag} (½")`, mm(-90, AI - 55, P), 'lbl ti', 'tie');
    comp(s, 'ball', mm(192, AI, P), X, 15, T('Corte general aire ½"', 'Esférica 1000 WOG roscada E3RAC304T', { tag: `HV-${v.aiTag}`, dn: '½"', bom: 'Pos. 58' }));
    comp(s, 'frl', mm(312, AI, P), X, 15, T(`Filtro regulador ${v.frl}`, 'Micro FR QBM1 40 µm · 0–10 bar · montado directo en Pos. 84e', { tag: v.frl, dn: '½" / G¼"', bom: 'Pos. 61', pq: '4–6 bar' }));
    [391, 525, 1186, 2671, 2802].forEach((x, i) =>
      comp(s, 'tap', mm(x, AH, P), X, 15, T(`Toma aire actuador #${i + 1}`, 'Tee ½" + esférica E3RAC304T hacia actuador neumático', { dn: '½"', bom: 'Pos. 62/63' }))
    );

    // Flujos P&ID Agua Demi (con bypass 2" L02 paralelo a FV) -> Mezcla Diluida y Aire
    const chSk = v.soda ? 'soda' : 'acid';
    const xT1 = v.soda ? 776 : 758, xT2 = v.soda ? 1881 : 1878; // Tees 2" inicio y fin de bypass L02
    pendingFlows.push({ id: `dem_in_${chSk}`, parentId: `dem_feed_${chSk}`, group: s, mode: 'dil', chem: chSk, color: SVC.dem.c, pts: [pm(8), pm(xT1)], speed: 1.15 });
    pendingFlows.push({ id: `dem_reg_${chSk}`, parentId: `dem_in_${chSk}`, group: s, mode: 'dil', chem: chSk, color: SVC.dem.c, pts: [pm(xT1), pm(xT2)], speed: 1.15 });
    pendingFlows.push({
      id: `dem_byp_${chSk}`, parentId: `dem_in_${chSk}`,
      group: s, mode: 'dil', chem: chSk, color: SVC.dem.c,
      pts: [mm(xT1, MN, I), mm(xT1, 1807, I), mm(xT2, 1807, I), mm(xT2, MN, I)], speed: 1.15
    });
    pendingFlows.push({ id: `dem_post_${chSk}`, parentAny: [`dem_reg_${chSk}`, `dem_byp_${chSk}`], group: s, mode: 'dil', chem: chSk, color: SVC.dem.c, pts: [pm(xT2), pm(4372)], speed: 1.15 });
    pendingFlows.push({ id: `dil_out_${chSk}`, parentAny: [`dem_post_${chSk}`, `pump_${v.pa}_dil`, `pump_${v.pb}_dil`], mixChem: chSk, group: s, mode: 'dil', chem: chSk, color: SVC[v.kdil].c, pts: [pm(4372), pm(5915)], speed: 1.25 });
    pendingFlows.push({ id: `air_skid_${chSk}`, parentId: `air_feed_${chSk}`, group: s, mode: 'air', chem: chSk, color: SVC.air.c, pts: [mm(38, 1200, 90), mm(645, 1200, 90), mm(645, 1200, -100), mm(645, 1320, -100), mm(3160, 1320, -100)], speed: 1.35 });
    pendingFlows.push({ id: `air_skid_${chSk}_L`, parentId: `air_skid_${chSk}`, group: s, mode: 'air', chem: chSk, color: SVC.air.c, pts: [mm(645, 1320, -100), mm(160, 1320, -100)], speed: 1.35 });

    // Rótulo principal de skid
    label(s, v.title, mm(2950, 2650, 0), 'lbl big', 'lab', 'est');
    return s;
  }

  /* ========================================================================
     5. IMPLANTACIÓN DE CONJUNTOS (POSICIÓN EXACTA DEL HTML + SODA +500 mm)
     ======================================================================== */
  const SETS = [
    {
      ox: 0, baseY: BASE_ACID, isSoda: false,
      tkTag: 'TK-01', tkName: 'Tanque Ácido Sulfúrico 98 %', area: 'Batea 1 · Ácido',
      v: {
        title: 'Skid Dilución Ácido Sulfúrico', k98: 'a98', kdil: 'adil',
        H: 208, R: 1513, BY: 1805, out: 'Ácido 2,5–4 %', outTag: 'AD+AS', adTag: 'AD1', aiTag: 'AI1',
        qad: '2,4–8,77 m³/h', qout: '2,5–9 m³/h', qp: '0,06–0,37 m³/h',
        pa: 'P-1007A', pb: 'P-1007B', frl: 'FR_1042', td: 'TD_1041',
        cvAd: 'CV-1039', fv: 'FV-1040', ft: 'FT-1040', cvBf: 'CV-1038',
        cvRet: 'CV-1029', cvInj: 'CV-1037', pi: 'PI-001', ct: 'CT-ACIDO'
      }
    },
    {
      ox: W + 2 * TW + GAP, baseY: BASE_SODA, isSoda: true,
      tkTag: 'TK-02', tkName: 'Tanque Soda Cáustica 48 %', area: 'Batea 2 · Soda',
      v: {
        title: 'Skid Dilución Soda Cáustica', k98: 's48', kdil: 'sdil', soda: 1,
        H: 129, R: 1593, BY: 1807, out: 'Soda 3,2–4 %', outTag: 'AD+SC', adTag: 'AD2', aiTag: 'AI2',
        qad: '2,72–8,4 m³/h', qout: '3–9 m³/h', qp: '0,20–0,84 m³/h',
        pa: 'P-1057A', pb: 'P-1057B', frl: 'FR_1088', td: 'TD_1087',
        cvAd: 'CV-1097', fv: 'FV-1086', ft: 'FT-1086', cvBf: 'CV-1096',
        cvRet: 'CV-1081', cvInj: 'CV-1095', pi: 'PI-011', ct: 'CT-SODA'
      }
    }
  ];

  const SHIM_BASE = OBRA_CFG.ptfeSkid;   // PTFE 3 mm (dato del usuario 12/12/2026)
  SETS.forEach(S => {
    const g = new THREE.Group();
    g.position.x = S.ox;
    scene.add(g);

    const tx = OBRA_CFG.tanqueX, tz = OBRA_CFG.tanqueZ;   // tanque a 200 mm del tapial de atrás (medido por el usuario 12/12)
    const yb = S.baseY + hLocal(tx);

    const bg = new THREE.Group();
    bg.position.set(tx, yb, tz);
    g.add(bg);
    // D (+35 s/fondo) a 400 mm del piso de la batea (medido por el usuario 12/12). La diferencia la absorben las patas
    // (corrección 13/12: antes se bajaba toda la base y las chapas quedaban 17,5 mm metidas en la platea).
    const dYD = OBRA_CFG.bocaDSobrePiso - (0.3825 + 0.035);
    const btop = buildTankBase(bg, tx, S.area, S.isSoda ? 'BAS-S' : 'BAS-A', dYD) - dYD;

    const tg = new THREE.Group();
    tg.position.set(tx, yb + btop + dYD, tz);
    g.add(tg);
    buildTank(tg, S.tkTag, S.tkName, S.isSoda, S.area);
    tg.userData.av = { id: 'TK-' + (S.isSoda ? 'S' : 'A'), name: `${S.tkTag} · ${S.tkName}`, area: S.isSoda ? 'Soda' : 'Ácido', grp: 'Tanques, bases y skids' };
    bg.userData.av = { id: 'BASE-' + (S.isSoda ? 'S' : 'A'), name: `Base del tanque ${S.tkTag}`, area: S.isSoda ? 'Soda' : 'Ácido', grp: 'Tanques, bases y skids' };

    const sg = new THREE.Group();
    sg.position.set(tx, yb + SHIM_BASE, 1.945);
    sg.rotation.y = -Math.PI / 2;
    g.add(sg);
    sg.userData.av = { id: 'SKID-' + (S.isSoda ? 'S' : 'A'), name: `Skid ${S.isSoda ? 'soda' : 'ácido'}: estructura, bombas y equipos`, area: S.isSoda ? 'Soda' : 'Ácido', grp: 'Tanques, bases y skids' };
    // Obra (dato y foto del usuario 12/12/2026): los skids no quedaron centrados en la batea; está alineado con la
    // salida de alimentación del tanque (boquilla B): la válvula de entrada del skid (L05) queda debajo de la brida B.
    // Distancia medida en obra (12/12): de la cara de la brida B del tanque a la cara de la válvula de entrada del skid
    // (12/12 17:32Z) medido por el usuario: 615 mm de la cara de la brida B a la cara lado tanque de la válvula (160 mm) → el skid queda 308 mm más lejos del
    // tanque que en el plano. El de ácido está montado igual (dato del usuario 12/12 15:42Z).
    sg.position.x += OBRA_CFG.skidCorrX; sg.position.z += OBRA_CFG.skidSepB - OBRA_CFG.skidTapialCorr;   // -95 mm: tanque a 200 mm del tapial de atrás (medido 12/12 18:18Z) · 12/12 17:32Z: 615 mm de la cara de la brida B a la cara (lado tanque) de la válvula de entrada
    SKID_PCF_SKIP = true;
    buildSkid(sg, S.v, tx, S.area);   // estructura, bombas y equipos; la cañería la arma pcfBuild más abajo
    SKID_PCF_SKIP = false;
    S.sg = sg; S.tg = tg; S.bg = bg; S.yb = yb;
  });

  /* ========================================================================
     5b. ESTADO DE OBRA 10/12/2026 (13 fotos de obra)
         — colores como en obra (toggle), interconexiones tanque ↔ skid,
           bajada de salida al piso y bandeja portacables sobre skid Ácido.
         Recorridos aproximados: verificar con medición en obra.
     ======================================================================== */
  scene.updateMatrixWorld(true);
  const PCF_SK = (window.__MAQUETA_DATA__ && window.__MAQUETA_DATA__.PCF_SK) || { A: [], S: [] };
  const PCF_ATTR = {"A": {"L01-HRL": ["ACIDO DILUIDO 2,5-4% - TRAMO EBONITADO", "AES-CS150-HRL"], "L03": ["DRENAJE CABEZAL (TEE 3\"x1-1/2\")", "AES-CS150-A53"], "L12": ["DRENAJE LINEA INYECCION", "AES-CPVC80"], "L11": ["INYECCION ACIDO A TD-1041 + DRENAJE", "AES-CPVC80"], "L14": ["RAMALES INSTRUMENTOS / VENTEOS 1/2\"", "AES-CS150-HRL"], "L05": ["SUCCION ACIDO SULFURICO 98%", "AES-CPVC80"], "L08": ["COLUMNA BOMBA P-1007B", "AES-CPVC80"], "L06": ["COLECTOR DE VACIADO", "AES-CPVC80"], "L07": ["COLUMNA BOMBA P-1007A", "AES-CPVC80"], "L01": ["AGUA DEMI - CABEZAL HASTA TD-1041", "AES-CS150-A53"], "L10": ["DESCARGAS DE BOMBAS AL EMBUDO DE DRENAJE + EMBUDO", "AES-CPVC80"], "L04": ["DESCARGA BOMBAS / RETORNO ACIDO 98% / ALIMENTACION INYECCION", "AES-CPVC80"], "L13": ["AIRE DE INSTRUMENTOS S/AE-63-PP-000884 R0A", "AES-THD3000"], "L02": ["BYPASS FV-1040 Y DRENAJE", "AES-CS150-A53"], "L09": ["DRENAJES SUCCION BOMBAS", "AES-CPVC80"]}, "S": {"L03": ["DRENAJE CABEZAL (SODA)", "AES-CS150-A53"], "L12": ["DRENAJE LINEA INYECCION (SODA)", "AES-CS150-A53"], "L11": ["INYECCION SODA A TD-1041 + DRENAJE", "AES-CS150-A53"], "L14": ["RAMALES INSTRUMENTOS / VENTEOS 1/2\" (SODA)", "AES-CS150-A53"], "L05": ["SUCCION SODA CAUSTICA 48%", "AES-CS150-A53"], "L01-B": ["SODA DILUIDA 3,2-4% - TRAMO DE SALIDA", "AES-CS150-A53"], "L08": ["COLUMNA BOMBA B (SODA)", "AES-CS150-A53"], "L06": ["COLECTOR DE VACIADO (SODA)", "AES-CS150-A53"], "L07": ["COLUMNA BOMBA A (SODA)", "AES-CS150-A53"], "L01": ["AGUA DEMI - CABEZAL HASTA TD-1041 (SODA)", "AES-CS150-A53"], "L10": ["DESCARGAS DE BOMBAS AL EMBUDO DE DRENAJE + EMBUDO (SODA)", "AES-CS150-A53"], "L04": ["DESCARGA BOMBAS / RETORNO SODA 48% / ALIMENTACION INYECCION", "AES-CS150-A53"], "L13": ["AIRE DE INSTRUMENTOS S/AE-63-PP-000884 R0A (SODA)", "AES-THD3000"], "L02": ["BYPASS FV Y DRENAJE (SODA)", "AES-CS150-A53"], "L09": ["DRENAJES SUCCION BOMBAS (SODA)", "AES-CS150-A53"]}};

  /* ========================================================================
     5a. SKIDS RECONSTRUIDOS DESDE LOS PCF DE PLANT 3D (SKA-L01..L14 / SKS-L01..L14)
         Geometría exacta de los PCF validados del usuario (carpeta "Skid Claude").
         Marco PCF local → skid: X = x + 218 mm, Y = z, Z = −y (verificado con bombas y drenajes).
         Se conservan bombas, embudo, estructura y límites de batería de la maqueta anterior.
     ======================================================================== */
  const PCF_OFF = 218;
  const PCF_USED = {};   // lista de componentes realmente dibujados por skid (para el MTO del panel)

  /* ---------- Registro para «Exportar PCF» (19/12) ----------
     Cada línea de skid y cada spool de obra se anota acá TAL COMO SE DIBUJA (con los ajustes de obra ya aplicados),
     en las coordenadas originales de su PCF. Al terminar la escena se agregan las coordenadas de planta (ver el final). */
  const PCFX = window.MaquetaPCF || null;
  const PCF_REG = new Map();
  function pcfRegAdd(rec) {
    let id = rec.id, n = 2;
    while (PCF_REG.has(id)) id = `${rec.id}-${n++}`;
    rec.id = id;
    PCF_REG.set(id, rec);
    return id;
  }
  function pcfRegSkid(S, key, pre, list) {
    if (!PCFX) return;
    const byLine = new Map();
    list.forEach(c => { if (!byLine.has(c.l)) byLine.set(c.l, []); byLine.get(c.l).push(c); });
    [...byLine.keys()].sort((a, b) => a.localeCompare(b, 'es', { numeric: true })).forEach(l => {
      const [desc, spec] = PCF_ATTR[key][l] || ['', ''];
      pcfRegAdd({
        id: `${pre}-${l}`, src: 'skid', group: S.isSoda ? 'Skid Soda' : 'Skid Ácido', area: S.area,
        title: desc, spec, grp: S.sg, toLocal: pcfP, comps: PCFX.fromSkid(byLine.get(l), spec)
      });
    });
  }
  const pdn = b => PCF_DN[b] || (b >= 5 ? 150 : b >= 3.5 ? 100 : b >= 2.5 ? 80 : b >= 1.75 ? 50 : b >= 1.4 ? 40 : b >= 1.1 ? 32 : b >= 0.9 ? 25 : b >= 0.6 ? 20 : 15);
  const pcfP = p => new V((p[0] + PCF_OFF) / 1000, p[2] / 1000, -p[1] / 1000);
  const PCF_SVC = { L01: 'dem', L02: 'dem', L03: 'vac', L04: '98', L05: '98', L06: 'vac', L07: '98', L08: '98', L09: 'vac', L10: '98', L11: '98', L12: 'vac', L13: 'air', L14: 'dil', 'L01-HRL': 'dil', 'L01-B': 'dil' };
  const PCF_KEEP = PCF_KEEP_RE;   // 13/12: el embudo abierto ya no se conserva de la maqueta anterior; sale del PCF (L10)
  const pcfStats = {};

  // Revisión técnica 14/12 (fase 1): ya no hay borrado intermedio (pcfClear). buildSkid no arma cañería, aislación ni válvulas;
  // este control solo cuenta si quedó alguna pieza de esas capas en el skid antes de dibujar los PCF (debe dar 0).
  function pcfAudit(S) {
    let n = 0;
    const walk = o => {
      for (const ch of o.children) {
        const L = ch.userData && ch.userData.layer;
        const t = (ch.userData && ch.userData.info && ch.userData.info.t) || '';
        if (L === 'val' && PCF_KEEP.test(t)) continue;
        if (L === 'pip' || L === 'ais' || L === 'val') n++; else walk(ch);
      }
    };
    walk(S.sg);
    if (n) console.warn(`Skid ${S.isSoda ? 'soda' : 'ácido'}: ${n} piezas de cañería quedaron del armado anterior`);
    return n;
  }

  // 13/12 (pedido del usuario): la te de succión de cada bomba (L07 / L08) se gira 90°: la derivación ya no apunta a pasar
  // por debajo de la bomba, sale paralela a L05 hasta el eje de la bajada de drenaje L09 y ahí cruza el skid y baja a la válvula.
  function pcfRerouteDrain(src) {
    const out = [], tees = src.filter(c => (c.l === 'L07' || c.l === 'L08') && c.t === 'TEE' && c.p && Math.abs(c.p[1] - c.c[1]) > 1);
    if (!tees.length) return src;
    const z0 = tees[0].c[2];
    const drops = src.filter(c => c.l === 'L09' && c.t === 'ELBOW' && Math.abs(c.c[2] - z0) < 1 && c.e.some(q => q[2] < z0 - 1));
    const skip = new Set(src.filter(c => c.l === 'L09' && (c.e.length && c.e.every(q => Math.abs(q[2] - z0) < 1))).concat(drops));
    const elbD = (src.find(c => c.l === 'L09' && c.t === 'ELBOW') || {}).d || 'CODO 90 1-1/2"';
    const OBRA_TE = ' · OBRA 13/12: te girada 90°; la derivación sale paralela a L05 y recién en el eje de la bajada L09 cruza el skid, sin pasar por debajo de la bomba (pedido del usuario).';
    const add = [];
    tees.forEach(t => {
      const xp = t.c[0], yh = t.c[1], z = t.c[2], e = Math.abs(t.p[1] - t.c[1]);
      const dr = drops.slice().sort((a, b) => Math.abs(a.c[0] - xp) - Math.abs(b.c[0] - xp))[0];
      if (!dr) return;
      const xd = dr.c[0], yd = dr.c[1], sg = Math.sign(xd - xp) || 1, sy = Math.sign(yd - yh) || 1;
      t.__new = Object.assign({}, t, { p: [xp + sg * e, yh, z], obra: OBRA_TE });
      add.push(
        { t: 'PIPE', l: 'L09', d: 'Cano 1-1/2" paralelo a L05 (te girada)', b: t.b, b2: t.b, e: [[xp + sg * e, yh, z], [xd - sg * e, yh, z]], obra: OBRA_TE },
        { t: 'ELBOW', l: 'L09', d: elbD, b: t.b, b2: t.b, e: [[xd - sg * e, yh, z], [xd, yh + sy * e, z]], c: [xd, yh, z], obra: OBRA_TE },
        { t: 'PIPE', l: 'L09', d: 'Cano', b: t.b, b2: t.b, e: [[xd, yh + sy * e, z], [xd, yd - sy * e, z]], obra: OBRA_TE },
        { t: 'ELBOW', l: 'L09', d: dr.d, b: dr.b, b2: dr.b, e: [[xd, yd - sy * e, z], [xd, yd, z - e]], c: [xd, yd, z], obra: OBRA_TE });
    });
    src.forEach(c => { if (skip.has(c)) return; out.push(c.__new || c); if (c === tees[tees.length - 1]) { } });
    // los tramos nuevos van al final de L09, antes de su bajada
    const i9 = out.findIndex(c => c.l === 'L09');
    out.splice(i9 < 0 ? out.length : i9, 0, ...add);
    tees.forEach(t => delete t.__new);
    return out;
  }

  // Obra 21/12 (fotos del usuario, Skid Ácido): cruce entre el colector de vaciado L06 y la succión L05. Te CPVC Sch.80
  // en L06 a OBRA_CFG.cruceL06L05Acido mm de la cara de la brida del extremo de L06 (la que toca la válvula de vaciado),
  // otra te en L05 en el mismo lugar y entre las dos: niple + brida + válvula diafragma 1½" + brida + niple.
  // Skid Soda (acero al carbono): el cruce es en 1" con boca de pescado (niple soldado sobre el caño de 1½", sin te):
  // niple + brida SO 1" + válvula diafragma 1" + brida SO 1" + niple, a OBRA_CFG.cruceL06L05Soda mm de la misma cara.
  function pcfCruceVaciadoSuccionSoda(src) {
    const D = +OBRA_CFG.cruceL06L05Soda || 0;
    const fl6 = src.find(c => c.l === 'L06' && c.t === 'FLANGE' && Math.min(c.e[0][0], c.e[1][0]) < 0.5 && c.e[0][1] === c.e[1][1] && c.e[0][2] === c.e[1][2]);
    if (!D || !fl6) return src;
    const xt = Math.min(fl6.e[0][0], fl6.e[1][0]) + D;
    const OBRA = ` · OBRA 21/12: cruce entre el colector de vaciado L06 y la succión L05 del skid de soda (dato del usuario): niple 1" A53 con boca de pescado sobre cada línea a ${D} mm de la cara de la brida de la válvula de vaciado, brida SO RF 1", válvula diafragma 1" (Saunders), brida SO RF 1" y niple con boca de pescado.`;
    const run = l => src.find(c => c.l === l && c.t === 'PIPE' && c.e[0][1] === c.e[1][1] && c.e[0][2] === c.e[1][2] &&
      Math.min(c.e[0][0], c.e[1][0]) < xt - 20 && Math.max(c.e[0][0], c.e[1][0]) > xt + 20);
    const p6 = run('L06'), p5 = run('L05');
    if (!p6 || !p5 || p6.e[0][2] !== p5.e[0][2]) return src;
    const z = p6.e[0][2], y6 = p6.e[0][1], y5 = p5.e[0][1], s = Math.sign(y5 - y6);
    const r = 48.3 / 2;                                        // radio exterior del caño 1½" (la boca de pescado apoya ahí)
    const flL = 17.5, Lv = 125;                                // brida SO 1" CL150 (largo por el cubo) · diafragma 1" EN 558 serie 1
    const a = y6 + s * r, bY = y5 - s * r, nip = (Math.abs(bY - a) - 2 * flL - Lv) / 2;
    if (nip < 10) return src;
    const P = y => [xt, y, z];
    const y1 = a + s * nip, y2 = y1 + s * flL, y3 = y2 + s * Lv, y4 = y3 + s * flL;
    const stub = (l, y, yp) => ({ t: 'OLET', l, d: 'DERIVACION CANO A CANO 1" s/1-1/2" (STUB-IN, BOCA DE PESCADO) cruce L06-L05', b: 0, b2: 0, e: [], c: [xt, y, z], p: [xt, yp, z], pb: 1.0, obra: OBRA });
    const fl = (f, t) => ({ t: 'FLANGE', l: 'L06', d: 'BRIDA 1" SO RF CL150 ASME B16.5 A105', b: 1.0, b2: 1.0, e: [P(f), P(t)], obra: OBRA });
    const cruce = [
      stub('L06', y6, a),
      { t: 'PIPE', l: 'L06', d: 'Cano 1" A53 (niple boca de pescado, cruce L06-L05)', b: 1.0, b2: 1.0, e: [P(a), P(y1)], obra: OBRA },
      fl(y2, y1),
      { t: 'VALVE', l: 'L06', d: 'VALV. DIAFRAGMA 1" CL150 RF MSS SP-88 (SAUNDERS TIPO A) (cruce vaciado L06 - succion L05)', b: 1.0, b2: 1.0, e: [P(y2), P(y3)], obra: OBRA },
      fl(y3, y4),
      { t: 'PIPE', l: 'L06', d: 'Cano 1" A53 (niple boca de pescado, cruce L06-L05)', b: 1.0, b2: 1.0, e: [P(y4), P(bY)], obra: OBRA }];
    const out = src.slice();
    let last = -1; out.forEach((c, i) => { if (c.l === 'L06') last = i; });
    out.splice(last + 1, 0, ...cruce);
    let last5 = -1; out.forEach((c, i) => { if (c.l === 'L05') last5 = i; });
    out.splice(last5 + 1, 0, stub('L05', y5, bY));
    return out;
  }

  function pcfCruceVaciadoSuccion(src, key) {
    if (key === 'S') return pcfCruceVaciadoSuccionSoda(src);
    const D = +OBRA_CFG.cruceL06L05Acido || 0;
    if (key !== 'A' || !D) return src;
    const fl6 = src.find(c => c.l === 'L06' && c.t === 'FLANGE' && Math.min(c.e[0][0], c.e[1][0]) < 0.5 && c.e[0][1] === c.e[1][1] && c.e[0][2] === c.e[1][2]);
    const tee0 = src.find(c => c.l === 'L06' && c.t === 'TEE');
    if (!fl6 || !tee0) return src;
    const xt = Math.min(fl6.e[0][0], fl6.e[1][0]) + D;       // eje de las tes nuevas
    const h = (tee0.e[1][0] - tee0.e[0][0]) / 2;               // media te 1½" (27 mm), como las del PCF
    const flL = Math.abs(fl6.e[1][0] - fl6.e[0][0]);           // brida van stone (41 mm), como la del PCF
    const Lv = 160;                                            // diafragma 1½", igual a la de entrada HV-AS (medida en obra)
    const OBRA = ` · OBRA 21/12: cruce entre el colector de vaciado L06 y la succión L05 del skid de ácido (fotos del usuario): te CPVC Sch.80 en cada línea a ${D} mm de la cara de la brida de la válvula de vaciado, unidas por niple, brida, válvula diafragma 1½" (Saunders tipo A, como la HV-AS), brida y niple.`;
    const cut = l => src.find(c => c.l === l && c.t === 'PIPE' && c.e[0][1] === c.e[1][1] && c.e[0][2] === c.e[1][2] &&
      Math.min(c.e[0][0], c.e[1][0]) < xt - h - 5 && Math.max(c.e[0][0], c.e[1][0]) > xt + h + 5);
    const p6 = cut('L06'), p5 = cut('L05');
    if (!p6 || !p5 || p6.e[0][2] !== p5.e[0][2]) return src;
    const z = p6.e[0][2], y6 = p6.e[0][1], y5 = p5.e[0][1], s = Math.sign(y5 - y6);
    const split = (p, l, y, sy) => {
      const [xa, xb] = [p.e[0][0], p.e[1][0]].sort((a, b) => a - b);
      return [
        Object.assign({}, p, { e: [[xa, y, z], [xt - h, y, z]], obra: OBRA }),
        { t: 'TEE', l, d: `${tee0.d.replace(/ pos\.[\d/]+/, '')} (cruce L06-L05)`, b: p.b, b2: p.b, e: [[xt - h, y, z], [xt + h, y, z]], c: [xt, y, z], p: [xt, y + sy * h, z], pb: p.b, obra: OBRA },
        Object.assign({}, p, { e: [[xt + h, y, z], [xb, y, z]], obra: OBRA })];
    };
    const a = y6 + s * h, bY = y5 - s * h, nip = (Math.abs(bY - a) - 2 * flL - Lv) / 2;
    if (nip < 10) return src;
    const P = y => [xt, y, z];
    const y1 = a + s * nip, y2 = y1 + s * flL, y3 = y2 + s * Lv, y4 = y3 + s * flL;
    const b = p6.b;
    const cruce = [
      { t: 'PIPE', l: 'L06', d: 'Cano (niple cruce L06-L05)', b, b2: b, e: [P(a), P(y1)], obra: OBRA },
      Object.assign({}, fl6, { e: [P(y2), P(y1)], obra: OBRA }),
      { t: 'VALVE', l: 'L06', d: 'VALV. DIAFRAGMA 1-1/2" CL150 RF MSS SP-88 (SAUNDERS TIPO A) (cruce vaciado L06 - succion L05)', b, b2: b, e: [P(y2), P(y3)], obra: OBRA },
      Object.assign({}, fl6, { e: [P(y3), P(y4)], obra: OBRA }),
      { t: 'PIPE', l: 'L06', d: 'Cano (niple cruce L06-L05)', b, b2: b, e: [P(y4), P(bY)], obra: OBRA }];
    const out = [];
    src.forEach(c => {
      if (c === p6) out.push(...split(p6, 'L06', y6, s));
      else if (c === p5) out.push(...split(p5, 'L05', y5, -s));
      else out.push(c);
    });
    let last = -1; out.forEach((c, i) => { if (c.l === 'L06') last = i; });
    out.splice(last + 1, 0, ...cruce);
    return out;
  }

  function pcfBuild(S) {
    const v = S.v, sg = S.sg, key = S.isSoda ? 'S' : 'A';
    const pre = S.isSoda ? 'SKS' : 'SKA';
    const comps = pcfCruceVaciadoSuccion(pcfRerouteDrain(PCF_SK[key]), key);
    const mats = { dem: M(SVC.dem.c), vac: M(SVC.vac.c), air: M(SVC.air.c), '98': M(SVC[v.k98].c), dil: M(SVC[v.kdil].c) };
    const svcN = { dem: SVC.dem.n, vac: SVC.vac.n, air: SVC.air.n, '98': SVC[v.k98].n, dil: SVC[v.kdil].n };
    const nAct = {}, nV = {};
    let firstSuc = true;
    const ins = [];
    let nBuilt = 0;
    const roleOf = d => { const m = d.match(/\(([^)]*)\)/); return m && !/CUSTOM|L=/.test(m[1]) ? m[1].toLowerCase() : ''; };
    const posOf = d => { const m = d.match(/pos\.\s*([\d/]+)/); return m ? 'Pos. ' + m[1] : ''; };

    // Obra (dato del usuario 11/12/2026): se eliminó la válvula ON/OFF del agua demi (CV-1039 / CV-1097) y en su
    // lugar se colocó la válvula esférica manual que estaba en el extremo del skid (conexión). El extremo queda en la brida.
    let l01 = -1;
    const OBRA_CV = ` · OBRA 11/12: válvula esférica manual movida desde el extremo del skid al lugar de la ${v.cvAd}, que se eliminó (dato del usuario).`;
    let list = [];
    // Obra (dato del usuario 14/12/2026): lo que el PCF dibuja como celda de concentración sobre el 4" es en obra la vaina
    // de dilución bridada con su brida ciega 3" con orificio central. La vaina que el PCF pone en la rama de la te de
    // dilución (L11) no está: la L11 se alarga lo que medía la vaina y queda brida con brida contra la rama de la te.
    const vq = comps.find(c => c.l === 'L11' && c.t === 'INSTRUMENT' && /VAINA/.test(c.d.toUpperCase()));
    const vqZ0 = vq ? Math.min(vq.e[0][2], vq.e[1][2]) : 0, vqDz = vq ? Math.abs(vq.e[1][2] - vq.e[0][2]) : 0;
    const rd11 = comps.find(c => c.l === 'L11' && /^REDUCER/.test(c.t));
    const rdZ = rd11 ? Math.min(rd11.e[0][2], rd11.e[1][2]) : Infinity;
    const OBRA_VQ = ` · OBRA 14/12: la vaina de dilución ${v.td} no va en la rama de la te; la L11 se alargó ${Math.round(vqDz)} mm y queda brida con brida (dato del usuario).`;
    comps.forEach(c => {
      if (vq && c === vq) return;                                          // vaina en la rama de la te: no está en obra
      if (vq && c.l === 'L11' && c.e.length) {
        const zs = c.e.map(e => e[2]);
        if (Math.min(...zs) >= rdZ - 0.5 && Math.max(...zs) <= vqZ0 + 0.5) {          // reducción, caño 3" y brida: suben
          list.push(Object.assign({}, c, { e: c.e.map(e => [e[0], e[1], e[2] + vqDz]), obra: OBRA_VQ }));
          return;
        }
        if (c.t === 'PIPE' && Math.abs(Math.max(...zs) - rdZ) < 0.5) {                 // caño 1½" bajo la reducción: se alarga
          list.push(Object.assign({}, c, { e: c.e.map(e => Math.abs(e[2] - rdZ) < 0.5 ? [e[0], e[1], e[2] + vqDz] : e), obra: OBRA_VQ }));
          return;
        }
      }
      if (c.t === 'INSTRUMENT' && /^L01/.test(c.l) && /CELDA/.test(c.d.toUpperCase())) {
        list.push(Object.assign({}, c, { d: 'VAINA DILUCION BRIDADA AISI 316 pos.40 + BRIDA CIEGA 3" c/ORIFICIO CENTRAL (en derivacion 3" s/4")', vq: 1,
          obra: ` · OBRA 14/12: en este lugar va la vaina de dilución ${v.td} con brida ciega 3" con orificio central; el PCF la nombraba celda de concentración (dato del usuario).` }));
        return;
      }
      if (c.l === 'L01') l01++;
      if (c.l === 'L01' && l01 === 0 && c.t === 'VALVE') return;          // esférica del extremo: ya no está ahí
      if (c.l === 'L01' && c.t === 'VALVE' && /ACTUADOR/.test(c.d)) {     // CV eliminada → esférica manual
        list.push(Object.assign({}, c, { d: 'VALV. ESFERICA 2" CL150 RF B16.10 pos.5 (conexion skid, movida en obra)', obra: OBRA_CV }));
        return;
      }
      // Obra (dato del usuario 12/12/2026 + modif. 16/12 en Ácido: +296 mm por 2 pares bridas 4" + niples 100 mm):
      // las válvulas de 3" de la salida diluida no se montaron en los skids porque se salían de la batea.
      const cutX = S.isSoda ? 5240 : 5535;
      // (un olet no tiene extremos: se mira su centro, como en L14. Antes del 20/12 la cuenta daba Infinity y la
      // derivación stub-in 3" de la vaina quedaba afuera de la maqueta, del MTO y del PCF)
      if (/^L01-/.test(c.l) && Math.min(...(c.e.length ? c.e : [c.c]).map(e => e[0])) >= cutX) return;
      if (c.l === 'L14' && Math.min(...(c.e.length ? c.e : [c.c]).map(e => e[0])) >= cutX) return;   // venteo ½" del tramo que no está
      if (/^L01-/.test(c.l) && c.t === 'FLANGE' && Math.max(...c.e.map(e => e[0])) >= cutX) {
        list.push(Object.assign({}, c, { obra: ' · OBRA 12/12: el colector de 3" termina en esta brida; las válvulas de 3" de salida no están montadas (se salían de la batea) y su nueva posición la define Luciano Stroppiana (dato del usuario).' }));
        return;
      }
      // Válvula diafragma 1½" del extremo del colector de vaciado (L06, pos.47 ácido / pos.73 soda). El 12/12 no estaba
      // montada y el spool de vaciado se abulonaba directo a la brida. Obra 21/12 (fotos del usuario): se agregó en los dos
      // skids, entre la brida de L06 y la brida del spool. Largo entre caras: OBRA_CFG.valvulaVaciadoL06 (0 = sin válvula).
      if (c.l === 'L06' && c.t === 'VALVE' && Math.min(c.e[0][0], c.e[1][0]) < 0) {
        const Lv = +OBRA_CFG.valvulaVaciadoL06 || 0;
        if (!Lv) return;
        const xf = Math.max(c.e[0][0], c.e[1][0]);   // cara contra la brida de L06 (x −1)
        list.push(Object.assign({}, c, { e: [[xf - Lv, c.e[0][1], c.e[0][2]], [xf, c.e[1][1], c.e[1][2]]],
          obra: ` · OBRA 21/12: válvula agregada en obra entre la brida de L06 y el spool de vaciado del tanque (fotos del usuario); ${Lv} mm entre caras, como la de entrada L05.` }));
        return;
      }
      // Obra (dato del usuario 12/12/2026): la válvula de entrada del skid de soda (L05, diafragma 1½") mide 160 mm.
      if (c.l === 'L05' && c.t === 'VALVE' && Math.min(c.e[0][0], c.e[1][0]) < 0) {
        list.push(Object.assign({}, c, { e: [[-161.0, c.e[0][1], c.e[0][2]], c.e[1]], obra: ' · OBRA 12/12: válvula de 160 mm; su cara lado tanque queda a 615 mm de la cara de la brida B (medido por el usuario).' }));
        return;
      }
      list.push(c);
    });
    list = skidConCargadas(list, pre, sg, PCF_OFF);   // líneas reemplazadas por un PCF cargado
    PCF_USED[key] = { list, area: S.area, pre };
    pcfRegSkid(S, key, pre, list);
    // Toda pieza sin datos propios (ramal de te, casquillos, cuerpo de válvula) queda anotada con su línea: sin eso el avance
    // y los circuitos de prueba la tomaban como estructura del skid (22/12: la te de dilución se veía cortada en Pruebas)
    // Servicio de cada pieza. En la te de dilución (22/12, pedido del usuario) el agua demi se junta con el químico: el ramal trae
    // el concentrado y de su centro en adelante sale diluido, aunque el PCF tenga todo eso dentro de la L01.
    const td = list.find(c => c.l === 'L01' && /^TD-/.test(c.d) && c.t === 'TEE');
    const svcDe = c => {
      if (td && c.l === 'L01' && c !== td && c.e.length) {
        const xs = c.e.map(e => e[0]), x0 = td.c[0];
        if (Math.min(...xs) > x0 + 1) return 'dil';
        if (Math.max(...xs) < x0 + 1 && Math.min(...xs) > x0 - 1) return '98';
      }
      return PCF_SVC[c.l] || 'dem';
    };
    const armar = c => {
      const sk = svcDe(c);
      const mat = mats[sk];
      const dn = pdn(c.b || c.pb || 0.5);
      const spec = (PCF_ATTR[key][c.l] || ['', ''])[1];
      const lineDesc = (PCF_ATTR[key][c.l] || ['', ''])[0];
      const base = { area: S.area, svc: svcN[sk], dn: PCF_IN[dn] || '', mat: spec, bom: posOf(c.d), pcf: 1, ln: `${pre}-${c.l}` };
      const D = `${c.d} · línea ${pre}-${c.l} (${lineDesc}) · geometría del PCF validado.${c.obra || ''}`;
      const info = (t, extra = {}) => Object.assign({}, base, { t, d: D }, extra);
      const E = c.e.map(pcfP);
      const role = roleOf(c.d);
      const R = role ? ' · ' + role : '';
      const isAir = sk === 'air';
      const pinfo = info(isAir ? `Aire de instrumentos ${PCF_IN[dn]}` : `Cañería ${PCF_IN[dn]} ${pre}-${c.l}`);
      const t = c.t;
      if (t === 'PIPE') {
        const isPvdf = S.isSoda && /roscado PVDF/i.test(c.d);
        const pMat = isPvdf ? M(0xf0f0ec, { metalness: 0.0, roughness: 0.42 }) : mat;
        pipe(sg, E[0], E[1], dn, pMat, pinfo);
        if (S.isSoda && /^(L04|L05|L07|L08|L11)$/.test(c.l) && !isPvdf) ins.push([E[0], E[1]]);
      } else if (t === 'ELBOW' && dn <= 50 && c.c) {
        // 13/12 (pedido del usuario): codos ≤ 2" como accesorio real socket weld, igual que en el spool de rebalse.
        // CENTRE-POINT del PCF = vértice; centro del arco = E1 + E2 − vértice.
        const Vx = pcfP(c.c), od = OD[dn];
        const Cc = E[0].clone().add(E[1]).sub(Vx), u = E[0].clone().sub(Cc), Rr = u.length(); u.normalize();
        const w2 = E[1].clone().sub(Cc).normalize();
        const w = new V().crossVectors(u, w2).normalize(), vv = new V().crossVectors(w, u);
        const ang = Math.acos(Math.max(-1, Math.min(1, u.dot(w2))));
        const m = new THREE.Mesh(new THREE.TorusGeometry(Rr, od / 2, 12, 16, ang), mat);
        m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(u, vv, w));
        m.position.copy(Cc);
        put(sg, m, info(`Codo ${PCF_IN[dn]} ${pre}-${c.l}`), 'pip');
        [[E[0], u.clone().cross(w).negate()], [E[1], w2.clone().cross(w)]].forEach(([q, tt]) => {
          const sk = new THREE.Mesh(new THREE.CylinderGeometry(od * 0.72, od * 0.72, od * 0.55, 18), mat);
          sk.position.copy(q); sk.quaternion.setFromUnitVectors(UP, tt.normalize()); put(sg, sk, null, 'pip');
        });
        if (S.isSoda && /^(L04|L05|L07|L08|L11)$/.test(c.l)) { ins.push([E[0], Vx]); ins.push([Vx, E[1]]); }
      } else if (t === 'ELBOW') {
        const C = pcfP(c.c);
        pipe(sg, E[0], C, dn, mat, info(`Codo ${PCF_IN[dn]} ${pre}-${c.l}`));
        pipe(sg, C, E[1], dn, mat, null);
        const sp = new THREE.Mesh(new THREE.SphereGeometry(OD[dn] * 0.54, 16, 12), mat);
        sp.position.copy(C); put(sg, sp, null, 'pip');
        if (S.isSoda && /^(L04|L05|L07|L08|L11)$/.test(c.l)) { ins.push([E[0], C]); ins.push([C, E[1]]); }
      } else if (t === 'TEE' && dn <= 50 && c.c && c.p) {
        // 13/12 (pedido del usuario): tes ≤ 2" como accesorio real socket weld: cuerpo forjado y casquillos en los tres extremos.
        const C = pcfP(c.c), P = pcfP(c.p), od = OD[dn], bdn = pdn(c.pb || c.b), odb = OD[bdn];
        pipe(sg, E[0], E[1], od * 1.24, mat, info(`Te ${PCF_IN[dn]} ${pre}-${c.l}`));
        pipe(sg, C, P, odb * 1.24, mat, null);
        [[E[0], E[0].clone().sub(C), od], [E[1], E[1].clone().sub(C), od], [P, P.clone().sub(C), odb]].forEach(([q, tt, o]) => {
          if (tt.lengthSq() < 1e-10) return;
          const sk = new THREE.Mesh(new THREE.CylinderGeometry(o * 0.72, o * 0.72, o * 0.55, 18), mat);
          sk.position.copy(q); sk.quaternion.setFromUnitVectors(UP, tt.normalize()); put(sg, sk, null, 'pip');
        });
      } else if (t === 'TEE') {
        const C = pcfP(c.c), P = pcfP(c.p);
        const tt = `Te ${PCF_IN[dn]} ${pre}-${c.l}`;
        if (c === td) {   // agua demi hasta el centro, concentrado por el ramal, diluido a la salida
          const [e, s] = c.e[0][0] < c.e[1][0] ? [E[0], E[1]] : [E[1], E[0]];
          const tdi = k => info(`Te de dilución ${PCF_IN[dn]} ${v.td}`, { svc: svcN[k] });
          // para los flujos el paso recto sigue siendo un solo tramo: lo lleva la primera mitad y la segunda no cuenta
          pipe(sg, e, C, dn, mat, tdi('dem')).userData.flujoTramo = [e.clone(), s.clone()];
          Object.assign(pipe(sg, C, s, dn, mats.dil, tdi('dil')).userData, { dil: true, flujoTramo: [] });
          pipe(sg, C, P, pdn(c.pb || c.b), mats['98'], tdi('98')).userData.metal = true;
        } else {
          pipe(sg, E[0], E[1], dn, mat, info(tt));
          pipe(sg, C, P, pdn(c.pb || c.b), mat, info(tt));
        }
      } else if (t === 'OLET') {
        const C = pcfP(c.c), P = pcfP(c.p);
        const bd = pdn(c.pb || 0.5);
        pipe(sg, C, P, bd, mat, info(`Derivación ${PCF_IN[bd]} ${pre}-${c.l}${R}`, { dn: PCF_IN[bd] }));
      } else if (t === 'COUPLING') {
        const d = new V().subVectors(E[1], E[0]); const L = Math.max(d.length(), 0.014);
        const m = new THREE.Mesh(new THREE.CylinderGeometry(OD[dn] * 0.64, OD[dn] * 0.64, L, 20), STEEL);
        m.position.copy(E[0]).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(UP, d.normalize());
        put(sg, m, info(`Cupla ${PCF_IN[dn]} ${pre}-${c.l}${R}`), 'pip');
      } else if (t === 'UNION') {
        const d = new V().subVectors(E[1], E[0]); const L = Math.max(d.length(), 0.024);
        const ug = new THREE.Group();
        ug.position.copy(E[0]).addScaledVector(d, 0.5); ug.quaternion.setFromUnitVectors(UP, d.normalize());
        ug.add(new THREE.Mesh(new THREE.CylinderGeometry(OD[dn] * 0.72, OD[dn] * 0.72, L, 16), STEEL));
        ug.add(new THREE.Mesh(new THREE.CylinderGeometry(OD[dn] * 1.02, OD[dn] * 1.02, L * 0.55, 6), STEEL));
        ug.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
        put(sg, ug, info(`Unión doble ${PCF_IN[dn]} ${pre}-${c.l}${R}`), 'pip');
      } else if (t.startsWith('REDUCER') && /^EMBUDO/.test(c.d) && /boca abierta/i.test(c.d)) {
        // 13/12 (dato del usuario): el embudo abierto va conectado a la cañería de descarga L10. Se dibuja con la geometría
        // del PCF (boca 6" abierta arriba, cono y reducción a la bajada L10), sobre el mismo eje que la bajada.
        const top = E[0].y >= E[1].y ? E[0] : E[1], bot = top === E[0] ? E[1] : E[0];
        const L = top.distanceTo(bot), r1 = OD[150] / 2, r2 = OD[pdn(c.b2)] / 2, hC = L * 0.55;
        const fm = mat.clone(); fm.side = THREE.DoubleSide;
        const fg = new THREE.Group();
        fg.add(at(cylY(r1, hC, fm, r1, true), 0, -hC / 2, 0));
        fg.add(at(cylY(r2, L - hC, fm, r1, true), 0, -hC - (L - hC) / 2, 0));
        const rim = new THREE.Mesh(new THREE.TorusGeometry(r1, 0.005, 8, 28), fm); rim.rotation.x = Math.PI / 2; fg.add(rim);
        const neck = new THREE.Mesh(new THREE.CylinderGeometry(r2 * 1.25, r2 * 1.25, 0.03, 20), fm); neck.position.y = -L + 0.015; fg.add(neck);
        fg.position.copy(top);
        fg.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
        const embD = `${c.d} · línea ${pre}-${c.l} (${lineDesc}). Embudo abierto conectado a la cañería de descarga L10 (dato del usuario 13/12/2026): las descargas de las bombas caen dentro de la boca abierta y por abajo sigue la bajada L10 con su válvula hasta el colector de vaciado. Geometría del PCF validado.`;
        put(sg, fg, Object.assign({}, base, { t: 'Embudo abierto central de purga/alivio', d: embD, tag: `EMB-${key}`, dn: '6" → ' + PCF_IN[pdn(c.b2)] }), 'val');
      } else if (t.startsWith('REDUCER')) {
        const isSwCoupl = S.isSoda && /CUPLA REDUCCION 1-1\/2" SW x 3\/4" ROSCADA/i.test(c.d);
        if (isSwCoupl) {
          // 16/12 (foto editada SKS-L07): cupla reducción forjada A105 CL3000 1½" SW arriba × ¾" rosca hembra abajo.
          // Nota: cylY(rBot, h, mat, rTop) recibe radio inferior primero y radio superior en el 4º parámetro.
          const pBot = E[0].y <= E[1].y ? E[0] : E[1];
          const pTop = pBot === E[0] ? E[1] : E[0];
          const ax = new V().subVectors(pTop, pBot);
          const L = ax.length();
          const rBody = 0.0335;                              // OD ≈ 67 mm (cuerpo cilíndrico grueso 1½" CL3000)
          const rPipe = OD[40] / 2;                          // OD 48.3 mm (caño 1½" arriba)
          const mBody = M(0xd6dce2, { metalness: 0.16, roughness: 0.62 });
          const mWeld = M(0xe8ebee, { metalness: 0.10, roughness: 0.50 });
          const mFace = M(0x454b52, { metalness: 0.55, roughness: 0.55 });
          const cg = new THREE.Group();
          const hBody = L * 0.72;                            // cuerpo cilíndrico principal (~54 mm)
          const hWeld = L * 0.22;                            // hombro superior con soldadura SW (~16.5 mm)
          const hNeck = Math.max(L - hBody - hWeld, 0.004);  // salida 1½" superior
          // Cara inferior plana (donde entra la rosca hembra ¾")
          cg.add(at(cylY(rBody - 0.001, 0.002, mFace), 0, 0.001, 0));
          // Cuerpo cilíndrico forjado grueso pintado blanco/gris claro
          cg.add(at(cylY(rBody, hBody - 0.002, mBody), 0, 0.002 + (hBody - 0.002) / 2, 0));
          // Hombro superior soldado SW: ancho abajo (rBody) → angosto arriba (rPipe)
          cg.add(at(cylY(rBody, hWeld, mWeld, rPipe), 0, hBody + hWeld / 2, 0));
          // Cuello superior 1½" empalmando con el caño vertical
          cg.add(at(cylY(rPipe, hNeck, mWeld), 0, hBody + hWeld + hNeck / 2, 0));
          cg.position.copy(pBot);
          cg.quaternion.setFromUnitVectors(UP, ax.normalize());
          cg.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
          put(sg, cg, info(`Cupla reducción ¾" roscada × 1½" SW ${pre}-${c.l}`, {
            dn: '1½" SW × ¾" NPT hembra',
            mat: 'Acero forjado A105 CL3000 · SW 1½" arriba / rosca hembra ¾" abajo (foto real 16/12)'
          }), 'pip');
        } else {
          reducer(sg, E[0], E[1], pdn(c.b), pdn(c.b2), mat, info(
            `Reducción ${PCF_IN[pdn(c.b)]} × ${PCF_IN[pdn(c.b2)]} ${pre}-${c.l}`,
            { dn: `${PCF_IN[pdn(c.b)]} × ${PCF_IN[pdn(c.b2)]}` }
          ));
        }
      } else if (t === 'FLANGE' || t === 'FLANGE-BLIND') {
        const d = new V().subVectors(E[1], E[0]); const L = Math.min(Math.max(d.length(), 0.018), 0.06);
        const flMat = S.isSoda && /lado bomba, entrada/i.test(c.d)
          ? M(0x50565e, { metalness: 0.12, roughness: 0.50 })
          : (S.isSoda && /\(entrada bomba\)/i.test(c.d) ? BODY : STEEL);
        const m = new THREE.Mesh(new THREE.CylinderGeometry(FL[dn] / 2, FL[dn] / 2, L, 24), flMat);
        m.position.copy(E[0]).addScaledVector(d, 0.5);
        // PCF cargado con el largo de Plant 3D (4 mm): la cara queda en su lugar y el espesor va hacia el caño
        if (c.cara != null && d.length() < L) m.position.copy(E[c.cara]).addScaledVector(d.clone().normalize(), (c.cara ? -1 : 1) * L / 2);
        m.quaternion.setFromUnitVectors(UP, d.normalize());
        put(sg, m, info(`${t === 'FLANGE' ? 'Brida' : 'Brida ciega'} ${PCF_IN[dn]} ${pre}-${c.l}`), 'pip');
      } else if (t === 'CAP' || t === 'PLUG') {
        const d = new V().subVectors(E[1], E[0]); const L = Math.max(d.length(), 0.012);
        const m = new THREE.Mesh(new THREE.CylinderGeometry(OD[dn] * 0.62, OD[dn] * 0.62, L, t === 'PLUG' ? 6 : 16), STEEL);
        m.position.copy(E[0]).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(UP, d.normalize());
        put(sg, m, info(`Tapón ${PCF_IN[dn]} ${pre}-${c.l}${R}`), 'val');
      } else if (t === 'VALVE') {
        const mid = E[0].clone().add(E[1]).multiplyScalar(0.5);
        const ax = new V().subVectors(E[1], E[0]);
        const d = c.d.toUpperCase();
        let type = 'diaph', o = {}, tg = undefined, title;
        if (/DIAFRAGMA/.test(d) && /RETENCION/.test(d)) { type = 'check'; title = `Válvula retención a diafragma ${PCF_IN[dn]}`; }
        else if (/RETENCION/.test(d)) { type = 'check'; title = `Válvula retención a clapeta ${PCF_IN[dn]}`; }
        else if (/DIAFRAGMA/.test(d)) {
          if (/ACT/.test(d)) {
            o.act = 1; nAct[c.l] = (nAct[c.l] || 0) + 1;
            tg = c.l === 'L04' ? (nAct.L04 === 1 ? v.cvRet : v.cvInj) : undefined;
            title = `Válvula automática diafragma ${PCF_IN[dn]}`;
          } else title = `Válvula diafragma ${PCF_IN[dn]}`;
        }
        else if (/MARIPOSA/.test(d)) { type = 'butterfly'; tg = v.cvBf; title = `Válvula mariposa ON/OFF ${PCF_IN[dn]}`; }
        else if (/GLOBO/.test(d)) { type = 'globe'; tg = v.fv; title = `Válvula reguladora ${PCF_IN[dn]}`; }
        else if (/ESFERICA/.test(d)) {
          if (/ACTUADOR|ACT\./.test(d)) { type = 'actball'; tg = v.cvAd; title = `Válvula esférica ON/OFF ${PCF_IN[dn]}`; }
          else { type = 'ball'; title = `Válvula esférica ${PCF_IN[dn]}`; }
        }
        else title = `Válvula ${PCF_IN[dn]}`;
        if (c.l === 'L05' && firstSuc) { firstSuc = false; tg = S.isSoda ? 'HV-SC' : 'HV-AS'; title = `Válvula de entrada del skid ${PCF_IN[dn]}`; }
        nV[c.l] = (nV[c.l] || 0) + 1;
        if (!tg) tg = `${pre}-${c.l}-V${nV[c.l]}`;
        title += ' ' + tg;
        const vInfo = info(title + R, tg ? { tag: tg } : {});
        // cuerpo entre caras según PCF (largo real) + bonete del modelo anterior
        if (/^HV-(AS|SC)$/.test(tg)) pipe(sg, E[0], E[1], dn, mat, info(`Tramo de admisión ${PCF_IN[dn]} (lugar original de la válvula de entrada; en obra la válvula quedó más arriba)`));
        else if (!(type === 'ball' && dn === 15)) pipe(sg, E[0], E[1], OD[dn] * 1.05, BODY, null, 'val');
        o.len = ax.length();   // largo entre caras del PCF (corrección 13/12)
        o.vert = Math.abs(ax.y) > 0.9 * o.len;
        comp(sg, type, mid, ax, dn, vInfo, o);
      } else if (t === 'INSTRUMENT') {
        const mid = E[0].clone().add(E[1]).multiplyScalar(0.5);
        const ax = new V().subVectors(E[1], E[0]);
        const d = c.d.toUpperCase();
        if (/VORTEX/.test(d)) {
          comp(sg, 'vortex', mid, ax, dn, info(`Caudalímetro Vortex ${PCF_IN[dn]} ${v.ft}`, { tag: v.ft }), { len: ax.length() });
        } else if (c.vq || /CELDA/.test(d)) {
          const tg = c.vq ? v.td : v.ct;
          // 14/12 (foto del usuario): brida ciega 3" de acero crudo con canto amarillo (zincado), sensor E+H CLS50D
          // de cuerpo inox cilíndrico roscado con adaptador hexagonal al centro de la brida, y cable negro desde arriba.
          // Solo apariencia: mismas cotas del PCF (cara de brida en E0, largo hasta E1).
          const axn = ax.clone().normalize(), qA = new THREE.Quaternion().setFromUnitVectors(UP, axn);
          const fl = new THREE.Mesh(new THREE.CylinderGeometry(FL[dn] / 2, FL[dn] / 2, 0.024, 32), M(0x6a6863, { metalness: 0.5, roughness: 0.6 }));
          fl.position.copy(E[0]); fl.quaternion.copy(qA);
          put(sg, fl, info(c.vq ? `Vaina de dilución bridada AISI 316 + brida ciega 3" c/orificio central ${tg}` : `Celda concentración ${tg}`, { tag: tg }), 'val');
          const rim = new THREE.Mesh(new THREE.CylinderGeometry(FL[dn] / 2 + 0.0008, FL[dn] / 2 + 0.0008, 0.022, 32, 1, true), M(0xb49a3e, { metalness: 0.7, roughness: 0.35, side: THREE.DoubleSide }));
          rim.position.copy(E[0]); rim.quaternion.copy(qA); put(sg, rim, null, 'val');           // canto amarillo
          const Lc = E[0].distanceTo(E[1]);
          const seg = (r1, r2, h, off, mat, n) => {
            const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, n || 28), mat);
            m.position.copy(E[0]).addScaledVector(axn, off + h / 2); m.quaternion.copy(qA); put(sg, m, null, 'val'); return m;
          };
          seg(0.026, 0.026, 0.014, 0.012, INOX, 6);                     // adaptador hexagonal roscado
          seg(0.019, 0.019, 0.006, 0.026, INOX, 28);                    // collar
          seg(0.0175, 0.0175, Lc - 0.032 - 0.028, 0.032, INOX, 28);   // cuerpo del sensor inox
          seg(0.012, 0.0175, 0.008, Lc - 0.028, INOX, 28);              // remate superior
          seg(0.008, 0.0065, 0.02, Lc - 0.02, M(0x1a1c1f, { roughness: 0.6 }), 16);   // pasacable negro
          // cable negro: sale para arriba y cae al costado (recorrido estimado)
          const top = E[0].clone().addScaledVector(axn, Lc), side = new V(-1, 0, 0);
          const cur = new THREE.CatmullRomCurve3([
            top.clone(), top.clone().addScaledVector(axn, 0.05).addScaledVector(side, 0.02),
            top.clone().addScaledVector(axn, 0.07).addScaledVector(side, 0.12),
            top.clone().addScaledVector(axn, -0.02).addScaledVector(side, 0.26),
            top.clone().addScaledVector(axn, -0.12).addScaledVector(side, 0.34)]);
          put(sg, new THREE.Mesh(new THREE.TubeGeometry(cur, 40, 0.0035, 8, false), M(0x16181b, { roughness: 0.55 })), null, 'val');
        } else if (/VAINA/.test(d)) {
          const fl = new THREE.Mesh(new THREE.CylinderGeometry(FL[dn] / 2, FL[dn] / 2, Math.max(ax.length(), 0.02), 24), STEEL);
          fl.position.copy(mid); fl.quaternion.setFromUnitVectors(UP, ax.clone().normalize());
          put(sg, fl, info(`Te de dilución ${v.td} · vaina + brida ciega`, { tag: v.td }), 'val');
        } else if (/FILTRO/.test(d)) {
          comp(sg, 'frl', mid, ax, dn, info(`Filtro regulador ${v.frl}`, { tag: v.frl }));
        } else if (/MANOMETRO/.test(d)) {
          // 15/12 (fotos reales PI-011): conjunto ASHCROFT roscado sobre válvula diafragma ½" VALAM:
          // cuerpo inferior PTFE blanco + brida negra del sello con 6 bulones y tuercas inox + cono superior 316L +
          // amortiguador hexagonal alto inox (pos.32) + manómetro ASHCROFT 100 mm inox 0–10 kg/cm² (pos.33).
          const mPtfe = M(0xf2f2ee, { metalness: 0.0, roughness: 0.36 });
          const mSeal = M(0x1f2226, { metalness: 0.08, roughness: 0.55 });
          const mStem = M(0x2a2e33, { metalness: 0.48, roughness: 0.42 });
          const mBolt = M(0xc8cfd6, { metalness: 0.85, roughness: 0.22 });
          const piG = new THREE.Group();
          piG.position.copy(E[0]);
          // 1) Base hexagonal/octogonal PTFE blanco roscada sobre la válvula ½" VALAM (y = 0..26 mm)
          piG.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.030, 0.026, 6), mPtfe), 0, 0.013, 0));
          // 2) Brida negra del sello de diafragma con 6 bulones y tuercas inox (y = 26..46 mm)
          piG.add(at(cylY(0.047, 0.020, mSeal), 0, 0.036, 0));
          for (let i = 0; i < 6; i++) {
            const a = i * Math.PI / 3 + Math.PI / 6, bx = Math.cos(a) * 0.036, bz = Math.sin(a) * 0.036;
            piG.add(at(cylY(0.0038, 0.042, mBolt), bx, 0.039, bz));
            piG.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.0068, 0.0068, 0.007, 6), mBolt), bx, 0.050, bz));
            piG.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.0068, 0.0068, 0.006, 6), mBolt), bx, 0.023, bz));
          }
          // 3) Cuerpo cónico superior ASHCROFT 316L inox + cuello roscado (y = 46..84 mm)
          piG.add(at(cylY(0.027, 0.028, INOX, 0.019), 0, 0.060, 0));
          piG.add(at(cylY(0.011, 0.010, INOX), 0, 0.079, 0));
          // 4) Amortiguador hexagonal alto de acero inoxidable pos.32 (y = 84..146 mm) + vástago roscado oscuro
          piG.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.062, 6), INOX), 0, 0.115, 0));
          piG.add(at(cylY(0.009, 0.018, mStem), 0, 0.155, 0));
          // 5) Manómetro ASHCROFT Ø100 mm caja inox, bisel, carátula blanca 0–10 kg/cm² hacia +Z y tapa trasera
          const yDial = 0.214;
          piG.add(at(cylZ(0.052, 0.036, INOX), 0, yDial, 0));
          piG.add(at(cylZ(0.044, 0.006, INOX), 0, yDial, -0.020));
          const bz = new THREE.Mesh(new THREE.TorusGeometry(0.050, 0.0045, 10, 32), INOX);
          bz.position.set(0, yDial, 0.018); piG.add(bz);
          const fc = DET.facePlate(0.047, DET.dialTex(10, 'kg/cm²', 0), WHITE);
          fc.position.set(0, yDial, 0.0184); piG.add(fc);
          const gl = new THREE.Mesh(new THREE.CircleGeometry(0.049, 32), M(0xdfeaf2, { metalness: 0.0, roughness: 0.05, transparent: true, opacity: 0.25 }));
          gl.position.set(0, yDial, 0.020); piG.add(gl);
          piG.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
          put(sg, piG, info(`Manómetro ${v.pi} · sello + amortiguador`, { tag: v.pi }), 'val');
        } else {
          pipe(sg, E[0], E[1], OD[dn] * 1.1, INSTR, info(`Instrumento ${PCF_IN[dn]} ${pre}-${c.l}`), 'val');
        }
      } else return;
      nBuilt++;
    };
    list.forEach(c => {
      const n = sg.children.length;
      armar(c);
      sg.children.slice(n).forEach(o => {
        if (!o.userData.info) o.userData.ln = `${pre}-${c.l}`;
        if (c.l === 'L01' && svcDe(c) === '98') o.userData.metal = true;   // ramal de la te: en obra es del mismo caño que la L01
        if (svcDe(c) === 'dil') o.userData.dil = true;   // ya diluido: en Pruebas va con su color
      });
    });

    // Aislación + tracing (sólo soda), sobre los caños de 48 %
    if (S.isSoda) {
      const ii = { t: 'Aislación lana mineral 25 mm + tracing eléctrico', d: 'Cobertura chapa aluminio Ø98 mm + cinta calefactora autorregulante sobre las líneas de soda 48 % del PCF (SKS-L04/L05/L07/L08/L11). En obra: lleva, falta colocar (dato del usuario 10/12/2026).', area: S.area, bom: 'Pos. 89–96', mat: 'Lana mineral 25 mm + Al' };
      ins.forEach(([a, b]) => {
        const d = new V().subVectors(b, a); const L = d.length();
        if (L < 0.12) return;
        const u = d.clone().normalize();
        const a2 = a.clone().addScaledVector(u, 0.04), b2 = b.clone().addScaledVector(u, -0.04);
        pipe(sg, a2, b2, 0.098, INS, ii, 'ais');
        const off = Math.abs(u.y) > 0.9 ? new V(0, 0, 0.028) : new V(0, -0.028, 0);
        pipe(sg, a2.clone().add(off), b2.clone().add(off), 0.008, TRACE, null, 'ais');
      });
    }
    return nBuilt;
  }

  SETS.forEach(S => {
    const removed = pcfAudit(S);   // 0: ya no se arma dos veces
    const built = pcfBuild(S);
    pcfStats[S.isSoda ? 'S' : 'A'] = { removed, built };
    // Obra 11/12 (dato del usuario): sin la esférica del extremo, el límite de batería de agua demi (AD1/AD2)
    // pasa a la brida del extremo del carretel (X local PCF -23 → skid 195 mm). Se mueven brida, rótulo y punto snap.
    const adTag = S.v.adTag, dx = (-23 + PCF_OFF) / 1000 - 0.008;
    S.sg.traverse(o => {
      const i = o.userData && o.userData.info;
      if (i && i.tag === `TI-${adTag}`) {
        o.position.x += dx;
        i.d = (i.d || '') + ' · OBRA 11/12: el límite de batería pasó a la brida del extremo del carretel, donde antes estaba la esférica manual (dato del usuario).';
      }
    });
    allLabels.forEach(l => {
      if (l.obj.element && l.obj.element.textContent === `TI ${adTag} (2")`) {
        let p = l.obj.parent, inSk = false; while (p) { if (p === S.sg) inSk = true; p = p.parent; }
        if (inSk) l.obj.position.x += dx;
      }
    });
    pendingSnaps.forEach(sp => { if (sp.label === `Tie-In ${adTag} (2")`) sp.localPos = sp.localPos.clone().add(new V(dx, 0, 0)); });
  });
  window.__pcfStats = pcfStats;
  scene.updateMatrixWorld(true);


  const OBRA_COL = []; // { mat, svc: {c,m,r,cc,rm,ei}, obra: {c,m,r,cc,rm,ei} }
  let obraOn = true;
  function obraMat(base, svcHex, obraHex, obraMetal = 0.12, obraRough = 0.58, opts = {}) {
    const m = opts.physical
      ? new THREE.MeshPhysicalMaterial({
          color: base.color.getHex(),
          metalness: base.metalness,
          roughness: base.roughness,
          side: base.side,
          clearcoat: opts.clearcoat || 0,
          clearcoatRoughness: opts.clearcoatRoughness ?? 0.28,
          reflectivity: opts.reflectivity ?? 0.55
        })
      : base.clone();
    OBRA_COL.push({
      mat: m,
      svc: { c: svcHex, m: base.metalness, r: base.roughness, cc: 0, rm: null, ei: 1.0 },
      obra: {
        c: obraHex,
        m: obraMetal,
        r: obraRough,
        cc: opts.clearcoat || 0,
        rm: opts.roughnessMap || null,
        ei: opts.envMapIntensity ?? 1.0
      }
    });
    return m;
  }
  function setObraColors(on) {
    obraOn = on;
    OBRA_COL.forEach(e => {
      const k = on ? e.obra : e.svc;
      e.mat.color.setHex(k.c);
      e.mat.metalness = k.m;
      e.mat.roughness = k.r;
      e.mat.envMapIntensity = k.ei;
      if ('clearcoat' in e.mat) e.mat.clearcoat = k.cc;
      if (e.mat.roughnessMap !== k.rm) e.mat.roughnessMap = k.rm;
      e.mat.needsUpdate = true;
      if (e.mat.__flowGhost) {
        e.mat.__flowGhost.color.setHex(k.c);
        e.mat.__flowGhost.needsUpdate = true;
      }
    });
  }

  const GALV_HEX = 0xbec5cc;       // caño metálico (línea superior, retorno, interconexiones)
  const AIR_HEX = 0x2a62c9;        // aire de instrumentos azul (visto en obra)
  const FRAME_OBRA = 0x25282d;     // estructura de skids pintada de negro
  const METAL_PIPE_OPTS = { envMapIntensity: 1.15, roughnessMap: rolledRoughTex };
  const PLASTIC_PIPE_OPTS = { physical: true, clearcoat: 0.30, clearcoatRoughness: 0.28, reflectivity: 0.55, envMapIntensity: 1.05 };
  const AIR_PIPE_OPTS = { physical: true, clearcoat: 0.22, clearcoatRoughness: 0.32, envMapIntensity: 1.0 };

  SETS.forEach(S => {
    const v = S.v;
    const plasticHex = S.isSoda ? 0xefeee8 : 0x7c848c; // Soda: blanco · Ácido: CPVC gris Sch.80
    const mk = new Map();
    const get = (key, base, svcHex, obraHex, mt, rg, opts) => {
      if (!mk.has(key)) mk.set(key, obraMat(base, svcHex, obraHex, mt, rg, opts));
      return mk.get(key);
    };
    const m98 = M(SVC[v.k98].c), mDem = M(SVC.dem.c), mDil = M(SVC[v.kdil].c), mAir = M(SVC.air.c), mVac = M(SVC.vac.c);
    const tmp = new V();
    S.sg.traverse(o => {
      if (!o.isMesh) return;
      const mat = o.material;
      if (mat === FRAME) { o.material = get('frame', FRAME, FRAME.color.getHex(), FRAME_OBRA, 0.35, 0.46, { envMapIntensity: 1.05, roughnessMap: rolledRoughTex }); return; }
      if (mat === mDem) { o.material = get('dem', mat, SVC.dem.c, GALV_HEX, 0.78, 0.32, METAL_PIPE_OPTS); return; }
      if (mat === mDil) { o.material = get('dil', mat, SVC[v.kdil].c, GALV_HEX, 0.78, 0.32, METAL_PIPE_OPTS); return; }
      if (mat === mAir) { o.material = get('air', mat, SVC.air.c, AIR_HEX, 0.0, 0.36, AIR_PIPE_OPTS); return; }
      if (mat === mVac) { o.material = get('vac', mat, SVC.vac.c, plasticHex, 0.0, 0.34, PLASTIC_PIPE_OPTS); return; }
      if (mat === m98) {
        // En obra: tramos bajos (admisión, bombas) en plástico; tramos altos (retorno/impulsión) metálicos
        o.getWorldPosition(tmp);
        const yLoc = S.sg.worldToLocal(tmp.clone()).y;
        o.material = yLoc > 1.30 || o.userData.metal
          ? get('98hi', mat, SVC[v.k98].c, GALV_HEX, 0.78, 0.32, METAL_PIPE_OPTS)
          : get('98lo', mat, SVC[v.k98].c, plasticHex, 0.0, 0.34, PLASTIC_PIPE_OPTS);
      }
    });
  });

  // 13/12 (dato del usuario): el embudo abierto, conectado a la descarga L10, toma el color de su bajada (CPVC gris / blanco) en las dos caras
  SETS.forEach(S => {
    const plasticHex = S.isSoda ? 0xefeee8 : 0x7c848c;
    const fm = obraMat(M(SVC[S.v.k98].c, { side: THREE.DoubleSide }), SVC[S.v.k98].c, plasticHex, 0.0, 0.34, PLASTIC_PIPE_OPTS);
    S.sg.traverse(o => { const i = o.userData && o.userData.info; if (i && /^Embudo abierto/.test(i.t || '')) o.traverse(m => { if (m.isMesh) m.material = fm; }); });
  });

  const obraG = new THREE.Group();
  scene.add(obraG);
  const OBRA_INFO = (t, d, area, extra = {}) => Object.assign({ t, d, area, mat: 'Según obra (verificar)' }, extra);
  const TRAY = M(0xc6cbd0, { metalness: 0.78, roughness: 0.32, envMapIntensity: 1.12, roughnessMap: rolledRoughTex, side: THREE.DoubleSide });
  const OBRA_SPOOLS = (window.__MAQUETA_DATA__ && window.__MAQUETA_DATA__.OBRA_SPOOLS) || {};
