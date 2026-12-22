// @parte scene.js · 60-flujos-simulador · animación de flujos P&ID y simulador. No corre suelta: build.py junta las partes en orden y saca esta línea.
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
      const ft = m.userData.flujoTramo;                // te de dilución, dibujada en dos mitades
      if (ft) { if (ft.length) segs.push({ a: ft[0].clone().applyMatrix4(m.parent.matrixWorld), b: ft[1].clone().applyMatrix4(m.parent.matrixWorld), r: pr.radiusTop, cuts: [] }); return; }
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
    valves: () => [...SIM_VALVES.values()],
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

