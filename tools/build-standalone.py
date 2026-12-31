#!/usr/bin/env python3
"""Bundle index.html + CSS + fonts + Bliss wallpaper + JS into one portable HTML file."""
from __future__ import annotations

import base64
import mimetypes
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "dist" / "zhuanmaqi-xp.html"


def data_uri(path: Path) -> str:
    mime = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
    if path.suffix == ".woff2":
        mime = "font/woff2"
    return f"data:{mime};base64,{base64.b64encode(path.read_bytes()).decode('ascii')}"


def read(path: str) -> str:
    return (ROOT / path).read_text(encoding="utf-8")


def main() -> None:
    html = read("index.html")
    fonts_css = read("assets/fonts/fonts.css")
    xp_css = read("xp.css")
    gbk_js = read("gbk.js")
    smart_js = read("smartfix.js")
    app_js = read("app.js")
    bliss = data_uri(ROOT / "assets/bliss.jpg")

    # 1) CSS: inline fonts.css + xp.css
    links = (
        '  <link rel="stylesheet" href="assets/fonts/fonts.css">\n'
        '  <link rel="stylesheet" href="xp.css">'
    )
    if links not in html:
        raise SystemExit("Could not find stylesheet links in index.html")
    styles = (
        "  <style>\n/* ---- fonts (Fusion Pixel, OFL-1.1) ---- */\n"
        + fonts_css
        + "\n/* ---- app styles ---- */\n"
        + xp_css
        + "\n  </style>"
    )
    html = html.replace(links, styles)

    # 2) Wallpaper image -> data URI
    old_img = 'src="assets/bliss.jpg"'
    if old_img not in html:
        raise SystemExit("Could not find wallpaper image in index.html")
    html = html.replace(old_img, f'src="{bliss}"')

    # 3) Scripts -> inline tags (placeholder first, so leftover check ignores JS comments)
    scripts = (
        '  <script src="gbk.js"></script>\n'
        '  <script src="smartfix.js"></script>\n'
        '  <script src="app.js"></script>'
    )
    if scripts not in html:
        raise SystemExit("Could not find script tags in index.html")
    marker = "  <!--INLINE_SCRIPTS-->"
    html = html.replace(scripts, marker)

    # 4) Any remaining local asset references outside the JS payload?
    leftovers = re.findall(r'(?:src|href)="(?!data:|#|https?:|mailto:)([^"]+)"', html)
    if leftovers:
        raise SystemExit(f"Unresolved local references: {leftovers}")

    # 5) Inject scripts
    gbk_js = gbk_js.replace("</script", "<\\/script")
    smart_js = smart_js.replace("</script", "<\\/script")
    app_js = app_js.replace("</script", "<\\/script")
    inline = (
        "  <script>\n/* ---- gbk codec ---- */\n"
        + gbk_js
        + "\n  </script>\n  <script>\n/* ---- smartfix (3,755-char smart guess) ---- */\n"
        + smart_js
        + "\n  </script>\n  <script>\n/* ---- app ---- */\n"
        + app_js
        + "\n  </script>"
    )
    html = html.replace(marker, inline)

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(html, encoding="utf-8")
    print(f"Wrote {OUT} ({OUT.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
