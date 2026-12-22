// @parte ui.js · 10-panel-obra · panel de control de obra: guardado y funciones comunes. No corre suelta: build.py junta las partes en orden y saca esta línea.
  /* =====================================================================================
     PANEL DE CONTROL DE OBRA (pedido del usuario 13/12/2026)
     · Pestañas Ver / Avance / Pruebas / Material / Más
     · Semáforo de avance: En obra / P&ID / Avance (Montado, Presentado-desvío, Pendiente, Terceros, Sin relevar)
     · MTO en vivo desde los PCF de los skids, los spools PCF de interconexión, lo relevado en obra y la bulonería B16.5
     · Punch list P-01..P-07 con pines numerados, vuelo de cámara y respaldo JSON
     Los estados se guardan en el navegador (localStorage) y se pueden exportar / importar en JSON.
     ===================================================================================== */
  (function controlObra() {
    const CTL = window.__ctl || {};
    const $ = id => document.getElementById(id);
    // Guardado en el navegador. Fase 4 (pedido del usuario 14/12): se prueba al abrir si el navegador deja guardar,
    // se recuerda cuándo se guardó por última vez (al reabrir se ve «Recuperado lo guardado el …») y, si no deja
    // guardar o la maqueta se abrió como archivo, se avisa y se ofrece bajar el estado de obra en JSON.
    const LAST_KEY = 'maqueta-skids-ultimo-guardado-v1', EXP_KEY = 'maqueta-skids-ultimo-export-v1';
    const STORE = { ok: false, prev: null, lastExport: null, dirty: false, mem: {} };
    try {
      localStorage.setItem('__maqueta_prueba', '1');
      STORE.ok = localStorage.getItem('__maqueta_prueba') === '1';
      localStorage.removeItem('__maqueta_prueba');
      STORE.prev = localStorage.getItem(LAST_KEY);
      STORE.lastExport = localStorage.getItem(EXP_KEY);
    } catch (e) { STORE.ok = false; }
    const PROTO = (location && location.protocol) || '';
    const AS_FILE = PROTO === 'file:' || PROTO === 'content:' || (location && location.origin === 'null');
    const store = {
      get(k, d) {
        if (k in STORE.mem) return JSON.parse(STORE.mem[k]);
        try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; }
      },
      set(k, v) {
        const txt = JSON.stringify(v);
        STORE.mem[k] = txt; STORE.dirty = true;   // siempre queda en memoria mientras la página esté abierta
        try {
          localStorage.setItem(k, txt);
          localStorage.setItem(LAST_KEY, new Date().toISOString());
          if (localStorage.getItem(k) !== txt) throw new Error('no quedó');
          delete STORE.mem[k]; STORE.ok = true; savedNote(true);
        }
        catch (e) { STORE.ok = false; savedNote(false); }
      }
    };
    // Autoguardado (revisión técnica 14/12): avance, pendientes y márgenes quedan guardados en este navegador al cambiarlos.
    const hhmm = d => d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
    const ddmm = d => d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' });
    function savedNote(ok) {
      storeBox(ok ? `Guardado a las ${hhmm(new Date())}` : 'Sin guardar: bajá el JSON antes de salir', storageStatusText());
      saveChip();
    }
    // Aviso de guardado: una línea, y el detalle al tocarla
    function storeBox(corto, largo) {
      document.querySelectorAll('.ctl-store').forEach(el => {
        el.innerHTML = '<details><summary></summary><p></p></details>';
        el.querySelector('summary').textContent = corto; el.querySelector('p').textContent = largo;
        el.classList.toggle('bad', !STORE.ok);
      });
    }
    // Botón «Bajar JSON» en Más (la pestaña lleva un punto): se resalta en ámbar cuando no hay guardado persistente o hay cambios sin bajar
    function saveChip() {
      const b = document.getElementById('saveChip'); if (!b) return;
      const warn = !STORE.ok || (AS_FILE && STORE.dirty);
      b.hidden = false;
      b.classList.toggle('warn', warn); document.getElementById('tabMas').classList.toggle('warn', warn);
      b.textContent = warn ? 'Bajar JSON ●' : 'Bajar JSON';
      b.title = !STORE.ok
        ? 'Este navegador no deja guardar: tocá para bajar el estado de obra en JSON'
        : warn
          ? 'Hay cambios sin bajar a archivo: tocá para descargar el estado de obra en JSON'
          : 'Descargar el estado de obra completo en JSON';
      if (window.__requestRender) window.__requestRender(1);
    }
    function storageStatusText() {
      if (!STORE.ok) return 'Este navegador no deja guardar (pasa en algunos celulares al abrir el HTML desde un archivo o desde otra app). Lo que cambies dura mientras la página esté abierta: bajá el estado de obra en JSON al terminar y la próxima vez cargalo con Importar.';
      const prev = STORE.prev ? new Date(STORE.prev) : null;
      const rec = prev && !isNaN(prev) ? `Recuperado lo guardado el ${ddmm(prev)} a las ${hhmm(prev)}. ` : 'Todavía no hay nada guardado en este navegador. ';
      const file = AS_FILE ? 'Abriste la maqueta como archivo: en el celular, Chrome a veces no conserva lo guardado entre aperturas. Para comprobarlo, cambiá algo, cerrá y volvé a abrir: si en este recuadro dice «Recuperado lo guardado…», quedó. Si no, bajá el JSON al terminar.' : 'Queda solo en este navegador y en este equipo; para pasarlo a otro, bajá el JSON.';
      return rec + file;
    }
    const META = window.__MODEL_META || {};
    const isoHoy = () => new Date().toISOString().slice(0, 10);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    // Datos que vienen de un JSON importado (o del navegador): ids con formato seguro y textos como texto, con tope de largo
    const safeId = v => { const s = String(v == null ? '' : v).trim(); return /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/.test(s) ? s : ''; };
    const safeStr = (v, n = 300) => (v == null || typeof v === 'object') ? '' : String(v).slice(0, n);
    const safePos = p => Array.isArray(p) && p.length === 3 && p.every(x => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) < 1e4) ? p.slice() : null;
    const areaKey = a => {
      const s = a || '';
      if (/com[uú]n/i.test(s) || (/soda/i.test(s) && /[áa]cido/i.test(s))) return 'Común';
      if (/soda/i.test(s)) return 'Soda';
      if (/[áa]cido/i.test(s)) return 'Ácido';
      return 'Común';
    };
    const isExistId = id => /^EXIST-/i.test(id || '');
    const hoy = () => new Date().toLocaleDateString('es-AR');
    function download(name, text, type) {
      const blob = new Blob([text], { type });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = name;
      document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    }
    function pickJSON(cb) {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = '.json,application/json';
      inp.onchange = () => {
        const f = inp.files && inp.files[0]; if (!f) return;
        const r = new FileReader();
        r.onload = () => { try { cb(JSON.parse(r.result)); } catch (e) { alertBox('El archivo no es un JSON válido.'); } if (window.__requestRender) window.__requestRender(3); };
        r.readAsText(f);
      };
      inp.click();
    }
    function alertBox(msg) {
      const el = $('ctlMsg'); if (!el) return;
      el.textContent = msg; el.classList.add('show');
      clearTimeout(alertBox._t); alertBox._t = setTimeout(() => el.classList.remove('show'), 3200);
    }
    function layerOf(o) { let p = o; while (p) { if (p.userData && p.userData.layer) return p.userData.layer; p = p.parent; } return null; }
    function showLayer(l) {
      if (!l || vis[l] !== false) return;
      vis[l] = true;
      const cb = document.querySelector(`#layers input[data-l="${l}"]`);
      if (cb) cb.checked = true;
      applyVis();
    }
    function flyToObjs(objs) {
      if (!objs.length) return;
      objs.forEach(o => showLayer(layerOf(o)));
      const box = new THREE.Box3();
      objs.forEach(o => box.expandByObject(o));
      const c = box.getCenter(new V()), sz = box.getSize(new V());
      const dist = Math.max(1.6, sz.length() * 1.35);
      const sideDir = c.x > 3.5 ? 1 : -1;
      const p = c.clone().add(new V(sideDir * dist * 0.72, dist * 0.45, -dist * 0.55));
      flyTo([p.x, Math.max(0.3, p.y), p.z], [c.x, c.y, c.z], 650);
      let o0 = objs[0];   // se selecciona la pieza con información más cercana (así aparece el inspector con su estado)
      while (o0 && !(o0.userData && o0.userData.info)) o0 = o0.parent;
      if (o0) selectObject(o0, o0.userData.info, c);
    }

    /* ---------------- Pestañas ---------------- */
    const tabs = [...document.querySelectorAll('#ctlTabs button')];
    const TAB_TIT = { capas: 'Ver', av: 'Avance y pendientes', prb: 'Pruebas', mto: 'Material', mas: 'Más' };
    let curTab = 'capas', matSub = 'mq';
    function setTab(t) {
      const aPend = t === 'pend'; if (aPend) t = 'av';   // los pendientes van dentro de Avance
      curTab = t;
      tabs.forEach(b => { const on = b.dataset.tab === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
      document.querySelectorAll('.tabp').forEach(p => { p.hidden = p.id !== 'tab-' + t; });
      $('sideTit').textContent = TAB_TIT[t];
      if (t === 'mto') setMatSub(matSub);
      updatePins();
      comisTab(t);
      const cont = document.querySelector('#side .in'); cont.scrollTop = 0;
      if (aPend) cont.scrollTop = $('pendTit').offsetTop - cont.offsetTop;
    }
    // La barra: tocar la pestaña abierta la cierra
    tabs.forEach(b => b.addEventListener('click', () => {
      if (!sideEl.hidden && curTab === b.dataset.tab) { setSideOpen(false); return; }
      setSideOpen(true); setTab(b.dataset.tab);
    }));
    function setMatSub(k) {
      matSub = k;
      document.querySelectorAll('#matSub button').forEach(b => b.classList.toggle('on', b.dataset.s === k));
      ['mq', 'mt', 'boc', 'pcf'].forEach(x => { $('mat-' + x).hidden = x !== k; });
      if (k === 'mt') renderMTO();
      if (k === 'mq') renderMQ();
      if (k === 'boc') $('bocBox').open = true;
    }
    document.querySelectorAll('#matSub button').forEach(b => b.addEventListener('click', () => setMatSub(b.dataset.s)));

