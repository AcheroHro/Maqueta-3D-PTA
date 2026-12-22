// @parte scene.js · 10-biblioteca-valvulas-accesorios · detalle mecánico: válvulas, actuadores, instrumentos, bridas y FRL. No corre suelta: build.py junta las partes en orden y saca esta línea.
  /* ========================================================================
     DETALLE MECÁNICO (pedido del usuario 13/12/2026)
     Materiales PBR con reflejos de ambiente (PMREMGenerator + entorno tipo RoomEnvironment),
     válvulas manuales y actuadas detalladas (rack & pinion + solenoide NAMUR + FRL),
     instrumentos con carátulas y pantallas procedurales. Las bridas reciben espárragos
     y tuercas hexagonales ASME B16.5 Cl.150 en una pasada final (InstancedMesh, liviano para celular).
     No cambia ninguna cota: todo se arma sobre la misma geometría.
     ======================================================================== */
  const DET = {};
  // Materiales extra
  const ALU   = M(0xc3cad1, { metalness: 0.86, roughness: 0.28, envMapIntensity: 1.18 }); // cuerpo actuador aluminio anodizado
  const CAPB  = M(0x23466f, { metalness: 0.28, roughness: 0.36 });      // tapas del actuador (epoxi azul)
  const BLK   = M(0x1c1f22, { metalness: 0.08, roughness: 0.52 });      // solenoide, conectores, perillas
  const ZINC  = M(0xa0a8b0, { metalness: 0.90, roughness: 0.28, envMapIntensity: 1.22 }); // bulonería zincada
  const GRIP  = M(0xc8302a, { metalness: 0.0, roughness: 0.52 });       // empuñadura vinílica roja
  const YLW   = M(0xf2c418, { roughness: 0.38, metalness: 0.0 });
  const GLASS = M(0xdfeaf2, { metalness: 0.0, roughness: 0.05, transparent: true, opacity: 0.28 });
  const BOWL  = M(0xbcd9ee, { metalness: 0.0, roughness: 0.1, transparent: true, opacity: 0.55 });
  const PU    = M(0x2a62c9, { roughness: 0.38, metalness: 0.0 });       // tubing de poliuretano azul
  const BRASS = M(0xb8943e, { metalness: 0.90, roughness: 0.28, envMapIntensity: 1.25 });
  // Apariencia según las 16 fotos de obra del 14/12/2026 (pedido del usuario: solo apariencia, ninguna cota cambia)
  BODY.color.setHex(0x1a1d22); BODY.roughness = 0.28; BODY.metalness = 0.10; BODY.envMapIntensity = 1.15;   // fundición pintada epoxi negra brillante (Valam, Grundfos)
  WHEEL.color.setHex(0x1a1d22); WHEEL.roughness = 0.34; WHEEL.metalness = 0.08; WHEEL.envMapIntensity = 1.1; // volantes negros (Valam)
  const F14 = {
    tag:   M(0x1d5fb4, { roughness: 0.5 }),                                       // precinto azul Valam
    plate: M(0xc9ccce, { metalness: 0.85, roughness: 0.3 }),                      // chapa de características
    beige: M(0xb7ae98, { metalness: 0.12, roughness: 0.55 }),                     // actuador y posicionador Samson
    ehBlue: M(0x2d7cc4, { roughness: 0.38 }),                                     // cabezal E+H azul
    ehGrey: M(0xd6d9d7, { roughness: 0.45 }),                                     // tapas gris claro E+H
    red:   M(0xd2302a, { roughness: 0.42 }),                                      // volante rojo del reductor manual
    wafer: M(0x66707a, { metalness: 0.3, roughness: 0.45 }),                      // cuerpo wafer gris de la mariposa
    seal:  M(0x202326, { metalness: 0.2, roughness: 0.5 })                        // sello de diafragma del manómetro
  };
  DET.F14 = F14;
  // Volante Valam: perilla maciza de fundición con lóbulos (fotos 0899 y 0914)
  function lobedKnob(r, h, mat) {
    const key = 'knob' + r.toFixed(3) + h.toFixed(3);
    if (!DET[key]) {
      const sh = new THREE.Shape(), N = 8, K = 96;
      for (let i = 0; i <= K; i++) {
        const a = i / K * Math.PI * 2, rr = r * (0.86 + 0.14 * Math.pow(Math.abs(Math.cos(a * N / 2)), 0.6));
        i === 0 ? sh.moveTo(Math.cos(a) * rr, Math.sin(a) * rr) : sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      const g = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: true, bevelSize: h * 0.18, bevelThickness: h * 0.18, bevelSegments: 2, curveSegments: 1 });
      g.translate(0, 0, -h / 2); g.rotateX(-Math.PI / 2);
      DET[key] = g;
    }
    return new THREE.Mesh(DET[key], mat);
  }
  // Precinto azul colgado (cosmético)
  function blueTag(c, x, y, z) {
    c.add(at(box(0.004, 0.05, 0.022, F14.tag), x, y, z));
    c.add(at(box(0.002, 0.07, 0.05, M(0xf1f2ef, { roughness: 0.3, transparent: true, opacity: 0.8 })), x + 0.004, y - 0.05, z));
  }

  /* --- Texturas procedurales (carátulas, pantallas y micro-rugosidad metálica offline) --- */
  const texCache = {};
  function canvasTex(key, w, h, draw, linear = false) {
    if (texCache[key] !== undefined) return texCache[key];
    let t = null;
    try {
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      const g = cv.getContext && cv.getContext('2d');
      if (g) {
        draw(g, w, h);
        t = new THREE.CanvasTexture(cv);
        t.colorSpace = linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
        t.anisotropy = 4;
        if (linear) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping; }
      }
    } catch (e) { t = null; }
    texCache[key] = t;
    return t;
  }
  // Micro-rugosidad cepillada (INOX / ALU) y acero laminado/galvanizado (STEEL / A53B) 100% offline
  const brushedRoughTex = canvasTex('metal_brushed', 128, 128, (g, w, h) => {
    g.fillStyle = '#c8c8c8'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y++) {
      const v = 182 + ((y * 37 + (y % 5) * 19) % 44);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(0, y, w, 1);
    }
  }, true);
  const rolledRoughTex = canvasTex('metal_rolled', 128, 128, (g, w, h) => {
    g.fillStyle = '#d4d4d4'; g.fillRect(0, 0, w, h);
    let seed = 1337;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    for (let i = 0; i < 600; i++) {
      const v = Math.floor(175 + rnd() * 58);
      g.fillStyle = `rgba(${v},${v},${v},0.35)`;
      g.fillRect(rnd() * w, rnd() * h, 4 + rnd() * 14, 2 + rnd() * 8);
    }
  }, true);

  // Ajuste PBR de los materiales base (sin cambiar colores)
  [[STEEL, 0.72, 0.36, 1.10, rolledRoughTex], [STEEL_DS, 0.72, 0.36, 1.10, rolledRoughTex],
   [INOX, 0.92, 0.24, 1.25, brushedRoughTex], [ALU, 0.86, 0.28, 1.18, brushedRoughTex],
   [ACT, 0.78, 0.30, 1.15, brushedRoughTex], [FRAME, 0.38, 0.48, 1.05, rolledRoughTex]]
    .forEach(([m, me, ro, envI, rMap]) => {
      m.metalness = me; m.roughness = ro; m.envMapIntensity = envI;
      if (rMap) m.roughnessMap = rMap;
    });
  // Carátula de manómetro: escala 270°, rango y unidad
  function dialTex(max, unit, val) {
    return canvasTex(`dial${max}${unit}${val}`, 256, 256, (g, w) => {
      const c = w / 2;
      g.fillStyle = '#f7f7f4'; g.beginPath(); g.arc(c, c, c - 2, 0, Math.PI * 2); g.fill();
      g.lineWidth = 6; g.strokeStyle = '#2a2d30'; g.stroke();
      const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25, R = c - 22;
      // franja roja final
      g.strokeStyle = '#c8302a'; g.lineWidth = 9; g.beginPath(); g.arc(c, c, R + 6, a0 + (a1 - a0) * 0.85, a1); g.stroke();
      g.strokeStyle = '#1c1f22';
      for (let i = 0; i <= max * 5; i++) {
        const a = a0 + (a1 - a0) * i / (max * 5), big = i % 5 === 0;
        g.lineWidth = big ? 3 : 1.4;
        g.beginPath(); g.moveTo(c + Math.cos(a) * R, c + Math.sin(a) * R);
        g.lineTo(c + Math.cos(a) * (R - (big ? 16 : 8)), c + Math.sin(a) * (R - (big ? 16 : 8))); g.stroke();
        if (big) {
          g.fillStyle = '#1c1f22'; g.font = 'bold 20px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
          g.fillText(String(i / 5), c + Math.cos(a) * (R - 32), c + Math.sin(a) * (R - 32));
        }
      }
      g.font = '15px sans-serif'; g.fillStyle = '#3a3f44'; g.fillText(unit, c, c + 46);
      g.font = 'bold 12px sans-serif'; g.fillText('Cl. 1.0', c, c + 66);
      const an = a0 + (a1 - a0) * (val / max);
      g.strokeStyle = '#111'; g.lineWidth = 5; g.lineCap = 'round';
      g.beginPath(); g.moveTo(c - Math.cos(an) * 14, c - Math.sin(an) * 14); g.lineTo(c + Math.cos(an) * (R - 10), c + Math.sin(an) * (R - 10)); g.stroke();
      g.fillStyle = '#111'; g.beginPath(); g.arc(c, c, 9, 0, Math.PI * 2); g.fill();
    });
  }
  // Pantalla LCD de transmisor / posicionador
  function lcdTex(tag, value, unit) {
    return canvasTex(`lcd${tag}${value}${unit}`, 256, 128, (g, w, h) => {
      g.fillStyle = '#2b2f33'; g.fillRect(0, 0, w, h);
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#b9d3a6'); gr.addColorStop(1, '#9fbd8c');
      g.fillStyle = gr; g.fillRect(10, 10, w - 20, h - 20);
      g.fillStyle = '#1d2a17'; g.textBaseline = 'middle';
      g.font = 'bold 16px monospace'; g.textAlign = 'left'; g.fillText(tag, 20, 26);
      g.font = 'bold 44px monospace'; g.textAlign = 'right'; g.fillText(value, w - 64, 72);
      g.font = 'bold 16px monospace'; g.textAlign = 'left'; g.fillText(unit, w - 58, 80);
      g.fillRect(20, h - 26, 60, 6); g.fillRect(86, h - 26, 30, 6);
    });
  }
  function facePlate(r, tex, fallback) {
    const mat = tex ? new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45, metalness: 0 }) : fallback;
    return new THREE.Mesh(new THREE.CircleGeometry(r, 32), mat);
  }
  function rectPlate(w, h, tex, fallback) {
    const mat = tex ? new THREE.MeshStandardMaterial({ map: tex, roughness: 0.3, metalness: 0, emissive: 0x111a0c, emissiveMap: tex, emissiveIntensity: 0.35 }) : fallback;
    return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  }
  DET.dialTex = dialTex; DET.lcdTex = lcdTex; DET.facePlate = facePlate; DET.rectPlate = rectPlate;

  const hexY = (s, h, mat) => new THREE.Mesh(new THREE.CylinderGeometry(s / Math.sqrt(3), s / Math.sqrt(3), h, 6), mat);
  const tube = (c, pts, r, mat) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], d = new V().subVectors(b, a), L = d.length();
      if (L < 1e-4) continue;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, L, 8), mat);
      m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(UP, d.normalize());
      c.add(m);
    }
  };

  /* --- Manómetro compacto con carátula (se usa en FRL, solenoides y equipos) --- */
  function miniGauge(c, x, y, z, r, nz) {
    // nz: +1 carátula hacia +Z, -1 hacia -Z
    c.add(at(cylZ(r, 0.012, STEEL), x, y, z));
    const f = facePlate(r * 0.86, dialTex(10, 'bar', 5.5), WHITE);
    f.position.set(x, y, z + nz * 0.0065); if (nz < 0) f.rotation.y = Math.PI; c.add(f);
  }

  /* --- FRL (filtro regulador con manómetro, vaso y purga) --- */
  function frlUnit(c, x, y, z, s = 1) {
    c.add(at(box(0.034 * s, 0.04 * s, 0.034 * s, ALU), x, y, z));
    c.add(at(cylY(0.011 * s, 0.018 * s, BLK), x, y + 0.029 * s, z));                       // perilla de regulación
    c.add(at(cylY(0.0145 * s, 0.006 * s, BLK), x, y - 0.023 * s, z));                      // aro del vaso
    c.add(at(cylY(0.012 * s, 0.036 * s, BOWL), x, y - 0.044 * s, z));                      // vaso transparente
    c.add(at(cylY(0.003 * s, 0.008 * s, BLK), x, y - 0.066 * s, z));                       // purga
    miniGauge(c, x, y + 0.004 * s, z + 0.023 * s, 0.0135 * s, 1);
    c.add(at(cylX(0.0055 * s, 0.012 * s, BRASS), x - 0.023 * s, y, z));                   // conexiones G1/4
    c.add(at(cylX(0.0055 * s, 0.012 * s, BRASS), x + 0.023 * s, y, z));
  }
  DET.frlUnit = frlUnit;

  /* --- Solenoide NAMUR 5/2 con bobina y conector DIN --- */
  function namurSolenoid(c, x, y, z) {
    c.add(at(box(0.036, 0.05, 0.016, ALU), x, y, z));                                      // cuerpo valvular NAMUR
    c.add(at(box(0.03, 0.034, 0.03, BLK), x, y + 0.004, z + 0.023));                       // bobina encapsulada
    c.add(at(box(0.026, 0.026, 0.017, BLK), x, y + 0.004, z + 0.046));                     // conector DIN 43650
    c.add(at(cylY(0.0045, 0.012, M(0x5b6168)), x, y - 0.019, z + 0.046));                  // prensacable
    c.add(at(cylX(0.004, 0.012, BRASS), x - 0.024, y - 0.014, z));                         // silenciadores de escape
    c.add(at(cylX(0.004, 0.012, BRASS), x + 0.024, y - 0.014, z));
  }

  /* --- Bridas ASME B16.5 Cl.150: cuerpo con cara realzada; los espárragos se agregan en la pasada final --- */
  B.flg = function (c, dn, x) {
    const f = cylX(FL[dn] / 2, 0.02, STEEL);
    f.position.set(x, 0, 0); f.userData.vflg = 1;
    c.add(f);
  };

  /* --- Válvula esférica bridada (tres piezas) con palanca o con base ISO 5211 --- */
  B.ball = function (c, dn, o = {}) {
    if (dn === 15 && !o.act) {
      // 16/12 (foto real): válvula esférica ½" 3 piezas roscada 1000 WOG tipo GENEBRE:
      // cuerpo negro de 3 piezas (extremos hexagonales + 2 bridas cuadradas + 4 bulones pasantes inox con tuercas)
      // y palanca metálica inox con funda azul GENEBRE de punta redondeada.
      const L = o.len || 0.060;
      const vBlk = BODY;
      const vBlu = M(0x1375cf, { metalness: 0.06, roughness: 0.34 });     // funda azul GENEBRE
      const hl = L / 2;
      // 1) Cuerpo 3 piezas negro: extremos hexagonales roscados + 2 bridas cuadradas + cuerpo central
      c.add(at(hexY(0.028, 0.015, vBlk).rotateZ(Math.PI / 2), -hl + 0.0075, 0, 0));
      c.add(at(hexY(0.028, 0.015, vBlk).rotateZ(Math.PI / 2),  hl - 0.0075, 0, 0));
      c.add(at(box(0.008, 0.042, 0.042, vBlk), -0.014, 0, 0));
      c.add(at(box(0.008, 0.042, 0.042, vBlk),  0.014, 0, 0));
      c.add(cylX(0.017, 0.022, vBlk));
      // 2) 4 bulones pasantes inox con cabezas/tuercas hexagonales en las 4 esquinas
      [[-0.016, -0.016], [-0.016, 0.016], [0.016, -0.016], [0.016, 0.016]].forEach(([by, bz]) => {
        c.add(at(cylX(0.0032, 0.044, INOX), 0, by, bz));
        c.add(at(hexY(0.009, 0.005, INOX).rotateZ(Math.PI / 2), -0.021, by, bz));
        c.add(at(hexY(0.009, 0.005, INOX).rotateZ(Math.PI / 2),  0.021, by, bz));
      });
      // 3) Cuello del vástago, tuerca inox y palanca GENEBRE (chapa inox + funda azul redondeada)
      c.add(at(cylY(0.0085, 0.012, vBlk), 0, 0.021, 0));
      c.add(at(hexY(0.014, 0.006, INOX), 0, 0.029, 0));
      c.add(at(cylY(0.005, 0.010, INOX), 0, 0.034, 0));
      const lv = new THREE.Group();
      lv.position.set(0, 0.034, 0);
      if (o.vert) lv.rotation.y = -Math.PI / 2;                           // en tomas verticales: palanca horizontal a lo largo del colector azul (como en foto)
      lv.add(at(cylY(0.010, 0.005, INOX), 0, 0, 0));                      // ojo de anclaje al vástago
      lv.add(at(hexY(0.011, 0.005, INOX), 0, 0.004, 0));                  // tuerca de fijación de palanca
      lv.add(at(box(0.046, 0.004, 0.018, INOX), 0.023, 0, 0));            // tramo metálico inox con traba
      lv.add(at(box(0.008, 0.010, 0.022, INOX), 0.022, -0.004, 0));       // oreja de bloqueo / tope
      // Funda vinílica azul GENEBRE con extremo redondeado
      lv.add(at(box(0.068, 0.009, 0.022, vBlu), 0.074, 0, 0));
      lv.add(at(cylY(0.011, 0.009, vBlu), 0.108, 0, 0));
      c.add(lv);
      return;
    }
    if (dn === 50 && !o.act) {
      // 16/12 (fotos reales): válvula esférica 2" CL150 RF bridada tipo VALBOL (cuerpo partido 2 piezas acero carbono
      // gris oscuro/negro asimétrico, pad ISO 5211 al frente +Z, palanca fundida gris con abrazadera y puño cilíndrico rojo VALBOL).
      const L = o.len || 0.178, f = FL[dn], hf = L / 2 - 0.0095;
      const vBlk = BODY;
      const mLev = M(0xa9afb5, { metalness: 0.58, roughness: 0.42 });     // palanca fundida gris VALBOL
      const mRed = M(0xa82424, { metalness: 0.04, roughness: 0.38 });     // puño cilíndrico rojo oscuro VALBOL
      // 1) Bridas integrales 2" CL150 RF negras (marcadas vflg=1 para boltPass)
      [-hf, hf].forEach(x => {
        const fl = at(cylX(f / 2, 0.019, vBlk), x, 0, 0);
        fl.userData.vflg = 1;
        c.add(fl);
      });
      // 2) Cuerpo asimétrico de 2 piezas: cámara de esfera a la izquierda (-X) + cuello troncocónico a la derecha (+X)
      const xBall = -L * 0.16;
      c.add(at(cylX(0.050, L * 0.44, vBlk), xBall, 0, 0));
      c.add(at(cylX(0.045, L * 0.44, vBlk, 0.034), L * 0.19, 0, 0));
      // Placa de características inox en la parte inferior del cuerpo
      c.add(at(box(0.026, 0.002, 0.020, INOX), xBall, -0.050, 0));
      // 3) Pad cuadrado ISO 5211 orientado al frente (+Z) con 4 alojamientos/tornillos + vástago inox
      c.add(at(box(0.062, 0.062, 0.018, vBlk), xBall, 0, 0.048));
      [[-0.021, -0.021], [-0.021, 0.021], [0.021, -0.021], [0.021, 0.021]].forEach(([bx, by]) => {
        c.add(at(cylZ(0.0042, 0.008, BLK), xBall + bx, by, 0.058));
      });
      c.add(at(cylZ(0.015, 0.014, vBlk), xBall, 0, 0.061));
      c.add(at(box(0.014, 0.014, 0.020, INOX), xBall, 0, 0.072));         // vástago cuadrado inox
      // 4) Palanca fundida gris VALBOL con cubo partido + perno de apriete + puño cilíndrico rojo oscuro hacia +X
      const zLv = 0.070;
      c.add(at(cylZ(0.021, 0.018, mLev), xBall, 0, zLv));                 // cubo abrazadera
      c.add(at(box(0.022, 0.024, 0.016, mLev), xBall - 0.020, 0, zLv));   // oreja partida izquierda
      c.add(at(cylY(0.0038, 0.032, ZINC), xBall - 0.024, 0, zLv));        // bulón vertical de apriete
      c.add(at(hexY(0.009, 0.005, ZINC), xBall - 0.024, -0.016, zLv));    // tuerca inferior
      // Brazo fundido gris con leve desvío hacia +X
      c.add(at(cylX(0.010, 0.132, mLev, 0.0095), xBall + 0.078, 0.002, zLv + 0.003));
      // Puño cilíndrico grueso rojo oscuro VALBOL con extremo redondeado
      c.add(at(cylX(0.0135, 0.132, mRed, 0.0125), xBall + 0.204, 0.002, zLv + 0.003));
      c.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.0125, 14, 10), mRed), xBall + 0.270, 0.002, zLv + 0.003));
      return;
    }
    // o.len: largo entre caras del PCF (corrección 13/12); sin PCF, largo de tabla
    const L = o.len ? (dn >= 25 ? o.len - 0.02 : o.len) : LEN[dn], f = FL[dn];
    if (dn >= 25) { B.flg(c, dn, -L / 2); B.flg(c, dn, L / 2); }
    c.add(cylX(f * 0.31, L * 0.86, BODY));                                                // tapas de extremo
    c.add(cylX(f * 0.40, L * 0.40, BODY));                                                // cuerpo central
    for (let i = 0; i < 4; i++) {                                                         // 4 bulones pasantes del cuerpo
      const a = i * Math.PI / 2 + Math.PI / 4;
      c.add(at(cylX(0.0035, L * 0.62, ZINC), 0, Math.sin(a) * f * 0.36, Math.cos(a) * f * 0.36));
    }
    c.add(at(cylY(f * 0.13, f * 0.22, BODY), 0, f * 0.47, 0));                            // cuello del vástago
    c.add(at(hexY(f * 0.17, 0.008, ZINC), 0, f * 0.59, 0));                               // tuerca prensaestopa
    c.add(at(cylY(0.0065, 0.03, INOX), 0, f * 0.63, 0));                                  // vástago
    if (!o.act) {
      const hl = 0.16 + dn / 550, yH = f * 0.65;
      c.add(at(hexY(0.017, 0.007, ZINC), 0, yH + 0.009, 0));
      if (o.down) {
        c.add(at(box(0.022, 0.005, hl, ZINC), 0, yH, hl * 0.42));
        c.add(at(box(0.026, 0.013, hl * 0.45, GRIP), 0, yH, hl * 0.42 + hl * 0.27));
      } else {
        c.add(at(box(hl, 0.005, 0.022, ZINC), hl * 0.42, yH, 0));
        c.add(at(box(hl * 0.45, 0.013, 0.026, GRIP), hl * 0.42 + hl * 0.27, yH, 0));
      }
    } else {
      c.add(at(box(f * 0.5, 0.008, f * 0.5, BODY), 0, f * 0.6, 0));                       // brida ISO 5211
    }
  };

  /* --- Actuador neumático rack & pinion + caja de finales + solenoide NAMUR + FRL --- */
  B.actuator = function (c, y) {
    const yc = y + 0.065;
    c.add(at(box(0.006, 0.05, 0.07, STEEL), -0.032, y + 0.0, 0));                         // soporte (bracket) ISO
    c.add(at(box(0.006, 0.05, 0.07, STEEL), 0.032, y + 0.0, 0));
    c.add(at(box(0.07, 0.006, 0.07, STEEL), 0, y + 0.022, 0));
    c.add(at(cylY(0.011, 0.04, INOX), 0, y + 0.004, 0));                                  // acople
    c.add(at(box(0.20, 0.085, 0.09, ALU), 0, yc, 0));                                     // cuerpo extruido
    c.add(at(box(0.15, 0.004, 0.002, BLK), 0, yc + 0.018, 0.046));                        // ranuras NAMUR
    c.add(at(box(0.15, 0.004, 0.002, BLK), 0, yc - 0.018, 0.046));
    [-1, 1].forEach(sx => {                                                               // tapas con 4 tornillos
      c.add(at(box(0.014, 0.094, 0.099, CAPB), sx * 0.107, yc, 0));
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2 + Math.PI / 4;
        c.add(at(cylX(0.0035, 0.006, INOX), sx * 0.115, yc + Math.sin(a) * 0.033, Math.cos(a) * 0.034));
      }
    });
    c.add(at(cylY(0.009, 0.02, INOX), 0, yc + 0.052, 0));                                 // eje piñón superior
    c.add(at(box(0.10, 0.055, 0.075, M(0x2b2f33, { roughness: 0.45 })), 0, yc + 0.088, 0)); // caja de finales de carrera
    c.add(at(cylY(0.022, 0.02, YLW), 0, yc + 0.125, 0));                                  // indicador de posición
    c.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.026, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), GLASS), 0, yc + 0.133, 0));
    c.add(at(box(0.024, 0.004, 0.006, M(0xb3262e)), 0, yc + 0.137, 0));
    c.add(at(cylX(0.005, 0.012, M(0x5b6168)), 0.056, yc + 0.088, 0));                      // prensacable
    namurSolenoid(c, 0.03, yc, 0.053);                                                    // solenoide montado en la cara NAMUR
    frlUnit(c, -0.07, yc - 0.01, 0.075, 0.9);                                             // FRL de la válvula
    tube(c, [new V(-0.049, yc - 0.01, 0.075), new V(-0.03, yc - 0.01, 0.075), new V(-0.03, yc - 0.01, 0.06), new V(0.006, yc - 0.014, 0.06)], 0.003, PU);
  };
  B.actball = function (c, dn, o = {}) { B.ball(c, dn, { act: 1, len: o.len }); B.actuator(c, FL[dn] * 0.65); };

  /* --- Válvula diafragma: bonete con bulones, volante con rayos e indicador; o actuador lineal neumático --- */
  B.diaph = function (c, dn, o = {}) {
    if (dn === 15 && !o.act) {
      // 15/12 (fotos reales PI-011): válvula a diafragma ½" VALAM ROSCADA (sin bridas), cuerpo negro compacto,
      // 4 tornillos allen traseros, volante negro lobulado ("VALAM abrir") hacia el frente (+Y local → +Z) y precinto azul.
      const L = o.len || 0.108, vBlk = BODY, vTag = M(0x1f73c7, { roughness: 0.45 });
      const hl = L / 2;
      // Extremos roscados hexagonales ½" (sin bridas)
      c.add(at(hexY(0.028, 0.020, vBlk).rotateZ(Math.PI / 2), -hl + 0.010, 0, 0));
      c.add(at(hexY(0.028, 0.020, vBlk).rotateZ(Math.PI / 2),  hl - 0.010, 0, 0));
      c.add(cylX(0.013, Math.max(0.04, L - 0.036), vBlk));
      // Cuerpo negro compacto + tapa trasera con 4 bulones allen
      c.add(at(box(0.056, 0.044, 0.048, vBlk), 0, 0, 0));
      [[-0.018, -0.015], [-0.018, 0.015], [0.018, -0.015], [0.018, 0.015]].forEach(([bx, bz]) => {
        c.add(at(cylY(0.0045, 0.006, BLK), bx, -0.024, bz));
      });
      // Cuello y volante negro lobulado de 4 lóbulos hacia el frente (+Y local)
      c.add(at(cylY(0.013, 0.016, vBlk), 0, 0.028, 0));
      const yW = 0.040;
      c.add(at(cylY(0.020, 0.012, vBlk), 0, yW, 0));
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2 + Math.PI / 4;
        c.add(at(cylY(0.0105, 0.012, vBlk), Math.cos(a) * 0.017, yW, Math.sin(a) * 0.017));
      }
      // Precinto/etiqueta azul VALAM al costado
      const tg = box(0.012, 0.002, 0.030, vTag);
      tg.position.set(-0.026, 0.018, 0.030);
      tg.rotation.y = -0.35;
      c.add(tg);
      return;
    }
    if (dn === 80 && !o.act) {
      // 15/12 (pedido del usuario): válvulas manuales de diafragma 3" en ambos skids — misma representación
      // gráfica VALAM negra (bonete nervado, indicador amarillo, volante 3 rayos y precinto azul) que la
      // válvula de 3" de la salida de soda diluida, girada 90° (+Z) para quedar igual al volante de la mariposa.
      const L = o.len || 0.312, f = FL[dn], od = OD[dn], hf = L / 2 - 0.011;
      const vBlk = BODY;
      const vYlw = M(0xe6b817, { roughness: 0.36, metalness: 0.08 });
      const vGsk = M(0x23262a, { roughness: 0.85, metalness: 0.02 });
      const vg = new THREE.Group();
      vg.rotation.x = Math.PI / 2;   // +Y local → +Z (mismo lado que el volante rojo de la mariposa 3")
      [-hf, hf].forEach(x => {
        const fl = at(cylX(f / 2, 0.022, vBlk), x, 0, 0);
        fl.userData.vflg = 1;
        vg.add(fl);
      });
      vg.add(cylX(od * 0.56, Math.max(0.06, L - 0.044), vBlk));
      vg.add(at(box(0.145, 0.068, 0.130, vBlk), 0, 0.036, 0));
      vg.add(at(box(0.168, 0.016, 0.158, vBlk), 0, 0.072, 0));
      vg.add(at(box(0.172, 0.008, 0.162, vGsk), 0, 0.084, 0));
      vg.add(at(box(0.166, 0.018, 0.156, vBlk), 0, 0.097, 0));
      [[-0.064, -0.058], [-0.064, 0.058], [0.064, -0.058], [0.064, 0.058]].forEach(([bx, bz]) => {
        vg.add(at(cylY(0.008, 0.048, BLK), bx, 0.096, bz));
      });
      vg.add(at(cylY(0.066, 0.052, vBlk, 0.046), 0, 0.132, 0));
      for (let k = 0; k < 6; k++) {
        const ang = (k / 6) * Math.PI * 2;
        const rib = box(0.016, 0.048, 0.118, vBlk);
        rib.position.set(0, 0.128, 0);
        rib.rotation.y = ang;
        vg.add(rib);
      }
      vg.add(at(cylY(0.031, 0.054, vYlw), 0, 0.184, 0));
      vg.add(at(cylY(0.034, 0.060, vBlk), 0, 0.240, 0));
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
      blueTag(vg, 0.095, yW - 0.025, 0.085);
      c.add(vg);
      return;
    }
    if (dn === 40 && !o.act) {
      // 15/12 (fotos reales del usuario): todas las válvulas manuales a diafragma 1½" en ambos skids —
      // VALAM negra brillante con bridas 1½" negras, brida de diafragma abulonada con goma intermedia,
      // bonete compacto, anillo indicador amarillo, maza cilíndrica negra, volante macizo de 8 lóbulos
      // con cúpula y dos ranuras, y precinto azul VALAM con tarjeta. Mismas cotas del PCF.
      const L = o.len || 0.202, f = FL[dn], od = OD[dn], hf = L / 2 - 0.01;
      const vBlk = BODY;
      const vYlw = M(0xe6b817, { roughness: 0.36, metalness: 0.08 });
      const vGsk = M(0x23262a, { roughness: 0.85, metalness: 0.02 });
      [-hf, hf].forEach(x => {
        const fl = at(cylX(f / 2, 0.019, vBlk), x, 0, 0);
        fl.userData.vflg = 1;
        c.add(fl);
      });
      c.add(cylX(od * 0.56, Math.max(0.05, L - 0.038), vBlk));
      // Cuerpo puente + brida de diafragma con goma intermedia y 4 bulones negros
      c.add(at(box(0.092, 0.044, 0.082, vBlk), 0, 0.024, 0));
      c.add(at(box(0.108, 0.012, 0.098, vBlk), 0, 0.048, 0));
      c.add(at(box(0.111, 0.006, 0.101, vGsk), 0, 0.056, 0));
      c.add(at(box(0.106, 0.013, 0.096, vBlk), 0, 0.065, 0));
      [[-0.040, -0.036], [-0.040, 0.036], [0.040, -0.036], [0.040, 0.036]].forEach(([bx, bz]) => {
        c.add(at(cylY(0.0055, 0.036, BLK), bx, 0.064, bz));
      });
      // Bonete compacto con nervaduras + anillo indicador amarillo
      c.add(at(cylY(0.042, 0.038, vBlk, 0.028), 0, 0.089, 0));
      for (let k = 0; k < 4; k++) {
        const rib = box(0.011, 0.034, 0.076, vBlk);
        rib.position.set(0, 0.086, 0);
        rib.rotation.y = (k / 4) * Math.PI;
        c.add(rib);
      }
      c.add(at(cylY(0.020, 0.014, vYlw), 0, 0.115, 0));
      // Maza cilíndrica negra + volante macizo VALAM de 8 lóbulos con domo y 2 ranuras
      c.add(at(cylY(0.023, 0.042, vBlk), 0, 0.143, 0));
      const yW = 0.174, rW = 0.062;
      c.add(at(lobedKnob(rW, 0.026, vBlk), 0, yW, 0));
      const dome = new THREE.Mesh(new THREE.SphereGeometry(rW * 0.72, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.42), vBlk);
      c.add(at(dome, 0, yW + 0.002, 0));
      // Dos ranuras radiales de agarre en la cara del volante (como en la foto)
      [-1, 1].forEach(sg2 => {
        c.add(at(box(0.022, 0.006, 0.008, vGsk), sg2 * 0.032, yW + 0.024, 0));
      });
      // Precinto azul VALAM en el cuello amarillo
      blueTag(c, 0.018, 0.114, 0.034);
      return;
    }
    const L = o.len ? o.len - 0.02 : LEN[dn] * 1.08, f = FL[dn];
    B.flg(c, dn, -L / 2); B.flg(c, dn, L / 2);
    c.add(at(box(L * 0.76, f * 0.48, f * 0.58, BODY), 0, 0, 0));                         // cuerpo
    c.add(at(box(L * 0.58, f * 0.06, f * 0.74, BODY), 0, f * 0.26, 0));                  // brida del cuerpo
    c.add(at(box(L * 0.55, f * 0.16, f * 0.68, BODY), 0, f * 0.37, 0));                  // bonete
    [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(([sx, sz]) => {                          // 4 bulones del bonete
      c.add(at(cylY(0.0035, f * 0.26, ZINC), sx * L * 0.24, f * 0.32, sz * f * 0.3));
      c.add(at(hexY(0.011, 0.005, ZINC), sx * L * 0.24, f * 0.455, sz * f * 0.3));
    });
    const yT = f * 0.45;
    if (o.act) {
      c.add(at(cylY(0.014, 0.05, INOX), 0, yT + 0.025, 0));                               // vástago / yugo
      c.add(at(cylY(0.072, 0.034, BODY), 0, yT + 0.065, 0));                              // caja de membrana inferior (negra, foto 0914)
      c.add(at(cylY(0.077, 0.008, BODY), 0, yT + 0.085, 0));                              // brida de la caja
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4;
        c.add(at(cylY(0.0028, 0.016, ZINC), Math.cos(a) * 0.072, yT + 0.085, Math.sin(a) * 0.072));
      }
      c.add(at(cylY(0.072, 0.03, BODY, 0.055), 0, yT + 0.104, 0));                         // tapa superior
      // caja superior negra con chapa Valam "doble acción ES 54" (foto 0914)
      c.add(at(box(0.10, 0.06, 0.07, BODY), 0, yT + 0.149, 0));
      c.add(at(box(0.082, 0.044, 0.002, F14.plate), 0, yT + 0.149, 0.0355));
      c.add(at(box(0.082, 0.044, 0.002, F14.plate), 0, yT + 0.149, -0.0355));
      blueTag(c, 0.05, yT + 0.03, 0.05);
      namurSolenoid(c, 0.0, yT + 0.065, 0.08);                                             // solenoide sobre soporte
      c.add(at(box(0.04, 0.004, 0.012, STEEL), 0, yT + 0.035, 0.07));
      frlUnit(c, -0.075, yT + 0.03, 0.06, 0.9);
      tube(c, [new V(-0.054, yT + 0.03, 0.06), new V(-0.02, yT + 0.03, 0.06), new V(-0.02, yT + 0.05, 0.08), new V(-0.018, yT + 0.065, 0.08)], 0.003, PU);
      tube(c, [new V(0.018, yT + 0.065, 0.08), new V(0.04, yT + 0.065, 0.08), new V(0.04, yT + 0.075, 0.04), new V(0.04, yT + 0.075, 0.0)], 0.003, PU);
    } else {
      c.add(at(cylY(f * 0.2, f * 0.12, BODY, f * 0.15), 0, yT + f * 0.06, 0));            // cúpula del bonete
      c.add(at(cylY(0.008, 0.07, INOX), 0, yT + 0.05, 0));                                 // husillo
      const rW = Math.max(0.048, f * 0.41), yW = yT + 0.07;
      // 14/12 (fotos 0899/0914): volante Valam negro macizo con lóbulos, en vez de aro con rayos
      c.add(at(lobedKnob(rW * 1.02, 0.03, WHEEL), 0, yW, 0));
      c.add(at(cylY(0.022, 0.03, WHEEL), 0, yW - 0.022, 0));                              // buje del volante
      c.add(at(hexY(0.014, 0.008, ZINC), 0, yW + 0.022, 0));                               // tuerca del volante
      blueTag(c, rW * 0.5, yT + 0.02, f * 0.36);                                           // precinto azul Valam
    }
  };

  /* --- Válvula de retención VALAM (fotos reales 15/12/2026): cuerpo negro bipartido con brida central abulonada, cono de salida y precinto azul --- */
  B.check = function (c, dn, o = {}) {
    const f = FL[dn], od = OD[dn];
    const rC = f * 0.56;                                                                 // brida central bipartida (> brida de línea, sin interferir con B165)
    if (o.len && o.len < 0.1) {                                                          // versión compacta entre bridas (ej. L=80 mm en PCF)
      const tC = o.len * 0.20, tG = 0.006, xM = -o.len * 0.08;
      c.add(at(cylX(od * 0.70, o.len * 0.96, BODY), 0, 0, 0));
      c.add(at(cylX(rC, tC, BODY), xM - (tC + tG) / 2, 0, 0));
      c.add(at(cylX(rC * 1.01, tG, GASK), xM, 0, 0));
      c.add(at(cylX(rC, tC, BODY), xM + (tC + tG) / 2, 0, 0));
      const nB = dn >= 80 ? 6 : 4, rb = rC * 0.80, bR = dn >= 80 ? 0.008 : 0.006;
      for (let i = 0; i < nB; i++) {
        const a = (i + 0.5) * Math.PI * 2 / nB;
        c.add(at(cylX(bR, 2 * tC + tG + 0.022, BLK), xM, Math.sin(a) * rb, Math.cos(a) * rb));
      }
      const lCone = Math.max(0.02, o.len / 2 - (xM + tC + tG / 2));
      c.add(at(cylX(f * 0.42, lCone, BODY, od * 0.72), xM + tC + tG / 2 + lCone / 2, 0, 0));
      blueTag(c, xM, -rC - 0.02, 0);
      return;
    }
    const L = o.len || 0.178;
    const hf = L / 2 - 0.01;
    // Bridas extremas negras (mismo OD B16.5 para que boltPass() coloque los espárragos automáticamente)
    [-hf, hf].forEach(x => {
      const fl = at(cylX(f / 2, 0.02, BODY), x, 0, 0);
      fl.userData.vflg = 1;
      c.add(fl);
    });
    // Brida central bipartida con goma del diafragma y bulonería perimetral negra
    const xM = -L * 0.08, tC = dn >= 80 ? 0.022 : 0.016, tG = 0.007;
    const xIn0 = -hf + 0.01, xMidL = xM - tC - tG / 2, xMidR = xM + tC + tG / 2, xOut1 = hf - 0.01;
    const lIn = Math.max(0.015, xMidL - xIn0);
    c.add(at(cylX(od * 0.74, lIn, BODY), xIn0 + lIn / 2, 0, 0));
    c.add(at(cylX(rC, tC, BODY), xM - (tC + tG) / 2, 0, 0));
    c.add(at(cylX(rC * 1.01, tG, GASK), xM, 0, 0));
    c.add(at(cylX(rC, tC, BODY), xM + (tC + tG) / 2, 0, 0));
    const nB = dn >= 80 ? 6 : 4, rb = rC * 0.80, bR = dn >= 80 ? 0.0085 : 0.0065, bL = 2 * tC + tG + 0.030;
    for (let i = 0; i < nB; i++) {
      const a = (i + 0.5) * Math.PI * 2 / nB;
      const py = Math.sin(a) * rb, pz = Math.cos(a) * rb;
      c.add(at(cylX(bR, bL, BLK), xM, py, pz));
      [-1, 1].forEach(sg2 => {
        const nut = new THREE.Mesh(new THREE.CylinderGeometry(bR * 1.65, bR * 1.65, bR * 1.4, 6), BLK);
        nut.rotation.z = -Math.PI / 2;
        c.add(at(nut, xM + sg2 * (tC + tG / 2 + bR * 0.7), py, pz));
      });
    }
    // Cuerpo cónico de salida (de la brida central hacia la brida de salida)
    const lCone = Math.max(0.02, xOut1 - xMidR);
    c.add(at(cylX(f * 0.43, lCone, BODY, od * 0.74), xMidR + lCone / 2, 0, 0));
    // Precinto azul VALAM colgando debajo de la brida central
    blueTag(c, xM, -rC - 0.02, 0);
  };

  /* --- Válvula reguladora 2" SAMSON 3241 CF8M + actuador 3277 + posicionador 3730 + FRL (3 fotos reales 16/12/2026) --- */
  B.globe = function (c, dn, o = {}) {
    const L = o.len || 0.254, f = FL[dn], hf = L / 2 - 0.0095;
    const mCF8M = M(0xb4bac0, { metalness: 0.72, roughness: 0.36 });     // acero inox fundido CF8M
    const mBeig = M(0xb8a58b, { metalness: 0.12, roughness: 0.44 });     // beige SAMSON característico
    const mBlk  = M(0x1e2126, { metalness: 0.12, roughness: 0.46 });     // bloque negro, prensacables y regulador
    const mYlw  = M(0xe8be1a, { metalness: 0.06, roughness: 0.38 });     // etiqueta advertencia + tapón amarillo
    const mClr  = M(0xdce8f0, { metalness: 0.05, roughness: 0.08, transparent: true, opacity: 0.42 }); // vaso transparente

    // 1) Cuerpo globo fundido inox CF8M con bridas integrales 2" CL150 RF y cuello inferior
    [-hf, hf].forEach(x => {
      const fl = at(cylX(f / 2, 0.019, mCF8M), x, 0, 0);
      fl.userData.vflg = 1;
      c.add(fl);
    });
    c.add(cylX(0.044, L * 0.82, mCF8M));
    c.add(new THREE.Mesh(new THREE.SphereGeometry(0.066, 22, 16), mCF8M));
    c.add(at(cylY(0.032, 0.048, mCF8M, 0.038), 0, -0.064, 0));           // bulbo inferior del cuerpo globo
    // Brida cuadrada del bonete con 4 tuercas inox
    c.add(at(box(0.112, 0.022, 0.104, mCF8M), 0, 0.072, 0));
    [[-0.040, -0.036], [-0.040, 0.036], [0.040, -0.036], [0.040, 0.036]].forEach(([bx, bz]) => {
      c.add(at(hexY(0.018, 0.012, INOX), bx, 0.089, bz));
    });

    // 2) Yugo abierto inox CF8M de 2 columnas planas + vástago visible con acople partido + placa SAMSON + triángulo amarillo
    [-0.044, 0.044].forEach(x => c.add(at(box(0.018, 0.148, 0.042, mCF8M), x, 0.156, 0)));
    c.add(at(box(0.106, 0.026, 0.054, mCF8M), 0, 0.236, 0));             // puente superior del yugo
    c.add(at(box(0.064, 0.020, 0.002, mBlk), 0, 0.236, 0.028));          // placa negra SAMSON 3241
    c.add(at(box(0.020, 0.020, 0.002, mYlw), 0.038, 0.204, 0.022));      // triángulo amarillo advertencia
    c.add(at(cylY(0.007, 0.148, INOX), 0, 0.156, 0));                    // vástago inox
    c.add(at(hexY(0.018, 0.022, INOX), 0, 0.120, 0));                    // tuerca prensaestopa / acople inferior
    c.add(at(box(0.036, 0.026, 0.024, mCF8M), 0, 0.156, 0));             // bloque acople partido del vástago

    // 3) Actuador neumático SAMSON 3277 beige: caja inferior + brida circular con 8 bulones + domo nervado superior
    c.add(at(box(0.146, 0.090, 0.114, mBeig), 0, 0.296, -0.004));
    c.add(at(box(0.132, 0.078, 0.012, mBlk), 0, 0.296, -0.064));         // tapa trasera negra
    c.add(at(cylY(0.068, 0.024, mYlw), 0, 0.348, -0.004));               // banda amarilla visible bajo la brida
    c.add(at(cylY(0.088, 0.018, mBeig), 0, 0.362, -0.004));              // brida circular del diafragma
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      c.add(at(hexY(0.010, 0.014, INOX), Math.cos(a) * 0.078, 0.365, -0.004 + Math.sin(a) * 0.078));
    }
    c.add(at(cylY(0.072, 0.036, mBeig, 0.066), 0, 0.388, -0.004));       // domo superior beige
    [0, Math.PI / 2].forEach(a => {
      const rib = box(0.016, 0.042, 0.142, mBeig);
      rib.position.set(0, 0.388, -0.004);
      rib.rotation.y = a;
      c.add(rib);
    });

    // 4) Posicionador SAMSON 3730-0 beige montado al FRENTE (+Z) con logo redondo negro y 2 prensacables M20 a la izquierda (-X)
    c.add(at(box(0.174, 0.092, 0.068, mBeig), -0.012, 0.302, 0.068));
    c.add(at(cylZ(0.015, 0.003, mBlk), 0.036, 0.284, 0.103));            // insignia redonda negra SAMSON
    // 2 prensacables M20 hexagonales negros en el lateral izquierdo (-X, Foto 2)
    [0.322, 0.282].forEach(gy => {
      c.add(at(hexY(0.024, 0.018, mBlk).rotateZ(Math.PI / 2), -0.106, gy, 0.068));
    });

    // 5) Bloque lateral derecho (+X) con 2 manómetros inox apilados mirando al frente (+Z, Foto 3)
    c.add(at(box(0.042, 0.088, 0.048, mBlk), 0.096, 0.300, 0.032));
    [0.326, 0.272].forEach(my => {
      c.add(at(cylZ(0.023, 0.024, INOX), 0.132, my, 0.042));
      const fc = facePlate(0.020, dialTex(6, 'bar', 3.5), WHITE);
      fc.position.set(0.132, my, 0.0545);
      c.add(fc);
    });

    // 6) Filtro regulador compacto SAMSON a la derecha (+X) con vaso transparente, manómetro superior y tapón amarillo (Fotos 1 y 3)
    c.add(at(cylX(0.008, 0.032, INOX), 0.158, 0.312, 0.032));            // conexión entre bloque y FRL
    c.add(at(box(0.042, 0.034, 0.042, mCF8M), 0.190, 0.318, 0.032));     // cabezal aluminio gris 'N'
    c.add(at(cylX(0.013, 0.008, mYlw), 0.213, 0.318, 0.032));            // tapón amarillo lateral
    c.add(at(box(0.042, 0.048, 0.042, mBlk), 0.190, 0.278, 0.032));      // cuerpo regulador negro
    c.add(at(cylZ(0.018, 0.036, mBlk), 0.190, 0.278, 0.068));            // perilla horizontal frontal negra
    c.add(at(cylZ(0.022, 0.020, mBlk), 0.190, 0.322, 0.062));            // 3er manómetro del FRL
    const fc3 = facePlate(0.019, dialTex(10, 'bar', 4.5), WHITE);
    fc3.position.set(0.190, 0.322, 0.0725);
    c.add(fc3);
    // Vaso filtrante transparente inferior con elemento interno oscuro y purga
    c.add(at(cylY(0.020, 0.092, mClr), 0.190, 0.204, 0.032));
    c.add(at(cylY(0.010, 0.064, mBlk), 0.190, 0.212, 0.032));
    c.add(at(cylY(0.006, 0.014, mClr), 0.190, 0.152, 0.032));
  };

  /* --- Válvula mariposa wafer + rack & pinion --- */
  B.butterfly = function (c, dn, o = {}) {
    if (o.len) c.add(cylX(FL[dn] * 0.34, o.len, F14.wafer));                            // wafer gris (foto 0918): va entre las bridas de la cañería
    else { c.add(cylX(FL[dn] * 0.49, 0.055, F14.wafer)); B.flg(c, dn, -0.045); B.flg(c, dn, 0.045); }
    // 14/12 (foto 0918): reductor manual con volante rojo de 5 rayos al frente, debajo del actuador
    {
      const yG = FL[dn] * 0.5 + 0.07, rW = 0.14;
      const zs = 1;                                                                       // 14/12 (usuario): volante del mismo lado que los demás volantes y manómetros
      c.add(at(box(0.09, 0.07, 0.07, M(0x3a3f45, { metalness: 0.3, roughness: 0.5 })), 0, yG, zs * 0.045));
      c.add(at(cylZ(0.012, 0.06, INOX), 0, yG, zs * 0.11));
      const w = new THREE.Mesh(new THREE.TorusGeometry(rW, 0.011, 10, 40), F14.red); c.add(at(w, 0, yG, zs * 0.14));
      c.add(at(cylZ(0.024, 0.03, F14.red), 0, yG, zs * 0.14));
      for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5 + Math.PI / 2, sp = box(rW, 0.016, 0.01, F14.red); sp.rotation.z = a; sp.position.set(Math.cos(a) * rW / 2, yG + Math.sin(a) * rW / 2, zs * 0.14); c.add(sp); }
      c.add(at(hexY(0.02, 0.01, ZINC), 0, yG, zs * 0.158).rotateX(Math.PI / 2));
    }
    c.add(at(cylY(0.02, 0.12, BODY), 0, FL[dn] * 0.5 + 0.05, 0));
    c.add(at(box(0.06, 0.008, 0.06, BODY), 0, FL[dn] * 0.5 + 0.11, 0));
    B.actuator(c, FL[dn] * 0.5 + 0.10);
  };

  /* --- Caudalímetro vortex E+H Prowirl D 200 1½" wafer (4 vistas reales 16/12/2026) --- */
  B.vortex = function (c, dn, o = {}) {
    const L = o.len || 0.068;
    const mCast = M(0xb4bac0, { metalness: 0.72, roughness: 0.36 });     // acero inox fundido CF3M (wafer + cuello)
    const mBlue = M(0x1f87cc, { metalness: 0.16, roughness: 0.36 });     // azul Endress+Hauser
    const mWht  = M(0xe3e4e0, { metalness: 0.04, roughness: 0.42 });     // tapas roscadas gris/blanco E+H
    const mStud = M(0x363a40, { metalness: 0.65, roughness: 0.48 });     // espárragos pasantes oscuros wafer
    const mDark = M(0x343a42, { metalness: 0.08, roughness: 0.52 });     // fondo visor + placa E+H trasera
    const mLcd  = M(0x93a89a, { metalness: 0.0, roughness: 0.35 });      // pantalla LCD verdosa grisácea

    // 1) Cuerpo wafer inox CF3M (octogonal central + aros mecanizados + 4 espárragos pasantes oscuros con tuercas)
    c.add(new THREE.Mesh(new THREE.CylinderGeometry(0.041, 0.041, L * 0.62, 8), mCast).rotateZ(Math.PI / 2));
    c.add(cylX(0.039, L, INOX));
    [-L / 2 + 0.004, L / 2 - 0.004].forEach(x => c.add(at(cylX(0.043, 0.007, INOX), x, 0, 0)));
    const studL = L + 0.086, rBC = (FL[dn] || 0.127) * 0.385;
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4, sy = Math.sin(a) * rBC, sz = Math.cos(a) * rBC;
      c.add(at(cylX(0.0062, studL, mStud), 0, sy, sz));
      [-L / 2 - 0.028, L / 2 + 0.028].forEach(nx => {
        c.add(at(hexY(0.020, 0.011, mStud).rotateZ(Math.PI / 2), nx, sy, sz));
      });
    }

    // 2) Cuello térmico fundido inox CF3M troncocónico/nervado + 2 allen inferiores + collarín mecanizado superior
    c.add(at(box(0.048, 0.018, 0.036, mCast), 0, 0.046, 0));
    [-0.014, 0.014].forEach(x => c.add(at(cylY(0.0045, 0.008, mStud), x, 0.058, 0.014)));
    c.add(at(box(0.056, 0.104, 0.024, mCast), 0, 0.106, 0));
    [-0.024, 0.024].forEach(x => c.add(at(box(0.010, 0.104, 0.034, mCast), x, 0.106, 0)));
    c.add(at(cylY(0.032, 0.014, INOX), 0, 0.165, 0));

    // 3) Cuello azul inferior con QR frontal y placa trasera negra
    c.add(at(cylY(0.035, 0.046, mBlue, 0.040), 0, 0.194, 0));
    c.add(at(box(0.016, 0.016, 0.002, BLK), 0.010, 0.193, 0.0375));      // QR frontal
    c.add(at(box(0.011, 0.011, 0.0025, WHITE), 0.010, 0.193, 0.0378));
    c.add(at(cylY(0.037, 0.018, mDark), 0, 0.186, 0));                   // banda placa características cuello

    // 4) Cuerpo cilíndrico horizontal azul E+H (eje X) + placa Endress+Hauser oscura en la cara trasera (-Z)
    const yBar = 0.256, zBar = -0.006;
    c.add(at(cylX(0.060, 0.106, mBlue), 0.018, yBar, zBar));
    c.add(at(box(0.064, 0.072, 0.004, mDark), 0.020, yBar + 0.006, zBar - 0.059)); // placa trasera E+H

    // 5) Tapa lateral derecha (+X) gris/blanca nervada con aro exterior rebajado (Foto 2)
    c.add(at(cylX(0.062, 0.038, mWht), 0.088, yBar, zBar));
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6;
      const rib = box(0.028, 0.0055, 0.0055, mWht);
      rib.position.set(0.085, yBar + Math.sin(a) * 0.062, zBar + Math.cos(a) * 0.062);
      rib.rotation.x = -a;
      c.add(rib);
    }
    const rRim = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.007, 10, 28), mWht);
    rRim.rotation.y = Math.PI / 2;
    c.add(at(rRim, 0.107, yBar, zBar));

    // 6) Cara lateral izquierda (-X): 2 entradas M20 con tapones hexagonales inox + centro negro, 2 tapones chicos y borne tierra (Foto 3)
    [[-0.038, 0.044, -0.028], [-0.038, 0.034, 0.020]].forEach(([bx, dy, dz]) => {
      c.add(at(cylX(0.018, 0.022, mBlue), bx, yBar + dy, zBar + dz));
      c.add(at(hexY(0.030, 0.024, INOX).rotateZ(Math.PI / 2), bx - 0.020, yBar + dy, zBar + dz));
      c.add(at(cylX(0.011, 0.004, BLK), bx - 0.032, yBar + dy, zBar + dz));
    });
    // Tapones inox inferiores + borne puesta a tierra lado izquierdo
    c.add(at(hexY(0.015, 0.012, INOX).rotateZ(Math.PI / 2), -0.040, yBar - 0.022, zBar + 0.010));
    c.add(at(hexY(0.018, 0.014, INOX).rotateZ(Math.PI / 2), -0.042, yBar - 0.012, zBar + 0.044));
    c.add(at(box(0.008, 0.016, 0.010, INOX), -0.039, yBar - 0.044, zBar - 0.018));

    // 7) Cabezal de display frontal (+Z) inclinado ~30° hacia arriba con tapa blanca nervada, LCD verdoso y botones -, +, E (Fotos 2, 3 y 4)
    const disp = new THREE.Group();
    disp.position.set(0.002, yBar + 0.022, zBar + 0.038);
    disp.rotation.x = -0.50;
    disp.add(at(cylZ(0.058, 0.038, mBlue), 0, 0, -0.008));               // cuello azul del visor
    disp.add(at(cylZ(0.064, 0.040, mWht), 0, 0, 0.026));                 // tapa roscada blanca/gris nervada
    for (let i = 0; i < 14; i++) {
      const a = i * Math.PI / 7;
      const rib = box(0.0055, 0.0055, 0.032, mWht);
      rib.position.set(Math.cos(a) * 0.064, Math.sin(a) * 0.064, 0.024);
      rib.rotation.z = a;
      disp.add(rib);
    }
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.0085, 10, 32), mWht);
    rim.position.z = 0.046;
    disp.add(rim);
    // Traba con tornillo allen inferior derecha de la tapa del visor
    disp.add(at(box(0.014, 0.014, 0.014, mBlue), 0.054, -0.044, 0.008));
    disp.add(at(cylZ(0.005, 0.012, INOX), 0.054, -0.044, 0.016));
    // Fondo pizarra oscuro, LCD verdoso y 3 botones capacitivos (-, +, E)
    disp.add(at(cylZ(0.051, 0.004, mDark), 0, 0, 0.043));
    disp.add(at(box(0.068, 0.026, 0.002, mLcd), 0, 0.012, 0.0455));
    const lcd = rectPlate(0.064, 0.024, lcdTex('FT', '2.85', 'm3/h'), WHITE);
    lcd.position.set(0, 0.012, 0.0468);
    disp.add(lcd);
    [-0.020, 0, 0.020].forEach(bx => {
      disp.add(at(box(0.015, 0.013, 0.002, M(0x636a73, { roughness: 0.45 })), bx, -0.016, 0.046));
    });
    const gl = new THREE.Mesh(new THREE.CircleGeometry(0.052, 32), GLASS);
    gl.position.z = 0.049;
    disp.add(gl);
    c.add(disp);
  };

  /* --- Manómetro con sello, amortiguador, carátula y visor --- */
  B.gauge = function (c) {
    c.add(at(cylY(0.011, 0.11, STEEL), 0, 0.075, 0));
    c.add(at(box(0.048, 0.038, 0.038, BODY), 0, 0.125, 0));
    c.add(at(cylY(0.044, 0.014, F14.seal), 0, 0.158, 0));                                   // sello de diafragma: aro negro + tapa inox (foto 0916)
    c.add(at(cylY(0.044, 0.014, INOX), 0, 0.172, 0));
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; c.add(at(hexY(0.009, 0.005, ZINC), Math.cos(a) * 0.034, 0.181, Math.sin(a) * 0.034)); }
    c.add(at(cylY(0.011, 0.11, STEEL), 0, 0.235, 0));
    c.add(at(hexY(0.02, 0.012, INOX), 0, 0.29, 0));
    c.add(at(cylZ(0.055, 0.03, INOX), 0, 0.345, 0));                                        // caja
    const bz = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.004, 8, 32), INOX); c.add(at(bz, 0, 0.345, 0.015));
    const f = facePlate(0.048, dialTex(10, 'kg/cm²', 3.2), WHITE); f.position.set(0, 0.345, 0.0152); c.add(f);
    const gl = new THREE.Mesh(new THREE.CircleGeometry(0.05, 32), GLASS); gl.position.set(0, 0.345, 0.017); c.add(gl);
    c.add(at(cylY(0.016, 0.048, STEEL), 0, 0.20, 0));
  };

  /* --- FRL de la línea de aire: MICRO FR QBM1 (0.103.002.332) + adaptadores ABAC inox (foto real 15/12/2026) --- */
  B.frl = function (c) {
    const mBody = M(0xd8d7d0, { metalness: 0.04, roughness: 0.45 });     // cuerpo y carcasa protectora gris claro
    const mThd  = M(0xc4c3bc, { metalness: 0.08, roughness: 0.50 });     // cuello roscado gris bajo perilla
    const mRec  = M(0x363a40, { metalness: 0.10, roughness: 0.55 });     // aro / cuello oscuro entre cuerpo y vaso
    const mKnob = M(0x1b1e22, { metalness: 0.12, roughness: 0.45 });     // perilla superior negra y purga inferior
    const mBlue = M(0x2f8ee5, { metalness: 0.05, roughness: 0.35 });     // traba deslizante azul MICRO
    const mBowl = M(0x1f252c, { metalness: 0.05, roughness: 0.18, transparent: true, opacity: 0.74 }); // vaso oscuro

    // 1) Bloque cabezal rectangular gris claro con marco frontal para manómetro
    c.add(at(box(0.052, 0.050, 0.048, mBody), 0, 0, 0));
    c.add(at(box(0.007, 0.048, 0.008, mBody), -0.0225, 0, 0.023));
    c.add(at(box(0.007, 0.048, 0.008, mBody),  0.0225, 0, 0.023));
    c.add(at(box(0.040, 0.040, 0.003, mRec), 0, 0, 0.0235));
    // Manómetro frontal integrado (0–16 bar, carátula blanca hacia +Z)
    c.add(at(cylZ(0.0175, 0.007, mBody), 0, 0, 0.0245));
    const f = facePlate(0.0155, dialTex(16, 'bar', 5.0), WHITE);
    f.position.set(0, 0, 0.0283);
    c.add(f);
    const gl = new THREE.Mesh(new THREE.CircleGeometry(0.016, 24), GLASS);
    gl.position.set(0, 0, 0.029);
    c.add(gl);

    // 2) Cuello roscado gris + perilla cilíndrica negra acanalada de regulación superior
    c.add(at(box(0.040, 0.008, 0.040, mBody), 0, 0.029, 0));
    c.add(at(cylY(0.016, 0.022, mThd), 0, 0.044, 0));
    c.add(at(cylY(0.0185, 0.054, mKnob), 0, 0.082, 0));
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      const rib = box(0.0035, 0.048, 0.0035, mKnob);
      rib.position.set(Math.cos(a) * 0.0185, 0.082, Math.sin(a) * 0.0185);
      rib.rotation.y = -a;
      c.add(rib);
    }

    // 3) Vaso filtrante oscuro con carcasa protectora gris claro, ventanas laterales, traba azul MICRO y purga
    c.add(at(box(0.044, 0.008, 0.044, mRec), 0, -0.029, 0));
    c.add(at(cylY(0.018, 0.090, mBowl), 0, -0.079, 0));
    c.add(at(box(0.044, 0.012, 0.044, mBody), 0, -0.039, 0));             // borde superior de la carcasa
    c.add(at(box(0.042, 0.018, 0.042, mBody), 0, -0.120, 0));             // base inferior de la carcasa
    c.add(at(box(0.018, 0.078, 0.008, mBody), 0, -0.080, 0.019));         // nervio frontal central
    c.add(at(box(0.022, 0.028, 0.009, mBody), 0, -0.058, 0.021));         // alojamiento de traba frontal
    c.add(at(box(0.042, 0.078, 0.010, mBody), 0, -0.080, -0.017));        // espalda de la carcasa
    c.add(at(box(0.007, 0.078, 0.014, mBody), -0.019, -0.080, 0.014));    // pilar delantero izq (deja ventana al vaso)
    c.add(at(box(0.007, 0.078, 0.014, mBody),  0.019, -0.080, 0.014));    // pilar delantero der (deja ventana al vaso)
    c.add(at(box(0.015, 0.013, 0.007, mBlue), 0, -0.041, 0.0235));        // traba azul deslizante MICRO
    c.add(at(box(0.016, 0.0035, 0.001, mBlue), 0, -0.120, 0.0216));       // marca azul MICRO inferior
    c.add(at(cylY(0.005, 0.016, mKnob), 0, -0.135, 0));                   // purga roscada inferior

    // 4) Adaptadores hexagonales inox ABAC a ambos lados (pos.59 + pos.60, cubriendo L=148,3 mm hasta el caño ½")
    [-1, 1].forEach(s => {
      c.add(at(hexY(0.024, 0.018, INOX).rotateZ(Math.PI / 2), s * 0.035, 0, 0));   // adaptador interior G1/4→G1/2
      c.add(at(cylX(0.0085, 0.012, INOX), s * 0.048, 0, 0));                        // tramo roscado intermedio
      c.add(at(hexY(0.032, 0.024, INOX).rotateZ(Math.PI / 2), s * 0.062, 0, 0));   // adaptador exterior ABAC inox
    });
  };

  /* --- Unión de mallas por material dentro de cada equipo (menos llamadas de dibujo, mejor en el celular) --- */
  function detMerge(g) {
    g.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(g.matrixWorld).invert();
    const buckets = new Map(), rm = [];
    g.traverse(m => {
      if (!m.isMesh || m.isInstancedMesh || m.userData.vflg || m.userData.info || m.userData.layer || m.userData.keep) return;
      if (m.material.map) return;   // carátulas y pantallas quedan aparte
      let p = m.parent, skip = false;
      while (p && p !== g) { if (p.userData.info || p.userData.layer) skip = true; p = p.parent; }
      if (skip) return;
      let geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
      const k = m.material.uuid;
      if (!buckets.has(k)) buckets.set(k, { mat: m.material, geos: [] });
      buckets.get(k).geos.push(geo);
      rm.push(m);
    });
    buckets.forEach(b => { if (b.geos.length < 2) { b.single = true; } });
    rm.forEach(m => { const b = buckets.get(m.material.uuid); if (!b.single) m.parent.remove(m); });
    buckets.forEach(({ mat, geos, single }) => {
      if (single) return;
      let n = 0; geos.forEach(q => { n += q.attributes.position.count; });
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
      let o = 0;
      geos.forEach(q => {
        const c = q.attributes.position.count;
        pos.set(q.attributes.position.array, o * 3);
        if (q.attributes.normal) nor.set(q.attributes.normal.array, o * 3);
        if (q.attributes.uv) uv.set(q.attributes.uv.array, o * 2);
        o += c; q.dispose();
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.computeBoundingSphere(); geo.computeBoundingBox();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true; mesh.receiveShadow = true;
      g.add(mesh);
    });
  }
  DET.merge = detMerge;

  function comp(g, type, pos, axis, dn, info, o = {}) {
    if (type === 'tie') return new THREE.Group();   // límites de batería eliminados (pedido del usuario 12/12)
    const c = new THREE.Group();
    const sk = pcfSkip(g, info, o.layer || 'val');
    if (sk) { c.userData.__pcfSkip = true; if (sk === true) pcfSkipStat.comp++; c.position.copy(pos); return c; }
    B[type](c, dn, o);
    detMerge(c);
    const x = axis.clone().normalize();
    const y = o.stem ? o.stem.clone().normalize() : (Math.abs(x.y) > 0.9 ? new V(0, 0, 1) : (o.op ? new V(0, 0, 1) : new V(0, 1, 0)));
    const z = new V().crossVectors(x, y).normalize();
    const yOrtho = new V().crossVectors(z, x).normalize();
    c.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, yOrtho, z));
    c.position.copy(pos);
    const lyr = o.layer || (type === 'tie' ? 'tie' : 'val');
    registerTag(c, info, lyr);
    c.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    g.add(c);
    return c;
  }

  /* ---------- Modelos de los spools PCF de obra (antes dentro de placeSpool, hoy en 40-motor-spools) ----------
     Cada válvula se arma en un grupo ya ubicado y orientado: X local = eje del caño, Y local = vástago / volante.
     Mismas cotas, materiales y orden que antes: la prueba de la escena lo controla. */
  // Válvula diafragma 2" con actuador neumático y volante superior, blanca (salida de soda diluida, foto 15/12)
  B.spoolActDiaph2 = function (vg, L, od, flR) {
    const vw = M(0xf2f4f6, { metalness: 0.08, roughness: 0.34 });       // pintura epoxi blanca
    const vWheel = M(0x4e5964, { metalness: 0.45, roughness: 0.50 });   // volante fundición gris
    const vStem = M(0x5b5853, { metalness: 0.78, roughness: 0.42 });    // vástago roscado acero

    // 1) Bridas extremas 2" Cl.150 (152 mm OD, 20 mm esp.) y cuerpo inferior tipo diafragma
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
  };

  // Válvula diafragma 3" CL150 RF: VALAM negra con indicador amarillo y precinto azul (salida de soda) o
  // SAUNDERS en fundición oscura sin precinto (Agua Demi existente)
  B.spoolDiaph3 = function (vg, L, od, flR, isSaunders) {
    const vBlk = isSaunders ? M(0x2f3338, { metalness: 0.45, roughness: 0.62 }) : BODY;
    const vYlw = isSaunders ? M(0x3a3f45, { metalness: 0.48, roughness: 0.58 }) : M(0xe6b817, { roughness: 0.36, metalness: 0.08 });
    const vGsk = M(0x23262a, { roughness: 0.85, metalness: 0.02 });     // goma del diafragma entre cuerpo y bonete

    // 1) Bridas extremas 3" Cl.150 (190 mm OD, 22 mm esp.) y cuerpo pasaje tipo diafragma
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
  };

  // Válvula esférica roscada: ½" 3 piezas tipo GENEBRE con manija azul (isHalfInch) o la ¾" existente con manija roja
  B.spoolBallThd = function (vg, L, od, isHalfInch) {
    if (isHalfInch) {
      const vm = M(0xc2c8ce, { metalness: 0.85, roughness: 0.26, envMapIntensity: 1.2, roughnessMap: brushedRoughTex });
      const bCyl = new THREE.Mesh(new THREE.CylinderGeometry(od * 0.78, od * 0.78, L, 16), vm);
      bCyl.rotation.z = Math.PI / 2;
      vg.add(bCyl);
      vg.add(new THREE.Mesh(new THREE.SphereGeometry(od * 0.90, 14, 10), vm));
      vg.add(at(cylY(0.0045, 0.022, INOX), 0, od * 0.85, 0));
      vg.add(at(box(0.068, 0.006, 0.011, M(0x1d4ed8, { roughness: 0.40 })), 0.028, od * 1.18, 0));
    } else {
      const vm = M(0x9aa2a8, { metalness: 0.72, roughness: 0.34 });
      const bCyl = new THREE.Mesh(new THREE.CylinderGeometry(od * 0.72, od * 0.72, L, 16), vm);
      bCyl.rotation.z = Math.PI / 2;
      vg.add(bCyl);
      vg.add(new THREE.Mesh(new THREE.SphereGeometry(od * 0.92, 16, 12), vm));
      vg.add(at(cylY(0.006, 0.032, INOX), 0, od * 0.95, 0));
      vg.add(at(box(0.115, 0.009, 0.016, M(0xd2302a, { roughness: 0.42 })), 0.048, od * 1.32, 0));
    }
  };

  // Válvula esclusa bridada genérica: cuerpo, bridas, bonete y volante (armada en coordenadas de mundo)
  B.spoolGateFlanged = function (vg, a, b, mid, d, st, L, od, flR) {
    const vm = M(0x3d4247, { metalness: 0.5, roughness: 0.5 });
    const bd = new THREE.Mesh(new THREE.CylinderGeometry(od * 0.95, od * 0.95, L * 0.55, 20), vm);
    bd.position.copy(mid); bd.quaternion.setFromUnitVectors(UP, d); vg.add(bd);
    [a, b].forEach((p, k) => { const f = new THREE.Mesh(new THREE.CylinderGeometry(flR, flR, 0.02, 24), vm);
      f.position.copy(p).addScaledVector(d, k ? -0.01 : 0.01); f.quaternion.setFromUnitVectors(UP, d); vg.add(f); });
    const hL = L * 1.1, bn = new THREE.Mesh(new THREE.CylinderGeometry(od * 0.35, od * 0.5, hL, 14), vm);
    bn.position.copy(mid).addScaledVector(st, hL / 2); bn.quaternion.setFromUnitVectors(UP, st); vg.add(bn);
    const hw = new THREE.Mesh(new THREE.TorusGeometry(od * 1.3, od * 0.12, 8, 24), M(0xd2302a, { roughness: 0.42 }));
    hw.position.copy(mid).addScaledVector(st, hL); hw.quaternion.setFromUnitVectors(new V(0, 0, 1), st); vg.add(hw);
  };

  // Separador de caños verticales: ángulo 2"×2"×1/4" con un U-bolt de 1/4" por caño, tuerca y contratuerca por fuera.
  // Origen en el eje del caño de referencia, a la altura de los U-bolts. X = fila de caños, Y = arriba, Z = hacia el ángulo.
  // xs: posición de cada caño en X (m); od: diámetro exterior del caño (m).
  B.separadorCanos = function ({ largo, xs, od }) {
    const g = new THREE.Group();
    const mAng = M(0x66707a, { metalness: 0.45, roughness: 0.48 });          // ángulo pintado gris
    const mZn  = M(0xc9ced3, { metalness: 0.78, roughness: 0.30 });          // herrajes zincados
    const ala = 0.0508, esp = 0.00635, gramil = 0.0286;                      // gramil: del talón al agujero
    const rV = 0.00635 / 2, rU = 0.0683 / 2;                                 // varilla y medio entre centros de patas (típico)
    const cara = od / 2, xc = (xs[0] + xs[xs.length - 1]) / 2;
    g.add(at(box(largo, ala, esp, mAng), xc, ala / 2 - gramil, cara + esp / 2));                  // ala apoyada en los caños
    g.add(at(box(largo, esp, ala - esp, mAng), xc, esp / 2 - gramil, cara + (ala + esp) / 2));    // ala saliente, abajo
    const zArco = rU - rV - od / 2, zPunta = cara + 0.024;                   // el arco toca el caño del lado opuesto
    xs.forEach(x => {
      const arco = new THREE.Mesh(new THREE.TorusGeometry(rU, rV, 8, 24, Math.PI), mZn);
      arco.rotation.x = -Math.PI / 2;
      g.add(at(arco, x, 0, zArco));
      [-rU, rU].forEach(dx => {
        g.add(at(cylZ(rV, zPunta - zArco, mZn), x + dx, 0, (zPunta + zArco) / 2));
        g.add(at(cylZ(0.0093, 0.00165, mZn), x + dx, 0, cara + esp + 0.000825));
        [0, 1].forEach(k => g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.0064, 0.0064, 0.0054, 6), mZn).rotateX(Math.PI / 2),
          x + dx, 0, cara + esp + 0.00165 + 0.0028 + k * 0.0056)));
      });
    });
    return g;
  };

  // Manifold 2 vías ABAC VI550M-CT ½" NPT + manómetro ASHCROFT 0–10 kgf/cm² (foto 18/12/2026) sobre una cupla ½":
  // devuelve el grupo listo para put(). faceSignX = −1: carátula hacia −X (Agua Demi Ácido); +1 la gira media vuelta.
  B.manifoldPI = function (pos, opts) {
    const faceSignX = (opts && opts.faceSignX) || -1;
    const mg = new THREE.Group();
    mg.position.copy(pos);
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
    if (faceSignX > 0) mg.rotation.y = Math.PI;
    return mg;
  };
