#!/usr/bin/env python3
# Crop Netscape 4.7 chrome from the reference window and the original
# Communicator icon. Only assets the Mac frontend actually ships are written.
from pathlib import Path
from PIL import Image, ImageEnhance, ImageOps

ROOT = Path(__file__).resolve().parents[3]
HERE = Path(__file__).resolve().parents[1]
WIN = ROOT / "cmd" / "winfe" / "res"
OUT = HERE / "assets"
REF = HERE / "ref" / "ns47-window.png"
SKIN_W = 1096
SKIN_H = 1020

# Icon boxes on the 4.7 reference window.
NS4_TOOLS = {
    "back": (80, 94, 124, 142),
    "forward": (192, 94, 236, 142),
    "reload": (300, 94, 350, 142),
    "home": (410, 94, 462, 142),
    "search": (522, 94, 574, 142),
    "print": (748, 94, 798, 142),
    "unlock": (864, 94, 908, 142),
    "stop": (974, 94, 1014, 142),
}

# left_end, fill_end: left | fill | right. Fill columns are flat so they can grow.
SLICES = {
    "title": (400, 900),
    "menu": (468, 1085),
    "nav": (924, 975),
    "location": (750, 1023),
    "personal": (1040, 1084),
    "status": (478, 658),
}

STRIPS = {
    "title": (0, 0, SKIN_W, 45),
    "menu": (0, 45, SKIN_W, 84),
    "nav": (0, 84, SKIN_W, 174),
    "location": (0, 174, SKIN_W, 220),
    "personal": (0, 220, SKIN_W, 267),
    "status": (0, 978, SKIN_W, 1020),
}

# Toolbar label band on the nav skin. Forward/Stop are disabled in the idle shot.
LABEL_BUTTONS = {
    "back": (68, 64),
    "forward": (176, 72),
    "reload": (286, 78),
    "home": (398, 74),
    "search": (508, 80),
    "netscape": (612, 96),
    "print": (736, 74),
    "security": (842, 90),
    "stop": (958, 52),
}
LABEL_Y0 = 50
LABEL_Y1 = 78


def save(im, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    im.save(path)


def scale_nn(im, factor):
    return im.resize((im.size[0] * factor, im.size[1] * factor), Image.NEAREST)


def magenta_to_alpha(im):
    im = im.convert("RGBA")
    pix = im.load()
    w, h = im.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = pix[x, y]
            if r > 250 and g < 5 and b > 250:
                pix[x, y] = (0, 0, 0, 0)
    return im


def gray_icon(im):
    rgba = im.convert("RGBA")
    gray = ImageOps.grayscale(rgba).convert("RGBA")
    gray.putalpha(rgba.getchannel("A"))
    return ImageEnhance.Brightness(gray).enhance(1.05)


def paste_on_gray(im, size):
    canvas = Image.new("RGBA", size, (192, 192, 192, 255))
    fitted = im.convert("RGBA")
    fitted.thumbnail(size, Image.NEAREST)
    x = (size[0] - fitted.size[0]) // 2
    y = (size[1] - fitted.size[1]) // 2
    canvas.paste(fitted, (x, y), fitted)
    return canvas


def darken_label(im):
    out = im.convert("RGBA")
    pix = out.load()
    for y in range(out.size[1]):
        for x in range(out.size[0]):
            r, g, b, a = pix[x, y]
            if abs(r - g) < 8 and abs(g - b) < 8 and r < 180:
                v = max(0, r - 80)
                pix[x, y] = (v, v, v, a)
    return out


def is_n_pixel(r, g, b):
    return r > 150 and g > 150 and b > 150


def is_black_bar(y, h, r, g, b):
    return y > int(h * 0.62) and r < 40 and g < 40 and b < 40


def is_metal(r, g, b):
    return abs(r - g) < 22 and abs(g - b) < 22 and r > 70


def make_throbber_frames(idle):
    idle = idle.convert("RGBA")
    w, h = idle.size
    src = idle.load()
    locked = [[False] * w for _ in range(h)]
    for y in range(h):
        for x in range(w):
            r, g, b, a = src[x, y]
            starfield = b > r + 8 and b > 28 and r < 130 and y < int(h * 0.68)
            if (not starfield) or is_n_pixel(r, g, b) or is_black_bar(y, h, r, g, b) or is_metal(r, g, b):
                locked[y][x] = True

    frames = [idle]
    for i in range(1, 39):
        fr = idle.copy()
        pix = fr.load()
        for y in range(h):
            for x in range(w):
                if locked[y][x]:
                    continue
                r, g, b, a = src[x, y]
                twinkle = ((x * 3 + y * 5 + i * 7) % 11) - 5
                pix[x, y] = (
                    max(0, min(255, r + twinkle * 3)),
                    max(0, min(255, g + twinkle * 4)),
                    max(0, min(255, b + twinkle * 5)),
                    a,
                )
        for comet in range(2):
            cx = 4 + ((i * 3 + comet * 17) % (w - 8))
            cy = 6 + ((i * 2 + comet * 9) % max(8, int(h * 0.55)))
            for t in range(10):
                x = cx - t
                y = cy + t // 2
                if 2 <= x < w - 2 and 2 <= y < h - 2 and not locked[y][x]:
                    fade = 255 - t * 18
                    pix[x, y] = (fade, fade, min(255, fade + 20), 255)
        frames.append(fr)
    return frames


def extract_icon():
    icon = Image.open(WIN / "communic.ico").convert("RGBA")
    iconset = OUT / "Navigator.iconset"
    iconset.mkdir(parents=True, exist_ok=True)
    sizes = [16, 32, 64, 128, 256, 512]
    for size in sizes:
        scaled = icon.resize((size, size), Image.NEAREST)
        save(scaled, iconset / f"icon_{size}x{size}.png")
        if size <= 256:
            retina = icon.resize((size * 2, size * 2), Image.NEAREST)
            save(retina, iconset / f"icon_{size}x{size}@2x.png")


def slice_strip(strip, left_end, fill_end):
    w, h = strip.size
    left = strip.crop((0, 0, left_end, h))
    fill = strip.crop((left_end, 0, fill_end, h))
    right = strip.crop((fill_end, 0, w, h))
    rebuilt = Image.new("RGBA", (w, h))
    rebuilt.paste(left, (0, 0))
    rebuilt.paste(fill, (left_end, 0))
    rebuilt.paste(right, (fill_end, 0))
    if list(rebuilt.getdata()) != list(strip.getdata()):
        raise SystemExit("slice reconstruction failed")
    return left, fill, right


def extract_ns4():
    if not REF.exists():
        raise SystemExit(f"missing reference window {REF}")
    win = Image.open(REF).convert("RGBA").crop((0, 0, SKIN_W, SKIN_H))
    ns4 = OUT / "ns4"
    slices = ns4 / "slices"
    save(win.crop((639, 93, 682, 136)), ns4 / "netscape.png")

    tools = OUT / "ns4-tools"
    for name, box in NS4_TOOLS.items():
        crop = win.crop(box)
        save(crop, tools / f"{name}.png")
        save(gray_icon(crop), tools / f"{name}-disabled.png")

    sheet = magenta_to_alpha(Image.open(WIN / "BRWSER.BMP"))
    save(paste_on_gray(scale_nn(sheet.crop((26, 0, 45, 21)), 2), (44, 48)), tools / "forward.png")
    save(paste_on_gray(scale_nn(sheet.crop((255, 0, 275, 21)), 2), (40, 48)), tools / "stop.png")
    save(paste_on_gray(scale_nn(sheet.crop((232, 0, 252, 21)), 2), (44, 48)), tools / "lock.png")
    save(win.crop(NS4_TOOLS["forward"]), tools / "forward-disabled.png")
    save(win.crop(NS4_TOOLS["stop"]), tools / "stop-disabled.png")

    idle = win.crop((1012, 90, 1088, 168))
    for i, frame in enumerate(make_throbber_frames(idle)):
        save(frame, OUT / "throbber" / f"{i:02d}.png")

    nav = win.crop(STRIPS["nav"])
    labels = ns4 / "labels"
    for name, (x, width) in LABEL_BUTTONS.items():
        crop = nav.crop((x, LABEL_Y0, x + width, LABEL_Y1))
        if name in ("forward", "stop"):
            save(crop, labels / f"{name}-disabled.png")
            enabled = labels / f"{name}.png"
            if not enabled.exists():
                save(darken_label(crop), enabled)
        else:
            save(crop, labels / f"{name}.png")
            save(gray_icon(crop), labels / f"{name}-disabled.png")

    for name, box in STRIPS.items():
        strip = win.crop(box)
        save(strip, ns4 / f"skin-{name}.png")
        left_end, fill_end = SLICES[name]
        left, fill, right = slice_strip(strip, left_end, fill_end)
        save(left, slices / f"{name}-left.png")
        save(fill, slices / f"{name}-fill.png")
        save(right, slices / f"{name}-right.png")

    save(win.crop((10, 267, 1086, 978)), ns4 / "home-page.png")


def main():
    extract_icon()
    extract_ns4()
    print(f"wrote assets to {OUT}")


if __name__ == "__main__":
    main()
