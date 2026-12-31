#!/usr/bin/env python3
"""
Compila la maqueta modular de src/ + vendor/ en un único archivo HTML 100% offline.

Salidas:
  - dist/maqueta-skids-dilucion-offline.html  (archivo único para compartir/usar offline)
  - docs/index.html                           (copia lista para GitHub Pages)

Qué hace además (20/12/2026):
  - Arma scene.js y ui.js juntando, en orden, las partes de src/js/scene/ y src/js/ui/ (00-…, 10-…, …).
    Cada parte empieza con una línea "// @parte …" que se saca al juntar, así la página sale igual que con un
    solo archivo. Las partes no corren sueltas: comparten las variables del archivo completo.
  - Pone sola la versión y la fecha del encabezado, tomadas del último cambio del repositorio (git). Si hay
    cambios sin guardar en src/, usa la fecha de hoy y lo aclara. Sin git, deja las de src/data/model-meta.json.
  - Antes de escribir la página revisa la sintaxis de scene.js y ui.js armados y corre la prueba de ida y vuelta
    de PCF (scripts/test_pcf_export.js). Si algo falla, no escribe nada. Para saltearla: --sin-prueba.
  - Después de escribir la página corre la prueba de la escena 3D (scripts/test_escena.js), que compara cada pieza,
    unión bridada, etiqueta, elemento de avance y renglón de MTO con la foto guardada. Necesita Playwright; si no está,
    solo avisa. Si la escena cambió a propósito: node scripts/test_escena.js --actualizar. También la saltea --sin-prueba.
  - --estricto (lo usa el CI de GitHub): si falta Node.js o Playwright, falla en vez de avisar.
"""
import json
import re
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src"
DATA = SRC / "data"
VENDOR = ROOT / "vendor"
DIST = ROOT / "dist"
DOCS = ROOT / "docs"
PARTE = "// @parte "
TZ_AR = timezone(timedelta(hours=-3))   # America/Buenos_Aires (sin horario de verano)


def read_text(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def read_json(path: Path):
    return json.loads(read_text(path))


def join_parts(name: str) -> tuple:
    """Junta src/js/<name>/*.js en orden de nombre, sacando la primera línea '// @parte …' de cada una.
    Devuelve el código y los tramos [(primera_línea, última_línea, parte, líneas_sacadas)] para ubicar errores."""
    folder = SRC / "js" / name
    parts = sorted(folder.glob("*.js"))
    if not parts:
        raise RuntimeError(f"No hay partes en {folder.relative_to(ROOT)}")
    out, spans, line = [], [], 1
    for p in parts:
        txt = read_text(p)
        rel = p.relative_to(ROOT).as_posix()
        if txt and not txt.endswith("\n"):
            # sin el salto final, la última línea se pegaría a la primera de la parte siguiente
            raise SystemExit(f"ERROR · {rel} no termina con un salto de línea: agregalo y volvé a generar.")
        skipped = 0
        if txt.startswith(PARTE):
            txt = txt.split("\n", 1)[1] if "\n" in txt else ""
            skipped = 1
        n = txt.count("\n")
        if n:
            spans.append((line, line + n - 1, rel, skipped))
        line += n
        out.append(txt)
    return "".join(out), spans


def where(spans: list, line: int) -> str:
    """Línea del archivo armado → 'src/js/…/parte.js:línea'."""
    for first, last, rel, skipped in spans:
        if first <= line <= last:
            return f"{rel}:{line - first + 1 + skipped}"
    return ""


def git(*args: str) -> str:
    r = subprocess.run(["git", "-C", str(ROOT), *args], capture_output=True, text=True, check=True)
    return r.stdout.strip()


def version_from_git(meta: dict) -> dict:
    """Devuelve model-meta con version y fecha del último commit (hora de Argentina)."""
    try:
        sha = git("rev-parse", "--short", "HEAD")
        when = datetime.fromtimestamp(int(git("log", "-1", "--format=%ct")), TZ_AR)
        dirty = bool(git("status", "--porcelain", "--", "src", "vendor"))
    except (OSError, subprocess.CalledProcessError, ValueError):
        print("Aviso · sin git: el encabezado queda con la versión y fecha de model-meta.json", file=sys.stderr)
        return meta
    if dirty:
        when = datetime.now(TZ_AR)
        etiqueta = f"{when:%d-%m} ({sha} + cambios sin guardar)"
    else:
        etiqueta = f"{when:%d-%m} ({sha})"
    meta = dict(meta)
    meta["version"] = etiqueta
    meta["fecha"] = f"{when:%d/%m/%Y}"
    return meta


def node_ok() -> bool:
    return shutil.which("node") is not None


def check_syntax(name: str, code: str, spans: list) -> None:
    with tempfile.NamedTemporaryFile("w", suffix=f"-{name}.js", delete=False, encoding="utf-8") as f:
        f.write(code)
        tmp = f.name
    try:
        r = subprocess.run(["node", "--check", tmp], capture_output=True, text=True)
    finally:
        Path(tmp).unlink(missing_ok=True)
    if r.returncode != 0:
        # node --check dice «/tmp/xxx-ui.js:123»: se traduce a la parte y la línea de src/
        err = r.stderr
        m = re.search(re.escape(tmp) + r":(\d+)", err)
        loc = where(spans, int(m.group(1))) if m else ""
        err = re.sub(re.escape(tmp) + r":(\d+)", lambda x: where(spans, int(x.group(1))) or x.group(0), err)
        msg = f"ERROR · {name}.js armado tiene un error de sintaxis"
        msg += f"\nUbicación exacta: {loc}" if loc else f" (revisá las partes de src/js/{name}/)"
        bad = code.split("\n")[int(m.group(1)) - 1].strip() if m else ""
        if "Unexpected end of input" in err or re.fullmatch(r"[})\](;]+", bad or "x"):
            msg += ("\nOjo: el error cae en un cierre de bloque; casi siempre es una llave, un paréntesis o un corchete"
                    " sin cerrar (o de más) en esa parte o en una anterior del mismo bloque.")
        raise SystemExit(f"{msg}\n{err}")


def run_pcf_test() -> None:
    r = subprocess.run(["node", str(ROOT / "scripts" / "test_pcf_export.js")], capture_output=True, text=True)
    if r.returncode != 0:
        sys.stderr.write(r.stdout + r.stderr)
        raise SystemExit("ERROR · falló la prueba de ida y vuelta de PCF: no se generó la página.")
    c = subprocess.run(["node", str(ROOT / "scripts" / "test_pcf_carga.js")], capture_output=True, text=True)
    if c.returncode != 0:
        raise SystemExit("ERROR · la prueba de cargar PCF no pasa:\n" + c.stderr.strip())
    print(c.stdout.strip())
    last = [l for l in r.stdout.splitlines() if l.strip()]
    print("OK · Prueba PCF: " + (last[-1] if last else "sin salida"))


def run_planos_test() -> None:
    r = subprocess.run(["node", str(ROOT / "scripts" / "test_planos_escena.js")], capture_output=True, text=True)
    if r.stdout.strip():
        print(r.stdout.strip())
    if r.returncode != 0:
        raise SystemExit("ERROR · la prueba de los planos no pasa:\n" + r.stderr.strip())


def run_scene_test(estricto: bool = False) -> None:
    r = subprocess.run(["node", str(ROOT / "scripts" / "test_escena.js")], capture_output=True, text=True)
    if r.returncode == 2 and "Falta Playwright" in r.stderr:
        if estricto:
            raise SystemExit("ERROR · --estricto: no está Playwright, no se pudo correr la prueba de la escena 3D")
        print("Aviso · no está Playwright: no se corrió la prueba de la escena 3D", file=sys.stderr)
        return
    if r.returncode != 0:
        sys.stderr.write(r.stdout + r.stderr)
        raise SystemExit("ERROR · la escena 3D no coincide con la foto guardada (la página ya se escribió). "
                         "Si el cambio es a propósito: node scripts/test_escena.js --actualizar")
    last = [l for l in r.stdout.splitlines() if l.strip()]
    print("OK · Prueba de la escena: " + (last[-1].removeprefix("OK · ") if last else "sin salida"))
    c = subprocess.run(["node", str(ROOT / "scripts" / "test_carga_escena.js")], capture_output=True, text=True)
    if c.returncode != 0:
        raise SystemExit("ERROR · cargar cañerías en la página no pasa (la página ya se escribió):\n" + (c.stdout + c.stderr).strip())
    print(c.stdout.strip())


def build(con_prueba: bool = True, estricto: bool = False) -> None:
    template = read_text(SRC / "template.html")
    styles = read_text(SRC / "styles.css")
    three_bundle = read_text(VENDOR / "three-bundle.js")
    scene_js, scene_spans = join_parts("scene")
    ui_js, ui_spans = join_parts("ui")
    pcf_js = read_text(SRC / "js" / "pcf-export.js")
    carga_js = read_text(SRC / "js" / "pcf-carga.js")
    planos_js = read_text(SRC / "js" / "planos-escena.js")
    motor_js = read_text(VENDOR / "planos-motor.js")

    if con_prueba:
        if node_ok():
            check_syntax("scene", scene_js, scene_spans)
            check_syntax("ui", ui_js, ui_spans)
            run_pcf_test()
            run_planos_test()
        elif estricto:
            raise SystemExit("ERROR · --estricto: no está Node.js, no se pudo revisar la sintaxis ni correr las pruebas")
        else:
            print("Aviso · no está Node.js: no se pudo revisar la sintaxis ni correr la prueba PCF", file=sys.stderr)

    meta = version_from_git(read_json(DATA / "model-meta.json"))
    data_payload = {
        "MODEL_META": meta,
        "OBRA_CFG": read_json(DATA / "obra-cfg.json"),
        "PCF_SK": read_json(DATA / "pcf-skids.json"),
        "OBRA_SPOOLS": read_json(DATA / "obra-spools.json"),
        "AV_DEFAULT": read_json(DATA / "avance-default.json"),
        "PCF_SKEY": read_json(DATA / "pcf-skey.json"),
        "PCF_CARGADOS": read_json(DATA / "pcf-cargados.json"),
    }
    data_js = (
        "window.__MAQUETA_DATA__ = "
        + json.dumps(data_payload, ensure_ascii=False, separators=(",", ":"))
        + ";"
    )
    # Mismo texto que pone scene.js al abrir (se ve también antes de que cargue el 3D)
    subtitulo = f"{meta['planta']} · Maqueta 3D versión {meta['version']} · {meta['estadoObra']} · {meta['responsable']}"

    out = template
    replacements = {
        "<!--__SUBTITULO__-->": subtitulo,
        "/*__STYLES__*/": styles,
        "/*__THREE_BUNDLE__*/": three_bundle,
        "/*__MAQUETA_DATA__*/": data_js,
        "/*__PCF_EXPORT_JS__*/": pcf_js,
        "/*__PCF_CARGA_JS__*/": carga_js,
        "/*__PLANOS_ESCENA_JS__*/": planos_js,
        "/*__PLANOS_MOTOR_JS__*/": motor_js,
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
    print(f"OK · Versión del encabezado: {meta['version']} · {meta['fecha']}")
    print(f"OK · Generado {out_dist.relative_to(ROOT)} ({kb:.1f} KB)")
    print(f"OK · Copiado  {out_docs.relative_to(ROOT)} (GitHub Pages)")

    if con_prueba and node_ok():
        run_scene_test(estricto)


if __name__ == "__main__":
    # --estricto (lo usa el CI): si falta Node.js o Playwright es un error, no un aviso
    build(con_prueba="--sin-prueba" not in sys.argv[1:], estricto="--estricto" in sys.argv[1:])
