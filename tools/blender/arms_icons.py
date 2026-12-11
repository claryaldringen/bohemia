"""Ikony dovedností vojvodovy rodiny (docs/design/lord.md – Co hráč vidí): luk, štít s mečem
a podkova (jízda) a věci lukostřelce (docs/design/archery.md – Co hráč vidí): toulec, luk jako
věc, svazek šípů a šípový hrot. Nakreslené v Pillow (ne v Blenderu), vlastní dílo – CC0.
Výstup 64 × 64 PNG do `apps/web/public/icons/resources/` (luk.png, boj.png, jizda.png, toulec.png,
luk-vec.png, sipy.png, hrot.png).

Spuštění z kořene repa: python3 tools/blender/arms_icons.py
"""

import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

OUT = Path("apps/web/public/icons/resources")
S = 8  # nadvzorkování
N = 64 * S

WOOD = (150, 98, 48, 255)
WOOD_DARK = (96, 60, 28, 255)
STEEL = (206, 210, 216, 255)
STEEL_DARK = (120, 126, 136, 255)
RED = (156, 44, 40, 255)
GOLD = (214, 174, 70, 255)
LINE = (236, 226, 200, 255)


def canvas():
    return Image.new("RGBA", (N, N), (0, 0, 0, 0))


def finish(img, name):
    shadow = Image.new("RGBA", (N, N), (0, 0, 0, 0))
    alpha = img.split()[3].point(lambda v: int(v * 0.45))
    shadow.paste((0, 0, 0, 255), (3 * S, 3 * S), alpha)
    shadow = shadow.filter(ImageFilter.GaussianBlur(2 * S))
    out = Image.alpha_composite(shadow, img).resize((64, 64), Image.LANCZOS)
    out.save(OUT / name)


def p(x, y):
    return (x * S, y * S)


def bow():
    img = canvas()
    d = ImageDraw.Draw(img)
    # oblouk luku (výseč kruhu) a tětiva
    box = [p(-14, 6), p(46, 58)]
    d.arc(box, 270, 90, fill=WOOD_DARK, width=7 * S)
    d.arc(box, 270, 90, fill=WOOD, width=4 * S)
    d.line([p(32, 6), p(32, 58)], fill=LINE, width=S)
    # šíp s hrotem a opeřením
    d.line([p(14, 44), p(56, 20)], fill=WOOD_DARK, width=3 * S)
    d.polygon([p(60, 17), p(51, 17), p(55, 25)], fill=STEEL)
    d.polygon([p(10, 47), p(16, 40), p(20, 46)], fill=RED)
    d.polygon([p(15, 50), p(21, 43), p(24, 49)], fill=RED)
    return img


def combat():
    img = canvas()
    d = ImageDraw.Draw(img)
    # meč za štítem
    d.polygon([p(30, 4), p(34, 4), p(35, 40), p(29, 40)], fill=STEEL, outline=STEEL_DARK)
    d.rectangle([p(22, 38), p(42, 42)], fill=GOLD)
    d.rectangle([p(30, 42), p(34, 56)], fill=WOOD_DARK)
    # štít
    shield = [p(12, 16), p(52, 16), p(52, 34), p(32, 60), p(12, 34)]
    d.polygon(shield, fill=WOOD_DARK)
    inner = [p(15, 19), p(49, 19), p(49, 33), p(32, 55), p(15, 33)]
    d.polygon(inner, fill=RED)
    d.line([p(32, 19), p(32, 55)], fill=GOLD, width=2 * S)
    d.line([p(15, 30), p(49, 30)], fill=GOLD, width=2 * S)
    d.ellipse([p(28, 26), p(36, 34)], fill=GOLD)
    return img


def shoe():
    img = canvas()
    d = ImageDraw.Draw(img)
    cx, cy, r = 32, 34, 20
    # podkova – tlustý oblouk otevřený dolů a hřeby
    box = [p(cx - r, cy - r), p(cx + r, cy + r)]
    d.arc(box, 130 - 180 + 180, 410, fill=STEEL_DARK, width=11 * S)
    d.arc(box, 130 - 180 + 180, 410, fill=STEEL, width=8 * S)
    for a in (160, 200, 240, 300, 340, 20):
        x = cx + (r - 0.5) * math.cos(math.radians(a))
        y = cy + (r - 0.5) * math.sin(math.radians(a))
        d.ellipse([p(x - 1.6, y - 1.6), p(x + 1.6, y + 1.6)], fill=STEEL_DARK)
    return img


def arrow(d, x0, y0, x1, y1, fletch=True):
    """Šíp od opeření (x0, y0) k hrotu (x1, y1): dřík, ocelový hrot a červené opeření."""
    ang = math.atan2(y1 - y0, x1 - x0)
    ux, uy = math.cos(ang), math.sin(ang)
    vx, vy = -uy, ux
    d.line([p(x0, y0), p(x1 - ux * 3, y1 - uy * 3)], fill=WOOD_DARK, width=2 * S)
    tip = (x1 + ux * 3, y1 + uy * 3)
    base = (x1 - ux * 3, y1 - uy * 3)
    d.polygon([p(*tip), p(base[0] + vx * 2.6, base[1] + vy * 2.6),
               p(base[0] - vx * 2.6, base[1] - vy * 2.6)], fill=STEEL, outline=STEEL_DARK)
    if fletch:
        for k in (0.0, 3.2):
            bx, by = x0 + ux * k, y0 + uy * k
            d.polygon([p(bx, by), p(bx + ux * 5 + vx * 3.4, by + uy * 5 + vy * 3.4),
                       p(bx + ux * 6, by + uy * 6)], fill=RED)
            d.polygon([p(bx, by), p(bx + ux * 5 - vx * 3.4, by + uy * 5 - vy * 3.4),
                       p(bx + ux * 6, by + uy * 6)], fill=RED)


def quiver():
    """Toulec: kožený válec šikmo, popruh a svazek opeřených šípů nahoře."""
    img = canvas()
    d = ImageDraw.Draw(img)
    for i, (x, h) in enumerate([(22, 0), (30, -3), (38, 1)]):
        d.line([p(x + 6, 24), p(x - 2 + h, 6 + h)], fill=WOOD_DARK, width=2 * S)
        d.polygon([p(x - 5 + h, 3 + h), p(x + 1 + h, 3 + h), p(x - 2 + h, 11 + h)], fill=RED)
    body = [p(18, 22), p(46, 22), p(42, 58), p(22, 58)]
    d.polygon(body, fill=(124, 78, 38, 255), outline=WOOD_DARK)
    d.rectangle([p(17, 20), p(47, 26)], fill=WOOD_DARK)
    d.rectangle([p(20, 38), p(44, 41)], fill=WOOD_DARK)
    d.line([p(26, 28), p(25, 56)], fill=(166, 112, 58, 255), width=2 * S)
    d.ellipse([p(29, 45), p(35, 51)], fill=GOLD)
    return img


def bow_thing():
    """Luk jako věc: oblouk z jednoho kusu dřeva s napnutou tětivou, bez šípu."""
    img = canvas()
    d = ImageDraw.Draw(img)
    box = [p(-4, 4), p(44, 60)]
    d.arc(box, 270, 90, fill=WOOD_DARK, width=7 * S)
    d.arc(box, 270, 90, fill=WOOD, width=4 * S)
    d.line([p(20, 4), p(20, 60)], fill=LINE, width=S)
    d.rectangle([p(38, 28), p(46, 36)], fill=RED)
    return img


def arrows_bundle():
    """Svazek šípů: tři šípy vějířem převázané provazem."""
    img = canvas()
    d = ImageDraw.Draw(img)
    arrow(d, 10, 56, 44, 12)
    arrow(d, 20, 58, 52, 22)
    arrow(d, 6, 46, 36, 6)
    d.line([p(16, 44), p(30, 52)], fill=LINE, width=3 * S)
    d.line([p(15, 40), p(28, 48)], fill=LINE, width=2 * S)
    return img


def arrowhead():
    """Hrot: ocelový list šípu s tulejí a krátkým dříkem."""
    img = canvas()
    d = ImageDraw.Draw(img)
    d.line([p(8, 56), p(26, 38)], fill=WOOD_DARK, width=4 * S)
    d.polygon([p(30, 40), p(22, 34), p(26, 36)], fill=STEEL_DARK)
    d.polygon([p(54, 8), p(24, 30), p(34, 42), p(40, 28)], fill=STEEL, outline=STEEL_DARK)
    d.line([p(54, 8), p(30, 36)], fill=STEEL_DARK, width=S)
    return img


if __name__ == "__main__":
    finish(bow(), "luk.png")
    finish(combat(), "boj.png")
    finish(shoe(), "jizda.png")
    finish(quiver(), "toulec.png")
    finish(bow_thing(), "luk-vec.png")
    finish(arrows_bundle(), "sipy.png")
    finish(arrowhead(), "hrot.png")
