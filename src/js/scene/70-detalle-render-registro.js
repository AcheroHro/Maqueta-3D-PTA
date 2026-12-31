// @parte scene.js · 70-detalle-render-registro · espárragos, optimización, materiales, Rayos X, despiece y datos para el panel. No corre suelta: build.py junta las partes en orden y saca esta línea.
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
      // un caño corto dibujado con pipe() no es una brida: el 3" (Ø 88,9) mide igual que una brida de ½" (Ø 89)
      if (m.userData.pipeLen) return;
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

  /* Prueba de la escena (scripts/test_escena.js): si la prueba dejó este gancho, saca la foto de cada pieza
     antes de que se fusionen las mallas. En la página normal no existe y no hace nada. */
  if (typeof window.__fotoEscena === 'function') window.__fotoEscena(scene, THREE);

  // Lo que va a los planos sin venir de un PCF: se anota acá, antes de la fusión (que junta piezas de equipos distintos)
  // y de cualquier movimiento de la vista
  scene.updateMatrixWorld(true);
  const PLANOS_PIEZAS = window.MaquetaPlanos ? window.MaquetaPlanos.juntar(scene, PCF_REG, PLANOS_OBRA) : [];

  /* ---------- OPTIMIZACIÓN: fusión de sub-mallas cosméticas repetidas (casquillos SW, esferas codo, tuercas anclaje) ----------
     Agrupa mallas sin userData.info dentro de su mismo grupo padre por (capa + línea + material), manteniendo intactos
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
      const key = `${m.parent.uuid}|${u.layer || ''}|${u.ln || ''}|${u.dil ? 1 : 0}|${mat.uuid}|${m.castShadow ? 1 : 0}|${m.receiveShadow ? 1 : 0}`;
      let b = buckets.get(key);
      if (!b) { b = { parent: m.parent, layer: u.layer || null, ln: u.ln || null, dil: !!u.dil, mat, cs: m.castShadow, rs: m.receiveShadow, list: [] }; buckets.set(key, b); }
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
      if (b.ln) mesh.userData.ln = b.ln;
      if (b.dil) mesh.userData.dil = true;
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
    // origen y ejes del PCF original en planta: sirve para reconocer un PCF que vuelve en sus coordenadas originales
    rec.tr = [[0, 0, 0], [1000, 0, 0], [0, 1000, 0], [0, 0, 1000]].map(toPlant);
    delete rec.toLocal;
  });

  /* ---------- Datos para el panel de Control de Obra (semáforo, MTO y pendientes) ---------- */
  window.__ctl = { CARGA, PCF_AJUSTES_FALLIDOS, PCF_USED, PCF_ATTR, OBRA_SPOOLS, SPOOL_USE, SP_OD, SP_FL, PIPE_SPEC_TABLE, IN_BY_BORE, FL_TO_LABEL };
  return {
    THREE, renderer, labelRenderer, scene,
    perspCam,
    getActiveCam: () => perspCam,
    controls,
    SVC, TAG_INDEX, SNAP_POINTS, ghostMats, allLabels,
    setFlowMode, updateFlows, setObraColors, simApi, explodeApi, xrayApi,
    pcfReg: PCF_REG,
    planos: { cfg: PLANOS_OBRA, piezas: PLANOS_PIEZAS },
    dims: { W, LZ, TW, GAP, TOT, WALL_TOP, PASILLO_Y, BASE_ACID, BASE_SODA, hLocal }
  };
};

