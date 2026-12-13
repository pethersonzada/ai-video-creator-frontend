"""Original illustrated scenes and reusable portrait composition."""
import math
import random
from functools import lru_cache

from PIL import Image, ImageDraw, ImageFont

INK = "#162b38"
IVORY = "#fff0cd"
SUN = "#ffc361"
TEAL = "#276d71"


@lru_cache
def font(size):
    return ImageFont.truetype("DejaVuSans-Bold.ttf", size * 2)


class Canvas:
    def __init__(self, image=None):
        self.image = image or Image.new("RGB", (1080, 1920))
        self.draw = ImageDraw.Draw(self.image, "RGBA")

    def box(self, bounds, fill, radius=0):
        self.draw.rounded_rectangle(tuple(v * 2 for v in bounds), radius * 2, fill)

    def oval(self, bounds, fill, outline=None):
        self.draw.ellipse(tuple(v * 2 for v in bounds), fill, outline, width=4)

    def poly(self, points, fill, outline=None):
        pts = [(x * 2, y * 2) for x, y in points]
        self.draw.polygon(pts, fill)
        if outline:
            self.draw.line(pts + pts[:1], outline, 4, joint="curve")

    def line(self, points, fill=INK, width=2):
        self.draw.line([(x * 2, y * 2) for x, y in points], fill, width * 2, joint="curve")

    def text(self, x, y, value, size, fill=IVORY, anchor="lm", stroke=0):
        self.draw.text((x * 2, y * 2), value, fill, font(size), anchor=anchor,
                       stroke_width=stroke * 2, stroke_fill=INK)

    def wrap(self, value, size, width):
        lines = [""]
        for word in value.split():
            candidate = (lines[-1] + " " + word).strip()
            if lines[-1] and font(size).getlength(candidate) > width * 2:
                lines.append(word)
            else:
                lines[-1] = candidate
        return lines


def clouds(c, rng):
    for _ in range(15):
        x, y = rng.randrange(-40, 540), rng.randrange(180, 470)
        for j in range(4):
            c.oval((x + j * 15, y - j % 2 * 9, x + 46 + j * 15, y + 18), (255, 235, 189, 28))


def cathedral(c):
    for x, y, w, h in [(-55, 450, 214, 170), (359, 481, 255, 145)]:
        c.box((x, y, x + w, y + h), "#dbc397")
        c.poly([(x - 8, y), (x + w * .47, y - 68), (x + w + 8, y)], "#a45842", INK)
        for stripe in range(y + 13, y + h, 15):
            c.line([(x, stripe), (x + w, stripe)], "#bc997a", 1)
        for column in range(x + 26, x + w - 12, 37):
            c.box((column, y + 47, column + 19, y + h), "#846b62", 9)
            c.box((column + 3, y + 50, column + 16, y + h), "#324653", 7)
    c.oval((19, 464, 72, 517), IVORY, INK)
    for i in range(8):
        a = i * math.tau / 8
        c.line([(45, 490), (45 + 19 * math.cos(a), 490 + 19 * math.sin(a))], TEAL)


def tower(c, x, base, height, tilt, levels=8):
    def p(dx, dy):
        return x + dx + dy * tilt, base - dy

    for level in range(levels):
        bottom = level * height / 8
        top = bottom + height / 8
        r = height * (.116 if level < 7 else .083)
        c.poly([p(-r, bottom), p(r, bottom), p(r, top), p(-r, top)], "#edc996", INK)
        c.poly([p(r * .48, bottom), p(r, bottom), p(r, top), p(r * .48, top)], "#bd9174")
        for i in range(5):
            dx = (i - 2) * r * .34
            left, y = p(dx - r * .12, top - height * .037)
            right, low = p(dx + r * .12, bottom)
            c.box((left, y, right, low), "#59494b", 8)
            c.line([p(dx - r * .15, bottom), p(dx - r * .15, top - height * .04)], IVORY, 2)
        c.line([p(-r - 4, bottom), p(0, bottom - 4), p(r + 4, bottom)], IVORY, 4)
        c.line([p(-r - 4, top), p(0, top - 4), p(r + 4, top)], INK, 3)
    cap = levels * height / 8
    r = height * (.083 if levels == 8 else .116)
    c.poly([p(-r - 3, cap), p(0, cap + 10), p(r + 3, cap), p(0, cap - 4)], IVORY, INK)


def engineer():
    """Independent recuttable character layer."""
    c = Canvas(Image.new("RGBA", (1080, 1920)))
    x, y = 111, 772
    c.oval((x - 58, y - 10, x + 54, y + 8), (24, 39, 43, 77))
    c.poly([(x - 37, y - 67), (x + 31, y - 67), (x + 40, y), (x + 12, y),
            (x + 3, y - 36), (x - 13, y), (x - 44, y)], "#26394d", INK)
    c.poly([(x - 37, y - 133), (x + 24, y - 137), (x + 48, y - 68),
            (x - 40, y - 64)], "#f5a044", INK)
    c.poly([(x - 20, y - 130), (x - 7, y - 130), (x - 5, y - 67), (x - 16, y - 67)], IVORY)
    c.poly([(x + 13, y - 124), (x + 38, y - 112), (x + 62, y - 138),
            (x + 76, y - 127), (x + 43, y - 89), (x + 16, y - 101)], "#d77b4b", INK)
    c.oval((x + 59, y - 151, x + 82, y - 126), "#a96348", INK)
    c.oval((x - 38, y - 207, x + 36, y - 133), "#b77956", INK)
    c.oval((x - 40, y - 198, x - 20, y - 167), "#372b33")
    c.oval((x - 12, y - 181, x + 6, y - 168), IVORY, INK)
    c.oval((x + 13, y - 181, x + 29, y - 168), IVORY, INK)
    c.oval((x - 2, y - 178, x + 5, y - 170), INK)
    c.oval((x + 22, y - 178, x + 29, y - 170), INK)
    c.line([(x + 7, y - 152), (x + 16, y - 149), (x + 24, y - 154)], INK, 2)
    c.oval((x - 42, y - 228, x + 37, y - 193), SUN, INK)
    c.box((x - 48, y - 202, x + 46, y - 189), SUN, 5)
    c.line([(x - 45, y - 190), (x + 46, y - 190)], INK, 2)
    return c.image


def soil(c, y):
    for index, color in enumerate(("#ab7055", "#8c5451", "#674550")):
        top = y + index * 52
        c.poly([(0, top), (149, top + 8), (323, top - 4), (540, top + 13),
                (540, top + 70), (0, top + 70)], color, INK)
    rng = random.Random(8)
    for _ in range(55):
        x, a = rng.randrange(540), rng.randrange(y + 19, y + 155)
        c.line([(x, a), (x + rng.randrange(3, 19), a + 2)], (246, 189, 131, 64), 1)


def arrow(c, start, end, fill=SUN):
    c.line([start, end], fill, 4)
    a = math.atan2(end[1] - start[1], end[0] - start[0])
    c.poly([end, (end[0] - 16 * math.cos(a - .45), end[1] - 16 * math.sin(a - .45)),
            (end[0] - 16 * math.cos(a + .45), end[1] - 16 * math.sin(a + .45))], fill)


def pisa(shot, tilt_change=0):
    c = Canvas()
    technical = shot in {"build", "balance", "drill"}
    night = shot == "closed"
    top, low = ((19, 40, 65), (138, 102, 111)) if night else ((31, 85, 105), (201, 169, 126))
    for y in range(960):
        f = y / 960
        c.line([(0, y), (540, y)], tuple(round(a + (b - a) * f) for a, b in zip(top, low)), 2)
    c.oval((69, 248, 158, 337), "#f3ce97" if night else SUN)
    clouds(c, random.Random(12))
    c.poly([(0, 523), (92, 458), (203, 534), (344, 436), (540, 511), (540, 640), (0, 640)],
           "#4d7a77" if not night else "#474e65")
    if not technical:
        cathedral(c)
    c.poly([(0, 602), (540, 600), (540, 960), (0, 960)], "#72866f" if not night else "#586372")
    for x in range(-380, 950, 60):
        c.line([(268 + (x - 268) * .18, 602), (x, 960)], (232, 195, 139, 55), 1)
    for y in [621, 649, 685, 734, 800, 880]:
        c.line([(0, y), (540, y)], (232, 195, 139, 55), 1)
    x, base, height = 246, 674, 400
    if technical:
        soil(c, base + 7)
    c.oval((x - 80, base - 8, x + 159, base + 22), (26, 39, 40, 86))
    tilt = (.0945 if shot == "return" else .105) + tilt_change
    tower(c, x, base, height, tilt, 5 if shot == "build" else 8)
    if shot in {"build", "drill"}:
        c.poly([(185, 666), (304, 677), (302, 704), (185, 694)], "#d0ac86", INK)
        if shot == "build":
            arrow(c, (315, 621), (315, 705))
            c.text(324, 719, "RECALQUE", 12)
        else:
            c.line([(26, 704), (223, 728)], INK, 10)
            arrow(c, (220, 728), (48, 707))
            c.text(48, 751, "RETIRADA DE SOLO", 12)
            c.text(174, 645, "N", 12, SUN)
            c.text(311, 645, "S", 12, SUN)
    if shot == "balance":
        xx = x + height * .62 * tilt
        y = base - height * .62
        c.oval((xx - 8, y - 8, xx + 8, y + 8), SUN, INK)
        arrow(c, (xx, y + 13), (xx, base + 10))
        c.line([(x - 49, base + 23), (x + 49, base + 23)], SUN, 3)
        c.text(xx + 18, y + 17, "PESO", 13, SUN, stroke=1)
        c.text(x, base + 48, "BASE DE APOIO", 12, anchor="mm")
        c.text(270, 232, "MODELO SIMPLIFICADO", 11, SUN, "mm", stroke=1)
        if xx > x + 49:
            c.oval((xx - 8, base + 2, xx + 8, base + 18), "#f86a52")
    if night:
        for k in range(5):
            xx = 150 + k * 55
            c.line([(xx, 700), (xx, 750)], INK, 4)
        c.line([(150, 714), (370, 714)], SUN, 9)
        for k in range(9):
            xx = 154 + k * 24
            c.line([(xx, 718), (xx + 9, 710)], INK, 3)
    if shot == "return":
        c.box((361, 390, 500, 462), INK, 10)
        c.text(430, 416, "≈ 10%", 29, SUN, "mm")
        c.text(430, 445, "MENOS INCLINAÇÃO", 9, IVORY, "mm")
    if shot in {"plaza", "closed", "return"}:
        c.image.paste(engineer_layer(), (0, 0), engineer_layer())
    return c.image


@lru_cache(maxsize=1)
def engineer_layer():
    return engineer()


def artwork(scene, root, tilt_change=0):
    if scene["shot"] == "image":
        from PIL import ImageOps
        with Image.open(root / scene["image"]) as image:
            return ImageOps.fit(image.convert("RGB"), (1080, 1920), Image.Resampling.LANCZOS)
    return pisa(scene["shot"], tilt_change)


def overlay(scene, caption, output):
    c = Canvas(Image.new("RGBA", (1080, 1920)))
    c.box((25, 86, 48, 90), SUN, 2)
    c.text(59, 87, scene["label"], 12, SUN, stroke=1)
    for index, line in enumerate(c.wrap(scene["headline"], 40, 485)):
        c.text(25, 133 + index * 47, line, 40, stroke=2)
    lines = c.wrap(caption, 21, 420)
    y = 806 - max(0, len(lines) - 2) * 23
    c.box((31, y, 509, y + 24 + len(lines) * 29), (17, 32, 42, 241), 12)
    for index, line in enumerate(lines):
        c.text(270, y + 25 + index * 29, line, 21, anchor="mm")
    c.image.save(output)
