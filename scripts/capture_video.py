#!/usr/bin/env python3
"""
capture_video.py — Captura de video 60 fps reales (MP4 H.264) de la Maqueta 3D PTA.

Usa reloj virtual frame a frame (Playwright + FFmpeg) para eliminar tirones incluso en
escenas pesadas. También permite armar comparativas lado a lado o apiladas de dos videos
(por ejemplo, avance de obra de dos fechas distintas).

Requisitos:
  pip install playwright
  python3 -m playwright install chromium
  ffmpeg en PATH (Ubuntu/Debian: sudo apt-get install ffmpeg)

Ejemplos:
  # Prueba rápida (8 fps, 10 s)
  python3 scripts/capture_video.py --preset showcase --seconds 10 --fps 8 --out /tmp/preview.mp4

  # Video final 1080p 60 fps (showcase: órbita + Rayos X + despiece + plano de corte)
  python3 scripts/capture_video.py --preset showcase --seconds 14 --fps 60 --size 1920x1080 --out showcase_60fps.mp4

  # Recorrido de flujos P&ID animados a 60 fps
  python3 scripts/capture_video.py --preset flows --seconds 10 --fps 60 --out flujos_pid_60fps.mp4

  # Comparativa lado a lado (antes vs. después)
  python3 scripts/capture_video.py --compare sem1.mp4 sem2.mp4 --labels "Obra 12/12" "Obra 18/12" --out comparativa.mp4
"""

import argparse
import functools
import http.server
import math
import os
import shutil
import socketserver
import subprocess
import sys
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_SITE_DIR = ROOT / "docs"

VIRTUAL_CLOCK_JS = r"""
(() => {
  let vTime = 0;
  let rafId = 0;
  const rafQueue = new Map();
  const realPerfNow = performance.now.bind(performance);
  const realDateNow = Date.now.bind(Date);
  const baseEpoch = realDateNow();

  Object.defineProperty(performance, 'now', { value: () => vTime, configurable: true });
  Date.now = () => Math.floor(baseEpoch + vTime);

  window.requestAnimationFrame = (cb) => {
    const id = ++rafId;
    rafQueue.set(id, cb);
    return id;
  };
  window.cancelAnimationFrame = (id) => { rafQueue.delete(id); };

  window.__advanceClock = (dtMs) => {
    vTime += dtMs;
    const cbs = Array.from(rafQueue.values());
    rafQueue.clear();
    for (const cb of cbs) {
      try { cb(vTime); } catch (e) {}
    }
    if (window.__maquetaView && window.__maquetaView.renderNow) {
      window.__maquetaView.renderNow(dtMs / 1000);
    }
  };
})();
"""


class RangeHTTPRequestHandler(http.server.SimpleHTTPRequestHandler):
    """Servidor estático con soporte HTTP Range y sin ruido en stdout."""

    def log_message(self, format, *args):
        return

    def send_head(self):
        range_hdr = self.headers.get("Range")
        if not range_hdr:
            return super().send_head()
        path = self.translate_path(self.path)
        if not os.path.isfile(path):
            return super().send_head()
        size = os.path.getsize(path)
        try:
            units, rng = range_hdr.split("=", 1)
            if units.strip() != "bytes":
                return super().send_head()
            s_str, e_str = rng.split("-", 1)
            start = int(s_str) if s_str else 0
            end = int(e_str) if e_str else size - 1
            end = min(end, size - 1)
            if start > end or start >= size:
                self.send_error(416, "Requested Range Not Satisfiable")
                return None
        except Exception:
            return super().send_head()
        f = open(path, "rb")
        f.seek(start)
        self.send_response(206)
        self.send_header("Content-type", self.guess_type(path))
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.send_header("Content-Length", str(end - start + 1))
        self.end_headers()
        self._range_remaining = end - start + 1
        return f

    def copyfile(self, source, outputfile):
        rem = getattr(self, "_range_remaining", None)
        if rem is None:
            return super().copyfile(source, outputfile)
        buf = 64 * 1024
        while rem > 0:
            chunk = source.read(min(buf, rem))
            if not chunk:
                break
            outputfile.write(chunk)
            rem -= len(chunk)
        self._range_remaining = None


def start_local_server(directory: Path):
    handler = functools.partial(RangeHTTPRequestHandler, directory=str(directory))
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    return httpd, port


def smoothstep(edge0: float, edge1: float, x: float) -> float:
    if edge1 == edge0:
        return 1.0 if x >= edge1 else 0.0
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


def preset_state(preset: str, u: float) -> dict:
    """Devuelve el estado de cámara/efectos para la fracción de tiempo u ∈ [0, 1]."""
    tgt = [3.5, 1.15, 4.0]
    if preset == "orbit":
        ang = -0.75 + u * math.tau
        return {"angle": ang, "radius": 9.8, "height": 5.2, "target": tgt, "xray": False, "explode": 0.0, "cut": ["none", 0.5, 1]}

    if preset == "flows":
        ang = -0.9 + u * math.pi * 1.4
        r = 8.6 - 1.2 * math.sin(u * math.pi)
        h = 4.5 - 0.8 * math.sin(u * math.pi)
        return {"angle": ang, "radius": r, "height": h, "target": [3.5, 1.35, 3.8], "flow": "all", "xray": False, "explode": 0.0, "cut": ["none", 0.5, 1]}

    if preset == "avance":
        ang = -0.8 + u * math.pi * 1.6
        mode = "obra" if u < 0.33 else ("av" if u < 0.67 else "ab")
        return {"angle": ang, "radius": 9.6, "height": 5.3, "target": tgt, "mode": mode, "xray": False, "explode": 0.0, "cut": ["none", 0.5, 1]}

    # Default: "showcase" (órbita -> Rayos X -> vista explosionada -> plano de corte Z)
    ang = -0.85 + u * math.pi * 1.85
    radius = 9.8 + 1.4 * smoothstep(0.32, 0.50, u) - 1.4 * smoothstep(0.68, 0.82, u)
    height = 5.2 + 0.9 * smoothstep(0.32, 0.50, u) - 0.7 * smoothstep(0.68, 0.82, u)
    xray = 0.18 <= u < 0.36
    if u < 0.36:
        explode = 0.0
    elif u < 0.54:
        explode = smoothstep(0.36, 0.52, u)
    elif u < 0.72:
        explode = 1.0 - smoothstep(0.56, 0.72, u)
    else:
        explode = 0.0

    if u >= 0.74:
        cut_u = smoothstep(0.74, 0.98, u)
        cut = ["z", 0.88 - cut_u * 0.68, 1]
    else:
        cut = ["none", 0.5, 1]

    return {
        "angle": ang,
        "radius": radius,
        "height": height,
        "target": tgt,
        "xray": xray,
        "explode": explode,
        "cut": cut,
    }


def run_compare(video_a: str, video_b: str, out_path: str, labels: list[str], layout: str):
    if not shutil.which("ffmpeg"):
        sys.exit("Error: ffmpeg no encontrado en PATH. Instalalo con: sudo apt-get install -y ffmpeg")
    lbl_a = labels[0] if len(labels) > 0 else "Antes"
    lbl_b = labels[1] if len(labels) > 1 else "Después"
    stack = "vstack=inputs=2" if layout == "stack" else "hstack=inputs=2"
    filt = (
        f"[0:v]drawbox=x=16:y=16:w=280:h=42:color=black@0.65:t=fill,"
        f"drawtext=text='{lbl_a}':x=30:y=26:fontsize=24:fontcolor=white[v0];"
        f"[1:v]drawbox=x=16:y=16:w=280:h=42:color=black@0.65:t=fill,"
        f"drawtext=text='{lbl_b}':x=30:y=26:fontsize=24:fontcolor=white[v1];"
        f"[v0][v1]{stack}[v]"
    )
    cmd = [
        "ffmpeg", "-y", "-i", video_a, "-i", video_b,
        "-filter_complex", filt, "-map", "[v]",
        "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p",
        "-movflags", "+faststart", out_path,
    ]
    subprocess.run(cmd, check=True)
    print(f"OK · Comparativa generada: {out_path}")


def record_video(args):
    if not shutil.which("ffmpeg"):
        sys.exit("Error: ffmpeg no encontrado en PATH. Instalalo con: sudo apt-get install -y ffmpeg")
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        sys.exit("Error: playwright no está instalado. Instalalo con: pip install playwright && python3 -m playwright install chromium")

    w_str, h_str = args.size.lower().split("x")
    width, height = int(w_str), int(h_str)
    total_frames = max(1, int(round(args.seconds * args.fps)))
    dt_ms = 1000.0 / args.fps

    httpd = None
    url = args.url
    if not url:
        site_dir = Path(args.site_dir)
        if not (site_dir / "index.html").exists():
            sys.exit(f"Error: no se encontró {site_dir / 'index.html'}. Corré primero: python3 scripts/build.py")
        httpd, port = start_local_server(site_dir)
        url = f"http://127.0.0.1:{port}/index.html"

    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)

    ffmpeg_cmd = [
        "ffmpeg", "-y",
        "-f", "image2pipe", "-vcodec", "png", "-r", str(args.fps), "-i", "-",
        "-c:v", "libx264", "-crf", str(args.crf), "-pix_fmt", "yuv420p",
        "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
        "-movflags", "+faststart", "-an",
        str(out_path),
    ]

    print(f"Grabando {url} -> {out_path} ({width}x{height} @ {args.fps} fps, {total_frames} frames, preset={args.preset})...")
    ff = subprocess.Popen(ffmpeg_cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(
                headless=True,
                args=[
                    "--use-gl=angle",
                    "--use-angle=swiftshader",
                    "--enable-webgl",
                    "--ignore-gpu-blocklist",
                ],
            )
            context = browser.new_context(
                viewport={"width": width, "height": height},
                device_scale_factor=args.dpr,
            )
            page = context.new_page()
            page.add_init_script(VIRTUAL_CLOCK_JS)
            page.goto(url, wait_until="domcontentloaded", timeout=30000)
            page.wait_for_function("() => window.__ready === true && !!window.__maquetaView", timeout=30000)

            if args.clean:
                page.evaluate("() => window.__maquetaView.setHudVisible(false)")
            if args.dark:
                page.evaluate("() => window.__maquetaView.setTheme(true)")
            if args.preset == "flows":
                page.evaluate("() => window.__maquetaView.setFlow('all')")

            # Warmup de 2 frames para compilar shaders PBR
            page.evaluate("() => { window.__advanceClock(16.67); window.__advanceClock(16.67); }")

            last_mode = None
            for i in range(total_frames):
                u = i / max(1, total_frames - 1)
                st = preset_state(args.preset, u)
                if "mode" in st and st["mode"] != last_mode:
                    last_mode = st["mode"]
                    page.evaluate("(m) => window.__maquetaView.setColorMode(m)", last_mode)
                page.evaluate(
                    """([st, dtMs]) => {
                      const v = window.__maquetaView;
                      v.orbit(st.angle, st.radius, st.height, st.target);
                      v.setXray(!!st.xray);
                      v.setExplode(st.explode || 0);
                      v.setSection(st.cut[0], st.cut[1], st.cut[2], true);
                      window.__advanceClock(dtMs);
                    }""",
                    [st, dt_ms],
                )
                png_bytes = page.screenshot(type="png")
                ff.stdin.write(png_bytes)
                if (i + 1) % max(1, total_frames // 10) == 0 or i == total_frames - 1:
                    print(f"  progreso: {i + 1}/{total_frames} frames ({round(100 * (i + 1) / total_frames)} %)", flush=True)

            browser.close()
    finally:
        if ff.stdin:
            ff.stdin.close()
        stderr_out = ff.stderr.read().decode("utf-8", errors="replace") if ff.stderr else ""
        ret = ff.wait()
        if httpd:
            httpd.shutdown()
        if ret != 0:
            print(stderr_out, file=sys.stderr)
            sys.exit(f"Error: ffmpeg terminó con código {ret}")

    size_mb = out_path.stat().st_size / (1024 * 1024)
    print(f"OK · Video generado: {out_path} ({size_mb:.2f} MB)")


def main():
    ap = argparse.ArgumentParser(description="Captura 60 fps reales (reloj virtual) de Maqueta 3D PTA.")
    ap.add_argument("--preset", choices=["showcase", "orbit", "flows", "avance"], default="showcase", help="Coreografía predefinida")
    ap.add_argument("--seconds", type=float, default=12.0, help="Duración en segundos")
    ap.add_argument("--fps", type=int, default=60, help="Cuadros por segundo (ej. 8 para preview, 60 para final)")
    ap.add_argument("--size", default="1280x720", help="Resolución CSS WxH (ej. 1280x720 o 1920x1080)")
    ap.add_argument("--dpr", type=float, default=1.0, help="Device pixel ratio")
    ap.add_argument("--crf", type=int, default=16, help="Calidad H.264 CRF (menor = mejor calidad)")
    ap.add_argument("--dark", action="store_true", help="Grabar en tema oscuro")
    ap.add_argument("--with-hud", dest="clean", action="store_false", help="Mantener barra superior y paneles visibles")
    ap.add_argument("--url", default=None, help="URL personalizada (si se omite, sirve docs/index.html localmente)")
    ap.add_argument("--site-dir", default=str(DEFAULT_SITE_DIR), help="Carpeta con index.html")
    ap.add_argument("--out", default="maqueta_60fps.mp4", help="Archivo MP4 de salida")
    ap.add_argument("--compare", nargs=2, metavar=("VIDEO_A", "VIDEO_B"), help="Combinar dos videos en comparativa")
    ap.add_argument("--labels", nargs=2, default=["Antes", "Después"], help="Etiquetas para --compare")
    ap.add_argument("--layout", choices=["side", "stack"], default="side", help="Disposición de --compare")
    args = ap.parse_args()

    if args.compare:
        run_compare(args.compare[0], args.compare[1], args.out, args.labels, args.layout)
    else:
        record_video(args)


if __name__ == "__main__":
    main()
