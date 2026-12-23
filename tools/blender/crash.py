"""The crash site: the Marigold (Bex's airship), the Mudlark (her buggy),
scattered wreckage and the trail sign. Sizes match the game's colliders."""
import math

import numpy as np

from export import Asset
from shapes import Mesh, ball, blob, box, catmull, cyl, join, lathe, loft, slab, sweep, torus

ENVELOPE = 0xF3B63A
ENVELOPE_DK = 0xD98A22
IVORY = 0xF5EBD3
TEAL = 0x1F5F68
TEAL_LT = 0x3A8C8E
WOOD = 0x9A6238
WOOD_DK = 0x6E432A
BRASS = 0xD2A048
IRON = 0x4A4F5C
GLASS = 0x2F6E86
RUBBER = 0x2A2A32
CANVAS = 0xE7D6AE
GLOW = 0xFFD98A


def spindle(profile, seg):
    """Loft along Z from [(z, rx, ry, cy[, power])]."""
    m = loft([(z, rx, ry, -cy, 0, p[0] if p else 2.0) for z, rx, ry, cy, *p in profile], seg=seg, samples=len(profile) * 5)
    return m.rotate(x=90)


def propeller(A, x, y, z, bent=False):
    A.add(lathe([(0.34, -0.25), (0.34, 0.1), (0.26, 0.38), (0.02, 0.60)], 18, 0.02).rotate(x=-90).move(x, y, z), BRASS, 'metal')
    for i in range(4):
        blade = sweep([(0, 0.2, 0), (0, 0.6, 0.02), (0.05, 1.15, 0.05), (0.02, 1.62, 0.10)], [0.12, 0.20, 0.25, 0.12], seg=10, samples=10,
                      up=(0.45, 0, 1), aspect=0.16)
        if bent and i in (0, 1):
            blade.warp(lambda a, b, c: (a + max(0, b - 0.7) ** 2 * 0.3, b - max(0, b - 0.7) * 0.35, c - max(0, b - 0.7) * 0.8))
        A.add(blade.rotate(z=i * 90 + (20 if bent else 0)).move(x, y, z - 0.12), WOOD)


def airship():
    """Local +Z is the nose, about 22 m long; the hull centre sits at y 1.6."""
    A = Asset('airship')
    # Lower hull: a broad wooden boat with plank strakes.
    hull = [(-9.6, 0.5, 0.7, 2.1), (-9.0, 1.25, 1.1, 1.95), (-7.0, 2.35, 1.6, 1.6), (-3.0, 3.25, 1.95, 1.35), (1.0, 3.40, 2.0, 1.3),
            (5.0, 2.95, 1.85, 1.4), (8.0, 1.8, 1.4, 1.75), (9.8, 0.7, 0.75, 2.15), (10.3, 0.12, 0.2, 2.35)]
    H = spindle(hull, 40)
    H.shade = [(0.74, 1.0, 0.86, 1.06)[(i % 40) // 2 % 4] for i in range(len(H.f))]
    A.add(H, WOOD)
    fine = catmull(hull, 90)

    def at(z, i):
        return float(np.interp(z, fine[:, 0], fine[:, i]))

    def on_hull(z, ang, out=0.0):
        a = math.radians(ang)
        rx, ry, cy = at(z, 1), at(z, 2), at(z, 3)
        return (math.sin(a) * (rx + out), cy + math.cos(a) * (ry + out), z)
    # Painted ivory topsides with a teal wale and brass keel band.
    for s in (-1, 1):
        for ang, r, col, asp in ((72, 0.30, IVORY, 0.35), (88, 0.17, TEAL, 0.8), (104, 0.10, BRASS, 0.8), (132, 0.09, WOOD_DK, 0.8), (155, 0.09, WOOD_DK, 0.8)):
            pts = [on_hull(z, s * ang, -0.02) for z in np.linspace(-9.0, 9.7, 22)]
            nrm = (math.sin(math.radians(s * ang)), math.cos(math.radians(ang)), 0)
            taper = [r * max(0.25, min(1, at(z, 1) / 2.0)) for z in np.linspace(-9.0, 9.7, 22)]
            A.add(sweep(pts, taper, seg=10, up=nrm, aspect=asp, power=3), col, 'metal' if col == BRASS else 'matte')
        # Ribs clinched to the hull.
        for z in (-7, -4.6, -2.2, 0.2, 2.6, 5.0, 7.2):
            pts = [on_hull(z, s * a, 0.01) for a in range(94, 176, 8)]
            A.add(sweep(pts, 0.09, seg=6, up=(0, 0, 1), aspect=1.0, power=4), WOOD_DK)
        # Portholes with brass rims and warm light.
        for z in (4.4, 2.6, 0.8, -4.6, -6.2):
            x, y, _ = on_hull(z, s * 74, 0.05)
            tilt = s * -90
            slope = math.degrees(math.atan2(at(z + 0.3, 1) - at(z - 0.3, 1), 0.6))
            def port(m, x=x, y=y, z=z, tilt=tilt, slope=slope, s=s):
                return m.rotate(z=tilt + s * 14).rotate(y=-s * slope).move(x, y, z)
            A.add(port(torus(0.34, 0.075, 22, 8)), BRASS, 'metal')
            A.add(port(ball(0.31, 0.10, 0.31, 18, 8)), GLOW if z in (2.6, -4.6) else GLASS, 'glow' if z in (2.6, -4.6) else 'glass')
    # Deck, rail and cabin.
    deck_z = np.linspace(-8.6, 8.6, 24)
    outline = [(at(z, 1) * 0.90, z) for z in deck_z]
    pts = outline + [(-x, z) for x, z in reversed(outline)]
    A.add(slab(pts, 0.22, 0.04).rotate(x=90).move(0, 2.78, 0), 0xC08A54)
    for i in range(-3, 4):  # plank seams
        A.add(box(0.05, 0.02, 14 - abs(i) * 1.1, 0).move(i * 0.72, 2.90, 0), WOOD_DK)
    for s in (-1, 1):
        rail = [(s * at(z, 1) * 0.90, 3.52, z) for z in deck_z[1:-1]]
        A.add(sweep(rail, 0.08, seg=8, up=(0, 1, 0)), WOOD_DK)
        for z in deck_z[1:-1:2]:
            A.add(cyl(0.055, 0.72, 8, bevel=0).move(s * at(z, 1) * 0.90, 3.16, z), IVORY)
    A.add(box(2.9, 1.7, 3.8, 0.22, 3, top=(0.9, 0.9)).move(0, 3.72, -4.4), IVORY)
    A.add(box(3.1, 0.24, 4.1, 0.10, 3).move(0, 4.62, -4.4), TEAL)
    A.add(box(2.98, 0.30, 3.9, 0.05).move(0, 3.05, -4.4), TEAL)
    for x in (-0.85, 0, 0.85):
        A.add(box(0.66, 0.70, 0.10, 0.05).move(x, 3.95, -2.55).rotate(x=0), GLASS, 'glass')
        A.add(box(0.80, 0.09, 0.16, 0.03).move(x, 3.54, -2.52), BRASS, 'metal')
    for s in (-1, 1):
        for z in (-3.6, -5.2):
            A.add(box(0.10, 0.62, 0.9, 0.05).move(s * 1.40, 3.95, z), GLASS, 'glass')
    # Ship's wheel and a stovepipe.
    A.add(torus(0.42, 0.045, 22, 8).rotate(x=80).move(0, 3.75, -1.7), WOOD_DK)
    for i in range(4):
        A.add(cyl(0.028, 1.12, 8, bevel=0).rotate(z=i * 45).rotate(x=-10).move(0, 3.75, -1.7), WOOD_DK)
    A.add(cyl(0.12, 1.0, 10, bevel=0.01).move(0, 3.25, -1.75), BRASS, 'metal')
    A.add(cyl(0.16, 1.3, 14, bevel=0.02).move(0.9, 5.2, -5.4), IRON, 'metal')
    A.add(lathe([(0.17, 0), (0.30, 0.06), (0.05, 0.28)], 14).move(0.9, 5.9, -5.4), IRON, 'metal')

    # The gas envelope: a gored marigold canopy, half-collapsed over the bow.
    n = 48
    env = loft([(z, rx, ry, -cy, cx, 2.1) for z, rx, ry, cy, cx in
                ((-8.8, 0.25, 0.25, 6.7, 0), (-7.6, 1.35, 1.2, 6.9, 0), (-5.0, 2.45, 1.95, 7.2, 0), (-1.5, 2.85, 2.15, 7.15, 0.05),
                 (2.0, 2.65, 1.9, 6.6, 0.15), (5.0, 2.35, 1.35, 5.6, 0.3), (7.4, 1.75, 0.85, 4.75, 0.45), (9.2, 0.7, 0.35, 4.25, 0.55), (9.6, 0.1, 0.1, 4.15, 0.6))],
               seg=n, samples=40).rotate(x=90)
    # Lobed gores, plus wrinkles where it has lost pressure.

    def gore(x, y, z):
        cy = float(np.interp(z, [-8.8, -5, -1.5, 2, 5, 7.4, 9.6], [6.7, 7.2, 7.15, 6.6, 5.6, 4.75, 4.15]))
        a = math.atan2(x, y - cy)
        k = 1 + 0.030 * abs(math.cos(a * 6)) - 0.02
        slack = max(0, (z - 1.5) / 8)
        k += slack * 0.10 * math.sin(z * 3.1 + a * 2) * abs(math.sin(a))
        return x * k, cy + (y - cy) * k, z
    env.warp(gore)
    pale = [(i % n) // 8 % 3 == 1 for i in range(len(env.f))]
    A.add(Mesh(env.v, [f for f, p in zip(env.f, pale) if not p]), ENVELOPE)
    A.add(Mesh(env.v, [f for f, p in zip(env.f, pale) if p]), IVORY)
    hoops = env.v.reshape(-1, n, 3)
    for z in (-6.0, -2.0, 1.6):  # net bands
        hoop = hoops[np.argmin(abs(hoops[:, 0, 2] - z))]
        mid = hoop.mean(axis=0)
        band = mid + (hoop - mid) * 1.012
        rx, cy = abs(hoop[:, 0]).max(), mid[1]
        A.add(sweep(band, 0.09, seg=8, closed=True, up=(0, 0, 1), aspect=1.8, power=3), TEAL)
        for s in (-1, 1):
            A.add(sweep([(s * rx * 0.98, cy - 0.4, z), (s * at(z, 1) * 0.90, 3.5, z)], 0.035, seg=6), CANVAS)
    # Snapped forestay trailing to the bow.
    A.add(sweep([(1.2, 4.6, 7.4), (1.9, 3.9, 8.2), (1.5, 2.9, 8.9), (0.4, 2.7, 9.6)], 0.035, seg=6, samples=14), CANVAS)

    # Outriggers and engine pods.
    for s in (-1, 1):
        wing = slab([(2.6, -0.95), (7.0, -0.62), (7.0, 0.62), (2.6, 1.15)], 0.26, 0.09, 3).rotate(x=-90)
        wing.rotate(z=-2).move(0, 1.90, -1.5)
        A.add(wing if s > 0 else wing.mirrored(), IVORY)
        for z0 in (-2.3, -0.9):
            A.add(sweep([(s * 2.9, 0.4, z0), (s * 5.0, 1.0, z0), (s * 6.9, 1.6, z0)], 0.085, seg=8), BRASS, 'metal')
        x, y = s * 7.6, 1.6
        pod = lathe([(0.30, -2.35), (0.62, -2.10), (0.86, -1.3), (0.98, 0.0), (1.00, 1.1), (0.92, 1.62), (0.78, 1.80), (0.70, 1.72)], 28, 0.03).rotate(x=90)
        A.add(pod.move(x, y, -1.6), TEAL if s > 0 else TEAL)
        A.add(torus(0.88, 0.13, 30, 10).rotate(x=90).move(x, y, 0.12), BRASS, 'metal')
        A.add(cyl(0.76, 0.2, 24, bevel=0).rotate(x=90).move(x, y, -0.05), RUBBER)
        for i in range(9):
            A.add(box(0.10, 0.60, 0.05, 0.01).move(0, 0.42, 0).rotate(y=30).rotate(z=i * 40).move(x, y, 0.08), IRON, 'metal')
        A.add(ball(0.20, 0.20, 0.26, 14, 8).move(x, y, 0.10), BRASS, 'metal')
        for z in (-0.7, -2.3):
            r = float(np.interp(z + 1.6, [-2.1, -1.3, 0, 1.1], [0.62, 0.86, 0.98, 1.0]))
            A.add(torus(r, 0.06, 30, 8).rotate(x=90).move(x, y, z), IVORY)
        for i in range(3):  # exhaust stubs
            p = [(x + s * 0.55, y + 0.70, -1.0 - i * 0.55), (x + s * 0.80, y + 1.00, -1.1 - i * 0.55), (x + s * 0.90, y + 1.15, -1.45 - i * 0.55)]
            A.add(sweep(p, 0.11, seg=10, samples=8), IRON, 'metal')
        propeller(A, x, y, -3.95, bent=s < 0)
        if s < 0:  # the wrecked engine: cowling torn open
            for i, (dy, dz, r) in enumerate(((0.95, -0.5, 50), (1.05, -1.4, 80), (0.80, -2.0, 30))):
                A.add(box(0.9, 0.05, 0.7, 0.015).warp(lambda a, b, c: (a, b + a * a * 0.5, c)).rotate(x=r * 0.4, z=r).move(x - 0.2 + i * 0.25, y + dy, dz), TEAL_LT)
            A.add(blob(0.55, 3, 0.4, 2).move(x + 0.1, y + 0.55, -1.2), 0x33303A)
    # Tail: canvas-ribbed rudder and stabilisers.
    fin = [(-7.6, 3.2), (-9.4, 2.7), (-11.2, 3.6), (-11.6, 5.2), (-10.6, 6.1), (-9.0, 5.4)]
    A.add(slab([(z, y) for z, y in fin], 0.20, 0.07, 3).rotate(y=-90), ENVELOPE_DK)
    for y in (3.7, 4.5, 5.3):
        A.add(box(0.28, 0.09, 2.5, 0.03).move(0, y, -10.1), IVORY)
    for s in (-1, 1):
        st = slab([(0.5, -0.9), (4.2, -1.3), (4.6, -0.6), (4.0, 0.5), (0.5, 1.1)], 0.18, 0.06, 3).rotate(x=-90).rotate(z=6).move(0, 2.3, -9.2)
        A.add(st if s > 0 else st.mirrored(), ENVELOPE_DK)
        for xx in (1.6, 2.9):
            A.add(box(0.09, 0.25, 1.9, 0.03).rotate(z=s * 6).move(s * xx, 2.3 + xx * 0.105, -9.3), IVORY)
    # Figurehead lantern on the bow.
    A.add(sweep([(0, 2.5, 9.9), (0, 3.0, 10.6), (0, 3.55, 10.8)], 0.09, seg=8, samples=8), BRASS, 'metal')
    A.add(ball(0.26, 0.32, 0.26, 14, 10).move(0, 3.55, 10.95), GLOW, 'glow')
    A.add(cyl(0.30, 0.10, 14, 0.12, 0.02).move(0, 3.92, 10.95), BRASS, 'metal')
    # Anchor lashed to the port side.
    A.add(sweep([(0, 0.7, 0), (0, -0.6, 0)], 0.08, seg=8).move(-3.3, 1.9, 6.0), IRON, 'metal')
    A.add(sweep([(0, 0, -0.6), (0, -0.45, -0.3), (0, -0.55, 0), (0, -0.45, 0.3), (0, 0, 0.6)], [0.05, 0.09, 0.10, 0.09, 0.05], seg=8, samples=14, up=(1, 0, 0)).move(-3.3, 1.8, 6.0), IRON, 'metal')
    return A


def wheel(A, x, y, z, r=0.55, w=0.42):
    s = 1 if x > 0 else -1
    A.add(lathe([(r * 0.62, -w / 2), (r * 0.92, -w / 2), (r, -w * 0.30), (r, w * 0.30), (r * 0.92, w / 2), (r * 0.62, w / 2)], 26, 0.03).rotate(z=90).move(x, y, z), RUBBER)
    tread = [box(w * 0.98, 0.07, 0.13, 0.02).move(0, r, 0).rotate(x=i * 360 / 16) for i in range(16)]
    A.add(join(*tread).move(x, y, z), 0x33333D)
    A.add(lathe([(r * 0.60, 0), (r * 0.60, w * 0.56), (r * 0.52, w * 0.58), (r * 0.46, w * 0.52), (r * 0.24, w * 0.52), (r * 0.20, w * 0.66), (0.01, w * 0.68)], 20, 0.01).rotate(z=-90 * s).move(x, y, z), BRASS, 'metal')
    for i in range(5):
        A.add(cyl(0.028, 0.04, 8, bevel=0.006).move(0, r * 0.38, 0).rotate(z=90).rotate(x=i * 72).move(x + s * w * 0.54, y, z), IRON, 'metal')


def buggy():
    """The Mudlark: a round-nosed salvage buggy with a crane arm. +Z forward."""
    A = Asset('buggy')
    body = loft([(z, rx, ry, -cy, 0, 3.2) for z, rx, ry, cy in
                 ((-1.95, 0.62, 0.20, 0.92), (-1.80, 0.90, 0.34, 0.94), (-0.8, 0.98, 0.42, 0.96), (0.4, 0.98, 0.44, 0.98), (1.2, 0.90, 0.42, 1.00),
                  (1.75, 0.68, 0.34, 1.00), (1.98, 0.40, 0.20, 0.98))], seg=32, samples=26).rotate(x=90)
    A.add(body, TEAL_LT)
    A.add(box(1.75, 0.20, 3.3, 0.07, 3).move(0, 0.58, 0), IRON)
    # Bonnet stripe, grille and big friendly lamps.
    stripe = [(0, 1.41, 0.45), (0, 1.41, 1.15), (0, 1.33, 1.66), (0, 1.12, 1.94)]
    A.add(sweep(stripe, [0.24, 0.23, 0.18, 0.12], seg=12, samples=12, up=(0, 1, 0.2), aspect=0.12, power=3), IVORY)
    A.add(box(0.72, 0.32, 0.12, 0.05).move(0, 0.92, 1.93), IRON)
    for i in range(5):
        A.add(box(0.06, 0.28, 0.06, 0.015).move(-0.26 + i * 0.13, 0.92, 2.00), BRASS, 'metal')
    for s in (-1, 1):
        A.add(lathe([(0.10, -0.22), (0.22, -0.05), (0.24, 0.10), (0.19, 0.12)], 20, 0.015).rotate(x=90).move(s * 0.66, 1.22, 1.72), BRASS, 'metal')
        A.add(ball(0.19, 0.06, 0.19, 18, 8).rotate(x=90).move(s * 0.66, 1.22, 1.83), 0xFFF0B8, 'glow')
        # Mudguards hugging each wheel.
        for z in (1.25, -1.25):
            arch = sweep([(0, math.cos(t) * 0.70, math.sin(t) * 0.70) for t in np.linspace(-1.45, 1.45, 14)], 0.27, seg=12, up=(0, 0, 1), aspect=0.16, power=4)
            A.add(arch.move(s * 1.08, 0.55, z), IVORY)
            wheel(A, s * 1.10, 0.55, z)
        A.add(sweep([(s * 1.05, 0.52, -0.55), (s * 1.05, 0.52, 0.55)], 0.14, seg=10, up=(0, 1, 0), aspect=0.35, power=4), IRON, 'metal')
    # Cab: roll cage, windscreen, canvas roof, seats.
    for s in (-1, 1):
        A.add(sweep([(s * 0.86, 1.30, 0.62), (s * 0.80, 1.95, 0.30), (s * 0.76, 2.18, -0.05), (s * 0.78, 2.18, -0.85), (s * 0.84, 1.9, -1.05), (s * 0.88, 1.28, -1.08)],
                    0.055, seg=8, samples=22), BRASS, 'metal')
        A.add(box(0.60, 0.16, 0.56, 0.06, 3).move(s * 0.40, 1.36, -0.45), WOOD_DK)
        A.add(box(0.60, 0.58, 0.16, 0.07, 3).rotate(x=-10).move(s * 0.40, 1.66, -0.78), WOOD_DK)
        A.add(torus(0.10, 0.025, 14, 6).rotate(z=90).move(s * 0.98, 1.60, 0.62), BRASS, 'metal')
        A.add(sweep([(s * 0.86, 1.40, 0.60), (s * 0.98, 1.50, 0.62)], 0.022, seg=6), BRASS, 'metal')
        A.add(ball(0.09, 0.09, 0.02, 12, 6).move(s * 0.98, 1.60, 0.62), GLASS, 'glass')
    A.add(box(1.52, 0.62, 0.035, 0.012).rotate(x=-26).move(0, 1.62, 0.48), GLASS, 'glass')
    A.add(sweep([(-0.79, 1.34, 0.63), (-0.77, 1.92, 0.34), (0.77, 1.92, 0.34), (0.79, 1.34, 0.63)], 0.035, seg=8), BRASS, 'metal')
    roof = box(1.74, 0.09, 1.25, 0.04, 3).warp(lambda x, y, z: (x, y - x * x * 0.12 - (z * z) * 0.06, z))
    A.add(roof.move(0, 2.30, -0.42), ENVELOPE)
    for z in (-0.95, 0.10):
        A.add(box(1.80, 0.05, 0.07, 0.015).warp(lambda x, y, zz: (x, y - x * x * 0.12, zz)).move(0, 2.325, z), IVORY)
    A.add(torus(0.20, 0.025, 20, 6).rotate(x=60).move(0.40, 1.58, 0.22), RUBBER)
    # Bed: spare wheel, crates, and a folding crane with a hook.
    A.add(torus(0.36, 0.15, 24, 10).move(-0.42, 1.52, -1.48), RUBBER)
    A.add(cyl(0.20, 0.12, 14, bevel=0.02).move(-0.42, 1.52, -1.48), BRASS, 'metal')
    A.add(box(0.52, 0.40, 0.46, 0.04).move(0.45, 1.55, -1.42), WOOD)
    for y in (1.44, 1.66):
        A.add(box(0.55, 0.05, 0.49, 0.012).move(0.45, y, -1.42), IRON, 'metal')
    A.add(cyl(0.12, 0.5, 14, bevel=0.02).move(0.05, 1.55, -1.72), IRON, 'metal')
    A.add(sweep([(0.05, 1.75, -1.72), (0.05, 2.45, -1.85), (0.05, 2.72, -2.35)], [0.085, 0.075, 0.055], seg=8, samples=10, power=3), ENVELOPE)
    A.add(sweep([(0.05, 2.70, -2.33), (0.05, 2.25, -2.35)], 0.014, seg=6), CANVAS)
    A.add(sweep([(0.05, 2.25, -2.35), (0.05, 2.12, -2.35), (0.05, 2.04, -2.29), (0.05, 2.10, -2.22)], [0.03, 0.035, 0.035, 0.012], seg=8, samples=10, up=(1, 0, 0)), IRON, 'metal')
    A.add(box(1.5, 0.16, 0.14, 0.05).move(0, 0.72, 2.06), BRASS, 'metal')
    A.add(box(1.5, 0.16, 0.14, 0.05).move(0, 0.72, -2.02), BRASS, 'metal')
    return A


def debris():
    """Three wreck pieces, about 1 m across, lying on the ground."""
    out = []
    a = Asset('debris0')  # curved hull planking with a snapped rib
    for i in range(4):
        ln = (1.7, 1.45, 1.8, 1.2)[i]
        a.add(box(ln, 0.07, 0.24, 0.02).warp(lambda x, y, z: (x, y + 0.16 - x * x * 0.16, z)).move((i % 2) * 0.12, 0.02, -0.38 + i * 0.25), IVORY if i < 2 else WOOD)
    a.add(box(0.12, 0.14, 1.15, 0.03).move(0.15, 0.07, 0), WOOD_DK)
    out.append(a)
    b = Asset('debris1')  # torn cowling and a pipe
    b.add(sweep([(math.sin(t) * 0.55, math.cos(t) * 0.42 - 0.05, 0) for t in np.linspace(-1.4, 1.1, 12)], 0.48, seg=12, up=(0, 1, 0), aspect=0.07, power=5), TEAL)
    b.add(torus(0.55, 0.05, 14, 6, 150, -80).rotate(x=-90).scale(1, 0.77, 1).move(0, -0.03, 0.46), BRASS, 'metal')
    b.add(sweep([(-0.9, 0.09, 0.5), (-0.2, 0.09, 0.75), (0.5, 0.09, 0.62), (0.75, 0.3, 0.55)], 0.085, seg=10, samples=14), IRON, 'metal')
    out.append(b)
    c = Asset('debris2')  # crate, cog and rope
    c.add(box(0.7, 0.55, 0.6, 0.03).rotate(x=12, z=9).move(0, 0.27, 0), WOOD)
    for y in (0.10, 0.45):
        c.add(box(0.74, 0.08, 0.64, 0.015).rotate(x=12, z=9).move(0.03 - y * 0.12, y, 0), WOOD_DK)
    cog = [(math.cos(a) * r, math.sin(a) * r) for i in range(10) for a, r in ((i * 0.6283, 0.30), (i * 0.6283 + 0.2, 0.30), (i * 0.6283 + 0.26, 0.38), (i * 0.6283 + 0.52, 0.38))]
    c.add(slab(cog, 0.10, 0.02).rotate(x=78).move(0.66, 0.08, 0.30), BRASS, 'metal')
    c.add(cyl(0.12, 0.13, 14, bevel=0.02).rotate(x=-12).move(0.66, 0.09, 0.30), IRON, 'metal')
    for i in range(3):
        c.add(torus(0.24 - i * 0.02, 0.04, 20, 8).move(-0.62, 0.05 + i * 0.07, 0.25), CANVAS)
    out.append(c)
    return out


def sign():
    """Trail sign; the game paints the lettering on the board (facing -Z)."""
    A = Asset('sign')
    A.add(lathe([(0.085, 0), (0.075, 0.4), (0.065, 1.55), (0.075, 1.68), (0.02, 1.78)], 10, 0.01), WOOD_DK)
    A.add(slab([(-0.64, -0.26), (0.60, -0.23), (0.84, 0.0), (0.62, 0.25), (-0.62, 0.24)], 0.09, 0.02).move(0, 1.42, -0.09), WOOD)
    A.add(box(0.9, 0.22, 0.07, 0.02).rotate(z=-4).move(-0.06, 0.96, -0.08), 0xB07A46)
    for x in (-0.5, 0.5):
        A.add(ball(0.024, 0.024, 0.014, 8, 6).move(x, 1.42, -0.14), IRON, 'metal')
    for a in range(0, 360, 60):  # stones and grass round the foot
        A.add(blob(0.085, a, 0.3, 1, 0.8).move(math.cos(math.radians(a)) * 0.15, 0.03, math.sin(math.radians(a)) * 0.15), 0x9C9A94)
    A.add(sweep([(0.07, 1.62, 0), (0.34, 1.70, 0), (0.42, 1.62, 0)], 0.018, seg=6, samples=8), IRON, 'metal')
    A.add(cyl(0.065, 0.13, 10, bevel=0.01).move(0.42, 1.52, 0), GLOW, 'glow')
    A.add(cyl(0.085, 0.04, 10, 0.03, 0.008).move(0.42, 1.60, 0), IRON, 'metal')
    return A


def build():
    airship().build(ao_range=2.2, ground=False)
    buggy().build(ao_range=0.7, ground=True)
    for d in debris():
        d.build(ao_range=0.4, ground=True)
    sign().build(ao_range=0.4, ground=True)


if __name__ == '__main__':
    import export
    export.reset()
    build()
    export.save('crash.glb')
