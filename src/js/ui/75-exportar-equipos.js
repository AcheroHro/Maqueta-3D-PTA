// @parte ui.js · 75-exportar-equipos · equipos y estructura para los planos 2D. No corre suelta: build.py junta las partes en orden y saca esta línea.
  /* ---------- Equipos para planos 2D (31/12): tanques, bombas, estructura, bateas y lo relevado sin PCF ----------
     Baja un .json que lee Hro-plant-3d. Sale con las medidas de la maqueta armada, aunque la vista esté en despiece. */
  (function equiposUI() {
    const E = window.MaquetaEquipos, btn = document.getElementById('btnEquipos'), st = document.getElementById('eqStatus');
    if (!btn) return;
    if (!E || !app.equipos || !app.equipos.length) { btn.disabled = true; return; }
    const p2 = n => String(n).padStart(2, '0');
    const hoy = () => { const d = new Date(); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
    const meta = (window.__MAQUETA_DATA__ && window.__MAQUETA_DATA__.MODEL_META) || {};
    const D = app.dims;
    const datos = () => E.armar(app.THREE, app.equipos, { medio: (D.W + D.GAP / 2) * 1000, fondo: { A: D.BASE_ACID * 1000, S: D.BASE_SODA * 1000 }, proyecto: meta.proyecto || '', creado: hoy() });
    window.__equiposPlano = datos;
    btn.addEventListener('click', () => {
      try {
        const d = datos(), nombre = `equipos-maqueta-${d.creado}.json`;
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([JSON.stringify(d)], { type: 'application/json' }));
        a.download = nombre;
        document.body.appendChild(a); a.click();
        setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
        st.textContent = `Descargado ${nombre}: ${d.equipos.map(e => e.tag).join(', ')}, estructura y piezas sin PCF (${d.piezas.length} en total), y ${d.bateas.length} bateas.`;
      } catch (e) {
        st.textContent = `No se pudo armar el archivo: ${e.message}`;
      }
    });
  })();
