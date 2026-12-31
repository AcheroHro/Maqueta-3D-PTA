// @parte scene.js · 47-pcf-cargados-nuevas · dibuja las cañerías cargadas que no reemplazan a otra. No corre suelta: build.py junta las partes en orden y saca esta línea.
  /* ---------- Cañerías nuevas cargadas desde un PCF (31/12) ----------
     Van con el mismo motor de los spools de obra, en coordenadas de planta: X este, Y norte, Z arriba. Con eso entran solas en
     materiales, avance, uniones, pruebas, exportar PCF y planos. El color sale del material que dice el PCF. */
  (function dibujarCargadas() {
    const mats = new Map();
    const matDe = x => {
      const s = `${x.spec} ${x.ref} ${(x.comps.find(c => c.t === 'PIPE') || {}).desc || ''}`;
      const k = /CPVC|\bPVC|PVDF/i.test(s) ? 'pl' + x.area : /\bAIRE\b|THD3000/i.test(s) ? 'air' : /\bSS\d|\b304|\b316|INOX|STAINLESS/i.test(s) ? 'ss' : 'cs';
      if (!mats.has(k)) mats.set(k, k === 'air' ? obraMat(M(SVC.air.c), SVC.air.c, 0x2a6fb8, 0.45, 0.42)
        : k === 'ss' ? obraMat(M(SVC.dem.c), SVC.dem.c, 0xcad2d9, 0.76, 0.28)
        : k === 'cs' ? obraMat(M(SVC.dem.c), SVC.dem.c, GALV_HEX, 0.6, 0.35)
        : obraMat(M(SVC.dem.c), SVC.dem.c, x.area === 'Soda' ? 0xefeee8 : 0x7c848c, 0.05, 0.5));
      return mats.get(k);
    };
    [...CARGA.lineas.keys()].filter(id => !CARGA.usadas.has(id)).forEach(id => {
      const x = cargadaDe(id), key = 'cargada:' + id;
      OBRA_SPOOLS[key] = { ref: x.ref, spec: x.spec, comps: x.comps };
      placeSpool(obraG, key, new V(), new V(1, 0, 0), new V(0, 1, 0), matDe(x),
        OBRA_INFO(`${x.ref} (PCF cargado)`, `Cañería cargada desde ${x.archivo || 'un PCF'}, en coordenadas de planta.`, x.area === 'Común' ? 'Ácido y Soda' : x.area, { tag: id, mat: x.spec || 'Según PCF', cargada: 1 }), 'obra');
    });
  })();
