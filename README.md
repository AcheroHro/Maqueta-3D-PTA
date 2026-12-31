# Maqueta 3D · Skids de Dilución Ácido y Soda (PTA · AES San Nicolás)

Maqueta 3D CAD interactiva **100% offline** para seguimiento de montaje, control de materiales (MTO), lista de pendientes (Punch List) y precomisionado (Circuitos de Prueba, Torqueo de Bridas y Prueba de Lazos).

## Estructura del proyecto

- `src/data/` — Datos editables del modelo (sin tocar JavaScript):
  - `model-meta.json`: proyecto, planta, estado de obra y responsable. La versión y la fecha del encabezado las pone `build.py` sola desde el último cambio del repositorio; las de este archivo se usan solo si no hay git.
  - `obra-cfg.json`: cotas y ajustes medidos en obra (bateas, PTFE, skids, bandejas).
  - `pcf-skids.json`: cañerías, válvulas e instrumentos PCF de ambos skids.
  - `obra-spools.json`: spools PCF de interconexión (rebalse, retornos, vaciado, salida de soda, etc.).
  - `avance-default.json`: estado de avance base por elemento.
  - `pcf-skey.json`: reglas para completar el SKEY al exportar PCF (ver punto 5).
- `src/js/scene/` — Escena 3D Three.js, en partes que `build.py` junta en orden en un solo `scene.js`:
  `00-base` (renderer, cámara, luces, materiales y `PIPE_SPEC_TABLE`, la tabla única de diámetros, bridas, largos de válvula y codos SW por DN), `10-biblioteca-valvulas-accesorios` (también los modelos de válvula de los spools y el manifold con manómetro), `20-equipos-civil-tanques`,
  `30-skids`, `40-motor-spools` (motor que dibuja los spools PCF de obra), `45-interconexiones-obra` (interconexiones, aire, Agua Demi e instrumentos de obra), `50-cotas-ergonomia`, `60-flujos-simulador` y
  `65-planos-obra` (qué lleva cada plano de esta obra), `70-detalle-render-registro` (bulonería, Rayos X, despiece, datos para el panel).
- `src/js/pcf-export.js` — Exportador PCF (funciones puras, sin DOM): arma el archivo, completa SKEY, verifica la línea y cuenta bocas abiertas y juntas.
- `src/js/planos-escena.js` — De la escena a los planos ortogonales (funciones puras, sin DOM): ver punto 5 bis.
- `vendor/planos-motor.js` — Motor que dibuja los planos y escribe el DXF y el PDF. Sale de Hro-plant-3d con `npm run motor-planos <carpeta de la maqueta>`: no se edita acá.
- `src/js/ui/` — Interacción y panel de obra, en partes que `build.py` junta en orden en un solo `ui.js`:
  `00-visor`, `05-buscador-medicion-render`, `10-panel-obra`, `20-capas-avance`, `30-mto`, `40-pendientes`,
  `50-pruebas`, `55-informe-obra`, `57-bocas-abiertas`, `60-asbuilt-pcf`, `70-exportar-pcf`, `75-planos`, `80-simulador-valvulas`, `85-preparacion-pruebas` y `90-api-url`.
  Las partes no corren sueltas: comparten las variables del archivo completo. La primera línea de cada una
  (`// @parte …`) se saca al juntar. Para agregar una parte, usá un número intermedio (por ejemplo `35-…`).
- `src/styles.css` y `src/template.html` — Estilos y plantilla HTML.
- `vendor/three-bundle.js` — Three.js r160 + OrbitControls + CSS2DRenderer empaquetado offline.
- `dist/maqueta-skids-dilucion-offline.html` — **Entregable único 100% offline** listo para abrir en PC/celular o compartir.
- `docs/index.html` — Copia lista para publicar con **GitHub Pages** (HTTPS con `localStorage` persistente en celular).

## Pestañas

Pensadas para el teléfono: barra abajo y un panel que sube a media altura o completo (se desliza desde la manija). En la PC, la
misma barra va al costado. Tocar la pestaña abierta la cierra. Con el panel a media altura, la vista se centra en la parte libre.

- **Ver:** colores, aspecto, capas en cuatro grupos (tocar el grupo lo apaga entero y tocarlo de nuevo vuelve a lo que tenía; el
  contador abre el detalle), flujos, corte y vista explosionada.
- **Avance:** porcentaje, estado por elemento, informe, WhatsApp y pendientes.
  Los pendientes resueltos van al final de la lista. Los abiertos se pueden modificar y todos se pueden eliminar; lo cambiado y lo
  eliminado también viaja en el JSON.
- **Pruebas:** circuitos, soldaduras, torqueo, lazos y válvulas.
  Los circuitos se pintan en 3D; después de la te de dilución, el ácido y la soda diluidos llevan su propio color (también en P&ID).
- **Material:** consulta rápida (con las planillas CSV de materiales, cortes y uniones), bocas abiertas y PCF.
- **Más:** bajar e importar el JSON, link, HTML, tema y ayuda. Lleva un punto ámbar si hay cambios sin bajar.

La leyenda aparece sobre la maqueta solo si los colores dicen algo (P&ID, avance, circuitos, As-Built o flujos) y se achica con un toque.
En el teléfono, Válvulas, Preparar prueba y Exportar PCF suben desde abajo con la misma manija; hacia abajo se achican, no se cierran.

## Flujo de actualización a medida que avanza la obra

### 1. Generar el HTML único 100% offline
```bash
python3 scripts/build.py
```
Genera `dist/maqueta-skids-dilucion-offline.html` y actualiza `docs/index.html`. Antes revisa la sintaxis de `scene.js` y `ui.js` armados y corre la prueba de ida y vuelta de PCF (`scripts/test_pcf_export.js`, necesita Node.js); si algo falla, no escribe nada. Para saltearla: `python3 scripts/build.py --sin-prueba`.

Si hay un error de sintaxis, el build dice en qué parte y en qué línea está (`Ubicación exacta: src/js/ui/30-mto.js:200`), no la línea del archivo armado. Cuando el error cae en un cierre de bloque (`})();`), avisa que casi siempre es una llave o un paréntesis sin cerrar más arriba. Cada parte tiene que terminar con un salto de línea: si falta, el build lo dice y para.

Después de escribir la página corre la **prueba de la escena 3D** (`scripts/test_escena.js`, necesita Node.js con Playwright y Chromium; si no están, solo avisa). Abre la página sin ventana y compara con la foto guardada en `scripts/escena-foto.json.gz`:
- cada pieza antes de fusionar mallas: capa, tag, geometría con sus medidas, material y ubicación;
- los datos del inspector y las etiquetas;
- las uniones bridadas con espárragos;
- los elementos de avance y el MTO completo.

La tolerancia es 0,2 mm y no importa en qué orden se arman las piezas. Sirve para reordenar o partir el código (por ejemplo cuando se partió `40-interconexion` en `40-motor-spools` y `45-interconexiones-obra`) y comprobar que la maqueta no se movió ni un milímetro. Si la escena cambió a propósito (una línea nueva, una cota corregida), revisá la lista de diferencias que muestra y guardá la foto nueva:
```bash
node scripts/test_escena.js --actualizar
```
Con `--todo` lista todas las diferencias.

El encabezado muestra la fecha y el código del último cambio guardado en git (por ejemplo `19-12 (fcc091d)`). Si hay cambios sin guardar en `src/`, muestra la fecha de hoy y lo aclara.

### 2. Sincronizar el avance exportado desde obra (JSON)
Cuando exportes `estado-obra-skids-AAAA-MM-DD.json` desde la maqueta:
```bash
python3 scripts/sync_estado.py ruta/a/estado-obra-skids-2026-12-18.json --version "18-12"
python3 scripts/build.py
```

### 3. Importar un nuevo spool `.pcf`
```bash
python3 scripts/import_pcf.py ruta/al/spool.pcf --key salida_acido --ref "Salida Acido-CPVC-3\""
python3 scripts/build.py
```
Los dos lectores (este script y la previsualización de la maqueta) respetan las líneas `UNITS-CO-ORDS` (MM, INCH o M) y `UNITS-BORE` (INCH o MM) del archivo: todo queda en mm y pulgadas (un diámetro DN 50 pasa a 2"). Una unidad desconocida se avisa y se lee como mm / pulgadas.

También podés arrastrar cualquier `.pcf` directamente dentro del panel **Material → PCF → Previsualizar spool .pcf en 3D** en la maqueta abierta para chequear interferencias antes de integrarlo.

El importador y el previsualizador leen lo mismo: caños, codos, tes, bridas, válvulas, reducciones, cuplas, casquetes, OLET (que no tienen extremos, solo centro y derivación), uniones dobles (`UNION`), tapones (`PLUG`) e instrumentos. Si el archivo trae una pieza de otro tipo (por ejemplo `FLANGE-BLIND`), no se pierde en silencio: el importador lo avisa y el previsualizador lo muestra al cargar.

### 3 bis. Cargar una cañería desde la maqueta
**Material → PCF → Abrir PCF o ZIP**, sin pasar por la computadora. Sirve para dibujar en Hro-plant-3d y ver la cañería en su lugar.
- **Coordenadas:** la línea tiene que estar en coordenadas de planta (mm, X este, Y norte, Z arriba, origen de la maqueta). Se logra
  bajando la línea vecina con **Exportar PCF → De planta** y dibujando desde una de sus bocas. Un PCF en las coordenadas originales de una línea
  que ya está se lleva solo a su lugar. Si no toca nada, avisa y se puede ubicar a mano con «Anclar en 3D».
- **Línea existente:** muestra cuántas piezas quedan igual, cambian o se van, y no la reemplaza si no se marca. El avance queda; si hay
  soldaduras o torqueos marcados en piezas que cambian, lo dice. Lo que no cambió conserva las notas de obra.
- **Línea entera más piezas nuevas** (Hro-plant-3d deja la continuación con el mismo número): se cargan solo las nuevas, como línea aparte.
- **No se carga** un PCF sin unidades o con unidades desconocidas. Las piezas que no se leen (por ejemplo `CROSS`) se avisan.
- **Dónde queda:** en ese navegador. Pasa a otro equipo con «Bajar para otro equipo», con el JSON de estado de obra o con el HTML bajado.
  Para que lo vean todos en la página publicada:
```bash
python3 scripts/publicar_canerias.py canerias-maqueta-2026-12-31.json   # sync_estado.py también las suma
python3 scripts/build.py
```
  Quedan en `src/data/pcf-cargados.json`. Como cambia la escena, hay que guardar la foto nueva (`test_escena.js --actualizar`).
- **Lo dibujado a mano** en `45-interconexiones-obra.js` alrededor de una línea reemplazada (soportes, instrumentos sin PCF) no se mueve.
- Código: `src/js/pcf-carga.js` (lectura y control), `scene/25-pcf-cargados`, `scene/47-pcf-cargados-nuevas` y `ui/58-cargar-pcf`.
  Pruebas: `scripts/test_pcf_carga.js` y `scripts/test_carga_escena.js`.

### 4. Grabar recorridos en video a 60 fps reales (`frame-capture`)
```bash
# Vista previa rápida (8 fps)
python3 scripts/capture_video.py --preset showcase --seconds 10 --fps 8 --out /tmp/preview.mp4

# Video final 1080p 60 fps (órbita + Rayos X + vista explosionada + plano de corte)
python3 scripts/capture_video.py --preset showcase --seconds 14 --fps 60 --size 1920x1080 --out showcase_60fps.mp4

# Comparativa lado a lado (antes vs. después de obra)
python3 scripts/capture_video.py --compare sem1.mp4 sem2.mp4 --labels "Obra 12/12" "Obra 18/12" --out comparativa.mp4
```
Presets disponibles: `showcase`, `orbit`, `flows` (flujos P&ID animados) y `avance` (`En obra → Avance → As-Built`). También se pueden compartir enlaces con estado inicial, por ejemplo `?cut=z&cutPos=0.5&xray=1&explode=0.6`.

### 5. Exportar líneas y spools a PCF (para Plant 3D)
Botón **PCF** (al lado de HTML) o, con una pieza seleccionada, **Exportar PCF de esta línea** en el inspector.
Con el panel abierto, cada toque suma o saca una línea completa: en la cañería de la maqueta, en su rótulo o en la
casilla de la lista. La lista está agrupada en Skid Ácido, Skid Soda e Interconexión (spools de obra), con una casilla
por grupo para elegirlo entero y un buscador (`L04`, `rebalse`, `soda`…). Cada línea se pinta de un color y las elegidas
quedan en magenta; los rótulos que se pisan se esconden solos (en el celular arrancan apagados).
El panel muestra el control antes de bajar: el total de piezas, metros de caño por diámetro, SKEY y extremos libres, una
fila por línea y el detalle de la que se toca.

- **Una línea** baja como `.pcf`. **Varias** bajan en un solo `.zip` (sin compresión, armado en la maqueta, funciona sin
  conexión) con un PCF por línea y un `control.txt` con el resumen y los avisos de cada una. Las líneas con errores
  quedan afuera del ZIP y el panel y el `control.txt` dicen cuáles.
- **Filtro por avance** (el estado de cada línea en el semáforo de avance del Control de Obra): *Solo pendientes*
  para mandar a fabricar, *Solo montadas* como as-built, o presentadas, sin relevar y de terceros. La lista, los colores
  y los rótulos muestran solo las líneas que pasan el filtro, cada una con su estado; las que no pasan no se pueden
  elegir, y si una cambia de estado con el panel abierto sale de la selección. El ZIP lleva el filtro en el nombre
  (`PCF_4_lineas_pendientes_planta_…zip`) y el `control.txt` el estado de cada línea.
- **+ Conectadas** suma las líneas que se unen con las elegidas: de un spool a la línea del skid donde llega, y de ahí a
  sus ramales. Cada toque avanza un tramo (dentro de un skid casi todo se une, así no se elige el skid entero de golpe).
  El control de cada línea muestra con qué otras se une; tocando una se suma o se saca.
- Dos líneas se unen cuando, en coordenadas de planta, un extremo libre de una coincide con uno de la otra (brida,
  socket, rosca) o cae sobre el eje de un caño de la otra (olets y derivaciones). El `control.txt` lista las uniones
  entre las líneas del ZIP, con diámetro, tipo de pieza y posición: son las que hay que conectar a mano en Plant 3D.

- Sale **tal como está en la maqueta**, con los ajustes de obra aplicados (válvula L05 de 160 mm, tes giradas, spools reajustados).
- **Coordenadas de planta**: todas las líneas en un mismo sistema (mm, Z arriba, origen de la maqueta), para juntar skids y spools.
  **Originales del PCF**: las del PCF de origen, para reimportar en el mismo modelo del que salió.
- Un PCF por línea, solo ASCII, `UNITS-BORE INCH` y `UNITS-CO-ORDS MM`. Si la línea cambia de spec va igual en un solo
  archivo: Plant 3D conecta el cambio de spec solo entre piezas del mismo PCF. Las uniones entre líneas distintas
  (derivaciones, tramos con otro número de línea) quedan abiertas al importar y hay que conectarlas en Plant 3D
  (Autodesk indica clic derecho en la pieza → *Connect to Adjacent*; falta confirmarlo con piezas importadas de PCF).
- `PIPING-SPEC` en la cabecera **y en cada pieza**: Plant 3D busca cada pieza en el spec que trae ella misma; sin esa
  línea los caños entran como placeholder y cada junta bridada suma un `P3dConnector` placeholder.
- Bridas slip-on con el largo de Plant 3D (4,1 mm de la cara al extremo del caño, como en los spools que salen de Plant):
  la cara queda en su lugar y el caño se alarga lo que entra en la brida. Con el espesor completo, Plant 3D corre la
  cara y la junta con la válvula no conecta. Los largos se editan en `src/data/pcf-skey.json` → `largoPlant`; las bridas
  que no van sobre un caño (por ejemplo, sobre una reducción) quedan como están y el panel lo avisa.
- SKEY: los spools conservan el de su PCF original; en las líneas de los skids se deduce con `src/data/pcf-skey.json`.
  Los deducidos hay que confirmarlos con una **importación piloto de una sola línea** en Plant 3D; si alguno no se reconoce,
  se corrige la regla y se vuelve a correr `python3 scripts/build.py`.

Prueba de ida y vuelta del exportador (exporta todas las líneas y spools, los vuelve a leer y compara con el origen; si hay `python3`, también controla que `scripts/import_pcf.py` lea los archivos igual que la maqueta y que el ZIP de todas las líneas se abra con `zipfile` sin diferencias; además compara las uniones entre líneas de cada skid con las esperadas):
```bash
node scripts/test_pcf_export.js
```

Prueba automática en GitHub (CI): en cada PR y en cada cambio de `main`, GitHub corre `python3 scripts/build.py --estricto`
(sintaxis, ida y vuelta de PCF y escena 3D contra la foto; con `--estricto`, si falta Node.js o Playwright es un error) y
`scripts/check_pagina.py`, que controla que `dist/` y `docs/` sean la página que sale de `src/` (sin contar versión y fecha
del encabezado). Si falla, el PR lo muestra en rojo con el detalle en la pestaña **Checks**. El archivo es
`.github/workflows/prueba.yml`.

### 5 bis. Planos ortogonales en DXF y PDF
**Material → Planos → Hacer un plano** arma planta y elevaciones a escala con lo que está en la maqueta: cañerías, equipos,
estructura, piezas relevadas sin PCF y bateas. Se elige la zona, y de ahí qué líneas y equipos van; las vistas, el papel, la escala
y el rótulo. Sale sin cotas: se eligen tocando el plano (dos puntos, un nivel, los totales o una línea entera). Todo funciona sin
conexión y queda guardado en ese navegador.

- La cañería sale de los mismos PCF que baja «Exportar PCF», con coordenadas de planta. Una línea con errores en su PCF no se dibuja, y se avisa cuál.
- El resto sale de las piezas de la escena (`planos-escena.js`), con la maqueta armada aunque la vista esté en despiece.
- **Lo propio de cada obra** (zonas, qué capas van, cómo se reconoce cada equipo, partes de las bateas) está solo en
  `src/js/scene/65-planos-obra.js`. Una pieza nueva entra sola si está en una de esas capas.
- No van muros, pasillo, el hormigón de abajo de las bateas, internos de los tanques, bandejas ni aislación.
- **Cada línea se nombra una sola vez por vista**, con sus diámetros, donde se la ve. La que queda entera detrás de otras piezas no lleva
  nombre: las notas de la hoja dicen cuáles son y en qué vista están.
- **Trazado simulado:** el spool de «Previsualizar spool .pcf en 3D» (punto 9) se suma a la lista, donde está y girado como está. Sale de
  trazos, en violeta, en la capa `SIMULADO` del DXF, con su nota y sus materiales aparte. Se puede sacar destildándolo.
- Las cañerías cargadas con «Abrir PCF o ZIP» (punto 3 bis) son líneas de la obra: salen como las demás.
- Una cota guardada se ata a la pieza (línea, tipo y lugar): si la pieza se movió, avisa que no sale en vez de medir otra.
- El dibujo es el de Hro-plant-3d, empaquetado en `vendor/planos-motor.js`: un cambio en el dibujo se hace allá y se vuelve a empaquetar.
- Pruebas: `scripts/test_planos_escena.js` (sin navegador) y las medidas reales más una cota tocada en `scripts/test_escena.js`.

### 6. Informe de obra y resumen para WhatsApp
En **Avance** hay dos botones:
- **Informe de obra (PDF)** arma una hoja A4 y abre la ventana de imprimir; para el PDF elegí «Guardar como PDF». Trae:
  - el avance por grupo, con el mismo % de la barra (sin terceros);
  - lo que falta montar (presentado o pendiente) con su material;
  - el material de lo que falta montar (el mismo filtro «Solo lo que falta montar» de la consulta);
  - los pendientes abiertos;
  - el estado de circuitos de prueba, torqueo y lazos.

  Se imprime desde la misma página, sin ventana emergente.
- **Resumen WhatsApp** copia un texto corto con negritas de WhatsApp (avance por grupo, lo que falta montar, pendientes
  abiertos, torqueo, pruebas y lazos). Si el navegador no deja copiar, muestra el texto para copiarlo a mano.

### 7. Bocas abiertas
En **Material → Bocas**, la lista **Bocas abiertas para revisar** busca en las líneas PCF (skids y spools de
obra) las puntas que no se unen con nada. Cuenta como unión punta con punta o sobre el eje de un caño, con hasta 6 mm de
luz por la junta. Cada punta queda en una clase:
- **Para revisar:**
  - **abierta:** no hay nada cerca;
  - **desalineada:** hay otra línea a menos de 120 mm.
- **Dadas por buenas** (van al final de la lista):
  - **cerrada:** tapón, casquete o instrumento;
  - **descarga abierta de diseño:** embudo, caño dentro del embudo o punta libre del rebalse;
  - **a equipo o spool:** toca una pieza que no es PCF, como una boquilla de tanque, una bomba o un spool relevado;
  - **válvula terminal:** toma, venteo o drenaje.

Si dos puntas sueltas de la misma línea quedan a menos de 40 cm, la fila avisa que falta una pieza en el PCF.

«Marcarlas en 3D» pone un anillo en cada boca y tocar la fila vuela hasta ella. Una boca abierta a propósito (la espera de
una línea futura) se marca **Aceptar**: queda guardada en el navegador y en el archivo de estado de obra.


### 8. Mapa de uniones
**Material → Consulta** cuenta las juntas de las líneas PCF (skids y spools de obra) tal como están dibujadas. Cada encuentro de
dos piezas es **una junta**, dentro de una línea o entre dos líneas (el empalme de campo va al spool de obra). El tipo sale
de cómo termina cada pieza en ese punto (SKEY, spec y descripción):

| Tipo | Qué cuenta | Cordones |
|---|---|---|
| **BW** | a tope: caño con accesorio BW, brida WN o caño con caño | 1 |
| **SW** | socket: codos, tees, cuplas y bridas SW, ramal del sockolet | 1 |
| **slip-on** | brida SO con su caño o accesorio | 2 (filete exterior e interior) |
| **deriv.** | sockolet o stub-in sobre el caño principal, o caño que llega al medio de otro | 1 |
| **pegadas** | CPVC: accesorios socket, Van Stone y adaptadores del lado del caño | — |
| **rosc.** | accesorios, válvulas, uniones dobles y tapones roscados | — |
| **bridadas** | cara con cara (brida, válvula, instrumento wafer), con hasta 6 mm de junta | — |

No se separa taller de campo. Las caras contra boquillas de equipos no cuentan (no hay pieza PCF enfrente): se ven en
**Bocas abiertas**. En la consulta rápida aparece la franja «Uniones: …» del filtro elegido (General, Skid ácido, Skid soda,
Interconexión o lo que falta montar) y cada línea de **Por línea** trae la suya. **Mapa uniones (CSV)** baja
`Uniones-<alcance>-AAAA-MM-DD.csv` con una fila por junta (línea, estado, tipo, DN, cordones, las dos piezas, la línea del
empalme y la posición en mm de planta) y el resumen por tipo y diámetro; trae lo que muestra la consulta
o, desde los botones de una línea, solo esa línea. **Descargar CSV** y **Hoja de cortes (CSV)** funcionan igual.

### 9. Previsualizar y anclar un spool `.pcf`
En **Material → PCF → Previsualizar spool .pcf en 3D** se arrastra un `.pcf` (o se toca el recuadro para elegirlo) y el spool aparece
en magenta. Sus extremos libres (los puntos donde no llega otra pieza, bridas y válvulas primero) se marcan **P1, P2…**; el
elegido en **Extremo a apoyar** va en amarillo.
- **X / Y / Z** son coordenadas de planta en mm, como en el PCF (X este, Y norte, Z elevación), del extremo elegido.
- **Anclar en 3D:** el próximo toque en la maqueta apoya ese extremo. Tiene imán, en este orden: una boca abierta de una
  línea PCF, el extremo de una brida o válvula PCF, los puntos de snap de bridas y boquillas o, si no hay nada cerca, el
  punto tocado. Esc cancela. En el celular el panel se cierra para poder tocar y la indicación aparece abajo.
- **Girar X / Y / Z 90°:** gira alrededor del eje de planta **sobre el extremo anclado**, que no se mueve ni un milímetro.
- **Coordenadas del archivo:** vuelve a las coordenadas del PCF, sin giro. Si el archivo cae dentro de la maqueta (los que
  exporta la maqueta, o Plant 3D con el mismo origen), se carga directamente así.
- Cambiar de extremo no mueve el spool: el nuevo extremo toma su posición actual.

### 10. Link de vista exacta
En **Más**, el botón **Copiar link de esta vista** copia un enlace que abre la maqueta con el mismo ángulo de cámara y, si hay una pieza
elegida, con esa pieza seleccionada (por su tag P&ID o, si no tiene, por el elemento de avance, por ejemplo `OBRA-RET-A`).
El inspector trae también **Copiar link de esta vista**. Además guarda lo que difiere de la vista inicial: colores
(`mode`), flujo animado (`flow`), rayos X, despiece, plano de corte y tema oscuro.

Ejemplo: `?cam=0.4,2.27,1.49&tgt=1.37,1.7,2.27&sel=CV-1029`. Con `sel` sin `cam`, la maqueta vuela hasta la pieza.
Desde el HTML offline el link apunta a la página publicada (`pagesUrl` en `src/data/model-meta.json`). Si el navegador no
deja copiar solo, el aviso muestra el link para copiarlo a mano.

### 11. Simulador de válvulas
En **Pruebas → Válvulas**. Recorre la cañería real de los PCF y pinta
hasta dónde llega el ácido, la soda, el agua demi y el aire con las válvulas como están.
- **Tocar una válvula** en la maqueta o en la lista la abre (verde) o la cierra (roja).
- **Avisos:** agua en un tanque o en la succión de un producto concentrado, ácido y soda comunicados, o producto que puede
  volver a la línea existente de agua demi. Cada aviso dice por qué válvulas abiertas pasa.
- **Por dónde puede salir:** salidas, embudos, venteos, resumideros y bocas abiertas que quedan con producto.
- **Tocar un caño** (o «Aislar» en una válvula, para desmontarla) muestra en amarillo el tramo que queda entre válvulas y
  cuáles hay que cerrar. Para esto no cuentan como bloqueo las retenciones, las bombas ni las válvulas automáticas. Si el
  tramo da directo a un tanque o a la alimentación, lo dice.
- **Marcha** cierra bypass, drenajes, vaciado, cruces L06-L05 y venteos, y deja abierto el resto (confirmada el 22/12/2026).
- La boquilla E (retorno) cuenta como posible entrada de producto desde el tanque.

No calcula presión, altura ni caudal, y supone todo montado. Sirve para planificar; **no reemplaza la verificación en campo
ni el bloqueo y etiquetado**. Los tanques, las bombas, los embudos, las bajadas al resumidero y la válvula actuada de la
salida de soda no están en los PCF: se agregan en `80-simulador-valvulas.js` (`buildRed`). Si alguno no se encuentra, el panel
lo avisa. Las retenciones de L01 y L04 se toman con sentido del tanque hacia la salida.

Es aparte de los flujos animados, que siguen recorridos escritos a mano y tienen sus propias válvulas abiertas o cerradas.

### 12. Preparar pruebas de presión

En **Pruebas → Circuitos**, el botón **Preparar prueba** de cada circuito. Recorre la misma red del simulador de válvulas y arma,
por cada tramo que se presuriza por separado:

- qué válvulas **cerrar** (límites) y cuáles **abrir**, y dónde van **bridas ciegas y tapones**;
- qué **instrumentos** retirar, aislar o confirmar, y qué retenciones hay en el camino;
- dónde **ventear** y por dónde **llenar y drenar**, con la altura;
- metros y litros aproximados (acero SCH 40, CPVC SCH 80, sin descontar revestimientos).

**Queda afuera** lo que no se puede probar en ese circuito y por qué. Donde cambia el circuito sin válvula ni brida, el pedazo más
corto se prueba con el vecino. **Imprimir hoja** arma una lista con casillas y firmas. Lo que no está en los PCF se nombra para
revisarlo a mano.

Son límites propuestos: la presión, el fluido y el procedimiento los pone el usuario, y hay que verificarlos en campo.

### 13. Seguimiento de soldaduras
**Pruebas → Soldaduras** lleva las juntas BW, SW, slip-on y derivaciones del mapa de uniones (sección 8), línea por línea. Las
pegadas, las roscadas y la cañería existente no entran; las bridadas están en **Torqueo**.
- **Estado:** Sin marcar, Presentada, Soldada o END aprobado (ensayo no destructivo). Se cambia en la lista, tocando el anillo en 3D
  o de una vez para todas las juntas de la línea que deja ver el filtro.
- **Soldador y fecha:** lo cargado arriba se copia a cada junta que se marca Soldada o END aprobado, si no lo tenía; después se corrige
  junta por junta. Si una junta vuelve a Presentada, se borran.
- **Número:** `S01`, `S02`… por línea, el mismo «Junta N°» de **Mapa uniones (CSV)**. Lo guardado va atado a línea, tipo y posición, no al
  número: si una junta se corre hasta 10 mm en la maqueta, conserva sus datos.
- **Pulgadas:** suma de los diámetros de las juntas; la slip-on cuenta una vez y la derivación, por el ramal.

Queda en el navegador y en el JSON de estado de obra (`comisionado.soldaduras`). Sale en su CSV, en la ficha imprimible, en el informe de
obra y, si hay algo marcado, en el resumen de WhatsApp. No cambia el avance de la línea: son datos separados.
