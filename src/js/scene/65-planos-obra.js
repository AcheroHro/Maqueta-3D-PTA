// @parte scene.js · 65-planos-obra · qué lleva cada plano ortogonal de esta obra. No corre suelta: build.py junta las partes en orden y saca esta línea.
  /* ---------- Planos ortogonales: datos de esta obra (31/12) ----------
     Todo lo propio de esta obra que usan los planos está acá; planos-escena.js y ui/75-planos.js son iguales para cualquiera.
     - zonas: cómo se reconoce cada parte de la obra en el texto del área. Lo que nombra a dos es común.
     - grupos: qué capas van. `tag` saca del nombre el equipo al que pertenece la pieza (se rotula y se acota por el centro);
       sin tag, se elige por nombre de pieza o, con `porConjunto`, por el conjunto entero. `sinLineas`: en esa capa también hay cañería con PCF, que ya sale
       como línea (en la de válvulas, `solo` deja nada más que las bombas).
     - bateas: qué elemento es cada parte, y el fondo (mm) hasta donde se dibuja el tapial. El hormigón de abajo no va: no está medido. */
  const PLANOS_OBRA = {
    zonas: [{ nombre: 'Ácido', area: /[áa]cido/i }, { nombre: 'Soda', area: /soda/i }],
    grupos: [
      { nombre: 'Tanques', capas: ['tk', 'bas'], tipo: 'equipment', tag: /TK-\d+/ },
      { nombre: 'Bombas', capas: ['val'], solo: /^Bomba/, tipo: 'equipment', tag: /P-\d+[A-Z]?/ },
      { nombre: 'Estructura', capas: ['est'], tipo: 'steel', porConjunto: true },
      { nombre: 'Piezas de obra sin PCF', capas: ['obra'], sinLineas: true, tipo: 'equipment', rotulos: [[/^Succión tanque/, 'SUCCIÓN']] }
    ],
    bateas: {
      capa: 'civ', grupo: 'Bateas', nombre: 'Batea', fondo: { 'Ácido': BASE_ACID * 1000, 'Soda': BASE_SODA * 1000 },
      partes: {
        'Muro perimetral de batea': 'tapial', 'Platea nueva con pendiente única': 'piso', 'Franja de piso junto al tapial (150 mm)': 'piso',
        'Canaleta de descarga 50 mm': 'canaleta', 'Resumidero de batea': 'resumidero'
      }
    },
    noVan: 'muros de la planta, pasillo, hormigón debajo de las bateas, interior de los tanques, bandejas eléctricas y aislación'
  };
