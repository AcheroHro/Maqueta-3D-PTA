// @parte ui.js · 60-asbuilt-pcf · modo As-Built y previsualizador PCF. No corre suelta: build.py junta las partes en orden y saca esta línea.
    /* =================== 5. MODO AS-BUILT Y PREVISUALIZADOR PCF =================== */
    const AB_ST = {
      ok:  { n: 'Confirmado / PCF', c: 0x1f9d55, op: 1 },
      est: { n: 'Estimado / a confirmar', c: 0xf0a020, op: 1 },
      pen: { n: 'Pendiente de montaje', c: 0x22c3d6, op: 0.35 }
    };
    const abMat = {};
    Object.keys(AB_ST).forEach(k => {
      abMat[k] = new THREE.MeshStandardMaterial({ color: AB_ST[k].c, metalness: 0.05, roughness: 0.62, transparent: AB_ST[k].op < 1, opacity: AB_ST[k].op, depthWrite: AB_ST[k].op >= 1 });
    });
    const spoolTagSet = new Set((CTL.SPOOL_USE || []).map(u => u.tag || titleTag[u.t] || '').filter(Boolean));
    const EST_RE = /estimad|a confirmar|aproximad|deducid|verificar/i;
    const abCache = {};
    function abStateOf(id) {
      if (stateOf(id) === 'pen' || /^PEND-/.test(id)) return 'pen';
      if (abCache[id]) return abCache[id];
      if (/^(SK[AS]-L|TK-|BASE-|SKID-)/.test(id) || spoolTagSet.has(id)) return (abCache[id] = 'ok');
      const it = items.get(id);
      let isEst = false;
      if (it) {
        for (let i = 0; i < it.meshes.length; i++) {
          let p = it.meshes[i];
          while (p && p !== scene) {
            const inf = p.userData && p.userData.info;
            if (inf && (EST_RE.test(inf.d || '') || EST_RE.test(inf.t || ''))) { isEst = true; break; }
            p = p.parent;
          }
          if (isEst) break;
        }
      }
      return (abCache[id] = isEst ? 'est' : 'ok');
    }
    function abMatOf(id) { return abMat[abStateOf(id)]; }

    /* ---- Previsualizador drag & drop de archivos .pcf en 3D ---- */
    const pcfDrop = $('pcfDrop'), pcfPrevStatus = $('pcfPrevStatus'), pcfPrevCtrls = $('pcfPrevCtrls');
    // pcfPrevGroup (en el mundo: posición = punto de anclaje, giro) → pcfInner (corrido -puerto): así el spool gira
    // alrededor del extremo elegido y ese extremo queda clavado en las coordenadas X/Y/Z.
    let pcfPrevGroup = null, pcfInner = null, pcfPorts = [], pcfPort = 0, pcfPicking = false, pcfFile = null, pcfComps = [];
    const pcfQ = new THREE.Quaternion();
    const PCF_MAT = new THREE.MeshStandardMaterial({ color: 0xd946ef, metalness: 0.2, roughness: 0.4, emissive: 0x581c87, emissiveIntensity: 0.25 });
    const PORT_MAT = new THREE.MeshBasicMaterial({ color: 0x22d3ee, depthTest: false, transparent: true, opacity: 0.9 });
    const PORT_ON = new THREE.MeshBasicMaterial({ color: 0xfacc15, depthTest: false, transparent: true, opacity: 0.95 });
    const PCF_UP = new V(0, 1, 0);
    const PCF_OD = CTL.SP_OD, PCF_FL = CTL.SP_FL;   // tabla dimensional única (scene/00-base.js)
    // planta (mm, como el PCF: X este, Y norte, Z elevación) ↔ mundo de la maqueta (m, Y arriba)
    const plantToW = (X, Y, Z) => new V(X / 1000, Z / 1000, -Y / 1000);
    const wToPlant = w => [Math.round(w.x * 1000), Math.round(-w.z * 1000), Math.round(w.y * 1000)];
    const inchTxt = b => CTL.IN_BY_BORE[b] || (b ? b + '"' : '');

    // Extremos libres del PCF: los puntos donde no concurre otra pieza (a menos de 1 mm). Bridas y válvulas primero.
    function findPcfPorts(comps) {
      const pts = [];
      comps.forEach((c, i) => {
        (c.e || []).forEach(p => pts.push({ p, i, c }));
        if (c.b && (c.t === 'TEE' || c.t === 'OLET')) pts.push({ p: c.b, i, c });
      });
      const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      const free = pts.filter(x => !pts.some(y => y.i !== x.i && d3(x.p, y.p) < 1));
      const pri = t => t === 'FLANGE' ? 0 : t === 'VALVE' ? 1 : 2;
      const L = (free.length ? free : pts.slice(0, 1)).slice().sort((a, b) => pri(a.c.t) - pri(b.c.t));
      return L.map((x, k) => ({ n: k + 1, p: x.p, t: x.c.t, d: x.c.desc || x.c.t, bore: x.p[3] || 0 }));
    }
    function clearPcfPreview() {
      pcfPickEnd();
      if (pcfPrevGroup) {
        pcfPrevGroup.traverse(m => { if (m.isMesh && m.geometry) m.geometry.dispose(); if (m.isCSS2DObject && m.element) m.element.remove(); });
        scene.remove(pcfPrevGroup);
        pcfPrevGroup = pcfInner = null;
      }
      pcfPorts = []; pcfFile = null; pcfComps = [];
      if ($('pcfUsar')) $('pcfUsar').hidden = true;
      if (pcfPrevCtrls) pcfPrevCtrls.hidden = true;
      if (pcfPrevStatus) pcfPrevStatus.textContent = '';
      if (window.__requestRender) window.__requestRender(2);
    }
    function applyPcfTransform() {
      if (!pcfPrevGroup) return;
      const v = id => parseFloat($(id).value) || 0;
      pcfPrevGroup.position.copy(plantToW(v('pcfOx'), v('pcfOy'), v('pcfOz')));
      pcfPrevGroup.quaternion.copy(pcfQ);
      const pt = pcfPorts[pcfPort];
      if (pt) pcfInner.position.copy(pt.local).negate();
      pcfInner.children.forEach(m => { if (m.userData.portIdx != null) m.material = m.userData.portIdx === pcfPort ? PORT_ON : PORT_MAT; });
      pcfPrevGroup.updateMatrixWorld(true);
      if (window.__requestRender) window.__requestRender(2);
    }
    // Las piezas del spool en previsualización donde está ahora (planta, mm). Lo usan «Usar esta ubicación» y los planos
    function pcfPuntoEnPlanta(comps) {
      const p0 = comps[0].e[0] || comps[0].c;
      pcfPrevGroup.updateMatrixWorld(true);
      return p => { const w = pcfInner.localToWorld(new V((p[0] - p0[0]) / 1000, (p[2] - p0[2]) / 1000, -(p[1] - p0[1]) / 1000)); return [w.x * 1000, -w.z * 1000, w.y * 1000]; };
    }
    app.pcfPrevia = () => pcfPrevGroup && pcfComps.length ? { nombre: String(pcfFile || 'Trazado').replace(/\.(pcf|txt)$/i, ''), comps: window.MaquetaCarga.mover(pcfComps, pcfPuntoEnPlanta(pcfComps)) } : null;
    const setXYZ = P => { $('pcfOx').value = P[0]; $('pcfOy').value = P[1]; $('pcfOz').value = P[2]; };
    // Pone el extremo elegido en sus coordenadas del archivo y sin giro: si el PCF está en coordenadas de planta
    // (los que exporta la maqueta o Plant 3D con el mismo origen), el spool cae justo donde fue diseñado.
    function pcfToFile() {
      const pt = pcfPorts[pcfPort]; if (!pt) return;
      pcfQ.identity(); setXYZ(pt.p.slice(0, 3).map(Math.round)); applyPcfTransform();
    }
    // Aviso de unidades: el lector ya pasó todo a mm y pulgadas; se dice cuando el archivo venía en otras
    const pcfUnitsNote = r => {
      const U = { INCH: 'pulgadas', INCHES: 'pulgadas', IN: 'pulgadas', M: 'metros', METRE: 'metros', METER: 'metros', METRES: 'metros', METERS: 'metros', MM: 'mm' };
      const n = [];
      if (r.units && r.units.coords !== 'MM') n.push(`coordenadas en ${U[r.units.coords] || r.units.coords}`);
      if (r.units && r.units.bore === 'MM') n.push('diámetros en mm');
      return (n.length ? `El archivo trae ${n.join(' y ')}: se pasaron a mm y pulgadas. ` : '') + (r.warnings || []).join(' ');
    };
    function loadPcfPreview(name, text) {
      clearPcfPreview();
      // Mismo lector que la prueba de ida y vuelta (src/js/pcf-export.js) y que scripts/import_pcf.py
      const parsed = window.MaquetaPCF.parse(text), comps = parsed.comps;
      const skipped = Object.keys(parsed.skipped).map(k => `${parsed.skipped[k]} ${k}`).join(', ');
      if (!comps.length) { alertBox(`No se encontraron componentes válidos en el archivo .pcf.${skipped ? ` Piezas no reconocidas: ${skipped}.` : ''}`); return; }
      // Geometría local centrada en el primer punto del PCF (una OLET no tiene extremos: usa su centro)
      const p0 = comps[0].e[0] || comps[0].c;
      const P = a => new V((a[0] - p0[0]) / 1000, (a[2] - p0[2]) / 1000, -(a[1] - p0[1]) / 1000);
      const grp = new THREE.Group(), inner = new THREE.Group();
      grp.name = 'pcfPreview'; grp.add(inner);
      const addCyl = (a, b, r1, r2, desc, isPipe = false) => {
        const d = new V().subVectors(b, a), L = d.length();
        if (L < 1e-4) return;
        const m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, L, 18), PCF_MAT);
        if (isPipe) m.userData.pipeLen = L;
        m.position.copy(a).addScaledVector(d, 0.5);
        m.quaternion.setFromUnitVectors(PCF_UP, d.normalize());
        m.userData.info = { t: `Preview PCF · ${name}`, d: desc || 'Componente PCF en previsualización' };
        inner.add(m);
      };
      const odOf = dn => PCF_OD[dn] || dn * 0.0254 * 1.15;
      comps.forEach(c => {
        if (c.t === 'OLET') {
          // Sin extremos: cuerpo desde el centro (sobre el caño principal) hasta la boca de la derivación
          const bn = c.b[3] || 0.5;
          addCyl(P(c.c), P(c.b), odOf(bn) * 0.75, odOf(bn) * 0.75, c.desc || 'Olet PCF');
          return;
        }
        const dn = c.e[0][3] || 2;
        const od = odOf(dn);
        const a = P(c.e[0]), b = c.e[1] ? P(c.e[1]) : a;
        if (c.t === 'FLANGE') {
          const d = a.clone().sub(b), L = Math.max(d.length(), 0.02);
          addCyl(b, b.clone().addScaledVector(d.length() > 1e-4 ? d.normalize() : PCF_UP, L), (PCF_FL[dn] || od * 2.5) / 2, (PCF_FL[dn] || od * 2.5) / 2, c.desc || 'Brida PCF');
        } else if (/^REDUCER/.test(c.t) && c.e.length >= 2) {
          const od2 = PCF_OD[c.e[1][3]] || (c.e[1][3] || dn) * 0.0254 * 1.15;
          addCyl(a, b, od / 2, od2 / 2, c.desc || 'Reducción PCF');
        } else if (c.t === 'ELBOW' && c.c) {
          const C = P(c.c);
          addCyl(a, C, od / 2, od / 2, c.desc || 'Codo PCF');
          addCyl(C, b, od / 2, od / 2, c.desc || 'Codo PCF');
        } else if (c.t === 'TEE' && c.c && c.b) {
          addCyl(a, b, od * 0.65, od * 0.65, c.desc || 'Tee PCF');
          addCyl(P(c.c), P(c.b), od * 0.65, od * 0.65, c.desc || 'Tee PCF');
        } else if (c.t === 'VALVE') {
          addCyl(a, b, od * 0.9, od * 0.9, c.desc || 'Válvula PCF');
        } else if (c.t === 'UNION') {
          addCyl(a, b, od * 0.8, od * 0.8, c.desc || 'Unión doble PCF');
        } else if (c.t === 'COUPLING') {
          addCyl(a, b, od * 0.66, od * 0.66, c.desc || 'Cupla PCF');
        } else if (c.t === 'CAP' || c.t === 'PLUG') {
          addCyl(a, b, od * 0.62, od * 0.62, c.desc || (c.t === 'CAP' ? 'Casquete PCF' : 'Tapón PCF'));
        } else if (c.e.length >= 2) {
          addCyl(a, b, od / 2, od / 2, c.desc || (c.t === 'PIPE' ? 'Caño PCF' : `${c.t} PCF`), c.t === 'PIPE');
        }
      });
      // Puertos: esfera y rótulo P1, P2… en cada extremo libre (no se tocan: el clic pasa a la maqueta)
      pcfPorts = findPcfPorts(comps);
      pcfPorts.forEach((pt, k) => {
        pt.local = P(pt.p);
        const r = Math.max(0.018, odOf(pt.bore || 2) * 0.45);
        const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), PORT_MAT);
        m.position.copy(pt.local); m.renderOrder = 30; m.userData.portIdx = k; m.userData.noRay = true;
        inner.add(m);
        if (CSS2DObject) {
          const div = document.createElement('div'); div.className = 'lbl pcf-port'; div.textContent = 'P' + pt.n;
          const l = new CSS2DObject(div); l.position.copy(pt.local).add(new V(0, r + 0.04, 0)); l.userData.noRay = true; inner.add(l);
        }
      });
      const sel = $('pcfPortSel');
      if (sel) sel.innerHTML = pcfPorts.map((pt, k) => `<option value="${k}">P${pt.n} · ${esc(String(pt.d).slice(0, 42))}${pt.bore ? ' · ' + inchTxt(pt.bore) : ''}</option>`).join('');
      pcfPort = 0;
      pcfPrevGroup = grp; pcfInner = inner; pcfFile = name; pcfComps = comps;
      scene.add(pcfPrevGroup);
      // Si el archivo trae coordenadas de planta que caen dentro de la maqueta, se muestra en su lugar
      const box = new THREE.Box3();
      scene.children.forEach(o => { if (o !== grp && o.isObject3D && o.visible && !o.isLight) box.expandByObject(o); });
      const home = pcfPorts[0] ? plantToW(pcfPorts[0].p[0], pcfPorts[0].p[1], pcfPorts[0].p[2]) : null;
      const inPlace = home && !box.isEmpty() && box.expandByScalar(1).containsPoint(home);
      pcfQ.identity();
      if (inPlace) pcfToFile();
      else { if (!$('pcfOx').value) setXYZ([1400, -4000, 1000]); applyPcfTransform(); }
      if (pcfPrevCtrls) pcfPrevCtrls.hidden = false;
      if (pcfPrevStatus) pcfPrevStatus.textContent = `Cargado: ${name} (${comps.length} piezas en magenta, ${pcfPorts.length} extremo${pcfPorts.length === 1 ? '' : 's'} libre${pcfPorts.length === 1 ? '' : 's'}). ` +
        (inPlace ? 'Quedó en las coordenadas del archivo. ' : 'Elegí el extremo y tocá «Anclar en 3D» para apoyarlo en una brida o boca. ') +
        (skipped ? `Quedaron afuera, sin reconocer: ${skipped}. ` : '') + pcfUnitsNote(parsed);
      flyToObjs([pcfPrevGroup]);
    }

    /* «Anclar en 3D»: el próximo toque en la maqueta fija el extremo elegido. Imán, en orden: boca abierta de una línea
       PCF (punta exacta), extremo de brida o válvula PCF, punto de snap de bridas y boquillas, o el punto tocado. */
    let pcfEnds = null;
    function pcfSnapEnds() {
      if (pcfEnds) return pcfEnds;
      pcfEnds = [];
      const P = window.MaquetaPCF, reg = app.pcfReg;
      if (!P || !reg) return pcfEnds;
      P.openEnds([...reg.values()], 'planta', { gap: 6 }).forEach(b => pcfEnds.push({ w: plantToW(b.p[0], b.p[1], b.p[2]), pri: 0, lbl: `boca abierta de ${b.id} (${b.t})` }));
      reg.forEach(rec => (rec.comps || []).forEach(c => {
        if (c.t !== 'FLANGE' && c.t !== 'VALVE') return;
        (c.ew || []).forEach(p => pcfEnds.push({ w: plantToW(p[0], p[1], p[2]), pri: 1, lbl: `${c.t === 'FLANGE' ? 'brida' : 'válvula'} de ${rec.id}` }));
      }));
      return pcfEnds;
    }
    function pcfSnap(pt) {
      let best = null, bd = Infinity;
      pcfSnapEnds().forEach(x => { const d = x.w.distanceTo(pt) + x.pri * 0.03; if (d < 0.16 && d < bd) { bd = d; best = x; } });
      if (best) return { w: best.w.clone(), lbl: best.lbl };
      let sn = null, sd = 0.16;
      (SNAP_POINTS || []).forEach(x => { const d = x.pos.distanceTo(pt); if (d < sd) { sd = d; sn = x; } });
      if (sn) return { w: sn.pos.clone(), lbl: sn.label || 'punto de snap' };
      return { w: pt.clone(), lbl: 'punto tocado' };
    }
    function pcfPickEnd(msg) {
      if (!pcfPicking) return;
      pcfPicking = false;
      if (pickHook === pcfOnPick) pickHook = null;
      if (pcfPrevGroup) pcfPrevGroup.userData.noRay = false;
      if ($('pcfPickBtn')) $('pcfPickBtn').classList.remove('on');
      if (msg && pcfPrevStatus) pcfPrevStatus.textContent = msg;
    }
    function pcfOnPick(hits) {
      if (!pcfPicking) return false;
      const h = hits.find(x => { for (let o = x.object; o; o = o.parent) if (o === pcfPrevGroup) return false; return true; });
      if (!h) return true;
      const t = pcfSnap(h.point), P = wToPlant(t.w), pt = pcfPorts[pcfPort];
      setXYZ(P); applyPcfTransform();
      const msg = `P${pt ? pt.n : 1} apoyado en ${t.lbl}: X ${P[0]} · Y ${P[1]} · Z ${P[2]} mm. Girá con los botones: el extremo no se mueve.`;
      pcfPickEnd(msg);
      if (typeof infoBox !== 'undefined' && infoBox) infoBox.innerHTML = `<b>Spool PCF anclado</b><p>${esc(msg)}</p>`;
      if (cgMano && typeof infoBox !== 'undefined' && infoBox) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'sm'; b.textContent = 'Usar esta ubicación';
        b.addEventListener('click', cgUsar); infoBox.appendChild(b);
      }
      return true;
    }
    function pcfPickStart() {
      if (!pcfPrevGroup) return;
      if (pcfPicking) { pcfPickEnd('Anclaje cancelado.'); return; }
      if (window.__pcfUI && window.__pcfUI.isOpen && window.__pcfUI.isOpen()) window.__pcfUI.close();
      if (measuring) setMeasureMode(false);
      if (window.matchMedia('(max-width:760px)').matches && typeof setSideOpen === 'function') setSideOpen(false);
      pcfPicking = true;
      pickHook = pcfOnPick;
      pcfPrevGroup.userData.noRay = true;
      $('pcfPickBtn').classList.add('on');
      const pt = pcfPorts[pcfPort];
      if (pcfPrevStatus) pcfPrevStatus.textContent = `Tocá una brida, válvula, boquilla o punto de la maqueta para apoyar P${pt ? pt.n : 1} (Esc cancela)…`;
      // en el celular el panel se cierra para tocar la maqueta: la indicación va al cuadro de abajo
      if (typeof infoBox !== 'undefined' && infoBox) infoBox.innerHTML = `<b>Anclar spool PCF</b><p>Tocá la brida, válvula o boca donde apoyar P${pt ? pt.n : 1}. Esc cancela.</p>`;
    }
    // giro de 90° alrededor de un eje de planta (X este, Y norte, Z vertical), siempre sobre el extremo anclado
    const PLANT_AXIS = { x: new V(1, 0, 0), y: new V(0, 0, -1), z: new V(0, 1, 0) };
    function pcfRotate(ax) {
      if (!pcfPrevGroup) return;
      pcfQ.premultiply(new THREE.Quaternion().setFromAxisAngle(PLANT_AXIS[ax], Math.PI / 2));
      applyPcfTransform();
    }
    if (pcfDrop) {
      const readPcfFile = f => {
        if (!f) return;
        const r = new FileReader();
        r.onload = () => loadPcfPreview(f.name, String(r.result || ''));
        r.readAsText(f);
      };
      pcfDrop.addEventListener('click', () => {
        const inp = document.createElement('input');
        inp.type = 'file'; inp.accept = '.pcf,.txt';
        inp.onchange = () => readPcfFile(inp.files && inp.files[0]);
        inp.click();
      });
      pcfDrop.addEventListener('dragover', e => { e.preventDefault(); pcfDrop.style.borderColor = 'var(--acc)'; });
      pcfDrop.addEventListener('dragleave', () => { pcfDrop.style.borderColor = 'var(--line)'; });
      pcfDrop.addEventListener('drop', e => {
        e.preventDefault(); pcfDrop.style.borderColor = 'var(--line)';
        readPcfFile(e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]);
      });
      ['pcfOx', 'pcfOy', 'pcfOz'].forEach(id => { if ($(id)) $(id).addEventListener('input', applyPcfTransform); });
      if ($('pcfPortSel')) $('pcfPortSel').addEventListener('change', () => {
        // cambiar de extremo no mueve el spool: el nuevo extremo toma las coordenadas donde está ahora
        const k = +$('pcfPortSel').value || 0, pt = pcfPorts[k];
        if (!pt || !pcfInner) return;
        const w = pcfInner.localToWorld(pt.local.clone());
        pcfPort = k; setXYZ(wToPlant(w)); applyPcfTransform();
      });
      ['x', 'y', 'z'].forEach(ax => { const b = $('pcfRot' + ax.toUpperCase()); if (b) b.addEventListener('click', () => pcfRotate(ax)); });
      if ($('pcfPickBtn')) $('pcfPickBtn').addEventListener('click', pcfPickStart);
      if ($('pcfHome')) $('pcfHome').addEventListener('click', pcfToFile);
      if ($('pcfFit')) $('pcfFit').addEventListener('click', () => { if (pcfPrevGroup) flyToObjs([pcfPrevGroup]); });
      if ($('pcfClear')) $('pcfClear').addEventListener('click', clearPcfPreview);
      window.addEventListener('keydown', e => { if (e.key === 'Escape' && pcfPicking) pcfPickEnd('Anclaje cancelado.'); });
    }

    renderPunch();
    setTab('capas');
    cgAlAbrir();
    const avStates = ST_KEYS.map(k => ({ k, n: ST[k].n, c: '#' + ST[k].c.toString(16).padStart(6, '0') }));
    window.__ctlUI = { carga: { abrir: cgAbrir, filas: () => cgFilas, cargar: cgCargar, locales: cgLocales, usar: cgUsar }, items: itemList, PUNCH, pins, buildMTO, setColMode, colMode: () => colMode, setTab, stateOf, setState, avStates, exportEstado, importEstado, mtoRows, mtoCSV, itemOfObj, TP: () => TP, JNT, soldaduras: { list: sdList, set: sdSet, estado: sdOf, dato: sdDato, resumen: () => sdResumen(sdList()), csv: sdCSV }, LZ, comisExport, comisImport, setPrbSub, STORE, tqSet, lzSet, tpMatOf, abStateOf, pcfPrev: { load: loadPcfPreview, ports: () => pcfPorts, group: () => pcfPrevGroup, pick: pcfPickStart, rotate: pcfRotate, toFile: pcfToFile }, uniones: { list: () => weldList(), csv: () => weldCSV() }, informe: { html: informeHtml, whatsapp: whatsappText, print: printObraReport }, bocas: { calc: bocCalc, revisar: bocRevisar, render: renderBocas, reg: () => app.pcfReg } };
  })();

