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


def main() -> None:
    ap = argparse.ArgumentParser(description="Sincronizar estado-obra JSON hacia los defaults del repo")
    ap.add_argument("estado_json", help="Ruta al archivo estado-obra-skids-AAAA-MM-DD.json")
    ap.add_argument("--version", default="", help="Nuevo texto de versión para model-meta.json (opcional)")
    args = ap.parse_args()

    src = json.loads(Path(args.estado_json).read_text(encoding="utf-8"))
    estados = (src.get("avance") or {}).get("estados") or src.get("estados") or {}
    if not estados:
        raise SystemExit("No se encontraron estados de avance en el JSON.")

    av = json.loads(AV_PATH.read_text(encoding="utf-8"))
    updated = 0
    for item_id, val in estados.items():
        name = val if isinstance(val, str) else (val or {}).get("estado", "")
        code = NAME_TO_CODE.get(name.strip().lower())
        if not code:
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
    if src.get("fecha"):
        meta["fecha"] = src["fecha"]
        meta["estadoObra"] = f"avance de obra al {src['fecha']}"
    if args.version:
        meta["version"] = args.version
    META_PATH.write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(f"OK · {updated} cambios aplicados a {AV_PATH.relative_to(ROOT)} (total {len(av)} ítems cargados)")
    print(f"OK · Metadatos actualizados ({meta['estadoObra']})")
    print("Ahora corré: python3 scripts/build.py")


if __name__ == "__main__":
    main()
