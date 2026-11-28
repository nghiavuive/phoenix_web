"""Tạo index.html hoàn chỉnh: bundle toàn bộ JS (kể cả Three.js) vào 1 file, nhúng thẳng vào trang.
Kết quả: chỉ 1 request HTTP duy nhất thay vì 49+ file riêng → load nhanh hơn nhiều.

    python build.py
"""
import subprocess, sys, urllib.request, json
from pathlib import Path

here = Path(__file__).parent

# ── 1. Tải Three.js về local nếu chưa có ──────────────────────────────────────
THREE_URL = "https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"
THREE_LOCAL = here / "js" / "_three.js"
if not THREE_LOCAL.exists():
    print("Đang tải Three.js về local...", end=" ", flush=True)
    urllib.request.urlretrieve(THREE_URL, THREE_LOCAL)
    print("xong.")

# ── 2. Bundle toàn bộ js/ thành 1 file (esbuild) ─────────────────────────────
bundle = here / "js" / "_bundle.js"
esbuild = here / "node_modules" / "@esbuild" / "win32-x64" / "esbuild.exe"
result = subprocess.run(
    [str(esbuild), "js/main.js",
     "--bundle", "--minify", "--format=iife",
     f"--outfile={bundle}",
     "--platform=browser",
     "--external:THREE",          # Three.js được nhúng riêng (biến toàn cục)
     "--charset=utf8",
     "--log-level=warning"],
    cwd=here, capture_output=True
)
stderr_txt = result.stderr.decode("utf-8", errors="replace") if result.stderr else ""
if result.returncode != 0:
    print("Lỗi bundle:", stderr_txt); sys.exit(1)
if stderr_txt:
    print(stderr_txt, end="")
print(f"Bundle JS: {bundle.stat().st_size // 1024} KB")

# ── 3. Nhúng tất cả vào index.html ────────────────────────────────────────────
page = (here / "page.html").read_text(encoding="utf-8")

# Bỏ thẻ script cũ, thay bằng inline
page = page.replace(
    '<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>',
    ""
).replace(
    '<script type="module" src="js/main.js"></script>',
    ""
)

head, _, body = page.partition("</style>")
three_code = THREE_LOCAL.read_text(encoding="utf-8")
bundle_code = bundle.read_text(encoding="utf-8")

doc = f"""<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no">
<meta name="theme-color" content="#0b1220">
<style>body{{margin:0}}[hidden]{{display:none!important}}</style>
{head.strip()}
</style>
</head>
<body>
{body.strip()}
<script>{three_code}</script>
<script>{bundle_code}</script>
</body>
</html>
"""
(here / "index.html").write_text(doc, encoding="utf-8")
sz = (here / "index.html").stat().st_size // 1024
print(f"Đã tạo index.html ({sz} KB) — chỉ 1 request duy nhất khi load game")
