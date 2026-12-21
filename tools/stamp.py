#!/usr/bin/env python3
"""Stamp every local script and stylesheet link with a short hash of its content.

GitHub Pages lets browsers keep .js and .css files for 10 minutes. Without a stamp, a
fresh page can load with an old script and break. With `rubik.js?v=1a2b3c4d`, any change
to the file changes the link, so the browser fetches the new one.

Run it before each commit:  python3 tools/stamp.py
"""
import hashlib
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent.parent
TAG = re.compile(r'(<script src="|<link rel="stylesheet" href=")([^"?#:]+\.(?:js|css))(?:\?v=[0-9a-f]*)?(")')

changed = 0
for page in sorted(ROOT.rglob('*.html')):
    if '.git' in page.parts or '.claude' in page.parts:
        continue
    text = page.read_text(encoding='utf-8')

    def stamp(m):
        f = (page.parent / m.group(2)).resolve()
        if not f.is_file():
            return m.group(0)
        h = hashlib.sha1(f.read_bytes()).hexdigest()[:8]
        return f'{m.group(1)}{m.group(2)}?v={h}{m.group(3)}'

    new = TAG.sub(stamp, text)
    if new != text:
        page.write_text(new, encoding='utf-8')
        changed += 1
        print('stamped', page.relative_to(ROOT))
print(f'{changed} page(s) updated')
