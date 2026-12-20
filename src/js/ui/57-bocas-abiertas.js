// @parte ui.js · 57-bocas-abiertas · auditoría de bocas abiertas de las líneas PCF. No corre suelta: build.py junta las partes en orden y saca esta línea.
    /* =================== 6. BOCAS ABIERTAS (20/12/2026) ===================
       Busca en las líneas PCF de la maqueta (skids y spools de obra) los extremos que no se unen con nada y los clasifica:
         - cerrada: tapón, casquete o instrumento en la punta;
         - descarga: descarga abierta de diseño (embudo, caño dentro del embudo, punta libre del rebalse);
         - equipo: la punta toca otra pieza de la maqueta que no es PCF (boquilla de tanque, bomba, spool relevado);
         - válvula: toma, venteo o drenaje que termina en una válvula;
         - desalineada: hay otra línea a menos de 120 mm (probablemente debería unirse);
         - abierta: nada cerca. Es lo que hay que revisar.
       Las cuatro primeras se dan por buenas y se ven aparte. Una boca abierta o desalineada se puede marcar «aceptada»
       (por ejemplo, la espera de una línea futura); queda en este navegador y en el archivo de estado de obra.
       Uniones: punta con punta o sobre el eje de un caño, con hasta 6 mm de luz por la junta. */
    const BOC_KEY = 'maqueta-skids-bocas-v1';
    const BOC_GAP = 6, BOC_NEAR = 120, BOC_TOUCH = 0.015;   // mm, mm, m
    let bocUser = store.get(BOC_KEY, {});
    const BOC_TIPO = {
      abierta: ['Abierta', 'nada cerca'], desal: ['Desalineada', 'otra línea muy cerca'],
      cerrada: ['Cerrada', 'tapón, casquete o instrumento'], descarga: ['Descarga abierta', 'de diseño'],
      equipo: ['A equipo o spool', 'toca una pieza que no es PCF'], valvula: ['Válvula terminal', 'toma, venteo o drenaje']
    };
    const BOC_REVISAR = new Set(['abierta', 'desal']);
    const bocKey = b => `${b.id}|${b.p.map(v => Math.round(v)).join(',')}`;
    // una boca aceptada se reconoce aunque la punta se mueva unos milímetros
    function bocGuardada(b) {
      if (bocUser[bocKey(b)]) return bocKey(b);
      return Object.keys(bocUser).find(k => {
        const [id, xyz] = k.split('|'); if (id !== b.id || !xyz) return false;
        const q = xyz.split(',').map(Number);
        return Math.hypot(q[0] - b.p[0], q[1] - b.p[1], q[2] - b.p[2]) < 10;
      }) || null;
    }
    const bocAceptada = b => { const k = bocGuardada(b); return k ? bocUser[k] : null; };
    const plantToWorld = p => new V(p[0] / 1000, p[2] / 1000, -p[1] / 1000);
    const fmtBore = b => { const m = { 0.5: '½"', 0.75: '¾"', 1.25: '1¼"', 1.5: '1½"' }; return m[b] || (b ? b + '"' : ''); };

    // Piezas de la maqueta que no son de la misma línea, para ver si la punta toca un equipo o un spool sin PCF
    let BOC_PIEZAS = null;
    const BOC_SIN = new Set(['civ', 'env', 'bas', 'est', 'erg', 'dim', 'flow', 'ais', 'lab', 'tie', 'int', 'bpc']);
    function bocPiezas() {
      if (BOC_PIEZAS) return BOC_PIEZAS;
      BOC_PIEZAS = [];
      scene.updateMatrixWorld(true);
      scene.traverse(m => {
        if (!m.isMesh || m.isInstancedMesh || !m.geometry || (m.userData && (m.userData.bolts || m.userData.boca))) return;
        const lay = layerOf(m);
        if (!lay || BOC_SIN.has(lay)) return;                 // sin capa: flujos animados y ayudas de la vista
        const box = new THREE.Box3().setFromObject(m);
        if (box.isEmpty()) return;
        const sz = box.getSize(new V());
        if (Math.max(sz.x, sz.y, sz.z) > 1.5) return;       // cascos de tanque, plateas: demasiado grandes para decir algo
        let tag = '', tit = '';
        for (let p = m; p && !(tag && tit); p = p.parent) {
          const i = p.userData && p.userData.info;
          if (i && i.tag && !tag) tag = i.tag;
          if (i && i.t && !tit) tit = i.t;
        }
        const id = meshItem.get(m) || itemOfObj(m) || '';
        BOC_PIEZAS.push({ box, id, tag, tit, layer: layerOf(m) || '' });
      });
      return BOC_PIEZAS;
    }
    function bocToca(b) {
      const w = plantToWorld(b.p);
      const hit = bocPiezas().find(x => x.id !== b.id && x.box.distanceToPoint(w) < BOC_TOUCH);
      if (!hit) return null;
      const it = items.get(hit.id);
      return hit.tag && hit.tag !== hit.id ? `${hit.tag}${it ? ' · ' + it.name : ''}` : (it ? it.name : hit.tit || hit.tag || 'otra pieza');
    }

    let BOCAS = null;
    function bocCalc() {
      const raw = window.MaquetaPCF.openEnds([...app.pcfReg.values()], 'planta', { gap: BOC_GAP });
      BOCAS = raw.filter(b => !isExistId(b.id)).map(b => {
        let tipo, det = '';
        const toca = bocToca(b);
        if (b.t === 'PLUG' || b.t === 'CAP' || b.t === 'INSTRUMENT') tipo = 'cerrada';
        else if (/descarga abierta|boca abierta|embudo/i.test(b.d)) tipo = 'descarga';
        else if (b.t === 'PIPE' && !toca && /rebalse/i.test((items.get(b.id) || {}).name || '')) { tipo = 'descarga'; det = 'punta libre del rebalse'; }
        else if (toca) { tipo = 'equipo'; det = toca; }
        else if (b.t === 'VALVE') tipo = 'valvula';
        else if (b.nearMm != null && b.nearMm < BOC_NEAR) { tipo = 'desal'; det = `a ${Math.round(b.nearMm)} mm de ${b.near}`; }
        else tipo = 'abierta';
        return Object.assign({}, b, { tipo, det, w: plantToWorld(b.p) });
      });
      // dos puntas sueltas de la misma línea a menos de 40 cm: en el PCF falta una pieza entre ellas
      BOCAS.forEach(b => {
        if (!BOC_REVISAR.has(b.tipo)) return;
        const o = BOCAS.filter(x => x !== b && x.id === b.id).map(x => ({ x, d: Math.hypot(x.p[0] - b.p[0], x.p[1] - b.p[1], x.p[2] - b.p[2]) }))
          .sort((u, v) => u.d - v.d)[0];
        if (o && o.d < 400) b.det = `a ${Math.round(o.d)} mm de ${o.x.t === 'INSTRUMENT' ? 'un instrumento' : 'otra punta'} de la misma línea: falta una pieza en el PCF`;
      });
      return BOCAS;
    }
    const bocRevisar = () => (BOCAS || bocCalc()).filter(b => BOC_REVISAR.has(b.tipo) && !bocAceptada(b));

    // Marcadores 3D de las bocas para revisar
    let bocG = null;
    function bocMarcas(on) {
      if (bocG) { scene.remove(bocG); bocG.traverse(o => { if (o.geometry) o.geometry.dispose(); }); bocG = null; }
      if (on) {
        bocG = new THREE.Group(); bocG.name = 'bocasAbiertas';
        const mats = { abierta: new THREE.MeshBasicMaterial({ color: 0xff8a00, depthTest: false, transparent: true, opacity: 0.85 }),
          desal: new THREE.MeshBasicMaterial({ color: 0xe0245e, depthTest: false, transparent: true, opacity: 0.85 }) };
        bocRevisar().forEach(b => {
          const r = Math.max(0.02, b.bore * 0.0254 * 0.75);
          const m = new THREE.Mesh(new THREE.TorusGeometry(r, Math.max(0.004, r * 0.18), 8, 24), mats[b.tipo]);
          m.position.copy(b.w); m.renderOrder = 999; m.userData.boca = 1; m.raycast = () => {};
          m.onBeforeRender = (r, sc, cam) => { m.quaternion.copy(cam.quaternion); m.updateMatrixWorld(); };   // de frente a la cámara
          const s = new THREE.Mesh(new THREE.SphereGeometry(r * 0.35, 12, 8), mats[b.tipo]);
          s.position.copy(b.w); s.renderOrder = 999; s.userData.boca = 1; s.raycast = () => {};
          bocG.add(m, s);
        });
        scene.add(bocG);
      }
      if (window.__requestRender) window.__requestRender(2);
    }
    function bocFly(b) {
      const t = b.w;
      flyTo([t.x + 0.9, t.y + 0.7, t.z + 0.9], [t.x, t.y, t.z]);
      if (window.__requestRender) window.__requestRender(30);
    }
    function bocRow(b, i) {
      const st = stateOf(b.id), acc = bocAceptada(b);
      const T = BOC_TIPO[b.tipo];
      const stTxt = st === 'mon' ? '' : ` · línea ${ST[st].n.toLowerCase()}`;
      return `<div class="boc-r boc-${b.tipo}" data-i="${i}">
        <button type="button" class="boc-go" data-act="ver" title="Ver en 3D"><b>${esc(b.id)}</b> <span class="boc-t">${esc(T[0])}</span>
          <small>${esc(fmtBore(b.bore))} ${esc(b.t)} · ${esc(b.d)}${b.det ? ' · ' + esc(b.det) : ''}${esc(stTxt)}${acc ? ' · aceptada el ' + esc(acc) : ''}</small></button>
        ${BOC_REVISAR.has(b.tipo) ? `<button type="button" class="sm" data-act="${acc ? 'rev' : 'ok'}">${acc ? 'Volver a revisar' : 'Aceptar'}</button>` : ''}
      </div>`;
    }
    function renderBocas() {
      const box = $('bocList'); if (!box || !$('bocBox').open) return;
      const all = BOCAS || bocCalc();
      const rev = all.map((b, i) => [b, i]).filter(([b]) => BOC_REVISAR.has(b.tipo) && !bocAceptada(b));
      const acc = all.map((b, i) => [b, i]).filter(([b]) => BOC_REVISAR.has(b.tipo) && bocAceptada(b));
      const ok = all.map((b, i) => [b, i]).filter(([b]) => !BOC_REVISAR.has(b.tipo));
      const cnt = {}; ok.forEach(([b]) => { cnt[b.tipo] = (cnt[b.tipo] || 0) + 1; });
      $('bocCount').textContent = rev.length;
      box.innerHTML =
        (rev.length ? rev.map(([b, i]) => bocRow(b, i)).join('') : '<div class="mto-empty">No hay bocas abiertas para revisar.</div>') +
        (acc.length ? `<details class="boc-sub"><summary>Aceptadas por vos (${acc.length})</summary>${acc.map(([b, i]) => bocRow(b, i)).join('')}</details>` : '') +
        `<details class="boc-sub"><summary>Puntas que están bien (${ok.length}): ${Object.keys(cnt).map(k => `${BOC_TIPO[k][0].toLowerCase()} ${cnt[k]}`).join(' · ')}</summary>${ok.map(([b, i]) => bocRow(b, i)).join('')}</details>`;
    }
    function bocSet(b, on) {
      if (on) bocUser[bocKey(b)] = hoy();
      else { const k = bocGuardada(b); if (k) delete bocUser[k]; }
      store.set(BOC_KEY, bocUser);
      renderBocas(); bocContar();
      if ($('bocPins') && $('bocPins').checked) bocMarcas(true);
    }
    if ($('bocBox')) {
      $('bocBox').addEventListener('toggle', () => { if ($('bocBox').open) renderBocas(); else if ($('bocPins').checked) { $('bocPins').checked = false; bocMarcas(false); } });
      $('bocPins').addEventListener('change', e => bocMarcas(e.target.checked));
      $('bocList').addEventListener('click', e => {
        const row = e.target.closest('.boc-r'); if (!row) return;
        const b = BOCAS[+row.dataset.i]; if (!b) return;
        const act = e.target.closest('[data-act]'); if (!act) return;
        if (act.dataset.act === 'ver') bocFly(b);
        if (act.dataset.act === 'ok') bocSet(b, true);
        if (act.dataset.act === 'rev') bocSet(b, false);
      });
    }
    // el contador se calcula solo cuando la página queda quieta (unos 40 ms), así no demora la carga
    const bocContar = () => { if ($('bocCount')) $('bocCount').textContent = bocRevisar().length; };
    if (window.requestIdleCallback) requestIdleCallback(bocContar, { timeout: 3000 }); else setTimeout(bocContar, 800);
    // para el archivo de estado de obra
    function bocasExport() {
      return Object.keys(bocUser).map(k => { const [id, xyz] = k.split('|'); return { linea: id, pos_mm: xyz, aceptada_el: bocUser[k] }; });
    }
    function bocasImport(list) {
      if (!Array.isArray(list)) return 0;
      bocUser = {};
      list.forEach(x => { const l = x && safeId(x.linea), p = x && safeStr(x.pos_mm, 40); if (l && /^-?\d+,-?\d+,-?\d+$/.test(p)) bocUser[`${l}|${p}`] = safeStr(x.aceptada_el, 16) || hoy(); });
      store.set(BOC_KEY, bocUser); renderBocas(); bocContar();
      if ($('bocPins') && $('bocPins').checked) bocMarcas(true);
      return list.length;
    }
