// scene.js — Geometría CAD 3D, capas, cotas, ergonomía, flujos P&ID e índice de Tags
window.initMaquetaScene = function initMaquetaScene(container) {
  const THREE = window.THREE;
  const OrbitControls = window.OrbitControls;
  const CSS2DRenderer = window.CSS2DRenderer;
  const CSS2DObject = window.CSS2DObject;

  const V = THREE.Vector3;
  const UP = new V(0, 1, 0);
  const mm = (x, y, z = 0) => new V(x / 1000, y / 1000, z / 1000);

  /* ---------- DATOS DEL MODELO: alimentan el título, el subtítulo y las exportaciones CSV / JSON ---------- */
  const MODEL_META = Object.assign({}, (window.__MAQUETA_DATA__ && window.__MAQUETA_DATA__.MODEL_META) || {});
  window.__MODEL_META = MODEL_META;
  document.title = `Maqueta 3D · ${MODEL_META.proyecto} · versión ${MODEL_META.version} (Offline)`;
  { const sub = document.querySelector('header .sub');
    if (sub) sub.textContent = `${MODEL_META.planta} · Maqueta 3D versión ${MODEL_META.version} · ${MODEL_META.estadoObra} · ${MODEL_META.responsable}`; }

  /* ---------- AJUSTES DE OBRA (medidas y decisiones tomadas en obra, en metros) ----------
     Revisión técnica 14/12: los valores medidos en obra que son una medida suelta se juntan acá.
     Los cambios de obra que son recorrido o geometría (spools, te girada, vaina, válvulas sacadas) siguen
     en su función, cada uno con su nota "OBRA dd/12". Cambiar un valor acá cambia la maqueta. */
  const OBRA_CFG = Object.assign({}, (window.__MAQUETA_DATA__ && window.__MAQUETA_DATA__.OBRA_CFG) || {});

  /* ---------- Renderer & Scene ---------- */
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.localClippingEnabled = false;
  container.appendChild(renderer.domElement);

  const labelRenderer = new CSS2DRenderer();
  labelRenderer.domElement.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden';
  container.appendChild(labelRenderer.domElement);

  const scene = new THREE.Scene();

  /* ---------- Cámara (Perspectiva) ---------- */
  const perspCam = new THREE.PerspectiveCamera(42, 1, 0.02, 220);

  const controls = new OrbitControls(perspCam, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.11;
  controls.maxPolarAngle = Math.PI * 0.495; // evita pasar bajo tierra
  controls.minDistance = 0.35;
  controls.maxDistance = 38;

  /* ---------- Iluminación ---------- */
  const hemi = new THREE.HemisphereLight(0xf4f8ff, 0x7a838e, 1.15);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff8ee, 1.55);
  sun.position.set(-7, 14, -5);
  sun.castShadow = true;
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.004; // corregido (antes 0.02 provocaba peter-panning)
  sun.shadow.radius = 2.5;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 42 });
  sun.target.position.set(3.57, 0.4, 4.02);
  scene.add(sun, sun.target);

  const fill = new THREE.DirectionalLight(0xdce8f8, 0.45);
  fill.position.set(10, 6, 11);
  scene.add(fill);

  // Luz de contra (rim light) fría y sutil para recortar válvulas epoxi negras y bastidores de skid
  const rim = new THREE.DirectionalLight(0xd6e6ff, 0.42);
  rim.position.set(8, 9, -8);
  scene.add(rim);

  /* ---------- Materiales y servicios ---------- */
  const mats = {};
  const M = (c, o = {}) => {
    const k = c + JSON.stringify(o);
    if (!mats[k]) {
      mats[k] = new THREE.MeshStandardMaterial(
        Object.assign({ color: c, roughness: 0.58, metalness: 0.12 }, o)
      );
    }
    return mats[k];
  };
  const MP = (c, o = {}) => {
    const k = 'P:' + c + JSON.stringify(o);
    if (!mats[k]) {
      mats[k] = new THREE.MeshPhysicalMaterial(
        Object.assign({ color: c, roughness: 0.34, metalness: 0.0 }, o)
      );
    }
    return mats[k];
  };

  const SVC = {
    dem:  { c: 0x3b8fd6, n: 'Agua desmineralizada (AD)' },
    a98:  { c: 0xe07018, n: 'Ácido sulfúrico 98 % (AS)' },
    adil: { c: 0xf2b063, n: 'Ácido diluido 2,5–4 % (AD+AS)' },
    s48:  { c: 0x8750b8, n: 'Soda cáustica 48 % (SC)' },
    sdil: { c: 0xc29ee3, n: 'Soda diluida 3,2–4,5 % (AD+SC)' },
    air:  { c: 0x5abfb8, n: 'Aire de instrumentos (AI ½")' },
    vac:  { c: 0x8f877f, n: 'Colector vaciado / drenajes' }
  };

  const STEEL = M(0x6c757e, { metalness: 0.72, roughness: 0.36, envMapIntensity: 1.1 });
  const STEEL_DS = M(0x6c757e, { metalness: 0.72, roughness: 0.36, envMapIntensity: 1.1, side: THREE.DoubleSide });
  const INOX  = M(0xcfd6dd, { metalness: 0.92, roughness: 0.24, envMapIntensity: 1.25 });
  const FRAME = M(0x88929b, { metalness: 0.42, roughness: 0.48 });
  const BODY  = M(0x3a4048, { roughness: 0.48, metalness: 0.22 });
  const WHEEL = M(0x285bb0, { roughness: 0.4 });
  const ACT   = M(0x9aa4ae, { metalness: 0.36, roughness: 0.42 });
  const POS   = M(0x348a46, { roughness: 0.45 });
  const INSTR = M(0xd8bf28, { roughness: 0.4 });
  const WHITE = M(0xf3f4f2, { roughness: 0.38 });
  const CONC  = M(0xc9c6bf, { roughness: 0.94, metalness: 0.0, side: THREE.DoubleSide });
  const WALL  = M(0xa8a49c, { roughness: 0.95, metalness: 0.0, side: THREE.DoubleSide });
  const OLD   = M(0x959189, { roughness: 0.98, metalness: 0.0, side: THREE.DoubleSide });
  const CANAL = M(0x8bb5d4, { roughness: 0.78, metalness: 0.0, side: THREE.DoubleSide });
  const ENV_M = M(0xb8a394, { roughness: 0.92, metalness: 0.0, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
  const ENV_H = M(0x99a0a8, { roughness: 0.9, metalness: 0.0, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
  const GRATE = M(0x2b2e31, { metalness: 0.72, roughness: 0.42, envMapIntensity: 1.05 });
  const INS   = M(0xd8dde2, { metalness: 0.65, roughness: 0.28, envMapIntensity: 1.1, transparent: true, opacity: 0.58 });
  const TRACE = M(0xd93829, { roughness: 0.42, metalness: 0.0 });
  const VIO   = M(0x5b3f8f, { roughness: 0.42, metalness: 0.0 });
  const ORA   = M(0xe85d1a, { roughness: 0.42, metalness: 0.0 });
  const YEL   = M(0xe8b21a, { roughness: 0.42, metalness: 0.0 });
  const RED   = M(0xb3262e, { roughness: 0.42, metalness: 0.0 });
  const PTFE  = MP(0xf6f4ee, { metalness: 0.0, roughness: 0.24, clearcoat: 0.45, clearcoatRoughness: 0.22, reflectivity: 0.6, side: THREE.DoubleSide });
  const GASK  = M(0x282b30, { roughness: 0.88, metalness: 0.0, side: THREE.DoubleSide });
  const TIE_M = M(0xff4f00, { roughness: 0.35, metalness: 0.15 });
  const DARK_IN = M(0x1b1e22, { roughness: 0.9, metalness: 0.0, side: THREE.DoubleSide });

  const OD  = { 15: 0.0213, 20: 0.0267, 25: 0.0334, 32: 0.0422, 40: 0.0483, 50: 0.0603, 80: 0.0889, 100: 0.1143 };
  const FL  = { 15: 0.089,  20: 0.099,  25: 0.108,  32: 0.117,  40: 0.127,  50: 0.152,  80: 0.190,  100: 0.229 };
  const LEN = { 15: 0.10,   25: 0.13,   40: 0.16,   50: 0.19,   80: 0.24,   100: 0.28 };

  /* ---------- Registros globales (Tags P&ID, Snap puntos, Flujos, Etiquetas) ---------- */
  const TAG_INDEX = [];   // { tag, title, area, svc, dn, mat, pq, posBOM, obj, layer, center? }
  const SNAP_POINTS = []; // { pos: Vector3 (world), label: string }
  const FLOW_PATHS = [];  // { mode: 'dil'|'ret'|'vac'|'air', chem: 'acid'|'soda', color, pts: Vector3[], speed }
  const ghostMats = [];
  const allLabels = [];   // { obj: CSS2DObject, layer: string, parentLayer?: string }
  const instBolts = [];   // matrices para InstancedMesh de bulones

  /* ---------- Utilidades geométricas ---------- */
  /* Revisión técnica 14/12 (fase 1): la cañería, la aislación y las válvulas de los skids salen solo de los PCF (pcfBuild).
     Mientras se arman la estructura y las bombas (buildSkid) esas piezas ya no se crean; antes se creaban y pcfClear las borraba. */
  let SKID_PCF_SKIP = false;
  const PCF_KEEP_RE = /Bomba dosificadora/;
  const pcfSkipStat = { put: 0, comp: 0 };
  const pcfInSkipped = o => { for (let p = o; p; p = p.parent) if (p.userData && p.userData.__pcfSkip) return true; return false; };
  function pcfSkip(parent, info, layer) {
    if (!SKID_PCF_SKIP) return false;
    if (parent && pcfInSkipped(parent)) return 'child';
    if (layer !== 'pip' && layer !== 'ais' && layer !== 'val') return false;
    if (layer === 'val' && PCF_KEEP_RE.test((info && info.t) || '')) return false;
    return true;
  }

  function registerTag(obj, info, layer) {
    if (!info) return;
    obj.userData.info = info;
    if (layer) obj.userData.layer = layer;
    if (info.tag) {
      TAG_INDEX.push({
        tag: info.tag,
        title: info.t,
        area: info.area || '',
        svc: info.svc || '',
        dn: info.dn || '',
        mat: info.mat || '',
        pq: info.pq || '',
        posBOM: info.bom || '',
        obj,
        layer: layer || obj.userData.layer || 'val'
      });
    }
  }

  function put(parent, mesh, info, layer) {
    const sk = pcfSkip(parent, info, layer);
    if (sk) { mesh.userData.__pcfSkip = true; if (sk === true) pcfSkipStat.put++; return mesh; }
    if (info) registerTag(mesh, info, layer);
    else if (layer) mesh.userData.layer = layer;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  /* Caché de geometrías compartidas (reduce buffers GPU duplicados en móviles) */
  const GEO_CACHE = new Map();
  const gKey = (tag, ...nums) => tag + ':' + nums.map(n => Math.round((n || 0) * 10000)).join(',');
  function cachedGeo(key, factory) {
    let g = GEO_CACHE.get(key);
    if (!g) { g = factory(); GEO_CACHE.set(key, g); }
    return g;
  }

  function box(w, h, d, mat) {
    return new THREE.Mesh(cachedGeo(gKey('B', w, h, d), () => new THREE.BoxGeometry(w, h, d)), mat);
  }
  function cylX(r, l, mat, r2) {
    const rt = r2 ?? r;
    const g = cachedGeo(gKey('CX', rt, r, l), () => {
      const geo = new THREE.CylinderGeometry(rt, r, l, 22);
      geo.rotateZ(-Math.PI / 2);
      return geo;
    });
    return new THREE.Mesh(g, mat);
  }
  function cylY(r, l, mat, r2, open = false) {
    const rt = r2 ?? r;
    const g = cachedGeo(gKey(open ? 'CYO' : 'CY', rt, r, l), () => new THREE.CylinderGeometry(rt, r, l, 22, 1, open));
    return new THREE.Mesh(g, mat);
  }
  function cylZ(r, l, mat) {
    const g = cachedGeo(gKey('CZ', r, l), () => {
      const geo = new THREE.CylinderGeometry(r, r, l, 22);
      geo.rotateX(Math.PI / 2);
      return geo;
    });
    return new THREE.Mesh(g, mat);
  }
  function at(m, x, y, z) { m.position.set(x, y, z); return m; }

  function pipe(g, a, b, dn, mat, info, layer = 'pip') {
    const d = new V().subVectors(b, a);
    const L = d.length();
    if (L < 1e-4) return null;
    const r = (typeof dn === 'number' && dn < 1 ? dn : OD[dn]) / 2;
    const geo = cachedGeo(gKey('P', r, L), () => new THREE.CylinderGeometry(r, r, L, 20));
    const m = new THREE.Mesh(geo, mat);
    m.userData.pipeLen = L;
    m.position.copy(a).addScaledVector(d, 0.5);
    m.quaternion.setFromUnitVectors(UP, d.normalize());
    return put(g, m, info, layer);
  }

  function run(g, pts, dn, mat, info, layer = 'pip') {
    for (let i = 0; i < pts.length - 1; i++) pipe(g, pts[i], pts[i + 1], dn, mat, i === 0 ? info : (info ? { ...info, tag: undefined } : null), layer);
    const r = (typeof dn === 'number' && dn < 1 ? dn : OD[dn]) * 0.54;
    const sGeo = cachedGeo(gKey('S', r), () => new THREE.SphereGeometry(r, 16, 12));
    for (let i = 1; i < pts.length - 1; i++) {
      const s = new THREE.Mesh(sGeo, mat);
      s.position.copy(pts[i]);
      put(g, s, info ? { ...info, tag: undefined } : null, layer);
    }
  }

  function reducer(g, a, b, dn1, dn2, mat, info, layer = 'pip') {
    const d = new V().subVectors(b, a);
    const L = d.length();
    const r1 = OD[dn1] / 2, r2 = OD[dn2] / 2;
    const geo = cachedGeo(gKey('R', r2, r1, L), () => new THREE.CylinderGeometry(r2, r1, L, 20));
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(a).addScaledVector(d, 0.5);
    m.quaternion.setFromUnitVectors(UP, d.normalize());
    return put(g, m, info, layer);
  }

  /* Prisma con caras superior e inferior inclinadas (sin z-fighting) */
  function slopedBox(x0, x1, z0, z1, b00, b10, b01, b11, t00, t10, t01, t11, mat) {
    const p = [
      [x0, b00, z0], [x1, b10, z0], [x1, b11, z1], [x0, b01, z1],
      [x0, t00, z0], [x1, t10, z0], [x1, t11, z1], [x0, t01, z1]
    ];
    const f = [
      0, 2, 1, 0, 3, 2,
      4, 5, 6, 4, 6, 7,
      0, 1, 5, 0, 5, 4,
      1, 2, 6, 1, 6, 5,
      2, 3, 7, 2, 7, 6,
      3, 0, 4, 3, 4, 7
    ];
    const arr = [];
    f.forEach(i => arr.push(...p[i]));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, mat);
  }
  const sloped = (x0, x1, z0, z1, yb, h00, h10, h01, h11, mat) =>
    slopedBox(x0, x1, z0, z1, yb, yb, yb, yb, h00, h10, h01, h11, mat);

  /* Perfil UPN real extruido (120 o 100) */
  const UPN = { 120: [0.12, 0.055, 0.007, 0.009], 100: [0.10, 0.05, 0.006, 0.0085] };
  function makeUpnGeo(size, L) {
    const [h, b, tw, tf] = UPN[size];
    const sh = new THREE.Shape();
    sh.moveTo(0, 0); sh.lineTo(b, 0); sh.lineTo(b, tf); sh.lineTo(tw, tf);
    sh.lineTo(tw, h - tf); sh.lineTo(b, h - tf); sh.lineTo(b, h); sh.lineTo(0, h);
    sh.closePath();
    const geo = new THREE.ExtrudeGeometry(sh, { depth: L, bevelEnabled: false });
    geo.translate(0, -h / 2, -L / 2);
    return geo;
  }
  function upn(par, size, L, axis, pos, fdir, info, layer, mat = FRAME) {
    const m = new THREE.Mesh(makeUpnGeo(size, L), mat);
    if (axis === 'z') { m.rotation.y = fdir > 0 ? 0 : Math.PI; }
    else if (axis === 'x') { m.rotation.y = fdir > 0 ? -Math.PI / 2 : Math.PI / 2; }
    else if (axis === 'y') { m.rotation.x = -Math.PI / 2; m.rotation.z = fdir > 0 ? 0 : Math.PI; }
    else if (axis === 'x_down') {
      // UPN horizontal con alma arriba y alas hacia abajo (Pos. 84a)
      m.rotation.set(0, Math.PI / 2, -Math.PI / 2);
    } else if (axis === 'z_down') {
      // UPN transversal con alma arriba y alas hacia abajo (Pos. 84b)
      m.rotation.set(0, 0, -Math.PI / 2);
    }
    m.position.copy(pos);
    return put(par, m, info, layer);
  }

  function label(g, text, pos, cls = 'lbl', customLayer = null, parentLayer = null) {
    const d = document.createElement('div');
    d.className = cls;
    d.textContent = text;
    const o = new CSS2DObject(d);
    o.position.copy(pos);
    if (pcfInSkipped(g)) return o;   // rótulo de una pieza que ya no se arma (la dibuja pcfBuild)
    let l = customLayer || (cls.includes('noz') ? 'noz' : cls.includes('ti') ? 'tie' : cls.includes('dim') ? 'dim' : cls.includes('erg') ? 'erg' : 'lab');
    if (l === 'tie') return o;   // límites de batería eliminados (12/12)
    if (l === 'obra') { l = 'obraLbl'; parentLayer = 'obra'; }   // rótulos de obra en su propia capa (pedido del usuario 12/12)
    o.userData.layer = l;
    o.userData.parentLayer = parentLayer;
    g.add(o);
    allLabels.push({ obj: o, layer: l, parentLayer });
    return o;
  }

  /* Registro de punto snap desde coordenadas locales de un grupo (se resuelve tras updateMatrixWorld) */
  const pendingSnaps = [];
  function addSnap(group, localPos, snapLabel) {
    if (/^Tie-In/.test(snapLabel)) return;   // límites de batería eliminados (12/12)
    pendingSnaps.push({ group, localPos: localPos.clone(), label: snapLabel });
  }

  /* Componentes de piping (armados sobre eje X, vástago en +Y) */
  const B = {
    flg(c, dn, x) {
      c.add(at(cylX(FL[dn] / 2, 0.02, STEEL), x, 0, 0));
      // 4 pernos perimetrales discretos
      const rb = FL[dn] * 0.37;
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2 + Math.PI / 4;
        c.add(at(cylX(0.0055, 0.032, INOX), x, Math.sin(a) * rb, Math.cos(a) * rb));
      }
    },
    pair(c, dn) { B.flg(c, dn, -0.012); B.flg(c, dn, 0.012); },
    tie(c, dn) {
      B.flg(c, dn, 0);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(FL[dn] / 2 + 0.012, 0.006, 8, 28), TIE_M);
      ring.rotation.y = Math.PI / 2;
      c.add(ring);
    },
    ball(c, dn, o) {
      const L = LEN[dn];
      if (dn >= 25) { B.flg(c, dn, -L / 2); B.flg(c, dn, L / 2); }
      c.add(cylX(FL[dn] * 0.34, L * 0.78, BODY));
      c.add(new THREE.Mesh(new THREE.SphereGeometry(FL[dn] * 0.39, 18, 12), BODY));
      c.add(at(cylY(0.008, FL[dn] * 0.55, STEEL), 0, FL[dn] * 0.38, 0));
      if (!o.act) {
        const hl = 0.16 + dn / 550;
        if (o.down) c.add(at(box(0.024, 0.013, hl, M(0xd23b2a)), 0, FL[dn] * 0.65, hl * 0.42));
        else c.add(at(box(hl, 0.013, 0.024, M(0xd23b2a)), hl * 0.42, FL[dn] * 0.65, 0));
      }
    },
    actball(c, dn) { B.ball(c, dn, { act: 1 }); B.actuator(c, FL[dn] * 0.65); },
    actuator(c, y) {
      c.add(at(box(0.22, 0.11, 0.11, ACT), 0, y + 0.065, 0));
      c.add(at(cylZ(0.042, 0.14, ACT), -0.068, y + 0.065, 0));
      c.add(at(cylZ(0.042, 0.14, ACT), 0.068, y + 0.065, 0));
      c.add(at(box(0.095, 0.065, 0.085, POS), 0, y + 0.155, 0));
      c.add(at(cylY(0.026, 0.028, TIE_M), 0, y + 0.20, 0));
    },
    diaph(c, dn, o) {
      const L = LEN[dn] * 1.08, f = FL[dn];
      B.flg(c, dn, -L / 2); B.flg(c, dn, L / 2);
      c.add(at(box(L * 0.76, f * 0.48, f * 0.58, BODY), 0, 0, 0));
      c.add(at(box(L * 0.58, f * 0.22, f * 0.72, BODY), 0, f * 0.32, 0));
      if (o.act) {
        c.add(at(cylY(0.072, 0.155, ACT), 0, f * 0.44 + 0.08, 0));
        c.add(at(box(0.078, 0.058, 0.068, POS), 0, f * 0.44 + 0.185, 0));
      } else {
        c.add(at(cylY(0.009, 0.115, STEEL), 0, f * 0.44 + 0.05, 0));
        const rW = Math.max(0.048, f * 0.41);
        const w = new THREE.Mesh(new THREE.TorusGeometry(rW, 0.011, 8, 26), WHEEL);
        w.rotation.x = Math.PI / 2;
        c.add(at(w, 0, f * 0.44 + 0.105, 0));
        c.add(at(box(rW * 2, 0.01, 0.012, WHEEL), 0, f * 0.44 + 0.105, 0));
        c.add(at(box(0.012, 0.01, rW * 2, WHEEL), 0, f * 0.44 + 0.105, 0));
      }
    },
    globe(c, dn) {
      const L = 0.26;
      B.flg(c, dn, -L / 2); B.flg(c, dn, L / 2);
      c.add(cylX(FL[dn] * 0.34, L * 0.8, BODY));
      c.add(new THREE.Mesh(new THREE.SphereGeometry(FL[dn] * 0.58, 20, 14), BODY));
      c.add(at(cylY(0.048, 0.08, BODY), 0, 0.10, 0));
      c.add(at(cylY(0.011, 0.20, STEEL), -0.04, 0.24, 0));
      c.add(at(cylY(0.011, 0.20, STEEL), 0.04, 0.24, 0));
      c.add(at(cylY(0.148, 0.038, ACT), 0, 0.36, 0));
      c.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.148, 22, 10, 0, Math.PI * 2, 0, Math.PI / 2.6), ACT), 0, 0.378, 0));
      c.add(at(box(0.095, 0.11, 0.075, POS), 0.115, 0.245, -0.035));
    },
    butterfly(c, dn) {
      c.add(cylX(FL[dn] * 0.49, 0.055, BODY));
      B.flg(c, dn, -0.045); B.flg(c, dn, 0.045);
      c.add(at(cylY(0.02, 0.12, BODY), 0, FL[dn] * 0.5 + 0.05, 0));
      B.actuator(c, FL[dn] * 0.5 + 0.10);
    },
    check(c, dn) {
      c.add(cylX(FL[dn] * 0.45, 0.095, BODY));
      B.flg(c, dn, -0.058); B.flg(c, dn, 0.058);
      c.add(at(box(0.03, 0.03, 0.03, BODY), 0, FL[dn] * 0.45, 0));
    },
    vortex(c, dn) {
      c.add(cylX(FL[dn] * 0.42, 0.07, M(0x8ea4b8, { metalness: 0.5 })));
      B.flg(c, dn, -0.055); B.flg(c, dn, 0.055);
      c.add(at(cylY(0.02, 0.24, STEEL), 0, 0.15, 0));
      c.add(at(cylZ(0.058, 0.11, INSTR), 0, 0.31, 0));
      c.add(at(box(0.068, 0.068, 0.068, INSTR), 0, 0.245, 0));
    },
    tee(c, dn) { c.add(cylX(OD[dn] * 0.72, OD[dn] * 1.48, STEEL)); },
    vaina(c, dn) {
      // Corregido: vaina coaxial con eje X local (al orientar con axis=Y entra vertical a la Te de dilución)
      B.pair(c, dn);
      c.add(at(cylX(0.012, 0.22, INOX), 0.08, 0, 0));
    },
    gauge(c) {
      c.add(at(cylY(0.011, 0.11, STEEL), 0, 0.075, 0));
      c.add(at(box(0.048, 0.038, 0.038, BODY), 0, 0.125, 0));
      c.add(at(cylY(0.044, 0.028, STEEL), 0, 0.165, 0));
      c.add(at(cylY(0.011, 0.11, STEEL), 0, 0.235, 0));
      c.add(at(cylZ(0.055, 0.028, INOX), 0, 0.345, 0));
      c.add(at(cylZ(0.048, 0.003, WHITE), 0, 0.345, 0.015));
      c.add(at(cylY(0.016, 0.048, STEEL), 0, 0.20, 0));
    },
    cell(c) {
      c.add(at(cylY(0.036, 0.095, STEEL), 0, 0.10, 0));
      c.add(at(cylY(0.014, 0.15, INOX), 0, 0.22, 0));
      c.add(at(box(0.082, 0.092, 0.072, INSTR), 0, 0.345, 0));
    },
    tap(c) {
      c.add(at(cylY(OD[15] / 2, 0.095, STEEL), 0, 0.048, 0));
      c.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.017, 12, 8), BODY), 0, 0.068, 0));
      c.add(at(box(0.068, 0.008, 0.013, M(0xd23b2a)), 0.028, 0.09, 0));
    },
    cap(c, dn) {
      c.add(cylX(OD[dn] * 0.65, 0.022, STEEL));
    },
    frl(c) {
      c.add(at(box(0.068, 0.088, 0.068, ACT), 0, 0, 0));
      c.add(at(cylY(0.022, 0.082, M(0xb9d6ee, { transparent: true, opacity: 0.72 })), 0, -0.088, 0));
      c.add(at(cylZ(0.024, 0.018, WHITE), 0, 0.058, -0.038));
    }
  };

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
        H: 129, R: 1593, BY: 1807, out: 'Soda 3,2–4,5 %', outTag: 'AD+SC', adTag: 'AD2', aiTag: 'AI2',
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
  const PCF_ATTR = {"A": {"L01-HRL": ["ACIDO DILUIDO 2,5-4% - TRAMO EBONITADO", "AES-CS150-HRL"], "L03": ["DRENAJE CABEZAL (TEE 3\"x1-1/2\")", "AES-CS150-A53"], "L12": ["DRENAJE LINEA INYECCION", "AES-CPVC80"], "L11": ["INYECCION ACIDO A TD-1041 + DRENAJE", "AES-CPVC80"], "L14": ["RAMALES INSTRUMENTOS / VENTEOS 1/2\"", "AES-CS150-HRL"], "L05": ["SUCCION ACIDO SULFURICO 98%", "AES-CPVC80"], "L08": ["COLUMNA BOMBA P-1007B", "AES-CPVC80"], "L06": ["COLECTOR DE VACIADO", "AES-CPVC80"], "L07": ["COLUMNA BOMBA P-1007A", "AES-CPVC80"], "L01": ["AGUA DEMI - CABEZAL HASTA TD-1041", "AES-CS150-A53"], "L10": ["DESCARGAS DE BOMBAS AL EMBUDO DE DRENAJE + EMBUDO", "AES-CPVC80"], "L04": ["DESCARGA BOMBAS / RETORNO ACIDO 98% / ALIMENTACION INYECCION", "AES-CPVC80"], "L13": ["AIRE DE INSTRUMENTOS S/AE-63-PP-000884 R0A", "AES-THD3000"], "L02": ["BYPASS FV-1040 Y DRENAJE", "AES-CS150-A53"], "L09": ["DRENAJES SUCCION BOMBAS", "AES-CPVC80"]}, "S": {"L03": ["DRENAJE CABEZAL (SODA)", "AES-CS150-A53"], "L12": ["DRENAJE LINEA INYECCION (SODA)", "AES-CS150-A53"], "L11": ["INYECCION SODA A TD-1041 + DRENAJE", "AES-CS150-A53"], "L14": ["RAMALES INSTRUMENTOS / VENTEOS 1/2\" (SODA)", "AES-CS150-A53"], "L05": ["SUCCION SODA CAUSTICA 48%", "AES-CS150-A53"], "L01-B": ["SODA DILUIDA 3,2-4,5% - TRAMO DE SALIDA", "AES-CS150-A53"], "L08": ["COLUMNA BOMBA B (SODA)", "AES-CS150-A53"], "L06": ["COLECTOR DE VACIADO (SODA)", "AES-CS150-A53"], "L07": ["COLUMNA BOMBA A (SODA)", "AES-CS150-A53"], "L01": ["AGUA DEMI - CABEZAL HASTA TD-1041 (SODA)", "AES-CS150-A53"], "L10": ["DESCARGAS DE BOMBAS AL EMBUDO DE DRENAJE + EMBUDO (SODA)", "AES-CS150-A53"], "L04": ["DESCARGA BOMBAS / RETORNO SODA 48% / ALIMENTACION INYECCION", "AES-CS150-A53"], "L13": ["AIRE DE INSTRUMENTOS S/AE-63-PP-000884 R0A (SODA)", "AES-THD3000"], "L02": ["BYPASS FV Y DRENAJE (SODA)", "AES-CS150-A53"], "L09": ["DRENAJES SUCCION BOMBAS (SODA)", "AES-CS150-A53"]}};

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
  const PCF_DN = { 0.5: 15, 0.75: 20, 1: 25, 1.25: 32, 1.5: 40, 2: 50, 3: 80, 4: 100, 6: 150 };
  if (OD[150] === undefined) OD[150] = 0.1683;   // 6" (boca del embudo abierto)
  const PCF_IN = { 15: '½"', 20: '¾"', 25: '1"', 32: '1¼"', 40: '1½"', 50: '2"', 80: '3"', 100: '4"', 150: '6"' };
  const pdn = b => PCF_DN[b] || (b >= 5 ? 150 : b >= 3.5 ? 100 : b >= 2.5 ? 80 : b >= 1.75 ? 50 : b >= 1.4 ? 40 : b >= 1.1 ? 32 : b >= 0.9 ? 25 : b >= 0.6 ? 20 : 15);
  if (LEN[20] === undefined) LEN[20] = (LEN[15] + LEN[25]) / 2;
  if (LEN[32] === undefined) LEN[32] = (LEN[25] + LEN[40]) / 2;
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

  function pcfBuild(S) {
    const v = S.v, sg = S.sg, key = S.isSoda ? 'S' : 'A';
    const pre = S.isSoda ? 'SKS' : 'SKA';
    const comps = pcfRerouteDrain(PCF_SK[key]);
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
    const list = [];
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
      if (/^L01-/.test(c.l) && Math.min(...c.e.map(e => e[0])) >= cutX) return;
      if (c.l === 'L14' && Math.min(...(c.e.length ? c.e : [c.c]).map(e => e[0])) >= cutX) return;   // venteo ½" del tramo que no está
      if (/^L01-/.test(c.l) && c.t === 'FLANGE' && Math.max(...c.e.map(e => e[0])) >= cutX) {
        list.push(Object.assign({}, c, { obra: ' · OBRA 12/12: el colector de 3" termina en esta brida; las válvulas de 3" de salida no están montadas (se salían de la batea) y su nueva posición la define Luciano Stroppiana (dato del usuario).' }));
        return;
      }
      // Obra (dato del usuario 12/12/2026): en el skid de soda el colector de vaciado (L06) termina en la brida, sin la
      // válvula de diafragma del extremo; ahí se abulona el spool de vaciado del tanque.
      if (c.l === 'L06' && c.t === 'VALVE' && Math.min(c.e[0][0], c.e[1][0]) < 0) return;
      // Obra (dato del usuario 12/12/2026): la válvula de entrada del skid de soda (L05, diafragma 1½") mide 160 mm.
      if (c.l === 'L05' && c.t === 'VALVE' && Math.min(c.e[0][0], c.e[1][0]) < 0) {
        list.push(Object.assign({}, c, { e: [[-161.0, c.e[0][1], c.e[0][2]], c.e[1]], obra: ' · OBRA 12/12: válvula de 160 mm; su cara lado tanque queda a 615 mm de la cara de la brida B (medido por el usuario).' }));
        return;
      }
      list.push(c);
    });
    PCF_USED[key] = { list, area: S.area, pre };
    pcfRegSkid(S, key, pre, list);
    list.forEach(c => {
      const sk = PCF_SVC[c.l] || 'dem';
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
        pipe(sg, E[0], E[1], dn, mat, info(`Te ${PCF_IN[dn]} ${pre}-${c.l}`));
        pipe(sg, C, P, pdn(c.pb || c.b), mat, null);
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
        m.position.copy(E[0]).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(UP, d.normalize());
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
        o.material = yLoc > 1.30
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

  /* ========================================================================
     8. SISTEMA DE ANIMACIÓN DE FLUJOS P&ID
     ======================================================================== */
  const flowGroup = new THREE.Group();
  flowGroup.visible = false;
  scene.add(flowGroup);

  // Flecha 3D direccional unitaria (radio = 1, apunta a +Z para lookAt) + collar blanco en la base
  // para distinguir el sentido con alto contraste y envolver por fuera a caños de ½" hasta 4".
  const flowConeGeo = new THREE.ConeGeometry(1.0, 2.5, 14);
  flowConeGeo.rotateX(Math.PI / 2);
  flowConeGeo.translate(0, 0, 0.45);
  const flowRingGeo = new THREE.TorusGeometry(0.92, 0.16, 8, 16);
  flowRingGeo.translate(0, 0, -0.78);
  const flowRingMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const activeFlows = [];

  /* ---------- Flujos animados sobre la cañería real de los PCF (corrección 13/12/2026) ----------
     Los recorridos de flujo se habían escrito para la geometría vieja del skid. Ahora cada tramo se recalcula
     buscando el camino por la red de caños, válvulas y accesorios que efectivamente está dibujada en el skid,
     y se escala cada flecha al radio real del caño para que nunca quede tapada adentro. */
  const FLOW_NET = new Map();
  function flowNet(grp) {
    if (FLOW_NET.has(grp)) return FLOW_NET.get(grp);
    const segs = [];
    grp.traverse(m => {
      if (!m.isMesh || m.isInstancedMesh || !m.geometry || m.geometry.type !== 'CylinderGeometry') return;
      let p = m, L = null, hidden = false;
      while (p) { if (p.visible === false) hidden = true; if (!L && p.userData.layer) L = p.userData.layer; p = p.parent; }
      if (hidden || (L !== 'pip' && L !== 'val' && L !== 'obra' && L !== 'ais')) return;
      if (L === 'ais') return;
      const pr = m.geometry.parameters, h = pr.height;
      if (h < 0.015 || pr.radiusTop > 0.075) return;
      // eje del cilindro: el eje de la geometría puede venir rotado (cylX/cylZ); se toma el de mayor extensión
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      const bb = m.geometry.boundingBox, sz = bb.getSize(new V()), c = bb.getCenter(new V());
      const k = sz.x >= sz.y && sz.x >= sz.z ? 'x' : (sz.y >= sz.z ? 'y' : 'z');
      if (Math.abs(sz[k] - h) > 1e-3) return;          // sólo cilindros más largos que anchos
      const a = c.clone(), b = c.clone(); a[k] -= h / 2; b[k] += h / 2;
      segs.push({ a: a.applyMatrix4(m.matrixWorld), b: b.applyMatrix4(m.matrixWorld), r: Math.max(pr.radiusTop, pr.radiusBottom || 0), cuts: [] });
    });
    const net = { segs, built: false };
    FLOW_NET.set(grp, net);
    return net;
  }
  const lineTmp = new THREE.Line3();
  function nearestOnNet(net, p, maxD = 0.45) {
    let best = null, d = Infinity;
    net.segs.forEach(s => {
      lineTmp.set(s.a, s.b);
      const q = lineTmp.closestPointToPoint(p, true, new V()), dd = q.distanceTo(p);
      if (dd < d) { d = dd; best = { s, q }; }
    });
    return best && d < maxD ? best : null;
  }
  function buildGraph(net) {
    const nodes = [], adj = [];
    const node = p => {
      for (let i = 0; i < nodes.length; i++) if (nodes[i].distanceToSquared(p) < 1e-4) return i;
      nodes.push(p.clone()); adj.push([]); return nodes.length - 1;
    };
    const link = (i, j, w) => { if (i !== j) { adj[i].push([j, w]); adj[j].push([i, w]); } };
    // derivaciones (tees): un extremo que cae sobre el interior de otro tramo parte ese tramo
    net.segs.forEach(s => net.segs.forEach(o => {
      if (o === s) return;
      [o.a, o.b].forEach(e => {
        lineTmp.set(s.a, s.b);
        const q = lineTmp.closestPointToPoint(e, true, new V());
        if (q.distanceTo(e) < 0.05) s.cuts.push(q);
      });
    }));
    net.segs.forEach(s => {
      const dir = new V().subVectors(s.b, s.a), L = dir.length(); dir.normalize();
      const pts = [s.a, s.b, ...s.cuts].map(p => ({ p, t: new V().subVectors(p, s.a).dot(dir) }))
        .filter(o => o.t > -1e-3 && o.t < L + 1e-3).sort((x, y) => x.t - y.t);
      for (let i = 0; i < pts.length - 1; i++) link(node(pts[i].p), node(pts[i + 1].p), pts[i + 1].t - pts[i].t);
    });
    // codos, bridas y uniones: extremos cercanos de tramos distintos
    const ends = [];
    net.segs.forEach(s => { ends.push([node(s.a), s]); ends.push([node(s.b), s]); });
    for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) {
      if (ends[i][1] === ends[j][1]) continue;
      const d = nodes[ends[i][0]].distanceTo(nodes[ends[j][0]]);
      if (d < 0.17) link(ends[i][0], ends[j][0], d * 1.5 + 0.01);
    }
    net.nodes = nodes; net.adj = adj; net.node = node; net.link = link; net.built = true;
  }
  function netPath(net, i0, i1) {
    const n = net.nodes.length, dist = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1);
    const heap = [[0, i0]]; dist[i0] = 0;
    const push = x => { heap.push(x); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { const a = 2 * i + 1, b = a + 1; let m = i; if (a < heap.length && heap[a][0] < heap[m][0]) m = a; if (b < heap.length && heap[b][0] < heap[m][0]) m = b; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return t; };
    while (heap.length) {
      const [d, u] = pop();
      if (u === i1) break;
      if (d > dist[u]) continue;
      net.adj[u].forEach(([v, w]) => { if (d + w < dist[v]) { dist[v] = d + w; prev[v] = u; push([d + w, v]); } });
    }
    if (!isFinite(dist[i1])) return null;
    const out = []; for (let u = i1; u !== -1; u = prev[u]) out.push(net.nodes[u]);
    return { pts: out.reverse(), len: dist[i1] };
  }
  function routeFlow(pf) {
    if (pf.direct) return { pts: pf.pts.map(p => p.clone()), net: null };
    const raw = pf.pts.map(p => p.clone().applyMatrix4(pf.group.matrixWorld));
    let root = pf.group;
    while (root.parent && !root.parent.isScene) root = root.parent;
    const net = flowNet(root);
    if (!net.segs.length) return { pts: raw, net };
    const hits = raw.map(p => nearestOnNet(net, p));
    // extremo sin cañería cerca (p. ej. salida de 3" no montada): el flujo termina donde termina el caño real
    [0, hits.length - 1].forEach(i => { if (!hits[i]) hits[i] = nearestOnNet(net, raw[i], 3); });
    if (hits.some(h => !h)) return { pts: raw, net };
    if (!net.built) {
      // los puntos de todos los flujos se agregan como cortes antes de armar la red
      buildGraph(net);
    }
    const ids = hits.map(h => {
      const i = net.node(h.q);
      if (!net.adj[i].length) {
        // punto nuevo sobre un tramo: se lo conecta con los extremos del tramo
        net.link(i, net.node(h.s.a), h.q.distanceTo(h.s.a));
        net.link(i, net.node(h.s.b), h.q.distanceTo(h.s.b));
      }
      return i;
    });
    const out = [];
    for (let k = 0; k < ids.length - 1; k++) {
      const r = ids[k] === ids[k + 1] ? { pts: [net.nodes[ids[k]]], len: 0 } : netPath(net, ids[k], ids[k + 1]);
      const straight = raw[k].distanceTo(raw[k + 1]);
      const seg = (r && r.len < straight * 2.5 + 0.6) ? r.pts : [hits[k].q, hits[k + 1].q];
      seg.forEach((p, j) => { if (!(k > 0 && j === 0)) out.push(p.clone()); });
    }
    return { pts: out, net };
  }

  function makeFlowArrow(fMat) {
    const g = new THREE.Group();
    const cone = new THREE.Mesh(flowConeGeo, fMat);
    const ring = new THREE.Mesh(flowRingGeo, flowRingMat);
    cone.renderOrder = 10;
    ring.renderOrder = 10;
    g.add(cone, ring);
    return g;
  }

  pendingFlows.forEach(pf => {
    const routed = routeFlow(pf);
    const worldPts = routed.pts;
    const net = routed.net;
    // Calcular longitudes acumuladas y radio real del caño por tramo
    const segs = [];
    let totalLen = 0;
    const mid = new V();
    for (let i = 0; i < worldPts.length - 1; i++) {
      const len = worldPts[i].distanceTo(worldPts[i + 1]);
      if (len > 1e-4) {
        let pipeR = pf.r || 0.028;
        if (!pf.r && net && net.segs.length) {
          mid.lerpVectors(worldPts[i], worldPts[i + 1], 0.5);
          const hit = nearestOnNet(net, mid, 0.25);
          if (hit && hit.s && hit.s.r) pipeR = hit.s.r;
        }
        const arrowR = Math.max(0.028, pipeR * 1.15);
        segs.push({ a: worldPts[i], b: worldPts[i + 1], len, start: totalLen, pipeR, arrowR });
        totalLen += len;
      }
    }
    if (totalLen < 0.05) return;

    const isAir = pf.mode === 'air';
    const fMat = new THREE.MeshBasicMaterial({ color: pf.color });
    // Núcleo volumétrico de líquido dentro de la cañería translúcida
    const liqMat = new THREE.MeshStandardMaterial({
      color: pf.color, emissive: pf.color, emissiveIntensity: isAir ? 0.30 : 0.42,
      roughness: 0.22, metalness: 0.05, transparent: true,
      opacity: isAir ? 0.38 : 0.88, depthWrite: false
    });
    const liqGroup = new THREE.Group();
    const segDir = new V();
    for (let i = 0; i < segs.length; i++) {
      const sg = segs[i];
      const rLiq = Math.max(0.006, sg.pipeR * 0.72);
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(rLiq, rLiq, sg.len, 12), liqMat);
      cyl.position.lerpVectors(sg.a, sg.b, 0.5);
      segDir.subVectors(sg.b, sg.a).normalize();
      cyl.quaternion.setFromUnitVectors(UP, segDir);
      cyl.renderOrder = 6;
      liqGroup.add(cyl);
      if (i > 0) {
        const jnt = new THREE.Mesh(new THREE.SphereGeometry(rLiq, 10, 8), liqMat);
        jnt.position.copy(sg.a);
        jnt.renderOrder = 6;
        liqGroup.add(jnt);
      }
    }
    flowGroup.add(liqGroup);

    // Guía continua sutil sobre el eje (visible tenue cuando está bloqueado/vacío)
    const guideGeo = new THREE.BufferGeometry().setFromPoints(worldPts);
    const guideMat = new THREE.LineBasicMaterial({ color: pf.color, transparent: true, opacity: 0.16, depthTest: false });
    const guide = new THREE.Line(guideGeo, guideMat);
    guide.renderOrder = 11;
    flowGroup.add(guide);

    const count = Math.max(3, Math.min(28, Math.round(totalLen / 0.36)));
    const beads = [];
    for (let i = 0; i < count; i++) {
      const m = makeFlowArrow(fMat);
      flowGroup.add(m);
      beads.push({ mesh: m, offset: i / count });
    }
    activeFlows.push({
      id: pf.id || null, parentId: pf.parentId || null, parentAny: pf.parentAny || null,
      pumpTag: pf.pumpTag || null, requiresAnyPump: pf.requiresAnyPump || null,
      mixChem: pf.mixChem || null,
      mode: pf.mode, chem: pf.chem, color: pf.color, activeColor: pf.color,
      segs, totalLen, speed: pf.speed, beads, guide, fMat, liqGroup, liqMat,
      valves: [], flowing: true
    });
  });

  /* ---------- Simulador interactivo P&ID: Líquido en cañerías + Tanques + Válvulas + Bombas ---------- */
  flowGroup.userData.noRay = true; // el líquido, flechas y guías de flujo nunca bloquean el clic sobre válvulas o caños
  const SIM_VALVES = new Map(); // id -> { id, tag, name, area, obj, pos, open, beacon, mat }
  const SIM_PUMPS  = new Map(); // tag -> { id, tag, name, area, chem, obj, pos, running, stoppedByEmpty, beacon, mat }
  const simBeaconGroup = new THREE.Group();
  simBeaconGroup.visible = false;
  scene.add(simBeaconGroup);

  function ptSegDist(p, a, b) {
    const ab = new V().subVectors(b, a);
    const l2 = ab.lengthSq();
    if (l2 < 1e-8) return p.distanceTo(a);
    const t = Math.max(0, Math.min(1, new V().subVectors(p, a).dot(ab) / l2));
    return p.distanceTo(a.clone().addScaledVector(ab, t));
  }

  function makeSimBeacon(radius, isPump) {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: 0x22c55e, depthTest: false });
    const dot = new THREE.Mesh(new THREE.SphereGeometry(radius, 14, 12), mat);
    dot.renderOrder = 15;
    const halo = new THREE.Mesh(
      new THREE.RingGeometry(radius * 1.15, radius * 1.55, 20),
      new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0.9, depthTest: false })
    );
    halo.renderOrder = 14;
    if (isPump) {
      halo.rotation.x = -Math.PI / 2;
    }
    g.add(dot, halo);
    g.userData.halo = halo;
    return { group: g, mat };
  }

  // Recolectar automáticamente todas las válvulas (excluyendo retenciones pasivas) y las 4 bombas dosificadoras
  scene.updateMatrixWorld(true);
  const simValvePos = [];
  let simVidSeq = 0;
  scene.traverse(o => {
    const inf = o.userData && o.userData.info;
    if (!inf || o.userData.__pcfSkip) return;
    const title = inf.t || '';
    const tag = inf.tag || '';
    // 1) Bombas dosificadoras (P-1007A/B, P-1057A/B)
    const pm = title.match(/^Bomba dosificadora\s+(P-\d+[AB])/i);
    if (pm) {
      const pTag = pm[1].toUpperCase();
      if (SIM_PUMPS.has(pTag)) return;
      const bb = new THREE.Box3().setFromObject(o);
      if (bb.isEmpty()) return;
      const center = bb.getCenter(new V());
      const top = new V(center.x, bb.max.y + 0.08, center.z);
      const running = /A$/.test(pTag); // Por defecto: bomba A encendida, bomba B en reserva (apagada)
      const b = makeSimBeacon(0.052, true);
      b.group.position.copy(top);
      simBeaconGroup.add(b.group);
      const rec = {
        id: pTag, tag: pTag, name: title, area: inf.area || '',
        chem: /1057/.test(pTag) ? 'soda' : 'acid',
        obj: o, pos: center, running, stoppedByEmpty: false, beacon: b.group, mat: b.mat
      };
      b.group.userData.simBeaconOf = rec;
      b.group.traverse(m => { m.userData.simBeaconOf = rec; });
      SIM_PUMPS.set(pTag, rec);
      o.userData.simPumpId = pTag;
      o.traverse(m => { if (m.isMesh) m.userData.simPumpId = pTag; });
      return;
    }
    // 2) Válvulas operables (esféricas, diafragma, mariposa, globo, esclusa; excluye retenciones pasivas)
    const isValv = /v[áa]lvula|valv\./i.test(title) && !/retenci[oó]n/i.test(title) && !/^CK-/i.test(tag);
    if (!isValv) return;
    let hasMesh = false;
    o.traverse(m => { if (m.isMesh) hasMesh = true; });
    if (!hasMesh) return;
    const bb = new THREE.Box3().setFromObject(o);
    if (bb.isEmpty()) return;
    const center = bb.getCenter(new V());
    // Evitar duplicados si una válvula tiene subpiezas con info en la misma posición
    if (simValvePos.some(p => p.distanceTo(center) < 0.06)) return;
    simValvePos.push(center);
    const vid = tag || `VALV-${++simVidSeq}`;
    const b = makeSimBeacon(0.026, false);
    b.group.position.set(center.x, bb.max.y + 0.045, center.z);
    simBeaconGroup.add(b.group);
    const rec = {
      id: vid, tag: tag || vid, name: title, area: inf.area || '',
      obj: o, pos: center, open: true, beacon: b.group, mat: b.mat
    };
    b.group.userData.simBeaconOf = rec;
    b.group.traverse(m => { m.userData.simBeaconOf = rec; });
    SIM_VALVES.set(vid, rec);
    o.userData.simValveId = vid;
    o.traverse(m => { if (m.isMesh) m.userData.simValveId = vid; });
  });

  // Recolectar mallas de cañerías (pip + obra) para volverlas apenas translúcidas al activar flujos P&ID
  const flowPipeMeshes = [];
  (function collectFlowPipes() {
    scene.traverse(m => {
      if (!m.isMesh || m.isInstancedMesh || !m.geometry) return;
      const gt = m.geometry.type;
      if (gt !== 'CylinderGeometry' && gt !== 'TorusGeometry' && gt !== 'SphereGeometry') return;
      let p = m, layer = null, skip = false;
      while (p) {
        if (p === flowGroup || p === simBeaconGroup) { skip = true; break; }
        if (p.userData) {
          if (p.userData.noRay || p.userData.simValveId || p.userData.simPumpId) { skip = true; break; }
          if (p.userData.layer && !layer) layer = p.userData.layer;
        }
        p = p.parent;
      }
      if (skip || (layer !== 'pip' && layer !== 'obra')) return;
      // Excluir discos de brida (altura muy corta respecto al radio) para que las bridas se mantengan definidas
      if (gt === 'CylinderGeometry') {
        const pr = m.geometry.parameters;
        if (pr && pr.height < pr.radiusTop * 0.9 && pr.radiusTop > 0.042) return;
      }
      flowPipeMeshes.push(m);
    });
  })();

  function getFlowGhostMat(orig) {
    if (!orig) return orig;
    if (!orig.__flowGhost) {
      const g = orig.clone();
      g.transparent = true;
      g.opacity = 0.34;
      g.depthWrite = false;
      if (g.roughness !== undefined) g.roughness = 0.28;
      if (g.metalness !== undefined) g.metalness = 0.14;
      g.needsUpdate = true;
      orig.__flowGhost = g;
    }
    return orig.__flowGhost;
  }

  let pipesTranslucent = false;
  function setPipeFlowTranslucency(on) {
    if (pipesTranslucent === on) return;
    pipesTranslucent = on;
    for (let i = 0; i < flowPipeMeshes.length; i++) {
      const m = flowPipeMeshes[i];
      if (on) {
        if (!m.userData.__origFlowMat) m.userData.__origFlowMat = m.material;
        m.material = getFlowGhostMat(m.userData.__origFlowMat);
      } else if (m.userData.__origFlowMat) {
        m.material = m.userData.__origFlowMat;
      }
    }
  }

  function updateTankLiquidMesh(tk) {
    if (!tk) return;
    const lv = Math.max(0, Math.min(1, tk.level));
    const h = Math.max(0.002, lv * tk.maxH);
    tk.body.scale.set(1, h, 1);
    tk.body.position.y = 0.01 + h / 2;
    tk.surface.position.y = 0.01 + h;
    const vis = lv > 0.002;
    tk.body.visible = vis;
    tk.surface.visible = vis;
  }
  ['acid', 'soda'].forEach(k => updateTankLiquidMesh(SIM_TANKS[k]));

  // Vincular geométricamente cada válvula a los tramos de flujo P&ID que pasan por ella (radio ≤ 160 mm)
  const flowById = new Map();
  activeFlows.forEach(f => {
    if (f.id) flowById.set(f.id, f);
    const matched = [];
    SIM_VALVES.forEach(v => {
      for (let i = 0; i < f.segs.length; i++) {
        if (ptSegDist(v.pos, f.segs[i].a, f.segs[i].b) <= 0.16) {
          matched.push(v);
          break;
        }
      }
    });
    f.valves = matched;
  });

  function tankHasLiquid(ch) {
    const tk = SIM_TANKS[ch];
    return !tk || tk.level > 0.002;
  }

  function flowNeedsTank(f) {
    if (!f.chem) return false;
    if (f.pumpTag) return true;
    if (f.id && (f.id.startsWith('suc_') || f.id.startsWith('ret_') || f.id.startsWith('vac_sump_'))) return true;
    if (f.mode === 'vac') return true;
    return false;
  }

  let simOnChange = null;
  let simOnModeChange = null;
  function evalSimFlows() {
    // 1) Actualizar balizas 3D de válvulas y bombas
    SIM_VALVES.forEach(v => {
      v.mat.color.setHex(v.open ? 0x22c55e : 0xef4444);
      v.beacon.scale.setScalar(v.open ? 0.85 : 1.35);
    });
    SIM_PUMPS.forEach(p => {
      p.mat.color.setHex(p.running ? 0x22c55e : 0xef4444);
      p.beacon.scale.setScalar(p.running ? 1.15 : 0.9);
    });

    // 2) Evaluar qué flujos circulan en 5 pasadas para propagar dependencias aguas arriba → aguas abajo
    activeFlows.forEach(f => { f.flowing = true; });
    for (let pass = 0; pass < 5; pass++) {
      activeFlows.forEach(f => {
        let ok = f.valves.every(v => v.open);
        if (ok && flowNeedsTank(f) && !tankHasLiquid(f.chem)) {
          ok = false;
        }
        if (ok && f.pumpTag) {
          const p = SIM_PUMPS.get(f.pumpTag);
          ok = !!(p && p.running);
        }
        if (ok && f.requiresAnyPump) {
          const ch = f.requiresAnyPump;
          if (f.id && f.id.startsWith('ret_')) {
            // El retorno al tanque circula sólo si alguna bomba de ese skid tiene su tramo de retorno activo
            ok = activeFlows.some(pf => pf.chem === ch && pf.mode === 'ret' && pf.pumpTag && pf.flowing);
          } else {
            // La succión desde el tanque circula si alguna bomba de ese skid está encendida y hay líquido en el tanque
            let anyRun = false;
            SIM_PUMPS.forEach(p => { if (p.chem === ch && p.running) anyRun = true; });
            ok = anyRun && tankHasLiquid(ch);
          }
        }
        if (ok && f.parentId) {
          const par = flowById.get(f.parentId);
          if (par && !par.flowing) ok = false;
        }
        if (ok && f.parentAny) {
          ok = f.parentAny.some(pid => {
            const par = flowById.get(pid);
            return par && par.flowing;
          });
        }
        f.flowing = ok;
      });
    }

    // 3) Calcular color real del líquido según lo que realmente circula en cada zona y actualizar mallas
    const tmpCol = new THREE.Color();
    const whiteCol = new THREE.Color(0xffffff);
    activeFlows.forEach(f => {
      const modeMatch = flowMode === 'all' || flowMode === f.mode;
      let col = f.color;
      if (f.mixChem || f.id === 'soda_out_main' || (f.id && f.id.startsWith('soda_out_br_'))) {
        const ch = f.mixChem || f.chem;
        const hasWater = !!(flowById.get('dem_post_' + ch) && flowById.get('dem_post_' + ch).flowing);
        const hasChem = activeFlows.some(pf => pf.chem === ch && pf.mode === 'dil' && pf.pumpTag && pf.flowing);
        if (hasWater && hasChem) col = ch === 'soda' ? SVC.sdil.c : SVC.adil.c;
        else if (hasWater) col = SVC.dem.c;
        else if (hasChem) col = ch === 'soda' ? SVC.s48.c : SVC.a98.c;
      } else if (f.mode === 'vac' && f.chem) {
        col = f.chem === 'soda' ? SVC.s48.c : SVC.a98.c;
      }
      f.activeColor = col;

      if (f.liqGroup) {
        f.liqGroup.visible = modeMatch && f.flowing;
        if (f.liqGroup.visible) {
          f.liqMat.color.setHex(col);
          f.liqMat.emissive.setHex(col);
        }
      }
      if (f.fMat) {
        tmpCol.setHex(col).lerp(whiteCol, 0.26);
        f.fMat.color.copy(tmpCol);
      }
      if (f.guide) {
        f.guide.visible = modeMatch && !f.flowing;
        if (f.guide.visible) {
          f.guide.material.color.setHex(0x94a3b8);
          f.guide.material.opacity = 0.16;
        }
      }
      f.beads.forEach(b => { b.mesh.visible = modeMatch && f.flowing; });
    });
    if (window.__requestRender) window.__requestRender(3);
    if (simOnChange) simOnChange();
  }

  let flowMode = 'off'; // 'off' | 'all' | 'dil' | 'ret' | 'vac' | 'air'
  function setFlowMode(mode) {
    const wasOff = flowMode === 'off';
    flowMode = mode;
    const active = mode !== 'off';
    window.__flowsOn = active;   // render bajo demanda: con flujos encendidos se dibuja siempre
    const showFlows = active && explodeT <= 0.005;
    flowGroup.visible = showFlows;
    simBeaconGroup.visible = showFlows;
    if (!xrayActive) setPipeFlowTranslucency(active);

    // Al activar el modo P&ID desde apagado, arrancar con ambos tanques llenos (100%) y visibles
    if (active && wasOff) {
      ['acid', 'soda'].forEach(k => {
        const tk = SIM_TANKS[k];
        if (!tk) return;
        tk.level = 1.0;
        tk.empty = false;
        tk.draining = false;
        updateTankLiquidMesh(tk);
      });
      SIM_PUMPS.forEach(p => {
        if (p.stoppedByEmpty) { p.running = true; p.stoppedByEmpty = false; }
      });
    }
    ['acid', 'soda'].forEach(k => {
      if (SIM_TANKS[k]) SIM_TANKS[k].group.visible = active;
    });
    if (simOnModeChange) simOnModeChange(active);
    evalSimFlows();
    if (active) updateFlows(0);
    if (window.__requestRender) window.__requestRender(3);
  }

  const simApi = {
    isActive: () => flowMode !== 'off',
    getValve: id => SIM_VALVES.get(id) || null,
    getPump: tag => SIM_PUMPS.get(tag) || null,
    toggleValve(id) {
      const v = SIM_VALVES.get(id);
      if (!v) return null;
      v.open = !v.open;
      evalSimFlows();
      return v;
    },
    togglePump(tag) {
      const p = SIM_PUMPS.get(tag);
      if (!p) return null;
      // Si el tanque de este skid está vacío, no permite encender la bomba en seco
      if (!p.running && !tankHasLiquid(p.chem)) return p;
      p.running = !p.running;
      p.stoppedByEmpty = false;
      evalSimFlows();
      return p;
    },
    refillTanks(which = 'all') {
      const keys = which === 'all' ? ['acid', 'soda'] : [which];
      keys.forEach(k => {
        const tk = SIM_TANKS[k];
        if (!tk) return;
        tk.level = 1.0;
        tk.empty = false;
        updateTankLiquidMesh(tk);
        SIM_PUMPS.forEach(p => {
          if (p.chem === k && p.stoppedByEmpty) {
            p.running = true;
            p.stoppedByEmpty = false;
          }
        });
      });
      evalSimFlows();
    },
    reset() {
      SIM_VALVES.forEach(v => { v.open = true; });
      SIM_PUMPS.forEach(p => { p.running = /A$/.test(p.tag); p.stoppedByEmpty = false; });
      ['acid', 'soda'].forEach(k => {
        const tk = SIM_TANKS[k];
        if (!tk) return;
        tk.level = 1.0;
        tk.empty = false;
        tk.draining = false;
        updateTankLiquidMesh(tk);
      });
      evalSimFlows();
    },
    summary() {
      let closedValves = 0;
      SIM_VALVES.forEach(v => { if (!v.open) closedValves++; });
      const pumps = Array.from(SIM_PUMPS.values()).map(p => ({
        tag: p.tag, chem: p.chem, running: p.running,
        tankEmpty: !tankHasLiquid(p.chem)
      }));
      const tanks = ['acid', 'soda'].map(k => {
        const tk = SIM_TANKS[k];
        return tk ? {
          chem: k, tag: tk.tag, name: tk.name,
          level: tk.level, pct: Math.round(tk.level * 100),
          empty: tk.empty, draining: tk.draining, color: tk.color
        } : null;
      }).filter(Boolean);
      const anyEmpty = tanks.some(t => t.empty);
      const allEmpty = tanks.length > 0 && tanks.every(t => t.empty);
      return { pumps, tanks, anyEmpty, allEmpty, closedValves, totalValves: SIM_VALVES.size };
    },
    onChange(fn) { simOnChange = fn; },
    onModeChange(fn) { simOnModeChange = fn; }
  };

  let flowPhase = 0;
  let simHudAccum = 0;
  function updateFlows(dt) {
    if (flowMode === 'off') return;
    flowPhase += dt;
    // Pulso sutil en las balizas de bombas encendidas y orientación de halos de válvulas hacia la cámara
    const pulse = 1.05 + 0.22 * Math.sin(flowPhase * 5.2);
    SIM_PUMPS.forEach(p => {
      if (p.running) p.beacon.scale.setScalar(pulse);
    });
    SIM_VALVES.forEach(v => {
      if (v.beacon.userData.halo) v.beacon.userData.halo.quaternion.copy(perspCam.quaternion);
    });

    // Consumo real de líquido en los tanques TK-01 (Ácido) y TK-02 (Soda)
    let tankEmptied = false;
    let anyDraining = false;
    const stepDt = Math.min(Math.max(dt, 0), 0.1);
    ['acid', 'soda'].forEach(ch => {
      const tk = SIM_TANKS[ch];
      if (!tk) return;
      let rate = 0;
      if (tk.level > 0.002) {
        // Dosificación hacia línea de dilución (L01) consume tanque
        if (flowMode === 'all' || flowMode === 'dil') {
          activeFlows.forEach(f => {
            if (f.chem === ch && f.mode === 'dil' && f.pumpTag && f.flowing) rate += 0.025;
          });
        }
        // Vaciado hacia resumidero de batea consume tanque
        if (flowMode === 'all' || flowMode === 'vac') {
          const vSump = flowById.get('vac_sump_' + ch);
          if (vSump && vSump.flowing) rate += 0.035;
        }
      }
      tk.draining = rate > 0 && tk.level > 0.002;
      if (tk.draining && stepDt > 0) {
        anyDraining = true;
        tk.level = Math.max(0, tk.level - rate * stepDt);
        updateTankLiquidMesh(tk);
        if (tk.level <= 0.002) {
          tk.level = 0;
          tk.empty = true;
          tk.draining = false;
          updateTankLiquidMesh(tk);
          // Protección marcha en seco: detener bombas de ese tanque al vaciarse
          SIM_PUMPS.forEach(p => {
            if (p.chem === ch && p.running) {
              p.running = false;
              p.stoppedByEmpty = true;
            }
          });
          tankEmptied = true;
        }
      }
      // Brillo sutil en la superficie del líquido
      if (tk.surface && tk.surface.visible) {
        tk.surface.material.opacity = 0.84 + 0.08 * Math.sin(flowPhase * 3.0 + (ch === 'soda' ? 1.5 : 0));
      }
    });

    if (tankEmptied) {
      evalSimFlows();
    } else if (anyDraining) {
      simHudAccum += stepDt;
      if (simHudAccum >= 0.25) {
        simHudAccum = 0;
        if (simOnChange) simOnChange();
      }
    }

    activeFlows.forEach(f => {
      if (!f.flowing || !f.beads[0].mesh.visible) return;
      for (let i = 0; i < f.beads.length; i++) {
        const b = f.beads[i];
        const dist = ((b.offset + (flowPhase * f.speed) / f.totalLen) % 1) * f.totalLen;
        let seg = f.segs[f.segs.length - 1];
        for (let j = 0; j < f.segs.length; j++) {
          if (dist <= f.segs[j].start + f.segs[j].len) { seg = f.segs[j]; break; }
        }
        const t = Math.max(0, Math.min(1, (dist - seg.start) / seg.len));
        b.mesh.position.lerpVectors(seg.a, seg.b, t);
        b.mesh.lookAt(seg.b);
        b.mesh.scale.setScalar(seg.arrowR);
      }
    });
  }

  /* Desactivar castShadow en plateas para sombras más limpias */
  scene.traverse(o => {
    if (o.isMesh && o.userData.layer === 'civ' && o.material !== WALL && o.material !== GRATE) {
      o.castShadow = false;
    }
  });

  /* ---------- DETALLE: espárragos y tuercas ASME B16.5 Cl.150 en todas las uniones bridadas ----------
     Se buscan las bridas ya modeladas (cilindros con el diámetro exterior B16.5 de cada DN), se agrupan las que
     están enfrentadas (coaxiales y en contacto) y en cada unión se ponen espárragos y tuercas hexagonales con el
     círculo de pernos, cantidad y diámetro de la norma. Las bridas de válvula sueltas también los llevan; un extremo
     de caño con brida sin contraparte (por ejemplo una conexión que espera la válvula) queda sin bulones.
     Todo va en InstancedMesh por capa: muchas piezas con pocas llamadas de dibujo. */
  (function boltPass() {
    const B165 = [ // OD brida, círculo de pernos, cantidad, diámetro espárrago (m)
      [0.089, 0.0603, 4, 0.0127], [0.099, 0.0699, 4, 0.0127], [0.108, 0.0794, 4, 0.0127], [0.117, 0.0889, 4, 0.0127],
      [0.127, 0.0984, 4, 0.0127], [0.152, 0.1207, 4, 0.0159], [0.190, 0.1524, 4, 0.0159], [0.229, 0.1905, 8, 0.0159]
    ];
    const NUT_AF = { 0.0127: 0.0222, 0.0159: 0.027 };
    scene.updateMatrixWorld(true);
    const fl = [];
    const tmpS = new V(), tmpQ = new THREE.Quaternion();
    scene.traverse(m => {
      if (!m.isMesh || m.isInstancedMesh || !m.geometry || m.geometry.type !== 'CylinderGeometry') return;
      const pr = m.geometry.parameters;
      if (Math.abs(pr.radiusTop - pr.radiusBottom) > 1e-6) return;
      const spec = B165.find(s => Math.abs(s[0] / 2 - pr.radiusTop) < 0.0008);
      if (!spec) return;
      const t = pr.height;
      if (t < 0.012 || t > 0.09 || t > 0.75 * spec[0]) return;
      let layer = null, ok = true, p = m;
      while (p) {
        if (p.visible === false) ok = false;
        const l = p.userData && p.userData.layer;
        if (l && !layer) layer = l;
        if (l === 'int' || l === 'tie') ok = false;
        p = p.parent;
      }
      if (!ok) return;
      m.matrixWorld.decompose(new V(), tmpQ, tmpS);
      if (Math.abs(tmpS.x - 1) > 0.01 || Math.abs(tmpS.y - 1) > 0.01 || Math.abs(tmpS.z - 1) > 0.01) return;
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      const bb = m.geometry.boundingBox, sz = bb.getSize(new V());
      const ax = sz.x < sz.y && sz.x < sz.z ? new V(1, 0, 0) : (sz.y < sz.z ? new V(0, 1, 0) : new V(0, 0, 1));
      const c = bb.getCenter(new V()).applyMatrix4(m.matrixWorld);
      ax.applyQuaternion(tmpQ).normalize();
      fl.push({ m, spec, t, c, ax, layer: layer || 'pip', v: !!m.userData.vflg, parent: fl.length });
    });
    const find = i => (fl[i].parent === i ? i : (fl[i].parent = find(fl[i].parent)));
    for (let i = 0; i < fl.length; i++) {
      for (let j = i + 1; j < fl.length; j++) {
        const a = fl[i], b = fl[j];
        if (Math.abs(a.ax.dot(b.ax)) < 0.995) continue;
        const d = new V().subVectors(b.c, a.c), ax = d.dot(a.ax);
        const lat = d.clone().addScaledVector(a.ax, -ax).length();
        if (lat > 0.004) continue;
        if (Math.abs(ax) > (a.t + b.t) / 2 + 0.012) continue;
        if (Math.abs(a.spec[0] - b.spec[0]) > 0.003) continue;
        fl[find(j)].parent = find(i);
      }
    }
    const groups = new Map();
    fl.forEach((f, i) => { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(f); });
    const PRIO = ['obra', 'val', 'pip', 'tk'];
    const byLayer = {};
    const JOINTS = [];   // uniones con bulones (para el MTO del panel)
    groups.forEach(gr => {
      if (gr.length === 1 && !gr[0].v) return;               // extremo de caño sin contraparte
      const ax = gr[0].ax, o = gr[0].c;
      let lo = Infinity, hi = -Infinity;
      const lat = new V();
      gr.forEach(f => {
        const s = new V().subVectors(f.c, o).dot(ax);
        lo = Math.min(lo, s - f.t / 2); hi = Math.max(hi, s + f.t / 2);
        lat.add(f.c.clone().addScaledVector(ax, -new V().subVectors(f.c, o).dot(ax)));
      });
      lat.multiplyScalar(1 / gr.length);
      const spec = gr.reduce((a, f) => (f.spec[0] > a[0] ? f.spec : a), gr[0].spec);
      const [, bc, n, d] = spec, af = NUT_AF[d], nh = d;
      const layer = PRIO.find(l => gr.some(f => f.layer === l)) || gr[0].layer;
      const ref = Math.abs(ax.y) > 0.9 ? new V(1, 0, 0) : new V(0, 1, 0);
      const e1 = ref.addScaledVector(ax, -ref.dot(ax)).normalize(), e2 = new V().crossVectors(ax, e1);
      const span = hi - lo, studL = span + 2 * (nh + 0.4 * d), mid = lat.clone().addScaledVector(ax, (lo + hi) / 2);
      const L = byLayer[layer] || (byLayer[layer] = { studs: [], nuts: [] });
      JOINTS.push(Object.defineProperties({ od: spec[0], n, d, L: studL, x: mid.x, layer }, { m: { value: (gr.find(f => f.layer === layer) || gr[0]).m, enumerable: false }, ms: { value: gr.map(f => f.m), enumerable: false }, p: { value: mid.clone(), enumerable: false }, ax: { value: ax.clone(), enumerable: false } }));
      for (let k = 0; k < n; k++) {
        const a = (k + 0.5) * Math.PI * 2 / n;
        const off = e1.clone().multiplyScalar(Math.cos(a) * bc / 2).addScaledVector(e2, Math.sin(a) * bc / 2);
        const q = new THREE.Quaternion().setFromUnitVectors(UP, ax);
        L.studs.push({ p: mid.clone().add(off), q, s: new V(d / 2, studL, d / 2) });
        [lo - nh / 2, hi + nh / 2].forEach(sa => {
          L.nuts.push({ p: lat.clone().addScaledVector(ax, sa).add(off), q, s: new V(af / Math.sqrt(3), nh, af / Math.sqrt(3)) });
        });
      }
    });
    const studMat = M(0x90979e, { metalness: 0.90, roughness: 0.28, envMapIntensity: 1.22 }); // B7 zincado
    const nutMat = M(0x5d646b, { metalness: 0.85, roughness: 0.34, envMapIntensity: 1.15 });  // 2H
    const studGeo = new THREE.CylinderGeometry(1, 1, 1, 8);
    const nutGeo = new THREE.CylinderGeometry(1, 1, 1, 6);
    const mtx = new THREE.Matrix4();
    let nBolts = 0;
    Object.entries(byLayer).forEach(([layer, L]) => {
      [[L.studs, studGeo, studMat], [L.nuts, nutGeo, nutMat]].forEach(([arr, geo, mat]) => {
        if (!arr.length) return;
        const im = new THREE.InstancedMesh(geo, mat, arr.length);
        arr.forEach((it, i) => im.setMatrixAt(i, mtx.compose(it.p, it.q, it.s)));
        im.instanceMatrix.needsUpdate = true;
        im.computeBoundingSphere && im.computeBoundingSphere();
        // Bulones de 12–16 mm no proyectan sombra útil en shadowMap de 18 m, pero sí la reciben (ahorro GPU móvil)
        im.castShadow = false; im.receiveShadow = true;
        im.userData.layer = layer; im.userData.bolts = 1;
        im.raycast = () => {};
        scene.add(im);
      });
      nBolts += L.studs.length;
    });
    window.__bolts = { flanges: fl.length, joints: groups.size, studs: nBolts, list: JOINTS };
  })();

  /* ---------- OPTIMIZACIÓN: fusión de sub-mallas cosméticas repetidas (casquillos SW, esferas codo, tuercas anclaje) ----------
     Agrupa mallas sin userData.info dentro de su mismo grupo padre por (capa + material), manteniendo intactos
     el raycasting, los Tags P&ID, el Torqueo de Bridas (JOINTS) y el semáforo de avance/Test Pack. */
  (function optPass() {
    const jointMeshes = new Set();
    ((window.__bolts && window.__bolts.list) || []).forEach(j => {
      if (j.m) jointMeshes.add(j.m);
      if (j.ms) j.ms.forEach(m => jointMeshes.add(m));
    });
    const dynGroups = new Set([flowGroup, simBeaconGroup]);
    Object.values(SIM_TANKS).forEach(tk => { if (tk && tk.group) dynGroups.add(tk.group); });
    const inDyn = o => { for (let p = o; p; p = p.parent) if (dynGroups.has(p)) return true; return false; };

    const buckets = new Map();
    scene.updateMatrixWorld(true);
    scene.traverse(m => {
      if (!m.isMesh || m.isInstancedMesh || !m.parent || !m.geometry) return;
      if (m.children.length > 0) return;
      const u = m.userData || {};
      if (u.info || u.vflg || u.keep || u.bolts || u.pipeLen) return;
      if (jointMeshes.has(m) || inDyn(m)) return;
      const mat = m.material;
      if (!mat || Array.isArray(mat) || mat.map) return;
      const key = `${m.parent.uuid}|${u.layer || ''}|${mat.uuid}|${m.castShadow ? 1 : 0}|${m.receiveShadow ? 1 : 0}`;
      let b = buckets.get(key);
      if (!b) { b = { parent: m.parent, layer: u.layer || null, mat, cs: m.castShadow, rs: m.receiveShadow, list: [] }; buckets.set(key, b); }
      b.list.push(m);
    });

    let mergedCount = 0, batches = 0;
    const mat4 = new THREE.Matrix4();
    buckets.forEach(b => {
      if (b.list.length < 2) return;
      const geos = [];
      let n = 0;
      b.list.forEach(m => {
        m.updateMatrix();
        const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        mat4.copy(m.matrix);
        g.applyMatrix4(mat4);
        n += g.attributes.position.count;
        geos.push(g);
      });
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
      let o = 0;
      geos.forEach(g => {
        const c = g.attributes.position.count;
        pos.set(g.attributes.position.array, o * 3);
        if (g.attributes.normal) nor.set(g.attributes.normal.array, o * 3);
        if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
        o += c;
        g.dispose();
      });
      const mergedGeo = new THREE.BufferGeometry();
      mergedGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      mergedGeo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      mergedGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      mergedGeo.computeBoundingSphere();
      mergedGeo.computeBoundingBox();
      const mesh = new THREE.Mesh(mergedGeo, b.mat);
      mesh.castShadow = b.cs;
      mesh.receiveShadow = b.rs;
      if (b.layer) mesh.userData.layer = b.layer;
      b.list.forEach(m => b.parent.remove(m));
      b.parent.add(mesh);
      mergedCount += b.list.length;
      batches++;
    });
    window.__optStats = { mergedMeshes: mergedCount, batches, drawCallsSaved: mergedCount - batches, cachedGeos: GEO_CACHE.size };
  })();

  /* ---------- DETALLE: materiales realistas con reflejos de ambiente (PMREMGenerator + sala industrial tipo RoomEnvironment) ---------- */
  const PBR = { env: null, base: { h: hemi.intensity, s: sun.intensity, f: fill.intensity, r: rim.intensity } };
  function roomEnvScene() {
    const s = new THREE.Scene();
    const geo = new THREE.BoxGeometry();
    const room = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xd8dfe8, roughness: 0.9, side: THREE.BackSide }));
    room.position.set(-0.757, 13.219, 0.717); room.scale.set(31.713, 28.305, 28.591); s.add(room);
    const pl = new THREE.PointLight(0xfffaf0, 900, 28, 2); pl.position.set(0.418, 16.199, 0.300); s.add(pl);
    const bm = new THREE.MeshStandardMaterial({ color: 0x9aa4b0, roughness: 0.85 });
    [[-10.906, 2.009, 1.846, -0.195, 2.328, 7.905, 4.651], [-5.607, -0.754, -0.758, 0.994, 1.970, 1.534, 3.955],
     [6.167, 0.857, 7.803, 0.561, 3.927, 6.285, 3.687], [-2.017, 0.018, 6.124, 0.333, 2.002, 4.566, 2.064],
     [2.291, -0.756, -2.621, -0.286, 1.546, 1.552, 1.496], [-2.193, -0.369, -5.547, 0.516, 3.875, 3.487, 2.986]]
      .forEach(([x, y, z, r, a, b, c]) => { const m = new THREE.Mesh(geo, bm); m.position.set(x, y, z); m.rotation.y = r; m.scale.set(a, b, c); s.add(m); });
    const lm = (i, hex = 0xffffff) => { const m = new THREE.MeshBasicMaterial({ color: hex }); m.color.multiplyScalar(i); return m; };
    // Paneles de luz con contraste cielo frío (cenital) + luz cálida lateral para reflejos limpios en cañerías INOX/A53B/CPVC
    [[48, -16.116, 14.37, 8.208, 0.1, 2.428, 2.739, 0xfff4e4], [48, -16.109, 18.021, -8.207, 0.1, 2.425, 2.751, 0xfff4e4],
     [22, 14.904, 12.198, -1.832, 0.15, 4.265, 6.331, 0xdceaff], [42, -0.462, 8.89, 14.520, 4.38, 5.441, 0.088, 0xeef4ff],
     [24, 3.235, 11.486, -12.541, 2.5, 2.0, 0.1, 0xe4eeff], [95, 0.0, 20.0, 0.0, 6.0, 0.1, 2.2, 0xf2f7ff]]
      .forEach(([i, x, y, z, a, b, c, hex]) => { const m = new THREE.Mesh(geo, lm(i, hex)); m.position.set(x, y, z); m.scale.set(a, b, c); s.add(m); });
    return s;
  }
  function setPBR(on) {
    if (on && !PBR.env) {
      try {
        const pm = new THREE.PMREMGenerator(renderer);
        PBR.env = pm.fromScene(roomEnvScene(), 0.04).texture;
        pm.dispose();
      } catch (e) { PBR.env = null; }
    }
    const ok = on && PBR.env;
    scene.environment = ok ? PBR.env : null;
    renderer.toneMapping = ok ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
    renderer.toneMappingExposure = ok ? 1.08 : 1;
    hemi.intensity = ok ? 0.52 : PBR.base.h;
    sun.intensity = ok ? 2.25 : PBR.base.s;
    fill.intensity = ok ? 0.34 : PBR.base.f;
    rim.intensity = ok ? 0.42 : PBR.base.r * 0.6;
    scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); });
  }
  const pbrChk = document.getElementById('pbrOn');
  if (pbrChk) pbrChk.addEventListener('change', e => setPBR(e.target.checked));
  setPBR(!pbrChk || pbrChk.checked);

  /* ---------- Diagnóstico liviano de rendimiento GPU (para consola y QA) ---------- */
  window.__perfStats = () => ({
    drawCalls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    geometries: renderer.info.memory.geometries,
    textures: renderer.info.memory.textures,
    opt: window.__optStats || null,
    bolts: window.__bolts ? { flanges: window.__bolts.flanges, joints: window.__bolts.joints, studs: window.__bolts.studs } : null
  });

  /* ---------- Modo Rayos X (envolventes civil/estructura/tanques translúcidos; cañerías y válvulas opacas) ---------- */
  const XRAY_LAYERS = new Set(['civ', 'env', 'bas', 'tk', 'est']);
  const xraySaved = new Map();     // mesh -> original material
  const xrayMatCache = new WeakMap();
  let xrayActive = false;
  function layerOfMesh(m) {
    for (let p = m; p && p !== scene; p = p.parent) {
      if (p.userData && p.userData.layer) return p.userData.layer;
    }
    return null;
  }
  function getXrayMat(orig) {
    let xm = xrayMatCache.get(orig);
    if (!xm) {
      xm = new THREE.MeshStandardMaterial({
        color: orig.color ? orig.color.clone() : new THREE.Color(0x94a3b8),
        roughness: 0.65,
        metalness: 0.05,
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
        side: orig.side ?? THREE.FrontSide
      });
      xrayMatCache.set(orig, xm);
    }
    return xm;
  }
  const xrayApi = {
    isActive: () => xrayActive,
    set(on) {
      const next = !!on;
      if (next === xrayActive) return;
      xrayActive = next;
      if (next) {
        if (pipesTranslucent) setPipeFlowTranslucency(false);
        scene.traverse(m => {
          if (!m.isMesh || m.isInstancedMesh || !m.material || Array.isArray(m.material)) return;
          if (m.userData && (m.userData.bolts || m.userData.isSectionGuide)) return;
          const lyr = layerOfMesh(m);
          if (!XRAY_LAYERS.has(lyr)) return;
          if (!xraySaved.has(m)) xraySaved.set(m, m.material);
          m.material = getXrayMat(m.material);
        });
      } else {
        xraySaved.forEach((origMat, m) => { m.material = origMat; });
        xraySaved.clear();
        if (flowMode !== 'off') setPipeFlowTranslucency(true);
      }
      if (window.__requestRender) window.__requestRender(3);
    }
  };

  /* ---------- Vista explosionada escalonada (Exploder: obra → tanques → bases → skids) ---------- */
  const explodeParts = [];
  if (obraG) explodeParts.push({ obj: obraG, base: obraG.position.clone(), delta: new V(0, 0.78, 0), stage: 0 });
  SETS.forEach(S => {
    if (S.tg) explodeParts.push({ obj: S.tg, base: S.tg.position.clone(), delta: new V(0, 1.15, 0), stage: 1 });
    if (S.bg) explodeParts.push({ obj: S.bg, base: S.bg.position.clone(), delta: new V(0, 0.36, 0), stage: 2 });
    if (S.sg) explodeParts.push({ obj: S.sg, base: S.sg.position.clone(), delta: new V(S.isSoda ? 0.68 : -0.68, 0.45, 0), stage: 3 });
  });
  const boltMeshes = [];
  scene.traverse(o => { if (o.isInstancedMesh && o.userData && o.userData.bolts) boltMeshes.push(o); });
  let explodeT = 0;
  const smoothstep = x => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };
  const explodeApi = {
    get: () => explodeT,
    set(t) {
      explodeT = Math.max(0, Math.min(1, Number(t) || 0));
      const maxStage = 3;
      const span = 1 / (1 + maxStage * 0.45);
      explodeParts.forEach(p => {
        const start = p.stage * 0.45 * span;
        const k = smoothstep((explodeT - start) / span);
        p.obj.position.copy(p.base).addScaledVector(p.delta, k);
      });
      const hideBolts = explodeT > 0.005;
      boltMeshes.forEach(im => {
        if (hideBolts) {
          if (im.userData.__prevVis === undefined) im.userData.__prevVis = im.visible;
          im.visible = false;
        } else if (im.userData.__prevVis !== undefined) {
          im.visible = im.userData.__prevVis;
          delete im.userData.__prevVis;
        }
      });
      const showFlows = flowMode !== 'off' && !hideBolts;
      flowGroup.visible = showFlows;
      simBeaconGroup.visible = showFlows;
      if (window.__requestRender) window.__requestRender(3);
    }
  };

  /* ---------- Registro PCF: coordenadas de planta ----------
     Se calculan acá, con la escena recién armada y sin despiece ni otros movimientos de la interfaz.
     Planta = mm con Z hacia arriba y el origen de la maqueta: X = x, Y = −z, Z = y (la misma terna que usa pcfP). */
  scene.updateMatrixWorld(true);
  PCF_REG.forEach(rec => {
    const toPlant = p => { const w = rec.grp.localToWorld(rec.toLocal(p)); return [w.x * 1000, -w.z * 1000, w.y * 1000]; };
    rec.comps.forEach(c => {
      c.ew = c.e.map(p => toPlant(p).concat(p[3]));
      c.cw = c.c ? toPlant(c.c) : null;
      c.brw = c.br ? toPlant(c.br).concat(c.br[3]) : null;
    });
    delete rec.toLocal;
  });

  /* ---------- Datos para el panel de Control de Obra (semáforo, MTO y pendientes) ---------- */
  window.__ctl = { PCF_USED, PCF_ATTR, OBRA_SPOOLS, SPOOL_USE, SP_OD };
  return {
    THREE, renderer, labelRenderer, scene,
    perspCam,
    getActiveCam: () => perspCam,
    controls,
    SVC, TAG_INDEX, SNAP_POINTS, ghostMats, allLabels,
    setFlowMode, updateFlows, setObraColors, simApi, explodeApi, xrayApi,
    pcfReg: PCF_REG,
    dims: { W, LZ, TW, GAP, TOT, WALL_TOP, PASILLO_Y, BASE_ACID, BASE_SODA, hLocal }
  };
};

