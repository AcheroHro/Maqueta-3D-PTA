// @parte ui.js · 55-informe-obra · informe de obra para imprimir o guardar en PDF y resumen para WhatsApp. No corre suelta: build.py junta las partes en orden y saca esta línea.
    /* =================== 5. INFORME DE OBRA (20/12/2026) ===================
       Junta en una hoja A4 lo que ya está en el panel: avance por grupo, lo que falta montar con su material, el material
       de lo pendiente (el mismo filtro «Pendiente» del MTO), los pendientes abiertos y el estado de pruebas, torqueo y lazos.
       Se imprime desde la misma página (sin ventana emergente, que el navegador puede bloquear): mientras se imprime solo se
       ve el informe. El resumen para WhatsApp es texto corto que se copia al portapapeles. */
    const IO_FECHA = () => new Date().toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    const ioHex = k => '#' + ST[k].c.toString(16).padStart(6, '0');
    // Avance por grupo, en el orden del panel. El % es montado sobre lo propio (sin terceros), igual que la barra.
    function ioAvance() {
      const grupos = new Map(), tot = { mon: 0, pre: 0, pen: 0, ter: 0, sr: 0, n: 0 };
      itemList.forEach(it => {
        const g = grupos.get(it.grp) || { grp: it.grp, mon: 0, pre: 0, pen: 0, ter: 0, sr: 0, n: 0 };
        const s = stateOf(it.id);
        g[s]++; g.n++; tot[s]++; tot.n++;
        grupos.set(it.grp, g);
      });
      const pct = c => (c.n - c.ter ? Math.round(100 * c.mon / (c.n - c.ter)) : 0);
      // orden del informe: skid y obra de ácido, de soda, lo común, tanques y bases, y al final la cañería existente
      const ORD = [/^skid [áa]cido/i, /interconexiones [áa]cido/i, /^skid soda/i, /interconexiones soda/i, /com[uú]n/i];
      const ord = g => { if (/existente/i.test(g)) return 99; const i = ORD.findIndex(r => r.test(g)); return i < 0 ? 50 : i; };
      return { grupos: [...grupos.values()].sort((a, b) => ord(a.grp) - ord(b.grp)), tot, pct };
    }
    // Lo que falta montar: presentado o pendiente (sin la cañería existente). «Sin relevar» se cuenta aparte.
    const ioPorMontar = () => itemList.filter(it => !isExistId(it.id) && (stateOf(it.id) === 'pen' || stateOf(it.id) === 'pre'));
    // Material de lo que no está montado: mismo criterio que el filtro «Pendiente» del MTO (pendiente, presentado y sin relevar)
    function ioMaterial() {
      const out = new Map();
      mqAll().forEach(r => {
        if (r.origen === 'Existente') return;
        const q = Object.entries(r.ids || {}).reduce((s, [id, v]) => s + (stMatch('pen', id) ? v : 0), 0);
        if (q < 1e-9) return;
        const k = [r.cat, r.desc, r.dn, r.unit].join('|');
        const x = out.get(k) || { cat: r.cat, desc: r.desc, dn: r.dn, unit: r.unit, qty: 0 };
        x.qty += q; out.set(k, x);
      });
      return [...out.values()].sort(mqSort);
    }
    const ioQty = r => (r.unit === 'm' ? mqNum(r.qty, 2) : String(Math.round(r.qty))) + ' ' + r.unit;
    const ioAbiertos = () => PUNCH.filter(P => !isRes(P));
    function ioPruebas() {
      const tp = {}; Object.keys(TPST).forEach(k => { tp[k] = 0; }); TP.packs.forEach(p => { tp[p.estado] = (tp[p.estado] || 0) + 1; });
      const tq = {}; TQ_KEYS.forEach(k => { tq[k] = 0; }); JNT.forEach(J => tq[tqOf(J)]++);
      return { tp, tq, sd: sdResumen(sdList()), lzOk: LZ.filter(lzDone).length };
    }

    function informeHtml() {
      const A = ioAvance(), pm = ioPorMontar(), mat = ioMaterial(), t = mqTotals(mat), ab = ioAbiertos(), pr = ioPruebas();
      const nSr = itemList.filter(it => !isExistId(it.id) && stateOf(it.id) === 'sr').length;
      const chip = k => `<span class="io-chip" style="background:${ioHex(k)}"></span>`;
      const head = `<tr><th>Grupo</th>${ST_KEYS.map(k => `<th class="n">${chip(k)}${esc(ST[k].n)}</th>`).join('')}<th class="n">Total</th><th class="n">% montado</th></tr>`;
      const fila = (g, nombre, cls) => `<tr${cls ? ` class="${cls}"` : ''}><td>${esc(nombre)}</td>${ST_KEYS.map(k => `<td class="n">${g[k] || '·'}</td>`).join('')}<td class="n">${g.n}</td><td class="n"><b>${A.pct(g)} %</b></td></tr>`;
      const gOrd = new Map(A.grupos.map((g, i) => [g.grp, i]));
      pm.sort((a, b) => gOrd.get(a.grp) - gOrd.get(b.grp));
      const avRows = A.grupos.map(g => fila(g, g.grp)).join('') + fila(A.tot, 'Total', 'tot');

      let pmRows = '', grp = '';
      pm.forEach(it => {
        if (it.grp !== grp) { grp = it.grp; pmRows += `<tr class="grp"><td colspan="3">${esc(grp)}</td></tr>`; }
        const s = stateOf(it.id);
        pmRows += `<tr><td>${chip(s)}${esc(it.name)}</td><td>${esc(ST[s].n)}</td><td>${esc(mqItemShort(it.id) || '—')}</td></tr>`;
      });

      const dn = [...t.dn.entries()].sort((a, b) => String(a[0]).localeCompare(String(b[0]), 'es', { numeric: true }))
        .map(([d, m]) => `${esc(d || 's/d')}: <b>${mqNum(m, 1)} m</b>`).join(' · ');
      let matRows = '', cat = '';
      mat.forEach(r => {
        if (r.cat !== cat) { cat = r.cat; matRows += `<tr class="grp"><td colspan="3">${esc(cat)}</td></tr>`; }
        matRows += `<tr><td>${esc(r.desc)}</td><td>${esc(r.dn || '')}</td><td class="n">${esc(ioQty(r))}</td></tr>`;
      });

      const abRows = ab.map(P => `<tr><td class="nw"><b>${esc(P.id)}</b></td><td><b>${esc(P.t)}</b>${P.d ? `<div class="io-d">${esc(P.d)}</div>` : ''}</td><td>${esc(P.resp || '—')}</td><td>${esc(P.f || '—')}</td></tr>`).join('');
      const tpRows = TP.packs.map(p => `<tr><td><b>${esc(p.id)}</b></td><td>${esc(p.nombre)}</td><td class="n">${TP_ITEMS.filter(it => TP.asig[it.id] === p.id).length}</td><td>${esc(TPST[p.estado] || p.estado)}${p.fecha ? ' · ' + esc(p.fecha) : ''}</td></tr>`).join('');

      return `<div class="io-page">
<div class="io-h">
  <div><h1>Informe de obra</h1><div class="io-sub">${esc(META.proyecto || '')}${META.planta ? ' · ' + esc(META.planta) : ''}</div></div>
  <table class="io-meta">
    <tr><th>Fecha</th><td>${esc(IO_FECHA())}</td></tr>
    <tr><th>Maqueta</th><td>${esc(META.version || '—')}</td></tr>
    <tr><th>Responsable</th><td>${esc(META.responsable || '—')}</td></tr>
  </table>
</div>
<div class="io-kpis">
  <div><b>${A.pct(A.tot)} %</b><span>montado (${A.tot.mon} de ${A.tot.n - A.tot.ter} elementos propios)</span></div>
  <div><b>${pm.length}</b><span>por montar (presentado o pendiente)</span></div>
  <div><b>${ab.length}</b><span>pendientes abiertos</span></div>
  <div><b>${pr.tq.tq + pr.tq.ver} / ${JNT.length}</b><span>uniones bridadas torqueadas</span></div>
</div>

<h2>1. Avance por grupo</h2>
<table class="io-t"><thead>${head}</thead><tbody>${avRows}</tbody></table>
<p class="io-n">El % no cuenta lo de terceros, igual que la barra del panel.</p>

<h2>2. Por montar (${pm.length})</h2>
${pm.length ? `<table class="io-t"><thead><tr><th>Elemento</th><th>Estado</th><th>Material</th></tr></thead><tbody>${pmRows}</tbody></table>` : '<p class="io-n">No hay elementos presentados ni pendientes.</p>'}
${nSr ? `<p class="io-n">Además hay ${nSr} elemento${nSr > 1 ? 's' : ''} sin relevar que no se listan acá.</p>` : ''}

<h2>3. Material de lo que falta montar</h2>
<p class="io-n">Pendiente, presentado y sin relevar, sin la cañería existente: es el filtro «Pendiente» del MTO.</p>
<div class="io-kpis sm">
  <div><b>${mqNum(t.can, 1)} m</b><span>de caño</span></div>
  <div><b>${Math.round(t.acc)}</b><span>accesorios y bridas</span></div>
  <div><b>${Math.round(t.val)}</b><span>válvulas</span></div>
  <div><b>${Math.round(t.esp)}</b><span>espárragos</span></div>
</div>
${dn ? `<p class="io-n">Caño por diámetro: ${dn}</p>` : ''}
${mat.length ? `<table class="io-t"><thead><tr><th>Descripción</th><th>DN</th><th class="n">Cantidad</th></tr></thead><tbody>${matRows}</tbody></table>` : ''}

<h2>4. Pendientes abiertos (${ab.length})</h2>
${ab.length ? `<table class="io-t"><thead><tr><th>ID</th><th>Pendiente</th><th>Responsable</th><th>Desde</th></tr></thead><tbody>${abRows}</tbody></table>` : '<p class="io-n">No hay pendientes abiertos.</p>'}

<h2>5. Pruebas, soldaduras, torqueo y lazos</h2>
<table class="io-t"><thead><tr><th>Circuito</th><th>Nombre</th><th class="n">Elementos</th><th>Estado</th></tr></thead><tbody>${tpRows}</tbody></table>
<p class="io-n">Asignación de circuitos: ${TP.confirmada ? 'confirmada el ' + esc(TP.confirmada) : 'propuesta por fluido, sin confirmar'}.</p>
<p class="io-n">Seguimiento de ${pr.sd.n} soldaduras: ${SD_KEYS.map(k => `${esc(SDST[k][0])} ${pr.sd[k]}`).join(' · ')} · ${sdNum(pr.sd.pulgOk)} de ${sdNum(pr.sd.pulg)} pulgadas soldadas.</p>
<p class="io-n">Torqueo de ${JNT.length} uniones bridadas: ${TQ_KEYS.map(k => `${esc(TQST[k][0])} ${pr.tq[k]}`).join(' · ')}.</p>
<p class="io-n">Lazos de instrumentos: ${pr.lzOk} de ${LZ.length} completos (montaje, cableado y prueba funcional).</p>
<div class="io-f">Generado con la maqueta 3D ${esc(META.version || '')} · ${esc(IO_FECHA())}</div>
</div>`;
    }

    let ioDoc = null;
    function ioCleanup() { document.documentElement.classList.remove('io-printing'); if (ioDoc) { ioDoc.remove(); ioDoc = null; } }
    function printObraReport() {
      ioCleanup();
      ioDoc = document.createElement('div');
      ioDoc.id = 'ioDoc';
      ioDoc.innerHTML = informeHtml();
      document.body.appendChild(ioDoc);
      document.documentElement.classList.add('io-printing');
      const prevTitle = document.title;
      document.title = `Informe de obra ${isoHoy()}`;   // nombre que sugiere el navegador al guardar el PDF
      window.addEventListener('afterprint', () => { document.title = prevTitle; ioCleanup(); }, { once: true });
      setTimeout(() => window.print(), 30);
    }

    // Resumen corto para pegar en WhatsApp (negritas con *…*)
    function whatsappText() {
      const A = ioAvance(), pm = ioPorMontar(), ab = ioAbiertos(), pr = ioPruebas();
      const L = [`*Parte de obra · ${META.proyecto || 'Skids'}*`, `${META.planta ? META.planta + ' · ' : ''}${IO_FECHA()}`, ''];
      L.push(`*Avance: ${A.pct(A.tot)} % montado* (${A.tot.mon} de ${A.tot.n - A.tot.ter})`);
      A.grupos.filter(g => g.n - g.ter > 0 && !/existente/i.test(g.grp)).forEach(g => L.push(`• ${g.grp}: ${A.pct(g)} % (${g.mon}/${g.n - g.ter})`));
      L.push('');
      if (pm.length) {
        L.push(`*Por montar (${pm.length}):*`);
        const MAX = 12;
        pm.slice(0, MAX).forEach(it => L.push(`• ${it.id}${stateOf(it.id) === 'pre' ? ' (presentado)' : ''}`));
        if (pm.length > MAX) L.push(`• y ${pm.length - MAX} más`);
      } else L.push('*Por montar:* nada presentado ni pendiente');
      L.push('');
      if (ab.length) {
        L.push(`*Pendientes abiertos (${ab.length}):*`);
        ab.forEach(P => L.push(`• ${P.id} ${P.t}${P.resp && P.resp !== '-' ? ' · ' + P.resp : ''}`));
      } else L.push('*Pendientes abiertos:* ninguno');
      L.push('');
      if (pr.sd.n > pr.sd.sin) L.push(`*Soldaduras:* ${pr.sd.hechas} de ${pr.sd.n} (${pr.sd.end} con END aprobado)`);
      L.push(`*Torqueo:* ${pr.tq.tq + pr.tq.ver} de ${JNT.length} uniones (${pr.tq.ver} verificadas)`);
      L.push(`*Pruebas:* ${pr.tp.ok || 0} de ${TP.packs.length} circuitos aprobados${pr.tp.run ? `, ${pr.tp.run} en prueba` : ''}`);
      L.push(`*Lazos:* ${pr.lzOk} de ${LZ.length} completos`);
      return L.join('\n');
    }
    function copyWhatsAppSummary() {
      const txt = whatsappText();
      const done = () => alertBox('Resumen copiado: pegalo en WhatsApp.');
      const fallback = () => {
        const ta = document.createElement('textarea'); ta.value = txt; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        let ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
        ta.remove();
        if (ok) done(); else ioShowText(txt);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, fallback);
      else fallback();
    }
    // Último recurso si el navegador no deja copiar: se muestra el texto para copiarlo a mano
    function ioShowText(txt) {
      const box = document.createElement('div');
      box.className = 'io-wa';
      box.innerHTML = `<div class="io-wa-in"><b>Copiá el resumen</b><textarea readonly></textarea><div class="row-btn"><button type="button" class="sm">Cerrar</button></div></div>`;
      box.querySelector('textarea').value = txt;
      box.querySelector('button').addEventListener('click', () => box.remove());
      document.body.appendChild(box);
      const ta = box.querySelector('textarea'); ta.focus(); ta.select();
    }
    if ($('btnObraPdf')) $('btnObraPdf').addEventListener('click', printObraReport);
    if ($('btnObraWa')) $('btnObraWa').addEventListener('click', copyWhatsAppSummary);
