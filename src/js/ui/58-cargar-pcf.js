// @parte ui.js · 58-cargar-pcf · pestaña Material → PCF: cargar cañerías en la maqueta desde PCF o ZIP. No corre suelta: build.py junta las partes en orden y saca esta línea.
    /* =================== CARGAR CAÑERÍAS DESDE PCF (31/12/2026) ===================
       Se eligen uno o varios .pcf (o el .zip que baja la maqueta). Cada línea se controla (pcf-carga.js) y se muestra en una ficha;
       se cargan solo las marcadas. Quedan guardadas en este navegador y la página se vuelve a abrir para armarlas junto con todo lo
       demás: así entran en materiales, avance, pruebas, exportar PCF y planos. Para pasarlas a otro equipo van en el JSON. */
    const CG = CTL.CARGA || { key: 'maqueta-skids-pcf-v1', lineas: new Map(), locales: [], publicadas: [] }, MC = window.MaquetaCarga;
    const CG_ANTES = 'maqueta-skids-pcf-antes-v1', CG_VUELTA = 'maqueta-skids-pcf-vuelta';
    const cgReg = app.pcfReg || new Map();
    let cgFilas = [], cgCtx = null, cgMano = null, cgProblemas = [];
    const cgLocales = () => MC.juntar((store.get(CG.key, {}) || {}).lineas, []);
    const cgMm = w => [w.x * 1000, -w.z * 1000, w.y * 1000];
    const cgContexto = () => cgCtx || (cgCtx = { recs: [...cgReg.values()], skeyCfg: (window.__MAQUETA_DATA__ || {}).PCF_SKEY, snaps: (SNAP_POINTS || []).map(s => ({ p: cgMm(s.pos), label: s.label || 'una boquilla' })) });
    const cgN = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
    const cgLista = L => L.length < 2 ? L.join('') : L.slice(0, -1).join(', ') + ' y ' + L[L.length - 1];

    function cgFila(sec, destino) {
      const f = { sec, destino, on: false, vista: false, mano: false, nombre: '', area: '', av: '' };
      cgAnalizar(f); return f;
    }
    function cgAnalizar(f) {
      const r = f.r = MC.analizar(f.sec, cgContexto(), { destino: f.destino, ubicada: f.mano });
      f.nombre = r.id || ''; f.area = MC.zona(r.area);
      f.av = r.modo === 'nueva' ? 'pen' : '';                  // '' = queda como está
      f.on = r.modo === 'nueva' && r.ubicada && !r.afuera;     // reemplazar, o cargar con piezas faltantes, lo decide el usuario
    }
    async function cgAbrir(files) {
      const L = [...files]; if (!L.length) return;
      cgProblemas = []; const nuevas = []; let json = 0;
      $('cgEstado').textContent = 'Leyendo…';
      for (const file of L) {
        try {
          if (file.size > 3e7) throw new Error('es demasiado grande');
          const b = new Uint8Array(await file.arrayBuffer());
          if (!MC.esZip(b)) {
            if (/\.zip$/i.test(file.name)) throw new Error('el ZIP está dañado o incompleto');
            const t = MC.texto(b);
            if (/^\s*\{/.test(t)) { const n = cgImportar(JSON.parse(t)); if (!n) throw new Error('no trae cañerías nuevas'); json += n; continue; }
            if (!/^\s*(END-POINT|CENTRE-POINT)\b/im.test(t)) throw new Error('no parece un PCF');
            MC.leer(file.name, t).forEach(s => nuevas.push(s)); continue;
          }
          (await MC.abrirZip(b)).forEach(x => MC.leer(x.name, x.text).forEach(s => nuevas.push(s)));
        } catch (e) { cgProblemas.push(`${file.name}: ${e.message}.`); }
      }
      cgFilas = nuevas.map(s => cgFila(s));
      if (json) { cgVolver(`Se sumaron ${cgN(json, 'cañería', 'cañerías')} del archivo.`, []); return; }
      cgRender();
    }

    /* ---- Fichas ---- */
    const cgPide = f => !f.r.ubicada && !f.vista;      // no se sabe si está en su lugar: primero hay que verla
    function cgMarcadas(f) {
      // soldaduras y torqueos ya marcados que caen en piezas que cambian
      const id = f.r.destino; if (!id || f.r.modo !== 'reemplaza') return '';
      const P = f.r.comps.flatMap(c => c.e.concat(c.b ? [c.b] : [], c.t === 'OLET' ? [c.c] : [])), d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      const sd = sdList().filter(J => J.linea === id && sdOf(J) !== 'sin' && !P.some(p => d(p, J.p) < 10)).length;
      const tq = JNT.filter(J => J.item === id && tqOf(J) !== 'sin' && !P.some(p => d(p, cgMm(J.j.p)) < 40)).length;
      return sd || tq ? `${cgLista([sd ? cgN(sd, 'soldadura marcada', 'soldaduras marcadas') : '', tq ? cgN(tq, 'torqueo marcado', 'torqueos marcados') : ''].filter(Boolean))} de ${id} ${sd + tq === 1 ? 'está en una pieza que cambia y deja' : 'están en piezas que cambian y dejan'} de verse. Si quitás esta carga, ${sd + tq === 1 ? 'vuelve' : 'vuelven'}.` : '';
    }
    function cgHtml(f, i) {
      const r = f.r, mal = r.modo === 'error', ig = r.modo === 'igual', rep = r.modo === 'reemplaza';
      const cuenta = mal ? '' : `${cgN(r.comps.length, 'pieza', 'piezas')} · ${r.metros.toFixed(2).replace('.', ',')} m de caño`;
      const tit = mal ? esc(r.ref || r.archivo) : ig ? esc(r.destino || r.ref) : esc(f.nombre);
      const que = mal ? 'No se puede cargar' : ig ? 'Ya está igual en la maqueta: no hace falta cargarla.'
        : rep ? `Ya existe. Si la marcás, la reemplaza: ${cgN(r.n.iguales, 'pieza igual', 'piezas iguales')}, ${cgN(r.n.nuevas + r.n.distintas, 'distinta', 'distintas')} en el archivo y ${r.n.faltan + r.n.distintas} que se ${r.n.faltan + r.n.distintas === 1 ? 'va' : 'van'} de la maqueta.`
          : 'Línea nueva.';
      const une = !mal && !ig && r.con.length ? `Se une con ${cgLista(r.con.slice(0, 4).map(x => x.id))}${r.con.length > 4 ? ' y otras' : ''}.` : '';
      const av = mal || ig ? [] : [r.falta, r.coords === 'mano' && !r.con.length ? 'La ubicaste a mano y no toca ninguna otra línea.' : '', cgMarcadas(f)].filter(Boolean);
      const opAv = (f.r.modo === 'reemplaza' ? `<option value="">Dejar «${ST[stateOf(r.destino)].n}»</option>` : '') + ST_KEYS.map(k => `<option value="${k}"${k === f.av ? ' selected' : ''}>${ST[k].n}</option>`).join('');
      const dest = mal || ig ? '' : `<div class="cg-c">
        <label class="an">Es<select data-k="destino"><option value="">Una línea nueva</option>${[...cgReg.keys()].filter(id => !isExistId(id)).map(id => `<option value="${esc(id)}"${rep && id === r.destino ? ' selected' : ''}>Reemplaza a ${esc(id)}</option>`).join('')}</select></label>
        ${rep ? '' : `<label>Nombre<input type="text" data-k="nombre" maxlength="36" value="${esc(f.nombre)}" autocomplete="off"></label><label>Zona<select data-k="area">${['Ácido', 'Soda', 'Común'].map(a => `<option${a === f.area ? ' selected' : ''}>${a}</option>`).join('')}</select></label>`}
        <label>Avance<select data-k="av">${opAv}</select></label></div>`;
      return `<div class="cg-r ${mal ? 'mal' : ig ? 'ig' : av.length || r.avisos.length ? 'ojo' : 'ok'}" data-i="${i}">
        ${mal || ig ? `<b>${tit}</b>` : `<label class="chk"><input type="checkbox" data-k="on"${f.on ? ' checked' : ''}${cgPide(f) ? ' disabled' : ''}><b>${tit}</b></label>`}
        <small>${esc([r.archivo, cuenta].filter(Boolean).join(' · '))}</small>
        <p>${esc([que, une].filter(Boolean).join(' '))}</p>
        ${(mal ? r.errores : av.concat(r.avisos)).map(t => `<p class="cg-av">${esc(t)}</p>`).join('')}
        ${mal || ig ? '' : `<div class="row-btn"><button type="button" class="sm" data-act="ver">Ver en 3D</button><button type="button" class="sm" data-act="mano">Ubicar a mano</button></div>${cgPide(f) ? '<p class="cg-av">Tocá «Ver en 3D»: si está en su lugar, la podés marcar. Si no, ubicala a mano.</p>' : ''}`}
        ${dest}</div>`;
    }
    function cgRender() {
      const box = $('cgFilas'); if (!box) return;
      const n = cgFilas.filter(f => f.on).length, cargables = cgFilas.filter(f => /nueva|reemplaza/.test(f.r.modo)), ig = cgFilas.filter(f => f.r.modo === 'igual');
      const orden = [...cgFilas.keys()].sort((a, b) => 'error reemplaza nueva igual'.indexOf(cgFilas[a].r.modo) - 'error reemplaza nueva igual'.indexOf(cgFilas[b].r.modo));
      const fichas = orden.filter(i => cgFilas[i].r.modo !== 'igual').map(i => cgHtml(cgFilas[i], i)).join('');
      box.innerHTML = cgProblemas.map(t => `<div class="cg-r mal"><p>${esc(t)}</p></div>`).join('') + fichas +
        (ig.length ? `<div class="cg-r ig"><p>${ig.length === 1 ? 'Ya está igual en la maqueta y no hace falta cargarla' : `${ig.length} ya están iguales en la maqueta y no hace falta cargarlas`}: ${esc(cgLista(ig.map(f => f.r.destino || f.r.ref)))}.</p></div>` : '');
      $('cgEstado').textContent = cgFilas.length ? (cargables.length ? 'Marcá lo que querés cargar.' : '') : '';
      $('cgPie').hidden = !cgFilas.length && !cgProblemas.length;
      $('cgGo').hidden = !cargables.length; $('cgGo').disabled = !n; $('cgGo').textContent = n ? `Cargar ${cgN(n, 'línea', 'líneas')}` : 'Cargar';
      cgGuardadas();
    }

    /* ---- Ver y ubicar con el previsualizador ---- */
    const cgTexto = comps => window.MaquetaPCF.writePcf('PREVIA', '', comps.map(c => ({ t: c.t, d: window.MaquetaPCF.toAscii(c.desc), e: c.e, c: c.c, br: c.b, skey: c.skey, spec: c.spec })));
    function cgVer(f) {
      cgMano = null; loadPcfPreview(f.nombre, cgTexto(f.r.comps)); if ($('pcfUsar')) $('pcfUsar').hidden = true;
      pcfToFile(); flyToObjs([pcfPrevGroup]);
      f.vista = true; cgRender();
    }
    function cgUbicar(f) {
      loadPcfPreview(f.nombre, cgTexto(f.sec.comps)); if (!pcfPrevGroup) return;
      cgMano = f; $('pcfUsar').hidden = false; $('pcfPrevBox').open = true;
      $('pcfPrevBox').scrollIntoView({ block: 'start' });
      alertBox('Elegí el extremo y tocá «Anclar en 3D». Cuando quede en su lugar, tocá «Usar esta ubicación».');
    }
    function cgUsar() {
      const f = cgMano; if (!f || !pcfPrevGroup) return;
      const c0 = f.sec.comps[0], p0 = c0.e[0] || c0.c;
      pcfPrevGroup.updateMatrixWorld(true);
      const a = p => cgMm(pcfInner.localToWorld(new V((p[0] - p0[0]) / 1000, (p[2] - p0[2]) / 1000, -(p[1] - p0[1]) / 1000)));
      const otras = cgContexto().recs.filter(r => r.id !== f.destino);
      f.sec = Object.assign({}, f.sec, { comps: MC.arrimar(MC.mover(f.sec.comps, a), otras, cgContexto().snaps) });
      f.mano = true; if (f.destino === undefined && f.r.modo === 'reemplaza') f.destino = f.r.destino;
      const nom = f.nombre; cgAnalizar(f); if (f.r.modo === 'nueva') { f.nombre = nom; f.on = true; }
      clearPcfPreview(); cgMano = null; $('pcfUsar').hidden = true;
      setSideOpen(true); matSub = 'pcf'; setTab('mto'); cgRender();
      const el = document.querySelector(`.cg-r[data-i="${cgFilas.indexOf(f)}"]`); if (el) el.scrollIntoView({ block: 'center' });
    }

    /* ---- Guardar ---- */
    function cgGuardar(lineas, av) {
      const antes = { lineas: cgLocales(), av: Object.assign({}, avUser) };
      store.set(CG.key, { v: 1, lineas });
      if (!STORE.ok) { delete STORE.mem[CG.key]; store.set(CG.key, { v: 1, lineas: antes.lineas }); alertBox('Este navegador no deja guardar, o ya no tiene lugar: no se cargó nada. Abrí la página publicada en Chrome y probá de nuevo.'); return false; }
      store.set(CG_ANTES, antes);
      if (av) { Object.assign(avUser, av); store.set(AV_KEY, avUser); }
      return true;
    }
    function cgVolver(msg, ids) {
      try { sessionStorage.setItem(CG_VUELTA, JSON.stringify({ msg, ids })); } catch (e) { /* sin aviso */ }
      location.reload();
    }
    function cgCargar() {
      const L = cgFilas.filter(f => f.on && /nueva|reemplaza/.test(f.r.modo)), usados = new Set(), av = {}, out = [];
      for (const f of L) {
        const r = f.r, rep = r.modo === 'reemplaza', id = rep ? r.destino : String(f.nombre || '').trim();
        const mal = !rep && (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,35}$/.test(id) ? `El nombre «${id}» no sirve: usá letras, números, guiones o puntos, sin espacios.`
          : /^(EXIST|PEND|TK|SKID|BASE|AIS)-/i.test(id) ? `El nombre «${id}» empieza como los de los equipos: cambialo.`
          : items.has(id) || [...cgReg.keys()].some(k => k.toUpperCase() === id.toUpperCase()) ? `Ya hay algo que se llama ${id}: cambiale el nombre o elegí que la reemplaza.` : '');
        if (mal) { alertBox(mal); return; }
        if (usados.has(id.toUpperCase())) { alertBox(`Hay dos marcadas con el nombre ${id}: dejá una o cambiale el nombre.`); return; }
        usados.add(id.toUpperCase());
        const prev = CG.lineas.get(id);
        out.push({ id, reemplaza: rep && !(prev && !prev.reemplaza), ref: rep || id === r.id && !r.deMas ? r.ref : id, archivo: r.archivo, fecha: new Date().toISOString(), area: rep ? MC.zona(r.area) : f.area, spec: r.spec, comps: r.comps });
        if (f.av) av[id] = f.av;
      }
      if (!out.length) return;
      if (cgGuardar(MC.juntar(cgLocales().filter(x => !out.some(y => y.id === x.id)), out), av))
        cgVolver(`${out.length === 1 ? `Se cargó ${out[0].id}` : `Se cargaron ${out.length} líneas`}. ${out.length === 1 ? 'Queda' : 'Quedan'} en este equipo.`, out.map(x => x.id));
    }
    function cgQuitar(id) {
      if (cgGuardar(cgLocales().filter(x => x.id !== id))) cgVolver(`Se quitó ${id}${CG.lineas.get(id) && CG.lineas.get(id).reemplaza ? ': volvió la que estaba' : ''}.`, []);
    }
    function cgDeshacer() {
      const a = store.get(CG_ANTES, null); if (!a) return;
      store.set(CG.key, { v: 1, lineas: MC.juntar(a.lineas, []) });
      if (a.av && typeof a.av === 'object') { avUser = a.av; store.set(AV_KEY, avUser); }
      store.set(CG_ANTES, null); cgVolver('Se deshizo el último cambio.', []);
    }
    // JSON de estado de obra o archivo de cañerías: suma las que faltan o son más nuevas. Devuelve cuántas cambiaron
    function cgImportar(j) {
      const L = MC.juntar(j && (j.canerias_cargadas || (j.tipo === 'canerias-maqueta' && j.lineas)) || [], []);
      const nuevas = L.filter(x => { const y = CG.lineas.get(x.id) || cgLocales().find(z => z.id === x.id); return !y || x.fecha > y.fecha; });
      if (!nuevas.length || !cgGuardar(MC.juntar(cgLocales(), nuevas))) return 0;
      return nuevas.length;
    }

    /* ---- Las que ya están cargadas ---- */
    function cgGuardadas() {
      const box = $('cgLista'); if (!box) return;
      const loc = cgLocales(), pub = CG.publicadas.filter(x => !loc.some(y => y.id === x.id));
      const antes = store.get(CG_ANTES, null);
      const dia = f => { const d = new Date(f); return isNaN(d) || d.getTime() === 0 ? '' : `${ddmm(d)} ${hhmm(d)}`; };
      const fila = (x, mia) => `<div class="cg-g" data-id="${esc(x.id)}"><span><b>${esc(x.id)}</b><small>${esc([x.reemplaza ? 'reemplaza a la original' : 'nueva', x.archivo, mia ? dia(x.fecha) : 'publicada para todos'].filter(Boolean).join(' · '))}</small></span>` +
        `<button type="button" class="sm" data-act="ir">Ver</button>${mia ? '<button type="button" class="sm" data-act="sacar">Quitar</button>' : ''}</div>`;
      box.innerHTML = (CG.salteadas ? '<div class="cg-r mal"><p>La maqueta no terminó de abrirse con las cañerías cargadas, así que se abrió sin ellas. Siguen guardadas: quitá la última o probá de nuevo.</p><div class="row-btn"><button type="button" class="sm" data-act="otra">Probar de nuevo</button></div></div>' : '') +
        (loc.length || pub.length ? `<div class="sec-h">Cañerías cargadas</div>${loc.map(x => fila(x, true)).join('')}${pub.map(x => fila(x, false)).join('')}` : '') +
        (loc.length ? '<div class="mto-n">Las que podés quitar están solo en este equipo. Para verlas en otro, bajá el archivo, pasalo por WhatsApp y abrilo allá con «Abrir PCF o ZIP».</div>' : '') +
        (loc.length || antes ? `<div class="row-btn">${loc.length ? '<button type="button" class="sm" data-act="pasar">Bajar para otro equipo</button>' : ''}${antes ? '<button type="button" class="sm" data-act="des">Deshacer el último cambio</button>' : ''}</div>` : '');
    }
    if ($('cgAbrir') && MC) {
      $('cgAbrir').addEventListener('click', () => {
        const inp = document.createElement('input');
        inp.type = 'file'; inp.multiple = true;      // sin «accept»: Android no conoce .pcf y lo dejaría en gris
        inp.onchange = () => cgAbrir(inp.files || []); inp.click();
      });
      $('cgFilas').addEventListener('click', e => {
        const b = e.target.closest('[data-act]'), k = e.target.closest('.cg-r'); if (!b || !k) return;
        const f = cgFilas[+k.dataset.i]; if (!f) return;
        if (b.dataset.act === 'ver') cgVer(f); else cgUbicar(f);
      });
      $('cgFilas').addEventListener('change', e => {
        const c = e.target.closest('[data-k]'), k = e.target.closest('.cg-r'); if (!c || !k) return;
        const f = cgFilas[+k.dataset.i]; if (!f) return;
        if (c.dataset.k === 'on') f.on = c.checked;
        else if (c.dataset.k === 'destino') { f.destino = c.value; f.vista = false; cgAnalizar(f); }
        else {   // sin volver a armar la ficha: si no, se pierde el toque al botón que sacó el foco del nombre
          f[c.dataset.k] = c.value;
          if (c.dataset.k === 'nombre') k.querySelector('.chk b').textContent = c.value;
          return;
        }
        cgRender();
      });
      $('cgGo').addEventListener('click', cgCargar);
      $('cgNo').addEventListener('click', () => { cgFilas = []; cgProblemas = []; cgMano = null; clearPcfPreview(); $('pcfUsar').hidden = true; cgRender(); });
      $('pcfUsar').addEventListener('click', cgUsar);
      $('cgLista').addEventListener('click', e => {
        const b = e.target.closest('[data-act]'); if (!b) return;
        const id = (b.closest('.cg-g') || { dataset: {} }).dataset.id, a = b.dataset.act;
        if (a === 'ir') { const it = items.get(id); if (it) flyToObjs(it.meshes); }
        else if (a === 'sacar') { if (b.dataset.seguro) cgQuitar(id); else { b.dataset.seguro = 1; b.textContent = '¿Quitar? Tocá otra vez'; } }
        else if (a === 'des') cgDeshacer();
        else if (a === 'otra') { try { localStorage.removeItem(CG.flag); } catch (x) { /* sin guardado */ } location.reload(); }
        else if (a === 'pasar') download(`canerias-maqueta-${isoHoy()}.json`, JSON.stringify({ tipo: 'canerias-maqueta', formato: 1, fecha: hoy(), lineas: cgLocales() }), 'application/json');
      });
    }
    // Al volver de cargar: se abre el panel en el mismo lugar, con el aviso y la cañería a la vista
    function cgAlAbrir() {
      if (!MC) return;
      const pub = new Map(CG.publicadas.map(x => [x.id, x.fecha]));      // lo que ya se publicó deja de guardarse acá
      const loc = cgLocales(), queda = loc.filter(x => !(pub.has(x.id) && pub.get(x.id) >= x.fecha));
      if (queda.length !== loc.length) store.set(CG.key, { v: 1, lineas: queda });
      cgGuardadas();
      let v = null; try { v = JSON.parse(sessionStorage.getItem(CG_VUELTA)); sessionStorage.removeItem(CG_VUELTA); } catch (e) { v = null; }
      if (!v && !CG.salteadas) return;
      setSideOpen(true); matSub = 'pcf'; setTab('mto');
      if (!v) return;
      const objs = (v.ids || []).flatMap(id => (items.get(id) || { meshes: [] }).meshes);
      if (objs.length) flyToObjs(objs);
      if (sideEl.hidden) shareToast(`<b>${esc(safeStr(v.msg))}</b>`, 4500); else alertBox(safeStr(v.msg));
      $('cgEstado').textContent = safeStr(v.msg);
    }
