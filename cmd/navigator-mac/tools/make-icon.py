#!/usr/bin/env python3
"""Build assets/Navigator.icns from the original Netscape artwork.

Small sizes are the pixels from the 7.02 application icon. Large sizes use the
globe from its about: page logo, since the 2003 icon stops at 48 pixels. Both
sit on a full tile because current macOS puts irregular icons on a grey plate.
"""
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw

ASSETS = Path(__file__).resolve().parents[1] / "assets"


def globe():
    """The globe alone, cut out of the logo above the word Netscape."""
    logo = Image.open(ASSETS / "modern" / "logo.gif").convert("RGBA")
    alpha = logo.getchannel("A")
    rows = [alpha.crop((0, y, logo.width, y + 1)).getbbox() is not None for y in range(logo.height)]
    top = rows.index(True)
    art = logo.crop((0, top, logo.width, rows.index(False, top)))
    art = art.crop(art.getbbox())
    # GIF edges are all or nothing; trim to a smooth circle just inside them.
    art = art.resize((art.width * 8, art.height * 8), Image.LANCZOS)
    mask = Image.new("L", art.size, 0)
    ImageDraw.Draw(mask).ellipse((12, 12, art.width - 13, art.height - 13), fill=255)
    art.putalpha(mask)
    return art


def tile(size):
    scale = 4 if size < 512 else 2
    n = size * scale
    edge, radius = round(n * 100 / 1024), round(n * 185 / 1024)
    shade = Image.new("RGBA", (1, n))
    for y in range(n):
        t = y / n
        shade.putpixel((0, y), tuple(round(a + (b - a) * t) for a, b in zip((233, 239, 245), (139, 154, 173))) + (255,))
    mask = Image.new("L", (n, n), 0)
    ImageDraw.Draw(mask).rounded_rectangle((edge, edge, n - edge - 1, n - edge - 1), radius, fill=255)
    out = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    out.paste(shade.resize((n, n)), (0, 0), mask)
    return out.resize((size, size), Image.LANCZOS)


def icon(size):
    out = tile(size)
    if size <= 32:
        art = Image.open(ASSETS / "modern" / "netscape-7.02.icns")
        art.size = (32, 32)
        art = art.convert("RGBA")
    else:
        art = globe()
    span = round(size * (0.66 if size > 32 else 0.74))
    art = art.resize((span, round(span * art.height / art.width)), Image.LANCZOS)
    out.alpha_composite(art, ((size - art.width) // 2, (size - art.height) // 2))
    return out


with tempfile.TemporaryDirectory() as temp:
    folder = Path(temp) / "Navigator.iconset"
    folder.mkdir()
    for points in (16, 32, 128, 256, 512):
        icon(points).save(folder / f"icon_{points}x{points}.png")
        icon(points * 2).save(folder / f"icon_{points}x{points}@2x.png")
    subprocess.run(["iconutil", "-c", "icns", folder, "-o", ASSETS / "Navigator.icns"], check=True)
