// @parte scene.js · 25-pcf-cargados · cañerías cargadas desde un PCF: cuáles hay y cómo se mezclan con las de la maqueta. No corre suelta: build.py junta las partes en orden y saca esta línea.
  /* ---------- Cañerías cargadas (31/12) ----------
     Dos orígenes con el mismo formato (ver src/js/pcf-carga.js): las publicadas con la página (src/data/pcf-cargados.json) y
     las que se cargaron en este navegador. Si una está en los dos, vale la más nueva. Una carga con el nombre de una línea
     que ya existe la reemplaza: 30-skids y placeSpool preguntan acá antes de dibujar. Las que quedan se dibujan en 47.
     Resguardo: si con lo cargado la maqueta no llega a armarse, se vuelve a abrir sin lo cargado en este navegador (queda guardado). */
  const CARGA = { key: 'maqueta-skids-pcf-v1', flag: 'maqueta-skids-pcf-armando', lineas: new Map(), usadas: new Set(), locales: [], publicadas: [], salteadas: false };
  (function leerCargados() {
    const MC = window.MaquetaCarga; if (!MC) return;
    CARGA.publicadas = MC.juntar((window.__MAQUETA_DATA__ && window.__MAQUETA_DATA__.PCF_CARGADOS) || [], window.__PCF_EN_HTML__ || []);
    try { CARGA.locales = MC.juntar((JSON.parse(localStorage.getItem(CARGA.key) || '{}') || {}).lineas, []); } catch (e) { CARGA.locales = []; }
    if (CARGA.locales.length) {
      let n = 0; try { n = +localStorage.getItem(CARGA.flag) || 0; } catch (e) { /* sin guardado */ }
      if (n >= 3) CARGA.salteadas = true;
      else {
        try { localStorage.setItem(CARGA.flag, String(n + 1)); } catch (e) { /* sin guardado */ }
        window.addEventListener('error', () => {
          if (window.__ready || CARGA.salteadas) return;
          let ok = false; try { localStorage.setItem(CARGA.flag, '9'); ok = localStorage.getItem(CARGA.flag) === '9'; } catch (e) { /* sin guardado */ }
          if (ok) location.reload();
        });
      }
    }
    MC.juntar(CARGA.publicadas, CARGA.salteadas ? [] : CARGA.locales).forEach(x => CARGA.lineas.set(x.id, x));
  })();
  function cargadaDe(id) { const x = CARGA.lineas.get(id); if (x && !CARGA.usadas.has(id)) { CARGA.usadas.add(id); return x; } return null; }

  // Línea de skid reemplazada: del PCF cargado (planta) al formato y las coordenadas del skid. Lo que no cambió queda como estaba.
  function skidConCargadas(list, pre, sg, off) {
    const lineas = [...new Set(list.map(c => c.l))].filter(l => CARGA.lineas.has(`${pre}-${l}`));
    if (!lineas.length) return list;
    sg.updateWorldMatrix(true, false);
    const aW = p => sg.localToWorld(new V((p[0] + off) / 1000, p[2] / 1000, -p[1] / 1000));
    const planta = p => { const w = aW(p); return [w.x * 1000, -w.z * 1000, w.y * 1000]; };
    const local = p => { const v = sg.worldToLocal(new V(p[0] / 1000, p[2] / 1000, -p[1] / 1000)); return [v.x * 1000 - off, -v.z * 1000, v.y * 1000].map(x => Math.round(x * 1000) / 1000); };
    lineas.forEach(l => {
      const x = cargadaDe(`${pre}-${l}`), orig = list.filter(c => c.l === l), en = list.indexOf(orig[0]);
      const enPlanta = window.MaquetaPCF.fromSkid(orig, '').map(c => ({ t: c.t, desc: c.d, e: c.e.map(p => planta(p).concat(p[3])), c: c.c ? planta(c.c) : null, b: c.br ? planta(c.br).concat(c.br[3]) : null }));
      const obra = ` · Cargada desde el PCF ${x.archivo || x.ref}.`;
      const nuevas = window.MaquetaCarga.mezclar(enPlanta, x.comps).map(m => {
        if (m.j != null) return orig[m.j];
        const c = m.c, n = { t: c.t, l, d: c.desc, b: c.e[0] ? c.e[0][3] : 0, b2: c.e[1] ? c.e[1][3] : 0, e: c.e.map(local), skey: c.skey, obra };
        if (c.ty) n.ty = c.ty;
        if (c.t === 'FLANGE') n.cara = window.MaquetaCarga.cara(c, x.comps, 0);
        if (c.spec) n.spec = c.spec;
        if (c.c) n.c = local(c.c);
        if (c.b) { n.p = local(c.b); n.pb = c.b[3]; }
        if (c.t === 'INSTRUMENT' && /VAINA DILUCION BRIDADA/i.test(c.desc)) n.vq = 1;
        return n;
      });
      list = list.filter(c => c.l !== l); list.splice(en, 0, ...nuevas);
    });
    return list;
  }
