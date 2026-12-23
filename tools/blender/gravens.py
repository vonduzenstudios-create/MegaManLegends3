"""Gravens: grave goods that got up and walked.

Each one is a funerary object in blue-and-white porcelain, mended with brass
and lit from inside: an urn on hooves, a lantern totem, a moth-winged mask,
and Vaultback, a beast that carries a mausoleum. Pivots and sizes match the
hit shapes in src/game/enemies.ts and boss.ts. They all face +Z.
"""
import math

import numpy as np

from export import Asset
from ruin import BRASS, BRASS_DK, SLATE, SLATE_DK, gem, petal
from shapes import Mesh, ball, box, cyl, join, lathe, loft, oval, project, slab, sweep, torus

CHINA = 0xF1EADB
CHINA_DK = 0xCFC6B8
COBALT = 0x2F4FA3
COBALT_LT = 0x5D86D6
EMBER = 0xFF7B3D
EMBER_LT = 0xFFC37A
DARK = 0x20233A


def paint(A, target, x, y, w, h, color, turn=0.0, yaw=0.0, lift=0.006, start=6.0, grid=3):
    """A brush-painted petal draped over a surface."""
    c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
    pts = [(x + px * c - py * s, y + px * s + py * c) for px, py in [(a, b - h / 2) for a, b in petal(w, h, 7)]]
    t = target.copy().rotate(y=-yaw)
    A.add(project(pts, t, lift=lift, start=start, grid=grid).rotate(y=yaw), color, ink=False)


def eyes(A, target, y, dx, w, h, tilt, lift=0.012):
    """Two slanted petal eyes: a dark socket with a light behind it."""
    for s in (-1, 1):
        for k, col, mat, up in ((1.45, DARK, 'matte', lift), (1.0, EMBER, 'glow', lift * 2), (0.5, EMBER_LT, 'glow', lift * 2.6)):
            c, si = math.cos(math.radians(s * tilt)), math.sin(math.radians(s * tilt))
            pts = [(s * dx + px * c - py * si, y + px * si + py * c) for px, py in [(a * k, (b - h / 2) * k) for a, b in petal(w, h, 7)]]
            A.add(project(pts, target, lift=up, start=6.0, grid=3), col, mat, ink=False)


def hopper():
    """Origin at the middle of the body, half a metre above the floor."""
    A = Asset('urnling')
    pot = lathe([(0.17, -0.31), (0.22, -0.30), (0.34, -0.20), (0.435, -0.02), (0.42, 0.12), (0.33, 0.23), (0.31, 0.27), (0.25, 0.27)], 28)
    A.add(pot, CHINA)
    A.add(torus(0.315, 0.032, 28, 8).move(0, 0.25, 0), BRASS, 'metal')
    A.add(torus(0.21, 0.035, 24, 8).move(0, -0.30, 0), BRASS, 'metal')
    A.add(cyl(0.27, 0.05, 20, bevel=0).move(0, 0.27, 0), EMBER, 'glow')
    for i in range(1, 8):
        paint(A, pot, 0, -0.03, 0.17, 0.30, COBALT, yaw=i * 45)
        paint(A, pot, 0, -0.05, 0.07, 0.17, COBALT_LT, yaw=i * 45, lift=0.010)
    eyes(A, pot, 0.0, 0.135, 0.12, 0.19, 24)
    for s in (-1, 1):
        # Handles that read as ears.
        A.add(sweep([(s * 0.33, 0.20, 0), (s * 0.50, 0.30, -0.02), (s * 0.56, 0.12, -0.03), (s * 0.42, -0.02, 0)], [0.035, 0.04, 0.035, 0.03], seg=8, samples=12), COBALT)
        # Bent brass legs and hooves.
        A.add(sweep([(s * 0.14, -0.22, 0), (s * 0.27, -0.27, 0.11), (s * 0.24, -0.37, -0.02), (s * 0.24, -0.42, 0.05)], 0.036, seg=7, samples=12), BRASS, 'metal')
        A.add(loft([(-0.50, 0.105, 0.135, 0.07), (-0.44, 0.10, 0.13, 0.06), (-0.37, 0.055, 0.06, 0.03)], 12), SLATE_DK)
    L = Asset('urnling_lid')  # sits on the rim and rattles
    lid = lathe([(0.24, 0.0), (0.34, 0.0), (0.345, 0.035), (0.26, 0.12), (0.12, 0.17), (0.07, 0.18)], 26)
    L.add(lid, CHINA)
    for i in range(6):
        L.add(slab(petal(0.12, 0.20, 6), 0.012, 0).rotate(x=62).move(0, 0.075, 0.32).rotate(y=180 + i * 60).rotate(y=0), COBALT, ink=False) if False else None
    L.add(torus(0.34, 0.018, 28, 6).move(0, 0.015, 0), COBALT)
    L.add(lathe([(0.07, 0.16), (0.05, 0.20), (0.09, 0.24), (0.075, 0.30), (0.01, 0.36)], 12), BRASS, 'metal')
    return A, L


def turret():
    """Base stands on the floor; the head pivots 2.25 m up."""
    B = Asset('totem_base')
    B.add(box(1.36, 0.22, 1.36, 0.05, 1).move(0, 0.11, 0), SLATE_DK)
    B.add(lathe([(0.66, 0.22), (0.62, 0.34), (0.50, 0.62), (0.50, 0.70)], 8, 0.02, 1), SLATE[0])
    for i in range(8):
        B.add(slab(petal(0.42, 0.55, 7), 0.06, 0.012, 1).rotate(x=-14).move(0, 0.24, 0.62).rotate(y=i * 45), BRASS, 'metal')
    drum = lathe([(0.44, 0.70), (0.52, 0.78), (0.54, 0.98), (0.50, 1.18), (0.40, 1.24)], 28)
    B.add(drum, CHINA)
    for i in range(8):
        paint(B, drum, 0, 0.98, 0.20, 0.34, COBALT, yaw=i * 45)
        paint(B, drum, 0, 0.96, 0.08, 0.18, COBALT_LT, yaw=i * 45, lift=0.012)
    B.add(torus(0.42, 0.045, 26, 8).move(0, 1.26, 0), BRASS, 'metal')
    B.add(lathe([(0.36, 1.26), (0.30, 1.36), (0.30, 1.62), (0.38, 1.72), (0.30, 1.76)], 20), SLATE[2])
    B.add(torus(0.305, 0.022, 22, 6).move(0, 1.49, 0), EMBER, 'glow')

    H = Asset('totem_head')
    H.add(lathe([(0.20, -0.52), (0.48, -0.42), (0.54, -0.34), (0.50, -0.30), (0.01, -0.30)], 24), CHINA)
    H.add(torus(0.51, 0.035, 28, 8).move(0, -0.32, 0), BRASS, 'metal')
    H.add(ball(0.36, 0.34, 0.36, 18, 12), EMBER, 'glow')
    for i in range(8):
        if i == 0:
            continue
        a = i * 45
        H.add(sweep([(0, -0.32, 0.50), (0, 0.0, 0.55), (0, 0.30, 0.46)], 0.036, seg=6, samples=8, up=(1, 0, 0)).rotate(y=a), BRASS, 'metal')
        if i in (2, 3, 4, 5, 6):  # porcelain shutters round the back
            pl = slab(petal(0.44, 0.62, 8), 0.04, 0.01, 1).move(0, -0.31, 0.50).rotate(y=a)
            H.add(pl, CHINA)
            H.add(slab(petal(0.20, 0.36, 6), 0.02, 0).move(0, -0.20, 0.53).rotate(y=a), COBALT, ink=False)
    # Hooded roof with a finial.
    roof = lathe([(0.40, 0.27), (0.68, 0.24), (0.70, 0.29), (0.48, 0.46), (0.22, 0.58), (0.10, 0.70)], 28)
    H.add(roof, CHINA)
    H.add(torus(0.69, 0.025, 32, 6).move(0, 0.265, 0), COBALT)
    for i in range(8):
        paint_top(H, 0.42, 0.50, i * 45)
    H.add(lathe([(0.10, 0.66), (0.07, 0.74), (0.12, 0.80), (0.09, 0.90), (0.01, 1.02)], 12), BRASS, 'metal')
    # The mouth: a brass blossom around the muzzle.
    H.add(torus(0.21, 0.04, 22, 8).rotate(x=90).move(0, 0, 0.50), BRASS, 'metal')
    for i in range(6):
        H.add(slab(petal(0.19, 0.26, 6), 0.035, 0.008, 1).rotate(x=38).move(0, 0.20, 0.50).rotate(z=i * 60), BRASS, 'metal')
    H.add(ball(0.17, 0.17, 0.10, 14, 8).move(0, 0, 0.50), EMBER_LT, 'glow')

    S = Asset('totem_stump')
    for m, c, mat, ao, ink in B.parts[:10]:
        S.parts.append((m.copy(), c, mat, ao, ink))
    rng = np.random.default_rng(3)
    for i in range(9):
        a = i * 0.7
        h = rng.uniform(0.12, 0.42)
        sh = slab([(-0.18, 0), (0.18, 0), (0.15, h), (0.02, h * 0.55), (-0.12, h * 1.1)], 0.05, 0.006, 1).move(0, 0.68, 0.45).rotate(y=math.degrees(a))
        S.add(sh, CHINA)
    for i in range(6):
        a, r = rng.uniform(0, 6.28), rng.uniform(0.75, 1.1)
        s = rng.uniform(0.10, 0.2)
        S.add(slab([(-s, 0), (s, 0), (s * 0.4, s * 1.5)], 0.05, 0.006, 1).rotate(x=86, y=rng.uniform(0, 360)).move(math.sin(a) * r, 0.04, math.cos(a) * r), CHINA if i % 2 else COBALT)
    return B, H, S


def paint_top(A, r, y, yaw):
    """A cobalt petal lying on the slope of the totem's roof."""
    A.add(slab(petal(0.20, 0.26, 6), 0.012, 0).rotate(x=-60).move(0, y - 0.115, r + 0.14).rotate(y=yaw), COBALT, ink=False)


def flyer():
    """Origin at the middle of the body; wings hinge at x = +-0.25."""
    A = Asset('mothmask')
    mask = loft([(-0.36, 0.05, 0.05, 0.12), (-0.24, 0.17, 0.12, 0.09), (0.0, 0.285, 0.19, 0.05), (0.18, 0.27, 0.18, 0.04), (0.30, 0.15, 0.12, 0.02), (0.34, 0.04, 0.05, 0.01)], 24, 18)
    A.add(mask, CHINA)
    eyes(A, mask, 0.03, 0.115, 0.115, 0.19, 30, 0.01)
    paint(A, mask, 0, 0.19, 0.08, 0.17, COBALT)
    for s in (-1, 1):
        paint(A, mask, s * 0.10, -0.15, 0.05, 0.13, COBALT, turn=s * 24)
        A.add(sweep([(s * 0.08, 0.28, 0.06), (s * 0.20, 0.46, 0.10), (s * 0.34, 0.50, 0.02)], [0.022, 0.017, 0.006], seg=6, samples=10), BRASS, 'metal')
        A.add(ball(0.035, seg=8, rings=6).move(s * 0.34, 0.50, 0.02), EMBER, 'glow')
    A.add(slab(petal(0.16, 0.30, 7), 0.05, 0.012, 1).rotate(x=-12).move(0, 0.26, 0.03), BRASS, 'metal')
    A.add(ball(0.20, 0.22, 0.24, 16, 10).move(0, 0, -0.10), SLATE_DK)
    for i in range(3):
        A.add(torus(0.17 - i * 0.045, 0.045 - i * 0.008, 18, 7).rotate(x=90).move(0, -0.02 - i * 0.03, -0.30 - i * 0.11), (BRASS, CHINA, BRASS)[i], ('metal', 'matte', 'metal')[i])
    A.add(gem(0.06, 0.12, 6, 3).rotate(x=80).move(0, -0.12, -0.62), EMBER, 'glow')
    out = [A]
    for s, side in ((1, 'l'), (-1, 'r')):
        W = Asset(f'mothmask_wing_{side}')
        for i, (a, ln, w) in enumerate(((68, 0.98, 0.34), (96, 0.86, 0.32), (126, 0.66, 0.28))):
            blade = slab(petal(w, ln, 9), 0.022, 0.006, 1).rotate(x=90).rotate(y=a).move(0, -i * 0.022, -i * 0.03)
            rim = slab(petal(w * 0.62, ln * 0.62, 8), 0.014, 0).rotate(x=90).rotate(y=a).move(0, 0, 0)
            d = np.array([math.sin(math.radians(a)), 0, math.cos(math.radians(a))])
            for m, c, dy in ((blade, CHINA, 0), (rim, COBALT, 0.010)):
                m.move(*(d * (ln * 0.26 if dy else 0) + [0, dy - (i * 0.022 if dy else 0), -i * 0.03 if dy else 0]))
                W.add(m if s > 0 else m.mirrored(), c, ink=dy == 0)
        W.add(ball(0.075, seg=10, rings=7), BRASS, 'metal')
        out.append(W)
    return out


def plates(A, w, y, z, d, h, color):
    A.add(box(w, h, d, min(0.12, h * 0.3), 2).move(0, y, z), color)


def boss():
    """Vaultback. The body's origin is 3.4 m up; +Z is its front."""
    B = Asset('vault_body')
    barrel = loft([(-1.35, 1.0, 1.7), (-1.05, 1.75, 2.35), (-0.3, 2.12, 2.65), (0.45, 2.05, 2.55), (0.95, 1.7, 2.2), (1.1, 1.3, 1.8)], 40, 22, cap=True)
    B.add(barrel, SLATE[0])
    # Porcelain ribs hooped round the belly.
    for i in range(5):
        z = -1.75 + i * 0.86
        k = math.sqrt(max(0.1, 1 - (z / 2.95) ** 2))
        pts = [(math.sin(t) * 2.20 * k, -0.18 - math.cos(t) * 1.28, z) for t in np.linspace(-1.95, 1.95, 19)]
        B.add(sweep(pts, 0.19, seg=8, up=(0, 0, 1), aspect=1.35, power=4), CHINA)
        for s in (-1, 1):
            B.add(ball(0.12, seg=10, rings=7).move(s * 2.32 * k, 0.05, z), BRASS, 'metal')
    B.add(sweep([(math.sin(t) * 2.13, 0.42, math.cos(t) * 2.66) for t in np.linspace(0, 2 * math.pi, 48, endpoint=False)], 0.13, seg=8, closed=True, up=(0, 1, 0), power=4), BRASS, 'metal')
    # Light in the seams (white here; the game colours it by phase).
    B.add(sweep([(math.sin(t) * 2.10, 0.70, math.cos(t) * 2.58) for t in np.linspace(0, 2 * math.pi, 48, endpoint=False)], 0.07, seg=6, closed=True, up=(0, 1, 0)), 0xFFFFFF, 'glow')
    for s in (-1, 1):
        for i in range(4):
            z = -1.32 + i * 0.86
            k = math.sqrt(1 - (z / 2.95) ** 2)
            p = slab(petal(0.28, 0.62, 7), 0.05, 0).rotate(y=90 * s).rotate(z=s * 14).move(s * 2.16 * k, -0.60, z)
            B.add(p, 0xFFFFFF, 'glow')
    # Neck and tail.
    B.add(lathe([(0.95, 0), (0.80, 0.5), (0.86, 1.0)], 20).rotate(x=90).move(0, 0.05, 2.1), SLATE_DK)
    for i in range(2):
        B.add(torus(0.88 - i * 0.03, 0.11, 26, 8).rotate(x=90).move(0, 0.06, 2.45 + i * 0.26), BRASS, 'metal')
    for i in range(4):
        r = 0.62 - i * 0.13
        B.add(ball(r, r * 0.9, r, 14, 10).move(0, 0.1 - i * 0.16, -2.6 - i * 0.55), CHINA if i % 2 == 0 else SLATE[1])
    B.add(gem(0.24, 0.5, 6, 4).rotate(x=70).move(0, -0.55, -4.65), 0xFFFFFF, 'glow')
    # What the mausoleum was hiding: a crown of crystal round a bare heart.
    B.add(cyl(1.45, 0.3, 28, 1.3, 0.05).move(0, 1.12, -0.1), SLATE_DK)
    B.add(torus(1.3, 0.09, 32, 8).move(0, 1.28, -0.1), BRASS, 'metal')
    B.add(ball(0.72, 0.62, 0.72, 18, 12).move(0, 1.35, -0.1), 0xFFFFFF, 'glow')
    for i in range(8):
        a = i * math.pi / 4
        B.add(gem(0.20, 0.62, 6, 10 + i).move(0, 0.35, 0).rotate(z=-24).rotate(y=math.degrees(a)).move(math.cos(a) * 1.02, 1.22, -0.1 - math.sin(a) * 1.02), 0xFFFFFF, 'glow')

    # The mausoleum: a stepped porcelain shrine, blown off in phase three.
    R = Asset('vault_shrine')
    R.add(box(4.5, 0.34, 4.5, 0.10).move(0, 0.98, -0.1), SLATE_DK)
    for i in range(4):
        R.add(box(4.62, 0.13, 0.16, 0.03, 1).move(0, 1.18, 2.24).rotate(y=i * 90).move(0, 0, -0.1), BRASS, 'metal')
        for j in range(5):  # hanging porcelain petals, like a saddlecloth
            p = slab(petal(0.92, 1.15, 8), 0.12, 0.03, 1).rotate(z=180).rotate(x=-16).move((j - 2) * 0.88, 1.10, 2.28).rotate(y=i * 90).move(0, 0, -0.1)
            R.add(p, CHINA)
            q = slab(petal(0.42, 0.62, 7), 0.04, 0).rotate(z=180).move(0, -0.18, 0.08).rotate(x=-16).move((j - 2) * 0.88, 1.10, 2.28).rotate(y=i * 90).move(0, 0, -0.1)
            R.add(q, COBALT, ink=False)
    R.add(box(3.3, 1.1, 3.3, 0.08).move(0, 1.68, -0.1), CHINA)
    for i in range(4):
        def put(m, c, mat='matte', **k):
            R.add(m.rotate(y=i * 90).move(0, 0, -0.1), c, mat, **k)
        for s in (-1, 1):
            put(cyl(0.17, 1.1, 14, 0.15, 0.02).move(s * 1.62, 1.68, 1.62), BRASS, 'metal') if s > 0 else None
            put(slab(petal(0.55, 0.85, 8), 0.05, 0).move(s * 0.95, 1.25, 1.66), COBALT, ink=False)
        put(slab([(-0.38, 0), (0.38, 0), (0.38, 0.5), (0, 0.92), (-0.38, 0.5)], 0.10, 0.02, 1).move(0, 1.16, 1.65), DARK)
        put(slab(petal(0.26, 0.6, 7), 0.04, 0).move(0, 1.24, 1.71), EMBER, 'glow')
    # Tiered roof.
    for k, (w, y, h, top) in enumerate(((4.1, 2.40, 0.42, 0.72), (2.75, 2.86, 0.55, 0.62), (1.55, 3.32, 0.45, 0.45))):
        R.add(box(w, h, w, 0.05, 1, top=(top, top)).move(0, y, -0.1), COBALT if k % 2 == 0 else CHINA)
        R.add(box(w * 1.02, 0.10, w * 1.02, 0.03, 1).move(0, y - h / 2, -0.1), BRASS, 'metal')
        for sx in (-1, 1):
            for sz in (-1, 1):
                horn = sweep([(sx * w * 0.47, y - h / 2, sz * w * 0.47), (sx * w * 0.55, y - h / 2 + 0.06, sz * w * 0.55), (sx * w * 0.60, y - h / 2 + 0.30, sz * w * 0.60)], [0.09, 0.07, 0.015], seg=7, samples=8)
                R.add(horn.move(0, 0, -0.1), BRASS, 'metal')
    R.add(lathe([(0.30, 3.5), (0.16, 3.66), (0.30, 3.82), (0.20, 4.02), (0.02, 4.3)], 14).move(0, 0, -0.1), BRASS, 'metal')

    # A flower-faced mask. The light at (0, 0, 1.5) is where the beam starts.
    H = Asset('vault_head')
    skull = ball(1.12, 0.98, 1.15, 30, 18).move(0, 0, 0.35)
    H.add(skull, CHINA)
    for i in range(10):
        a = i * 36 + 18
        big = i % 2 == 0
        p = slab(petal(0.78, 1.15 if big else 0.92, 9), 0.13, 0.03, 1).rotate(x=-26).move(0, 0.86, 0.42).rotate(z=a)
        H.add(p, CHINA if big else BRASS, 'matte' if big else 'metal')
        if big:
            q = slab(petal(0.34, 0.62, 7), 0.04, 0).move(0, 0.16, 0.085).rotate(x=-26).move(0, 0.86, 0.42).rotate(z=a)
            H.add(q, COBALT, ink=False)
    H.add(lathe([(0.78, 0.0), (0.84, 0.12), (0.70, 0.30), (0.62, 0.28), (0.60, 0.06), (0.01, 0.06)], 30).rotate(x=90).move(0, 0, 1.24), BRASS, 'metal')
    H.add(cyl(0.61, 0.06, 28, bevel=0).rotate(x=90).move(0, 0, 1.34), DARK, ink=False)
    H.add(ball(0.50, 0.50, 0.24, 22, 12).move(0, 0, 1.38), EMBER, 'glow')
    H.add(ball(0.24, 0.40, 0.10, 14, 8).move(0, 0, 1.58), EMBER_LT, 'glow')
    for i in range(6):  # iris blades
        H.add(slab(petal(0.26, 0.36, 6), 0.04, 0.008, 1).rotate(z=180).move(0, 0.62, 1.52).rotate(z=i * 60 + 30), BRASS_DK, 'metal')
    for s in (-1, 1):
        H.add(sweep([(s * 0.80, 0.60, 0.1), (s * 1.55, 1.05, 0.0), (s * 1.95, 0.45, 0.55), (s * 1.62, -0.10, 1.15), (s * 1.38, 0.10, 1.55)], [0.30, 0.28, 0.22, 0.14, 0.03], seg=12, samples=22), SLATE[2])
        for t, r in ((0.2, 0.30), (0.42, 0.265)):
            p = [(s * 1.32, 0.98, 0.02), (s * 1.86, 0.80, 0.28)][0 if t < 0.3 else 1]
            H.add(ball(r * 1.05, r * 1.05, r * 0.5, 12, 8).rotate(y=s * 60, z=s * -30).move(*p), BRASS, 'metal')
    jaw = loft([(-1.25, 0.35, 0.30, 0.9), (-0.95, 0.70, 0.55, 0.75), (-0.62, 0.80, 0.62, 0.6)], 22, 8)
    H.add(jaw, SLATE_DK)
    for s in (-1, 0, 1):
        H.add(slab(petal(0.26, 0.42, 6), 0.06, 0.012, 1).rotate(z=180).move(s * 0.34, -0.74, 1.28 - abs(s) * 0.12), CHINA)

    # Shoulder horns: brass blossoms that spit fire. Muzzle at z 1.6.
    C = Asset('vault_horn')
    C.add(ball(0.46, 0.42, 0.52, 18, 12), CHINA)
    C.add(torus(0.42, 0.06, 22, 7).rotate(x=90).move(0, 0, 0.18), COBALT)
    C.add(lathe([(0.30, 0.3), (0.24, 0.65), (0.27, 1.0), (0.42, 1.34), (0.36, 1.34), (0.20, 1.02)], 20).rotate(x=90), BRASS, 'metal')
    for i in range(6):
        C.add(slab(petal(0.36, 0.50, 7), 0.05, 0.012, 1).rotate(x=52).move(0, 0.30, 1.16).rotate(z=i * 60), BRASS, 'metal')
    C.add(cyl(0.22, 0.05, 16, bevel=0).rotate(x=90).move(0, 0, 1.06), EMBER, 'glow')

    # Legs telescope: the sleeve hangs from the hip, the foot stays planted.
    out = [B, R, H, C]
    for s, side in ((1, 'l'), (-1, 'r')):
        S = Asset(f'vault_sleeve_{side}')
        S.add(ball(0.72, 0.70, 0.72, 20, 12), SLATE[0])
        S.add(torus(0.70, 0.07, 26, 7).rotate(z=90).move(s * 0.12, 0, 0), BRASS, 'metal')
        sl = lathe([(0.50, 0.1), (0.62, -0.35), (0.60, -0.95), (0.66, -1.30), (0.52, -1.32)], 24).move(s * 0.38, 0, 0)
        S.add(sl, CHINA)
        for i in range(8):
            S.add(slab(petal(0.30, 0.62, 7), 0.03, 0).move(0, -0.98, 0.615).rotate(y=i * 45).move(s * 0.38, 0, 0), COBALT, ink=False)
        S.add(torus(0.62, 0.08, 26, 8).move(s * 0.38, -1.30, 0), BRASS, 'metal')
        out.append(S)
        F = Asset(f'vault_foot_{side}')
        F.add(cyl(0.36, 1.55, 16, 0.32, 0.02).move(s * 0.38, -1.75, 0), SLATE_DK)
        for y in (-1.65, -1.95):
            F.add(torus(0.36, 0.045, 20, 6).move(s * 0.38, y, 0), BRASS, 'metal')
        F.add(loft([(-2.80, 0.78, 0.88, 0.10), (-2.62, 0.80, 0.90, 0.10), (-2.40, 0.58, 0.64, 0.04), (-2.22, 0.42, 0.42, 0.0)], 22, 9).move(s * 0.38, 0, 0), CHINA)
        for i in range(-1, 2):
            F.add(ball(0.21, 0.17, 0.26, 10, 7).move(s * 0.38 + i * 0.42, -2.66, 0.82 - abs(i) * 0.14), BRASS, 'metal')
        out.append(F)
    return out


def build():
    for A in (*hopper(), *turret(), *flyer()):
        A.build(ao_range=0.35, gradient=0.08)
    for A in boss():
        A.build(ao_range=0.9, gradient=0.12, rays=30)


if __name__ == '__main__':
    import export
    export.reset()
    build()
    export.save('gravens.glb')
