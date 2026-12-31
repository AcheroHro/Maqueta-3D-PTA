// @parte scene.js · 40-motor-spools · motor placeSpool y swRun para dibujar los spools PCF de obra. No corre suelta: build.py junta las partes en orden y saca esta línea.
  // --- Spools dibujados por el usuario en su app (PCF) y ubicados en la maqueta (12/12/2026) ---
  //     place: origen del PCF en mundo (O), eje X del PCF (ux) y eje Z del PCF (uz) en mundo.
  const SPOOL_USE = [];   // spools PCF colocados en la maqueta (para el MTO)
  // Firma de un spool: tipos de pieza en orden y, en los caños, el eje en que corren. Los ajustes de obra que corrigen
  // piezas por su número ([4], [28]…) primero comparan la firma: si el PCF del usuario cambió, no se toca nada
  // (se dibuja el PCF tal cual), queda el aviso en la consola y la prueba de la escena falla.
  const PCF_AJUSTES_FALLIDOS = [];
  const pcfFirma = comps => comps.map(c => c.t !== 'PIPE' ? c.t : 'PIPE:' + ['x', 'y', 'z'].filter((a, j) => Math.abs(c.e[1][j] - c.e[0][j]) > 1).join('')).join(' ');
  function pcfFirmaOk(key, comps, esperada) {
    const f = pcfFirma(comps || []);
    if (f === esperada) return true;
    if (!PCF_AJUSTES_FALLIDOS.some(x => x.key === key)) PCF_AJUSTES_FALLIDOS.push({ key, esperada, encontrada: f });
    console.warn(`Ajuste de obra de "${key}" sin aplicar: el PCF cambió.\n  esperado:   ${esperada}\n  encontrado: ${f}`);
    return false;
  }
  function placeSpool(g, key, O, ux, uz, mat, info, layer) {
    let sp = OBRA_SPOOLS[key], keyUso = key;
    const spTag = (info && info.tag) || ('SPOOL-' + key.toUpperCase());
    // Spool reemplazado por un PCF cargado: se dibuja en coordenadas de planta. Lo que depende de dónde terminaba el original
    // (soportes, instrumentos dibujados aparte) queda en su lugar, por eso se devuelven los puntos del original.
    let ptsOrig = null;
    const cg = /^cargada:/.test(key) ? null : cargadaDe(spTag);
    if (cg) {
      const uy0 = new V().crossVectors(uz, ux).normalize(); g.updateWorldMatrix(true, false);
      const L0 = a => O.clone().addScaledVector(ux, a[0] / 1000).addScaledVector(uy0, a[1] / 1000).addScaledVector(uz, a[2] / 1000);
      const pl = a => { const w = g.localToWorld(L0(a)); return [w.x * 1000, -w.z * 1000, w.y * 1000]; };
      ptsOrig = { lo: null, end: null };
      sp.comps.forEach(c => { if (!c.e || !c.e.length || c.t === 'OLET') return; const P2 = c.e.slice(0, 2).map(L0); P2.forEach(p => { if (!ptsOrig.lo || p.y < ptsOrig.lo.y) ptsOrig.lo = p; }); if (c.t === 'PIPE' || /^REDUCER/.test(c.t)) ptsOrig.end = P2[1] || P2[0]; });
      const enPlanta = sp.comps.map(c => Object.assign({}, c, { e: (c.e || []).map(p => pl(p).concat(p[3])), c: c.c ? pl(c.c) : null, b: c.b ? pl(c.b).concat(c.b[3]) : null }));
      keyUso = 'cargada:' + spTag;
      sp = OBRA_SPOOLS[keyUso] = Object.assign({}, sp, { comps: window.MaquetaCarga.mezclar(enPlanta, cg.comps).map(m => m.j != null ? Object.assign(enPlanta[m.j], { igual: 1 }) : m.c) });
      info = Object.assign({}, info, { d: `${(info && info.d) || ''} · Reemplazada por el PCF ${cg.archivo || cg.ref}.` });
      g = obraG; O = new V(); ux = new V(1, 0, 0); uz = new V(0, 1, 0);
    }
    SPOOL_USE.push({ key: keyUso, area: info && info.area, t: info && info.t, tag: spTag });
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
        const alReves = /^cargada:/.test(keyUso) && !c.igual && window.MaquetaCarga.cara(c, sp.comps, 1) === 0;   // un PCF cargado puede traer primero la cara
        const d = alReves ? b.clone().sub(a) : a.clone().sub(b); const L = Math.max(d.length(), 0.018); d.normalize();
        const f = new THREE.Mesh(new THREE.CylinderGeometry((SP_FL[dn] || od * 2.6) / 2, (SP_FL[dn] || od * 2.6) / 2, L, 24), mat);
        f.position.copy(alReves ? a : b).addScaledVector(d, L / 2);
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
          const side = new V().crossVectors(d, st).normalize();
          const vg = new THREE.Group();
          vg.position.copy(mid);
          // Ejes locales de vg: X = d (eje caño), Y = st (eje bonete/actuador/volante), Z = side
          vg.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(d, st, side));
          B.spoolActDiaph2(vg, L, od, (SP_FL[dn] || od * 2.6) / 2);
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
          const vSt = isSaunders ? uy.clone() : st;                           // SAUNDERS en Agua Demi: volante horizontal mirando hacia las bateas (+Z)
          const side = new V().crossVectors(d, vSt).normalize();
          const vg = new THREE.Group();
          vg.position.copy(mid);
          vg.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(d, vSt, side));

          B.spoolDiaph3(vg, L, od, (SP_FL[dn] || od * 2.14) / 2, isSaunders);

          detMerge(vg);
          vg.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.userData.layer = layer; } });
          put(g, vg, ii, layer);
        } else if (c.skey === 'VBSC') {
          // Válvula esférica roscada ½" 3 piezas (tipo GENEBRE) en spools de aire
          const vSt = key.startsWith('manifold_aire_') ? ux.clone().negate() : st; // manija hacia costado libre de la batea (+X)
          const side = new V().crossVectors(d, vSt).normalize();
          const vg = new THREE.Group();
          vg.position.copy(mid);
          vg.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(d, vSt, side));
          B.spoolBallThd(vg, L, od, true);
          detMerge(vg);
          vg.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.userData.layer = layer; } });
          put(g, vg, ii, layer);
        } else if (c.skey === 'VTSC' || key === 'alimentacion_aire') {
          // 15/12 (dato del usuario): válvula esférica roscada ¾" existente de donde nace la alimentación de aire
          ii.d = (ii.d || '') + ' · Válvula esférica ¾" existente (origen alimentación de aire a los skids, dato del usuario 15/12/2026).';
          const side = new V().crossVectors(d, st).normalize();
          const vg = new THREE.Group();
          vg.position.copy(mid);
          vg.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(d, st, side));
          B.spoolBallThd(vg, L, od, false);
          vg.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.userData.layer = layer; } });
          put(g, vg, ii, layer);
        } else if (/^cargada:/.test(keyUso) && (/S[CW]$/.test(c.skey || '') || /^VD/.test(c.skey || '') || /DIAFRAGMA|DIAPHRAGM/i.test(c.desc || ''))) {
          // PCF cargado: roscadas y socket sin bridas; a diafragma, con su bonete. Lo demás se dibuja como esclusa bridada.
          const side = new V().crossVectors(d, st).normalize(), vg = new THREE.Group();
          vg.position.copy(mid); vg.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(d, st, side));
          if (/S[CW]$/.test(c.skey || '')) B.spoolBallThd(vg, L, od, false); else B.spoolDiaph3(vg, L, od, (SP_FL[dn] || od * 2.14) / 2, false);
          detMerge(vg);
          vg.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.userData.layer = layer; } });
          put(g, vg, ii, layer);
        } else {
          // 14/12: válvula esclusa bridada (PCF del usuario): cuerpo, bonete y volante
          const vg = new THREE.Group();
          B.spoolGateFlanged(vg, a, b, mid, d, st, L, od, (SP_FL[dn] || od * 2.6) / 2);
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
    return ptsOrig || pts;
  }

  // 13/12 (pedido del usuario): recorrido con codos 90° socket weld 3000 (ASME B16.11) en cada quiebre, en lugar de
  // esferas. Centro a fondo de casquillo según B16.11; casquillos en los dos extremos del codo.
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
