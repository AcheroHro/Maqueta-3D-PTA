#!/usr/bin/env python3
"""
Importa un archivo .pcf (Plant 3D / ISOGEN / app de spools) a src/data/obra-spools.json.

Uso:
  python3 scripts/import_pcf.py ruta/al/spool.pcf --key salida_acido --ref "Salida Acido-CPVC-3\""
"""
import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SPOOLS_PATH = ROOT / "src" / "data" / "obra-spools.json"

# Piezas que se leen. Las mismas que reconoce el previsualizador de la maqueta (parse() en src/js/pcf-export.js).
COMP_TYPES = {
    "PIPE", "ELBOW", "FLANGE", "TEE", "VALVE",
    "REDUCER-CONCENTRIC", "REDUCER-ECCENTRIC",
    "CAP", "COUPLING", "OLET", "INSTRUMENT", "UNION", "PLUG",
}
# Se reconocen pero no se dibujan ni se guardan
SKIP_TYPES = {"GASKET", "BOLT", "WELD", "SUPPORT"}
GEOM_KW = {"END-POINT", "CENTRE-POINT", "BRANCH1-POINT"}
# Unidades del archivo (UNITS-CO-ORDS / UNITS-BORE). Lo leído queda siempre en mm y pulgadas, como obra-spools.json.
# Mismas reglas que parse() en src/js/pcf-export.js.
CO_UNITS = {"MM": 1, "INCH": 25.4, "INCHES": 25.4, "IN": 25.4, "M": 1000, "METRE": 1000, "METER": 1000, "METRES": 1000, "METERS": 1000}
DN_INCH = {6: 0.125, 8: 0.25, 10: 0.375, 15: 0.5, 20: 0.75, 25: 1, 32: 1.25, 40: 1.5, 50: 2, 65: 2.5, 80: 3, 90: 3.5, 100: 4,
           125: 5, 150: 6, 200: 8, 250: 10, 300: 12, 350: 14, 400: 16, 450: 18, 500: 20, 600: 24}


def bore_mm(v: float) -> float:
    """Diámetro en mm → pulgada nominal (DN 50 → 2"); si no es un DN de tabla, mm / 25.4."""
    r = round(v)
    if r in DN_INCH and abs(v - r) < 1e-6:
        return DN_INCH[r]
    return round(v / 25.4 * 1e6) / 1e6


def parse_pcf(text: str, default_ref: str = "", default_spec: str = "", skipped: dict = None, warnings: list = None) -> dict:
    """Lee un .pcf y devuelve {ref, spec, comps} con las piezas en el formato de obra-spools.json.

    Si se pasa un dict en `skipped`, ahí se cuentan las piezas que no se pudieron leer: tipos que no
    están en COMP_TYPES (por ejemplo FLANGE-BLIND) y piezas sin geometría. Antes se perdían sin aviso.
    """
    ref = default_ref
    spec = default_spec
    comps = []
    cur = None
    unknown = None
    if skipped is None:
        skipped = {}
    if warnings is None:
        warnings = []
    kc = 1.0
    bore_conv = None   # None = pulgadas

    def pt(nums, k):
        return [v * kc if i < 3 else (bore_conv(v) if bore_conv else v) for i, v in enumerate(nums[:k])]

    def count(key):
        skipped[key] = skipped.get(key, 0) + 1

    def flush():
        nonlocal cur
        if cur and cur["t"] not in SKIP_TYPES:
            # Las OLET no tienen END-POINT: se definen por el punto central (sobre el caño
            # principal) y la derivación (BRANCH1-POINT)
            if cur["e"] or (cur["c"] and cur["b"]):
                comps.append(cur)
            else:
                count(f'{cur["t"]} (sin geometría)')
        cur = None

    for raw in text.splitlines():
        line = raw.rstrip()
        if not line.strip():
            continue
        is_indented = raw[0].isspace()
        parts = line.strip().split()
        kw = parts[0].upper()

        if not is_indented:
            unknown = None
            if kw in ("UNITS-CO-ORDS", "UNITS-BORE"):
                u = parts[1].upper() if len(parts) > 1 else ""
                if kw == "UNITS-CO-ORDS" and u in CO_UNITS:
                    kc = CO_UNITS[u]
                elif kw == "UNITS-BORE" and u in ("INCH", "INCHES", "IN"):
                    bore_conv = None
                elif kw == "UNITS-BORE" and u == "MM":
                    bore_conv = bore_mm
                else:
                    que = "pulgadas" if kw == "UNITS-BORE" else "mm"
                    warnings.append(f"{kw} {parts[1] if len(parts) > 1 else '(vacía)'}: unidad que no se reconoce, se lee como {que}.")
            elif kw == "PIPELINE-REFERENCE":
                flush()
                ref = ref or line.strip()[len(kw):].strip()
            elif kw == "PIPING-SPEC":
                spec = spec or line.strip()[len(kw):].strip()
            elif kw in COMP_TYPES or kw in SKIP_TYPES:
                flush()
                cur = {"t": kw, "e": [], "c": None, "b": None, "desc": "", "skey": "", "spec": spec}
            else:
                flush()
                unknown = kw
        else:
            if kw == "PIPING-SPEC":
                val = line.strip()[len(kw):].strip()
                if cur is not None:
                    cur["spec"] = val
                elif not spec:
                    spec = val
            elif cur is None:
                # Un bloque desconocido con puntos es una pieza que no se reconoce
                # (las líneas de cabecera, como MATERIALS, no tienen puntos)
                if unknown and kw in GEOM_KW:
                    count(unknown)
                    unknown = None
            elif kw == "END-POINT" and len(parts) >= 5:
                cur["e"].append(pt([float(v) for v in parts[1:5]], 4))
            elif kw == "CENTRE-POINT" and len(parts) >= 4:
                cur["c"] = pt([float(v) for v in parts[1:4]], 3)
            elif kw == "BRANCH1-POINT" and len(parts) >= 5:
                cur["b"] = pt([float(v) for v in parts[1:5]], 4)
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
    skipped = {}
    warnings = []
    parsed = parse_pcf(text, default_ref=args.ref or pcf_path.stem, default_spec=args.spec, skipped=skipped, warnings=warnings)

    spools = json.loads(SPOOLS_PATH.read_text(encoding="utf-8"))
    spools[args.key] = parsed
    SPOOLS_PATH.write_text(json.dumps(spools, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"OK · Spool '{args.key}' importado ({len(parsed['comps'])} componentes) -> {SPOOLS_PATH.relative_to(ROOT)}")
    for w in warnings:
        print(f"Aviso · {w}", file=sys.stderr)
    if skipped:
        lista = ", ".join(f"{n} {t}" for t, n in sorted(skipped.items()))
        print(f"Aviso · piezas que no se pudieron leer y quedaron afuera: {lista}", file=sys.stderr)
    print("Ahora corré: python3 scripts/build.py")


if __name__ == "__main__":
    main()
