#!/usr/bin/env python3
"""
Importa un archivo .pcf (Plant 3D / ISOGEN / app de spools) a src/data/obra-spools.json.

Uso:
  python3 scripts/import_pcf.py ruta/al/spool.pcf --key salida_acido --ref "Salida Acido-CPVC-3\""
"""
import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SPOOLS_PATH = ROOT / "src" / "data" / "obra-spools.json"

COMP_TYPES = {
    "PIPE", "ELBOW", "FLANGE", "TEE", "VALVE",
    "REDUCER-CONCENTRIC", "REDUCER-ECCENTRIC",
    "CAP", "COUPLING", "OLET", "INSTRUMENT", "GASKET", "BOLT", "WELD"
}
SKIP_TYPES = {"GASKET", "BOLT", "WELD", "SUPPORT"}


def parse_pcf(text: str, default_ref: str = "", default_spec: str = "") -> dict:
    ref = default_ref
    spec = default_spec
    comps = []
    cur = None

    def flush():
        nonlocal cur
        if cur and cur["t"] not in SKIP_TYPES and cur["e"]:
            comps.append(cur)
        cur = None

    for raw in text.splitlines():
        line = raw.rstrip()
        if not line.strip():
            continue
        is_indented = raw[0].isspace()
        parts = line.strip().split()
        kw = parts[0].upper()

        if not is_indented:
            if kw == "PIPELINE-REFERENCE":
                flush()
                ref = ref or line.strip()[len(kw):].strip()
            elif kw == "PIPING-SPEC":
                spec = spec or line.strip()[len(kw):].strip()
            elif kw in COMP_TYPES or kw in SKIP_TYPES:
                flush()
                cur = {"t": kw, "e": [], "c": None, "b": None, "desc": "", "skey": "", "spec": spec}
            else:
                flush()
        else:
            if kw == "PIPING-SPEC":
                val = line.strip()[len(kw):].strip()
                if cur is not None:
                    cur["spec"] = val
                elif not spec:
                    spec = val
            elif cur is None:
                continue
            elif kw == "END-POINT" and len(parts) >= 5:
                cur["e"].append([float(parts[1]), float(parts[2]), float(parts[3]), float(parts[4])])
            elif kw == "CENTRE-POINT" and len(parts) >= 4:
                cur["c"] = [float(parts[1]), float(parts[2]), float(parts[3])]
            elif kw == "BRANCH1-POINT" and len(parts) >= 5:
                cur["b"] = [float(parts[1]), float(parts[2]), float(parts[3]), float(parts[4])]
            elif kw == "SKEY" and len(parts) >= 2:
                cur["skey"] = parts[1]
            elif kw in ("ITEM-DESCRIPTION", "DESCRIPTION"):
                cur["desc"] = line.strip()[len(kw):].strip()

    flush()
    return {"ref": ref, "spec": spec, "comps": comps}


def main() -> None:
    ap = argparse.ArgumentParser(description="Importar archivo .pcf a src/data/obra-spools.json")
    ap.add_argument("pcf", help="Ruta al archivo .pcf")
    ap.add_argument("--key", required=True, help="Clave del spool en OBRA_SPOOLS (ej: salida_acido)")
    ap.add_argument("--ref", default="", help="Referencia/nombre legible (opcional)")
    ap.add_argument("--spec", default="", help="Spec por defecto (opcional)")
    args = ap.parse_args()

    pcf_path = Path(args.pcf)
    text = pcf_path.read_text(encoding="utf-8", errors="replace")
    parsed = parse_pcf(text, default_ref=args.ref or pcf_path.stem, default_spec=args.spec)

    spools = json.loads(SPOOLS_PATH.read_text(encoding="utf-8"))
    spools[args.key] = parsed
    SPOOLS_PATH.write_text(json.dumps(spools, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"OK · Spool '{args.key}' importado ({len(parsed['comps'])} componentes) -> {SPOOLS_PATH.relative_to(ROOT)}")
    print("Ahora corré: python3 scripts/build.py")


if __name__ == "__main__":
    main()
