#!/usr/bin/env python3
"""Build the shipped single-file frontend.

Sources:
  src/index.template.html  shell + all markup
  src/styles.css           styles
  src/app.js               CSS/JS, no build step
Output:
  static/index.html        one HTML file (CSS and JS inlined)
"""

from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent
TEMPLATE = ROOT / "src" / "index.template.html"
STYLES = ROOT / "src" / "styles.css"
APP = ROOT / "src" / "app.js"
OUT = ROOT / "static" / "index.html"

html = TEMPLATE.read_text(encoding="utf-8")
styles = STYLES.read_text(encoding="utf-8")
app = APP.read_text(encoding="utf-8")

if "</style>" in styles.lower():
    raise SystemExit("styles.css must not contain a closing style tag")
if "</script>" in app.lower():
    raise SystemExit("app.js must not contain a literal closing script tag")
if "\ufffd" in html + styles + app:
    raise SystemExit("source contains U+FFFD replacement chars; encoding was damaged")

html = html.replace("/* STYLES */", styles, 1)
html = html.replace("/* APP_SCRIPT */", app, 1)
if "/* STYLES */" in html or "/* APP_SCRIPT */" in html:
    raise SystemExit("template markers were not replaced")

OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(html, encoding="utf-8")
print(f"Inlined {len(styles):,} chars CSS + {len(app):,} chars JS")
print(f"Wrote {OUT} ({len(html.encode('utf-8')):,} bytes)")
