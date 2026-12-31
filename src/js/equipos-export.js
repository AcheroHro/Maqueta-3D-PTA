/*
 * Exportador de equipos y estructura para los planos 2D de Hro-plant-3d (funciones puras, sin DOM).
 * Saca de la escena lo que no viene de un PCF: tanques con sus bases, bombas, estructura de los skids y lo que se
 * relevó en obra sin PCF (succión, visores, instrumentos). La cañería PCF no va: esa se exporta como PCF.
 * Cada pieza sale como cuerpos convexos en coordenadas de planta (mm, Z arriba, las mismas del PCF «De planta»),
 * así el plano se dibuja con su contorno real y calza con la cañería.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MaquetaEquipos = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const FORMATO = 'maqueta-equipos', VERSION = 1;
  /** Capa de la maqueta → qué es en el plano */
  const CLASE = { tk: 'tanque', bas: 'tanque', est: 'estructura', val: 'bomba', obra: 'obra' };
  /** Una parte suelta más chica que esto (mm) no se ve en un plano */
  const MIN_MM = 1;
  /** Hasta cuánto se puede hundir una cara para tratarla como convexa (m) */
  const HUNDIDO = 5e-4;

  /** Piezas que van al plano, con su lugar en este momento. Se llama con la escena recién armada, sin despiece */
  function juntar(scene, pcfReg) {
    const deLinea = new Set();
    pcfReg.forEach(r => r.grp.traverse(o => deLinea.add(o)));
    const out = [];
    scene.traverse(o => {
      if (!o.isMesh || o.isInstancedMesh || !o.geometry || o.visible === false) return;
      let capa = null, info = null;
      for (let p = o; p; p = p.parent) { const u = p.userData || {}; capa = capa || u.layer; info = info || u.info; }
      const nombre = (info && info.t) || '';
      if (!CLASE[capa]) return;
      if (capa === 'val' && !/^Bomba/.test(nombre)) return;   // las válvulas salen en el PCF
      if (capa === 'obra' && deLinea.has(o)) return;
      out.push({ capa, nombre, geo: o.geometry, m: o.matrixWorld.clone() });
    });
    return out;
  }

  /** Parte una malla en cuerpos convexos: { v: puntos, s: [[índices]] } en coordenadas propias */
  function cuerpos(THREE, geo) {
    const p = geo.parameters || {}, pos = geo.attributes.position;
    const v = [], idx = new Map(), de = [];
    const punto = q => {
      const k = `${Math.round(q.x * 1e5)},${Math.round(q.y * 1e5)},${Math.round(q.z * 1e5)}`;
      if (!idx.has(k)) { idx.set(k, v.length); v.push(q.clone()); }
      return idx.get(k);
    };
    for (let i = 0; i < pos.count; i++) de.push(punto(new THREE.Vector3().fromBufferAttribute(pos, i)));
    const uniq = a => [...new Set(a)];
    if (geo.type === 'TorusGeometry') {
      const R = p.radialSegments, S = p.tubularSegments, s = [];
      for (let i = 0; i < S; i++) {
        const c = [];
        for (let j = 0; j < R; j++) c.push(de[j * (S + 1) + i], de[j * (S + 1) + i + 1]);
        s.push(uniq(c));
      }
      return { v, s };
    }
    const g = geo.index ? geo.index.array : null, n = g ? g.length : pos.count;
    const at = i => de[g ? g[i] : i];
    // Prisma de perfil (UPN, chapas recortadas): una parte por triángulo del perfil, con todo el largo
    if (geo.type === 'ExtrudeGeometry' && p.options && !p.options.bevelEnabled) {
      if (!geo.boundingBox) geo.computeBoundingBox();
      const z0 = geo.boundingBox.min.z, z1 = geo.boundingBox.max.z, s = [];
      for (let i = 0; i + 2 < n; i += 3) {
        const t = [at(i), at(i + 1), at(i + 2)];
        if (new Set(t).size < 3 || !t.every(k => Math.abs(v[k].z - z0) < 1e-6)) continue;
        const otra = t.map(k => idx.get(`${Math.round(v[k].x * 1e5)},${Math.round(v[k].y * 1e5)},${Math.round(z1 * 1e5)}`));
        if (otra.some(k => k === undefined)) { s.length = 0; break; }
        s.push([...t, ...otra]);
      }
      if (s.length) return { v, s };
    }
    // Malla cualquiera: se separa en partes sueltas; la que es convexa va entera y la que no, por triángulos
    const padre = v.map((_, i) => i);
    const raiz = a => { while (padre[a] !== a) a = padre[a] = padre[padre[a]]; return a; };
    const tri = [];
    for (let i = 0; i + 2 < n; i += 3) {
      const t = [at(i), at(i + 1), at(i + 2)];
      if (new Set(t).size < 3) continue;
      tri.push(t); padre[raiz(t[1])] = raiz(t[0]); padre[raiz(t[2])] = raiz(t[0]);
    }
    const partes = new Map();
    tri.forEach(t => { const r = raiz(t[0]); if (!partes.has(r)) partes.set(r, []); partes.get(r).push(t); });
    const s = [], a = new THREE.Vector3(), b = new THREE.Vector3(), nn = new THREE.Vector3();
    partes.forEach(ts => {
      const pts = uniq(ts.flat());
      const box = new THREE.Box3().setFromPoints(pts.map(k => v[k])).getSize(new THREE.Vector3());
      if (Math.max(box.x, box.y, box.z) * 1000 < MIN_MM) return;
      const convexa = ts.every(t => {
        nn.crossVectors(a.subVectors(v[t[1]], v[t[0]]), b.subVectors(v[t[2]], v[t[0]]));
        if (nn.length() < 1e-12) return true;
        nn.normalize();
        const d = nn.dot(v[t[0]]);
        let lo = 0, hi = 0;
        for (const k of pts) { const h = nn.dot(v[k]) - d; if (h < lo) lo = h; if (h > hi) hi = h; }
        return Math.min(-lo, hi) <= HUNDIDO;
      });
      if (convexa) s.push(pts); else ts.forEach(t => s.push(t));
    });
    return { v, s };
  }

  /** De la maqueta (m, Y arriba) a planta (décimas de mm, Z arriba): la misma cuenta que los PCF */
  const planta = p => [Math.round(p.x * 1e4), Math.round(-p.z * 1e4), Math.round(p.y * 1e4)];

  /**
   * Archivo para Hro-plant-3d. `medio`: X de planta (mm) que separa el lado ácido del lado soda.
   * Cada pieza: nombre, clase, lado, v = puntos seguidos (x, y, z en décimas de mm) y s = cuerpos convexos por índice.
   */
  function armar(THREE, lista, { medio, proyecto = '', creado = '' }) {
    const piezas = [];
    lista.forEach(it => {
      const c = cuerpos(THREE, it.geo);
      if (!c.s.length) return;
      const usados = [...new Set(c.s.flat())], nuevo = new Map(usados.map((k, i) => [k, i]));
      const pts = usados.map(k => planta(c.v[k].clone().applyMatrix4(it.m)));
      if (pts.some(p => p.some(x => !Number.isFinite(x)))) throw new Error(`Medida inválida en «${it.nombre || it.capa}»`);
      const xs = pts.map(p => p[0]), lado = (Math.min(...xs) + Math.max(...xs)) / 20 < medio ? 'A' : 'S';
      const bomba = /P-\d+[A-Z]/.exec(it.nombre);
      const rotulo = it.capa === 'tk' ? (lado === 'A' ? 'TK-01' : 'TK-02')
        : it.capa === 'val' ? (bomba ? bomba[0] : 'BOMBA')
        : /^Succión tanque/.test(it.nombre) ? 'SUCCIÓN' : undefined;
      piezas.push({ nombre: it.nombre, clase: CLASE[it.capa], lado, ...(rotulo ? { rotulo } : {}), v: pts.flat(), s: c.s.map(l => l.map(k => nuevo.get(k))) });
    });
    // Centro de cada equipo, para acotarlo: el del cuerpo del tanque y el del conjunto de la bomba
    const caja = ps => {
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      ps.forEach(p => p.v.forEach((x, i) => { lo[i % 3] = Math.min(lo[i % 3], x); hi[i % 3] = Math.max(hi[i % 3], x); }));
      return lo.map((x, i) => Math.round((x + hi[i]) / 2) / 10);
    };
    const equipos = [...new Set(piezas.filter(p => p.clase === 'tanque' || p.clase === 'bomba').map(p => p.rotulo).filter(Boolean))].map(tag => {
      const suyas = piezas.filter(p => p.rotulo === tag), cuerpo = suyas.filter(p => p.nombre.startsWith(`${tag} ·`));
      return { tag, centro: caja(cuerpo.length ? cuerpo : suyas) };
    });
    return { formato: FORMATO, version: VERSION, proyecto, creado, equipos, piezas };
  }

  return { FORMATO, VERSION, juntar, cuerpos, armar };
});
