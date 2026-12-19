# Maqueta 3D · Skids de Dilución Ácido y Soda (PTA · AES San Nicolás)

Maqueta 3D CAD interactiva **100% offline** para seguimiento de montaje, control de materiales (MTO), lista de pendientes (Punch List) y precomisionado (Circuitos de Prueba, Torqueo de Bridas y Prueba de Lazos).

## Estructura del proyecto

- `src/data/` — Datos editables del modelo (sin tocar JavaScript):
  - `model-meta.json`: proyecto, planta, versión, fecha y responsable.
  - `obra-cfg.json`: cotas y ajustes medidos en obra (bateas, PTFE, skids, bandejas).
  - `pcf-skids.json`: cañerías, válvulas e instrumentos PCF de ambos skids.
  - `obra-spools.json`: spools PCF de interconexión (rebalse, retornos, vaciado, salida de soda, etc.).
  - `avance-default.json`: estado de avance base por elemento.
- `src/js/scene.js` — Escena 3D Three.js, geometría, detalle mecánico, bulonería ASME B16.5 y flujos P&ID.
- `src/js/ui.js` — Interacción CAD, semáforo de avance, modo As-Built, MTO, Punch List, Comisionado y previsualizador `.pcf`.
- `src/styles.css` y `src/template.html` — Estilos y plantilla HTML.
- `vendor/three-bundle.js` — Three.js r160 + OrbitControls + CSS2DRenderer empaquetado offline.
- `dist/maqueta-skids-dilucion-offline.html` — **Entregable único 100% offline** listo para abrir en PC/celular o compartir.
- `docs/index.html` — Copia lista para publicar con **GitHub Pages** (HTTPS con `localStorage` persistente en celular).

## Flujo de actualización a medida que avanza la obra

### 1. Generar el HTML único 100% offline
```bash
python3 scripts/build.py
```
Genera `dist/maqueta-skids-dilucion-offline.html` y actualiza `docs/index.html`.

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
También podés arrastrar cualquier `.pcf` directamente dentro del panel **Capas → Previsualizar spool .pcf en 3D** en la maqueta abierta para chequear interferencias antes de integrarlo.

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

