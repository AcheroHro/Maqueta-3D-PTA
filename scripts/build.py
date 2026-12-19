#!/usr/bin/env python3
"""
Compila la maqueta modular de src/ + vendor/ en un único archivo HTML 100% offline.

Salidas:
  - dist/maqueta-skids-dilucion-offline.html  (archivo único para compartir/usar offline)
  - docs/index.html                           (copia lista para GitHub Pages)
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src"
DATA = SRC / "data"
VENDOR = ROOT / "vendor"
DIST = ROOT / "dist"
DOCS = ROOT / "docs"


def read_text(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def read_json(path: Path):
    return json.loads(read_text(path))


def build() -> None:
    template = read_text(SRC / "template.html")
    styles = read_text(SRC / "styles.css")
    three_bundle = read_text(VENDOR / "three-bundle.js")
    scene_js = read_text(SRC / "js" / "scene.js")
    ui_js = read_text(SRC / "js" / "ui.js")
    pcf_js = read_text(SRC / "js" / "pcf-export.js")

    data_payload = {
        "MODEL_META": read_json(DATA / "model-meta.json"),
        "OBRA_CFG": read_json(DATA / "obra-cfg.json"),
        "PCF_SK": read_json(DATA / "pcf-skids.json"),
        "OBRA_SPOOLS": read_json(DATA / "obra-spools.json"),
        "AV_DEFAULT": read_json(DATA / "avance-default.json"),
        "PCF_SKEY": read_json(DATA / "pcf-skey.json"),
    }
    data_js = (
        "window.__MAQUETA_DATA__ = "
        + json.dumps(data_payload, ensure_ascii=False, separators=(",", ":"))
        + ";"
    )

    out = template
    replacements = {
        "/*__STYLES__*/": styles,
        "/*__THREE_BUNDLE__*/": three_bundle,
        "/*__MAQUETA_DATA__*/": data_js,
        "/*__PCF_EXPORT_JS__*/": pcf_js,
        "/*__SCENE_JS__*/": scene_js,
        "/*__UI_JS__*/": ui_js,
    }
    for marker, content in replacements.items():
        if marker not in out:
            raise RuntimeError(f"Falta marcador {marker} en src/template.html")
        out = out.replace(marker, content, 1)

    DIST.mkdir(parents=True, exist_ok=True)
    DOCS.mkdir(parents=True, exist_ok=True)

    out_dist = DIST / "maqueta-skids-dilucion-offline.html"
    out_docs = DOCS / "index.html"
    out_dist.write_text(out, encoding="utf-8")
    out_docs.write_text(out, encoding="utf-8")

    kb = out_dist.stat().st_size / 1024
    print(f"OK · Generado {out_dist.relative_to(ROOT)} ({kb:.1f} KB)")
    print(f"OK · Copiado  {out_docs.relative_to(ROOT)} (GitHub Pages)")


if __name__ == "__main__":
    build()
