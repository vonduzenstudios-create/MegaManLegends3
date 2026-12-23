"""The ruin: a hillside gate and the vault beneath it.

The people who built it carved six-petalled crocuses into everything, the
same flower as the fountain in Saffron Rise. Outside is sun-bleached stone
under moss; inside is a kit of slate blocks, brass and cold light that
src/game/level/ruinInterior.ts assembles to fit each room. Fronts face +Z.
"""
import math

import numpy as np

from export import Asset
from nature import blade_fan, two_sided
from shapes import Mesh, ball, blob, box, cyl, join, lathe, ring, slab, sweep, torus

SAND = (0xC9BA9A, 0xBDAC8B, 0xD4C7AA, 0xB4A486)
SAND_DK = 0x91826B
SLATE = (0x5C6484, 0x535A79, 0x666F8F, 0x4D5470)
SLATE_DK = 0x343A54
PALE = 0xA9AFC4
BRASS = 0xC9953F
BRASS_DK = 0x8E6430
LIGHT = 0x7DF3E4
MOSS = (0x6FA246, 0x82B552, 0x5C8E3E)


def petal(w, h, n=9):
    """Outline of a crocus petal standing on the origin."""
    side = [(math.sin(math.pi * t) ** 0.8 * (1 - 0.35 * t) * w / 2, t * h) for t in np.linspace(0, 1, n)]
    return side[:-1] + [(0, h)] + [(-x, y) for x, y in side[1:-1]][::-1]


def flower(A, x, y, z, r, color, mat='matte', depth=0.08, petals=6, turn=0.0, inner=0.16, **k):
    for i in range(petals):
        p = slab(petal(r * 0.72, r * (1 - inner)), depth, min(0.02, depth * 0.3), 1)
        A.add(p.move(0, r * inner, 0).rotate(z=turn + i * 360 / petals).move(x, y, z), color, mat, **k)


def courses(A, x, z, w, d, y0, y1, palette, rng, step=0.62, jitter=0.05, split=True, bevel=0.05):
    """Stack weathered blocks into a pier."""
    n = max(1, round((y1 - y0) / step))
    h = (y1 - y0) / n
    for i in range(n):
        ww, dd = w + rng.uniform(-jitter, jitter), d + rng.uniform(-jitter, jitter)
        y = y0 + (i + 0.5) * h
        if split and i % 2:
            k = rng.uniform(0.36, 0.64)
            for a, b in ((-0.5, k - 0.5), (k - 0.5, 0.5)):
                A.add(box(ww * (b - a) - 0.015, h - 0.012, dd, bevel, 1).move(x + ww * (a + b) / 2, y, z), palette[rng.integers(len(palette))])
        else:
            A.add(box(ww, h - 0.012, dd, bevel, 1).move(x, y, z), palette[rng.integers(len(palette))])


def moss(A, x, y, z, sx, sz, seed, sy=0.16):
    rng = np.random.default_rng(seed)
    for i in range(4):
        a, r = rng.uniform(0, 6.28), rng.uniform(0, 0.55)
        A.add(blob(1, seed + i, 0.2, 2).scale(sx * rng.uniform(0.4, 0.62), sy * rng.uniform(0.8, 1.3), sz * rng.uniform(0.4, 0.62))
              .move(x + math.sin(a) * r * sx, y, z + math.cos(a) * r * sz), MOSS[(seed + i) % 3])


def vine(A, x, y, z, length, seed):
    rng = np.random.default_rng(seed)
    pts = [(x + 0.10 * math.sin(i * 1.3 + seed), y - length * i / 5, z + 0.04 * math.cos(i * 2 + seed)) for i in range(6)]
    A.add(sweep(pts, [0.035, 0.03, 0.028, 0.022, 0.018, 0.01], seg=5, samples=12), 0x5A7A3A)
    for i in range(int(length * 6)):
        t = rng.uniform(0.03, 1)
        k = min(4, int(t * 5))
        p = np.array(pts[k]) + (np.array(pts[k + 1]) - pts[k]) * (t * 5 - k)
        s = rng.uniform(0.09, 0.15)
        leaf = slab(petal(s * 1.3, s * 1.9, 5), 0.015, 0).rotate(x=rng.uniform(110, 160), y=rng.uniform(-70, 70))
        A.add(leaf.move(p[0], p[1], p[2] + 0.04), MOSS[i % 3], ink=False)


def facade():
    """Piers 2.2 m square at x = +-3.3, a 4.2 m doorway up to y 5.8."""
    A = Asset('ruin_facade')
    rng = np.random.default_rng(4)
    for s in (-1, 1):
        x = s * 3.3
        A.add(box(2.7, 0.75, 2.7, 0.10, 1).move(x, 0.2, 0), SAND_DK)
        A.add(box(2.45, 0.22, 2.45, 0.06, 1).move(x, 0.66, 0), SAND[2])
        courses(A, x, 0, 2.12, 2.12, 0.77, 6.2, SAND, rng, 0.68)
        # An inlaid channel of light framed in brass climbs each pier.
        A.add(box(0.62, 4.5, 0.10, 0.03, 1).move(x, 3.35, 1.06), SAND_DK)
        for sx in (-1, 1):
            A.add(box(0.07, 4.4, 0.07, 0.015, 1).move(x + sx * 0.22, 3.35, 1.11), BRASS, 'metal')
        for i in range(5):
            A.add(slab(petal(0.26, 0.66), 0.04, 0).move(x, 1.42 + i * 0.80, 1.115), LIGHT, 'glow')
        A.add(box(2.5, 0.34, 2.5, 0.09, 1).move(x, 6.36, 0), SAND[2])
        A.add(box(2.72, 0.3, 2.72, 0.09, 1).move(x, 6.66, 0), SAND_DK)
        # Wing walls run back into the hill.
        for i, (h, z) in enumerate(((5.2, -0.9), (3.9, -1.0), (2.7, -1.1))):
            courses(A, s * (5.1 + i * 1.35), z, 1.32, 1.7, -0.8, h, SAND, rng, 0.66, 0.08)
            moss(A, s * (5.1 + i * 1.35), h, z, 0.9, 0.9, 20 + i + s * 5)
        # Petal-crowned finials on the piers.
        A.add(lathe([(0.95, 6.8), (0.95, 7.0), (0.5, 7.12), (0.42, 8.55), (0.62, 8.66), (0.62, 8.8), (0.30, 8.9)], 12, 0.03, 1).move(x, 0, 0), SAND[0])
        for i in range(6):
            p = slab(petal(0.55, 1.05), 0.10, 0.02, 1).rotate(x=20).move(0, 8.75, 0.26).rotate(y=i * 60)
            A.add(p.move(x, 0, 0), BRASS, 'metal')
        A.add(ball(0.26, 0.5, 0.26, 10, 8).move(x, 9.25, 0), LIGHT, 'glow')
        vine(A, x - s * 0.75, 6.5, 1.32, 2.6, 3 + s)
        vine(A, x + s * 0.65, 6.5, 1.34, 1.5, 8 + s)
        moss(A, x + s * 0.4, 6.84, 0.7, 1.1, 0.8, 40 + s)
    # Back wall, seen only above and around the slab.
    A.add(box(4.6, 8.0, 2.6, 0.04, 1).move(0, 3.2, -1.7), SAND_DK)
    # Doorway: stepped inner jambs and a corbelled arch.
    for s in (-1, 1):
        A.add(box(0.30, 5.5, 1.0, 0.05, 1).move(s * 2.1, 3.1, 0.55), SAND[2])
        A.add(box(0.10, 5.4, 0.10, 0.02, 1).move(s * 1.95, 3.1, 1.06), BRASS, 'metal')
    A.add(box(4.5, 0.62, 1.1, 0.08, 1).move(0, 6.08, 0.55), SAND[2])
    A.add(box(4.3, 0.10, 0.10, 0.02, 1).move(0, 5.74, 1.08), BRASS, 'metal')
    # Lintel blocks with a line of light beneath the cornice.
    for i in range(5):
        A.add(box(1.86, 1.02, 2.7, 0.08, 1).move((i - 2) * 1.88, 7.3, -0.15 + rng.uniform(-0.03, 0.03)), SAND[(i * 2 + 1) % 4])
    A.add(box(6.4, 0.13, 0.08, 0).move(0, 6.98, 1.22), LIGHT, 'glow')
    A.add(box(4.6, 0.32, 3.0, 0.09, 1).move(0, 7.96, -0.1), SAND_DK)
    # The crest: a half-open crocus rising like a sun over the door.
    for i, a in enumerate((-72, -48, -24, 0, 24, 48, 72)):
        h = (1.7, 2.2, 2.6, 2.9, 2.6, 2.2, 1.7)[i]
        p = slab(petal(1.05, h), 0.42, 0.07, 1).rotate(z=-a).move(0, 7.95, 0.25 - abs(a) * 0.004)
        A.add(p, SAND[(i + 2) % 4])
        A.add(slab(petal(0.42, h * 0.62), 0.05, 0.012, 1).move(0, h * 0.24, 0).rotate(z=-a).move(0, 7.95, 0.49 - abs(a) * 0.004), BRASS, 'metal')
    A.add(cyl(0.62, 0.4, 20, bevel=0.05).rotate(x=90).move(0, 8.15, 0.55), SAND_DK)
    A.add(ball(0.36, 0.36, 0.14, 16, 8).move(0, 8.15, 0.76), LIGHT, 'glow')
    moss(A, -1.7, 8.14, 0.7, 1.0, 0.7, 61)
    moss(A, 1.9, 8.14, 0.5, 0.8, 0.9, 65)
    vine(A, 1.1, 6.4, 1.14, 0.9, 71)
    vine(A, -1.5, 6.4, 1.14, 1.3, 73)
    # Forecourt and steps; heights match the colliders.
    for i in range(4):
        for j in range(3):
            A.add(box(2.22, 1.4, 1.98, 0.05, 1).move((i - 1.5) * 2.25, -0.3 + rng.uniform(-0.02, 0.0), 2.0 * j - 0.2), SAND[(i * 2 + j) % 4])
    for i in range(3):
        for j in range(3):
            A.add(box(1.64, 0.3 * (i + 1) + 0.9, 0.98, 0.05, 1).move((j - 1) * 1.66, 0.15 * (i + 1) - 0.45, 4.4 - i), SAND[(i + j * 2) % 4])
    rng2 = np.random.default_rng(12)
    for x, z in ((-3.9, 4.7), (4.0, 4.8), (-2.9, 4.95), (2.9, 4.9), (4.6, 1.6), (-4.6, 2.2)):
        A.add(two_sided(blade_fan(9, 0.5, 0.06, 0.8, int(rng2.integers(1, 99)), splay=0.7)).move(x, 0.1, z), MOSS[1], ink=False)
    return A


def door():
    """The sealed slab, 4.2 x 5.4 m, its face at z 0.6."""
    A = Asset('ruin_door')
    A.add(box(4.16, 5.4, 0.5, 0.04, 1).move(0, 3.1, 0.25), SLATE_DK)
    for sx in (-1, 1):
        for i, (y, h) in enumerate(((1.06, 1.2), (5.28, 0.92))):
            A.add(box(1.96, h, 0.16, 0.05, 1).move(sx * 1.02, y, 0.53), SLATE[(i + (sx > 0)) % 4])
        for i in range(3):
            A.add(box(0.72, 0.86, 0.16, 0.05, 1).move(sx * 1.66, 2.25 + i * 0.92 + 0.02, 0.53), SLATE[(i * 2 + (sx > 0)) % 4])
    A.add(torus(1.38, 0.13, 40, 8).rotate(x=90).move(0, 3.2, 0.55), BRASS, 'metal')
    A.add(cyl(1.32, 0.12, 40, bevel=0.02).rotate(x=90).move(0, 3.2, 0.50), SLATE_DK)
    flower(A, 0, 3.2, 0.58, 1.2, BRASS, 'metal', 0.09, inner=0.42)
    for y in (0.62, 5.62):
        A.add(box(3.9, 0.10, 0.08, 0.02, 1).move(0, y, 0.60), BRASS, 'metal')
    for sx in (-1, 1):
        for y in (1.05, 5.28):
            flower(A, sx * 1.02, y, 0.63, 0.32, PALE, depth=0.05)

    R = Asset('ruin_ring')
    R.add(torus(1.06, 0.05, 44, 6).rotate(x=90), LIGHT, 'glow')
    for i in range(12):
        R.add(slab(petal(0.13, 0.20, 5), 0.05, 0).move(0, 1.12, 0).rotate(z=i * 30), LIGHT, 'glow')
    C = Asset('ruin_core')
    C.add(gem(0.40, 0.52, 6, 5), LIGHT, 'glow')
    return A, R, C


def gem(r, h, n=6, seed=0, base=0.35):
    """A cut crystal; each facet gets its own brightness."""
    rng = np.random.default_rng(seed)
    v = [(0, h, 0), (0, -h, 0)]
    for y, k in ((h * 0.38, 1.0), (-h * base, 0.9)):
        v += [(math.sin(2 * math.pi * i / n) * r * k, y, math.cos(2 * math.pi * i / n) * r * k) for i in range(n)]
    f = []
    for i in range(n):
        j = (i + 1) % n
        f += [(0, 2 + i, 2 + j), (2 + i, 2 + n + i, 2 + n + j, 2 + j), (1, 2 + n + j, 2 + n + i)]
    m = Mesh(v, f).outward()
    # Split the vertices so facets stay crisp.
    vv, ff = [], []
    for face in m.f:
        ff.append(tuple(range(len(vv), len(vv) + len(face))))
        vv += [m.v[i] for i in face]
    return Mesh(vv, ff, [rng.uniform(0.55, 1.25) for _ in ff])


def column(name, h, seed, whole=False):
    A = Asset(name)
    rng = np.random.default_rng(seed)
    A.add(box(1.5, 0.9, 1.5, 0.07, 1).move(0, -0.2, 0), SAND_DK)
    n = max(2, round((h - 0.3) / 0.7))
    for i in range(n):
        r = 0.56 - i * 0.012
        hh = (h - 0.3) / n
        pts = [(r + 0.035 * math.cos(a * 10)) for a in np.linspace(0, 2 * math.pi, 40, endpoint=False)]
        out = [(math.sin(a) * p, math.cos(a) * p) for a, p in zip(np.linspace(0, 2 * math.pi, 40, endpoint=False), pts)]
        drum = slab(out, hh - 0.02, 0).rotate(x=-90).rotate(y=rng.uniform(0, 30))
        if i == n - 1 and not whole:
            drum.warp(lambda x, y, z: (x, y + (0.32 * x + 0.22 * z if y > 0 else 0), z))
        A.add(drum.move(rng.uniform(-0.03, 0.03), 0.3 + (i + 0.5) * hh, rng.uniform(-0.03, 0.03)), SAND[(i + seed) % 4])
    if whole:
        A.add(box(1.4, 0.3, 1.4, 0.06, 1).move(0, h + 0.1, 0), SAND[2])
        flower(A, 0, h + 0.1, 0.70, 0.17, BRASS, 'metal', 0.05)
        moss(A, 0, h + 0.26, 0, 0.8, 0.8, seed)
    else:
        moss(A, 0.1, h - 0.02, 0, 0.45, 0.45, seed, 0.1)
    vine(A, 0.1, h * 0.92, 0.58, h * 0.55, seed)
    return A


def rubble(name, seed, palette):
    A = Asset(name)
    rng = np.random.default_rng(seed)
    for i in range(4):
        s = (0.5, 0.3, 0.24, 0.16)[i]
        a = i * 1.9 + seed
        m = box(s * 1.5, s, s * 1.1, 0.05, 1).rotate(rng.uniform(-14, 14), rng.uniform(0, 90), rng.uniform(-14, 14))
        A.add(m.move(math.sin(a) * (0.5 if i else 0), s * 0.42, math.cos(a) * (0.45 if i else 0)), palette[(seed + i) % len(palette)])
    return A


# --- the vault kit ----------------------------------------------------------

def blocks(A, x0, x1, y0, y1, rows, rng, z=0.0, depth=0.24):
    h = (y1 - y0) / rows
    for r in range(rows):
        cuts = [x0, x0 + (x1 - x0) * rng.uniform(0.28, 0.45), x0 + (x1 - x0) * rng.uniform(0.58, 0.8), x1]
        if r % 2:
            cuts.pop(rng.integers(1, 3))
        for a, b in zip(cuts, cuts[1:]):
            A.add(box(b - a - 0.02, h - 0.02, depth, 0.035, 1).move((a + b) / 2, y0 + (r + 0.5) * h, z - depth / 2 + rng.uniform(-0.03, 0.03)),
                  SLATE[rng.integers(4)])


def back(A, y0, y1):
    A.add(Mesh([(-1.5, y0, -0.12), (1.5, y0, -0.12), (1.5, y1, -0.12), (-1.5, y1, -0.12)], [(0, 1, 2, 3)]), 0x1D2134, ink=False)


def walls():
    """Three-metre wall bays; z = 0 is the plane you bump into."""
    out = []
    for v in range(2):
        A = Asset(f'vault_low{v}')
        rng = np.random.default_rng(30 + v)
        back(A, 0, 3)
        A.add(box(2.99, 0.42, 0.40, 0.06, 1).move(0, 0.21, -0.08), SLATE_DK)
        blocks(A, -1.5, 1.5, 0.42, 1.42, 1 + v, rng)
        for y in (1.47, 1.77):
            A.add(box(3.0, 0.07, 0.16, 0.015, 1).move(0, y, -0.02), BRASS, 'metal')
        A.add(box(3.0, 0.23, 0.04, 0).move(0, 1.62, -0.10), 0x1D2134, ink=False)
        # The light runs in the groove, broken up by petals.
        A.add(box(3.0, 0.07, 0.03, 0).move(0, 1.62, -0.055), LIGHT, 'glow')
        A.add(slab(petal(0.20, 0.24, 6), 0.05, 0).rotate(z=90).move(0.12, 1.62, -0.03), LIGHT, 'glow')
        blocks(A, -1.5, 1.5, 1.82, 3.0, 2, rng)
        out.append(A)
        B = Asset(f'vault_high{v}')
        back(B, 0, 3)
        if v:
            blocks(B, -1.5, 1.5, 0, 0.6, 1, rng)
            blocks(B, -1.5, 1.5, 2.4, 3.0, 1, rng)
            for s in (-1, 1):
                B.add(box(0.5, 1.78, 0.24, 0.035, 1).move(s * 1.24, 1.5, -0.12), SLATE[1])
            B.add(box(1.94, 1.78, 0.14, 0.03, 1).move(0, 1.5, -0.13), SLATE_DK)
            flower(B, 0, 1.5, -0.03, 0.82, SLATE[2], depth=0.12)
            B.add(cyl(0.15, 0.12, 12, bevel=0.02, bseg=1).rotate(x=90).move(0, 1.5, 0.0), BRASS, 'metal')
        else:
            blocks(B, -1.5, 1.5, 0, 3.0, 4, rng)
        out.append(B)
    B = Asset('buttress_foot')
    B.add(box(1.10, 0.55, 0.74, 0.07, 1).move(0, 0.27, 0.30), SLATE_DK)
    B.add(box(0.98, 0.22, 0.66, 0.05, 1).move(0, 0.65, 0.29), PALE)
    S = Asset('buttress_shaft')  # one metre tall; stretched to the ceiling
    S.add(box(0.80, 1.0, 0.54, 0.05, 1).move(0, 0.5, 0.27), SLATE[0])
    for s in (-1, 1):
        S.add(box(0.05, 1.0, 0.05, 0.01, 1).move(s * 0.22, 0.5, 0.545), BRASS_DK, 'metal')
    C = Asset('buttress_head')
    C.add(box(0.96, 0.18, 0.66, 0.04, 1).move(0, 0.09, 0.30), BRASS, 'metal')
    C.add(box(1.05, 0.5, 0.95, 0.07, 1, top=(1.1, 1.3), shift=(0, 0.12)).move(0, 0.42, 0.40), SLATE[2])
    for s in (-1, 1):
        C.add(slab(petal(0.34, 0.42, 6), 0.05, 0.01, 1).move(s * 0.22, 0.20, 0.90), PALE)
    beam = Asset('vault_beam')  # one metre along X
    beam.add(box(1.0, 0.55, 0.80, 0.0).move(0, -0.27, 0), SLATE[1])
    beam.add(box(1.0, 0.08, 0.50, 0.0).move(0, -0.57, 0), BRASS_DK, 'metal')
    roof = Asset('vault_roof')  # four metres square, faces down
    roof.add(Mesh([(-2, 0, -2), (2, 0, -2), (2, 0, 2), (-2, 0, 2)], [(0, 1, 2, 3)]), 0x232840, ink=False)
    for a in range(4):
        roof.add(slab([(-2, -2), (2, -2), (1.62, -1.62), (-1.62, -1.62)], 0.22, 0).rotate(x=90).rotate(y=a * 90).move(0, -0.11, 0), SLATE_DK)
    jamb = Asset('vault_jamb')  # one metre tall
    jamb.add(box(0.55, 1.0, 0.42, 0.05, 1).move(0, 0.5, 0.10), PALE)
    jamb.add(box(0.08, 1.0, 0.08, 0.015, 1).move(0.15, 0.5, 0.33), BRASS, 'metal')
    lintel = Asset('vault_lintel')  # spans one metre
    lintel.add(box(1.0, 0.60, 0.46, 0.0).move(0, 0.30, 0.12), PALE)
    lintel.add(box(1.0, 0.09, 0.09, 0.0).move(0, 0.12, 0.36), BRASS, 'metal')
    key = Asset('vault_key')
    key.add(slab([(-0.42, -0.1), (0.42, -0.1), (0.58, 0.86), (-0.58, 0.86)], 0.62, 0.05, 1).move(0, 0, 0.14), SLATE[2])
    flower(key, 0, 0.40, 0.47, 0.30, BRASS, 'metal', 0.06)
    key.add(ball(0.09, 0.09, 0.05, 10, 6).move(0, 0.40, 0.50), LIGHT, 'glow')
    return out + [B, S, C, beam, roof, jamb, lintel, key]


def pillar(name, w, h, seed, collar):
    A = Asset(name)
    rng = np.random.default_rng(seed)
    A.add(box(w * 1.24, 0.6, w * 1.24, 0.09, 1).move(0, 0.3, 0), SLATE_DK)
    A.add(box(w * 1.10, 0.24, w * 1.10, 0.06, 1).move(0, 0.72, 0), BRASS, 'metal')
    courses(A, 0, 0, w * 0.96, w * 0.96, 0.84, collar - 0.35, SLATE, rng, 0.8, 0.02)
    A.add(box(w * 0.88, 0.70, w * 0.88, 0.02, 1).move(0, collar, 0), 0x1D2134)
    A.add(box(w * 0.90, 0.34, w * 0.90, 0).move(0, collar, 0), LIGHT, 'glow')
    for a in range(4):  # brass petals cage the lamp
        for i in range(3):
            A.add(slab(petal(w * 0.30, 0.66, 6), 0.07, 0.015, 1).move((i - 1) * w * 0.31, collar - 0.33, w * 0.485).rotate(y=a * 90), BRASS, 'metal')
    courses(A, 0, 0, w * 0.96, w * 0.96, collar + 0.35, h - 1.3, SLATE, rng, 1.0, 0.02)
    A.add(box(w * 1.06, 0.2, w * 1.06, 0.05, 1).move(0, h - 1.2, 0), BRASS, 'metal')
    A.add(box(w * 1.0, 1.1, w * 1.0, 0.08, 1, top=(1.45, 1.45)).move(0, h - 0.55, 0), SLATE[2])
    return A


def furnishings():
    step = Asset('vault_step')
    for i in range(3):
        step.add(box(1.98, 0.6, 0.54, 0.03, 1).move((i - 1) * 2.0, -0.3, 0), SLATE[i + 1])
    step.add(box(5.9, 0.04, 0.06, 0.01, 1).move(0, -0.01, 0.25), BRASS_DK, 'metal')

    ledge = Asset('vault_ledge')  # 6 x 1.6 x 8, with a lower step on its -X side
    rng = np.random.default_rng(9)
    for i in range(3):
        for j in range(4):
            ledge.add(box(1.98, 0.42, 1.98, 0.05, 1).move((i - 1) * 2, 1.39, (j - 1.5) * 2), SLATE[rng.integers(4)])
    ledge.add(box(5.7, 1.2, 7.7, 0.04, 1).move(0, 0.6, 0), SLATE_DK)
    for z in np.arange(-3.4, 3.5, 0.85):
        ledge.add(slab(petal(0.5, 0.75, 6), 0.08, 0.015, 1).rotate(y=-90).move(-2.88, 0.32, z), SLATE[2])
    for x in np.arange(-2.4, 2.5, 0.8):
        ledge.add(slab(petal(0.5, 0.75, 6), 0.08, 0.015, 1).rotate(y=180).move(x, 0.32, -3.88), SLATE[2])
    ledge.add(box(5.8, 0.06, 0.06, 0).move(0, 1.14, -3.92), LIGHT, 'glow')
    ledge.add(box(0.06, 0.06, 7.8, 0).move(-2.92, 1.14, 0), LIGHT, 'glow')
    for j in range(3):
        ledge.add(box(2.48, 0.8, 1.64, 0.05, 1).move(-4.25, 0.4, 0.5 + (j - 1) * 1.67), SLATE[j])

    cover = Asset('vault_tomb')  # 2.2 x 1 x 1
    cover.add(box(2.1, 0.16, 0.96, 0.03, 1).move(0, 0.08, 0), SLATE_DK)
    cover.add(box(1.96, 0.56, 0.84, 0.05, 1).move(0, 0.42, 0), SLATE[0])
    cover.add(box(2.2, 0.32, 1.0, 0.08, 1, top=(0.88, 0.7)).move(0, 0.84, 0), PALE)
    for s in (-1, 1):
        for i in range(4):
            cover.add(slab(petal(0.34, 0.44, 6), 0.05, 0.012, 1).rotate(y=0 if s > 0 else 180).move((i - 1.5) * 0.46, 0.20, s * 0.43), SLATE[2])
    cover.add(box(1.4, 0.05, 0.16, 0.015, 1).move(0, 1.0, 0), BRASS, 'metal')

    pad = Asset('vault_pad')
    pad.add(lathe([(1.5, 0), (1.42, 0.07), (0.01, 0.07)], 36), SLATE_DK)
    pad.add(torus(1.28, 0.045, 40, 6, flat=0.6).move(0, 0.08, 0), BRASS, 'metal')
    for i in range(6):
        pad.add(slab(petal(0.62, 0.86), 0.04, 0).move(0, 0.24, 0).rotate(x=90).rotate(y=i * 60).move(0, 0.085, 0), LIGHT, 'glow')
    pad.add(cyl(0.15, 0.06, 16, bevel=0).move(0, 0.08, 0), LIGHT, 'glow')

    glyph = Asset('arena_glyph')  # inlaid in the arena floor
    glyph.add(torus(9.0, 0.09, 90, 4, flat=0.3).move(0, 0.01, 0), LIGHT, 'glow')
    glyph.add(torus(8.55, 0.10, 90, 4, flat=0.3).move(0, 0.01, 0), BRASS, 'metal', ink=False)
    for i in range(6):
        out = petal(3.4, 5.6, 16)
        path = [(x, 0.012, y + 2.4) for x, y in out]
        glyph.add(sweep(path, 0.075, seg=4, closed=True, up=(0, 1, 0), aspect=0.3).rotate(y=i * 60), LIGHT, 'glow')
    glyph.add(torus(1.8, 0.08, 40, 4, flat=0.3).move(0, 0.01, 0), BRASS, 'metal', ink=False)

    gate = Asset('vault_gate')  # 8 x 6 x 0.8, centred
    gate.add(box(8.0, 6.0, 0.5, 0.03, 1), SLATE_DK)
    for z in (-1, 1):
        for i in range(5):
            gate.add(slab([(-0.68, -2.95), (0.68, -2.95), (0.68, 2.2), (0, 2.85), (-0.68, 2.2)], 0.16, 0.04, 1).move((i - 2) * 1.52, 0, z * 0.32), SLATE[(i * 2) % 4 if z > 0 else (i + 1) % 4])
            gate.add(slab(petal(0.7, 2.6), 0.06, 0.015, 1).move((i - 2) * 1.52, -0.9, z * 0.40), BRASS, 'metal')
            gate.add(slab(petal(0.22, 1.0), 0.03, 0).move((i - 2) * 1.52, -0.3, z * 0.435), LIGHT, 'glow')
    for i in range(5):
        gate.add(lathe([(0.22, 0), (0.18, -0.12), (0.01, -0.5)], 8).move((i - 2) * 1.52, -2.98, 0), BRASS, 'metal')

    chest = Asset('chest')
    chest.add(box(1.10, 0.52, 0.70, 0.04, 1).move(0, 0.34, 0), SLATE[1])
    chest.add(box(0.98, 0.10, 0.60, 0).move(0, 0.57, 0), 0x14172A, ink=False)
    for s in (-1, 1):
        chest.add(box(0.13, 0.56, 0.75, 0.025, 1).move(s * 0.43, 0.33, 0), BRASS, 'metal')
        for z in (-1, 1):
            chest.add(ball(0.10, 0.09, 0.10, 8, 6).move(s * 0.45, 0.06, z * 0.27), BRASS, 'metal')
    chest.add(box(1.14, 0.08, 0.74, 0.02, 1).move(0, 0.56, 0), BRASS, 'metal')
    lid = Asset('chest_lid')  # hinge line at the origin
    prof = [(math.cos(a) * 0.36, math.sin(a) * 0.30) for a in np.linspace(0, math.pi, 13)]
    lid.add(slab(prof, 1.10, 0.02, 1).rotate(y=90).move(0, 0.02, 0.35), SLATE[2])
    for s in (-1, 1):
        lid.add(slab([(x * 1.06, y * 1.08) for x, y in prof], 0.13, 0.02, 1).rotate(y=90).move(s * 0.43, 0.02, 0.35), BRASS, 'metal')
    flower(lid, 0, 0.10, 0.70, 0.17, BRASS, 'metal', 0.05)
    lid.add(ball(0.05, 0.05, 0.03, 8, 6).move(0, 0.10, 0.73), LIGHT, 'glow')

    out = [step, ledge, cover, pad, glyph, gate, chest, lid]
    for v in range(3):
        c = Asset(f'crystal{v}')
        rng = np.random.default_rng(50 + v)
        for i in range(6):
            h = (0.75, 0.5, 0.42, 0.34, 0.26, 0.2)[i] * rng.uniform(0.85, 1.2)
            a = i * 2.2 + v
            g = gem(h * 0.30, h, 6, v * 10 + i).move(0, h * 0.62, 0).rotate(z=(0 if i == 0 else 26) * rng.uniform(0.6, 1.2)).rotate(y=math.degrees(a))
            c.add(g.move(-math.cos(a) * 0.06 * i, 0, math.sin(a) * 0.06 * i), (LIGHT, 0x5FD8E8, 0x9AFBE0)[i % 3], 'glow')
        c.add(blob(0.42, 7 + v, 0.3, 2, 0.35, 5).move(0, 0.02, 0), SLATE_DK)
        out.append(c)
    return out


def build():
    facade().build(ao_range=1.2, ground=False, gradient=0.15, rays=24)
    d, r, c = door()
    d.build(ao_range=0.6, gradient=0.1)
    for A in (r, c):
        A.build(ao_strength=0, gradient=0)
    column('ruin_col0', 3.2, 3, True).build(ao_range=0.8, gradient=0.2)
    column('ruin_col1', 2.1, 5).build(ao_range=0.8, gradient=0.2)
    column('ruin_col2', 1.4, 8).build(ao_range=0.8, gradient=0.2)
    for i in range(2):
        rubble(f'ruin_rubble{i}', 2 + i * 3, SAND).build(ao_range=0.4, ground=True)
        rubble(f'vault_rubble{i}', 3 + i * 4, SLATE).build(ao_range=0.4, ground=True)
    for A in walls():
        A.build(ao_range=0.35, gradient=0, rays=24)
    pillar('pillar_hall', 1.8, 9, 1, 2.6).build(ao_range=0.7, ground=True)
    pillar('pillar_arena', 2.6, 16, 2, 3.1).build(ao_range=0.9, ground=True)
    for A in furnishings():
        flat = A.name in ('vault_pad', 'arena_glyph')
        A.build(ao_range=0.4, ao_strength=0 if flat else 0.75, gradient=0 if flat else 0.1, ground=False)


if __name__ == '__main__':
    import export
    export.reset()
    build()
    export.save('ruin.glb')
