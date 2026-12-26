"""Makes the screen fonts in src/ui/fonts from the fonts that the web app uses.

Usage: pip install fonttools brotli pillow, run "npm ci" in Client-Web, then: python tools/make_fonts.py
The output is the VLW format of M5GFX: smooth letters, stored as C++ arrays that stay in flash.
"""

import io
import struct
import sys
from pathlib import Path

from fontTools.ttLib import TTFont
from PIL import ImageFont

FIRMWARE = Path(__file__).resolve().parent.parent
PACKAGES = Path(sys.argv[1]) if len(sys.argv) > 1 else FIRMWARE.parent / "Client-Web/node_modules/@fontsource"
ASCII = "".join(chr(c) for c in range(0x20, 0x7F))
# Name, source file, pixels, letters. The large font only has what the screens show in it, to save flash.
FONTS = [
    ("Small", "inter/files/inter-latin-500-normal.woff2", 14, ASCII),
    ("Medium", "inter/files/inter-latin-700-normal.woff2", 17, ASCII),
    ("Large", "space-grotesk/files/space-grotesk-latin-700-normal.woff2", 34, " %-0123456789EOPSTD\u2039\u203a"),
]


def vlw(source: Path, size: int, letters: str) -> bytes:
    ttf = TTFont(source)
    ttf.flavor = None
    data = io.BytesIO()
    ttf.save(data)
    font = ImageFont.truetype(io.BytesIO(data.getvalue()), size)
    table, pixels = b"", b""
    tops, bottoms = [], []
    for letter in sorted(set(letters)):
        left, top, right, bottom = font.getbbox(letter, anchor="ls")
        mask = font.getmask(letter, mode="L")
        width, height = mask.size
        if letter == " ":
            width = height = left = top = 0
        assert (width, height) == (right - left, bottom - top) or letter == " ", letter
        table += struct.pack(">7i", ord(letter), height, width, round(font.getlength(letter)), -top, left, 0)
        pixels += bytes(mask) if letter != " " else b""
        tops.append(-top)
        bottoms.append(bottom if letter != " " else 0)
    ascent, descent = max(tops), max(bottoms)
    return struct.pack(">6i", len(tops), 11, ascent + descent, 0, ascent, descent) + table + pixels


for name, source, size, letters in FONTS:
    data = vlw(PACKAGES / source, size, letters)
    rows = [",".join(str(b) for b in data[i : i + 32]) for i in range(0, len(data), 32)]
    text = (
        f"// Made by tools/make_fonts.py from {source}, {size} px. Do not edit.\n"
        "// SIL Open Font License 1.1, see LICENSE.txt in this folder.\n"
        "#pragma once\n\n#include <cstdint>\n\n"
        f"namespace irb::fontdata {{\n\ninline constexpr uint8_t k{name}[] = {{\n    "
        + ",\n    ".join(rows)
        + "};\n\n}  // namespace irb::fontdata\n"
    )
    (FIRMWARE / f"src/ui/fonts/{name}.h").write_text(text, encoding="utf-8")
    print(name, len(data), "bytes")
