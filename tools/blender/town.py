"""Saffron Rise: a plaster-and-copper hill town built around a crocus
fountain. Shop footprints, counters and gateposts match the game's colliders
(see src/game/level/market.ts). Fronts face +Z."""
import math

import numpy as np

from export import Asset
from nature import blade_fan, two_sided
from shapes import Mesh, ball, blob, box, cyl, join, lathe, loft, ring, shell, slab, sweep, torus

STONE = 0xB9AD98
STONE_DK = 0x8D8273
TIMBER = 0x7A4C30
TIMBER_LT = 0xA8713F
COPPER = 0x4FA591
COPPER_LT = 0x7CC7AE
BRASS = 0xD2A048
IRON = 0x444955
CREAM = 0xF7ECD2
GLASS = 0x2F6377
WARM = 0xFFD488
LEAF = 0x5FA64C
SAFFRON = 0xF0A32A
DEPTH = 5.0


def arch(w, h, n=8):
    """Outline of a round-topped opening standing on y = 0."""
    r = w / 2
    pts = [(-r, 0), (r, 0)]
    pts += [(math.cos(t) * r, h - r + math.sin(t) * r) for t in np.linspace(0, math.pi, n * 2 + 1)]
    return pts


def frame(w, h, r, depth=1.0):
    pts = [(-w / 2, 0, 0)] + [(-math.cos(t) * w / 2, h - w / 2 + math.sin(t) * w / 2, 0) for t in np.linspace(0, math.pi, 13)] + [(w / 2, 0, 0)]
    return sweep(pts, r, seg=8, up=(0, 0, 1), aspect=depth, power=4)


def window(A, x, y, z, w=0.9, h=1.25, shutter=None, lit=False, turn=0, box_=True, seed=0):
    def put(m, c, mat='matte', **k):
        A.add(m.rotate(y=turn).move(x, y, z), c, mat, **k)
    put(slab(arch(w, h), 0.06, 0).move(0, 0, 0.0), WARM if lit else GLASS, 'glow' if lit else 'glass')
    put(frame(w, h, 0.085, 1.2), CREAM)
    put(box(0.05, h - 0.05, 0.08, 0.012).move(0, h / 2, 0.03), CREAM)
    put(box(w, 0.05, 0.08, 0.012).move(0, h * 0.48, 0.03), CREAM)
    put(box(w + 0.34, 0.11, 0.26, 0.03).move(0, -0.05, 0.08), STONE)
    if shutter:
        for s in (-1, 1):
            leaf = slab([(0, 0), (w * 0.46, 0), (w * 0.46, h - w * 0.28), (w * 0.30, h - w * 0.10), (0, h)] if s < 0 else
                        [(0, 0), (0, h), (-w * 0.30, h - w * 0.10), (-w * 0.46, h - w * 0.28), (-w * 0.46, 0)][::-1], 0.055, 0.014)
            leaf.move(-s * 0, 0, 0)
            m = leaf.rotate(y=-s * 14).move(s * (w / 2 + (0.50 * w if s > 0 else 0.50 * w)), 0, 0.09)
            put(m, shutter)
            for yy in (0.2, 0.45, 0.70):
                put(box(w * 0.36, 0.04, 0.035, 0.008).rotate(y=-s * 14).move(s * (w * 0.76), h * yy, 0.135), shutter)
    if box_:
        put(box(w * 0.98, 0.20, 0.24, 0.04).move(0, -0.18, 0.22), TIMBER)
        rng = np.random.default_rng(seed)
        put(two_sided(blade_fan(12, 0.26, 0.07, 0.9, seed, splay=0.9).scale(2.6, 1, 0.8)).move(0, -0.10, 0.22), LEAF, ink=False)
        for i in range(7):
            put(ball(0.058, 0.045, 0.058, 7, 5).move((i / 6 - 0.5) * w * 0.85, 0.03 + rng.uniform(-0.03, 0.05), 0.24 + rng.uniform(-0.05, 0.08)),
                (0xE8596A, SAFFRON, 0xFFFFFF, 0xB58AE0)[(seed + i) % 4 if seed % 3 == 0 else seed % 4], ink=False)


def door(A, x, z, w=1.15, h=2.15, color=TIMBER_LT):
    A.add(slab(arch(w, h), 0.10, 0.015).move(x, 0.12, z), color)
    for i in range(-2, 3):
        A.add(box(0.025, h - 0.25 - abs(i) * 0.09, 0.03, 0.006).move(x + i * w / 5.2, 0.12 + (h - 0.25 - abs(i) * 0.09) / 2, z + 0.05), TIMBER)
    for y in (0.55, 1.45):
        A.add(box(w * 0.86, 0.09, 0.04, 0.012).move(x, y, z + 0.065), IRON, 'metal')
    A.add(frame(w + 0.20, h + 0.12, 0.13, 1.3).move(x, 0.10, z + 0.02), STONE)
    A.add(ball(0.06, seg=10, rings=6).move(x + w * 0.32, 1.12, z + 0.12), BRASS, 'metal')
    A.add(box(w + 0.7, 0.14, 0.62, 0.04).move(x, 0.07, z + 0.25), STONE)


def awning(A, w, y, z, a, b, reach=1.35, drop=0.42, stripes=9):
    """Striped sailcloth, sagging between its poles, with a scalloped edge."""
    cols, rows = stripes * 4, 8

    def surf(off):
        v = []
        for r in range(rows + 1):
            t = r / rows
            for c in range(cols + 1):
                u = c / cols
                sag = 0.10 * math.sin(math.pi * t) + 0.03 * math.sin(math.pi * u)
                v.append(((u - 0.5) * w, y - drop * t - sag + off, z + reach * t))
        # valance
        for r in (1, 2):
            for c in range(cols + 1):
                u = c / cols
                sc = abs(math.sin(math.pi * u * stripes))
                v.append(((u - 0.5) * w, y - drop - 0.03 * math.sin(math.pi * u) - r * (0.07 + 0.045 * sc) + off, z + reach + 0.015))
        return v
    R = rows + 2
    for k, col in ((0, a), (1, b)):
        f = [(r * (cols + 1) + c, (r + 1) * (cols + 1) + c, (r + 1) * (cols + 1) + c + 1, r * (cols + 1) + c + 1)
             for r in range(R) for c in range(cols) if (c // 4) % 2 == k]
        A.add(Mesh(surf(0.0), f), col, ao=0.35)
        A.add(Mesh(surf(-0.015), [q[::-1] for q in f]), shade(col, 0.8), ink=False, ao=0.35)
    for s in (-1, 1):
        A.add(sweep([(s * w * 0.485, y - 0.55, z), (s * w * 0.485, y - drop - 0.02, z + reach)], 0.03, seg=6), IRON, 'metal')
    A.add(sweep([(-w / 2 - 0.05, y - drop, z + reach), (w / 2 + 0.05, y - drop, z + reach)], 0.035, seg=8), TIMBER)
    A.add(box(w + 0.1, 0.12, 0.12, 0.03).move(0, y + 0.02, z + 0.02), TIMBER)


def tiles(A, w, run, rise, y, color, dark, curve=0.35, ridge=True):
    """A pitched roof of overlapping barrel tiles, both slopes, kicked eaves."""
    n, rows = max(6, round(w / 0.42)), 9
    tw = w / n
    out = {0: ([], []), 1: ([], [])}
    rng = np.random.default_rng(round(w * 10))

    def at(t):
        # t: 0 at the ridge, 1 at the eave. Concave, like a tent.
        return run * t, rise * (1 - t) ** (1 + curve)
    for side in (1, -1):
        for r in range(rows):
            t0, t1 = r / rows, min(1.03, (r + 1.22) / rows)
            z0, y0 = at(t0)
            z1, y1 = at(min(t1, 1.0))
            y1 -= max(0, t1 - 1) * 0.5
            for c in range(n):
                x0 = -w / 2 + c * tw
                v, f = out[int(rng.random() < 0.28)]
                k = len(v)
                prof = [(0.0, 0.0), (0.18, 0.075), (0.5, 0.115), (0.82, 0.075), (1.0, 0.0)]
                for (zz, yy, lift) in ((z0, y0, 0.0), (z1, y1, 0.05)):
                    v += [(x0 + px * tw, y + yy + py + lift, side * zz) for px, py in prof]
                v += [(x0 + px * tw, y + y1 + py * 0.2 - 0.02, side * z1) for px, py in prof]
                for i in range(4):
                    q = (k + i, k + 5 + i, k + 6 + i, k + 1 + i)
                    e = (k + 5 + i, k + 10 + i, k + 11 + i, k + 6 + i)
                    f += [q, e] if side > 0 else [q[::-1], e[::-1]]
    for i, col in ((0, color), (1, dark)):
        A.add(Mesh(*out[i]), col)
    # Solid underside so no light leaks through.
    pts = [at(t) for t in np.linspace(0, 1, 7)]
    prism = [(z, yy - 0.03) for z, yy in pts] + [(-z, yy - 0.03) for z, yy in reversed(pts[1:])]
    A.add(slab(prism, w - 0.12, 0).rotate(y=90).move(0, y, 0), dark, ink=False)
    for s in (-1, 1):
        for side in (1, -1):  # barge boards
            A.add(sweep([(s * (w / 2 - 0.02), y + yy + 0.03, side * z) for z, yy in pts], 0.09, seg=8, up=(1, 0, 0), aspect=0.7, power=4), TIMBER)
    if ridge:
        A.add(sweep([(x, y + rise + 0.10 + 0.10 * (2 * x / w) ** 4, 0) for x in np.linspace(-w / 2 - 0.1, w / 2 + 0.1, 11)], 0.13, seg=10, up=(0, 1, 0)), dark)
        for s in (-1, 1):
            A.add(ball(0.17, 0.20, 0.17, 12, 8).move(s * (w / 2 + 0.12), y + rise + 0.24, 0), BRASS, 'metal')


def dome(A, r, y, color, seams, finial=True, h=1.0, x=0, z=0):
    prof = [(r * 1.05, 0), (r * 1.06, 0.10 * r), (r * 0.99, 0.30 * r * h), (r * 0.86, 0.58 * r * h), (r * 0.62, 0.84 * r * h), (r * 0.32, 1.02 * r * h), (r * 0.10, 1.14 * r * h), (0.02, 1.30 * r * h)]
    from shapes import catmull
    fine = [tuple(p) for p in catmull(prof, 16)]
    A.add(lathe([(max(a, 0.01), b) for a, b in fine], 32).move(x, y, z), color, 'metal')
    for i in range(12):
        a = i * math.pi / 6
        A.add(sweep([(math.sin(a) * max(q, 0.02) * 1.005 + x, y + b, math.cos(a) * max(q, 0.02) * 1.005 + z) for q, b in fine[1:]], 0.035, seg=6, up=(math.sin(a), 0.3, math.cos(a))), seams, 'metal')
    A.add(torus(r * 1.05, 0.09, 32, 8).move(x, y + 0.04, z), STONE)
    if finial:
        A.add(lathe([(0.10, 0), (0.05, 0.15), (0.13, 0.28), (0.05, 0.40), (0.02, 0.78)], 12).move(x, y + 1.24 * r * h, z), BRASS, 'metal')


def body(A, w, h, wall, trim, base=STONE):
    """Plastered walls, softly rounded and tapering, on a rubble plinth."""
    d = DEPTH
    walls = loft([(-1.0, w / 2, d / 2, 0, 0, 9), (0.3, w / 2, d / 2, 0, 0, 9), (h * 0.6, w / 2 - 0.05, d / 2 - 0.02, 0, 0, 9), (h, w / 2 - 0.10, d / 2 - 0.05, 0, 0, 9)], seg=56)
    walls = Mesh(walls.v, walls.f).subdivide(1)
    A.add(walls, wall)
    A.add(loft([(-1.0, w / 2 + 0.10, d / 2 + 0.08, 0, 0, 9), (0.46, w / 2 + 0.10, d / 2 + 0.08, 0, 0, 9), (0.55, w / 2 + 0.03, d / 2 + 0.02, 0, 0, 9)], seg=56), base)
    rng = np.random.default_rng(round(w * 7 + h * 3))
    for i in range(12):  # fieldstones set in the plinth and patches of bare brick
        s = rng.choice([-1, 1])
        xx = rng.uniform(-0.46, 0.46) * w
        A.add(box(rng.uniform(0.3, 0.55), rng.uniform(0.16, 0.26), 0.10, 0.035).move(xx, rng.uniform(0.14, 0.38), s * (d / 2 + 0.07)), STONE_DK if i % 3 else 0xC9BEA8)
    for s in (-1, 1):  # quoins
        for i in range(int((h - 0.6) / 0.42)):
            k = 0.30 if i % 2 else 0.44
            yy = 0.78 + i * 0.42
            t = 0.05 * min(1, yy / (h * 0.6)) + 0.05 * max(0, (yy / h - 0.6) / 0.4)
            for sz in (-1, 1):
                A.add(box(k, 0.36, 0.34, 0.05).move(s * (w / 2 - k / 2 + 0.06 - t), yy, sz * (d / 2 - 0.14 - t * 0.5)), trim)
    A.add(loft([(h - 0.10, w / 2 - 0.06, d / 2 - 0.02, 0, 0, 9), (h - 0.04, w / 2 + 0.08, d / 2 + 0.12, 0, 0, 9), (h + 0.12, w / 2 + 0.10, d / 2 + 0.14, 0, 0, 9), (h + 0.16, w / 2, d / 2, 0, 0, 9)], seg=56), trim)


def emblem(A, kind, x, y, z):
    """A carved trade sign hanging from an iron bracket."""
    A.add(sweep([(x, y + 0.62, z), (x, y + 0.66, z + 0.55), (x, y + 0.60, z + 1.05)], 0.030, seg=8, samples=8), IRON, 'metal')
    A.add(sweep([(x, y + 0.20, z), (x, y + 0.42, z + 0.28), (x, y + 0.64, z + 0.50)], 0.022, seg=6, samples=8), IRON, 'metal')
    B = Asset('tmp')
    B.add(cyl(0.44, 0.09, 28, bevel=0.02).rotate(z=90), TIMBER)
    B.add(torus(0.44, 0.045, 28, 8).rotate(z=90), BRASS, 'metal')

    def both(m, c, mat='matte'):
        B.add(m.copy().move(0.06, 0, 0), c, mat)
        B.add(m.scale(-1, 1, 1).move(-0.06, 0, 0), c, mat)
    if kind == 'pear':
        both(join(ball(0.05, 0.17, 0.17, 14, 10).move(0, -0.08, 0), ball(0.05, 0.13, 0.10, 14, 10).move(0, 0.08, 0)), SAFFRON)
        both(box(0.03, 0.12, 0.03, 0.01).rotate(x=20).move(0, 0.24, 0.03), TIMBER_LT)
        both(ball(0.03, 0.04, 0.09, 10, 6).rotate(x=-25).move(0, 0.25, 0.11), LEAF)
    elif kind == 'moon':
        both(lune(), 0xFFE9A8)
    elif kind == 'loaf':
        both(ball(0.07, 0.15, 0.27, 16, 10), 0xD9944A)
        for i in (-1, 0, 1):
            both(box(0.05, 0.16, 0.035, 0.01).rotate(x=35).move(0.045, 0.02, i * 0.12), 0xF6DDA8)
    elif kind == 'cup':
        both(lathe([(0.10, -0.14), (0.17, 0.02), (0.18, 0.10)], 16).scale(0.4, 1, 1), CREAM)
        both(torus(0.07, 0.022, 14, 6).rotate(z=90).move(0, 0.0, 0.20), CREAM)
        both(sweep([(0, 0.14, -0.05), (0, 0.22, 0.0), (0, 0.30, -0.05)], 0.018, seg=6, samples=8), 0xFFFFFF)
    elif kind == 'cog':
        cog = [(math.cos(a) * r, math.sin(a) * r) for i in range(8) for a, r in ((i * 0.785, 0.21), (i * 0.785 + 0.26, 0.21), (i * 0.785 + 0.36, 0.29), (i * 0.785 + 0.68, 0.29))]
        both(slab(cog, 0.05, 0.012).rotate(y=90), BRASS, 'metal')
        both(cyl(0.08, 0.07, 14, bevel=0.01).rotate(z=90), IRON, 'metal')
    elif kind == 'hammer':
        both(box(0.045, 0.46, 0.055, 0.015).rotate(x=35), TIMBER_LT)
        both(box(0.07, 0.11, 0.26, 0.02).rotate(x=35).move(0, 0.15, 0.10), 0xB9C0CA, 'metal')
    elif kind == 'spring':
        both(sweep([(0, -0.22 + t * 0.044, math.sin(t * 3.14) * 0.14) for t in np.linspace(0, 10, 40)], 0.026, seg=6, up=(1, 0, 0)), COPPER_LT, 'metal')
    elif kind == 'shirt':
        both(slab([(-0.12, -0.2), (0.12, -0.2), (0.12, 0.05), (0.22, -0.02), (0.27, 0.10), (0.12, 0.22), (-0.12, 0.22), (-0.27, 0.10), (-0.22, -0.02), (-0.12, 0.05)], 0.05, 0.012).rotate(y=90), 0x3E9A9A)
    elif kind == 'book':
        both(box(0.05, 0.34, 0.26, 0.015), 0xB83A3A)
        both(box(0.055, 0.30, 0.03, 0.008).move(0, 0, 0.12), CREAM)
        both(box(0.06, 0.05, 0.16, 0.01).move(0, 0.06, -0.01), BRASS, 'metal')
    elif kind == 'anvil':
        both(slab([(-0.10, -0.18), (0.10, -0.18), (0.06, -0.02), (0.14, 0.06), (0.14, 0.14), (-0.12, 0.14), (-0.27, 0.12), (-0.10, 0.03), (-0.06, -0.02)], 0.06, 0.015).rotate(y=90), 0x5A606E, 'metal')
    elif kind == 'letter':
        both(box(0.05, 0.25, 0.38, 0.015), CREAM)
        for s in (-1, 1):
            both(box(0.03, 0.022, 0.24, 0.005).rotate(x=s * 32).move(0.028, 0.045, s * 0.09), TIMBER)
        both(ball(0.03, 0.045, 0.045, 12, 8).move(0.03, 0.0, 0), 0xC8402C)
    elif kind == 'kite':
        both(slab([(0, -0.27), (0.19, 0.06), (0, 0.27), (-0.19, 0.06)], 0.04, 0.01).rotate(y=90), 0xE0567A)
        both(box(0.05, 0.50, 0.02, 0.005), CREAM)
        both(box(0.05, 0.02, 0.34, 0.005).move(0, 0.06, 0), CREAM)
    A.merge(B, (x, y, z + 0.98))
    for dz in (-0.2, 0.2):
        A.add(cyl(0.012, 0.22, 6, bevel=0).move(x, y + 0.52, z + 0.98 + dz), IRON, 'metal')


def lune():
    pts = [(math.cos(t) * 0.25, math.sin(t) * 0.25) for t in np.linspace(0.9, 2 * math.pi - 0.9, 18)]
    pts += [(math.cos(t) * 0.19 + 0.10, math.sin(t) * 0.19) for t in np.linspace(2 * math.pi - 0.95, 0.95, 14)]
    return slab(pts, 0.05, 0).rotate(y=90)


def sprout(seed, h=0.9, r=0.36):
    rng = np.random.default_rng(seed)
    return [(blob(r * rng.uniform(0.65, 1.0), seed + i, 0.2, 2, 0.95).move(rng.uniform(-0.12, 0.12), h - 0.1 + i * r * 0.62, rng.uniform(-0.12, 0.12)), (LEAF, 0x4E9446, 0x78B957)[i % 3]) for i in range(3)]


# name, width, height, wall, roof, awning, emblem, roof style, door side
SHOPS = [
    ('pears', 7, 4.2, 0xF6E2BC, 0xD9653A, (0xE8953A, CREAM), 'pear', 'tiles', 0),
    ('inn', 6, 5.4, 0xD5E4E6, 0x3E8F9C, (0x2F7F8E, CREAM), 'moon', 'tower', 0),
    ('bakery', 6.5, 4.4, 0xF7D7B4, 0xB5563C, (0xC8524A, CREAM), 'loaf', 'dome', 0),
    ('cafe', 6, 4.0, 0xEAEBCB, 0x5F9A5A, (0x4F9358, CREAM), 'cup', 'terrace', 0),
    ('parts', 7, 4.6, 0xF1D9A6, 0xC97C32, (0xD08A35, CREAM), 'cog', 'saw', 0),
    ('tools', 6, 4.0, 0xDEDAE4, 0x6A6496, (0x6A6496, CREAM), 'hammer', 'tiles', 0),
    ('junk', 6.5, 4.4, 0xF3DDBE, 0xA8485A, (0xA8485A, CREAM), 'spring', 'terrace', 0),
    ('clothes', 7, 5.0, 0xDCEFE2, 0x2F9490, (0x2F9490, CREAM), 'shirt', 'dome', 0),
    ('books', 6, 4.0, 0xF4D2B2, 0xCF5E3C, (0xB8452F, CREAM), 'book', 'tiles', 0),
    ('smith', 6.5, 4.3, 0xD9DDE2, 0x7C5A44, (0x7C5A44, 0xF3DDBE), 'anvil', 'saw', 0),
    ('post', 8, 4.4, 0xF3E9D0, 0x7F9A45, (0x7F9A45, CREAM), 'letter', 'tiles', 0),
    ('toys', 8, 4.6, 0xF4DCD0, 0xC75278, (0xC75278, CREAM), 'kite', 'dome', 0),
]


def shade(c, k):
    return sum(min(255, int(((c >> s) & 255) * k)) << s for s in (16, 8, 0))


def shop(i, name, w, h, wall, roof, cloth, trade, style, _):
    A = Asset(f'shop_{name}')
    front = DEPTH / 2
    trim = shade(wall, 0.84)
    body(A, w, h, wall, trim)
    door(A, 0, front + 0.09, color=(0x3F7F86, 0xA8573A, 0x5F7F4A, 0x8A5A78)[i % 4])
    wx = w / 2 - 1.35
    for s in (-1, 1):
        window(A, s * wx, 1.05, front + 0.0, shutter=None, lit=(i + s) % 3 == 0, seed=i * 3 + s + 1)
        if h > 4.35:
            window(A, s * wx, h - 1.38, front - 0.03, 0.72, 0.95, shutter=roof, box_=False, lit=(i + s) % 4 == 1, seed=i)
        window(A, s * (w / 2 - 0.02), 1.55, 0.2, 0.85, 1.2, shutter=None, turn=s * 90, box_=False, seed=i)
        window(A, s * w * 0.24, 1.4, -front, 0.8, 1.15, shutter=roof, turn=180, lit=(i + s) % 3 == 1, seed=i * 2 + 1)
    awning(A, w - 0.7, 3.0, front + 0.02, *cloth, stripes=2 * round(w / 1.5) + 1)
    # Name board: the game paints the lettering onto its face.
    A.add(box(2.86, 0.80, 0.09, 0.035).move(0, 3.45, front + 0.02), TIMBER)
    A.add(box(2.98, 0.07, 0.14, 0.02).move(0, 3.88, front + 0.03), BRASS, 'metal')
    emblem(A, trade, (w / 2 - 0.35) * (1 if i % 2 else -1), 3.35, front - 0.05)
    roof_dk = shade(roof, 0.80)
    if style == 'tiles':
        tiles(A, w + 0.7, DEPTH / 2 + 0.55, 1.75, h + 0.06, roof, roof_dk)
        chimney(A, w * 0.27, h + 0.7, -1.1)
        # Dormer
        A.add(box(1.05, 0.95, 1.4, 0.04).move(-w * 0.2, h + 0.78, 1.35), wall)
        A.add(slab([(-0.72, 0), (0.72, 0), (0, 0.62)], 1.75, 0.05).move(-w * 0.2, h + 1.22, 1.35), roof_dk)
        window(A, -w * 0.2, h + 0.42, 2.06, 0.55, 0.72, box_=False, lit=True)
    elif style == 'tower':
        tiles(A, w + 0.6, DEPTH / 2 + 0.5, 1.35, h + 0.06, roof, roof_dk)
        A.add(lathe([(1.02, 0), (0.98, 1.9), (1.10, 2.0), (1.10, 2.18), (0.9, 2.2)], 24, 0.03).move(-w * 0.22, h + 0.2, -0.6), wall)
        for a in range(0, 360, 60):
            A.add(slab(arch(0.42, 0.85), 0.10, 0.0).move(0, h + 0.95, 1.0).rotate(y=a).move(-w * 0.22, 0, -0.6), WARM, 'glow')
        dome(A, 1.08, h + 2.38, COPPER, COPPER_LT, x=-w * 0.22, z=-0.6, h=1.15)
    elif style == 'dome':
        parapet(A, w, h, trim)
        A.add(lathe([(2.02, 0), (1.98, 0.65), (2.10, 0.72)], 32, 0.02).move(0, h + 0.1, -0.1), wall)
        for a in range(0, 360, 45):
            A.add(slab(arch(0.40, 0.46), 0.10, 0.0).move(0, h + 0.18, 1.99).rotate(y=a).move(0, 0, -0.1), WARM if a % 90 else GLASS, 'glow' if a % 90 else 'glass')
        dome(A, 1.98, h + 0.80, COPPER if i % 2 else roof, COPPER_LT if i % 2 else shade(roof, 1.2), z=-0.1, h=0.85)
    elif style == 'terrace':
        parapet(A, w, h, trim)
        pergola(A, w, h, cloth, i)
    elif style == 'saw':
        parapet(A, w, h, trim)
        n = 3
        for k in range(n):  # workshop skylights
            x = (k - 1) * (w - 0.8) / n
            ww = (w - 0.8) / n - 0.08
            A.add(slab([(-ww / 2, 0), (ww / 2, 0), (ww / 2, 1.25)], DEPTH - 0.8, 0.04).move(x, h + 0.10, 0), roof)
            A.add(box(0.05, 0.92, DEPTH - 1.3, 0.01).move(x + ww / 2 + 0.01, h + 0.62, 0), GLASS, 'glass')
            for z in (-1.0, 0, 1.0):
                A.add(box(0.08, 1.0, 0.08, 0.02).move(x + ww / 2 + 0.02, h + 0.62, z), IRON, 'metal')
        chimney(A, -w * 0.36, h + 0.35, -1.5, tall=2.4)
        A.add(cyl(0.42, 1.0, 18, bevel=0.05).move(w * 0.33, h + 0.62, -1.75), COPPER, 'metal')
        A.add(sweep([(w * 0.33, h + 1.1, -1.75), (w * 0.33, h + 1.4, -1.75), (w * 0.12, h + 1.45, -1.75), (w * 0.12, h + 0.9, -1.75)], 0.08, seg=8, samples=14), BRASS, 'metal')
    # A climbing vine up one corner.
    s = 1 if i % 2 else -1
    for k in range(9):
        A.add(blob(0.17 + 0.05 * (k % 3), i * 9 + k, 0.3, 1, 0.9).move(-s * (w / 2 - 0.12 - 0.14 * math.sin(k * 1.4)), 0.5 + k * 0.36, front + 0.03), (LEAF, 0x4E9446)[k % 2], ink=False)
    return A


def chimney(A, x, y, z, tall=1.5):
    A.add(box(0.62, tall, 0.62, 0.04, top=(0.9, 0.9)).move(x, y + tall / 2, z), 0xB87A5C)
    A.add(box(0.74, 0.14, 0.74, 0.04).move(x, y + tall, z), STONE)
    A.add(lathe([(0.16, 0), (0.13, 0.32), (0.18, 0.36)], 12).move(x, y + tall + 0.05, z), 0xC9683E)


def parapet(A, w, h, trim):
    d = DEPTH
    A.add(box(w - 0.2, 0.16, d - 0.2, 0).move(0, h + 0.08, 0), 0xBFA986, ao=0.15, ink=False)
    for z in (-1, 1):
        A.add(box(w - 0.05, 0.44, 0.20, 0.05).move(0, h + 0.32, z * (d / 2 - 0.12)), trim)
    for x in (-1, 1):
        A.add(box(0.20, 0.44, d - 0.1, 0.05).move(x * (w / 2 - 0.12), h + 0.32, 0), trim)
        for z in (-1, 1):
            A.add(box(0.36, 0.66, 0.36, 0.06).move(x * (w / 2 - 0.13), h + 0.40, z * (d / 2 - 0.13)), trim)
            A.add(ball(0.17, 0.19, 0.17, 12, 8).move(x * (w / 2 - 0.13), h + 0.86, z * (d / 2 - 0.13)), COPPER, 'metal')


def pergola(A, w, h, cloth, seed):
    for x in (-1, 1):
        for z in (-1.4, 1.2):
            A.add(cyl(0.07, 1.8, 10, bevel=0.01).move(x * (w / 2 - 0.8), h + 1.0, z), TIMBER)
    v, cols, rows = [], 16, 10
    for r in range(rows + 1):
        for c in range(cols + 1):
            u, t = c / cols - 0.5, r / rows - 0.5
            lift = 1.95 + 0.75 * (u * u + t * t) + 0.12 * math.sin(u * 9) * (0.25 - t * t)
            v.append((u * (w - 1.0), h + lift - 0.12, t * 3.2 - 0.1))
    f = [(r * (cols + 1) + c, (r + 1) * (cols + 1) + c, (r + 1) * (cols + 1) + c + 1, r * (cols + 1) + c + 1) for r in range(rows) for c in range(cols)]
    A.add(Mesh(v, f), cloth[0])
    A.add(Mesh(np.array(v) - [0, 0.02, 0], [q[::-1] for q in f]), cloth[1], ink=False)
    for k, x in enumerate((-w * 0.30, w * 0.26)):
        A.add(lathe([(0.20, 0), (0.30, 0.42), (0.33, 0.46), (0.28, 0.46)], 14, 0.01).move(x, h + 0.16, 1.5), 0xC9683E)
        for m, c in sprout(seed * 5 + k, 0.75, 0.30):
            A.add(m.move(x, h + 0.1, 1.5), c)
    A.add(cyl(0.45, 0.07, 18, bevel=0.02).move(0, h + 0.82, 0), TIMBER_LT)
    A.add(cyl(0.06, 0.7, 8, bevel=0).move(0, h + 0.48, 0), IRON, 'metal')


def fountain():
    """Basin radius 2.9 with a 0.7 m rim; water sprays from the crocus at y 2.5."""
    A = Asset('fountain')
    A.add(lathe([(3.46, 0), (3.46, 0.16), (3.30, 0.20), (3.24, 0.50), (3.34, 0.58), (3.34, 0.70), (2.90, 0.70), (2.86, 0.62), (2.86, 0.18), (0.01, 0.18)], 48, 0.025), 0xD8CBB0)
    for i in range(24):  # tiled band
        a = i * 15
        A.add(box(0.46, 0.22, 0.05, 0.015).move(0, 0.36, 3.27).rotate(y=a), (0x2F8E92, SAFFRON, 0x2F8E92, CREAM)[i % 4])
    for i in range(8):
        a = i * 45 + 22.5
        A.add(box(0.44, 0.84, 0.62, 0.05).move(0, 0.42, 3.14).rotate(y=a), 0xC4B598)
        A.add(ball(0.16, 0.14, 0.16, 12, 8).move(0, 0.92, 3.14).rotate(y=a), COPPER, 'metal')
    A.add(lathe([(0.66, 0.1), (0.62, 0.5), (0.40, 0.72), (0.30, 1.1), (0.34, 1.5), (0.50, 1.68)], 24, 0.02), 0xD8CBB0)
    A.add(lathe([(0.45, 1.60), (1.15, 1.86), (1.32, 2.02), (1.28, 2.08), (0.95, 1.98), (0.3, 1.94)], 32, 0.015), COPPER, 'metal')
    for i in range(6):  # crocus petals
        for off, r, ht, col in ((0, 0.42, 1.05, SAFFRON), (30, 0.30, 0.95, 0xF6C24A)):
            p = sweep([(0, 1.92, 0.06), (0, 2.18, r * 0.95), (0, 2.18 + ht * 0.42, r * 1.25), (0, 1.95 + ht, r * 1.02)], [0.07, 0.22, 0.24, 0.03], seg=10, samples=12, up=(0, 0.2, 1), aspect=0.20)
            A.add(p.rotate(y=i * 60 + off), col, 'metal')
    for i in range(3):
        A.add(sweep([(0, 2.0, 0.03), (0, 2.5, 0.07), (0, 2.74, 0.16)], [0.03, 0.035, 0.05], seg=8, samples=8).rotate(y=i * 120), 0xE0632E)
    for i in range(4):  # spouts
        A.add(sweep([(0, 0.95, 0.30), (0, 1.02, 0.62), (0, 0.92, 0.80)], [0.08, 0.075, 0.09], seg=8, samples=8).rotate(y=i * 90 + 45), BRASS, 'metal')
    return A


def pear(size=1.0):
    return lathe([(0.02, -0.105), (0.075, -0.09), (0.098, -0.03), (0.078, 0.04), (0.045, 0.09), (0.03, 0.125), (0.005, 0.135)], 9).scale(size)


def stall():
    A = Asset('stall')
    A.add(box(2.5, 0.72, 1.05, 0.04).move(0, 0.40, 0), TIMBER_LT)
    for i in range(6):
        A.add(box(0.36, 0.60, 0.04, 0.012).move(-1.0 + i * 0.4, 0.42, 0.54), (0xB97F48, 0xA8713F)[i % 2])
    A.add(box(2.7, 0.10, 1.28, 0.03).move(0, 0.84, 0), TIMBER)
    for s in (-1, 1):
        for z in (-0.55, 0.55):
            A.add(cyl(0.05, 2.3, 10, bevel=0.01).move(s * 1.26, 1.15, z), TIMBER)
    # Cloth roof with a gentle ridge.
    n, rows = 28, 10
    for k, col in ((0, 0xE8953A), (1, CREAM)):
        v = []
        for r in range(rows + 1):
            for c in range(n + 1):
                u, t = c / n - 0.5, r / rows - 0.5
                e = abs(math.sin(math.pi * (u + 0.5) * 7)) * 0.05 if r in (0, rows) else 0
                v.append((u * 3.0, 2.62 - abs(t) * 0.62 - 0.05 * math.cos(u * 6.28) - (0.16 + e if r in (0, rows) else 0), (t if 0 < r < rows else math.copysign(0.41, t)) * 2.0))
        f = [(r * (n + 1) + c, (r + 1) * (n + 1) + c, (r + 1) * (n + 1) + c + 1, r * (n + 1) + c + 1) for r in range(rows) for c in range(n) if c // 4 % 2 == k]
        A.add(Mesh(v, f), col, ao=0.35)
        A.add(Mesh(np.array(v) - [0, 0.018, 0], [q[::-1] for q in f]), shade(col, 0.8), ink=False, ao=0.35)
    rng = np.random.default_rng(8)
    for cx, kind in ((-0.82, 0), (0.0, 1), (0.82, 0)):
        A.add(box(0.74, 0.24, 0.90, 0.02, top=(1.08, 1.05)).rotate(x=12).move(cx, 1.02, 0.02), 0xC08A50)
        for r in range(4):
            for c in range(3):
                x, z = cx - 0.23 + c * 0.23 + rng.uniform(-0.02, 0.02), 0.34 - r * 0.22
                y = 1.17 + (0.34 - z) * 0.20 + 0.03 * (c == 1)
                if kind:
                    A.add(ball(0.10, seg=9, rings=7).move(x, y, z), 0xD8483A, ink=False)
                else:
                    A.add(pear(1.0).rotate(x=rng.uniform(-60, 60), z=rng.uniform(-50, 50)).move(x, y, z), (0xF2B632, 0xE8C44A)[(r + c) % 2], ink=False)
    A.add(box(0.5, 0.30, 0.03, 0.01).rotate(x=-8).move(0, 1.86, 0.60), 0x2F3A36)
    A.add(pear(1.1).scale(1, 1, 0.3).move(0, 1.86, 0.63), 0xF2B632, ink=False)
    return A


def bench():
    A = Asset('bench')
    for z in (-0.18, 0.0, 0.18):
        A.add(box(2.0, 0.07, 0.15, 0.02).move(0, 0.50, z + 0.03), TIMBER_LT)
    for y in (0.74, 0.94):
        A.add(box(2.0, 0.14, 0.06, 0.02).rotate(x=-10).move(0, y, -0.27 - (y - 0.7) * 0.18), TIMBER_LT)
    for s in (-1, 1):
        A.add(sweep([(s * 0.82, 0.0, 0.30), (s * 0.82, 0.22, 0.20), (s * 0.82, 0.44, 0.22), (s * 0.82, 0.45, -0.20), (s * 0.82, 1.05, -0.36)], 0.045, seg=8, samples=22, up=(1, 0, 0), power=3), COPPER, 'metal')
        A.add(sweep([(s * 0.82, 0.42, -0.18), (s * 0.82, 0.20, -0.22), (s * 0.82, 0.0, -0.36)], 0.045, seg=8, samples=8, up=(1, 0, 0), power=3), COPPER, 'metal')
        A.add(sweep([(s * 0.82, 0.80, -0.30), (s * 0.82, 0.80, 0.05), (s * 0.82, 0.70, 0.22), (s * 0.82, 0.46, 0.22)], 0.038, seg=8, samples=14, up=(1, 0, 0)), COPPER, 'metal')
    return A


def barrel():
    A = Asset('barrel')
    b = lathe([(0.33, 0), (0.40, 0.25), (0.43, 0.5), (0.40, 0.75), (0.33, 1.0), (0.30, 1.0), (0.30, 0.95), (0.01, 0.95)], 20)
    b.shade = [(1.0, 0.86)[(i // 2) % 2] for i in range(len(b.f))]
    A.add(b, TIMBER_LT)
    for y, r in ((0.10, 0.362), (0.32, 0.418), (0.68, 0.418), (0.90, 0.362)):
        A.add(lathe([(r, -0.035), (r + 0.018, 0), (r, 0.035)], 24).move(0, y, 0), IRON, 'metal')
    return A


def crates():
    A = Asset('crates')
    for x, y, z, s, a in ((0, 0, 0, 0.78, 8), (0.05, 0.78, 0.02, 0.60, -14), (0.80, 0, 0.12, 0.62, 22)):
        B = Asset('c')
        B.add(box(s * 0.94, s * 0.94, s * 0.94, 0.02).move(0, s / 2, 0), 0xB98550)
        for sx in (-1, 1):
            for sz in (-1, 1):
                B.add(box(0.10 * s + 0.03, s, 0.10 * s + 0.03, 0.015).move(sx * s * 0.46, s / 2, sz * s * 0.46), TIMBER_LT)
            for yy in (0.06, 0.94):
                B.add(box(s, 0.10 * s, 0.07, 0.012).move(0, s * yy, sx * s * 0.47), TIMBER_LT)
                B.add(box(0.07, 0.10 * s, s, 0.012).move(sx * s * 0.47, s * yy, 0), TIMBER_LT)
        A.merge(B, (x, y, z), a)
    return A


def planter():
    A = Asset('planter')
    A.add(lathe([(0.30, 0), (0.42, 0.10), (0.46, 0.45), (0.54, 0.52), (0.54, 0.62), (0.44, 0.62), (0.42, 0.54), (0.01, 0.54)], 20, 0.015), 0xC9683E)
    A.add(torus(0.475, 0.03, 20, 6).move(0, 0.36, 0), CREAM)
    for m, c in sprout(4, 0.95, 0.42):
        A.add(m, c)
    rng = np.random.default_rng(3)
    for i in range(12):
        a, y = rng.uniform(0, 6.28), rng.uniform(0.75, 1.5)
        A.add(ball(0.065, seg=7, rings=5).move(math.sin(a) * 0.36, y, math.cos(a) * 0.36), SAFFRON, ink=False)
    return A


def lamp():
    A = Asset('lamp')
    A.add(lathe([(0.24, 0), (0.24, 0.10), (0.16, 0.16), (0.13, 0.42), (0.075, 0.52), (0.055, 1.6), (0.085, 1.64), (0.085, 1.72), (0.05, 1.76), (0.045, 2.9), (0.07, 2.94), (0.02, 3.1)], 14, 0.008), IRON, 'metal')
    A.add(sweep([(0, 2.75, 0), (0, 3.12, 0.10), (0, 3.26, 0.36), (0, 3.14, 0.55)], 0.028, seg=8, samples=14), IRON, 'metal')
    A.add(sweep([(0, 2.45, 0.03), (0, 2.75, 0.22), (0, 3.18, 0.28)], 0.016, seg=6, samples=10), IRON, 'metal')
    A.add(lathe([(0.03, 0.16), (0.17, 0.02), (0.20, -0.02), (0.02, -0.02)], 14).move(0, 3.02, 0.55), COPPER, 'metal')
    A.add(ball(0.145, 0.19, 0.145, 14, 10).move(0, 2.84, 0.55), WARM, 'glow')
    A.add(lathe([(0.10, 0.03), (0.06, -0.05), (0.01, -0.09)], 12).move(0, 2.66, 0.55), COPPER, 'metal')
    for i in range(4):
        a = i * math.pi / 2 + 0.78
        A.add(sweep([(math.sin(a) * 0.15, 3.0, 0.55 + math.cos(a) * 0.15), (math.sin(a) * 0.165, 2.84, 0.55 + math.cos(a) * 0.165), (math.sin(a) * 0.09, 2.67, 0.55 + math.cos(a) * 0.09)], 0.010, seg=5, samples=7), IRON, 'metal')
    return A


def gate():
    """Posts 1.1 m wide at x = +-3.6; the name board hangs at y 3.55."""
    A = Asset('gate')
    for s in (-1, 1):
        x = s * 3.6
        A.add(box(1.50, 0.7, 1.50, 0.08).move(x, 0.25, 0), STONE_DK)
        rng = np.random.default_rng(5 + s)
        for i in range(8):
            k = 1.10 - i * 0.015
            A.add(box(k + rng.uniform(-0.03, 0.05), 0.52, k + rng.uniform(-0.03, 0.05), 0.06).move(x, 0.82 + i * 0.52, 0), (STONE, 0xC7BBA5, 0xAEA28D)[i % 3])
        A.add(box(1.44, 0.26, 1.44, 0.07).move(x, 5.05, 0), STONE_DK)
        A.add(box(1.06, 0.9, 1.06, 0.05).move(x, 5.6, 0), 0xF3E2C0)
        for a in range(0, 360, 90):
            A.add(slab(arch(0.44, 0.62), 0.08, 0).move(0, 5.28, 0.52).rotate(y=a).move(x, 0, 0), WARM, 'glow')
        dome(A, 0.66, 6.08, COPPER, COPPER_LT, x=x, h=1.1)
        # Banner hanging on the outer faces.
        for z in (-1, 1):
            b = slab([(-0.30, 0), (0.30, 0), (0.30, -1.7), (0, -2.05), (-0.30, -1.7)], 0.04, 0.008).subdivide(2)
            b.warp(lambda a, y, zz: (a, y, zz + 0.05 * math.sin(y * 3.2))).move(x, 4.55, z * 0.70)
            A.add(b, 0xD9653A)
            A.add(cyl(0.035, 0.78, 8, bevel=0.005).rotate(z=90).move(x, 4.58, z * 0.70), BRASS, 'metal')
            for k in range(6):
                A.add(ball(0.05, 0.13, 0.02, 8, 6).move(0, 0.13, 0).rotate(z=k * 60).move(x, 3.75, z * 0.745), 0xFFD25A, ink=False)
    path = [(-3.1, 4.55, 0), (-1.8, 5.05, 0), (0, 5.25, 0), (1.8, 5.05, 0), (3.1, 4.55, 0)]
    A.add(sweep(path, 0.26, seg=12, samples=24, up=(0, 0, 1), aspect=1.1, power=5), TIMBER)
    A.add(sweep([(x, y + 0.30, z) for x, y, z in path], 0.12, seg=8, samples=24, up=(0, 0, 1), aspect=3.2, power=5), 0xD9653A)
    A.add(box(5.5, 1.36, 0.13, 0.05).move(0, 3.55, 0), TIMBER)
    A.add(sweep([(-2.75, 4.26, 0), (0, 4.36, 0), (2.75, 4.26, 0)], 0.07, seg=8, samples=12), BRASS, 'metal')
    for x in (-2.2, 2.2):
        A.add(cyl(0.03, 0.7, 6, bevel=0).move(x, 4.55, 0), IRON, 'metal')
    return A


def pennant():
    """One small flag with its length of cord; the game strings and tints them."""
    A = Asset('pennant')
    f = slab([(-0.24, 0), (0.24, 0), (0, -0.52)], 0.02, 0).subdivide(2)
    f.warp(lambda x, y, z: (x, y, z + 0.06 * math.sin(y * 7 + x * 3)))
    A.add(f, 0xFFFFFF)
    return A


def build(only=None):
    jobs = [(shop, (i, *s)) for i, s in enumerate(SHOPS)]
    for fn, args in jobs:
        if only and args[1] not in only:
            continue
        fn(*args).build(ao_range=0.9, ground=True, gradient=0.10, rays=20)
    if only and 'props' not in only:
        return
    fountain().build(ao_range=0.8, ground=True)
    gate().build(ao_range=0.8, ground=True)
    for A in (stall(), bench(), barrel(), crates(), planter(), lamp()):
        A.build(ao_range=0.45, ground=True)
    pennant().build(ao_strength=0, gradient=0)


if __name__ == '__main__':
    import export
    export.reset()
    build()
    export.save('town.glb')
