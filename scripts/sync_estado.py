#!/usr/bin/env python3
"""
Sincroniza un archivo estado-obra-skids-AAAA-MM-DD.json exportado desde la maqueta
hacia src/data/avance-default.json y src/data/model-meta.json.

Uso:
  python3 scripts/sync_estado.py ruta/a/estado-obra-skids-2026-12-18.json
"""
import argparse
import json
from pathlib import Path

import publicar_canerias

ROOT = Path(__file__).resolve().parent.parent
AV_PATH = ROOT / "src" / "data" / "avance-default.json"
META_PATH = ROOT / "src" / "data" / "model-meta.json"

NAME_TO_CODE = {
    "montado": "mon",
    "presentado / desvío": "pre",
    "presentado / desvio": "pre",
    "pendiente": "pen",
    "terceros": "ter",
    "sin relevar": "sr",
}
CODES = set(NAME_TO_CODE.values())


def main() -> None:
    ap = argparse.ArgumentParser(description="Sincronizar estado-obra JSON hacia los defaults del repo")
    ap.add_argument("estado_json", help="Ruta al archivo estado-obra-skids-AAAA-MM-DD.json")
    ap.add_argument("--version", default="", help="Nuevo texto de versión para model-meta.json (opcional)")
    args = ap.parse_args()

    try:
        src = json.loads(Path(args.estado_json).read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        raise SystemExit(f"No se pudo leer el JSON: {e}")
    if not isinstance(src, dict):
        raise SystemExit("El archivo no es un estado de obra exportado desde la maqueta.")
    avance = src.get("avance") if isinstance(src.get("avance"), dict) else {}
    estados = avance.get("estados") or src.get("estados") or {}
    if not isinstance(estados, dict) or not estados:
        raise SystemExit("No se encontraron estados de avance en el JSON.")

    av = json.loads(AV_PATH.read_text(encoding="utf-8"))
    updated = 0
    ignored = []
    for item_id, val in estados.items():
        # el estado puede venir como texto ("Montado"), como código ("mon") o como {"estado": ...}; vacío o null se ignora
        name = val if isinstance(val, str) else (val.get("estado") if isinstance(val, dict) else None)
        name = name.strip().lower() if isinstance(name, str) else ""
        code = NAME_TO_CODE.get(name) or (name if name in CODES else None)
        if not code:
            ignored.append(str(item_id))
            continue
        if code == "sr":
            if item_id in av:
                del av[item_id]
                updated += 1
        else:
            if av.get(item_id) != code:
                av[item_id] = code
                updated += 1

    AV_PATH.write_text(json.dumps(av, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    meta = json.loads(META_PATH.read_text(encoding="utf-8"))
    if isinstance(src.get("fecha"), str) and src["fecha"].strip():
        meta["fecha"] = src["fecha"].strip()
        meta["estadoObra"] = f"avance de obra al {meta['fecha']}"
    if args.version:
        meta["version"] = args.version
    META_PATH.write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(f"OK · {updated} cambios aplicados a {AV_PATH.relative_to(ROOT)} (total {len(av)} ítems cargados)")
    if ignored:
        muestra = ", ".join(ignored[:5]) + ("…" if len(ignored) > 5 else "")
        print(f"Aviso · {len(ignored)} estados vacíos o desconocidos quedaron sin cambiar: {muestra}")
    print(f"OK · Metadatos actualizados ({meta.get('estadoObra', 'sin fecha nueva')})")
    ids = publicar_canerias.sumar(src)
    if ids:
        print(f"OK · Cañerías cargadas en obra que pasan a la página: {', '.join(ids)}")
    print("Ahora corré: python3 scripts/build.py")


if __name__ == "__main__":
    main()
