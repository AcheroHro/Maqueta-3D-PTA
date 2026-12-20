// @parte scene.js · 40-interconexion · spools PCF de obra: interconexión, aire, Agua Demi y manifolds. No corre suelta: build.py junta las partes en orden y saca esta línea.
  // --- Spools dibujados por el usuario en su app (PCF) y ubicados en la maqueta (12/12/2026) ---
  //     place: origen del PCF en mundo (O), eje X del PCF (ux) y eje Z del PCF (uz) en mundo.
  const SP_OD = { 0.5: 0.0213, 0.75: 0.0267, 1: 0.0334, 1.25: 0.0422, 1.5: 0.0483, 2: 0.0603, 3: 0.0889, 4: 0.1143 };
  const SP_FL = { 0.5: 0.089, 0.75: 0.099, 1: 0.108, 1.25: 0.117, 1.5: 0.127, 2: 0.152, 3: 0.190, 4: 0.229 };
  const SPOOL_USE = [];   // spools PCF colocados en la maqueta (para el MTO)
  function placeSpool(g, key, O, ux, uz, mat, info, layer) {
    const sp = OBRA_SPOOLS[key];
    const spTag = (info && info.tag) || ('SPOOL-' + key.toUpperCase());
    SPOOL_USE.push({ key, area: info && info.area, t: info && info.t, tag: spTag });
    const spg = new THREE.Group();
    spg.userData.layer = layer;
    spg.userData.spoolTag = spTag;
    spg.userData.spoolTitle = (info && info.t) || (sp && sp.ref) || key;
    spg.userData.spoolArea = (info && info.area) || '';
    g.add(spg);
    g = spg;
    const uy = new V().crossVectors(uz, ux).normalize();
    const P = a => O.clone().addScaledVector(ux, a[0] / 1000).addScaledVector(uy, a[1] / 1000).addScaledVector(uz, a[2] / 1000);
    if (PCFX) {
      spg.userData.pcfLine = pcfRegAdd({
        id: spTag, src: 'spool',
        group: /^EXIST-/i.test(spTag) ? 'Cañería existente (referencia)' : 'Interconexión (spools de obra)',
        area: spg.userData.spoolArea,
        title: spg.userData.spoolTitle, ref: sp.ref || key, spec: sp.spec || '', grp: spg, toLocal: P, comps: PCFX.fromSpool(sp)
      });
    }
    let first = true;
    const inf = c => { const base = first ? info : { ...info, tag: undefined }; first = false;
      return { ...base, d: (base.d || '') + ' · Pieza: ' + c.desc }; };
    const pts = { lo: null, end: null };
    sp.comps.forEach(c => {
      if (c.t === 'OLET' && c.c && c.b) {
        const C = P(c.c), Bp = P(c.b);
        const bdn = c.b[3] || 0.5, bod = SP_OD[bdn] || bdn * 0.0254 * 1.2;
        const d = Bp.clone().sub(C), L = d.length(), dir = d.clone().normalize();
        const og = new THREE.Group();
        const rBase = bod * 0.92, rCoupl = bod * 0.72;
        og.add(at(cylY(rBase, L * 0.42, mat, rCoupl), 0, L * 0.21, 0));           // base forjada soldada sobre caño principal
        og.add(at(cylY(rCoupl, L * 0.58, mat), 0, L * 0.71, 0));                 // cuerpo cupla roscada ½"
        const rim = new THREE.Mesh(new THREE.TorusGeometry(rCoupl * 0.85, 0.0022, 8, 18), M(0x3a4046, { metalness: 0.7, roughness: 0.4 }));
        rim.rotation.x = Math.PI / 2;
        og.add(at(rim, 0, L, 0));                                                // boca superior roscada ½" lista para manómetro
        og.position.copy(C);
        og.quaternion.setFromUnitVectors(UP, dir);
        og.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
        put(g, og, Object.assign({}, inf(c), {
          t: `Cupla roscada ${bdn === 0.5 ? '½"' : bdn + '"'} (toma manómetro)`,
          d: 'Cupla roscada ½" soldada sobre el spool de alimentación Agua Demi 2" (pendiente colocación de manómetro) · ' + c.desc
        }), layer);
        return;
      }
      if (!c.e || !c.e.length) return;
      const dn = c.e[0][3], od = SP_OD[dn] || dn * 0.0254 * 1.2;
      const a = P(c.e[0]), b = c.e[1] ? P(c.e[1]) : a;
      [a, b].forEach(p => { if (!pts.lo || p.y < pts.lo.y) pts.lo = p; });
      if (c.t === 'PIPE') { pipe(g, a, b, od, mat, inf(c), layer); pts.end = b; }
      else if (c.t === 'ELBOW' && c.c) {
        // En PCF, CENTRE-POINT del codo es el vértice (cruce de las rectas), no el centro del arco:
        // centro del arco = E1 + E2 − vértice.
        const C = a.clone().add(b).sub(P(c.c)), u = a.clone().sub(C), R = u.length(); u.normalize();
        const w2 = b.clone().sub(C).normalize();
        const w = new V().crossVectors(u, w2).normalize(), v = new V().crossVectors(w, u);
        const ang = Math.acos(Math.max(-1, Math.min(1, u.dot(w2))));
        const m = new THREE.Mesh(new THREE.TorusGeometry(R, od / 2, 12, 16, ang), mat);
        m.matrixAutoUpdate = true;
        m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(u, v, w));
        m.position.copy(C);
        put(g, m, inf(c), layer);
        // casquillo SW (3000 lb): anillos en los extremos (los codos BW no llevan)
        if (!/BW$/.test(c.skey || '')) [[a, u.clone().cross(w).negate()], [b, w2.clone().cross(w)]].forEach(([p, t]) => {
          const s = new THREE.Mesh(new THREE.CylinderGeometry(od * 0.72, od * 0.72, od * 0.55, 18), mat);
          s.position.copy(p); s.quaternion.setFromUnitVectors(UP, t.normalize()); put(g, s, null, layer);
        });
      } else if (c.t === 'FLANGE') {
        // cara de la brida en el extremo que da a la boquilla (b); el cuerpo (18 mm, B16.5 SO 1½") sigue el caño
        const d = a.clone().sub(b); const L = Math.max(d.length(), 0.018); d.normalize();
        const f = new THREE.Mesh(new THREE.CylinderGeometry((SP_FL[dn] || od * 2.6) / 2, (SP_FL[dn] || od * 2.6) / 2, L, 24), mat);
        f.position.copy(b).addScaledVector(d, L / 2);
        f.quaternion.setFromUnitVectors(UP, d);
        put(g, f, inf(c), layer);
      } else if (/^REDUCER/.test(c.t) && c.e.length >= 2) {
        const od2 = SP_OD[c.e[1][3]] || c.e[1][3] * 0.0254 * 1.2, d = b.clone().sub(a), L = d.length();
        const m = new THREE.Mesh(new THREE.CylinderGeometry(od2 / 2, od / 2, L, 20), mat);
        m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(UP, d.normalize());
        put(g, m, inf(c), layer); pts.end = b;
      } else if (c.t === 'TEE' && c.c && c.b) {
        // 14/12: tee SW 3000 (PCF del usuario): cuerpo sobre el recorrido + derivación hasta BRANCH1-POINT
        const C = P(c.c), Bp = P(c.b), ii = inf(c);
        const body = new THREE.Mesh(new THREE.CylinderGeometry(od * 0.72, od * 0.72, a.distanceTo(b), 18), mat);
        body.position.copy(a).lerp(b, 0.5); body.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
        put(g, body, ii, layer);
        const br = new THREE.Mesh(new THREE.CylinderGeometry(od * 0.72, od * 0.72, C.distanceTo(Bp), 18), mat);
        br.position.copy(C).lerp(Bp, 0.5); br.quaternion.setFromUnitVectors(UP, Bp.clone().sub(C).normalize());
        put(g, br, null, layer);
      } else if (c.t === 'VALVE' && c.e.length >= 2) {
        const d = b.clone().sub(a), L = d.length(); d.normalize();
        // vástago horizontal en válvulas verticales; 14/12 (pedido del usuario): las de 2" y la de 3" giradas 180°
        const st = Math.abs(d.dot(uz)) > 0.9 ? ux.clone() : uz.clone().projectOnPlane(d).normalize();
        const mid = a.clone().addScaledVector(d, L / 2);
        const ii = inf(c);
        if (key === 'salida_soda' && Math.abs(dn - 2) < 0.05) {
          // 15/12 (foto real del usuario): válvulas 2" de la salida de soda diluida — cuerpo y actuador neumático
          // a diafragma pintados de blanco, bonete cuadrado abulonado, cilindro superior con indicador lateral,
          // vástago roscado de acero y volante superior gris fundición de 3 rayos. Mismas cotas del PCF (L = 7").
          ii.d = (ii.d || '') + ' · Apariencia según foto real de obra 15/12/2026 (cuerpo y actuador blanco con volante manual superior).';
          const vw = M(0xf2f4f6, { metalness: 0.08, roughness: 0.34 });       // pintura epoxi blanca
          const vWheel = M(0x4e5964, { metalness: 0.45, roughness: 0.50 });   // volante fundición gris
          const vStem = M(0x5b5853, { metalness: 0.78, roughness: 0.42 });    // vástago roscado acero
          const side = new V().crossVectors(d, st).normalize();
          const vg = new THREE.Group();
          vg.position.copy(mid);
          // Ejes locales de vg: X = d (eje caño), Y = st (eje bonete/actuador/volante), Z = side
          vg.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(d, st, side));

          // 1) Bridas extremas 2" Cl.150 (152 mm OD, 20 mm esp.) y cuerpo inferior tipo diafragma
          const flR = (SP_FL[dn] || od * 2.6) / 2;
          [-1, 1].forEach(sg2 => {
            const f = new THREE.Mesh(cachedGeo(gKey('VFL', flR, 0.02), () => new THREE.CylinderGeometry(flR, flR, 0.02, 24)), vw);
            f.rotation.z = Math.PI / 2;
            f.position.set(sg2 * (L / 2 - 0.01), 0, 0);
            f.userData.vflg = 1;
            vg.add(f);
          });
          const bodyCyl = new THREE.Mesh(new THREE.CylinderGeometry(od * 0.58, od * 0.58, L - 0.036, 20), vw);
          bodyCyl.rotation.z = Math.PI / 2;
          vg.add(bodyCyl);
          // Cuello / puente central y placa cuadrada del bonete con 4 bulones
          vg.add(at(box(0.086, 0.048, 0.086, vw), 0, 0.032, 0));
          vg.add(at(box(0.104, 0.018, 0.104, vw), 0, 0.060, 0));
          [[-0.038, -0.038], [-0.038, 0.038], [0.038, -0.038], [0.038, 0.038]].forEach(([bx, bz]) => {
            vg.add(at(cylY(0.006, 0.022, vw), bx, 0.075, bz));
          });
          // Columna inferior con nervaduras + base escalonada del actuador
          vg.add(at(cylY(0.040, 0.082, vw), 0, 0.108, 0));
          vg.add(at(box(0.022, 0.078, 0.088, vw), 0, 0.108, 0));
          vg.add(at(cylY(0.056, 0.032, vw), 0, 0.160, 0));

          // 2) Actuador neumático a diafragma (carcasa ancha blanca con brida abulonada y toma lateral)
          vg.add(at(cylY(0.064, 0.024, vw, 0.084), 0, 0.186, 0));
          vg.add(at(cylY(0.102, 0.020, vw), 0, 0.208, 0));
          for (let k = 0; k < 10; k++) {
            const ang = (k / 10) * Math.PI * 2;
            vg.add(at(cylY(0.0045, 0.030, vw), Math.cos(ang) * 0.092, 0.208, Math.sin(ang) * 0.092));
          }
          vg.add(at(cylY(0.084, 0.026, vw, 0.064), 0, 0.230, 0));
          // Toma lateral en la carcasa del diafragma
          vg.add(at(cylX(0.018, 0.032, vw), -0.088, 0.208, 0));

          // 3) Collar intermedio y cilindro superior (resorte / override) + indicador lateral metálico
          vg.add(at(cylY(0.056, 0.044, vw), 0, 0.264, 0));
          vg.add(at(cylY(0.038, 0.118, vw), 0, 0.344, 0));
          // Varilla y escuadra del indicador de posición lateral
          vg.add(at(cylY(0.004, 0.092, INOX), 0.048, 0.332, 0));
          vg.add(at(box(0.032, 0.008, 0.012, INOX), 0.054, 0.378, 0));
          vg.add(at(cylY(0.0045, 0.016, INOX), 0.066, 0.382, 0));

          // 4) Vástago roscado de acero, tuerca hexagonal y volante superior gris de 3 rayos
          vg.add(at(cylY(0.011, 0.095, vStem), 0, 0.448, 0));
          const hexNut = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.018, 6), vStem);
          vg.add(at(hexNut, 0, 0.422, 0));
          const yW = 0.495, rW = 0.098;
          const rim = new THREE.Mesh(new THREE.TorusGeometry(rW, 0.013, 10, 28), vWheel);
          rim.rotation.x = Math.PI / 2;
          vg.add(at(rim, 0, yW, 0));
          vg.add(at(cylY(0.022, 0.026, vWheel), 0, yW, 0));
          for (let k = 0; k < 3; k++) {
            const ang = (k / 3) * Math.PI * 2;
            const spk = box(rW * 0.92, 0.012, 0.016, vWheel);
            spk.position.set(Math.cos(ang) * rW * 0.48, yW, Math.sin(ang) * rW * 0.48);
            spk.rotation.y = -ang;
            vg.add(spk);
          }
          detMerge(vg);
          vg.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.userData.layer = layer; } });
          put(g, vg, ii, layer);
        } else if ((key === 'salida_soda' || key.startsWith('ad_main_3in')) && Math.abs(dn - 3) < 0.05) {
          const isSaunders = key.startsWith('ad_main_3in');
          // 15/12 y 18/12 (fotos reales del usuario): válvula diafragma 3" CL150 RF (VALAM en salida soda / SAUNDERS en Agua Demi existente)
          if (isSaunders) {
            ii.t = 'Válvula diafragma 3" CL150 RF SAUNDERS · Agua Demi existente';
            ii.tag = 'HV-AD-3IN';
            ii.d = (ii.d || '') + ' · Apariencia según foto real 18/12/2026 (válvula a diafragma SAUNDERS 3" CL150 RF en fundición oscura con bonete nervado y volante de 3 rayos).';
          } else {
            ii.d = (ii.d || '') + ' · Apariencia según fotos reales de obra 15/12/2026 (válvula diafragma VALAM 3" negra con indicador amarillo y volante de 3 rayos).';
          }
          const vBlk = isSaunders ? M(0x2f3338, { metalness: 0.45, roughness: 0.62 }) : BODY;
          const vYlw = isSaunders ? M(0x3a3f45, { metalness: 0.48, roughness: 0.58 }) : M(0xe6b817, { roughness: 0.36, metalness: 0.08 });
          const vGsk = M(0x23262a, { roughness: 0.85, metalness: 0.02 });     // goma del diafragma entre cuerpo y bonete
          const vSt = isSaunders ? uy.clone() : st;                           // SAUNDERS en Agua Demi: volante horizontal mirando hacia las bateas (+Z)
          const side = new V().crossVectors(d, vSt).normalize();
          const vg = new THREE.Group();
          vg.position.copy(mid);
          vg.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(d, vSt, side));

          // 1) Bridas extremas 3" Cl.150 (190 mm OD, 22 mm esp.) y cuerpo pasaje tipo diafragma
          const flR = (SP_FL[dn] || od * 2.14) / 2;
          [-1, 1].forEach(sg2 => {
            const f = new THREE.Mesh(cachedGeo(gKey('VFL', flR, 0.022), () => new THREE.CylinderGeometry(flR, flR, 0.022, 28)), vBlk);
            f.rotation.z = Math.PI / 2;
            f.position.set(sg2 * (L / 2 - 0.011), 0, 0);
            f.userData.vflg = 1;
            vg.add(f);
          });
          const bodyCyl = new THREE.Mesh(new THREE.CylinderGeometry(od * 0.56, od * 0.56, L - 0.04, 22), vBlk);
          bodyCyl.rotation.z = Math.PI / 2;
          vg.add(bodyCyl);
          // Puente central del cuerpo + brida cuadrada de diafragma con goma intermedia y 4 bulones
          vg.add(at(box(0.145, 0.068, 0.130, vBlk), 0, 0.036, 0));
          vg.add(at(box(0.168, 0.016, 0.158, vBlk), 0, 0.072, 0));
          vg.add(at(box(0.172, 0.008, 0.162, vGsk), 0, 0.084, 0));
          vg.add(at(box(0.166, 0.018, 0.156, vBlk), 0, 0.097, 0));
          [[-0.064, -0.058], [-0.064, 0.058], [0.064, -0.058], [0.064, 0.058]].forEach(([bx, bz]) => {
            vg.add(at(cylY(0.008, 0.048, BLK), bx, 0.096, bz));
          });

          // 2) Bonete domo nervado negro (radial ribs como en la foto)
          vg.add(at(cylY(0.066, 0.052, vBlk, 0.046), 0, 0.132, 0));
          for (let k = 0; k < 6; k++) {
            const ang = (k / 6) * Math.PI * 2;
            const rib = box(0.016, 0.048, 0.118, vBlk);
            rib.position.set(0, 0.128, 0);
            rib.rotation.y = ang;
            vg.add(rib);
          }

          // 3) Camisa / cuello superior + maza cilíndrica del volante
          vg.add(at(cylY(0.031, 0.054, vYlw), 0, 0.184, 0));
          vg.add(at(cylY(0.034, 0.060, vBlk), 0, 0.240, 0));

          // 4) Volante de 3 rayos en fundición oscura
          const yW = 0.272, rW = 0.138;
          const rim = new THREE.Mesh(new THREE.TorusGeometry(rW, 0.016, 12, 32), vBlk);
          rim.rotation.x = Math.PI / 2;
          vg.add(at(rim, 0, yW, 0));
          vg.add(at(cylY(0.030, 0.028, vBlk), 0, yW, 0));
          for (let k = 0; k < 3; k++) {
            const ang = (k / 3) * Math.PI * 2;
            const spk = box(rW * 0.90, 0.015, 0.022, vBlk);
            spk.position.set(Math.cos(ang) * rW * 0.47, yW, Math.sin(ang) * rW * 0.47);
            spk.rotation.y = -ang;
            vg.add(spk);
          }
          // Precinto azul VALAM colgando del volante (solo en salida de soda)
          if (!isSaunders) blueTag(vg, 0.095, yW - 0.025, 0.085);

          detMerge(vg);
          vg.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.userData.layer = layer; } });
          put(g, vg, ii, layer);
        } else if (c.skey === 'VBSC') {
          // Válvula esférica roscada ½" 3 piezas (tipo GENEBRE) en spools de aire
          const vm = M(0xc2c8ce, { metalness: 0.85, roughness: 0.26, envMapIntensity: 1.2, roughnessMap: brushedRoughTex });
          const vSt = key.startsWith('manifold_aire_') ? ux.clone().negate() : st; // manija hacia costado libre de la batea (+X)
          const side = new V().crossVectors(d, vSt).normalize();
          const vg = new THREE.Group();
          vg.position.copy(mid);
          vg.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(d, vSt, side));
          const bCyl = new THREE.Mesh(new THREE.CylinderGeometry(od * 0.78, od * 0.78, L, 16), vm);
          bCyl.rotation.z = Math.PI / 2;
          vg.add(bCyl);
          vg.add(new THREE.Mesh(new THREE.SphereGeometry(od * 0.90, 14, 10), vm));
          vg.add(at(cylY(0.0045, 0.022, INOX), 0, od * 0.85, 0));
          vg.add(at(box(0.068, 0.006, 0.011, M(0x1d4ed8, { roughness: 0.40 })), 0.028, od * 1.18, 0));
          detMerge(vg);
          vg.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.userData.layer = layer; } });
          put(g, vg, ii, layer);
        } else if (c.skey === 'VTSC' || key === 'alimentacion_aire') {
          // 15/12 (dato del usuario): válvula esférica roscada ¾" existente de donde nace la alimentación de aire
          ii.d = (ii.d || '') + ' · Válvula esférica ¾" existente (origen alimentación de aire a los skids, dato del usuario 15/12/2026).';
          const vm = M(0x9aa2a8, { metalness: 0.72, roughness: 0.34 });
          const side = new V().crossVectors(d, st).normalize();
          const vg = new THREE.Group();
          vg.position.copy(mid);
          vg.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(d, st, side));
          const bCyl = new THREE.Mesh(new THREE.CylinderGeometry(od * 0.72, od * 0.72, L, 16), vm);
          bCyl.rotation.z = Math.PI / 2;
          vg.add(bCyl);
          vg.add(new THREE.Mesh(new THREE.SphereGeometry(od * 0.92, 16, 12), vm));
          vg.add(at(cylY(0.006, 0.032, INOX), 0, od * 0.95, 0));
          vg.add(at(box(0.115, 0.009, 0.016, M(0xd2302a, { roughness: 0.42 })), 0.048, od * 1.32, 0));
          vg.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.userData.layer = layer; } });
          put(g, vg, ii, layer);
        } else {
          // 14/12: válvula esclusa bridada (PCF del usuario): cuerpo, bonete y volante
          const vm = M(0x3d4247, { metalness: 0.5, roughness: 0.5 });
          const vg = new THREE.Group();
          const bd = new THREE.Mesh(new THREE.CylinderGeometry(od * 0.95, od * 0.95, L * 0.55, 20), vm);
          bd.position.copy(mid); bd.quaternion.setFromUnitVectors(UP, d); vg.add(bd);
          [a, b].forEach((p, k) => { const f = new THREE.Mesh(new THREE.CylinderGeometry((SP_FL[dn] || od * 2.6) / 2, (SP_FL[dn] || od * 2.6) / 2, 0.02, 24), vm);
            f.position.copy(p).addScaledVector(d, k ? -0.01 : 0.01); f.quaternion.setFromUnitVectors(UP, d); vg.add(f); });
          const hL = L * 1.1, bn = new THREE.Mesh(new THREE.CylinderGeometry(od * 0.35, od * 0.5, hL, 14), vm);
          bn.position.copy(mid).addScaledVector(st, hL / 2); bn.quaternion.setFromUnitVectors(UP, st); vg.add(bn);
          const hw = new THREE.Mesh(new THREE.TorusGeometry(od * 1.3, od * 0.12, 8, 24), M(0xd2302a, { roughness: 0.42 }));
          hw.position.copy(mid).addScaledVector(st, hL); hw.quaternion.setFromUnitVectors(new V(0, 0, 1), st); vg.add(hw);
          vg.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.userData.layer = layer; } });
          if (key.startsWith('ad_main_3in')) {
            ii.t = 'Válvula esclusa 3" CL150 RF · Agua Demi existente';
            ii.tag = 'HV-AD-3IN';
          }
          put(g, vg, ii, layer);
        }
      } else if (c.t === 'CAP' && c.e.length >= 2) {
        const d = b.clone().sub(a), L = Math.max(d.length(), 0.022);
        const dir = d.length() > 1e-4 ? d.normalize() : uz.clone();
        const m = new THREE.Mesh(new THREE.CylinderGeometry(od * 0.72, od * 0.72, L, 16), mat);
        m.position.copy(a).addScaledVector(dir, L / 2); m.quaternion.setFromUnitVectors(UP, dir);
        put(g, m, inf(c), layer);
      } else if (c.t === 'COUPLING') {
        const d = b.clone().sub(a), L = Math.max(d.length(), 0.032);
        const dir = d.length() > 1e-4 ? d.normalize() : uy.clone();
        const m = new THREE.Mesh(new THREE.CylinderGeometry(od * 0.74, od * 0.74, L, 16), mat);
        m.position.copy(a); m.quaternion.setFromUnitVectors(UP, dir);
        put(g, m, inf(c), layer);
      } else if (c.t === 'UNION' && c.e.length >= 2) {
        // Unión doble (mismas proporciones que en los skids): cuerpo y tuerca hexagonal en el medio
        const d = b.clone().sub(a), L = Math.max(d.length(), 0.024);
        const dir = d.length() > 1e-4 ? d.normalize() : uy.clone();
        const ug = new THREE.Group();
        ug.add(cylY(od * 0.72, L, mat));
        ug.add(new THREE.Mesh(new THREE.CylinderGeometry(od * 1.02, od * 1.02, L * 0.55, 6), mat));
        ug.position.copy(a).addScaledVector(dir, L / 2); ug.quaternion.setFromUnitVectors(UP, dir);
        ug.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
        put(g, ug, inf(c), layer);
      } else if (c.t === 'PLUG' && c.e.length >= 2) {
        // Tapón roscado (como en los skids): cabeza hexagonal
        const d = b.clone().sub(a), L = Math.max(d.length(), 0.012);
        const dir = d.length() > 1e-4 ? d.normalize() : uy.clone();
        const m = new THREE.Mesh(new THREE.CylinderGeometry(od * 0.62, od * 0.62, L, 6), mat);
        m.position.copy(a).addScaledVector(dir, L / 2); m.quaternion.setFromUnitVectors(UP, dir);
        put(g, m, inf(c), layer);
      } else if (c.e.length >= 2) { pipe(g, a, b, od, mat, inf(c), layer); }
    });
    return pts;
  }

  // 13/12 (pedido del usuario): recorrido con codos 90° socket weld 3000 (ASME B16.11) en cada quiebre, en lugar de
  // esferas. Centro a fondo de casquillo según B16.11; casquillos en los dos extremos del codo.
  const SW_CE = { 25: 0.0224, 32: 0.0270, 40: 0.0318, 50: 0.0381 };
  function swRun(g, pts, dn, mat, info, layer) {
    const od = OD[dn], e = SW_CE[dn] || od * 0.66;
    const P = pts.map(q => q.clone()), segA = [P[0]], segB = [];
    for (let i = 1; i < P.length - 1; i++) {
      const a = P[i].clone().sub(P[i - 1]).normalize(), b = P[i + 1].clone().sub(P[i]).normalize();
      const p1 = P[i].clone().addScaledVector(a, -e), p2 = P[i].clone().addScaledVector(b, e);
      segB.push(p1); segA.push(p2);
      const C = p1.clone().add(p2).sub(P[i]), u = p1.clone().sub(C).normalize(), w2 = p2.clone().sub(C).normalize();
      const w = new V().crossVectors(u, w2).normalize(), vv = new V().crossVectors(w, u);
      const ang = Math.acos(Math.max(-1, Math.min(1, u.dot(w2))));
      const m = new THREE.Mesh(new THREE.TorusGeometry(p1.distanceTo(C), od / 2, 12, 16, ang), mat);
      m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(u, vv, w)); m.position.copy(C);
      put(g, m, info ? { ...info, tag: undefined } : null, layer);
      [[p1, a], [p2, b]].forEach(([q, t]) => {
        const sk = new THREE.Mesh(new THREE.CylinderGeometry(od * 0.72, od * 0.72, od * 0.55, 18), mat);
        sk.position.copy(q); sk.quaternion.setFromUnitVectors(new V(0, 1, 0), t); put(g, sk, null, layer);
      });
    }
    segB.push(P[P.length - 1]);
    segA.forEach((q, i) => pipe(g, q, segB[i], dn, mat, i === 0 ? info : (info ? { ...info, tag: undefined } : null), layer));
  }

  SETS.forEach(S => {
    const v = S.v, sg = S.sg, tg = S.tg, area = S.area;
    const pfx = S.isSoda ? 'S' : 'A';
    const plasticHex = S.isSoda ? 0xedece6 : 0x7a8188;
    const wS = (x, y, z) => sg.localToWorld(mm(x, y, z));
    const wT = p => tg.localToWorld(p.clone());

    const mSuc = obraMat(M(SVC[v.k98].c), SVC[v.k98].c, GALV_HEX, 0.6, 0.35);
    const mRet = obraMat(M(SVC[v.k98].c), SVC[v.k98].c, GALV_HEX, 0.6, 0.35);
    const mOut = obraMat(M(SVC[v.kdil].c), SVC[v.kdil].c, plasticHex, 0.05, 0.5);

    // --- Succión (dato del usuario 11/12): sale en LÍNEA RECTA desde la brida B del tanque (1¼", 270°, +198)
    //     hasta la válvula bridada 1½" de entrada del skid; en el spool hay una cupla reducción 1½"×1¼".
    const dB = tdir(270);
    const nB = wT(dB.clone().multiplyScalar(0.75).setY(0.198));
    const tiA = wS(8, v.H, 200);
    // La válvula de entrada es la del propio skid (bloqueo admisión HV-AS / HV-SC): en obra quedó a la
    // altura de la brida B del tanque. El tanque NO tiene válvula a la salida (dato del usuario 11/12).
    let hvAdm = null;
    sg.traverse(o => { const t = o.userData && o.userData.info && o.userData.info.tag; if (t === (S.isSoda ? 'HV-SC' : 'HV-AS')) hvAdm = o; });
    const zV = hvAdm ? hvAdm.getWorldPosition(new V()).z : tiA.z + 0.10;
    const cR = new V(nB.x, nB.y, nB.z + 0.06);           // cupla reducción 1½"×1¼"
    // Soda (dato y foto del usuario 12/12): recto en planta pero NO al mismo nivel. La válvula de entrada queda en su
    // lugar del skid (abajo); el spool va horizontal desde B, baja con dos codos y entra horizontal a la válvula.
    const SUC_BAJA = OBRA_CFG.succionBaja;   // ácido montado igual que soda (dato del usuario 12/12 15:42Z)
    const vF = wS(57, S.isSoda ? 128 : 208, 200);                         // cara lado tanque de la válvula L05 (160 mm, PCF x -161)
    window['__suc' + pfx] = { nB: nB.toArray(), vF: vF.toArray(), dz: vF.z - nB.z };
    const vS = SUC_BAJA ? vF : new V(nB.x, nB.y, zV);    // ácido: válvula subida a la cota de la brida (11/12)
    if (hvAdm && !SUC_BAJA) hvAdm.position.copy(hvAdm.parent.worldToLocal(vS.clone()));
    if (hvAdm && hvAdm.userData.info) hvAdm.userData.info.d = (hvAdm.userData.info.d || '') + ' · En obra es la válvula de entrada del skid y quedó a la altura de la brida B del tanque (dato del usuario 11/12/2026).';
    const sucInfo = OBRA_INFO(`Succión tanque → skid (${pfx})`,
      `Spool recto sin válvula desde la brida B 1¼" del tanque hasta la válvula bridada 1½" de entrada del skid, con cupla reducción 1½"×1¼" (dato del usuario 11/12/2026).`,
      area, { tag: `OBRA-SUC-${pfx}`, svc: SVC[v.k98].n, dn: '1¼" → 1½"' });
    run(obraG, [nB, cR], 32, mSuc, sucInfo, 'obra');
    if (SUC_BAJA) {
      const k1 = new V(vF.x, nB.y, vF.z - 0.20), k2 = new V(vF.x, vF.y, vF.z - 0.20);
      sucInfo.d = 'Spool sin válvula desde la brida B 1¼" del tanque, con cupla reducción 1½"×1¼": recto en planta, horizontal a la altura de B, baja con dos codos 90° socket weld 3000 (ASME B16.11) y entra horizontal a la válvula de entrada del skid (diafragma 1½", 160 mm). De la cara de la brida B a la cara de la válvula hay 615 mm (medido por el usuario 12/12/2026). Posición de la bajada estimada.';
      swRun(obraG, [cR, k1, k2, vF], 40, mSuc, sucInfo, 'obra');   // codos SW 3000 (pedido del usuario 13/12)
      const chO = S.isSoda ? 'soda' : 'acid';
      ['dil', 'ret'].forEach(mode => pendingFlows.push({
        id: `suc_${chO}_${mode}`, requiresAnyPump: chO,
        group: scene, direct: true, r: OD[40] / 2, mode, chem: chO, color: SVC[v.k98].c,
        pts: [nB.clone(), cR.clone(), k1.clone(), k2.clone(), vF.clone()], speed: 0.72
      }));
    } else {
      run(obraG, [cR, vS], 40, mSuc, sucInfo, 'obra');
    }
    {
      const cp = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.031, 0.05, 20), mSuc);
      cp.position.copy(cR); cp.quaternion.setFromUnitVectors(new V(0, 1, 0), new V(0, 0, 1));
      cp.userData.layer = 'obra';
      registerTag(cp, OBRA_INFO(`Cupla reducción 1½"×1¼" (${pfx})`, 'En el spool de interconexión tanque → skid (dato del usuario 11/12/2026). Posición en el spool estimada.', area, { tag: `OBRA-RED-${pfx}`, dn: '1½"×1¼"' }));
      obraG.add(cp);
    }
    // Desde la válvula de entrada baja dentro del skid a la admisión, que sigue a la cota del plano.
    if (!SUC_BAJA) {
      const u0 = new V(vS.x, vS.y, vS.z + 0.08);
      const u1 = new V(vS.x, tiA.y, u0.z);
      const u2 = new V(tiA.x, tiA.y, u0.z);
      run(obraG, [vS, u0, u1, u2], 40, mOut, OBRA_INFO(`Bajada interna entrada → admisión del skid (${pfx})`,
        'En obra la entrada del skid quedó a la altura de la brida B del tanque, más alta que en el plano (dato del usuario 11/12/2026). Después de la válvula de entrada baja dentro del skid hasta la admisión, que sigue a la cota del plano. Recorrido interno estimado.',
        area, { tag: `OBRA-ADM-${pfx}`, svc: SVC[v.k98].n, dn: '1½"' }), 'obra');
      label(obraG, 'Válvula de entrada del skid elevada (obra) · bajada interna estimada', u1.clone().add(new V(0, 0.30, 0.10)), 'lbl sup', 'obra');
    }
    const s2 = vS;

    // --- Retorno (dato del usuario 10/12): sale del skid en 1½" y entra por el TECHO del tanque, en la
    //     boquilla E de 2" que era de medición de nivel. Igual en ácido y soda.
    const dE = tdir(90);
    const nE = wT(dE.clone().multiplyScalar(0.35).setY(1.80));
    const tiR = wS(8, v.R, 200);
    const yTop = nE.y + 0.35;
    // Recto: sube desde el skid, va en línea recta hasta la vertical de la boquilla E y baja (dato del usuario 11/12).
    const r1 = tiR.clone();
    const r2 = new V(tiR.x, yTop, tiR.z);
    const r3 = new V(nE.x, yTop, nE.z);
    const r4 = r3;
    const retInfo = OBRA_INFO(`Retorno skid → tanque (${pfx})`,
      `Sale del skid en 1½" a +${v.R} mm, sube, va en línea recta hasta el tanque y entra por el techo del tanque en la boquilla E de 2" (antes era la de medición de nivel). Dato del usuario 10/12/2026; recorrido aproximado.`,
      area, { tag: `OBRA-RET-${pfx}`, svc: SVC[v.k98].n, dn: '1½" → 2" en boquilla E' });
    // 12/12 (usuario): retorno según su PCF "Retorno-CS150-2\"" (uno por tanque). Se ancla en la cara de la válvula de
    // salida de retorno del skid (PCF skid x -204, +R) con la brida SO 1½"; X del PCF = del skid hacia el tanque,
    // Z = vertical. La punta de 2" (brida SO hacia abajo) va a la boquilla de techo del tanque.
    const RET_PCF = true;
    if (!RET_PCF) run(obraG, [tiR, r2, r3, nE], 40, mRet, retInfo, 'obra');
    {
      // 12/12 (usuario): en soda el retorno baja cerca del borde de la tapa, como en ácido. Su PCF de soda queda 449 mm más
      // largo en planta, así que en la maqueta se acorta el tramo recto de 1½" (590 → 141 mm) para que la punta caiga
      // a la misma distancia del centro que en ácido (506 mm). Largo real del tramo a confirmar.
      const RET_S_ACORTE = 449;
      // 12/12 (usuario): el cuello de la boquilla E mide 100 mm en los dos tanques. Con los PCF tal cual, la punta de 2"
      // queda 215 mm (soda) y 85 mm (ácido) más alta que la cara de E, así que se acorta el tramo vertical de 2" del spool
      // esa diferencia para que la brida cierre sobre E. Largo real del vertical a confirmar.
      const RET_SUBIDA_ACORTE = S.isSoda ? 215 : 85;
      const adjKey = S.isSoda ? 'retorno_soda_aj' : 'retorno_acido_aj';
      if (!OBRA_SPOOLS[adjKey]) {
        const src = OBRA_SPOOLS[S.isSoda ? 'retorno_soda' : 'retorno_acido'];
        const riser = src.comps.filter(c => c.t === 'PIPE' && Math.abs(c.e[0][0] - c.e[1][0]) < 0.01 && c.e[0][3] === 2)
          .sort((p, q) => Math.abs(q.e[0][2] - q.e[1][2]) - Math.abs(p.e[0][2] - p.e[1][2]))[0];
        const zBot = Math.min(riser.e[0][2], riser.e[1][2]);
        const dX = S.isSoda ? RET_S_ACORTE : 0;
        const sh = a => {
          let r = a.slice();
          if (dX && r[0] <= -632.4 - 0.01) r[0] += dX;
          if (r[2] <= zBot + 0.01) r[2] += RET_SUBIDA_ACORTE;
          return r;
        };
        OBRA_SPOOLS[adjKey] = Object.assign({}, src, { comps: src.comps.map(c => {
          const e = (dX && c.t === 'PIPE' && c.e[0][0] === -632.4) ? [sh(c.e[0]), sh(c.e[1])] : c.e.map(sh);
          return Object.assign({}, c, { e, c: c.c ? sh(c.c) : c.c });
        }) });
      }
      const k = adjKey;
      const sp = OBRA_SPOOLS[k];
      const f15 = sp.comps.filter(c => c.t === 'FLANGE' && c.e[0][3] === 1.5)[0];
      const f2 = sp.comps.filter(c => c.t === 'FLANGE' && c.e[0][3] === 2)[0];
      const vFace = wS(14, v.R, 200);   // cara de la válvula de salida de retorno (PCF skid x -204)
      const rX = wS(1000, v.R, 200).sub(wS(0, v.R, 200)).normalize().negate();   // PCF +X: del skid hacia el tanque
      const E = f15.e[1], T2 = f2.e[1];
      const O = vFace.clone().addScaledVector(rX, -E[0] / 1000).add(new V(0, -E[2] / 1000, 0));
      const tE = O.clone().addScaledVector(rX, T2[0] / 1000).add(new V(0, T2[2] / 1000, 0));
      const dE2 = tdir(270).multiplyScalar(0.35);   // tapa girada en obra (12/12)
      const nEf = wT(new V(dE2.x, 1.81, dE2.z));
      window['__ret' + pfx] = { vFace: vFace.toArray(), tankEnd: tE.toArray(), nE: nEf.toArray(), d: tE.clone().sub(nEf).toArray(), rX: rX.toArray() };
      if (RET_PCF) {
        const nm = S.isSoda ? 'soda' : 'ácido';
        const dX = Math.round(Math.abs(T2[0] - E[0])), dZ = Math.round(T2[2] - E[2]);
        placeSpool(obraG, k, O, rX, new V(0, 1, 0), mRet, Object.assign(OBRA_INFO(`Retorno skid → tanque de ${nm} (spool del usuario)`,
          `Spool dibujado por el usuario en su app (PCF 12/12/2026): brida SO 1½" en la válvula de salida de retorno del skid, tramo 1½", reducción concéntrica 2"×1½", sube en 2" con codos 90° SW 3000, cruza sobre el techo y baja a la boquilla de techo del tanque con brida SO 2". De la cara de la brida 1½" a la de 2": ${dX} mm en planta y ${dZ} mm de altura. Ubicado desde la válvula del skid; baja en la boquilla E de la tapa girada.${S.isSoda ? ' En la maqueta el tramo recto de 1½" se acortó 449 mm respecto del PCF para que baje cerca del borde de la tapa, como en ácido (dato del usuario).' : ''} El tramo vertical de 2" se acortó ${RET_SUBIDA_ACORTE} mm respecto del PCF para que la brida cierre sobre la boquilla E, que tiene cuello de 100 mm (dato del usuario). Largos reales a confirmar.`,
          area, { tag: `OBRA-RET-${pfx}`, svc: SVC[v.k98].n, dn: '1½" → 2"' }), { mat: 'ASTM A53 sin costura · reducción conc. BW ASME B16.9 · codos 90° SW 3000 ASME B16.11 · bridas SO 150 RF ASME B16.5' }), 'obra');
        r2.copy(O.clone().addScaledVector(rX, (S.isSoda ? -518.1 : -400) / 1000).add(new V(0, 0.1381, 0)));
        r3.copy(tE);
        {
          const xR = (S.isSoda ? -518.1 : -400) / 1000;
          const zLo = (S.isSoda ? (-798.1 + RET_SUBIDA_ACORTE) : (-748.1 + RET_SUBIDA_ACORTE)) / 1000;
          const pB1 = O.clone().addScaledVector(rX, xR).add(new V(0, zLo, 0));
          const pB2 = O.clone().addScaledVector(rX, xR).add(new V(0, 0.1381, 0));
          const pB3 = O.clone().addScaledVector(rX, 0.0381).add(new V(0, 0.1381, 0));
          pendingFlows.push({
            id: `ret_${S.isSoda ? 'soda' : 'acid'}`, requiresAnyPump: S.isSoda ? 'soda' : 'acid',
            group: scene, direct: true, r: OD[50] / 2, mode: 'ret', chem: S.isSoda ? 'soda' : 'acid', color: SVC[v.k98].c,
            pts: [vFace.clone(), pB1, pB2, pB3, tE.clone()], speed: 0.78
          });
        }
        addSnap(obraG, tE, `Retorno ${nm}: brida 2" lado tanque`);
        // 12/12 (usuario): la boquilla E de 2" de la tapa va donde baja su spool. Se saca la E del plano y se rehace.
        const rmE = [];
        S.tg.traverse(o => { if ((o.userData && o.userData.info && o.userData.info.t === `Boquilla E (${S.tkTag})`) || (o.isCSS2DObject && o.element && o.element.textContent === 'E')) rmE.push(o); });
        rmE.forEach(o => o.parent && o.parent.remove(o));
        // Ácido: E bajo la brida del spool. Soda: el spool cae casi en el centro (sobre el venteo F), así que E queda a 350 mm
        // del centro del lado del skid, en línea, hasta que el usuario confirme.
        const eTop = tE.clone();
        const eLid = new V(eTop.x, wT(new V(0, 1.70, 0)).y, eTop.z);
        const eInfo = OBRA_INFO(`Boquilla E de retorno 2" (${pfx})`, S.isSoda
          ? 'Boquilla de 2" en la tapa para el retorno del skid, del lado del skid, en línea con la salida y cerca del borde como en ácido (tapa girada en obra 12/12, dato del usuario). Ubicada donde baja el spool. Cuello de 100 mm (dato del usuario 12/12).'
          : 'Boquilla de 2" en la tapa para el retorno del skid, del lado del skid y en línea con la salida (tapa girada en obra 12/12). Ubicada donde baja el spool del usuario. Cuello de 100 mm (dato del usuario 12/12).',
          area, { tag: `OBRA-E-${pfx}`, dn: '2" 150# RF' });
        const eN = new THREE.Mesh(new THREE.CylinderGeometry(0.0302, 0.0302, eTop.y - eLid.y - 0.02, 20), M(0xb8bec4, { metalness: 0.5, roughness: 0.4 }));
        eN.position.copy(eLid.clone().lerp(eTop.clone().add(new V(0, -0.02, 0)), 0.5));
        eN.userData.layer = 'obra'; registerTag(eN, eInfo); obraG.add(eN);
        const eF = new THREE.Mesh(new THREE.CylinderGeometry(0.076, 0.076, 0.02, 24), M(0xb8bec4, { metalness: 0.5, roughness: 0.4 }));
        eF.position.copy(eTop.clone().add(new V(0, -0.01, 0)));
        eF.userData.layer = 'obra'; registerTag(eF, eInfo); obraG.add(eF);
        window['__E' + pfx] = { top: eTop.toArray(), lid: eLid.toArray(), r: Math.hypot(eTop.x - wT(new V(0,0,0)).x, eTop.z - wT(new V(0,0,0)).z) };
      }
    }
    const wdir = d => wT(d.clone()).sub(wT(new V(0, 0, 0))).normalize();
    // 16/12 (fotos reales G1 y G2): spool de 3/4" compuesto por brida SO 3/4" #150 (4 bulones), niple A53 SCH40 L=100 mm
    // y válvula esférica VALBOL 3 piezas A105 de 3/4" (soldada SW lado niple × roscada hembra salida) con manija roja.
    {
      if (LEN[20] === undefined) LEN[20] = 0.085;
      const mA105 = M(0xa9b0b6, { metalness: 0.68, roughness: 0.36 });      // acero al carbono A105 / niple SCH40
      const mNut  = M(0x9a895c, { metalness: 0.72, roughness: 0.38 });      // tuercas zincado/bronce de brida
      const mStud = M(0x3a3e44, { metalness: 0.65, roughness: 0.45 });      // espárragos brida 3/4"
      const mRed  = M(0xcf2e2a, { metalness: 0.05, roughness: 0.36 });      // funda roja VALBOL + disco VB
      const UPv   = new V(0, 1, 0);
      [['G1', 1.390, 'superior'], ['G2', 0.200, 'inferior']].forEach(([L, y, pos]) => {
        const d = tdir(300), wd = wdir(d);
        const face = wT(d.clone().multiplyScalar(0.65 + 0.11).setY(y));
        const xAxis = new V().crossVectors(UPv, wd).normalize();
        const basis = new THREE.Matrix4().makeBasis(xAxis, UPv, wd);

        const gInfo = OBRA_INFO(`Spool visor ${pos} ${L} (${pfx})`,
          `En la boquilla ${L} de 3/4" del visor de nivel (${pos}): brida slip on 3/4" #150 (4 bulones) + niple acero al carbono 3/4" SCH40 de 100 mm soldado a la válvula esférica VALBOL 3/4" (fotos reales 16/12/2026). Igual en ácido y soda.`,
          area, { tag: `OBRA-VIS-${L}-${pfx}`, dn: '3/4"', mat: 'ASTM A105 / A53 Gr.B SCH40' });

        // 1) Spool: brida 3/4" SO #150 + 4 espárragos/tuercas + niple 3/4" SCH40 L = 100 mm
        const spG = new THREE.Group();
        spG.position.copy(face);
        spG.quaternion.setFromRotationMatrix(basis);
        spG.add(at(cylZ(0.049, 0.016, mA105), 0, 0, 0.008));                // brida 3/4" SO #150
        for (let i = 0; i < 4; i++) {
          const a = i * Math.PI / 2 + Math.PI / 4, bx = Math.cos(a) * 0.035, by = Math.sin(a) * 0.035;
          spG.add(at(cylZ(0.0052, 0.062, mStud), bx, by, -0.002));
          spG.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.0095, 0.0095, 0.011, 6), mNut).rotateX(Math.PI / 2), bx, by, 0.022));
          spG.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.0095, 0.0095, 0.011, 6), mNut).rotateX(Math.PI / 2), bx, by, -0.024));
        }
        spG.add(at(cylZ(0.017, 0.010, mA105, 0.0135), 0, 0, 0.020));        // cordón de soldadura brida-niple
        spG.add(at(cylZ(0.01335, 0.100, mA105), 0, 0, 0.066));              // niple 3/4" SCH40 L=100 mm
        spG.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.userData.layer = 'obra'; } });
        registerTag(spG, gInfo);
        obraG.add(spG);

        // 2) Válvula esférica VALBOL 3/4" 3 piezas A105 (SW lado niple × roscada hembra salida) con manija roja
        const vG = new THREE.Group();
        vG.position.copy(face.clone().addScaledVector(wd, 0.106));
        vG.quaternion.setFromRotationMatrix(basis);
        // Cubo trasero SW soldado al niple (z = 0..22 mm)
        vG.add(at(cylZ(0.0195, 0.022, mA105), 0, 0, 0.011));
        // 2 bridas cuadradas del cuerpo 3 piezas + cuerpo central forjado A105 + 4 bulones pasantes
        vG.add(at(box(0.054, 0.054, 0.010, mA105), 0, 0, 0.026));
        vG.add(at(cylZ(0.0235, 0.026, mA105), 0, 0, 0.042));
        vG.add(at(box(0.054, 0.054, 0.010, mA105), 0, 0, 0.058));
        [[-0.020, -0.020], [-0.020, 0.020], [0.020, -0.020], [0.020, 0.020]].forEach(([bx, by]) => {
          vG.add(at(cylZ(0.0040, 0.054, INOX), bx, by, 0.042));
          vG.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.0068, 0.0068, 0.006, 6), INOX).rotateX(Math.PI / 2), bx, by, 0.018));
          vG.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.0068, 0.0068, 0.006, 6), INOX).rotateX(Math.PI / 2), bx, by, 0.066));
        });
        // Salida delantera roscada hembra 3/4" con hueco oscuro interior (z = 62..85 mm)
        vG.add(at(cylZ(0.0195, 0.023, mA105), 0, 0, 0.0735));
        vG.add(at(cylZ(0.0115, 0.006, BLK), 0, 0, 0.083));
        // Vástago superior + disco rojo/blanco VB IND. ARG. + palanca cromada acodada con funda roja VALBOL
        vG.add(at(cylY(0.011, 0.012, mA105), 0, 0.028, 0.042));
        vG.add(at(cylY(0.016, 0.003, mRed), 0, 0.036, 0.042));
        vG.add(at(cylY(0.011, 0.0034, WHITE), 0, 0.0363, 0.042));
        vG.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.007, 6), INOX), 0, 0.041, 0.042));
        vG.add(at(cylY(0.0045, 0.008, INOX), 0, 0.046, 0.042));
        // Palanca plana acodada hacia -X (cerrada, como en las fotos reales) con funda roja VALBOL
        vG.add(at(box(0.048, 0.004, 0.022, INOX), -0.020, 0.040, 0.042));
        vG.add(at(box(0.016, 0.004, 0.018, INOX), -0.048, 0.044, 0.042).rotateZ(-0.45));
        vG.add(at(box(0.024, 0.004, 0.018, INOX), -0.064, 0.048, 0.042));
        vG.add(at(box(0.064, 0.008, 0.021, mRed), -0.104, 0.048, 0.042));
        vG.add(at(cylY(0.0105, 0.008, mRed), -0.136, 0.048, 0.042));

        vG.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.userData.layer = 'obra'; } });
        registerTag(vG, OBRA_INFO(`Válvula esférica visor ${L} (${pfx})`,
          `Válvula esférica VALBOL 3/4" 3 piezas A105 (extremo SW soldado al niple de 100 mm × salida roscada hembra 3/4") con manija roja en boquilla ${L} del visor de nivel (fotos reales 16/12/2026).`,
          area, { tag: `OBRA-HV-${L}-${pfx}`, dn: '3/4" SW × Rosca', mat: 'ASTM A105 (VALBOL)' }));
        obraG.add(vG);
        addSnap(obraG, face.clone().addScaledVector(wd, 0.191), `Visor ${L} ${pfx}: salida roscada válvula 3/4"`);
      });
    }
    // Boquilla J del sensor de temperatura (dato del usuario 12/12, dictado): brida ciega 2" perforada al centro con
    // media cupla 1/2" NPT soldada, adaptador NPT 1/2" macho × tubing 3/8" roscado en la cupla y el sensor de 3/8" tubing.
    {
      const d = tdir(150), wd = wdir(d), y = 0.350;
      const face = wT(d.clone().multiplyScalar(0.65 + 0.11).setY(y));   // cara de la brida de la boquilla J
      const mB = M(0x8f969c, { metalness: 0.55, roughness: 0.45 });
      const mI = M(0xc9ced3, { metalness: 0.7, roughness: 0.3 });
      const UPv = new V(0, 1, 0);
      const cyl = (r1, r2, h, c, mat, segs, info) => {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, segs || 24), mat);
        m.position.copy(c); m.quaternion.setFromUnitVectors(UPv, wd);
        m.userData.layer = 'obra'; if (info) registerTag(m, info); obraG.add(m); return m;
      };
      const jInfo = OBRA_INFO(`Sensor de temperatura en boquilla J (${pfx})`,
        'Boquilla J de 2": brida ciega 2" 150# perforada al centro, con media cupla 1/2" NPT soldada al centro; en la cupla va roscado un adaptador NPT 1/2" macho × tubing 3/8", y en el adaptador va el sensor de temperatura de 3/8" tubing (dato del usuario 12/12/2026). Igual en ácido y soda. Largo de inserción del sensor y forma del cabezal estimados.',
        area, { tag: `OBRA-TE-J-${pfx}`, dn: '2" ciega · 1/2" NPT · 3/8" tubing' });
      const tBF = 0.019;
      cyl(0.076, 0.076, tBF, face.clone().addScaledVector(wd, 0.002 + tBF / 2), mB, 32, jInfo);                    // brida ciega 2"
      const o1 = 0.002 + tBF;
      cyl(0.0165, 0.0165, 0.022, face.clone().addScaledVector(wd, o1 + 0.011), mB, 24, { ...jInfo, tag: undefined }); // media cupla 1/2" NPT
      const o2 = o1 + 0.022;
      cyl(0.0127, 0.0127, 0.016, face.clone().addScaledVector(wd, o2 + 0.008), mI, 6, { ...jInfo, tag: undefined });  // adaptador: hexágono 7/8"
      cyl(0.0105, 0.0105, 0.014, face.clone().addScaledVector(wd, o2 + 0.016 + 0.007), mI, 6, { ...jInfo, tag: undefined }); // tuerca del tubing
      const o3 = o2 + 0.030;
      // vaina del sensor 3/8" (Ø 9,5 mm): adentro hasta 150 mm pasando la pared (estimado) y afuera 60 mm hasta el cabezal
      const pIn = wT(d.clone().multiplyScalar(0.65 - 0.15).setY(y));
      const pOut = face.clone().addScaledVector(wd, o3 + 0.060);
      const sh = cyl(0.00476, 0.00476, pOut.distanceTo(pIn), pIn.clone().lerp(pOut, 0.5), mI, 16, { ...jInfo, tag: undefined });
      cyl(0.016, 0.016, 0.045, pOut.clone().addScaledVector(wd, 0.0225), M(0x3a3f45, { metalness: 0.3, roughness: 0.6 }), 24, { ...jInfo, tag: undefined }); // cabezal (estimado)
      addSnap(obraG, face.clone(), `Boquilla J ${pfx}: brida ciega con sensor de temperatura`);
      label(obraG, 'Sensor de temperatura en J (brida ciega + cupla 1/2" NPT + adaptador 3/8" tubing)', pOut.clone().add(new V(0, 0.16, 0)), 'lbl obra', 'obra');
    }
    // Boquilla K: sensor de nivel muy bajo roscado en la media cupla 1" de ambos tanques (fotos reales 15/12/2026)
    {
      const d = tdir(90), wd = wdir(d), UPv = new V(0, 1, 0);
      const face = wT(d.clone().multiplyScalar(0.650 + 0.041).setY(0.20));   // cara exterior de la media cupla K
      const kInfo = OBRA_INFO(`Sensor de nivel muy bajo en boquilla K (${pfx})`,
        'Sensor de nivel muy bajo roscado en la boquilla K (media cupla 1", 90°, +200 mm): cuerpo roscado PTFE blanco con tuerca hexagonal y cabezal de conexión de aluminio fundido tipo DIN B inclinado con tapa nervada, prensacable inferior y cadenita metálica (fotos reales 15/12/2026).',
        area, { tag: `OBRA-LSLL-K-${pfx}`, dn: '1" rosca' });
      const mW = M(0xf0f0ec, { metalness: 0.0, roughness: 0.42 });          // cuerpo roscado y hexágono PTFE blanco
      const mAl = M(0xbcc2c8, { metalness: 0.72, roughness: 0.36 });      // cabezal de aluminio fundido
      const mPlug = M(0x888f96, { metalness: 0.78, roughness: 0.32 });    // tapón/prensacable inferior
      const mCh = M(0xc8a446, { metalness: 0.85, roughness: 0.28 });      // cadenita de bolitas bronce/latón

      const ksG = new THREE.Group();
      ksG.position.copy(face);
      const xAxis = new V().crossVectors(UPv, wd).normalize();
      ksG.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, UPv, wd));

      // 1) Cuerpo roscado PTFE blanco (z = 0..34 mm) + tuerca hexagonal blanca (z = 34..48 mm)
      ksG.add(at(cylZ(0.017, 0.034, mW), 0, 0, 0.017));
      for (let i = 0; i < 4; i++) {
        const tr = new THREE.Mesh(new THREE.TorusGeometry(0.0172, 0.0012, 6, 20), M(0xdfdfd9, { roughness: 0.5 }));
        ksG.add(at(tr, 0, 0, 0.006 + i * 0.007));
      }
      ksG.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.014, 6), mW).rotateX(Math.PI / 2), 0, 0, 0.041));

      // 2) Cuello cilíndrico aluminio con tornillo lateral + cabezal DIN Form B inclinado (~26° hacia arriba/afuera)
      ksG.add(at(cylZ(0.021, 0.028, mAl, 0.024), 0, 0, 0.060));
      ksG.add(at(cylX(0.0032, 0.006, mCh), 0.022, -0.003, 0.060));        // tornillo lateral de fijación

      const head = new THREE.Group();
      head.position.set(0, -0.004, 0.088);
      head.rotation.x = -0.44;                                             // tapa inclinada ~25° hacia arriba-afuera
      head.add(cylZ(0.033, 0.028, mAl));                                   // cuerpo redondo del cabezal
      head.add(at(cylZ(0.036, 0.018, mAl), 0, 0, 0.020));                  // tapa roscada nervada
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4;
        const lug = box(0.0055, 0.0055, 0.016, mAl);
        lug.position.set(Math.cos(a) * 0.036, Math.sin(a) * 0.036, 0.020);
        lug.rotation.z = a;
        head.add(lug);
      }
      head.add(at(cylZ(0.031, 0.006, mAl, 0.024), 0, 0, 0.032));           // frente ligeramente abombado de la tapa
      head.add(at(box(0.012, 0.012, 0.008, mAl), 0, 0.004, 0.036));        // resalte central de la tapa
      head.add(at(cylZ(0.0035, 0.006, mCh), 0, 0.006, 0.041));             // ojal central de la cadenita
      ksG.add(head);

      // 3) Salida inferior vertical (-Y) con prensaestopa/tapón hexagonal metálico
      ksG.add(at(cylY(0.014, 0.024, mAl), 0, -0.034, 0.084));
      ksG.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.0115, 0.011, 6), mPlug), 0, -0.050, 0.084));
      ksG.add(at(cylZ(0.0032, 0.006, mCh), 0.013, -0.034, 0.090));         // ojal inferior de la cadenita

      // 4) Cadenita metálica de bolitas en catenaria desde el centro de la tapa al costado inferior
      const beadG = new THREE.SphereGeometry(0.0019, 6, 4);
      const p0 = new V(0.001, 0.018, 0.125), p1 = new V(0.013, -0.034, 0.092);
      for (let i = 0; i <= 20; i++) {
        const u = i / 20, s = Math.sin(u * Math.PI);
        const b = new THREE.Mesh(beadG, mCh);
        b.position.copy(p0).lerp(p1, u).add(new V(s * 0.012, -s * 0.034, s * 0.014));
        ksG.add(b);
      }

      ksG.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.userData.layer = 'obra'; } });
      registerTag(ksG, kInfo);
      obraG.add(ksG);
      addSnap(obraG, face.clone(), `Boquilla K ${pfx}: sensor de nivel muy bajo`);
      label(obraG, 'Sensor de nivel muy bajo en K (PTFE + cabezal aluminio)', face.clone().addScaledVector(wd, 0.09).add(new V(0, 0.12, 0)), 'lbl obra', 'obra');
    }
    // Brida ciega en la boquilla H de 1" (ya no se usa)
    {
      const dH = tdir(210);
      const bf = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.054, 0.022, 24), M(0x2f3236, { metalness: 0.5, roughness: 0.5 }));
      bf.position.copy(wT(dH.clone().multiplyScalar(0.762).setY(1.536)));
      bf.quaternion.setFromUnitVectors(new V(0, 1, 0), wdir(dH));
      bf.userData.layer = 'obra';
      registerTag(bf, OBRA_INFO(`Brida ciega boquilla H (${pfx})`, 'La boquilla H de 1" ya no se usa: se coloca brida ciega (dato del usuario 10/12/2026).', area, { tag: `OBRA-BC-H-${pfx}`, dn: '1"' }));
      obraG.add(bf);
      label(obraG, 'Brida ciega (H no se usa)', bf.position.clone().add(new V(0, 0.16, 0)), 'lbl obra', 'obra');
    }
    // Radar de nivel VEGA: roscado en la cupla 1½" soldada al ras de la tapa en ambos tanques (fotos reales 15/12/2026)
    {
      const pR = wT(tdir(150).multiplyScalar(0.35).setY(1.70));   // a ~120° de la E, pasando el venteo
      window['__radar' + pfx] = pR.toArray();
      const rdG = new THREE.Group();
      rdG.position.copy(pR);
      const mCpl = M(0x9aa1a8, { metalness: 0.55, roughness: 0.42 });
      const mGry = M(0x6c727a, { metalness: 0.08, roughness: 0.45 });     // base hexagonal PVDF/PP gris
      const mYlw = M(0xf2c81b, { metalness: 0.05, roughness: 0.34 });     // carcasa amarilla VEGA
      const mBlk = M(0x1c1f23, { metalness: 0.12, roughness: 0.48 });     // O-ring y prensacable M20 negro
      const mLbl = M(0xeeeeea, { metalness: 0.0, roughness: 0.45 });      // etiqueta SILA blanca
      const mRed = M(0xc8322b, { metalness: 0.0, roughness: 0.45 });

      // 1) Cupla roscada 1½" soldada al ras de la tapa + O-ring negro + base hexagonal gris VEGA
      rdG.add(at(cylY(0.031, 0.016, mCpl), 0, 0.008, 0));
      const oring = new THREE.Mesh(new THREE.TorusGeometry(0.0305, 0.004, 10, 24), mBlk);
      oring.rotation.x = Math.PI / 2;
      rdG.add(at(oring, 0, 0.018, 0));
      rdG.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.032, 0.036, 6), mGry), 0, 0.036, 0));

      // 2) Cuello cilíndrico inferior amarillo + etiqueta SILA y marca VEGA en el frente (-X)
      rdG.add(at(cylY(0.029, 0.044, mYlw, 0.033), 0, 0.074, 0));
      rdG.add(at(box(0.003, 0.016, 0.024, mLbl), -0.0305, 0.068, 0));
      rdG.add(at(box(0.0035, 0.0025, 0.024, mRed), -0.0308, 0.061, 0));
      rdG.add(at(box(0.0035, 0.006, 0.026, mBlk), -0.032, 0.088, 0));

      // 3) Cabezal superior amarillo ensanchado e inclinado (~32°) con tapa roscada amarilla nervada
      const head = new THREE.Group();
      head.position.set(0.010, 0.128, 0);
      head.rotation.z = 0.54;
      head.add(cylY(0.030, 0.056, mYlw, 0.041));                          // cuerpo troncocónico inclinado
      head.add(at(cylY(0.0435, 0.026, mYlw), 0, 0.036, 0));               // tapa roscada amarilla
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3;
        const rib = box(0.005, 0.022, 0.008, mYlw);
        rib.position.set(Math.cos(a) * 0.0435, 0.036, Math.sin(a) * 0.0435);
        rib.rotation.y = -a;
        head.add(rib);
      }
      rdG.add(head);

      // 4) Salida trasera (+X) con prensacable M20 negro hexagonal + tapón de venteo inferior
      rdG.add(at(cylX(0.016, 0.026, mYlw), 0.038, 0.136, 0));             // cuello lateral amarillo
      rdG.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.011, 6), mBlk).rotateZ(Math.PI / 2), 0.054, 0.136, 0));
      rdG.add(at(cylX(0.011, 0.008, mBlk), 0.062, 0.136, 0));
      rdG.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.016, 6), mBlk).rotateZ(Math.PI / 2), 0.072, 0.136, 0));
      rdG.add(at(cylX(0.0085, 0.010, mBlk, 0.0065), 0.084, 0.136, 0));    // punta del prensacable
      rdG.add(at(cylX(0.0055, 0.010, mBlk), 0.034, 0.112, 0));            // tapón negro inferior

      rdG.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.userData.layer = 'obra'; } });
      registerTag(rdG, OBRA_INFO(`Radar de nivel VEGA (${pfx})`,
        'Transmisor de nivel radar VEGA (carcasa amarilla con tapa inclinada, base hexagonal gris con O-ring y prensacable M20 negro) roscado en cupla 1½" soldada al ras sobre la tapa del tanque (fotos reales 15/12/2026).',
        area, { tag: `OBRA-LT-${pfx}`, dn: '1½" rosca' }));
      obraG.add(rdG);
      label(obraG, 'Radar de nivel VEGA (en cupla 1½" tapa)', pR.clone().add(new V(0, 0.28, 0)), 'lbl obra', 'obra');
    }

    // --- Bajada de la salida diluida al piso en el extremo del skid
    // 12/12: el colector de 3" termina en la brida (PCF x 5245 → local 5463); las válvulas de 3" no están montadas.
    const tiO = wS(S.isSoda ? 5463 : 5758, 2067, 200);
    const o1 = wS(S.isSoda ? 5558 : 5853, 2067, 200);
    const o2 = new V(o1.x, wS(S.isSoda ? 5558 : 5853, 110, 200).y, o1.z);
    const o3 = o2.clone().add(new V(0.90, 0, 0));
    const outInfo = OBRA_INFO(`Bajada salida diluida al piso (${pfx})`,
      `Desde la brida de salida 3" baja junto al muro de fondo de la batea y sigue a nivel de piso. ${S.isSoda ? 'Acero al carbono pintado de blanco' : 'CPVC gris'} en fotos 10/12/2026. SUPUESTO: dirección y destino del tramo de piso.`,
      area, { tag: `OBRA-SAL-${pfx}`, svc: SVC[v.kdil].n, dn: '3" (a verificar)' });
    if (S.isSoda) {
      // Foto 10/12 18:38 (dato del usuario): la soda descarga al canal embebido de la batea, tapado con chapa.
      // Ya está la tee de acero con el niple bridado sobre la línea de piso; el spool de acero (2 codos) hasta
      // el canal está presentado en el piso, TODAVÍA SIN CONECTAR → se muestra en ámbar translúcido.
      // 12/12 (usuario): la bajada blanca está suelta, no está conectada a la brida de 3" del colector → se deja un hueco.
      // 14/12 (dato del usuario): la bajada se reemplaza por su PCF "Soda_diluida-CS150-2in", conectado a la brida de 3"
      // del final del colector. La cara de la brida de arranque del PCF (0, −118,364, 2614,3) va contra la brida del
      // colector (tiO); el eje −Y del PCF apunta al colector y Z del PCF es la vertical.
      outInfo.t = 'Salida de soda diluida (S): spool del usuario (PCF 14/12)';
      outInfo.d = 'Recorrido del PCF "Soda_diluida-CS150-2in" del usuario (AES-CS150-A53): brida 3" contra el final del colector, codo, válvula esclusa 3", reducción 3"x2", bajada 2" y colector de piso con tres tees de 2"; cada rama sube con válvula esclusa 2" y termina en brida. Reemplaza la bajada dibujada antes (dato del usuario 14/12/2026).';
      outInfo.dn = '3" / 2"'; outInfo.mat = 'Acero al carbono A53 (AES-CS150-A53)';
      { const xL = wS(5558, 2067, 200).sub(tiO).normalize(), zUp = new V(0, 1, 0), pX = new V().crossVectors(xL, zUp).normalize();
        const O = tiO.clone().addScaledVector(xL, 0.118364).addScaledVector(zUp, -2.6143);
        const sp = placeSpool(obraG, 'salida_soda', O, pX, zUp, mOut, outInfo, 'obra');
        const end = O.clone().addScaledVector(xL, -4.420764).addScaledVector(pX, -1.3512).addScaledVector(zUp, 0.605911);
        S.__salPcf = { O, xL, pX, end, lo: sp.lo };

        // 16/12 (fotos reales): válvula esférica actuada neumática de PVC 2" (+GF+ Typ 230 / PA21) en la brida de 2"
        // cerca del piso de la salida de soda diluida: brida PVC 2" CL150 pegada (abulonada contra la brida de acero)
        // y salida en enchufe PVC SCH80 de 2" para continuar con cañería PVC SCH80.
        {
          const uyS = new V().crossVectors(zUp, pX).normalize();
          const dirOut = uyS.clone().negate();                              // dirección saliente desde la brida 2" de piso
          const gfBasis = new THREE.Matrix4().makeBasis(pX, zUp, dirOut);   // +X hacia interior batea, +Y arriba, +Z saliente
          const gfG = new THREE.Group();
          gfG.position.copy(end);
          gfG.quaternion.setFromRotationMatrix(gfBasis);

          const mPvcDk = M(0x636970, { metalness: 0.05, roughness: 0.48 }); // brida PVC 2" CL150 gris oscuro
          const mPvcLt = M(0xb4babf, { metalness: 0.04, roughness: 0.42 }); // cuerpo y tuercas PVC-C gris claro (+GF+)
          const mBlk   = M(0x1f2226, { metalness: 0.10, roughness: 0.48 }); // acople negro + caja override
          const mOrg   = M(0xf2741f, { metalness: 0.06, roughness: 0.36 }); // actuador neumático naranja +GF+ PA21
          const mOvr   = M(0xe84a2a, { metalness: 0.05, roughness: 0.38 }); // palanca manual override naranja-roja
          const mYlw   = M(0xf0c819, { metalness: 0.05, roughness: 0.36 }); // indicador amarillo + puerto aire
          const mGrn   = M(0x289a48, { metalness: 0.05, roughness: 0.40 }); // puerto aire verde
          const mNut   = M(0x9a895c, { metalness: 0.72, roughness: 0.38 }); // tuercas zincadas brida 2"

          // 1) Brida PVC 2" CL150 (gris oscuro) abulonada con 4 espárragos/tuercas contra la brida de acero
          gfG.add(at(cylZ(FL[50] / 2, 0.020, mPvcDk), 0, 0, 0.010));
          for (let i = 0; i < 4; i++) {
            const a = i * Math.PI / 2 + Math.PI / 4, bx = Math.cos(a) * 0.060, by = Math.sin(a) * 0.060;
            gfG.add(at(cylZ(0.0072, 0.066, M(0x3a3e44, { metalness: 0.65, roughness: 0.45 })), bx, by, 0.002));
            gfG.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.012, 6), mNut).rotateX(Math.PI / 2), bx, by, 0.026));
            gfG.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.012, 6), mNut).rotateX(Math.PI / 2), bx, by, -0.024));
          }

          // 2) Cuerpo válvula esférica PVC 2" +GF+ unión doble (enchufe trasero + 2 tuercas nervadas + salida SCH80)
          gfG.add(at(cylZ(0.036, 0.030, mPvcLt), 0, 0, 0.034));             // niple/enchufe pegado a brida PVC
          gfG.add(at(cylZ(0.047, 0.074, mPvcLt), 0, 0, 0.121));             // cuerpo central esférico PVC
          gfG.add(at(cylY(0.004, 0.022, INOX), 0, -0.056, 0.121));          // perno guía inferior
          [0.066, 0.176].forEach(zNut => {
            gfG.add(at(cylZ(0.056, 0.034, mPvcLt), 0, 0, zNut));
            for (let i = 0; i < 8; i++) {
              const a = i * Math.PI / 4;
              const rib = box(0.008, 0.008, 0.030, mPvcLt);
              rib.position.set(Math.cos(a) * 0.056, Math.sin(a) * 0.056, zNut);
              rib.rotation.z = a;
              gfG.add(rib);
            }
          });
          // Enchufe saliente 2" PVC SCH80 abierto para continuar la cañería
          gfG.add(at(cylZ(0.036, 0.044, mPvcLt), 0, 0, 0.214));
          gfG.add(at(cylZ(0.026, 0.006, BLK), 0, 0, 0.234));

          // 3) Saddle / caja negra +GF+ con etiquetas y palanca manual override naranja-roja hacia interior (+X)
          gfG.add(at(box(0.082, 0.034, 0.092, mBlk), 0, 0.060, 0.121));
          gfG.add(at(box(0.066, 0.078, 0.068, mBlk), 0, 0.116, 0.121));
          // Etiquetas blancas +GF+ y triángulo amarillo de advertencia en ambos lados
          [-1, 1].forEach(sx => {
            gfG.add(at(box(0.002, 0.018, 0.046, WHITE), sx * 0.034, 0.144, 0.121));
            gfG.add(at(box(0.002, 0.016, 0.016, mYlw), sx * 0.034, 0.114, 0.132));
          });
          // Palanca manual override (+X hacia interior de la batea) + gatillo traba negro
          const ovr = new THREE.Group();
          ovr.position.set(0.028, 0.100, 0.105);
          ovr.rotation.z = -0.35;
          ovr.add(at(box(0.096, 0.016, 0.032, mOvr), 0.046, 0, 0));
          ovr.add(at(box(0.048, 0.014, 0.022, mBlk), 0.022, 0.014, 0));
          gfG.add(ovr);

          // 4) Actuador neumático naranja +GF+ PA21 paralelo a la cañería (Z)
          const yAct = 0.204, zAct = 0.121;
          gfG.add(at(cylZ(0.046, 0.184, mOrg), 0, yAct, zAct));             // cilindro central naranja
          gfG.add(at(cylZ(0.049, 0.036, mOrg), 0, yAct, zAct));             // refuerzo central
          [-0.104, 0.104].forEach(dz => {
            gfG.add(at(cylZ(0.055, 0.044, mOrg), 0, yAct, zAct + dz));      // tapas extremas nervadas
            for (let i = 0; i < 8; i++) {
              const a = i * Math.PI / 4;
              const rb = box(0.005, 0.005, 0.034, mOrg);
              rb.position.set(Math.cos(a) * 0.055, yAct + Math.sin(a) * 0.055, zAct + dz);
              rb.rotation.z = a;
              gfG.add(rb);
            }
          });
          // Indicador de posición superior (negro + barra amarilla) + 4 tetones superiores de montaje
          gfG.add(at(cylY(0.017, 0.022, mBlk), 0, yAct + 0.056, zAct));
          gfG.add(at(box(0.009, 0.025, 0.036, mYlw), 0, yAct + 0.056, zAct));
          [[-0.018, -0.042], [0.018, -0.042], [-0.018, 0.042], [0.018, 0.042]].forEach(([bx, bz]) => {
            gfG.add(at(cylY(0.0055, 0.016, mOrg), bx, yAct + 0.050, zAct + bz));
          });
          // Puertos neumáticos laterales (+X: verde y amarillo) + etiqueta blanca AUF/OPEN
          gfG.add(at(cylX(0.009, 0.012, mOrg), 0.048, yAct - 0.022, zAct + 0.016));
          gfG.add(at(cylX(0.006, 0.004, mGrn), 0.054, yAct - 0.022, zAct + 0.016));
          gfG.add(at(cylX(0.009, 0.012, mOrg), 0.048, yAct - 0.022, zAct - 0.016));
          gfG.add(at(cylX(0.006, 0.004, mYlw), 0.054, yAct - 0.022, zAct - 0.016));
          gfG.add(at(box(0.002, 0.009, 0.034, WHITE), 0.047, yAct - 0.018, zAct - 0.054));

          gfG.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.userData.layer = 'obra'; } });
          registerTag(gfG, OBRA_INFO('Válvula esférica actuada PVC 2" (+GF+ PA21)',
            'Válvula esférica neumática Georg Fischer (+GF+ Typ 230 / PA21) de 2" PVC en la brida de 2" cerca del piso de la salida de soda diluida: brida PVC 2" CL150 pegada (abulonada a la brida de acero) y salida en enchufe 2" PVC SCH 80 para continuar la cañería (fotos reales 16/12/2026).',
            area, { tag: 'OBRA-CV-SAL-S', svc: SVC.sdil.n, dn: '2" PVC CL150 × SCH80', mat: 'PVC-C / PVC SCH 80 (+GF+ PA21)' }));
          obraG.add(gfG);
          const gfExit = end.clone().addScaledVector(dirOut, 0.236);
          addSnap(obraG, gfExit, 'Salida válvula actuada PVC 2" (+GF+): continuar en PVC SCH 80');
          label(obraG, 'Válvula actuada PVC 2" (+GF+) · continuar PVC SCH80', end.clone().addScaledVector(dirOut, 0.12).add(new V(0, 0.34, 0)), 'lbl obra', 'obra');
        }

        // Flujos animados en la salida diluida de soda (bajada 3"→2", colector de piso y 3 ramas 2")
        {
          const uyS = new V().crossVectors(zUp, pX).normalize();
          const pS = (a, b, c) => O.clone().addScaledVector(pX, a / 1000).addScaledVector(uyS, b / 1000).addScaledVector(zUp, c / 1000);
          pendingFlows.push({
            id: 'soda_out_main', parentId: 'dil_out_soda',
            group: scene, direct: true, r: OD[50] / 2, mode: 'dil', chem: 'soda', color: SVC.sdil.c,
            pts: [pS(0, -118.364, 2614.3), pS(0, 0, 2614.3), pS(0, 0, 605.911), pS(-1351.2, 0, 605.911), pS(-1351.2, -4420.764, 605.911)],
            speed: 1.15
          });
          [-3426.2, -3827.4, -4228.6].forEach((yBr, bi) => {
            pendingFlows.push({
              id: `soda_out_br_${bi}`, parentId: 'soda_out_main',
              group: scene, direct: true, r: OD[50] / 2, mode: 'dil', chem: 'soda', color: SVC.sdil.c,
              pts: [pS(-1351.2, yBr, 605.911), pS(-1351.2, yBr, 3455.024), pS(760, yBr, 3455.024), pS(760, yBr, 3747.188)],
              speed: 1.05
            });
          });
        }
        label(obraG, 'Salida de soda diluida (spool del usuario, PCF 14/12)', tiO.clone().add(new V(0, 0.30, 0)), 'lbl obra', 'obra'); }
      // 14/12 (decisión del usuario): se sacaron la tee con niple y el spool pendiente al canal dibujados por la foto del
      // 10/12; quedaban encima del tramo de 2" del PCF de la salida de soda, que los reemplaza.
      label(obraG, 'Aislación + tracing: lleva, falta colocar (provee e instala Atelstam) · alimentación eléctrica de terceros', wS(3000, v.R + 250, 200), 'lbl sup', 'ais');

      // 16/12 (fotos reales): modificación en línea L06 (colector de vaciado Skid Soda) — se cortó L06 y se intercaló
      // una tee 1½" SW A105 de acero al carbono (pintado aluminio), bridas 1½" CL150, válvula diafragma 1½" Saunders/VALAM,
      // codo 90° SW horizontal hacia el resumidero y codo 90° SW hacia abajo descargando directo en el resumidero de batea.
      {
        const pRef = wS(3242, 128, -200);
        const pTee = new V(pRef.x, pRef.y, 4.88);                            // entre L02 y L03
        const xSum = 4.00 + 2.55;                                            // eje del resumidero batea soda (6,55 m)
        const zSum = 5.38;                                                   // resumidero batea soda (Z = 5,40 m)
        const mCS  = M(0xbcc3ca, { metalness: 0.68, roughness: 0.34 });      // acero al carbono pintado aluminio/plata
        const mB   = M(0x3a3e44, { metalness: 0.65, roughness: 0.45 });      // bulones brida 1½"
        const dInfo = OBRA_INFO('Descarga L06 a resumidero (Skid Soda · Acero al carbono)',
          'Modificación en obra sobre colector de vaciado SKS-L06 (fotos reales 16/12/2026): se cortó la línea L06 y se agregó tee 1½" SW A105, bridas 1½" CL150, válvula diafragma 1½" Saunders/VALAM, tramo en acero al carbono A53 con 2 codos 90° SW 3000 girando hacia el lado de soda diluida y descargando directo en el resumidero de la batea de soda.',
          area, { tag: 'OBRA-VAC-SUM-S', svc: SVC.vac.n, dn: '1½" A53 / A105 SW', mat: 'Acero al carbono A53 / A105' });

        const gD = new THREE.Group();
        const addFl4 = (xPos, boltXOff) => {
          gD.add(at(cylX(FL[40] / 2, 0.018, mCS), xPos, pTee.y, pTee.z));
          for (let i = 0; i < 4; i++) {
            const a = i * Math.PI / 2 + Math.PI / 4, by = Math.sin(a) * 0.049, bz = Math.cos(a) * 0.049;
            gD.add(at(cylX(0.0058, 0.062, mB), xPos + boltXOff, pTee.y + by, pTee.z + bz));
            gD.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.0098, 0.0098, 0.010, 6), mCS).rotateZ(Math.PI / 2), xPos + boltXOff - 0.024, pTee.y + by, pTee.z + bz));
            gD.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.0098, 0.0098, 0.010, 6), mCS).rotateZ(Math.PI / 2), xPos + boltXOff + 0.024, pTee.y + by, pTee.z + bz));
          }
        };

        // 1) Tee 1½" SW 3000 forjada A105 intercalada en SKS-L06 + tramos nuevos soldados a ambos lados
        gD.add(at(cylZ(0.032, 0.130, mCS), pTee.x, pTee.y, pTee.z));
        gD.add(at(cylZ(0.036, 0.030, mCS), pTee.x, pTee.y, pTee.z - 0.050));
        gD.add(at(cylZ(0.036, 0.030, mCS), pTee.x, pTee.y, pTee.z + 0.050));
        gD.add(at(cylX(0.032, 0.070, mCS), pTee.x + 0.035, pTee.y, pTee.z));
        gD.add(at(cylX(0.036, 0.026, mCS), pTee.x + 0.056, pTee.y, pTee.z));
        // Tramo plateado del recorte de L06 a ambos lados de la tee nueva
        gD.add(at(cylZ(OD[40] / 2 + 0.0005, 0.34, mCS), pTee.x, pTee.y, pTee.z));

        // 2) Niple A53 + brida 1½" CL150 entrada a válvula (x = +0.068..+0.205)
        gD.add(at(cylX(OD[40] / 2, 0.136, mCS), pTee.x + 0.136, pTee.y, pTee.z));
        addFl4(pTee.x + 0.205, 0.010);

        // 3) Válvula diafragma 1½" Saunders / VALAM negra con volante hacia arriba (+Y)
        comp(obraG, 'diaph', new V(pTee.x + 0.316, pTee.y, pTee.z), new V(1, 0, 0), 40,
          OBRA_INFO('Válvula diafragma 1½" descarga L06 a resumidero (Soda)',
            'Válvula diafragma 1½" Saunders/VALAM en la derivación en acero al carbono de la línea L06 hacia el resumidero de la batea de soda (fotos reales 16/12/2026).',
            area, { tag: 'OBRA-HV-VAC-SUM-S', svc: SVC.vac.n, dn: '1½"', mat: 'VALAM / Saunders CL150' }),
          { len: 0.202, layer: 'obra' });

        // 4) Brida 1½" CL150 salida de válvula + niple hasta codo 90° SW horizontal (x = +0.427..xSum)
        addFl4(pTee.x + 0.427, -0.010);
        const elbR = 0.046;
        const xPipe0 = pTee.x + 0.436, pipeL1 = Math.max(0.06, xSum - xPipe0 - elbR);
        gD.add(at(cylX(OD[40] / 2, pipeL1, mCS), xPipe0 + pipeL1 / 2, pTee.y, pTee.z));

        // 5) Codo 90° SW 3000 horizontal girando hacia +Z (hacia descarga soda diluida / resumidero Z=5,38 m)
        const elb1 = new THREE.Mesh(new THREE.TorusGeometry(elbR, OD[40] / 2, 12, 16, Math.PI / 2), mCS);
        elb1.rotation.x = -Math.PI / 2;
        elb1.position.set(xSum - elbR, pTee.y, pTee.z + elbR);
        gD.add(elb1);
        gD.add(at(cylX(0.034, 0.028, mCS), xSum - elbR, pTee.y, pTee.z));
        gD.add(at(cylZ(0.034, 0.028, mCS), xSum, pTee.y, pTee.z + elbR));
        const zRunL = Math.max(0.04, (zSum - elbR) - (pTee.z + elbR));
        gD.add(at(cylZ(OD[40] / 2, zRunL, mCS), xSum, pTee.y, pTee.z + elbR + zRunL / 2));

        // 6) Codo 90° SW 3000 vertical girando hacia abajo (-Y) + bajada dentro del resumidero (Z=5,38 m)
        const elb2 = new THREE.Mesh(new THREE.TorusGeometry(elbR, OD[40] / 2, 12, 16, Math.PI / 2), mCS);
        elb2.rotation.y = -Math.PI / 2;
        elb2.position.set(xSum, pTee.y - elbR, zSum - elbR);
        gD.add(elb2);
        gD.add(at(cylZ(0.034, 0.028, mCS), xSum, pTee.y, zSum - elbR));
        gD.add(at(cylY(0.034, 0.028, mCS), xSum, pTee.y - elbR, zSum));
        const yEnd = BASE_SODA + 0.06, dropL = Math.max(0.08, (pTee.y - elbR) - yEnd);
        gD.add(at(cylY(OD[40] / 2, dropL, mCS), xSum, yEnd + dropL / 2, zSum));

        gD.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.userData.layer = 'obra'; } });
        registerTag(gD, dInfo);
        obraG.add(gD);
        addSnap(obraG, new V(xSum, yEnd, zSum), 'Descarga L06 Soda en resumidero (Acero al carbono)');
        label(obraG, 'Descarga L06 a resumidero (A53 + válv. 1½")', new V(pTee.x + 0.34, pTee.y + 0.28, pTee.z), 'lbl obra', 'obra');

        // Flujo animado P&ID de vaciado hacia el resumidero de soda (controlado por OBRA-HV-VAC-SUM-S)
        pendingFlows.push({
          id: 'vac_sump_soda', group: scene, direct: true, r: OD[40] / 2,
          mode: 'vac', chem: 'soda', color: SVC.vac.c,
          pts: [pTee.clone(), new V(xSum, pTee.y, pTee.z), new V(xSum, pTee.y, zSum), new V(xSum, yEnd, zSum)],
          speed: 0.65
        });
      }
    } else {
      // Foto 10/12 18:36 (dato del usuario): el ácido descarga al canal embebido de la batea (X 2,64..2,84),
      // cubierto con tablones: sale de la línea de piso con tee, válvula diafragma, bridas y codo hacia abajo.
      const PENDA = M(0xf59e0b, { transparent: true, opacity: 0.5, roughness: 0.6 });
      run(obraG, [tiO, o1], 80, PENDA, OBRA_INFO('Salida de ácido diluido 3" (PENDIENTE)',
        'Falta la traza: esperan materiales, CPVC SCH 80 de 3". Después se divide en tres ramas de 3" que van a la línea de producción de agua desmineralizada (dato del usuario 10/12/2026). No se dibuja el recorrido hasta tenerlo.',
        area, { tag: 'PEND-SAL-A', svc: SVC[v.kdil].n, dn: '3" CPVC SCH 80' }), 'obra');
      label(obraG, 'Salida diluida 3": falta traza (CPVC SCH 80, 3 ramas a agua desmi)', o1.clone().add(new V(0, 0.25, 0)), 'lbl sup', 'obra');
      // 16/12 (fotos reales): modificación en línea L06 (colector de vaciado Skid Ácido) — se cortó L06 frente al
      // resumidero (Z = 5,40 m) y se intercaló una tee 1½" PVC SCH 80, brida PVC CL150, válvula diafragma 1½"
      // Saunders/VALAM, par de bridas PVC CL150, caño y codo 90° PVC SCH 80 descargando directo al resumidero.
      {
        const pRef = wS(3242, 208, -200);
        const pTee = new V(pRef.x, pRef.y, 5.515);                           // centrado entre tee L03 (5,386) y tee L12 (5,704), descargando dentro del resumidero
        const xSum = 2.55;                                                   // borde/interior del resumidero batea ácido
        const mPvc = M(0x8c939a, { metalness: 0.04, roughness: 0.44 });      // PVC SCH 80 gris (+GF+)
        const mFl  = M(0x7d848b, { metalness: 0.06, roughness: 0.46 });      // bridas PVC CL150 Van Stone
        const mB   = M(0x2d3136, { metalness: 0.65, roughness: 0.45 });      // bulones y tuercas oscuros
        const dInfo = OBRA_INFO('Descarga L06 a resumidero (Skid Ácido · PVC SCH 80)',
          'Modificación en obra sobre colector de vaciado SKA-L06 (fotos reales 16/12/2026): se cortó la línea L06 y se agregó tee 1½" PVC SCH 80, bridas PVC CL150, válvula diafragma 1½" Saunders/VALAM, par de bridas PVC CL150 y bajada con codo 90° PVC SCH 80 descargando directo en el resumidero de la batea de ácido.',
          area, { tag: 'OBRA-VAC-SUM-A', svc: SVC.vac.n, dn: '1½" PVC SCH 80', mat: 'PVC SCH 80 (+GF+)' });

        const gD = new THREE.Group();
        const addFl4 = (xPos, boltL, boltXOff = 0) => {
          gD.add(at(cylX(FL[40] / 2, 0.019, mFl), xPos, pTee.y, pTee.z));
          if (boltL > 0) {
            for (let i = 0; i < 4; i++) {
              const a = i * Math.PI / 2 + Math.PI / 4, by = Math.sin(a) * 0.049, bz = Math.cos(a) * 0.049;
              gD.add(at(cylX(0.0058, boltL, mB), xPos + boltXOff, pTee.y + by, pTee.z + bz));
              gD.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.010, 0.010, 6), mB).rotateZ(Math.PI / 2), xPos + boltXOff - boltL * 0.40, pTee.y + by, pTee.z + bz));
              gD.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.010, 0.010, 6), mB).rotateZ(Math.PI / 2), xPos + boltXOff + boltL * 0.40, pTee.y + by, pTee.z + bz));
            }
          }
        };

        // 1) Tee 1½" PVC SCH 80 intercalada en L06 (3 casquillos cementados)
        gD.add(at(cylZ(0.032, 0.132, mPvc), pTee.x, pTee.y, pTee.z));
        gD.add(at(cylZ(0.035, 0.032, mPvc), pTee.x, pTee.y, pTee.z - 0.052));
        gD.add(at(cylZ(0.035, 0.032, mPvc), pTee.x, pTee.y, pTee.z + 0.052));
        gD.add(at(cylX(0.032, 0.072, mPvc), pTee.x + 0.036, pTee.y, pTee.z));
        gD.add(at(cylX(0.035, 0.028, mPvc), pTee.x + 0.058, pTee.y, pTee.z));
        // 2) Niple corto + brida PVC CL150 entrada a válvula (x = +0.070..+0.115)
        gD.add(at(cylX(OD[40] / 2, 0.048, mPvc), pTee.x + 0.092, pTee.y, pTee.z));
        addFl4(pTee.x + 0.105, 0.064, 0.010);

        // 3) Válvula diafragma 1½" Saunders / VALAM negra con volante hacia arriba (+Y)
        comp(obraG, 'diaph', new V(pTee.x + 0.216, pTee.y, pTee.z), new V(1, 0, 0), 40,
          OBRA_INFO('Válvula diafragma 1½" descarga L06 a resumidero (Ácido)',
            'Válvula diafragma 1½" Saunders/VALAM en la derivación de PVC SCH 80 de la línea L06 hacia el resumidero de la batea de ácido (fotos reales 16/12/2026).',
            area, { tag: 'OBRA-HV-VAC-SUM-A', svc: SVC.vac.n, dn: '1½"', mat: 'VALAM / Saunders CL150' }),
          { len: 0.202, layer: 'obra' });

        // 4) Brida PVC CL150 salida de válvula + niple PVC + par de bridas PVC CL150 (junta desmontable)
        addFl4(pTee.x + 0.327, 0.064, -0.010);
        gD.add(at(cylX(OD[40] / 2, 0.096, mPvc), pTee.x + 0.376, pTee.y, pTee.z));
        addFl4(pTee.x + 0.425, 0.068, 0.012);
        gD.add(at(cylX(FL[40] / 2, 0.005, M(0x23262a, { roughness: 0.85 })), pTee.x + 0.437, pTee.y, pTee.z)); // junta goma
        addFl4(pTee.x + 0.449, 0, 0);

        // 5) Caño 1½" PVC SCH 80 hasta el resumidero + codo 90° PVC SCH 80 + bajada vertical dentro del resumidero
        const xPipe0 = pTee.x + 0.458, pipeL = Math.max(0.06, xSum - xPipe0 - 0.048);
        gD.add(at(cylX(OD[40] / 2, pipeL, mPvc), xPipe0 + pipeL / 2, pTee.y, pTee.z));
        // Codo 90° PVC SCH 80 cementado girando hacia abajo (-Y)
        const elbR = 0.048, elbC = new V(xSum - elbR, pTee.y - elbR, pTee.z);
        const elb = new THREE.Mesh(new THREE.TorusGeometry(elbR, OD[40] / 2, 12, 16, Math.PI / 2), mPvc);
        elb.position.copy(elbC);
        gD.add(elb);
        gD.add(at(cylX(0.032, 0.028, mPvc), xSum - elbR, pTee.y, pTee.z));       // casquillo horizontal codo
        gD.add(at(cylY(0.032, 0.028, mPvc), xSum, pTee.y - elbR, pTee.z));       // casquillo vertical codo
        // Bajada vertical dentro del resumidero (hasta +60 mm s/fondo batea)
        const yEnd = BASE_ACID + 0.06, dropL = Math.max(0.08, (pTee.y - elbR) - yEnd);
        gD.add(at(cylY(OD[40] / 2, dropL, mPvc), xSum, yEnd + dropL / 2, pTee.z));

        gD.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.userData.layer = 'obra'; } });
        registerTag(gD, dInfo);
        obraG.add(gD);
        addSnap(obraG, new V(xSum, yEnd, pTee.z), 'Descarga L06 Ácido en resumidero (PVC SCH 80)');
        label(obraG, 'Descarga L06 a resumidero (PVC SCH 80 + válv. 1½")', new V(pTee.x + 0.34, pTee.y + 0.28, pTee.z), 'lbl obra', 'obra');

        // Flujo animado P&ID de vaciado hacia el resumidero (controlado por la válvula OBRA-HV-VAC-SUM-A)
        pendingFlows.push({
          id: 'vac_sump_acid', group: scene, direct: true, r: OD[40] / 2,
          mode: 'vac', chem: 'acid', color: SVC.vac.c,
          pts: [pTee.clone(), new V(xSum, pTee.y, pTee.z), new V(xSum, yEnd, pTee.z)],
          speed: 0.65
        });
      }
    }

    // --- Alimentación del tanque de ácido (PCF del usuario 16/12/2026: "Alimentación acido-CS150-2in (1)", 1" ASTM A53 + SW 3000)
    //     Reemplaza el recorrido estimado anterior: arranca en codo inferior 90° 1" SW 3000, sube 1,82 m por detrás del
    //     tanque y entra a 45° con brida 1" SO CL150 RF contra la boquilla A de llenado del tanque de ácido.
    if (!S.isSoda && OBRA_SPOOLS.alimentacion_acido) {
      const dA = tdir(135);
      const nA = wT(dA.clone().multiplyScalar(0.75).setY(1.590));          // cara brida boquilla A (1" 150# RF)
      const uxA = new V(1, 0, 0), uzA = new V(0, 1, 0), uyA = new V(0, 0, -1);
      const OAcid = nA.clone()
        .addScaledVector(uxA, -1.2993346)
        .addScaledVector(uyA, -0.2293346)
        .addScaledVector(uzA, -1.8247040);
      const mFeed = obraMat(M(SVC.a98.c), SVC.a98.c, GALV_HEX, 0.6, 0.35);
      const feedInfo = OBRA_INFO('Alimentación tanque de ácido 1" (PCF 16/12)',
        'Spool del usuario (PCF "Alimentación acido-CS150-2in"): cañería 1" ASTM A53 sin costura (tramo vertical 1780 mm + tramo 45° 660 mm), 2 codos 90° SW 3000 ASME B16.11 y brida 1" SO CL150 RF conectada a la boquilla A de llenado del tanque de ácido.',
        area, { tag: 'OBRA-ALIM-A', svc: SVC.a98.n, dn: '1" SCH40 · SW 3000', mat: 'ASTM A53 / A105 (AES-CS150-A53)' });
      placeSpool(obraG, 'alimentacion_acido', OAcid, uxA, uzA, mFeed, feedInfo, 'obra');
      const pBot = OAcid.clone().addScaledVector(uxA, 1.762352).addScaledVector(uyA, 0.714704);
      const pTop = OAcid.clone().addScaledVector(uxA, 1.784704).addScaledVector(uyA, 0.714704).addScaledVector(uzA, 1.824704);
      label(obraG, 'Alimentación tanque de ácido 1" (PCF 16/12)', pTop.clone().add(new V(0, 0.18, 0)), 'lbl obra', 'obra');
      label(obraG, 'Codo 1" SW arranque alimentación ácido', pBot.clone().add(new V(0, 0.16, 0)), 'lbl obra', 'obra');
      addSnap(obraG, pBot, 'Codo 1" SW alimentación ácido');
      addSnap(obraG, nA, 'Brida 1" boquilla A alimentación ácido');
    }

    // --- Vaciado del tanque al skid (fotos 10/12 18:34 ácido y 18:37 soda): por decisión de L. Stroppiana
    //     el vaciado de fondo (boquilla D, 210°, +35) se conectó al skid: baja por fuera del marco de la base,
    //     corre por el piso y entra con brida a la cañería baja del skid.
    {
      const nm = S.isSoda ? 'soda' : 'ácido';
      const dD = tdir(210);
      const yF = S.yb + 0.05;
      const d0 = wT(dD.clone().multiplyScalar(0.75).setY(0.035));
      const d1 = wT(dD.clone().multiplyScalar(0.99).setY(0.035));   // fuera del marco de la base (±700)
      const d2 = new V(d1.x, yF, d1.z);
      const e = wS(250, 50, -120);
      e.y = yF;
      const d3 = new V(d2.x, yF, e.z);
      const mDr = obraMat(M(SVC[v.k98].c), SVC[v.k98].c, GALV_HEX, 0.6, 0.35);
      const VAC_S_SPOOL = OBRA_CFG.vaciadoConSpool;   // confirmado por el usuario con foto (12/12 15:11Z)
      if (VAC_S_SPOOL) {   // ácido montado igual que soda (dato del usuario 12/12 15:42Z)
        // Spool del usuario (PCF "Vaciado TK Soda-CS150-2\"", 12/12/2026): arranca con brida SO 1½" en la válvula de
        // extremo del colector de vaciado del skid (L06, PCF skid x -204, y 200, z 128), sigue 1½" 100 mm, reducción
        // concéntrica 1½"×1" y va en 1" con codos SW 3000 hacia la boquilla D (1") del tanque. X del PCF = desde el skid
        // hacia el tanque; Z del PCF = vertical.
        const zc = S.isSoda ? 128 : 208;   // cota del colector de vaciado L06 en el PCF del skid
        const vF = wS(217, zc, -200);   // cara de la brida 1½" del extremo de L06 (PCF skid x -1), sin válvula
        const vX = wS(0, zc, -200).sub(wS(1000, zc, -200)).normalize();
        const vZ = new V(0, 1, 0);
        const vO = vF.clone().addScaledVector(vX, 0.004064);
        // 13/12 (usuario): la boquilla D está donde la pone el plano del tanque (210°, +35) y la punta del spool llega a D.
        // El PCF del spool termina a 14° de D en planta y ±4 cm en altura; se conservan todos sus accesorios y direcciones
        // y se ajustan los cortes de dos tramos horizontales (‑Y y +X del PCF) y del montante para que la punta caiga en D.
        const vY0 = new V().crossVectors(vZ, vX).normalize();
        const toP = q => { const d = q.clone().sub(vO); return [d.dot(vX) * 1000, d.dot(vY0) * 1000, d.dot(vZ) * 1000]; };
        const SP0 = OBRA_SPOOLS.vaciado_soda.comps;
        let vacKey = 'vaciado_soda', vacFit = null;
        if (SP0.length === 12 && SP0[11].t === 'PIPE' && SP0[10].t === 'ELBOW' && SP0[9].t === 'PIPE') {
          const tcP = toP(wT(new V(0, 0, 0)));
          const tip0 = SP0[11].e[1], rIs = SP0[9].e[0];
          const rTip = Math.hypot(tip0[0] - tcP[0], tip0[1] - tcP[1]);                 // radio de la punta del PCF (D sin brida)
          const dq = toP(wT(dD.clone())); let ux = dq[0] - tcP[0], uy = dq[1] - tcP[1];
          const ul = Math.hypot(ux, uy); ux /= ul; uy /= ul;                            // dirección de D (plano) en ejes del PCF
          const zD = toP(wT(new V(0, 0.035, 0)))[2];                                     // centro de D: +35 del fondo (plano)
          const tip = [tcP[0] + ux * rTip, tcP[1] + uy * rTip, zD];
          const Lr = Math.hypot(tip0[0] - rIs[0], tip0[1] - rIs[1]);                    // montante → punta en planta (250 mm)
          const R0 = tip[0] + ux * Lr, R1 = tip[1] + uy * Lr;
          const dx = R0 - rIs[0], dy = R1 - rIs[1], dz = zD - tip0[2];
          const C = JSON.parse(JSON.stringify(SP0));
          const sh = (pt, ax, ay, az) => { pt[0] += ax; pt[1] += ay; if (az) pt[2] += az; };
          C[4].e[1][1] += dy;
          sh(C[5].e[0], 0, dy); sh(C[5].e[1], 0, dy); if (C[5].c) sh(C[5].c, 0, dy);
          C[6].e[0][1] += dy; sh(C[6].e[1], dx, dy);
          sh(C[7].e[0], dx, dy); sh(C[7].e[1], dx, dy); if (C[7].c) sh(C[7].c, dx, dy);
          sh(C[9].e[0], dx, dy); sh(C[9].e[1], dx, dy, dz);
          const zt = SP0[10].c ? SP0[10].c[2] + dz : C[9].e[1][2] + 22.352;
          const eR = C[10].e[1][0] - SP0[10].c[0], eL = Math.hypot(SP0[10].e[1][0] - SP0[10].c[0], SP0[10].e[1][1] - SP0[10].c[1]);
          C[10].e[0] = [R0, R1, C[9].e[1][2], C[10].e[0][3]];
          C[10].c = [R0, R1, zt];
          C[10].e[1] = [R0 - ux * eL, R1 - uy * eL, zt, C[10].e[1][3]];
          C[11].e[0] = C[10].e[1].slice();
          C[11].e[1] = [tip[0], tip[1], zt, C[11].e[1][3]];
          vacKey = 'vaciado_fit_' + pfx;
          OBRA_SPOOLS[vacKey] = Object.assign({}, OBRA_SPOOLS.vaciado_soda, { comps: C, ref: OBRA_SPOOLS.vaciado_soda.ref + ' · ajustado a D del plano' });
          vacFit = { dy: -dy, dx, dz, leg4: Math.abs(C[4].e[1][1] - C[4].e[0][1]), leg6: Math.abs(C[6].e[1][0] - C[6].e[0][0]), riser: Math.abs(C[9].e[1][2] - C[9].e[0][2]), dAng: Math.atan2(uy, ux) * 180 / Math.PI };
        }
        const fitTxt = vacFit ? ` Ajustado para que la punta llegue a la boquilla D en la posición del plano del tanque (pedido del usuario 13/12): tramo de 1" hacia el costado ${Math.round(vacFit.leg4)} mm (PCF 305), tramo hacia el tanque ${Math.round(vacFit.leg6)} mm (PCF 228) y montante ${Math.round(vacFit.riser)} mm (PCF 183); mismos accesorios. Largos confirmados en obra por el usuario (13/12).` : '';
        const vp = placeSpool(obraG, vacKey, vO, vX, vZ, mDr, Object.assign(OBRA_INFO(`Vaciado tanque de ${nm} ↔ skid (spool del usuario)`,
          'Spool dibujado por el usuario en su app (PCF 12/12/2026): brida SO 1½" abulonada directo a la brida del extremo del colector de vaciado del skid (L06, sin válvula), 100 mm en 1½", reducción concéntrica 1½"×1" y tramo en 1" con 5 codos 90° SW hasta el caño de descarga del tanque, sin válvulas (dato y foto del usuario 12/12).' + fitTxt,
          area, { tag: `OBRA-VAC-${pfx}`, svc: SVC[v.k98].n, dn: '1½" → 1"' }), { mat: 'ASTM A53 sin costura · reducción conc. BW ASME B16.9 · codos 90° SW 3000 ASME B16.11 · brida SO 150 RF ASME B16.5' }), 'obra');
        window['__vac' + pfx] = { fit: vacFit, end: vp.end.toArray(), D: wT(dD.clone().multiplyScalar(0.85).setY(0.035)).toArray() };
        {
          const spV = OBRA_SPOOLS[vacKey];
          const pV = a => vO.clone().addScaledVector(vX, a[0] / 1000).addScaledVector(vY0, a[1] / 1000).addScaledVector(vZ, a[2] / 1000);
          const vPts = [
            pV(spV.comps[11].e[1]),
            pV(spV.comps[10].c),
            pV(spV.comps[7].c),
            pV(spV.comps[5].c),
            pV(spV.comps[3].c),
            vF.clone()
          ];
          pendingFlows.push({
            group: scene, direct: true, r: OD[25] / 2, mode: 'vac', chem: S.isSoda ? 'soda' : 'acid', color: SVC.vac.c,
            pts: vPts, speed: 0.65
          });
        }
        label(obraG, `Vaciado ${nm} 1½"→1" (spool PCF 12/12)`, vO.clone().addScaledVector(vX, 0.40).add(new V(0, 0.28, 0)), 'lbl obra', 'obra');
        addSnap(obraG, vp.end, `Vaciado ${nm}: unión a boquilla D`);
        // Boquilla D: en obra se cortó la brida y la boquilla quedó como un caño corto que sale al borde del fondo del
        // tanque; el spool se suelda directo a ese caño (dato y foto del usuario 12/12/2026). Se reemplaza la boquilla
        // del plano por un caño desde la envolvente hasta la punta del spool.
        // 12/12 15:55Z (usuario): eliminar la brida de D y que la salida D del tanque coincida con el spool.
        // Se quita la boquilla D del plano (caño + brida + rótulo) y se dibuja la boquilla D en la posición real:
        // un caño de 1" colineal con el último tramo del spool, desde la envolvente hasta la punta del spool.
        const rm = [];
        tg.traverse(o => { if (o.userData && o.userData.info && o.userData.info.t === `Boquilla D (${S.tkTag})`) rm.push(o);
        });
        rm.forEach(o => o.parent && o.parent.remove(o));
        // Boquilla D en la posición del plano del tanque (210°, +35, pedido del usuario 13/12): caño de 1" radial desde la
        // envolvente hasta la punta del spool, sin brida (se cortó en obra).
        const tc = wT(new V(0, 0, 0)); const Rin = 0.65 - 0.006;
        const dS0 = wT(dD.clone().multiplyScalar(Rin).setY(0.035));
        const ox = vp.end.x - tc.x, oz = vp.end.z - tc.z, disc = 0;
        const jInfo = OBRA_INFO(`Boquilla D (${S.tkTag}) · sin brida, unida al spool`,
          'Vaciado de fondo 1" en la posición del plano del tanque (210°, centro a +35 mm del fondo, 400 mm del piso de la batea). En obra se cortó la brida de la boquilla D y la punta del spool del usuario se une directo al caño de la boquilla: la salida D coincide con la punta del spool (dato y foto del usuario 12/12/2026). La posición de D es la del plano del tanque, no la del spool (corrección del usuario 13/12).',
          area, { tag: `${S.tkTag}-D`, svc: SVC[v.k98].n, dn: '1"' });
        run(obraG, [dS0, vp.end], 25, mDr, jInfo, 'obra');
        window['__vac' + pfx].stub = { from: dS0.toArray(), len: dS0.distanceTo(vp.end), tankBottomY: tc.y, endY: vp.end.y, disc, rEnd: Math.hypot(ox, oz) };
      } else {
      run(obraG, [d0, d1, d2, d3, e], 25, mDr, OBRA_INFO(`Vaciado tanque de ${nm} → skid (obra)`,
        'Decisión de L. Stroppiana: el vaciado de fondo del tanque (boquilla D) se conectó al skid. Baja junto a la base, corre por el piso y se une con brida a la cañería baja del skid (fotos 10/12/2026). Recorrido, diámetro y línea de llegada estimados.',
        area, { tag: `OBRA-VAC-${pfx}`, svc: SVC[v.k98].n, dn: '1" (a verificar)' }), 'obra');
      label(obraG, 'Vaciado tanque → skid (obra)', d3.clone().add(new V(0, 0.18, 0)), 'lbl obra', 'obra');
      label(obraG, 'Llega a línea baja del skid (a confirmar)', e.clone().add(new V(0, 0.22, 0)), 'lbl sup', 'obra');
      addSnap(obraG, d2, `Vaciado tanque ${nm}`);
      }

      // --- Rebalse: spool dibujado por el usuario en su app (PCF "Rebalce TK-CS150-1 1/2\"", 12/12/2026), igual en
      //     los dos tanques. Origen del PCF en la cara de la brida de la boquilla C (240°, +348); X del PCF = radial hacia
      //     afuera del tanque, Z del PCF = vertical. Brida SO 1½" 150 RF, caño A53 sin costura, codos SW 3000.
      const dC = tdir(240);
      const cO = wT(dC.clone().multiplyScalar(0.75 + 0.010 + 0.004064).setY(0.348));
      const cX = wT(dC.clone().multiplyScalar(1.75).setY(0.348)).sub(wT(dC.clone().multiplyScalar(0.75).setY(0.348))).normalize();
      const cZ = wT(new V(0, 1.348, 0)).sub(wT(new V(0, 0.348, 0))).normalize();
      const mReb = obraMat(M(SVC[v.k98].c), SVC[v.k98].c, GALV_HEX, 0.6, 0.35);
      const rp = placeSpool(obraG, 'rebalse', cO, cX, cZ, mReb, Object.assign(OBRA_INFO(`Rebalse tanque de ${nm} (spool del usuario)`,
        'Spool dibujado por el usuario en su app (PCF 12/12/2026): brida SO desde la boquilla C, 100 mm horizontal, sello en U de 171,75 mm (codos 90° SW), vuelve a la altura de la boquilla, sigue horizontal hasta 475 mm de la brida y baja 500 mm con descarga libre. Igual en los dos tanques.',
        area, { tag: `OBRA-REB-${pfx}`, svc: SVC[v.k98].n, dn: '1½" Sch. según spec AES-CS150-A53' }), { mat: 'ASTM A53 sin costura · codos 90° SW 3000 ASME B16.11 · brida SO 150 RF ASME B16.5' }), 'obra');
      label(obraG, 'Rebalse 1½" (spool PCF 12/12)', cO.clone().addScaledVector(cX, 0.30).add(new V(0, 0.16, 0)), 'lbl obra', 'obra');
      addSnap(obraG, rp.end, `Descarga rebalse ${nm}`);
    }

    // --- Alimentación del tanque de soda (PCF del usuario 16/12/2026: "Alimentacion soda-CS150-2\"", 1" ASTM A53 + SW 3000)
    //     Reemplaza el recorrido estimado anterior: arranca en cupla 1" SW 3000, rodea el tanque por atrás, sube 1,82 m y
    //     entra a 45° con brida 1" SO CL150 RF contra la boquilla A de llenado del tanque de soda.
    if (S.isSoda && OBRA_SPOOLS.alimentacion_soda) {
      const dS = tdir(135);
      const nS = wT(dS.clone().multiplyScalar(0.75).setY(1.590));          // cara brida boquilla A (1" 150# RF)
      const uxS = new V(1, 0, 0), uzS = new V(0, 1, 0), uyS = new V(0, 0, -1);
      const OSoda = nS.clone()
        .addScaledVector(uxS, -1.5821773)
        .addScaledVector(uyS, -0.5121773)
        .addScaledVector(uzS, -1.8247040);
      const mFeedS = obraMat(M(SVC.s48.c), SVC.s48.c, GALV_HEX, 0.6, 0.35);
      const feedInfo = OBRA_INFO('Alimentación tanque de soda 1" (PCF 16/12)',
        'Spool del usuario (PCF "Alimentacion soda-CS150-2\""): cañería 1" ASTM A53 sin costura con cupla 1" SW 3000 de arranque, 4 codos 90° SW 3000 ASME B16.11 y brida 1" SO CL150 RF conectada a la boquilla A de llenado del tanque de soda.',
        area, { tag: 'OBRA-ALIM-S', svc: SVC.s48.n, dn: '1" SCH40 · SW 3000', mat: 'ASTM A53 / A105 (AES-CS150-A53)' });
      placeSpool(obraG, 'alimentacion_soda', OSoda, uxS, uzS, mFeedS, feedInfo, 'obra');
      const pCpl = OSoda.clone().addScaledVector(uxS, -0.692352).addScaledVector(uyS, 1.429408);
      const pTop = OSoda.clone().addScaledVector(uxS, 1.784704).addScaledVector(uyS, 0.714704).addScaledVector(uzS, 1.824704);
      label(obraG, 'Alimentación tanque de soda 1" (PCF 16/12)', pTop.clone().add(new V(0, 0.18, 0)), 'lbl obra', 'obra');
      label(obraG, 'Cupla 1" SW arranque alimentación soda', pCpl.clone().add(new V(0, 0.16, 0)), 'lbl obra', 'obra');
      addSnap(obraG, pCpl, 'Cupla 1" SW alimentación soda');
      addSnap(obraG, nS, 'Brida 1" boquilla A alimentación soda');
    }

    // --- Rótulos
    label(obraG, `Succión ${pfx} (obra)`, s2.clone().add(new V(0.05, 0.16, -0.05)), 'lbl obra', 'obra');
    label(obraG, `Retorno ${pfx} (obra)`, r3.clone().add(new V(0, 0.12, 0)), 'lbl obra', 'obra');
    addSnap(obraG, s2, `Succión ${pfx} válvula entrada skid`);
    addSnap(obraG, r2, `Retorno ${pfx} punto alto`);
    addSnap(obraG, o2, `Salida ${pfx} a piso`);

    // --- Bandeja portacables galvanizada sobre el skid de Ácido (vista en fotos)
    if (!S.isSoda) {
      const tray = new THREE.Group();
      tray.userData.layer = 'bpc';   // capa propia para poder ocultarla (pedido del usuario 14/12)
      const L = 5.50, W2 = 0.30, Hs = 0.06;
      const x0 = -0.05;
      OBRA_CFG.bandejasY.forEach(y0 => {   // dos bandejas, una sobre otra (dato del usuario 11/12)
        tray.add(at(box(L, 0.003, W2, TRAY), x0 + L / 2, y0 + 0.0015, 0));
        [-1, 1].forEach(sd => tray.add(at(box(L, Hs, 0.003, TRAY), x0 + L / 2, y0 + Hs / 2, sd * W2 / 2)));
      });
      tray.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.userData.layer = 'bpc'; } });
      registerTag(tray, OBRA_INFO('Bandejas portacables (2) · empresa eléctrica', 'Dos bandejas perforadas galvanizadas, una sobre otra, a +2140 y +2340 mm sobre el skid de Ácido (dato del usuario 11/12/2026). Las instaló la empresa eléctrica, no es alcance de Atelstam. Ancho estimado', area, { tag: 'OBRA-BPC-A', mat: 'Chapa galvanizada perforada' }), 'bpc');
      sg.add(tray);
      label(sg, 'Bandejas portacables +2,14 y +2,34 m · empresa eléctrica', mm(2600, 2320, 0), 'lbl obra', 'bpc');
    }
  });

  // --- Alimentación de aire de instrumentos a ambos skids (PCF del usuario 15/12/2026) ---
  // Nace en válvula esférica ¾" existente sobre el pasillo central, baja en ½" con puente aéreo sobre ambas bateas
  // y se conecta a la unión doble antes de la válvula esférica ½" (L13) de cada skid.
  if (OBRA_SPOOLS.alimentacion_aire) {
    const uxAir = new V(1, 0, 0), uzAir = new V(0, 1, 0), uyAir = new V(0, 0, -1);
    const wA = SETS[0].sg.localToWorld(mm(37.7, 1200, 90));   // entrada unión doble ½" L13 Skid Ácido (PCF L13)
    const wS = SETS[1].sg.localToWorld(mm(37.7, 1200, 90));   // entrada unión doble ½" L13 Skid Soda (PCF L13)
    const OAir = wA.clone()
      .addScaledVector(uxAir, 3.827244)
      .addScaledVector(uyAir, -1.515748)
      .addScaledVector(uzAir, -1.929656);
    const pAir = (x, y, z) => OAir.clone().addScaledVector(uxAir, x / 1000).addScaledVector(uyAir, y / 1000).addScaledVector(uzAir, z / 1000);

    // Ajuste del ramal Soda para cerrar exacto sobre la unión doble de L13 del Skid Soda (pedido del usuario 15/12):
    // se conservan todos los accesorios del PCF y se ajustan los cortes de 3 tramos rectos (puente +7 mm, avance −201 mm y bajada −59 mm).
    const sp0 = OBRA_SPOOLS.alimentacion_aire;
    const tipS0 = pAir(165.748, 1715.748, 2150.656);
    const dW = wS.clone().sub(tipS0);
    const dxS = dW.dot(uxAir) * 1000, dyS = dW.dot(uyAir) * 1000, dzS = dW.dot(uzAir) * 1000;
    const adjKey = 'alimentacion_aire_aj';
    if (!OBRA_SPOOLS[adjKey]) {
      const C = JSON.parse(JSON.stringify(sp0.comps));
      const shPt = (pt, dx, dy, dz) => { if (!pt) return; pt[0] += dx; pt[1] += dy; pt[2] += dz; };
      const shComp = (idx, dx, dy, dz) => {
        const c = C[idx]; if (!c) return;
        c.e.forEach(p => shPt(p, dx, dy, dz));
        shPt(c.c, dx, dy, dz); shPt(c.b, dx, dy, dz);
      };
      // 1) Puente hacia Soda [11]: alargar extremo lado Soda (+dxS) y correr todo el ramal Soda en X
      shPt(C[11].e[0], dxS, 0, 0);
      [5, 6, 9, 10, 26, 27, 28, 29, 30, 31, 32].forEach(i => shComp(i, dxS, 0, 0));
      // 2) Avance horizontal Soda [28]: ajustar largo en Y (+dyS) y correr bajada y punta en Y
      shPt(C[28].e[1], 0, dyS, 0);
      [29, 30, 31, 32].forEach(i => shComp(i, 0, dyS, 0));
      // 3) Bajada vertical Soda [30]: ajustar largo en Z (+dzS) y correr codo inferior y punta en Z
      shPt(C[30].e[1], 0, 0, dzS);
      [31, 32].forEach(i => shComp(i, 0, 0, dzS));
      OBRA_SPOOLS[adjKey] = Object.assign({}, sp0, { comps: C });
    }

    const mAirObra = obraMat(M(SVC.air.c), SVC.air.c, 0x2a6fb8, 0.45, 0.42);
    const airInfo = OBRA_INFO('Alimentación aire de instrumentos a skids (PCF 15/12)',
      'Spool del usuario (PCF "Alimentacion-Aire-CS150-1/2\""): nace en la válvula esférica ¾" existente, reduce a ½" ASTM A53 con codos y tees SW 3000, cruza en puente aéreo sobre ambas bateas y se conecta a la unión doble antes de la válvula esférica ½" (L13) de cada skid (ramal Soda ajustado para cerrar exacto sobre su unión doble).',
      'Común (Ácido + Soda)', { tag: 'OBRA-AIRE-COM', svc: SVC.air.n, dn: '¾" → ½"', mat: 'ASTM A53 sin costura · accesorios SW 3000 (AES-CS150-A53)' });
    placeSpool(obraG, adjKey, OAir, uxAir, uzAir, mAirObra, airInfo, 'obra');

    // Las uniones dobles ½" de entrada (pos.57) vienen modeladas directamente en el PCF L13 de cada skid.

    const pValv = pAir(-2275.748, 281.498, 4182);
    const pTee = pAir(-2275.748, 150, 3597.648);
    label(obraG, 'Válvula esférica ¾" existente (origen aire skids)', pValv.clone().add(new V(0, 0.24, 0)), 'lbl obra', 'obra');
    label(obraG, 'Alimentación aire ½" a skids (PCF 15/12)', pTee.clone().add(new V(0, 0.22, 0)), 'lbl obra', 'obra');
    addSnap(obraG, pValv, 'Origen aire ¾" existente');

    // Flujos animados de aire ½" desde la válvula ¾" existente hacia ambos skids
    pendingFlows.push({
      id: 'air_feed_acid',
      group: scene, direct: true, r: OD[15] / 2, mode: 'air', chem: 'acid', color: SVC.air.c,
      pts: [
        pAir(-2275.748, 281.498, 4264.881), pAir(-2275.748, 281.498, 3949.146),
        pAir(-2275.748, 150, 3949.144), pTee,
        pAir(-3827.244, 150, 3597.648), pAir(-3827.244, 150, 2621.152),
        pAir(-3827.244, 1631.496, 2621.152), pAir(-3827.244, 1631.496, 1929.656),
        wA.clone()
      ], speed: 1.30
    });
    pendingFlows.push({
      id: 'air_feed_soda', parentId: 'air_feed_acid',
      group: scene, direct: true, r: OD[15] / 2, mode: 'air', chem: 'soda', color: SVC.air.c,
      pts: [
        pTee,
        pAir(165.748 + dxS, 150, 3597.648), pAir(165.748 + dxS, 150, 2624.152),
        pAir(165.748 + dxS, 1831.496 + dyS, 2624.152), pAir(165.748 + dxS, 1831.496 + dyS, 2150.656 + dzS),
        wS.clone()
      ], speed: 1.30
    });
  }

  // --- Alimentación de Agua Demi 2" SS304 al Skid de Ácido (PCF del usuario 18/12/2026: "alimentacion AD Acido-CS150-2\"") ---
  // Brida 2" SW CL150 RF conectada a la brida de entrada Agua Demi del Skid de Ácido (L01, x=195, y=2067, z=+200),
  // cupla roscada ½" superior (toma para manómetro), sube 1,16 m con codos 90° 2" SW 3000 SS304, corre 2,015 m hacia
  // atrás y pincha con boca de pescado el ramal principal existente de Agua Demi 3" acero inoxidable.
  if (OBRA_SPOOLS.alimentacion_ad_acido) {
    const uxAd = new V(-1, 0, 0), uzAd = new V(0, 1, 0), uyAd = new V(0, 0, 1); // uy = uz × ux = +Z mundo (hacia skid)
    const wAdF = SETS[0].sg.localToWorld(mm(195, 2067, 200));                 // cara brida 2" entrada Agua Demi Skid Ácido
    const OAd = wAdF.clone()
      .addScaledVector(uyAd, -0.879074)
      .addScaledVector(uzAd, -2.079800);
    const pAd = (x, y, z) => OAd.clone().addScaledVector(uxAd, x / 1000).addScaledVector(uyAd, y / 1000).addScaledVector(uzAd, z / 1000);
    const mAdAcid = obraMat(M(SVC.dem.c), SVC.dem.c, 0xcad2d9, 0.76, 0.28);   // AISI 304 acero inoxidable
    const adInfo = OBRA_INFO('Alimentación Agua Demi 2" Skid Ácido (PCF 18/12)',
      'Spool del usuario (PCF "alimentacion AD Acido-CS150-2\""): cañería 2" Sch.40S ASTM A312 TP304, 2 codos 90° 2" SW 3000 F304, brida 2" SW CL150 RF a entrada Skid Ácido y cupla roscada ½" para manómetro. En el extremo superior pincha con boca de pescado al ramal principal existente de Agua Demi 3" acero inoxidable.',
      'Batea 1 · Ácido', { tag: 'OBRA-AD-A', svc: SVC.dem.n, dn: '2" Sch.40S · SS150', mat: 'ASTM A312 TP304 / A182 F304 (acero inoxidable)' });
    placeSpool(obraG, 'alimentacion_ad_acido', OAd, uxAd, uzAd, mAdAcid, adInfo, 'obra');

    // Ramal principal existente de Agua Demi 3" acero inoxidable (PCF "AD-SS150-3\"", 18/12/2026)
    // La pinchadura boca de pescado 2" del Skid de Ácido (pTap) cae a 1800 mm de la boca libre (5154.3 - 1800 = 3354.3 mm).
    const pTap = pAd(0, -1475.0, 3241.0);
    const pCpl = pAd(0, 743.7, 2134.9625);
    const mMainInox = obraMat(M(SVC.dem.c), SVC.dem.c, 0xd4dbe2, 0.80, 0.24);
    const mainInfo = OBRA_INFO('Cañería existente Agua Demi 3" inox (PCF AD-SS150-3")',
      'Cañería principal existente de alimentación de Agua Demi 3" Sch.40S ASTM A312 TP304 (codos 90° LR BW WP304, brida WN 3" 150# RF y válvula esclusa 3" CL150 RF). La alimentación 2" del Skid de Ácido pincha con boca de pescado a 1800 mm de la boca libre.',
      'Común (Ácido + Soda)', { tag: 'EXIST-AD-3IN', svc: SVC.dem.n, dn: '3" Sch.40S · SS150', mat: 'ASTM A312 TP304 / A403 WP304 / A182 F304 (existente)' });
    const xPasillo = W + TW + GAP / 2;                                        // centro exacto del pasillo entre bateas (3,420 m)
    const xDropMain = xPasillo + 1.100;                                       // cambio de nivel 1100 mm hacia el lado del tanque de soda (4,520 m)
    if (OBRA_SPOOLS.ad_main_3in) {
      const OMain = pTap.clone()
        .addScaledVector(uxAd, -3.354300)
        .addScaledVector(uzAd, -3.241000);
      const pMain = (x, y, z) => OMain.clone().addScaledVector(uxAd, x / 1000).addScaledVector(uyAd, y / 1000).addScaledVector(uzAd, z / 1000);
      // Trasladar el cambio de nivel (codos [1,3,4] + niple vertical [2]) a xDropMain (pasillo + 1100 mm hacia Soda):
      // conserva boca libre (5154.3), pinchadura Ácido (3354.3) y válvula esclusa 3" (-3018.9) en sus posiciones.
      const xDropPcf = 3354.3 - (xDropMain - pTap.x) * 1000;
      const dxDrop = xDropPcf - (-300.0);
      const mainAdjKey = 'ad_main_3in_aj';
      if (!OBRA_SPOOLS[mainAdjKey]) {
        const C = JSON.parse(JSON.stringify(OBRA_SPOOLS.ad_main_3in.comps));
        const shX = (pt, dx) => { if (pt) pt[0] += dx; };
        C[0].e[1][0] += dxDrop;                                               // acortar tramo superior 3" hasta el pasillo
        [1, 2, 3, 4].forEach(i => {
          if (C[i].e) C[i].e.forEach(p => shX(p, dxDrop));
          shX(C[i].c, dxDrop);
        });
        C[5].e[0][0] += dxDrop;                                               // alargar tramo inferior 3" desde el pasillo
        OBRA_SPOOLS[mainAdjKey] = Object.assign({}, OBRA_SPOOLS.ad_main_3in, { comps: C });
      }
      placeSpool(obraG, mainAdjKey, OMain, uxAd, uzAd, mMainInox, mainInfo, 'obra');
      const pOpen = pMain(5154.3, 0, 3241.0);
      const pValv3 = pMain(-3018.925, -228.6, 2427.4);
      label(obraG, 'Boca libre 3" inox (1800 mm de pinchadura)', pOpen.clone().add(new V(0, 0.20, 0)), 'lbl obra', 'obra');
      label(obraG, 'Válvula diafragma 3" SAUNDERS Agua Demi (existente)', pValv3.clone().add(new V(0, 0.34, 0)), 'lbl obra', 'obra');
      addSnap(obraG, pOpen, 'Boca libre cañería Agua Demi 3"');
      addSnap(obraG, pValv3, 'Válvula diafragma 3" SAUNDERS Agua Demi existente');

      // Flujo P&ID en el ramal principal 3" desde la válvula esclusa hasta la pinchadura 2" del Skid de Ácido
      pendingFlows.push({
        id: 'dem_main_3in',
        group: scene, direct: true, r: OD[80] / 2, mode: 'dil', chem: 'acid', color: SVC.dem.c,
        pts: [
          pMain(-3120.525, -228.6, 2427.4),
          pMain(xDropPcf, -228.6, 2427.4),
          pMain(xDropPcf, 0.0, 2427.4),
          pMain(xDropPcf, 0.0, 3241.0),
          pTap.clone()
        ], speed: 1.05
      });
    }
    // Cordón de soldadura boca de pescado 2" sobre 3"
    const fishWeld = new THREE.Mesh(new THREE.TorusGeometry(OD[50] * 0.56, 0.0055, 10, 22), M(0x9aa4ae, { metalness: 0.75, roughness: 0.35 }));
    fishWeld.position.copy(pTap).addScaledVector(uyAd, OD[80] * 0.44);
    put(obraG, fishWeld, null, 'obra');

    label(obraG, 'Ramal principal Agua Demi 3" inox (PCF)', pTap.clone().add(new V(1.4, 0.22, 0)), 'lbl obra', 'obra');
    label(obraG, 'Boca de pescado 2" s/ 3" inox', pTap.clone().add(new V(0, 0.18, 0.12)), 'lbl obra', 'obra');
    addSnap(obraG, pTap, 'Boca de pescado Agua Demi 2" s/ 3"');
    addSnap(obraG, wAdF, 'Brida 2" entrada Agua Demi Skid Ácido');

    // --- Manifold 2 vías ABAC VI550M-CT (½" NPT) + Manómetro ASHCROFT 0–10 kgf/cm² sobre cupla ½" (foto 18/12/2026) ---
    {
      const mg = new THREE.Group();
      mg.position.copy(pCpl);
      const mManif = M(0xb6bcc2, { metalness: 0.62, roughness: 0.42 });        // acero forjado gris mate ABAC
      const mHex   = M(0x9ca3aa, { metalness: 0.78, roughness: 0.30 });        // tuercas / bonetes / tapón
      const mRed   = M(0xc62828, { metalness: 0.12, roughness: 0.40 });        // anillo purga PUR (rojo)
      const mBlu   = M(0x1e5cb3, { metalness: 0.12, roughness: 0.40 });        // anillo bloqueo BLOQ (azul)
      const mInoxG = M(0xd2d8de, { metalness: 0.85, roughness: 0.22 });        // caja inox ASHCROFT

      // 1) Base hexagonal ½" NPT enroscada en la cupla
      mg.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.014, 6), mHex), 0, 0.007, 0));
      // 2) Cuerpo prismático vertical ABAC VI550M-CT (34 × 34 × 122 mm)
      mg.add(at(box(0.034, 0.122, 0.034, mManif), 0, 0.075, 0));
      // Tapón hexagonal frontal en la cara de operación (−X)
      const plug = new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.0115, 0.012, 6), mHex);
      plug.rotation.z = Math.PI / 2;
      mg.add(at(plug, -0.022, 0.104, 0));

      // Helper de válvula lateral con bonete hexagonal, anillo de color y manija en T
      const addSideValv = (dirZ, yPos, ringMat) => {
        const vg = new THREE.Group();
        vg.position.set(0, yPos, dirZ * 0.017);
        const h1 = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.010, 0.016, 6), mHex);
        h1.rotation.x = Math.PI / 2;
        vg.add(at(h1, 0, 0, dirZ * 0.008));
        vg.add(at(cylZ(0.008, 0.012, mHex), 0, 0, dirZ * 0.022));
        const h2 = new THREE.Mesh(new THREE.CylinderGeometry(0.0095, 0.0095, 0.010, 6), mHex);
        h2.rotation.x = Math.PI / 2;
        vg.add(at(h2, 0, 0, dirZ * 0.033));
        vg.add(at(cylZ(0.0085, 0.009, ringMat), 0, 0, dirZ * 0.0425));         // anillo rojo PUR / azul BLOQ
        vg.add(at(cylZ(0.0045, 0.018, mInoxG), 0, 0, dirZ * 0.055));           // vástago
        const tBar = cylY(0.0045, 0.048, mInoxG);                              // manija en T metálica
        tBar.rotation.z = dirZ > 0 ? 0.25 : -0.35;
        vg.add(at(tBar, 0, 0, dirZ * 0.064));
        mg.add(vg);
      };
      addSideValv(-1, 0.082, mRed);                                            // PUR (rojo) hacia lado codo (−Z)
      addSideValv(1,  0.056, mBlu);                                            // BLOQ (azul) hacia lado brida (+Z)

      // 3) Tuerca superior del manifold + cuello roscado ½" NPT hacia el manómetro
      mg.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.0125, 0.0125, 0.012, 6), mHex), 0, 0.142, 0));
      mg.add(at(cylY(0.0085, 0.018, mHex), 0, 0.157, 0));
      mg.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.0105, 0.0105, 0.012, 6), mInoxG), 0, 0.168, 0));

      // 4) Manómetro ASHCROFT Ø108 mm (0–10 kgf/cm² · AISI 316) mirando hacia lado operación (−X)
      const gY = 0.224, gR = 0.054, gD = 0.038;
      mg.add(at(cylX(gR, gD, mInoxG), 0, gY, 0));
      const bezel = new THREE.Mesh(new THREE.TorusGeometry(gR - 0.002, 0.0045, 10, 32), mInoxG);
      bezel.rotation.y = Math.PI / 2;
      mg.add(at(bezel, -gD / 2, gY, 0));

      // Carátula 0–10 kgf/cm² ASHCROFT en CanvasTexture
      const cv = document.createElement('canvas');
      cv.width = 256; cv.height = 256;
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#f8f9fa';
      ctx.beginPath(); ctx.arc(128, 128, 124, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#1e242b';
      for (let i = 0; i <= 50; i++) {
        const a = (135 + (270 * i) / 50) * Math.PI / 180;
        const maj = i % 5 === 0;
        ctx.lineWidth = maj ? 3 : 1.4;
        ctx.beginPath();
        ctx.moveTo(128 + Math.cos(a) * (maj ? 88 : 96), 128 + Math.sin(a) * (maj ? 88 : 96));
        ctx.lineTo(128 + Math.cos(a) * 108, 128 + Math.sin(a) * 108);
        ctx.stroke();
        if (maj) {
          ctx.fillStyle = '#11161b';
          ctx.font = 'bold 17px sans-serif';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(String(i / 5), 128 + Math.cos(a) * 70, 128 + Math.sin(a) * 70);
        }
      }
      ctx.fillStyle = '#1b2430'; ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('ASHCROFT', 128, 198);
      ctx.fillStyle = '#4a5562'; ctx.font = '11px sans-serif';
      ctx.fillText('kgf/cm²', 166, 174);
      ctx.fillText('AISI 316', 128, 174);
      // Aguja negra
      const aN = (135 + 270 * 0.02) * Math.PI / 180;
      ctx.strokeStyle = '#111'; ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(128 - Math.cos(aN) * 24, 128 - Math.sin(aN) * 24);
      ctx.lineTo(128 + Math.cos(aN) * 90, 128 + Math.sin(aN) * 90);
      ctx.stroke();
      ctx.fillStyle = '#555'; ctx.beginPath(); ctx.arc(128, 128, 8, 0, Math.PI * 2); ctx.fill();
      const dialTex = new THREE.CanvasTexture(cv);
      const dial = new THREE.Mesh(new THREE.CircleGeometry(gR - 0.004, 32), new THREE.MeshBasicMaterial({ map: dialTex }));
      dial.rotation.y = -Math.PI / 2;
      mg.add(at(dial, -gD / 2 - 0.0008, gY, 0));

      mg.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
      const piAdInfo = OBRA_INFO('Manómetro ASHCROFT 0–10 kgf/cm² + Manifold ABAC VI550M-CT (Agua Demi Ácido)',
        'Manifold vertical de 2 vías ABAC SRL VI550M-CT ½" NPT MH (6000 psi, bloqueo azul + purga roja + tapón frontal) con manómetro ASHCROFT Ø100 mm rango 0–10 kgf/cm² (tubo y conexión AISI 316) montado sobre la cupla ½" del spool de alimentación Agua Demi 2" del Skid de Ácido (foto real 18/12/2026).',
        'Batea 1 · Ácido', { tag: 'OBRA-PI-AD-A', svc: SVC.dem.n, dn: '½" NPT', mat: 'Manifold acero carbono ABAC · Manómetro AISI 316 ASHCROFT' });
      put(obraG, mg, piAdInfo, 'obra');
      label(obraG, 'PI Agua Demi Ácido · ASHCROFT 0–10 + ABAC', pCpl.clone().add(new V(0, 0.34, 0)), 'lbl obra', 'obra');
      addSnap(obraG, pCpl.clone().add(new V(0, 0.224, 0)), 'Manómetro Agua Demi Ácido (ASHCROFT)');
    }

    // Flujo P&ID Agua Demi desde el ramal principal 3" hacia la entrada 2" del Skid de Ácido
    pendingFlows.push({
      id: 'dem_feed_acid', parentId: OBRA_SPOOLS.ad_main_3in ? 'dem_main_3in' : null,
      group: scene, direct: true, r: OD[50] / 2, mode: 'dil', chem: 'acid', color: SVC.dem.c,
      pts: [
        pTap.clone(),
        pAd(0, 578.1, 3241.0),
        pAd(0, 578.1, 2079.8),
        wAdF.clone()
      ], speed: 1.15
    });

    // --- Alimentación de Agua Demi 2" SS304 al Skid de Soda (PCF del usuario 18/12/2026: "Alim AD Soda -SS150-2\"") ---
    // Brida 2" SW CL150 RF conectada a la brida de entrada Agua Demi del Skid de Soda (L01, x=196, y=2067, z=+200),
    // cupla roscada ½" superior (toma manómetro), sube 270 mm (exacto del PCF), el 2º codo sale hacia el lado del
    // Skid de Ácido (−X mundo), alarga el 2º niple hasta el centro del pasillo y pincha con boca de pescado el niple
    // vertical de cambio de nivel de la cañería existente de Agua Demi 3" acero inoxidable.
    if (OBRA_SPOOLS.alimentacion_ad_soda) {
      const wAdS = SETS[1].sg.localToWorld(mm(196, 2067, 200));               // cara brida 2" entrada Agua Demi Skid Soda
      const spS0 = OBRA_SPOOLS.alimentacion_ad_soda;
      // Niple vertical de cambio de nivel del caño 3" (1100 mm del centro del pasillo hacia tanque de soda, X = 4,520 m):
      const pDropX = xDropMain;                                               // X mundo del niple vertical 3"
      const pDropZ = pTap.z;                                                  // Z mundo del niple vertical 3"
      // En ejes del spool Soda (uxAd = -X, uyAd = +Z, uzAd = +Y) con la brida en (-786.2, 627.974, 2076.8):
      const OAdS = wAdS.clone()
        .addScaledVector(uxAd, 0.786200)                                      // OAdS + (-0.7862)*uxAd = wAdS
        .addScaledVector(uyAd, -0.627974)
        .addScaledVector(uzAd, -2.076800);
      const xTapAdj = -786.2 + (wAdS.x - pDropX) * 1000;                      // desplazamiento hacia lado Ácido (−X) hasta eje del niple 3"
      const yTapAdj = 627.974 - (wAdS.z - pDropZ) * 1000;                     // avance hacia atrás (−Z) hasta eje del niple 3"
      const adjSKey = 'alimentacion_ad_soda_aj';
      if (!OBRA_SPOOLS[adjSKey]) {
        const C = JSON.parse(JSON.stringify(spS0.comps));
        // Conservar subida vertical exacta de 270 mm ([4]) y ajustar cortes horizontales ([2] hacia Ácido y [0] hacia atrás)
        // para que la boca de pescado caiga exactamente sobre el niple vertical de cambio de nivel de 3".
        const dxTap = xTapAdj - 0.0;
        const shX = (pt, dx) => { if (pt) pt[0] += dx; };
        [0, 1].forEach(i => {
          if (C[i].e) C[i].e.forEach(p => shX(p, dxTap));
          shX(C[i].c, dxTap);
        });
        shX(C[2].e[0], dxTap);
        C[0].e[0][1] = yTapAdj;
        OBRA_SPOOLS[adjSKey] = Object.assign({}, spS0, { comps: C });
      }
      const pAdS = (x, y, z) => OAdS.clone().addScaledVector(uxAd, x / 1000).addScaledVector(uyAd, y / 1000).addScaledVector(uzAd, z / 1000);
      const adSInfo = OBRA_INFO('Alimentación Agua Demi 2" Skid Soda (PCF 18/12)',
        'Spool del usuario (PCF "Alim AD Soda -SS150-2\""): cañería 2" Sch.40S ASTM A312 TP304, 3 codos 90° 2" SW 3000 F304, brida 2" SW CL150 RF a entrada Skid Soda y cupla roscada ½" para manómetro. Sube 270 mm, sale hacia el lado del Skid de Ácido y pincha con boca de pescado el niple vertical de cambio de nivel del caño 3" inox existente.',
        'Batea 2 · Soda', { tag: 'OBRA-AD-S', svc: SVC.dem.n, dn: '2" Sch.40S · SS150', mat: 'ASTM A312 TP304 / A182 F304 (acero inoxidable)' });
      placeSpool(obraG, adjSKey, OAdS, uxAd, uzAd, mAdAcid, adSInfo, 'obra');

      const pTapS = pAdS(xTapAdj, yTapAdj, 2423.0);
      const pCplS = pAdS(-786.2, 510.1, 2131.9625);
      // Cordón de soldadura boca de pescado 2" sobre niple vertical 3" (Soda)
      const fishWeldS = new THREE.Mesh(new THREE.TorusGeometry(OD[50] * 0.56, 0.0055, 10, 22), M(0x9aa4ae, { metalness: 0.75, roughness: 0.35 }));
      fishWeldS.position.copy(pTapS).addScaledVector(uyAd, OD[80] * 0.44);
      put(obraG, fishWeldS, null, 'obra');

      label(obraG, 'Boca de pescado 2" Soda s/ niple 3" inox', pTapS.clone().add(new V(0, 0.18, 0.14)), 'lbl obra', 'obra');
      label(obraG, 'Cupla ½" (toma manómetro Soda)', pCplS.clone().add(new V(0, 0.15, 0)), 'lbl obra', 'obra');
      addSnap(obraG, pTapS, 'Boca de pescado Agua Demi 2" Soda s/ niple 3"');
      addSnap(obraG, pCplS, 'Cupla roscada ½" manómetro Agua Demi Soda');
      addSnap(obraG, wAdS, 'Brida 2" entrada Agua Demi Skid Soda');

      // Flujo P&ID Agua Demi desde el niple vertical 3" hacia la entrada 2" del Skid de Soda
      pendingFlows.push({
        id: 'dem_feed_soda', parentId: OBRA_SPOOLS.ad_main_3in ? 'dem_main_3in' : null,
        group: scene, direct: true, r: OD[50] / 2, mode: 'dil', chem: 'soda', color: SVC.dem.c,
        pts: [
          pTapS.clone(),
          pAdS(xTapAdj, 362.0, 2423.0),
          pAdS(-786.2, 362.0, 2423.0),
          pAdS(-786.2, 362.0, 2076.8),
          wAdS.clone()
        ], speed: 1.15
      });
    }
  }

  // --- Manifold de alimentación de aire ½" para válvulas 2" de salida de soda diluida (PCF 18/12/2026) ---
  // Nace en la salida superior de la válvula esférica ½" SKS-L13-V2 (colector L13 Skid Soda, x=395, y=1435, z=-100),
  // sube 565 mm, cruza 861,5 mm hacia el costado derecho (+X) libre de la batea y baja con 4 derivaciones ½"
  // con válvulas esféricas + 1 válvula de purga inferior.
  if (OBRA_SPOOLS.manifold_aire_soda) {
    const uxM = new V(-1, 0, 0), uzM = new V(0, 1, 0), uyM = new V(0, 0, 1);
    const wV2 = SETS[1].sg.localToWorld(mm(395, 1435, -100));                 // salida superior válvula SKS-L13-V2
    const OM = wV2.clone().addScaledVector(uzM, -1.160);                      // (0, 0, 1160) en PCF = wV2
    const pM = (x, y, z) => OM.clone().addScaledVector(uxM, x / 1000).addScaledVector(uyM, y / 1000).addScaledVector(uzM, z / 1000);
    // Girar 180° las 4 tees ½" SW + sus 4 niples y válvulas esféricas (y -> -y) para que las salidas libres
    // miren hacia las válvulas 2" de la salida de soda diluida (+Z mundo).
    const manAdjKey = 'manifold_aire_soda_aj';
    if (!OBRA_SPOOLS[manAdjKey]) {
      const C = JSON.parse(JSON.stringify(OBRA_SPOOLS.manifold_aire_soda.comps));
      const flipY = pt => { if (pt && pt[1]) pt[1] = -pt[1]; };
      C.forEach(c => {
        if (c.e) c.e.forEach(flipY);
        flipY(c.c); flipY(c.b);
      });
      OBRA_SPOOLS[manAdjKey] = Object.assign({}, OBRA_SPOOLS.manifold_aire_soda, { comps: C });
    }
    const mAirMan = obraMat(M(SVC.air.c), SVC.air.c, 0x2a6fb8, 0.45, 0.42);   // azul aire de instrumentos
    const manInfo = OBRA_INFO('Manifold alimentación aire ½" salida soda (PCF 18/12)',
      'Spool del usuario (PCF "Manifold aire soda-CS150-1/2\""): conectado a la válvula esférica ½" SKS-L13-V2 del colector L13 del Skid de Soda; sube 565 mm, cruza 861,5 mm y baja con 4 tees ½" SW 3000 + 4 válvulas esféricas ½" orientadas hacia la salida de soda diluida (manijas hacia el costado libre) + 1 válvula esférica ½" de purga inferior.',
      'Batea 2 · Soda', { tag: 'OBRA-MANIF-AIRE-S', svc: SVC.air.n, dn: '½" SW 3000 · AES-THD3000', mat: 'ASTM A53 sin costura · codos/tees SW 3000 · 5 válvulas esféricas ½" roscadas' });
    placeSpool(obraG, manAdjKey, OM, uxM, uzM, mAirMan, manInfo, 'obra');

    const pTopM = pM(-861.496, 0, 1740.748);
    const pBotM = pM(-861.496, 0, 565.272);
    label(obraG, 'Manifold aire ½" válv. salida soda (PCF 18/12)', pTopM.clone().add(new V(0, 0.18, 0)), 'lbl obra', 'obra');
    addSnap(obraG, wV2, 'Conexión manifold aire a SKS-L13-V2');
    addSnap(obraG, pBotM, 'Purga inferior manifold aire salida soda');

    // Flujo P&ID de aire ½" desde SKS-L13-V2 hacia el manifold de salida de soda
    pendingFlows.push({
      id: 'air_manif_soda', parentId: 'air_skid_soda_L',
      group: scene, direct: true, r: OD[15] / 2, mode: 'air', chem: 'soda', color: SVC.air.c,
      pts: [
        wV2.clone(),
        pM(0, 0, 1740.748),
        pM(-861.496, 0, 1740.748),
        pM(-861.496, 0, 674.764)
      ], speed: 1.30
    });
  }

  // --- Manifold de alimentación de aire ½" para futuras válvulas de salida de ácido diluido (PCF 18/12/2026) ---
  // Nace en la salida superior de la válvula esférica ½" SKA-L13-V2 (colector L13 Skid Ácido, x=395, y=1435, z=-100),
  // sube 565 mm, cruza 861,5 mm hacia el costado libre (+X) de la batea y baja con 4 derivaciones ½" orientadas
  // hacia la salida de ácido diluido (+Z, manijas hacia el costado libre) + 1 válvula de purga inferior.
  if (OBRA_SPOOLS.manifold_aire_acido) {
    const uxMA = new V(-1, 0, 0), uzMA = new V(0, 1, 0), uyMA = new V(0, 0, 1);
    const wV2A = SETS[0].sg.localToWorld(mm(395, 1435, -100));                // salida superior válvula SKA-L13-V2
    const OMA = wV2A.clone().addScaledVector(uzMA, -1.160);                   // (0, 0, 1160) en PCF = wV2A
    const pMA = (x, y, z) => OMA.clone().addScaledVector(uxMA, x / 1000).addScaledVector(uyMA, y / 1000).addScaledVector(uzMA, z / 1000);
    const mAirManA = obraMat(M(SVC.air.c), SVC.air.c, 0x2a6fb8, 0.45, 0.42);  // azul aire de instrumentos
    const manInfoA = OBRA_INFO('Manifold alimentación aire ½" salida ácido (PCF 18/12)',
      'Spool del usuario (PCF "Manifold aire acido-CS150-1/2\""): conectado a la válvula esférica ½" SKA-L13-V2 del colector L13 del Skid de Ácido; sube 565 mm, cruza 861,5 mm y baja con 4 tees ½" SW 3000 + 4 válvulas esféricas ½" orientadas hacia las futuras válvulas de ácido diluido (manijas hacia el costado libre) + 1 válvula esférica ½" de purga inferior.',
      'Batea 1 · Ácido', { tag: 'OBRA-MANIF-AIRE-A', svc: SVC.air.n, dn: '½" SW 3000 · AES-THD3000', mat: 'ASTM A53 sin costura · codos/tees SW 3000 · 5 válvulas esféricas ½" roscadas' });
    placeSpool(obraG, 'manifold_aire_acido', OMA, uxMA, uzMA, mAirManA, manInfoA, 'obra');

    const pTopMA = pMA(-861.496, 0, 1740.748);
    const pBotMA = pMA(-861.496, 0, 565.272);
    label(obraG, 'Manifold aire ½" válv. salida ácido (PCF 18/12)', pTopMA.clone().add(new V(0, 0.18, 0)), 'lbl obra', 'obra');
    addSnap(obraG, wV2A, 'Conexión manifold aire a SKA-L13-V2');
    addSnap(obraG, pBotMA, 'Purga inferior manifold aire salida ácido');

    // Flujo P&ID de aire ½" desde SKA-L13-V2 hacia el manifold de salida de ácido
    pendingFlows.push({
      id: 'air_manif_acid', parentId: 'air_skid_acid_L',
      group: scene, direct: true, r: OD[15] / 2, mode: 'air', chem: 'acid', color: SVC.air.c,
      pts: [
        wV2A.clone(),
        pMA(0, 0, 1740.748),
        pMA(-861.496, 0, 1740.748),
        pMA(-861.496, 0, 674.764)
      ], speed: 1.30
    });
  }

  setObraColors(true);


