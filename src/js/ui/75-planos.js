// @parte ui.js · 75-planos · planos ortogonales en DXF y PDF. No corre suelta: build.py junta las partes en orden y saca esta línea.
  /* ---------- Planos ortogonales (31/12): planta y elevaciones a escala, sacadas de la maqueta ----------
     La cañería sale de los mismos PCF que baja «Exportar PCF» (coordenadas de planta); equipos, estructura y bateas, de las
     piezas de la escena (planos-escena.js). Dibuja vendor/planos-motor.js. Se arma con las medidas de la maqueta montada,
     aunque la vista esté en despiece. Zonas, grupos y nombres salen de los datos: acá no hay nada de una obra en particular. */
  (function planosUI() {
    const $ = id => document.getElementById(id);
    const btn = $('btnPlanos'), dlg = $('planosDlg');
    if (!btn || !dlg) return;
    const P = window.MaquetaPlanos, M = window.MaquetaPlanosMotor, PCF = window.MaquetaPCF, REG = app.pcfReg;
    if (!P || !M || !PCF || !app.planos) { btn.disabled = true; return; }
    const cfg = app.planos.cfg, DATA = window.__MAQUETA_DATA__ || {}, meta = DATA.MODEL_META || {};
    const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const KEY = 'maqueta-planos-v1', MAX_ZOOM = 8, DEDO = 22;
    const TIPOS = {
      ga: { n: 'Planta y elevaciones', kind: 'ga', views: ['PLANTA', 'ALZADO', 'PERFIL'] },
      hojas: { n: 'Una hoja por vista', kind: 'ga', views: ['PLANTA', 'ALZADO', 'PERFIL'], separate: true },
      planta: { n: 'Solo planta', kind: 'plan', views: ['PLANTA'] },
      elev: { n: 'Solo elevaciones', kind: 'section', views: ['ALZADO', 'PERFIL'] }
    };
    const VISTA = { PLANTA: 'la planta', ALZADO: 'el alzado', PERFIL: 'el perfil', D1: 'el detalle' };
    const chico = () => window.innerWidth < 760;

    /* ----- Lo que se puede elegir ----- */
    const lineas = [...REG.values()].map(r => ({ id: r.id, grupo: r.group, nombre: r.id, det: r.title || '', zona: P.zonaDe(cfg, r.area) }));
    let M0 = null;   // { graph, unidades, malas, avisos }: se arma al abrir por primera vez
    /* Trazado en prueba: el spool de «Previsualizar spool .pcf», donde está ahora. No es de la obra: sale de trazos y aparte */
    const SIM = 'Trazado simulado (no está en la obra)';
    let sim = null, archivos = [];   // sim: { id, texto }
    function leerSim() {
      const p = app.pcfPrevia && app.pcfPrevia(), antes = sim;
      if (!p) sim = null;
      else {
        const usados = new Set(REG.keys()); let id = PCF.toAscii(p.nombre).replace(/["\s]+/g, '-').slice(0, 36) || 'TRAZADO', n = 2;
        const base = id; while (usados.has(id)) id = `${base}-${n++}`;
        sim = { id, texto: PCF.writePcf(id, '', p.comps.map(c => ({ t: c.t, d: PCF.toAscii(c.desc), e: c.e, c: c.c, br: c.b, skey: c.skey, spec: c.spec }))) };
      }
      return { cambio: (sim && sim.texto) !== (antes && antes.texto), nuevo: !!sim && (!antes || antes.id !== sim.id) };
    }
    const leer = () => M.leerCaneria([...archivos, ...(sim ? [{ name: sim.id + '.pcf', content: sim.texto }] : [])]);
    function cargar() {
      const { cambio, nuevo } = leerSim();
      if (M0) {
        if (cambio) { const c = leer(); M0.graph = c.graph; M0.avisos = c.avisos; }
        return nuevo;
      }
      const rs = [...REG.values()], s = PCF.exportSet(rs, { mode: 'planta', skeyCfg: DATA.PCF_SKEY || {}, joints: PCF.connections(rs, 'planta').joints });
      archivos = s.files.filter(f => /\.pcf$/i.test(f.name)).map(f => ({ name: f.name, content: f.text }));
      const c = leer();
      M0 = { graph: c.graph, avisos: c.avisos, malas: s.bad.map(b => b.id), unidades: P.armar(app.THREE, app.planos.piezas, cfg) };
      return nuevo;
    }

    /* ----- Estado, guardado en este navegador ----- */
    const E = { sel: null, tipo: 'hojas', papel: 'A3', escala: '', rot: true, mat: true, unif: false, dims: [], nombre: '', num: '', rev: '0', dib: meta.responsable || '', proy: meta.proyecto || '' };
    try { const g = JSON.parse(localStorage.getItem(KEY) || 'null'); if (g) Object.keys(E).forEach(k => { if (k in g) E[k] = g[k]; }); } catch (e) { /* sin guardado: valores de fábrica */ }
    if (!TIPOS[E.tipo]) E.tipo = 'hojas';
    if (!M.PAPER[E.papel]) E.papel = 'A3';
    let sel = E.sel ? new Set(E.sel) : null;
    const guardar = () => { E.sel = [...sel]; try { localStorage.setItem(KEY, JSON.stringify(E)); } catch (e) { /* sin lugar o bloqueado: sigue sin guardar */ } };
    const todo = () => [...(sim ? [{ id: sim.id, grupo: SIM, nombre: sim.id, det: 'Lo que estás probando en Material → PCF', zona: '', k: 's:' + sim.id }] : []), ...lineas.map(l => ({ ...l, k: 'l:' + l.id })), ...M0.unidades.map(u => ({ ...u, det: '', k: 'u:' + u.id }))];
    // Las zonas son de la obra: el trazado simulado se marca aparte y no las cambia
    const esSim = k => k.startsWith('s:'), obra = s => [...s].filter(k => !esSim(k));
    const deZona = z => new Set(todo().filter(x => !esSim(x.k) && (!z || x.zona === z)).map(x => x.k));
    const igual = (a, b) => { const x = obra(a); return x.length === b.size && x.every(k => b.has(k)); };

    /* ----- Panel de opciones ----- */
    const opc = $('plaOpc');
    function pintarSel() {
      const zonas = [['', 'Todo'], ...cfg.zonas.map(z => [z.nombre, z.nombre])];
      const abiertos = new Set([...opc.querySelectorAll('#plaLista details[open]')].map(d => d.dataset.g));
      $('plaZonas').innerHTML = zonas.map(([z, n]) => `<button type="button" data-z="${esc(z)}" class="${igual(sel, deZona(z)) ? 'on' : ''}" aria-pressed="${igual(sel, deZona(z))}">${esc(n)}</button>`).join('');
      const grupos = new Map();
      todo().forEach(x => { if (!grupos.has(x.grupo)) grupos.set(x.grupo, []); grupos.get(x.grupo).push(x); });
      $('plaLista').innerHTML = [...grupos].map(([g, xs]) => {
        const n = xs.filter(x => sel.has(x.k)).length;
        return `<details data-g="${esc(g)}"${abiertos.has(g) ? ' open' : ''}><summary><input type="checkbox" data-gr="${esc(g)}" aria-label="${esc(g)}"${n === xs.length ? ' checked' : ''}> <span>${esc(g)}</span> <span class="mono-val">${n} de ${xs.length}</span></summary>` +
          xs.map(x => `<label class="chk"><input type="checkbox" data-k="${esc(x.k)}"${sel.has(x.k) ? ' checked' : ''}> <span>${esc(x.nombre)}${x.det ? `<small>${esc(x.det)}</small>` : ''}</span></label>`).join('') + '</details>';
      }).join('');
      $('plaLista').querySelectorAll('[data-gr]').forEach(cb => {
        const xs = grupos.get(cb.dataset.gr), n = xs.filter(x => sel.has(x.k)).length;
        cb.indeterminate = n > 0 && n < xs.length;
      });
    }
    function elegir(cambio) { cambio(); guardar(); pintarSel(); armar(); }
    $('plaZonas').addEventListener('click', e => { const b = e.target.closest('[data-z]'); if (b) elegir(() => { sel = new Set([...sel].filter(esSim).concat([...deZona(b.dataset.z)])); }); });
    $('plaLista').addEventListener('click', e => { if (e.target.matches('[data-gr]')) e.stopPropagation(); });
    $('plaLista').addEventListener('change', e => {
      const t = e.target;
      if (t.dataset.k) elegir(() => { t.checked ? sel.add(t.dataset.k) : sel.delete(t.dataset.k); });
      else if (t.dataset.gr) elegir(() => { todo().filter(x => x.grupo === t.dataset.gr).forEach(x => { t.checked ? sel.add(x.k) : sel.delete(x.k); }); });
    });
    $('plaTipo').innerHTML = Object.entries(TIPOS).map(([k, t]) => `<option value="${k}">${t.n}</option>`).join('');
    $('plaPapel').innerHTML = Object.keys(M.PAPER).map(k => `<option>${k}</option>`).join('');
    $('plaEscala').innerHTML = '<option value="">La que entre</option>' + [10, 20, 25, 50, 75, 100].map(n => `<option value="${n}">1:${n}</option>`).join('');
    [['plaTipo', 'tipo'], ['plaPapel', 'papel'], ['plaEscala', 'escala'], ['plaRot', 'rot'], ['plaMat', 'mat'], ['plaUnif', 'unif'],
      ['plaNombre', 'nombre'], ['plaNum', 'num'], ['plaRev', 'rev'], ['plaDib', 'dib'], ['plaProy', 'proy']].forEach(([id, k]) => {
      const el = $(id), chk = el.type === 'checkbox';
      if (chk) el.checked = E[k]; else el.value = E[k];
      el.addEventListener('change', () => { E[k] = chk ? el.checked : el.value; guardar(); armar(); });
    });

    /* ----- Láminas ----- */
    let hojas = [], hoja = 0, zoom = 1, turno = 0, ocupado = false, error = '', espera = 0;
    /** Nombre del plano: el que escribió o, si no, la zona elegida */
    const nombre = () => E.nombre.trim() || (cfg.zonas.find(z => igual(sel, deZona(z.nombre))) || {}).nombre || '';
    function opciones() {
      const t = TIPOS[E.tipo], ids = new Set(), trial = new Set(), conSim = !!sim && sel.has('s:' + sim.id);
      M0.graph.components.forEach((c, id) => { const l = c.parameters.lineNumber; if (sel.has('l:' + l)) ids.add(id); else if (conSim && l === sim.id) { ids.add(id); trial.add(id); } });
      return {
        ids, trial, reference: M0.unidades.filter(u => sel.has('u:' + u.id)).flatMap(u => u.items),
        project: E.proy.trim() || meta.proyecto || '', drawnBy: E.dib.trim() || meta.responsable || '', revision: E.rev.trim() || '0',
        date: new Date().toLocaleDateString('es-AR'), viewName: nombre() || undefined, drawingNumber: E.num.trim() || undefined,
        paper: E.papel, docKind: t.kind, views: t.views, separate: !!t.separate, fixedScale: +E.escala || null,
        dims: E.dims, showLineLabels: E.rot, showBom: E.mat, pipeStyle: E.unif ? 'single' : 'double', showGrid: true, showIsoViewport: true
      };
    }
    function armar(ms = 60) {
      const n = ++turno;
      clearTimeout(espera);
      ocupado = true; barra();
      espera = setTimeout(() => {
        if (n !== turno) return;
        error = '';
        try { hojas = sel.size ? M.buildOrthoSheets(M0.graph, opciones()) : []; }
        catch (e) { hojas = []; error = e.message; console.error('Planos:', e); }
        ocupado = false; hoja = Math.min(hoja, Math.max(0, hojas.length - 1));
        mostrar();
      }, ms);
    }
    const papel = $('plaPapelV'), mesa = $('plaMesa');
    function mostrar() {
      const h = hojas[hoja];
      $('plaHojas').innerHTML = hojas.map((x, i) => `<button type="button" data-i="${i}" class="${i === hoja ? 'on' : ''}" aria-pressed="${i === hoja}">${esc(x.name)}</button>`).join('');
      const act = $('plaHojas').querySelector('.on'), cinta = $('plaHojas');
      if (act) cinta.scrollLeft = act.offsetLeft - cinta.offsetLeft - (cinta.clientWidth - act.offsetWidth) / 2;
      $('plaDxf').disabled = $('plaPdf').disabled = !h;
      $('plaSvg').innerHTML = h ? M.sheetToSvg(h) : '';
      papel.hidden = !h;
      const vacio = $('plaVacio');
      vacio.hidden = !!h;
      vacio.textContent = error ? `No se pudo armar el plano: ${error}` : 'Elegí al menos una línea o un equipo.';
      const faltan = M0.malas.filter(id => sel.has('l:' + id));
      $('plaAviso').textContent = faltan.length ? `Quedan afuera por errores en su PCF: ${faltan.join(', ')}.` : '';
      $('plaAviso').hidden = !faltan.length;
      barra(); encima();
    }
    $('plaHojas').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) { hoja = +b.dataset.i; primero = null; mostrar(); } });

    /* ----- Zoom: lo que está en el medio de la pantalla sigue en el medio ----- */
    function ponerZoom(z, medio) {
      const c = medio || (mesa.scrollWidth ? [(mesa.scrollLeft + mesa.clientWidth / 2) / mesa.scrollWidth, (mesa.scrollTop + mesa.clientHeight / 2) / mesa.scrollHeight] : [0.5, 0.5]);
      zoom = Math.max(0.5, Math.min(MAX_ZOOM, z));
      papel.style.width = `${Math.round(zoom * 100)}%`;
      $('plaZoom').textContent = `${Math.round(zoom * 100)}%`;
      mesa.scrollLeft = c[0] * mesa.scrollWidth - mesa.clientWidth / 2;
      mesa.scrollTop = c[1] * mesa.scrollHeight - mesa.clientHeight / 2;
    }
    $('plaMas').addEventListener('click', () => ponerZoom(zoom + (zoom >= 2 ? 1 : 0.5)));
    $('plaMenos').addEventListener('click', () => ponerZoom(zoom - (zoom > 2 ? 1 : 0.5)));
    $('plaZoom').addEventListener('click', () => ponerZoom(1));

    /* ----- Cotas elegidas tocando ----- */
    let modo = '', primero = null, girar = null, nota = '';
    const antes = [];
    const lista = () => (Array.isArray(E.dims) ? E.dims : []);
    const blancos = () => (hojas[hoja] && hojas[hoja].dimTargets) || [];
    function cotas(sig, txt) {
      antes.push(E.dims); if (antes.length > 20) antes.shift();
      E.dims = sig; primero = null; girar = null; nota = txt;
      guardar(); encima(); armar(700);
    }
    function ponerModo(m) {
      primero = null; girar = null; nota = '';
      if (m && E.dims === 'all') cotas([], 'Ahora salen solo las que elijas.');
      if (m && chico() && zoom < 3) ponerZoom(3, [0.42, 0.5]);
      modo = m; barra(); encima();
    }
    function tocar(ev) {
      const h = hojas[hoja], r = papel.getBoundingClientRect();
      if (!modo || !h || !r.width) return;
      const mm = h.width / r.width;
      const t = M.hitDim(blancos(), [(ev.clientX - r.left) * mm, h.height - (ev.clientY - r.top) * mm], DEDO * mm);
      if (!t) return;
      if (t.kind === 'dim') { if (lista().some(d => M.dimId(d) === t.id)) cotas(lista().filter(d => M.dimId(d) !== t.id), 'Cota sacada.'); return; }
      const { view, point } = t, avisar = s => { nota = s; barra(); encima(); };
      if (modo === 'level') {
        if (view === 'PLANTA') return avisar('En la planta no hay niveles: tocá un punto del alzado o del perfil.');
        const s = M.toggleDim(lista(), { kind: 'level', view, a: point.key });
        return cotas(s, s.length > lista().length ? 'Nivel agregado.' : 'Nivel sacado.');
      }
      girar = null;
      if (!primero || primero.view !== view) { primero = { view, point }; return avisar(''); }
      if (primero.point.key === point.key) { primero = null; return avisar(''); }
      const eje = M.axisBetween(primero.point, point);
      if (!eje) return avisar('Esos dos puntos caen en el mismo lugar en esta vista.');
      const d = { kind: 'between', view, a: primero.point.key, b: point.key, axis: eje.axis }, s = M.toggleDim(lista(), d), mas = s.length > lista().length;
      cotas(s, mas ? 'Cota agregada. Tocala para sacarla.' : 'Cota sacada.');
      if (mas && eje.other) { girar = d; barra(); }
    }
    papel.addEventListener('click', tocar);
    $('plaCotas').addEventListener('click', e => {
      const b = e.target.closest('[data-c]'); if (!b) return;
      const c = b.dataset.c;
      if (c === 'dim' || c === 'level') ponerModo(modo === c ? '' : c);
      else if (c === 'tot') cotas(M.addDims(lista(), blancos().flatMap(t => ['h', 'v'].map(axis => ({ kind: 'total', view: t.view, axis })))), 'Totales agregadas.');
      else if (c === 'all') { modo = ''; cotas('all', ''); }
      else if (c === 'none') cotas([], '');
      else if (c === 'undo' && antes.length) { E.dims = antes.pop(); primero = null; girar = null; nota = ''; guardar(); encima(); armar(700); }
      else if (c === 'flip' && girar) {
        const o = { ...girar, axis: girar.axis === 'h' ? 'v' : 'h' }, id = M.dimId(girar);
        cotas(M.addDims(lista().filter(d => M.dimId(d) !== id), [o]), o.axis === 'h' ? 'Pasada a horizontal.' : 'Pasada a vertical.');
      }
    });
    $('plaCotaLin').addEventListener('change', e => {
      const l = e.target.value; e.target.value = '';
      if (!l) return;
      const mas = M.lineDims(blancos(), l);
      if (mas.length) cotas(M.addDims(lista(), mas), `Línea ${l} acotada en ${VISTA[mas[0].view]}.`);
      else { nota = `La línea ${l} no tiene dos puntos para acotar en esta lámina.`; barra(); }
    });
    function barra() {
      const bl = blancos(), all = E.dims === 'all', n = lista().length;
      const on = (c, si) => { const b = $('plaCotas').querySelector(`[data-c="${c}"]`); b.classList.toggle('on', si); b.setAttribute('aria-pressed', si); return b; };
      on('dim', modo === 'dim'); on('level', modo === 'level'); on('all', all);
      const b = c => $('plaCotas').querySelector(`[data-c="${c}"]`);
      b('tot').disabled = !bl.length; b('none').disabled = !all && !n; b('undo').disabled = !antes.length;
      const ls = [...new Set(bl.flatMap(t => t.points.map(p => p.line)).filter(Boolean))].sort();
      $('plaCotaLin').innerHTML = '<option value="">Una línea…</option>' + ls.map(l => `<option>${esc(l)}</option>`).join('');
      $('plaCotaLin').disabled = !ls.length;
      const flip = b('flip'); flip.hidden = !girar;
      if (girar) flip.textContent = girar.axis === 'h' ? 'Pasarla a vertical' : 'Pasarla a horizontal';
      const mal = all ? 0 : bl.reduce((s, t) => s + t.lost.length + t.crowded.length, 0);
      $('plaEstado').textContent = ocupado ? 'Armando el plano…'
        : (nota || (all ? 'Salen todas las cotas que entran.'
          : modo === 'dim' ? (primero ? 'Tocá el segundo punto.' : 'Tocá dos puntos para acotarlos, o una cota para sacarla.')
          : modo === 'level' ? 'Tocá un punto para mostrar su nivel, o de nuevo para sacarlo.'
          : n ? `${n} cota${n === 1 ? '' : 's'} elegida${n === 1 ? '' : 's'}.` : 'Plano sin cotas.'))
        + (mal ? ` ${mal} no ${mal === 1 ? 'sale' : 'salen'} en esta hoja: no entra${mal === 1 ? '' : 'n'} o su pieza no está.` : '');
    }
    /** Puntos que se pueden tocar. Hasta que se rearma: lo recién agregado en verde y lo sacado en rojo */
    function encima() {
      const h = hojas[hoja], cap = $('plaCapa');
      if (!modo || !h) { cap.innerHTML = ''; return; }
      const y = v => h.height - v, r = [], elegidas = new Set(lista().map(M.dimId));
      const tr = (d, col, w) => r.push(`<path d="${d}" stroke="${col}" stroke-width="${w}" vector-effect="non-scaling-stroke"/>`);
      const pt = p => `M${p[0]} ${y(p[1])}h0`, seg = (a, b) => `M${a[0]} ${y(a[1])}L${b[0]} ${y(b[1])}`;
      blancos().forEach(t => {
        const hechas = new Set([...t.drawn.map(d => d.id), ...t.lost, ...t.crowded]), en = new Map(t.points.map(p => [p.key, p.at]));
        t.points.forEach(p => tr(pt(p.at), 'rgba(6,150,215,.65)', 8));
        lista().forEach(d => {
          if (d.view !== t.view || d.kind === 'total' || hechas.has(M.dimId(d))) return;
          const a = en.get(d.a), b = d.kind === 'between' ? en.get(d.b) : a;
          if (a && b) tr(seg(a, b), '#16a34a', d.kind === 'level' ? 15 : 4);
        });
        t.drawn.filter(d => !elegidas.has(d.id)).forEach(d => tr(seg(d.a, d.b), '#dc2626', 4));
      });
      if (primero) tr(pt(primero.point.at), '#f59e0b', 18);
      cap.innerHTML = `<svg viewBox="0 0 ${h.width} ${h.height}" fill="none" stroke-linecap="round" aria-hidden="true">${r.join('')}</svg>`;
    }

    /* ----- Bajar ----- */
    function bajar(ext, tipo, datos) {
      if (ocupado) { nota = 'Esperá a que termine de armarse el plano.'; $('plaEstado').textContent = nota; nota = ''; return; }
      try {
        const base = ['Plano', E.num.trim(), nombre(), TIPOS[E.tipo].n].filter(Boolean).join(' ').replace(/[\\/:*?"<>|]+/g, '-');
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([datos()], { type: tipo })); a.download = `${base}.${ext}`;
        document.body.appendChild(a); a.click();
        setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
        $('plaEstado').textContent = `Descargado ${a.download}.`;
      } catch (e) { $('plaEstado').textContent = `No se pudo bajar: ${e.message}`; }
    }
    $('plaDxf').addEventListener('click', () => bajar('dxf', 'application/dxf', () => M.sheetsToDxfBytes(hojas)));
    $('plaPdf').addEventListener('click', () => bajar('pdf', 'application/pdf', () => M.sheetsToPdf(hojas, { title: nombre() || 'Plano', author: E.dib })));

    /* ----- Abrir y cerrar ----- */
    const lado = v => { dlg.dataset.v = v; ['opc', 'pla'].forEach(k => { const b = dlg.querySelector(`[data-v="${k}"]`); b.classList.toggle('on', k === v); b.setAttribute('aria-pressed', k === v); }); };
    $('plaVer').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) lado(b.dataset.v); });
    $('plaNoVan').textContent = cfg.noVan ? `No van en el plano: ${cfg.noVan}.` : '';
    let foco = null;
    function abrir() {
      foco = document.activeElement;
      dlg.hidden = false; document.body.classList.add('planos-open');
      lado('opc'); $('plaEstado').textContent = 'Armando el plano…'; $('plaX').focus();
      // Primero se pinta la pantalla: con la obra entera la primera vez tarda
      setTimeout(() => {
        let nuevo = false;
        try { nuevo = cargar(); } catch (e) { $('plaEstado').textContent = `No se pudieron leer las piezas: ${e.message}`; console.error('Planos:', e); return; }
        const hay = new Set(todo().map(x => x.k));
        sel = sel ? new Set([...sel].filter(k => hay.has(k))) : deZona((cfg.zonas[0] || {}).nombre || '');
        if (nuevo) sel.add('s:' + sim.id);   // recién puesto en la maqueta: se abre a la vista
        $('plaSim').hidden = !!sim;
        pintarSel(); ponerZoom(1); armar();
      }, 50);
    }
    function cerrar() { dlg.hidden = true; document.body.classList.remove('planos-open'); modo = ''; primero = null; turno++; if (foco && foco.focus) foco.focus(); }
    btn.addEventListener('click', abrir);
    $('plaX').addEventListener('click', cerrar);
    window.addEventListener('keydown', e => { if (e.key === 'Escape' && !dlg.hidden) cerrar(); });
    window.__planosUI = { abrir, cerrar, cargar, estado: () => ({ M0, lineas: lineas.length, sel, hojas, E, ocupado, error }), opciones };
  })();
