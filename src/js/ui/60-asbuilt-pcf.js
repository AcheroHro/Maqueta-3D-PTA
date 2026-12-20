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
    let pcfPrevGroup = null, pcfRotStep = 0;
    const PCF_MAT = new THREE.MeshStandardMaterial({ color: 0xd946ef, metalness: 0.2, roughness: 0.4, emissive: 0x581c87, emissiveIntensity: 0.25 });
    const PCF_UP = new V(0, 1, 0);
    const PCF_OD = CTL.SP_OD || { 0.5: 0.0213, 0.75: 0.0267, 1: 0.0334, 1.25: 0.0422, 1.5: 0.0483, 2: 0.0603, 3: 0.0889, 4: 0.1143 };
    const PCF_FL = { 0.5: 0.089, 0.75: 0.099, 1: 0.108, 1.25: 0.117, 1.5: 0.127, 2: 0.152, 3: 0.190, 4: 0.229 };

    function clearPcfPreview() {
      if (pcfPrevGroup) {
        pcfPrevGroup.traverse(m => { if (m.isMesh && m.geometry) m.geometry.dispose(); });
        scene.remove(pcfPrevGroup);
        pcfPrevGroup = null;
      }
      if (pcfPrevCtrls) pcfPrevCtrls.hidden = true;
      if (pcfPrevStatus) pcfPrevStatus.textContent = '';
      if (window.__requestRender) window.__requestRender(2);
    }
    function applyPcfTransform() {
      if (!pcfPrevGroup) return;
      const ox = (parseFloat($('pcfOx').value) || 0) / 1000;
      const oy = (parseFloat($('pcfOy').value) || 0) / 1000;
      const oz = (parseFloat($('pcfOz').value) || 0) / 1000;
      pcfPrevGroup.position.set(ox, oy, oz);
      pcfPrevGroup.rotation.set(0, pcfRotStep * Math.PI / 2, 0);
      if (window.__requestRender) window.__requestRender(2);
    }
    function loadPcfPreview(name, text) {
      clearPcfPreview();
      // Mismo lector que la prueba de ida y vuelta (src/js/pcf-export.js) y que scripts/import_pcf.py
      const parsed = window.MaquetaPCF.parse(text), comps = parsed.comps;
      const skipped = Object.keys(parsed.skipped).map(k => `${parsed.skipped[k]} ${k}`).join(', ');
      if (!comps.length) { alertBox(`No se encontraron componentes válidos en el archivo .pcf.${skipped ? ` Piezas no reconocidas: ${skipped}.` : ''}`); return; }
      // Centrar en el primer punto del PCF para ubicarlo fácil con los controles X/Y/Z (una OLET no tiene extremos: usa su centro)
      const p0 = comps[0].e[0] || comps[0].c;
      const P = a => new V((a[0] - p0[0]) / 1000, (a[2] - p0[2]) / 1000, -(a[1] - p0[1]) / 1000);
      const grp = new THREE.Group();
      grp.name = 'pcfPreview';
      const addCyl = (a, b, r1, r2, desc, isPipe = false) => {
        const d = new V().subVectors(b, a), L = d.length();
        if (L < 1e-4) return;
        const m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, L, 18), PCF_MAT);
        if (isPipe) m.userData.pipeLen = L;
        m.position.copy(a).addScaledVector(d, 0.5);
        m.quaternion.setFromUnitVectors(PCF_UP, d.normalize());
        m.userData.info = { t: `Preview PCF · ${name}`, d: desc || 'Componente PCF en previsualización' };
        grp.add(m);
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
      pcfPrevGroup = grp;
      pcfRotStep = 0;
      scene.add(pcfPrevGroup);
      applyPcfTransform();
      if (pcfPrevCtrls) pcfPrevCtrls.hidden = false;
      if (pcfPrevStatus) pcfPrevStatus.textContent = `Cargado: ${name} (${comps.length} piezas en magenta). Ajustá X/Y/Z o rotá para verificar.${skipped ? ` Quedaron afuera, sin reconocer: ${skipped}.` : ''}`;
      flyToObjs([pcfPrevGroup]);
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
      if ($('pcfRotY')) $('pcfRotY').addEventListener('click', () => { pcfRotStep = (pcfRotStep + 1) % 4; applyPcfTransform(); });
      if ($('pcfFit')) $('pcfFit').addEventListener('click', () => { if (pcfPrevGroup) flyToObjs([pcfPrevGroup]); });
      if ($('pcfClear')) $('pcfClear').addEventListener('click', clearPcfPreview);
    }

    renderPunch();
    setTab('capas');
    const avStates = ST_KEYS.map(k => ({ k, n: ST[k].n, c: '#' + ST[k].c.toString(16).padStart(6, '0') }));
    window.__ctlUI = { items: itemList, PUNCH, pins, buildMTO, setColMode, setTab, stateOf, setState, avStates, exportEstado, importEstado, mtoRows, mtoCSV, itemOfObj, TP: () => TP, JNT, LZ, comisExport, comisImport, setPrbSub, STORE, tqSet, lzSet, tpMatOf, abStateOf, uniones: { list: () => weldList(), csv: () => weldCSV() }, informe: { html: informeHtml, whatsapp: whatsappText, print: printObraReport }, bocas: { calc: bocCalc, revisar: bocRevisar, render: renderBocas, reg: () => app.pcfReg } };
    document.querySelectorAll('#ctlSaved, .ctl-saved').forEach(el => { el.textContent = storageStatusText(); el.classList.toggle('bad', !STORE.ok); });
  })();

