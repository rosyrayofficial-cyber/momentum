#!/usr/bin/env python3
"""Start a new release:  python3 tools/version.py 27

Every code and style file is asked for by release number (ui.js?v=27). An iPhone keeps these files
in memory by address; without the number it can put an old file into a new page, which then shows
nothing at all."""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def edit(path, pattern, replacement):
    text = path.read_text(encoding='utf-8')
    path.write_text(re.sub(pattern, replacement, text), encoding='utf-8')


def release(number):
    edit(ROOT / 'sw.js', r"momentum-\d+'", f"momentum-{number}'")
    edit(ROOT / 'js' / 'version.js', r'VERSION = \d+', f'VERSION = {number}')
    for file in (ROOT / 'js').glob('*.js'):
        edit(file, r"(\bfrom\s+|\bimport\s+|\bimport\()'(\./[\w-]+\.js)(\?v=\d+)?'", rf"\1'\2?v={number}'")
    edit(ROOT / 'index.html', r'\b(href|src)="((?:js|css)/[\w-]+\.(?:js|css))(\?v=\d+)?"', rf'\1="\2?v={number}"')


if __name__ == '__main__':
    if len(sys.argv) != 2 or not sys.argv[1].isdigit():
        sys.exit(__doc__)
    release(int(sys.argv[1]))
