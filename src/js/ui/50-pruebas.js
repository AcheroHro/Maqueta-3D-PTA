// @parte ui.js · 50-pruebas · pestaña Pruebas: circuitos de prueba, torqueo y lazos. No corre suelta: build.py junta las partes en orden y saca esta línea.
    /* =================== 4. COMISIONADO (fase 4 de la revisión técnica, pedido del usuario 14/12) ===================
       a) Circuitos de prueba hidráulica (test packs): cada línea o interconexión va a un circuito. La asignación inicial
          es una PROPUESTA por fluido (no la dio el usuario) y queda marcada así hasta que él la confirme. Presión y
          fluido de prueba quedan vacíos para que los cargue él. Se pintan en 3D con el modo «Pruebas».
       b) Torqueo: un ID por unión bridada (J-01..J-N) a partir de las uniones que encuentra boltPass(); el estado se
          guarda por la posición de la unión (así no se pierde si cambia la numeración).
       c) Lazos (loop check): instrumentos y bombas con tag, con montaje, cableado (empresa eléctrica) y prueba funcional.
       Todo va al mismo archivo de obra JSON y al guardado del navegador. */
    const PRB_KEY = 'maqueta-skids-pruebas-v1', TQ_KEY = 'maqueta-skids-torqueo-v1', LZ_KEY = 'maqueta-skids-lazos-v1';
    const TP_COL = [0x2f7ed8, 0xd8452f, 0xe0b000, 0x8a4fd1, 0x1aa39a, 0xd17a22, 0x5a8f29, 0xc2417f];
    const TPST = { pen: 'Pendiente', run: 'En prueba', ok: 'Aprobado' };
    // Propuesta por fluido (a confirmar por el usuario). Lo que no figura queda «Sin asignar».
    // Versión 2 (20/12/2026):
    //  - TP-05 aire de instrumentos aparte, porque se prueba neumático.
    //  - L14 (ramales de instrumentos y venteos ½") pasa a TP-01: sale con olets de L01-HRL / L01-B, la salida diluida,
    //    con la misma spec.
    //  - Entran a los circuitos la alimentación de agua demi, los spools y válvulas de visor, la brida ciega H y la
    //    descarga a resumidero.
    //  - Los instrumentos del tanque (radar, nivel muy bajo, temperatura) quedan sin asignar: se aíslan en la prueba.
    //  - La cañería existente no se prueba.
    const TP_PROP_VER = 2;
    const TP_PROP = {
      'TP-01': { n: 'Agua demi (alimentación, cabezal, bypass, salida diluida y ramales de instrumentos)', ids: /^(SK[AS]-L0[123](-HRL|-B)?|SK[AS]-L14|PEND-SAL-A|OBRA-SAL-S|OBRA-CV-SAL-S|OBRA-AD-[AS]|OBRA-PI-AD-[AS])$/ },
      'TP-02': { n: 'Ácido sulfúrico 98 %', ids: /^(SKA-L(04|05|07|08|11|12)|OBRA-(SUC|RED|RET|E|ALIM|BC-H|HV-G[12]|VIS-G[12])-A)$/ },
      'TP-03': { n: 'Soda cáustica 48 %', ids: /^(SKS-L(04|05|07|08|11|12)|OBRA-(SUC|RED|RET|E|ALIM|BC-H|HV-G[12]|VIS-G[12])-S)$/ },
      'TP-04': { n: 'Vaciado, drenajes, resumidero y rebalse', ids: /^(SK[AS]-L(06|09|10)|OBRA-(VAC|REB|VAC-SUM|HV-VAC-SUM)-[AS]|TK-0[12]-D)$/ },
      'TP-05': { n: 'Aire de instrumentos ½" (prueba neumática)', ids: /^(SK[AS]-L13|OBRA-AIRE-COM|OBRA-MANIF-AIRE-[AS])$/ }
    };
    // Elementos que la propuesta 1 ponía en otro circuito: si siguen ahí y no se confirmó, se mueven a la propuesta nueva
    const TP_PROP_VIEJA = { 'SKA-L14': 'TP-02', 'SKS-L14': 'TP-03' };
    const TP_NOMBRE_VIEJO = { 'TP-01': 'Agua demi (cabezal, bypass y salida diluida)', 'TP-04': 'Vaciado, drenajes y rebalse' };
    const TP_ITEMS = itemList.filter(it => !/^(TK|BASE|SKID)-[AS]$|^AIS-|^OBRA-BPC/.test(it.id) && !isExistId(it.id));
    function tpDefault() {
      const asig = {};
      TP_ITEMS.forEach(it => { const k = Object.keys(TP_PROP).find(k => TP_PROP[k].ids.test(it.id)); if (k) asig[it.id] = k; });
      return {
        packs: Object.keys(TP_PROP).map(id => ({ id, nombre: TP_PROP[id].n, fluido: '', presion: '', estado: 'pen', fecha: '', notas: '' })),
        asig, confirmada: '', prop: TP_PROP_VER
      };
    }
    // Un circuito guardado es el de la propuesta si tiene su número; el TP-05 además tiene que ser de aire
    // (si ya habías creado un TP-05 tuyo, el de aire va con el número siguiente)
    const tpEsProp = (p, id) => !!p && p.id === id && (id !== 'TP-05' || /aire/i.test(p.nombre));
    // Pasa una asignación guardada con una propuesta vieja a la actual, una sola vez. Lo que ya confirmaste no se toca,
    // salvo la cañería existente, que nunca va en un circuito.
    function tpMigrar() {
      let cambio = false;
      Object.keys(TP.asig || {}).forEach(id => { if (isExistId(id)) { delete TP.asig[id]; cambio = true; } });
      if ((TP.prop || 1) >= TP_PROP_VER) return cambio;
      TP.prop = TP_PROP_VER;
      if (TP.confirmada) return true;
      const def = tpDefault(), idDe = {};
      def.packs.forEach(dp => {
        let p = TP.packs.find(x => tpEsProp(x, dp.id)) || (dp.id === 'TP-05' ? TP.packs.find(x => /aire/i.test(x.nombre)) : null);
        if (!p) {
          let id = dp.id;
          if (TP.packs.some(x => x.id === id)) id = 'TP-' + String(TP.packs.reduce((m, x) => Math.max(m, parseInt(x.id.slice(3), 10) || 0), 0) + 1).padStart(2, '0');
          p = Object.assign({}, dp, { id });
          TP.packs.push(p);
        } else if (!p.nombre || p.nombre === TP_NOMBRE_VIEJO[dp.id]) p.nombre = dp.nombre;   // sin renombrar por vos
        idDe[dp.id] = p.id;
      });
      TP_ITEMS.forEach(it => {
        const nuevo = def.asig[it.id] && idDe[def.asig[it.id]];
        if (!nuevo) return;
        if (!TP.asig[it.id] || TP.asig[it.id] === TP_PROP_VIEJA[it.id]) TP.asig[it.id] = nuevo;
      });
      return true;
    }
    const tpGuardado = store.get(PRB_KEY, null);
    let TP = Object.assign(tpDefault(), tpGuardado || {});
    if (!Array.isArray(TP.packs)) TP.packs = tpDefault().packs;
    TP.packs = TP.packs.filter(p => p && safeId(p.id) === p.id);   // ids raros (JSON importado antes de este control) se descartan
    if (tpGuardado && !tpGuardado.prop) TP.prop = 1;   // guardado antes del 20/12: propuesta 1
    const tpSave = () => { store.set(PRB_KEY, TP); };
    if (tpMigrar()) tpSave();
    const tpColor = id => { const k = TP.packs.findIndex(p => p.id === id); return k < 0 ? 0x999999 : TP_COL[k % TP_COL.length]; };
    const tpMats = {};
    const tpGhost = new THREE.MeshStandardMaterial({ color: 0xc9ced6, metalness: 0, roughness: 0.8, transparent: true, opacity: 0.18, depthWrite: false });
    function tpMatOf(id) {
      if (!TP_ITEMS.some(it => it.id === id)) return tpGhost;
      const p = TP.asig[id]; if (!p) return tpGhost;
      const pk = TP.packs.find(x => x.id === p);
      const key = p + '|' + (pk ? pk.estado : '');
      if (!tpMats[key]) tpMats[key] = new THREE.MeshStandardMaterial({ color: tpColor(p), metalness: 0.05, roughness: 0.6, emissive: pk && pk.estado === 'run' ? 0x331100 : 0x000000 });
      return tpMats[key];
    }
    // Después de la te de dilución (22/12, pedido del usuario): lo que sale ya es ácido o soda diluida y va con otro color. Se prueba
    // con el circuito del agua demi; si le ponés un circuito propio a ese tramo, manda el color de ese circuito.
    const DIL = { A: { c: 0xf07fb4, n: SVC.adil.n }, S: { c: 0x86c440, n: SVC.sdil.n } };
    const DIL_IDS = /^(PEND-SAL-A|OBRA-SAL-S|OBRA-CV-SAL-S)$/;   // salidas de obra: diluidas de punta a punta
    const esDiluido = (id, m) => { if (DIL_IDS.test(id)) return true; for (let p = m; p; p = p.parent) if (p.userData.dil) return true; return false; };
    const dilSkid = id => /^SKA-|-A$/.test(id) ? 'A' : 'S';
    function tpDilMat(it) {
      if (!/^SK[AS]-L(01|14)/.test(it.id) && !DIL_IDS.test(it.id)) return null;
      const k = dilSkid(it.id), p = TP.asig[it.id];
      if (!p || p !== TP.asig[`SK${k}-L01`]) return null;
      const run = (TP.packs.find(x => x.id === p) || {}).estado === 'run', key = `dil${k}${run}`;
      if (!tpMats[key]) tpMats[key] = new THREE.MeshStandardMaterial({ color: DIL[k].c, metalness: 0.05, roughness: 0.6, emissive: run ? 0x331100 : 0x000000 });
      return tpMats[key];
    }
    const tpDilLeyenda = () => ['A', 'S'].filter(k => itemList.some(it => dilSkid(it.id) === k && tpDilMat(it) && it.meshes.some(m => esDiluido(it.id, m))))
      .map(k => [DIL[k].c, DIL[k].n.split(' (')[0]]);
    const hex = c => '#' + c.toString(16).padStart(6, '0');
    function renderTP() {
      const box = $('tpList'); if (!box) return;
      pintarLeyenda();
      const nAs = TP_ITEMS.filter(it => TP.asig[it.id]).length;
      $('tpNote').innerHTML = TP.confirmada
        ? `Asignación confirmada por vos el ${esc(TP.confirmada)}. ${nAs} de ${TP_ITEMS.length} líneas en algún circuito.`
        : `<b>Propuesta mía por fluido, a confirmar:</b> revisá qué línea va en cada circuito y tocá «Confirmar asignación». ${nAs} de ${TP_ITEMS.length} líneas asignadas.`;
      $('tpConfirm').hidden = !!TP.confirmada;
      const opts = sel => `<option value="">Sin asignar</option>` + TP.packs.map(p => `<option value="${esc(p.id)}"${p.id === sel ? ' selected' : ''}>${esc(p.id)}</option>`).join('');
      const rowsOf = pid => TP_ITEMS.filter(it => (TP.asig[it.id] || '') === pid).map(it =>
        `<div class="tp-l"><button type="button" class="av-name" data-fly="${esc(it.id)}" title="Ver en 3D">${esc(it.name)}</button><select data-asig="${esc(it.id)}" aria-label="Circuito de ${esc(it.name)}">${opts(pid)}</select></div>`).join('');
      box.innerHTML = TP.packs.map(p => {
        const n = TP_ITEMS.filter(it => TP.asig[it.id] === p.id).length;
        return `<div class="tp" data-tp="${esc(p.id)}">
          <div class="tp-h"><i style="background:${hex(tpColor(p.id))}"></i><b>${esc(p.id)}</b><input type="text" data-k="nombre" value="${esc(p.nombre)}" aria-label="Nombre del circuito"></div>
          <div class="tp-g">
            <label>Fluido de prueba<input type="text" data-k="fluido" value="${esc(p.fluido)}" placeholder="a completar"></label>
            <label>Presión de prueba<input type="text" data-k="presion" value="${esc(p.presion)}" placeholder="a completar (kg/cm²)"></label>
            <label>Estado<select data-k="estado">${Object.keys(TPST).map(k => `<option value="${k}"${k === p.estado ? ' selected' : ''}>${TPST[k]}</option>`).join('')}</select></label>
            <label>Aprobado el<input type="text" data-k="fecha" value="${esc(p.fecha)}" placeholder="—"></label>
          </div>
          <label class="tp-n">Límites, bridas ciegas, venteos y drenajes<input type="text" data-k="notas" value="${esc(p.notas)}" placeholder="a completar"></label>
          <details><summary>${n} líneas · ver y mover</summary>${rowsOf(p.id) || '<div class="mto-empty">Sin líneas.</div>'}</details>
          <div class="row-btn"><button type="button" class="sm" data-act="show">Ver en 3D</button>${n ? '<button type="button" class="sm" data-act="prep">Preparar prueba</button>' : ''}${n ? '' : '<button type="button" class="sm" data-act="delTp">Borrar circuito</button>'}</div>
        </div>`;
      }).join('') + `<div class="tp" data-tp=""><div class="tp-h"><i style="background:#c9ced6"></i><b>Sin asignar</b></div>
          <details><summary>${TP_ITEMS.length - nAs} líneas</summary>${rowsOf('') || '<div class="mto-empty">Todas las líneas tienen circuito.</div>'}</details></div>`;
    }
    function tpRepaint() { if (colMode === 'tp') { paintAvance(false); paintAvance(true); } if (window.__requestRender) window.__requestRender(2); }
    function tpSet(pid, k, v) {
      const p = TP.packs.find(x => x.id === pid); if (!p) return;
      p[k] = v;
      if (k === 'estado') { p.fecha = v === 'ok' ? (p.fecha || hoy()) : ''; renderTP(); tpRepaint(); }
      tpSave();
    }
    $('tpList').addEventListener('change', e => {
      const t = e.target;
      if (t.dataset.asig !== undefined) {
        if (t.value) TP.asig[t.dataset.asig] = t.value; else delete TP.asig[t.dataset.asig];
        tpSave(); renderTP(); tpRepaint(); return;
      }
      const card = t.closest('.tp'); if (card && t.dataset.k) tpSet(card.dataset.tp, t.dataset.k, t.value);
    });
    $('tpList').addEventListener('click', e => {
      const b = e.target.closest('[data-fly]');
      if (b) { const it = items.get(b.dataset.fly); if (it) flyToObjs(it.meshes); return; }
      const card = e.target.closest('.tp'); if (!card) return;
      if (e.target.closest('[data-act="show"]')) {
        if (colMode !== 'tp') setColMode('tp');
        const ms = []; TP_ITEMS.forEach(it => { if (TP.asig[it.id] === card.dataset.tp) ms.push(...it.meshes); });
        if (ms.length) flyToObjs(ms);
      }
      if (e.target.closest('[data-act="delTp"]')) {
        TP.packs = TP.packs.filter(p => p.id !== card.dataset.tp); tpSave(); renderTP(); tpRepaint();
      }
    });
    $('tpAdd').addEventListener('click', () => {
      const n = TP.packs.reduce((m, p) => Math.max(m, parseInt(p.id.slice(3), 10) || 0), 0) + 1;
      TP.packs.push({ id: 'TP-' + String(n).padStart(2, '0'), nombre: 'Circuito nuevo', fluido: '', presion: '', estado: 'pen', fecha: '', notas: '' });
      tpSave(); renderTP();
    });
    $('tpConfirm').addEventListener('click', () => { TP.confirmada = hoy(); tpSave(); renderTP(); alertBox('Asignación de circuitos confirmada.'); });
    $('tpReset').addEventListener('click', () => {
      const keep = TP.packs; TP = tpDefault();
      TP.packs = TP.packs.map(p => {
        // conserva fluido, presión, estado y notas del circuito; el de aire puede haber quedado con otro número
        const k = keep.find(x => tpEsProp(x, p.id)) || (p.id === 'TP-05' ? keep.find(x => /aire/i.test(x.nombre)) : null);
        return k ? Object.assign(p, k, { id: p.id }) : p;
      });
      tpSave(); renderTP(); tpRepaint(); alertBox('Se volvió a la asignación propuesta por fluido (los datos de cada circuito se mantienen).');
    });

    /* ---- b) Torqueo de uniones bridadas ---- */
    const TQST = { sin: ['Sin marcar', 0x9aa3ad], pre: ['Presentada', 0xf0a020], tq: ['Torqueada', 0x2f7ed8], ver: ['Verificada', 0x1f9d55] };
    const TQ_KEYS = Object.keys(TQST);
    const FLDN2 = CTL.FL_TO_LABEL;
    const DIA2 = { 0.0127: '½"', 0.0159: '⅝"' };
    const mmKey = p => [p.x, p.y, p.z].map(v => Math.round(v * 1000)).join(',');
    const JNT = ((window.__bolts && window.__bolts.list) || []).filter(j => j.p).map(j => {
      const it = j.m ? (meshItem.get(j.m) || itemOfObj(j.m)) : null;
      const itm = it && items.get(it);
      return {
        j, key: mmKey(j.p), item: it || '', itemName: itm ? itm.name : (j.layer === 'val' ? 'Brida de válvula / equipo' : 'Unión bridada'),
        area: itm ? itm.area : (j.p.x < 3.4 ? 'Ácido' : 'Soda'),
        dn: FLDN2[Object.keys(FLDN2).map(Number).find(k => Math.abs(k - j.od) < 0.002)] || '',
        bolts: `${j.n} esp. ${DIA2[j.d] || ''}`
      };
    }).sort((a, b) => (a.area === b.area ? 0 : a.area === 'Ácido' ? -1 : 1) || a.item.localeCompare(b.item, 'es', { numeric: true }) ||
      (b.j.p.y - a.j.p.y) || (a.j.p.z - b.j.p.z) || (a.j.p.x - b.j.p.x));
    JNT.forEach((J, i) => { J.id = 'J-' + String(i + 1).padStart(JNT.length > 99 ? 3 : 2, '0'); });
    let tqUser = store.get(TQ_KEY, {});
    {
      const exactKeys = new Set(JNT.map(J => J.key));
      let migrated = false;
      Object.keys(tqUser).forEach(k => {
        if (exactKeys.has(k)) return;
        const p = String(k).split(',').map(Number);
        if (p.length !== 3 || p.some(isNaN)) return;
        let best = null, bd = 11;
        JNT.forEach(x => {
          const q = x.key.split(',').map(Number);
          const d = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
          if (d < bd) { bd = d; best = x; }
        });
        if (best && !tqUser[best.key]) { tqUser[best.key] = tqUser[k]; delete tqUser[k]; migrated = true; }
      });
      if (migrated) store.set(TQ_KEY, tqUser);
    }
    const tqOf = J => tqUser[J.key] || 'sin';
    const tqMat = {};
    TQ_KEYS.forEach(k => { tqMat[k] = new THREE.MeshStandardMaterial({ color: TQST[k][1], metalness: 0.2, roughness: 0.45, emissive: TQST[k][1], emissiveIntensity: 0.25 }); });
    let tqG = null;
    function tqMarkers(show) {
      if (show && !tqG) {   // se crean recién la primera vez que se muestran (la escena base no cambia)
        tqG = new THREE.Group(); tqG.name = 'torqueo';
        JNT.forEach(J => {
          const r = J.j.od / 2 + 0.012;
          const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.007, 8, 32), tqMat[tqOf(J)]);
          m.position.copy(J.j.p); m.quaternion.setFromUnitVectors(new V(0, 0, 1), J.j.ax.clone().normalize());
          m.userData.joint = J.key;
          m.userData.info = { t: `Unión bridada ${J.id}`, tag: J.id, area: J.area, dn: J.dn, d: `${J.itemName} · brida ${J.dn} · ${J.bolts}. Estado de torqueo: ${TQST[tqOf(J)][0]}.` };
          J.mesh = m; tqG.add(m);
        });
        scene.add(tqG);
      }
      if (tqG) tqG.visible = !!show;
      leyendaMarcas.tq = show ? { t: 'Torqueo', f: TQ_KEYS.map(k => [TQST[k][1], TQST[k][0]]) } : null;
      pintarLeyenda();
      if (window.__requestRender) window.__requestRender(2);
    }
    function tqSet(key, k) {
      if (!TQST[k]) return;
      if (k === 'sin') delete tqUser[key]; else tqUser[key] = k;
      store.set(TQ_KEY, tqUser);
      const J = JNT.find(x => x.key === key);
      if (J && J.mesh) {
        const isSel = selTop && selTop.obj === J.mesh;
        if (isSel) clearSelection();
        J.mesh.material = tqMat[k];
        J.mesh.userData.info.d = J.mesh.userData.info.d.replace(/Estado de torqueo: .*$/, `Estado de torqueo: ${TQST[k][0]}.`);
        if (isSel) selectObject(J.mesh, J.mesh.userData.info, J.j.p);
      }
      renderTQ();
    }
    function renderTQ() {
      const box = $('tqList'); if (!box) return;
      const fa = $('tqArea').value, fe = $('tqEstado').value;
      const L = JNT.filter(J => (fa === 'all' || J.area === fa) && (fe === 'all' || (fe === 'no' ? tqOf(J) !== 'ver' : tqOf(J) === fe)));
      const cnt = {}; TQ_KEYS.forEach(k => { cnt[k] = 0; }); JNT.forEach(J => cnt[tqOf(J)]++);
      $('tqSum').innerHTML = TQ_KEYS.map(k => `<span><i style="background:${hex(TQST[k][1])}"></i>${TQST[k][0]} <b>${cnt[k]}</b></span>`).join('') + ` <span>de ${JNT.length} uniones</span>`;
      let html = '', g = null;
      L.forEach(J => {
        const gk = J.area + '|' + J.item;
        if (gk !== g) {
          g = gk;
          html += `<div class="av-g tq-g"><span>${esc(J.area)} · ${esc(J.itemName)}</span><select data-all="${esc(gk)}" aria-label="Marcar toda la línea"><option value="">Toda la línea…</option>${TQ_KEYS.map(k => `<option value="${k}">${TQST[k][0]}</option>`).join('')}</select></div>`;
        }
        const st = tqOf(J);
        html += `<div class="av-row"><span class="av-dot" style="background:${hex(TQST[st][1])}"></span><button type="button" class="av-name" data-j="${J.key}" title="Ver en 3D"><b>${J.id}</b> · brida ${esc(J.dn)} · ${esc(J.bolts)}</button>` +
          `<select data-j="${J.key}" aria-label="Torqueo ${J.id}">${TQ_KEYS.map(k => `<option value="${k}"${k === st ? ' selected' : ''}>${TQST[k][0]}</option>`).join('')}</select></div>`;
      });
      box.innerHTML = html || '<div class="mto-empty">Ninguna unión con este filtro.</div>';
    }
    $('tqList').addEventListener('change', e => {
      const s = e.target;
      if (s.dataset.all !== undefined && s.value) {
        const [a, it] = s.dataset.all.split('|');
        JNT.filter(J => J.area === a && J.item === it).forEach(J => { if (s.value === 'sin') delete tqUser[J.key]; else tqUser[J.key] = s.value; if (J.mesh) J.mesh.material = tqMat[tqOf(J)]; });
        store.set(TQ_KEY, tqUser); renderTQ(); if (window.__requestRender) window.__requestRender(2); return;
      }
      if (s.dataset.j) tqSet(s.dataset.j, s.value);
    });
    $('tqList').addEventListener('click', e => {
      const b = e.target.closest('button[data-j]'); if (!b) return;
      const J = JNT.find(x => x.key === b.dataset.j); if (!J) return;
      tqMarkers(true);
      flyToObjs([J.mesh]);
    });
    $('tqArea').addEventListener('change', renderTQ);
    $('tqEstado').addEventListener('change', renderTQ);

    /* ---- c) Lazos de instrumentos (loop check) ---- */
    const LZT = [
      [/^FV[-_]/, 'FV', 'Válvula reguladora'], [/^FT[-_]/, 'FT', 'Caudalímetro'], [/^CV[-_]/, 'CV', 'Válvula automática'],
      [/^PI[-_]/, 'PI', 'Manómetro'], [/^(CT|AT|QT)[-_]/, 'CT', 'Celda de concentración'], [/^(LT[-_]|OBRA-LT-)/, 'LT', 'Radar de nivel'],
      [/^(TE|TT)[-_]|^OBRA-TE-J-/, 'TE', 'Sensor de temperatura'], [/^(LSLL[-_]|OBRA-LSLL-)/, 'LSLL', 'Nivel muy bajo'],
      [/^P-\d+[A-Z]?$/, 'Bomba', 'Bomba dosificadora']
    ];
    const LZ = [];
    {
      const seen = new Map();
      scene.traverse(o => {
        const i = o.userData && o.userData.info; if (!i || !i.tag) return;
        const t = LZT.find(x => x[0].test(i.tag)); if (!t) return;
        if (!seen.has(i.tag)) { const z = { tag: i.tag, tipo: t[1], name: i.t || t[2], area: areaKey(i.area), objs: [] }; seen.set(i.tag, z); LZ.push(z); }
        const z = seen.get(i.tag);
        if (!z.objs.some(p => { let q = o; while (q) { if (q === p) return true; q = q.parent; } return false; })) z.objs.push(o);
      });
      LZ.forEach(z => { z.item = itemOfObj(z.objs[0]) || ''; });
      const ord = LZT.map(x => x[1]);
      LZ.sort((a, b) => (a.area === b.area ? 0 : a.area === 'Ácido' ? -1 : 1) || ord.indexOf(a.tipo) - ord.indexOf(b.tipo) || a.tag.localeCompare(b.tag, 'es', { numeric: true }));
    }
    const LZF = {
      mon: { n: 'Montaje', o: { pen: 'Pendiente', mon: 'Montado' } },
      cab: { n: 'Cableado (empresa eléctrica)', o: { pen: 'Pendiente', ok: 'Hecho', na: 'No lleva' } },
      pf: { n: 'Prueba funcional', o: { pen: 'Pendiente', ok: 'OK', obs: 'Con observación' } }
    };
    let lzUser = store.get(LZ_KEY, {});
    // valor inicial: el montaje sale del avance del elemento que lo contiene (marcado «según avance»); el manómetro no se cablea
    const lzDef = (z, k) => k === 'mon' ? (z.item && stateOf(z.item) === 'mon' ? 'mon' : 'pen') : k === 'cab' && z.tipo === 'PI' ? 'na' : 'pen';
    const lzOf = (z, k) => (lzUser[z.tag] && lzUser[z.tag][k]) || lzDef(z, k);
    const lzDone = z => lzOf(z, 'mon') === 'mon' && (lzOf(z, 'cab') === 'ok' || lzOf(z, 'cab') === 'na') && lzOf(z, 'pf') === 'ok';
    function renderLZ() {
      const box = $('lzList'); if (!box) return;
      const ft = $('lzTipo').value, solo = $('lzPend').checked;
      const L = LZ.filter(z => (ft === 'all' || z.tipo === ft) && (!solo || !lzDone(z)));
      $('lzSum').textContent = `${LZ.filter(lzDone).length} de ${LZ.length} lazos completos (montado, cableado y prueba OK)`;
      let html = '', a = null;
      L.forEach(z => {
        if (z.area !== a) { a = z.area; html += `<div class="av-g">${esc(a)}</div>`; }
        const u = lzUser[z.tag] || {};
        html += `<div class="lz${lzDone(z) ? ' done' : ''}"><button type="button" class="av-name" data-lz="${esc(z.tag)}" title="Ver en 3D"><b>${esc(z.tag)}</b> · ${esc(z.name)}</button><div class="lz-g">` +
          Object.keys(LZF).map(k => `<label>${LZF[k].n}${k === 'mon' && !u.mon ? ' <em>(según avance)</em>' : ''}<select data-lz="${esc(z.tag)}" data-k="${k}">${Object.keys(LZF[k].o).map(v => `<option value="${v}"${v === lzOf(z, k) ? ' selected' : ''}>${LZF[k].o[v]}</option>`).join('')}</select></label>`).join('') +
          `</div></div>`;
      });
      box.innerHTML = html || '<div class="mto-empty">Ningún instrumento con este filtro.</div>';
    }
    {
      const tipos = [...new Set(LZ.map(z => z.tipo))];
      $('lzTipo').innerHTML = '<option value="all">Todos</option>' + tipos.map(t => `<option value="${t}">${t === 'Bomba' ? 'Bombas' : t}</option>`).join('');
    }
    function lzSet(tag, k, v) {
      const z = LZ.find(x => x.tag === tag); if (!z) return;
      const u = lzUser[tag] || (lzUser[tag] = {});
      u[k] = v;
      store.set(LZ_KEY, lzUser); renderLZ();
    }
    $('lzList').addEventListener('change', e => { const s = e.target.closest('select'); if (s) lzSet(s.dataset.lz, s.dataset.k, s.value); });
    $('lzList').addEventListener('click', e => {
      const b = e.target.closest('button[data-lz]'); if (!b) return;
      const z = LZ.find(x => x.tag === b.dataset.lz); if (z) flyToObjs(z.objs);
    });
    $('lzTipo').addEventListener('change', renderLZ);
    $('lzPend').addEventListener('change', renderLZ);

    /* ---- Sub-pestañas de Pruebas y cambio de color al entrar/salir ---- */
    let prbSub = 'tp', colBefore = null;
    function setPrbSub(k) {
      prbSub = k;
      document.querySelectorAll('#prbSub button').forEach(b => b.classList.toggle('on', b.dataset.s === k));
      ['tp', 'sd', 'tq', 'lz', 'val'].forEach(x => { const p = $('prb-' + x); if (p) p.hidden = x !== k; });
      if (curTab !== 'prb') return;
      if (k === 'tp') { if (colMode !== 'tp') { colBefore = colBefore || colMode; setColMode('tp'); } renderTP(); }
      else if (colMode === 'tp' && colBefore) { setColMode(colBefore); colBefore = null; }
      tqMarkers(k === 'tq' || ($('tqKeep') && $('tqKeep').checked));
      sdMarkers(k === 'sd' || $('sdKeep').checked);
      if (k === 'sd') renderSD();
      if (k === 'tq') renderTQ();
      if (k === 'lz') renderLZ();
    }
    document.querySelectorAll('#prbSub button').forEach(b => b.addEventListener('click', () => setPrbSub(b.dataset.s)));
    if ($('tqKeep')) $('tqKeep').addEventListener('change', () => tqMarkers(prbSub === 'tq' && curTab === 'prb' || $('tqKeep').checked));
    function comisTab(t) {
      if (typeof prbSub === 'undefined') return;
      if (t === 'prb') { setPrbSub(prbSub); renderStoreBox(); return; }
      if (colMode === 'tp' && colBefore) { setColMode(colBefore); colBefore = null; }
      tqMarkers(!!($('tqKeep') && $('tqKeep').checked));
      sdMarkers($('sdKeep').checked);
    }
    function renderStoreBox() {
      const p = STORE.prev ? new Date(STORE.prev) : null;
      storeBox(!STORE.ok ? 'Sin guardar: bajá el JSON antes de salir' : STORE.dirty ? 'Guardado en este navegador'
        : p && !isNaN(p) ? `Recuperado lo guardado el ${ddmm(p)} a las ${hhmm(p)}` : 'Todavía no hay cambios guardados', storageStatusText());
    }

    // estado de comisionado para el archivo de obra JSON
    function comisExport() {
      return {
        circuitos: TP.packs.map(p => Object.assign({}, p, { lineas: TP_ITEMS.filter(it => TP.asig[it.id] === p.id).map(it => it.id) })),
        asignacion: TP.confirmada ? `confirmada el ${TP.confirmada}` : 'propuesta por fluido, sin confirmar',
        propuesta: TP.prop || TP_PROP_VER,
        sin_asignar: TP_ITEMS.filter(it => !TP.asig[it.id]).map(it => it.id),
        torqueo: JNT.map(J => ({ id: J.id, estado: TQST[tqOf(J)][0], elemento: J.itemName, brida: J.dn, esparragos: J.bolts, pos_mm: J.key })),
        soldaduras: sdExport(),
        lazos: LZ.map(z => ({ tag: z.tag, tipo: z.tipo, elemento: z.name, area: z.area, montaje: LZF.mon.o[lzOf(z, 'mon')], cableado: LZF.cab.o[lzOf(z, 'cab')], prueba: LZF.pf.o[lzOf(z, 'pf')] }))
      };
    }
    function comisImport(c) {
      if (!c || typeof c !== 'object') return 0;
      let n = 0;
      if (Array.isArray(c.circuitos)) {
        const ok = c.circuitos.filter(p => p && safeId(p.id));   // ids raros se ignoran
        TP.packs = ok.map(p => ({ id: safeId(p.id), nombre: safeStr(p.nombre, 120) || safeId(p.id), fluido: safeStr(p.fluido, 80), presion: safeStr(p.presion, 40),
          estado: Object.prototype.hasOwnProperty.call(TPST, p.estado) ? p.estado : 'pen', fecha: safeStr(p.fecha, 16), notas: safeStr(p.notas, 400) }));
        TP.asig = {};
        ok.forEach(p => (Array.isArray(p.lineas) ? p.lineas : []).forEach(id => { if (typeof id === 'string' && items.has(id)) TP.asig[id] = safeId(p.id); }));
        TP.confirmada = safeStr((/^confirmada el (.+)$/.exec(safeStr(c.asignacion, 60)) || [])[1], 40);
        TP.prop = Number(c.propuesta) || 1;   // archivos de antes del 20/12 vienen con la propuesta 1
        tpMigrar();
        tpSave(); n += TP.packs.length;
      }
      if (Array.isArray(c.torqueo)) {
        const byName = n2 => TQ_KEYS.find(k => TQST[k][0].toLowerCase() === String(n2 || '').toLowerCase()) || 'sin';
        tqUser = {};
        c.torqueo.forEach(t => {
          if (!t || !t.pos_mm) return;
          let J = JNT.find(x => x.key === t.pos_mm);
          if (!J) {   // si la unión se movió unos milímetros, se busca la más cercana (hasta 10 mm)
            const p = String(t.pos_mm).split(',').map(Number);
            let best = null, bd = 11;
            JNT.forEach(x => { const q = x.key.split(',').map(Number); const d = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); if (d < bd) { bd = d; best = x; } });
            J = best;
          }
          const k = byName(t.estado);
          if (J && k !== 'sin') { tqUser[J.key] = k; n++; }
        });
        store.set(TQ_KEY, tqUser);
        JNT.forEach(J => { if (J.mesh) J.mesh.material = tqMat[tqOf(J)]; });
      }
      if (Array.isArray(c.soldaduras)) n += sdImport(c.soldaduras);   // los archivos de antes del 22/12 no la traen: queda lo que haya
      if (Array.isArray(c.lazos)) {
        lzUser = {};
        c.lazos.forEach(z => {
          const Z = z && LZ.find(x => x.tag === z.tag); if (!Z) return;
          const back = (k, txt) => Object.keys(LZF[k].o).find(v => LZF[k].o[v] === txt);
          const u = {};
          [['mon', 'montaje'], ['cab', 'cableado'], ['pf', 'prueba']].forEach(([k, f]) => { const v = back(k, z[f]); if (v && v !== lzDef(Z, k)) u[k] = v; });
          if (Object.keys(u).length) lzUser[Z.tag] = u;
          n++;
        });
        store.set(LZ_KEY, lzUser);
      }
      renderTP(); renderTQ(); renderLZ(); tpRepaint();
      return n;
    }
    // inspector: estado de torqueo al tocar una unión, y lazo al tocar un instrumento
    function comisInspector(box, top, inf) {
      if (top && top.userData && top.userData.weld) { sdInspector(box, top.userData.weld); return; }
      if (top && top.userData && top.userData.joint) {
        const J = JNT.find(x => x.key === top.userData.joint); if (!J) return;
        const w = document.createElement('div'); w.className = 'i-row';
        w.innerHTML = `<span>Torqueo</span><select aria-label="Torqueo ${J.id}">${TQ_KEYS.map(k => `<option value="${k}"${k === tqOf(J) ? ' selected' : ''}>${TQST[k][0]}</option>`).join('')}</select>`;
        box.appendChild(w);
        w.querySelector('select').addEventListener('change', e => tqSet(J.key, e.target.value));
        return;
      }
      const z = inf && inf.tag && LZ.find(x => x.tag === inf.tag); if (!z) return;
      const w = document.createElement('div'); w.className = 'i-row';
      w.innerHTML = `<span>Prueba de lazo</span><select aria-label="Prueba funcional ${esc(z.tag)}">${Object.keys(LZF.pf.o).map(v => `<option value="${v}"${v === lzOf(z, 'pf') ? ' selected' : ''}>${LZF.pf.o[v]}</option>`).join('')}</select>`;
      box.appendChild(w);
      w.querySelector('select').addEventListener('change', e => lzSet(z.tag, 'pf', e.target.value));
    }
    // Exportaciones CSV y ficha imprimible de Comisionado (Circuitos, Torqueo y Lazos)
    const csvCell = s => `"${String(s == null ? '' : s).replace(/"/g, '""')}"`;
    const csvBuild = (title, head, rows) => '\ufeff' + [
      [title].map(csvCell).join(';'),
      head.map(csvCell).join(';')
    ].concat(rows.map(r => r.map(csvCell).join(';'))).join('\r\n');

    function tpCSV() {
      const rows = TP.packs.map(p => {
        const lns = TP_ITEMS.filter(it => TP.asig[it.id] === p.id).map(it => it.id);
        return [p.id, p.nombre, p.fluido, p.presion, TPST[p.estado] || p.estado, p.fecha, lns.length, lns.join(', '), p.notas];
      });
      return csvBuild(
        `Circuitos de prueba · ${META.proyecto || ''} · ${META.planta || ''} · ${hoy()}`,
        ['Circuito', 'Nombre', 'Fluido de prueba', 'Presión', 'Estado', 'Aprobado el', 'Cant. líneas', 'Líneas', 'Límites / Notas'],
        rows
      );
    }
    function tqCSV() {
      const rows = JNT.map(J => [J.id, J.area, J.itemName, J.dn, J.bolts, TQST[tqOf(J)][0], J.key]);
      return csvBuild(
        `Torqueo de uniones bridadas · ${META.proyecto || ''} · ${META.planta || ''} · ${hoy()}`,
        ['ID', 'Área', 'Elemento / Línea', 'Brida DN', 'Bulonería', 'Estado', 'Posición (mm)'],
        rows
      );
    }
    function lzCSV() {
      const rows = LZ.map(z => [
        z.tag, z.tipo, z.name, z.area,
        LZF.mon.o[lzOf(z, 'mon')], LZF.cab.o[lzOf(z, 'cab')], LZF.pf.o[lzOf(z, 'pf')],
        lzDone(z) ? 'Completo' : 'Pendiente'
      ]);
      return csvBuild(
        `Prueba de lazos (Loop Check) · ${META.proyecto || ''} · ${META.planta || ''} · ${hoy()}`,
        ['Tag', 'Tipo', 'Elemento', 'Área', 'Montaje', 'Cableado (emp. eléctrica)', 'Prueba funcional', 'Estado lazo'],
        rows
      );
    }
    function printComisReport() {
      const w = window.open('', '_blank', 'width=960,height=780');
      if (!w) { alertBox('El navegador bloqueó la ventana emergente de impresión.'); return; }
      const tpRows = TP.packs.map(p => {
        const lns = TP_ITEMS.filter(it => TP.asig[it.id] === p.id).map(it => it.id).join(', ') || '—';
        return `<tr><td><b>${esc(p.id)}</b></td><td>${esc(p.nombre)}</td><td>${esc(p.fluido || '—')}</td><td>${esc(p.presion || '—')}</td><td>${esc(TPST[p.estado] || p.estado)}</td><td>${esc(p.fecha || '—')}</td><td>${esc(lns)}</td><td>${esc(p.notas || '—')}</td></tr>`;
      }).join('');
      const sd = sdResumen(sdList());
      const tqCnt = {}; TQ_KEYS.forEach(k => { tqCnt[k] = 0; }); JNT.forEach(J => tqCnt[tqOf(J)]++);
      const tqRows = JNT.map(J => `<tr><td><b>${esc(J.id)}</b></td><td>${esc(J.area)}</td><td>${esc(J.itemName)}</td><td>${esc(J.dn)}</td><td>${esc(J.bolts)}</td><td>${esc(TQST[tqOf(J)][0])}</td></tr>`).join('');
      const lzRows = LZ.map(z => `<tr><td><b>${esc(z.tag)}</b></td><td>${esc(z.tipo)}</td><td>${esc(z.name)}</td><td>${esc(z.area)}</td><td>${esc(LZF.mon.o[lzOf(z, 'mon')])}</td><td>${esc(LZF.cab.o[lzOf(z, 'cab')])}</td><td>${esc(LZF.pf.o[lzOf(z, 'pf')])}</td></tr>`).join('');
      const doc = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Dossier Comisionado · ${esc(META.proyecto || '')}</title>
<style>
  body{font:12px/1.4 'Segoe UI',Arial,sans-serif;color:#111;margin:20px}
  h1{font-size:16px;margin:0 0 4px}
  .meta{color:#444;margin-bottom:14px;font-size:11px;border-bottom:2px solid #111;padding-bottom:8px}
  h2{font-size:13px;margin:18px 0 6px;border-bottom:1px solid #bbb;padding-bottom:3px}
  table{width:100%;border-collapse:collapse;font-size:11px;margin-bottom:10px}
  th,td{border:1px solid #cbd5e1;padding:4px 6px;text-align:left;vertical-align:top}
  th{background:#f1f5f9;font-weight:600}
  .sum{font-size:11px;margin:4px 0 8px;color:#334155}
  .noprint{margin-bottom:12px}
  @media print{.noprint{display:none} body{margin:10mm} h2{page-break-after:avoid}}
</style></head><body>
<div class="noprint"><button onclick="window.print()">Imprimir / Guardar PDF</button></div>
<h1>Dossier de Precomisionado y Pruebas · ${esc(META.proyecto || '')}</h1>
<div class="meta">${esc(META.planta || '')} · Fecha: ${esc(hoy())} · Avance general: ${esc($('avPct') ? $('avPct').textContent : '-')} · Maqueta ${esc(META.version || '')} · ${esc(META.responsable || '')}</div>
<h2>1. Circuitos de prueba hidráulica (Test Packs)</h2>
<div class="sum">Asignación: ${TP.confirmada ? 'confirmada el ' + esc(TP.confirmada) : 'propuesta por fluido (pendiente de confirmar)'}</div>
<table><thead><tr><th>ID</th><th>Circuito</th><th>Fluido</th><th>Presión</th><th>Estado</th><th>Aprobado</th><th>Líneas</th><th>Notas / Límites</th></tr></thead><tbody>${tpRows}</tbody></table>
<h2>2. Prueba de lazos (Loop Check)</h2>
<div class="sum">${LZ.filter(lzDone).length} de ${LZ.length} lazos completos.</div>
<table><thead><tr><th>Tag</th><th>Tipo</th><th>Elemento</th><th>Área</th><th>Montaje</th><th>Cableado (Eléc.)</th><th>Prueba funcional</th></tr></thead><tbody>${lzRows}</tbody></table>
<h2>3. Torqueo de uniones bridadas (${JNT.length} uniones)</h2>
<div class="sum">${TQ_KEYS.map(k => `${TQST[k][0]}: ${tqCnt[k]}`).join(' · ')}</div>
<table><thead><tr><th>ID</th><th>Área</th><th>Elemento / Línea</th><th>DN</th><th>Bulonería</th><th>Estado</th></tr></thead><tbody>${tqRows}</tbody></table>
<h2>4. Soldaduras (${sd.n} juntas)</h2>
<div class="sum">${SD_KEYS.map(k => `${SDST[k][0]}: ${sd[k]}`).join(' · ')} · ${sdNum(sd.pulgOk)} de ${sdNum(sd.pulg)} pulgadas soldadas</div>
<table><thead><tr><th>Línea</th><th>Área</th><th>Juntas</th><th>Presentadas</th><th>Soldadas</th><th>END aprobado</th><th>Pulgadas</th><th>Soldadores</th></tr></thead><tbody>${sdTabla()}</tbody></table>
</body></html>`;
      w.document.open(); w.document.write(doc); w.document.close();
      w.focus();
    }
    if ($('tpCsv')) $('tpCsv').addEventListener('click', () => download(`Circuitos-Prueba-skids-AES-${isoHoy()}.csv`, tpCSV(), 'text/csv;charset=utf-8'));
    if ($('tqCsv')) $('tqCsv').addEventListener('click', () => download(`Torqueo-Bridas-skids-AES-${isoHoy()}.csv`, tqCSV(), 'text/csv;charset=utf-8'));
    if ($('lzCsv')) $('lzCsv').addEventListener('click', () => download(`Lazos-LoopCheck-skids-AES-${isoHoy()}.csv`, lzCSV(), 'text/csv;charset=utf-8'));
    if ($('prbPrint')) $('prbPrint').addEventListener('click', printComisReport);

    renderTP(); renderTQ(); renderLZ();
    const sc0 = document.getElementById('saveChip');
    if (sc0) sc0.addEventListener('click', () => exportEstado());
    // si no se puede guardar y quedaron cambios sin bajar, el navegador pregunta antes de cerrar la página
    window.addEventListener('beforeunload', e => { if (STORE.dirty && (!STORE.ok || AS_FILE)) { e.preventDefault(); e.returnValue = ''; } });
    renderStoreBox(); saveChip();
    if (!STORE.ok) setTimeout(() => alertBox('Este navegador no deja guardar: al terminar, bajá el estado de obra en JSON.'), 400);

