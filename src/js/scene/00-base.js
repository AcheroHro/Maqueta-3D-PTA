// @parte scene.js · 00-base · renderer, cámara, luces, materiales y utilidades geométricas. No corre suelta: build.py junta las partes en orden y saca esta línea.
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
  document.querySelectorAll('header .sub, .mas-ver').forEach(sub => { sub.textContent = `${MODEL_META.planta} · Maqueta 3D versión ${MODEL_META.version} · ${MODEL_META.estadoObra} · ${MODEL_META.responsable}`; });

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

  /* ---------- Tabla dimensional única (m): de acá salen todas las medidas por diámetro de la maqueta ----------
     dn: DN mm · bore: pulgadas (como en los PCF) · od: diámetro exterior del caño (ASME B36.10) · fl: diámetro
     exterior de brida Cl.150 (ASME B16.5) · len: largo cara a cara de las válvulas genéricas · swCe: centro a fondo
     de casquillo del codo SW 3000 (ASME B16.11). ¾" y 1¼" llevan el promedio de sus vecinos. El 6" es solo la boca
     del embudo abierto: no tiene brida ni válvula. */
  const PIPE_SPEC_TABLE = Object.freeze([
    { dn: 15,  bore: 0.5,  label: '½"',  od: 0.0213, fl: 0.089, len: 0.10,  swCe: null },
    { dn: 20,  bore: 0.75, label: '¾"',  od: 0.0267, fl: 0.099, len: 0.115, swCe: null },
    { dn: 25,  bore: 1,    label: '1"',  od: 0.0334, fl: 0.108, len: 0.13,  swCe: 0.0224 },
    { dn: 32,  bore: 1.25, label: '1¼"', od: 0.0422, fl: 0.117, len: 0.145, swCe: 0.0270 },
    { dn: 40,  bore: 1.5,  label: '1½"', od: 0.0483, fl: 0.127, len: 0.16,  swCe: 0.0318 },
    { dn: 50,  bore: 2,    label: '2"',  od: 0.0603, fl: 0.152, len: 0.19,  swCe: 0.0381 },
    { dn: 80,  bore: 3,    label: '3"',  od: 0.0889, fl: 0.190, len: 0.24,  swCe: null },
    { dn: 100, bore: 4,    label: '4"',  od: 0.1143, fl: 0.229, len: 0.28,  swCe: null },
    { dn: 150, bore: 6,    label: '6"',  od: 0.1683, fl: null,  len: null,  swCe: null }
  ].map(r => Object.freeze(r)));
  const specRows = k => Object.freeze(Object.fromEntries(PIPE_SPEC_TABLE.filter(r => r[k] != null).map(r => [r.dn, r[k]])));
  const byBore = (k, conFl) => Object.freeze(Object.fromEntries(PIPE_SPEC_TABLE.filter(r => r[k] != null && (!conFl || r.fl != null)).map(r => [r.bore, r[k]])));
  const OD  = specRows('od');                 // por DN mm (incluye el 6" del embudo)
  const FL  = specRows('fl');
  const LEN = specRows('len');
  const SW_CE = specRows('swCe');
  const SP_OD = byBore('od', true);           // por pulgadas, para los spools PCF (sin el 6")
  const SP_FL = byBore('fl');
  const IN_BY_BORE = byBore('label');         // 1.5 → '1½"'
  const PCF_DN = byBore('dn');                // 1.5 → 40
  const PCF_IN = specRows('label');           // 40 → '1½"'
  const FL_TO_LABEL = Object.freeze(Object.fromEntries(PIPE_SPEC_TABLE.filter(r => r.fl != null).map(r => [r.fl, r.label])));
  // '1 1/2"' o '3/4"' (rótulos de boquillas) → pulgadas
  const boreOf = s => String(s).replace(/"/g, '').trim().split(/\s+/).reduce((t, w) => { const f = w.split('/'); return t + (f.length === 2 ? f[0] / f[1] : +w); }, 0);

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

