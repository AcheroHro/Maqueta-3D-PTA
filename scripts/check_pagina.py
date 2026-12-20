#!/usr/bin/env python3
"""
Controla que la página guardada en el repositorio (dist/ y docs/) sea la que sale de src/.

Uso (lo corre el CI de GitHub; también sirve a mano):
  cp dist/maqueta-skids-dilucion-offline.html /tmp/antes.html
  python3 scripts/build.py
  python3 scripts/check_pagina.py /tmp/antes.html

Compara la página guardada antes del build con la recién generada, sin mirar la versión y la fecha del
encabezado (salen del último commit y cambian solas). También controla que dist/ y docs/ sean iguales.
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist" / "maqueta-skids-dilucion-offline.html"
DOCS = ROOT / "docs" / "index.html"

VARIABLES = [
    (re.compile(r'"version":"[^"]*"'), '"version":"*"'),
    (re.compile(r'"fecha":"[^"]*"'), '"fecha":"*"'),
    (re.compile(r"Maqueta 3D versión [^·<]*·"), "Maqueta 3D versión * ·"),
]


def normal(text: str) -> str:
    for rx, rep in VARIABLES:
        text = rx.sub(rep, text)
    return text


def primera_diferencia(a: str, b: str) -> str:
    la, lb = a.splitlines(), b.splitlines()
    for i, (x, y) in enumerate(zip(la, lb)):
        if x != y:
            k = next((j for j in range(min(len(x), len(y))) if x[j] != y[j]), min(len(x), len(y)))
            return f"línea {i + 1}, columna {k + 1}:\n  guardada: …{x[max(0, k - 60):k + 60]}…\n  generada: …{y[max(0, k - 60):k + 60]}…"
    return f"largo distinto ({len(la)} líneas guardadas, {len(lb)} generadas)"


def main() -> None:
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    antes = Path(sys.argv[1]).read_text(encoding="utf-8")
    ahora = DIST.read_text(encoding="utf-8")
    if DOCS.read_text(encoding="utf-8") != ahora:
        raise SystemExit("ERROR · docs/index.html y dist/ no son iguales")
    a, b = normal(antes), normal(ahora)
    if a != b:
        raise SystemExit("ERROR · la página guardada no es la que sale de src/: corré python3 scripts/build.py y "
                         "guardá dist/ y docs/ en el commit.\nPrimera diferencia en " + primera_diferencia(a, b))
    print("OK · La página guardada es la que sale de src/ (sin contar versión y fecha del encabezado)")


if __name__ == "__main__":
    main()
