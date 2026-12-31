#!/usr/bin/env python3
"""
Publica para todos las cañerías que se cargaron en un equipo con «Abrir PCF o ZIP».

Uso:
  python3 scripts/publicar_canerias.py canerias-maqueta-AAAA-MM-DD.json     (o el estado-obra-skids-….json)
  python3 scripts/build.py

Las suma a src/data/pcf-cargados.json. Si una ya estaba, queda la más nueva. sync_estado.py también las suma solo.
Los datos se vuelven a revisar cuando la maqueta los dibuja (sanear() en src/js/pcf-carga.js).
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CARGADOS = ROOT / "src" / "data" / "pcf-cargados.json"


def sumar(data: dict) -> list:
    """Suma las cañerías del JSON y devuelve los nombres de las que cambiaron."""
    nuevas = data.get("canerias_cargadas") or (data.get("lineas") if data.get("tipo") == "canerias-maqueta" else None) or []
    act = {x["id"]: x for x in json.loads(CARGADOS.read_text(encoding="utf-8"))}
    cambiadas = []
    for x in nuevas:
        if not isinstance(x, dict) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,39}", str(x.get("id", ""))) or not x.get("comps"):
            print("Aviso · una cañería del archivo no tiene el formato esperado y quedó afuera", file=sys.stderr)
            continue
        if x["id"] not in act or str(x.get("fecha", "")) > str(act[x["id"]].get("fecha", "")):
            act[x["id"]] = x
            cambiadas.append(x["id"])
    if cambiadas:
        CARGADOS.write_text(json.dumps(sorted(act.values(), key=lambda x: x["id"]), ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    return cambiadas


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    try:
        d = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        raise SystemExit(f"No se pudo leer el JSON: {e}")
    ids = sumar(d if isinstance(d, dict) else {})
    print(f"OK · {len(ids)} cañerías sumadas a {CARGADOS.relative_to(ROOT)}: {', '.join(ids) or 'ninguna nueva'}")
    print("Ahora corré: python3 scripts/build.py")
