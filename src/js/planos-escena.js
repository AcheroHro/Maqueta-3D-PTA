/*
 * De la escena 3D a los planos ortogonales (funciones puras, sin DOM).
 * Toma lo que no sale de un PCF (equipos, estructura, piezas relevadas y bateas) y lo entrega como cuerpos convexos en
 * coordenadas de planta (mm, Z arriba, las mismas del PCF «De planta»), listo para el motor de dibujo (vendor/planos-motor.js).
 * Acá no hay nada de una obra en particular: qué capas van, cómo se agrupan y qué zonas hay lo dice la escena
 * (PLANOS_OBRA, en src/js/scene/65-planos-obra.js).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MaquetaPlanos = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  /** Una parte suelta más chica que esto (mm) no se ve en un plano */
  const MIN_MM = 1;
  /** Hasta cuánto se puede hundir una cara para tratarla como convexa (m) */
  const HUNDIDO = 5e-4;
  /** Partes de una batea, en el orden en que se dibujan: el tapial atrás y lo de adentro a la vista */
  const PARTES_BATEA = ['tapial', 'piso', 'canaleta', 'resumidero'];

  /** Zona de un área («Batea 2 · Soda» → Soda). Si toca a más de una o a ninguna, es común a todas: '' */
  function zonaDe(cfg, area) {
    const z = cfg.zonas.filter(q => q.area.test(area || ''));
    return z.length === 1 ? z[0].nombre : '';
  }

  /** Piezas que van al plano, con su lugar en este momento. Se llama con la escena recién armada, sin despiece */
  function juntar(scene, pcfReg, cfg) {
    const deLinea = new Set();
    pcfReg.forEach(r => r.grp.traverse(o => deLinea.add(o)));
    const out = [];
    scene.traverse(o => {
      if (!o.isMesh || o.isInstancedMesh || !o.geometry || o.visible === false) return;
      let capa = null, info = null, av = null;
      for (let p = o; p; p = p.parent) { const u = p.userData || {}; capa = capa || u.layer; info = info || u.info; av = av || u.av; }
      const nombre = (info && info.t) || '', conjunto = (av && av.name) || '';
      const area = (info && info.area) || (av && av.area) || '';
      const pieza = { nombre, conjunto, area, zona: zonaDe(cfg, area), geo: o.geometry, m: o.matrixWorld.clone() };
      if (cfg.bateas && capa === cfg.bateas.capa && cfg.bateas.partes[nombre]) { out.push({ ...pieza, batea: cfg.bateas.partes[nombre] }); return; }
      const g = cfg.grupos.findIndex(q => q.capas.includes(capa) && (!q.solo || q.solo.test(nombre)));
      if (g < 0 || (cfg.grupos[g].sinLineas && deLinea.has(o))) return;   // las líneas salen de su PCF
      out.push({ ...pieza, grupo: g });
    });
    // Los casquillos y tuercas no llevan nombre: son de la pieza con nombre que tienen al lado
    const caja = p => { if (!p.geo.boundingBox) p.geo.computeBoundingBox(); return p.geo.boundingBox.clone().applyMatrix4(p.m); };
    const sueltas = out.filter(p => !p.nombre && !p.conjunto);
    if (sueltas.length) {
      const con = out.filter(p => p.nombre && p.grupo !== undefined).map(p => ({ p, b: caja(p) }));
      sueltas.forEach(s => {
        const b = caja(s), c = b.max.clone().add(b.min).multiplyScalar(0.5);
        let mejor = null, d = Infinity;
        con.forEach(x => { if (x.p.grupo !== s.grupo) return; const e = x.b.distanceToPoint(c); if (e < d) { d = e; mejor = x.p; } });
        if (mejor) Object.assign(s, { nombre: mejor.nombre, area: mejor.area, zona: mejor.zona });
      });
    }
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

  /** De la maqueta (m, Y arriba) a planta (mm, Z arriba, a la décima): la misma cuenta que los PCF */
  const planta = p => [p.x, -p.z, p.y].map(x => Math.round(x * 1e4) / 10);

  /** Mínimo y máximo de cada eje de una lista de puntos */
  const rango = ps => [0, 1, 2].map(i => ps.reduce(([a, b], p) => [Math.min(a, p[i]), Math.max(b, p[i])], [Infinity, -Infinity]));

  /** Puntos que se pueden acotar de una batea. El tapial se corta en el fondo: más abajo no está medido */
  function puntosBatea(zona, partes, fondo) {
    const de = que => partes.filter(p => p.que === que).flatMap(p => p.pts);
    PARTES_BATEA.forEach(q => { if (!de(q).length) throw new Error(`A la batea ${zona} le falta: ${q}`); });
    de('tapial').forEach(p => { if (p[2] < fondo) p[2] = fondo; });
    const T = rango(de('tapial')), P = rango(de('piso')), C = rango(de('canaleta')), R = rango(de('resumidero'));
    const corona = T[2][1], medio = r => Math.round((r[0] + r[1]) * 5) / 10;
    // Nivel del piso terminado en una X: el punto más alto que tiene ahí
    const piso = x => Math.max(...de('piso').filter(p => p[0] === x).map(p => p[2]));
    const puntos = [], punto = (id, ...p) => puntos.push({ id, p });
    ['1', '2', '3', '4'].forEach((n, i) => {
      const [a, b] = [i & 1, i >> 1];
      punto('ext' + n, T[0][a], T[1][b], corona);
      punto('int' + n, P[0][a], P[1][b], corona);
      punto('piso' + n, P[0][a], P[1][b], piso(P[0][a]));
    });
    const borde = piso(C[0][0]);
    punto('canal1', medio(C[0]), C[1][0], borde); punto('canal2', medio(C[0]), C[1][1], borde);
    punto('res', medio(R[0]), medio(R[1]), borde);
    return puntos;
  }

  /** En las claves de las cotas el «:» separa campos */
  const clave = s => s.replace(/:/g, '_');

  /**
   * Lo que se puede elegir para el plano, sin contar la cañería: [{ id, grupo, nombre, zona, items }]. `items` va derecho a
   * `reference` del motor: `solids` (cuerpos convexos), `tag` (rótulo), `center` (dónde se acota) y `points` (otros puntos).
   */
  function armar(THREE, lista, cfg) {
    const unidades = new Map(), bateas = new Map();
    const unidad = (grupo, nombre, zona) => {
      const id = clave(`${grupo}|${nombre}`);
      if (!unidades.has(id)) unidades.set(id, { id, grupo, nombre, zona, items: [] });
      return unidades.get(id);
    };
    const cajas = new Map();
    lista.forEach(it => {
      const c = cuerpos(THREE, it.geo);
      if (!c.s.length) return;
      const pts = c.v.map(p => planta(p.clone().applyMatrix4(it.m)));
      if (c.s.some(l => l.some(k => pts[k].some(x => !Number.isFinite(x))))) throw new Error(`Medida inválida en «${it.nombre || it.conjunto}»`);
      const solidos = () => { const v = pts.map(p => new THREE.Vector3(...p)); return c.s.map(l => l.map(k => v[k])); };
      if (it.batea) {
        if (!bateas.has(it.zona)) bateas.set(it.zona, []);
        bateas.get(it.zona).push({ que: it.batea, pts, solidos });
        return;
      }
      const g = cfg.grupos[it.grupo];
      const tag = g.tag ? (g.tag.exec(it.nombre) || g.tag.exec(it.conjunto) || [])[0] : undefined;
      const rotulo = tag || ((g.rotulos || []).find(([re]) => re.test(it.nombre)) || [])[1];
      const u = unidad(g.nombre, tag || (g.porConjunto ? it.conjunto : it.nombre) || g.nombre, it.zona);
      const item = { id: `${u.id}|${u.items.length}`, kind: g.tipo, solids: solidos(), ...(rotulo ? { tag: rotulo } : {}) };
      u.items.push(item);
      if (tag) {
        // Centro de cada equipo, para acotarlo: el del cuerpo (la pieza que se llama como él) o el de todo el conjunto
        if (!cajas.has(u)) cajas.set(u, { cuerpo: [], todo: [], item: null });
        const k = cajas.get(u), suyos = c.s.flat().map(q => pts[q]);
        k.todo.push(...suyos);
        if (it.nombre.startsWith(`${tag} ·`)) { k.cuerpo.push(...suyos); k.item = item; }
      }
    });
    cajas.forEach((k, u) => { (k.item || u.items[0]).center = rango(k.cuerpo.length ? k.cuerpo : k.todo).map(([a, b]) => Math.round((a + b) * 5) / 10); });
    bateas.forEach((partes, zona) => {
      const B = cfg.bateas, puntos = puntosBatea(zona, partes, B.fondo[zona]);
      const nombre = `${B.nombre} ${zona}`.trim(), at = id => puntos.find(q => q.id === id).p, a = at('int1'), z = at('int2');
      // Una pieza por parte: así las uniones entre tramos del mismo hormigón no salen como líneas
      unidad(B.grupo, nombre, zona).items = PARTES_BATEA.map((que, i) => ({
        id: clave(`${B.grupo}|${nombre}|${que}`), kind: 'civil',
        solids: partes.filter(p => p.que === que).flatMap(p => p.solidos()),
        // De costado la canaleta corre por adentro del piso: ahí no se ve
        ...(que === 'canaleta' ? { notIn: ['PERFIL'] } : {}),
        ...(i === 0 ? {
          tag: nombre.toUpperCase(),
          // En la punta libre de la batea, lejos del equipo y del eje
          labelAt: [a[0] + (z[0] - a[0]) * 0.18, a[1] + 250, a[2]],
          points: puntos.map(q => ({ key: `b:${clave(nombre)}:${q.id}`, p: q.p }))
        } : {})
      }));
    });
    const orden = cfg.grupos.map(g => g.nombre).concat(cfg.bateas ? cfg.bateas.grupo : []);
    return [...unidades.values()].sort((p, q) => orden.indexOf(p.grupo) - orden.indexOf(q.grupo) || p.nombre.localeCompare(q.nombre, 'es', { numeric: true }));
  }

  return { zonaDe, juntar, cuerpos, armar };
});
