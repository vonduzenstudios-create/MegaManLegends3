"""Bex Tansy and the people of Saffron Rise. Everyone shares one skeleton, so
folk.glb holds a single rig with one skinned mesh per person."""
import math

import numpy as np

from export import Asset
from person import (FORE, HIP_X, UPPER, arm, big_head, boot, face, hand, leg, lock, neck, torso, trunk, tuft, upper_arm, upper_leg)
from shapes import Mesh, ball, blob, box, cyl, join, lathe, loft, oval, project, slab, sweep, torus

BRASS = 0xD9A441
CREAM = 0xF4E8CC
LEATHER = 0x6A4030


# --- hair -------------------------------------------------------------------

def scalp(A, c, line=1.545):
    cap = loft([(1.452, 0.128, 0.110, -0.040), (1.50, 0.143, 0.140, -0.022), (1.55, 0.142, 0.146, -0.014), (1.60, 0.114, 0.124, -0.014),
                (1.635, 0.066, 0.074, -0.014), (1.650, 0.004, 0.004, -0.014)], seg=26, samples=12)
    cap.warp(lambda x, y, z: (x, max(y, line) if z > 0.06 else y, z))
    A.add(cap, c, bone='head')


def fringe(A, c, sweep_to=0.02, length=1.0, xs=(-0.105, -0.066, -0.024, 0.020, 0.062, 0.102)):
    for x in xs:
        z = math.sqrt(max(0.0, 1 - (x / 0.146) ** 2)) * 0.138
        ln = (0.050 + abs(x) * 0.42) * length
        p = [(x * 0.7, 1.622, z - 0.040), (x * 0.95, 1.600, z + 0.004), (x + sweep_to * 0.5, 1.580 - ln * 0.4, z + 0.014), (x + sweep_to, 1.572 - ln, z + 0.004)]
        A.add(lock(p, 0.029, 0.40, up=(x, 0, z)), c, bone='head', ao=0.7)


def short_hair(A, c, flare=0.10, top=True):
    scalp(A, c)
    for i, az in enumerate(range(80, 281, 20)):
        A.add(tuft(az, 22, 0.150, 0.036, flare=flare + 0.04 * (i % 2), twist=5 * (-1) ** i), c, bone='head', ao=0.8)
    if top:
        for i, az in enumerate(range(0, 360, 45)):
            A.add(tuft(az, 78, 0.120, 0.040, flare=0.16, twist=30), c, bone='head', ao=0.8)


def long_hair(A, c, drop=0.10):
    scalp(A, c)
    for i, az in enumerate(range(76, 285, 16)):
        A.add(tuft(az, 34, 0.20, 0.036, drop=drop * (1.0 + 0.3 * (i % 2)), flare=0.10, twist=3 * (-1) ** i), c, bone='head', ao=0.8)


def curls(A, c, centre, r, n, size, seed=0):
    rng = np.random.default_rng(seed)
    k = np.arange(n) + 0.5
    ph, th = np.arccos(1 - 2 * k / n), math.pi * (1 + 5 ** 0.5) * k
    A.add(ball(r * 0.92, seg=14, rings=8).move(*centre), c, bone='head')
    for a, b in zip(ph, th):
        d = np.array([math.cos(b) * math.sin(a), math.cos(a), math.sin(b) * math.sin(a)]) * r
        s = size * rng.uniform(0.8, 1.2)
        A.add(ball(s, seg=8, rings=6).move(*(np.array(centre) + d)), c, bone='head')


# --- clothes ----------------------------------------------------------------

def layer(A, c, rings, seg=32, samples=14, weights=trunk):
    return A.add(weights(loft(rings, seg=seg, samples=samples)), c)


def belt(A, c, buckle=True, y=0.925, k=1.0):
    A.add(loft([(y - 0.020, 0.128 * k, 0.096 * k, -0.003, 0, 2.6), (y - 0.014, 0.134 * k, 0.102 * k, -0.003, 0, 2.6),
                (y + 0.014, 0.130 * k, 0.098 * k, -0.002, 0, 2.6), (y + 0.020, 0.123 * k, 0.092 * k, -0.002, 0, 2.6)], seg=30), c, bone='hips')
    if buckle:
        A.add(box(0.05, 0.04, 0.016, 0.006).move(0, y, 0.100 * k), BRASS, 'metal', bone='hips')


def skirt_weights(m):
    """Cloth below the hips follows whichever leg is nearer."""
    def w(p):
        s = min(1, max(0, (0.86 - p[1]) / 0.30)) * 0.75
        r = min(1, max(0, 0.5 + p[0] / 0.12))
        return {'hips': 1 - s, 'thigh.L': s * r, 'thigh.R': s * (1 - r)}
    return m.weigh(w)


def skirt(A, c, length=0.36, flare=1.35, trim=None):
    b = 0.93 - length
    m = layer(A, c, [(0.945, 0.120, 0.092, 0, 0, 2.4), (0.90, 0.142, 0.112, 0, 0, 2.4), (0.93 - length * 0.5, 0.150 * (1 + flare) / 2, 0.128 * (1 + flare) / 2, 0, 0, 2.3),
                 (b + 0.012, 0.150 * flare, 0.135 * flare, 0, 0, 2.2), (b, 0.144 * flare, 0.129 * flare, 0, 0, 2.2)], weights=skirt_weights)
    if trim:
        ring = [(math.sin(t) * 0.151 * flare, b + 0.030, math.cos(t) * 0.136 * flare) for t in np.linspace(0, 2 * math.pi, 34, endpoint=False)]
        A.add(skirt_weights(sweep(ring, 0.011, seg=6, closed=True, up=(0, 1, 0), aspect=1.4)), trim)
    return m


def drape(profile, targets, lift=0.012, cols=13, rows=26):
    """A cloth panel laid over the front of other shapes.

    `profile` is [(y, half_width), ...] from top to bottom.
    """
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    body = join(*targets)
    tree = BVHTree.FromPolygons([Vector(p) for p in body.v], body.f)
    ys = np.linspace(profile[0][0], profile[-1][0], rows)
    P = sorted(profile)
    half = np.interp(ys, [q[0] for q in P], [q[1] for q in P])
    Z = np.zeros((rows, cols))
    for r in range(rows):
        for c in range(cols):
            hit = tree.ray_cast(Vector((half[r] * (2 * c / (cols - 1) - 1), ys[r], 1)), Vector((0, 0, -1)))[0]
            Z[r, c] = hit.z if hit else (Z[r - 1, c] if r else 0.1)
    for r in range(1, rows):  # cloth hangs straight down from the belly
        Z[r] = np.maximum(Z[r], Z[r - 1] - 0.0035)
    Z += lift
    v = [(half[r] * (2 * c / (cols - 1) - 1), ys[r], Z[r, c] - k) for k in (0, 0.010) for r in range(rows) for c in range(cols)]
    f, off = [], rows * cols
    for r in range(rows - 1):
        for c in range(cols - 1):
            i = r * cols + c
            f += [(i, i + cols, i + cols + 1, i + 1), (i + off, i + off + 1, i + off + cols + 1, i + off + cols)]
    rim = [c for c in range(cols)] + [r * cols + cols - 1 for r in range(1, rows)] + [(rows - 1) * cols + c for c in range(cols - 2, -1, -1)] + [r * cols for r in range(rows - 2, 0, -1)]
    f += [(rim[i], rim[(i + 1) % len(rim)], rim[(i + 1) % len(rim)] + off, rim[i] + off) for i in range(len(rim))]
    return Mesh(v, f).outward()


def apron(A, c, strap, over):
    A.add(drape([(1.170, 0.074), (1.02, 0.090), (0.94, 0.112), (0.62, 0.140)], over, 0.024).weigh(_apron_w), c)
    A.add(drape([(0.84, 0.062), (0.75, 0.058)], over, 0.032, 7, 6).weigh(_apron_w), strap)
    for s in (-1, 1):
        A.add(trunk(sweep([(s * 0.062, 1.17, 0.112), (s * 0.068, 1.24, 0.084), (s * 0.060, 1.292, -0.01), (s * 0.05, 1.20, -0.104)], 0.012, seg=6, samples=12,
                          up=(0, 0, 1), aspect=0.5)), strap)


def _apron_w(p):
    if p[1] > 0.90:
        return trunk(Mesh([p], [])).w[0]
    return skirt_weights(Mesh([p], [])).w[0]


def sleeves(A, c, end=-0.42, puff=1.1, cuff=None, r=1.15):
    A.add(upper_arm(A, c, puff=puff, r=r, end=end), c, both=True)
    if cuff:
        k = 0.052 if end > -0.25 else 0.040
        A.add(arm(torus(k * r / 1.15, 0.012, 18, 8).scale(1, 1.3, 1).move(0, end + 0.008, 0)), cuff, both=True)


def bare_arms(A, skin):
    A.add(upper_arm(A, skin, end=-0.45, r=0.92, puff=0.86), skin, both=True)


def hands(A, c, k=1.08):
    A.add(arm(hand(k), 'hand.L'), c, both=True)


def collar(A, c, r=0.070, y=1.268, t=0.017):
    A.add(torus(r, t, 24, 8).scale(1.05, 1.2, 0.98).rotate(x=8).move(0, y, -0.008), c, bone='chest')


def buttons(A, c, ys, z=0.108):
    for y in ys:
        A.add(trunk(cyl(0.010, 0.008, 10, bevel=0.002).rotate(x=90).move(0, y, z)), c, 'metal' if c == BRASS else 'matte')


# --- people -----------------------------------------------------------------

def bex():
    A = Asset('bex')
    skin, hair, sage, sage_dk, tank, glove = 0xE9B48C, 0xB8502A, 0x7FA37A, 0x5C7F5C, 0xF6EAD0, 0xF0B93A
    H = face(A, skin, iris=0x4C8C6A, line=0x3A1D16, brow=0x8A3C20, smile=1.0, brow_tilt=-0.003)
    for x, y in ((0.030, 1.418), (0.044, 1.424), (0.057, 1.416), (0.040, 1.409)):
        A.add(project(oval(x, y, 0.0028, 0.0028, 6), H, lift=0.0014, grid=1), 0xB56E48, bone='head', both=True, ao=0)
    neck(A, skin)
    # Copper curls gathered into two high puffs, a bandana, and a headset.
    scalp(A, hair)
    fringe(A, hair, 0.018, 0.9)
    for i, az in enumerate(range(80, 281, 25)):
        A.add(tuft(az, 14, 0.085, 0.032, flare=0.10), hair, bone='head', ao=0.8)
    for s in (-1, 1):
        curls(A, hair, (s * 0.128, 1.640, -0.040), 0.066, 30, 0.026, seed=3 + s)
        A.add(torus(0.036, 0.013, 16, 8).rotate(z=s * 48).move(s * 0.090, 1.603, -0.030), glove, bone='head')
        A.add(lathe([(0.046, -0.020), (0.050, 0.004), (0.040, 0.022), (0.012, 0.026)], 20, 0.004).rotate(z=-90 * s).move(s * 0.148, 1.468, -0.004), sage_dk, bone='head')
        A.add(cyl(0.022, 0.010, 16, bevel=0.003).rotate(z=90).move(s * 0.176, 1.468, -0.004), BRASS, 'metal', bone='head')
    band = [(math.sin(t) * 0.152, 1.480 + math.cos(t) * 0.186, -0.004) for t in np.linspace(-1.5, 1.5, 24)]
    A.add(sweep(band, 0.012, seg=8, up=(0, 0, 1), aspect=1.7, power=3), BRASS, 'metal', bone='head')
    A.add(sweep([(0.150, 1.450, 0.02), (0.128, 1.400, 0.088), (0.074, 1.375, 0.128)], 0.0065, seg=6, samples=10), BRASS, 'metal', bone='head')
    A.add(ball(0.013, seg=10, rings=6).move(0.070, 1.374, 0.130), 0x2A2A32, bone='head')
    # Tank top; coveralls rolled down and tied at the waist by the sleeves.
    chest = torso(A, tank, waist=1.02)
    bare_arms(A, skin)
    A.add(trunk(project(oval(0.052, 1.10, 0.026, 0.026, 16), chest, lift=0.003)), 0xD9622B)  # sun badge
    layer(A, sage, [(0.82, 0.128, 0.098, -0.004, 0, 2.6), (0.90, 0.146, 0.110, -0.002, 0, 2.5), (0.955, 0.138, 0.106, 0, 0, 2.4), (0.985, 0.126, 0.096, 0, 0, 2.4)])
    roll = [(math.sin(t) * 0.136, 0.968 + 0.006 * math.sin(4 * t), math.cos(t) * 0.106) for t in np.linspace(0, 2 * math.pi, 30, endpoint=False)]
    A.add(sweep(roll, 0.026, seg=10, closed=True, up=(0, 1, 0)), sage_dk, bone='hips')
    A.add(ball(0.030, 0.026, 0.024, 12, 8).move(0.01, 0.960, 0.125), sage, bone='hips')
    for x1, r in ((0.075, 1), (-0.050, -1)):
        A.add(skirt_weights(sweep([(0.01, 0.958, 0.128), (0.01 + r * 0.030, 0.90, 0.138), (x1, 0.80, 0.128), (x1 * 1.1, 0.72, 0.120)], [0.020, 0.026, 0.030, 0.032], seg=10, samples=12,
                                  up=(0, 0, 1), aspect=0.42)), sage)
    legs = upper_leg(A, sage, baggy=1.22, end=0.22)
    A.add(leg(project([(HIP_X + x, 0.475 + y) for x, y in ((-0.032, -0.045), (0.036, -0.040), (0.034, 0.045), (-0.036, 0.040))], legs, lift=0.004)), sage_dk)
    A.add(leg(project([(HIP_X + x, 0.650 + y) for x, y in ((-0.030, -0.036), (0.034, -0.030), (0.028, 0.040), (-0.034, 0.032))], legs, lift=0.004)).mirrored(), 0xD9622B)
    belt(A, LEATHER, y=0.905, k=1.11)
    for x, z, ry, w in ((0.142, 0.030, 78, 0.066), (-0.140, 0.040, -72, 0.074), (-0.120, -0.070, -120, 0.060)):
        A.add(box(w, 0.080, 0.038, 0.010).rotate(y=ry).move(x, 0.868, z), LEATHER, bone='hips')
        A.add(box(w * 1.06, 0.028, 0.044, 0.008).rotate(y=ry).move(x, 0.900, z), 0x855540, bone='hips')
    A.add(cyl(0.010, 0.12, 8, bevel=0.003).move(-0.158, 0.900, 0.052), 0xD9622B, bone='hips')
    A.add(cyl(0.008, 0.10, 8, bevel=0.002).move(-0.166, 0.915, 0.030), BRASS, 'metal', bone='hips')
    hands(A, glove, 1.18)
    A.add(arm(lathe([(0.034, -0.345), (0.052, -0.350), (0.047, -0.400), (0.034, -0.458)], 18, 0.004), 'forearm.L'), glove, both=True)
    boot(A, 0x5A3B2E, 0x2B2A36, top=0.26, toe=BRASS, wide=1.12, cuff=sage_dk)
    # Rolled charts slung across the back.
    tube = cyl(0.042, 0.34, 18, bevel=0.010).rotate(z=52).move(0, 1.12, -0.135)
    A.add(tube, LEATHER, bone='chest')
    for d in (-0.15, 0.15):
        A.add(cyl(0.046, 0.024, 18, bevel=0.005).move(0, d, 0).rotate(z=52).move(0, 1.12, -0.135), BRASS, 'metal', bone='chest')
    A.add(trunk(sweep([(0.13, 1.02, -0.110), (0.158, 1.0, 0.0), (0.09, 1.07, 0.108), (-0.02, 1.17, 0.114), (-0.10, 1.262, 0.04), (-0.12, 1.24, -0.10)], 0.014, seg=8, samples=26,
                      up=(0, 0, 1), aspect=0.45)), LEATHER)
    return A


def vendor():
    A = Asset('vendor')
    skin = 0xB97A50
    face(A, skin, iris=0x5A3A22, line=0x24140E, brow=0x3A2418, wide=1.06, jaw=1.12, smile=1.0)
    neck(A, skin)
    scalp(A, 0x3A2418)
    fringe(A, 0x3A2418, -0.02, 0.6)
    A.add(ball(0.062, seg=16, rings=10).move(0, 1.655, -0.050), 0x3A2418, bone='head')
    wrap = [(math.sin(t) * 0.150, 1.560 + 0.018 * -math.cos(t), math.cos(t) * 0.150 - 0.010) for t in np.linspace(0, 2 * math.pi, 34, endpoint=False)]
    A.add(sweep(wrap, 0.022, seg=8, closed=True, up=(0, 1, 0), aspect=1.4), 0xE2A32E, bone='head')
    top = torso(A, 0xF6EFE0, waist=1.16, chest=1.08)
    sleeves(A, 0xF6EFE0, end=-0.215, puff=1.35, cuff=0xB5483A)
    bare_arms(A, skin)
    hands(A, skin)
    apron(A, 0xB5483A, 0xE2A32E, [top, skirt(A, 0x2F6B66, 0.46, 1.42, trim=0xE2A32E)])
    collar(A, 0xB5483A)
    upper_leg(A, 0x5B4636, end=0.20, start=0.65)
    boot(A, LEATHER, 0x2B2A36, top=0.22)
    return A


def kid():
    A = Asset('kid')
    skin, hair = 0xF2C49C, 0x2F6B7A
    face(A, skin, iris=0x7A4A9A, line=0x1E2A36, brow=0x204A56, smile=1.0, eye=1.14, eye_y=1.456)
    neck(A, skin)
    short_hair(A, hair, 0.26)
    fringe(A, hair, 0.03, 0.8)
    torso(A, 0xF08A5A)
    for y in (1.02, 1.10, 1.18):
        A.add(trunk(loft([(y, 0.1475, 0.104, 0.003, 0, 2.7), (y + 0.028, 0.1495, 0.105, 0.002, 0, 2.7)], seg=30)), CREAM)
    sleeves(A, 0xF08A5A, end=-0.18, puff=1.2, cuff=CREAM)
    bare_arms(A, skin)
    hands(A, skin)
    # Dungarees.
    layer(A, 0x3C5E8C, [(0.80, 0.130, 0.098, -0.004, 0, 2.6), (0.90, 0.144, 0.108, -0.003, 0, 2.6), (0.985, 0.134, 0.102, 0, 0, 2.5), (0.995, 0.126, 0.094, 0, 0, 2.5)])
    A.add(trunk(slab([(-0.072, 0.98), (0.072, 0.98), (0.060, 1.13), (-0.060, 1.13)], 0.018, 0.006).warp(lambda x, y, z: (x, y, z + 0.110 - x * x * 2))), 0x3C5E8C)
    for s in (-1, 1):
        A.add(trunk(sweep([(s * 0.050, 1.12, 0.118), (s * 0.062, 1.235, 0.085), (s * 0.06, 1.272, 0.0), (s * 0.05, 1.21, -0.095), (s * 0.035, 1.0, -0.104)], 0.014, seg=8, samples=18,
                          up=(0, 0, 1), aspect=0.5)), 0x3C5E8C)
        A.add(trunk(cyl(0.012, 0.010, 12, bevel=0.002).rotate(x=90).move(s * 0.050, 1.115, 0.126)), BRASS, 'metal')
    upper_leg(A, 0x3C5E8C, baggy=1.16, end=0.36)
    A.add(leg(loft([(0.40, 0.045, 0.048, -0.004, HIP_X), (0.16, 0.036, 0.040, -0.012, HIP_X)], seg=14, samples=5)), skin, both=True)
    A.add(leg(torus(0.064, 0.014, 20, 8).move(HIP_X, 0.365, -0.006)), CREAM, both=True)
    boot(A, 0xD85A3A, CREAM, top=0.17, toe=CREAM)
    return A


def dealer():
    A = Asset('dealer')
    skin = 0x8A5A40
    face(A, skin, iris=0x3A2A1E, line=0x1A1210, brow=0xB8B4AC, jaw=1.16, wide=1.02, smile=0.2, brow_tilt=0.004)
    neck(A, skin)
    short_hair(A, 0xB8B4AC, 0.06)
    for x in (-0.045, -0.015, 0.015, 0.045):  # moustache
        s = 1 if x > 0 else -1
        A.add(lock([(x * 0.3, 1.408, 0.140), (x, 1.404, 0.142), (x + s * 0.026, 1.388, 0.128)], 0.014, 0.6), 0xB8B4AC, bone='head')
    # Flat-brimmed work hat with a loupe.
    A.add(lathe([(0.225, 1.566), (0.232, 1.574), (0.150, 1.590), (0.146, 1.592), (0.138, 1.680), (0.112, 1.704), (0.01, 1.700)], 30, 0.004).move(0, 0, -0.010), 0x4E6A4A, bone='head')
    A.add(lathe([(0.151, 1.592), (0.149, 1.618)], 30).move(0, 0, -0.010), 0xD9A441, bone='head')
    A.add(cyl(0.028, 0.03, 16, bevel=0.005).rotate(x=90).move(0.075, 1.608, 0.125), BRASS, 'metal', bone='head')
    torso(A, 0xE8DCC0, waist=1.12, chest=1.06)
    # Waistcoat covered in pockets.
    layer(A, 0x7A4A34, [(0.83, 0.156, 0.120, -0.002, 0, 2.6), (0.90, 0.158, 0.120, -0.002, 0, 2.6), (0.98, 0.144, 0.110, 0, 0, 2.6), (1.10, 0.158, 0.113, 0.002, 0, 2.7), (1.19, 0.158, 0.106, -0.002, 0, 2.7), (1.245, 0.112, 0.082, -0.010, 0, 2.4)])
    A.add(trunk(box(0.014, 0.30, 0.012, 0.003).move(0, 1.04, 0.116)), 0xE8DCC0)
    for x, y in ((-0.082, 1.0), (0.082, 1.0), (-0.086, 1.13), (0.086, 1.13)):
        A.add(trunk(box(0.058, 0.060, 0.020, 0.006).move(x, y, 0.104)), 0x945C40)
        A.add(trunk(box(0.062, 0.018, 0.024, 0.005).move(x, y + 0.026, 0.104)), 0x5A3626)
    A.add(trunk(cyl(0.007, 0.07, 8, bevel=0.002).move(0.094, 1.175, 0.112)), BRASS, 'metal')
    sleeves(A, 0xE8DCC0, end=-0.26, puff=1.15, cuff=0xE8DCC0)
    bare_arms(A, skin)
    hands(A, 0x3A3A42, 1.14)
    upper_leg(A, 0x4A4A52, baggy=1.1, end=0.24)
    belt(A, 0x3A2A22, k=1.10, y=0.880)
    boot(A, 0x3A2A22, 0x1E1C24, top=0.24)
    return A


def elder():
    A = Asset('elder')
    skin = 0xE8B890
    face(A, skin, iris=0x5A7A9A, line=0x4A3A34, brow=0xF2EEE6, smile=0.8, eye=0.86)
    neck(A, skin)
    for i, az in enumerate(range(80, 281, 20)):
        A.add(tuft(az, 14, 0.105, 0.038, flare=0.18, twist=6 * (-1) ** i), 0xF2EEE6, bone='head')
    for i in range(7):  # beard
        x = (i - 3) * 0.028
        A.add(lock([(x, 1.392 - abs(i - 3) * -0.006, 0.116 - abs(x) * 0.55), (x * 1.05, 1.352, 0.128 - abs(x) * 0.6), (x * 0.8, 1.30, 0.128 - abs(x) * 0.4),
                    (x * 0.4, 1.235 + abs(i - 3) * 0.018, 0.124)], 0.030, 0.6), 0xF2EEE6, bone='head')
    for s in (-1, 1):  # half-moon spectacles
        A.add(torus(0.030, 0.0035, 20, 6).rotate(x=90).move(s * 0.050, 1.452, 0.148), BRASS, 'metal', bone='head')
    A.add(sweep([(-0.020, 1.456, 0.150), (0.020, 1.456, 0.150)], 0.003, seg=6), BRASS, 'metal', bone='head')
    robe, trim = 0x5C5A8C, 0xE2C26A
    torso(A, robe, waist=1.14, chest=1.04)
    skirt(A, robe, 0.68, 1.36, trim=trim)
    sleeves(A, robe, end=-0.41, puff=1.15, r=1.25, cuff=trim)
    hands(A, skin)
    A.add(trunk(sweep([(0.075, 1.262, 0.030), (0.045, 1.18, 0.104), (0, 1.09, 0.112)], 0.018, seg=8, samples=10, up=(0, 0, 1), aspect=0.5)), trim, both=True)
    belt(A, trim, k=1.10, y=0.955, buckle=False)
    upper_leg(A, 0x4A4640, end=0.16, start=0.51)
    boot(A, 0x6A5040, 0x2B2A36, top=0.18)
    return A


def guard():
    A = Asset('guard')
    skin = 0xD79A6C
    face(A, skin, iris=0x3A6A8A, line=0x2A1A16, brow=0x4A2E1E, jaw=1.10, smile=0.3, brow_tilt=0.005)
    neck(A, skin)
    short_hair(A, 0x4A2E1E, 0.06, top=False)
    # Rounded kettle helm with a saffron plume.
    A.add(lathe([(0.205, 1.548), (0.212, 1.556), (0.156, 1.580), (0.150, 1.625), (0.110, 1.682), (0.040, 1.708), (0.002, 1.712)], 30, 0.004).move(0, 0, -0.010), 0x8E9AA8, 'metal', bone='head')
    A.add(torus(0.155, 0.009, 30, 8).move(0, 1.584, -0.010), BRASS, 'metal', bone='head')
    for i in range(4):
        A.add(lock([(0, 1.700, -0.01 - i * 0.022), (0, 1.775 - i * 0.012, -0.045 - i * 0.03), (0, 1.765 - i * 0.022, -0.12 - i * 0.03), (0, 1.695 - i * 0.03, -0.17 - i * 0.025)], 0.024, 0.8, up=(1, 0, 0)), 0xF0A32A, bone='head')
    torso(A, 0x3A5A4E, waist=1.06, chest=1.10)
    plate = trunk(loft([(0.985, 0.130, 0.106, 0.002, 0, 2.5), (1.00, 0.142, 0.115, 0.003, 0, 2.5), (1.10, 0.164, 0.128, 0.004, 0, 2.5), (1.18, 0.164, 0.120, 0.0, 0, 2.6), (1.235, 0.118, 0.088, -0.008, 0, 2.4)], seg=32, samples=14))
    A.add(plate, 0x9AA6B4, 'metal')
    A.add(trunk(ball(0.036, 0.036, 0.010, 18, 8).move(0, 1.125, 0.134)), 0xF0A32A)
    A.add(arm(lathe([(0.030, 0.062), (0.066, 0.040), (0.078, -0.010), (0.074, -0.050), (0.062, -0.052)], 22, 0.004)), 0x9AA6B4, 'metal', both=True)
    sleeves(A, 0x3A5A4E, end=-0.41, puff=1.1)
    A.add(arm(lathe([(0.046, -0.29), (0.053, -0.30), (0.043, -0.415), (0.038, -0.42)], 18, 0.003), 'forearm.L'), LEATHER, both=True)
    hands(A, LEATHER, 1.14)
    skirt(A, 0xF0A32A, 0.20, 1.12, trim=0xC87A1A)
    belt(A, LEATHER, k=1.12, y=0.930)
    upper_leg(A, 0x3A3A44, end=0.24)
    boot(A, LEATHER, 0x2B2A36, top=0.32, toe=0x9AA6B4, wide=1.08, cuff=0x9AA6B4)
    return A


def baker():
    A = Asset('baker')
    skin = 0x6E4632
    face(A, skin, iris=0x8A5A2A, line=0x180E0C, brow=0x20140F, wide=1.08, jaw=1.14, smile=1.0, blush=0xC85A4A)
    neck(A, skin)
    scalp(A, 0x20140F, 1.56)
    for i, az in enumerate(range(80, 281, 18)):
        A.add(ball(0.030, seg=8, rings=6).move(math.sin(math.radians(az)) * 0.128, 1.46, math.cos(math.radians(az)) * 0.128 - 0.01), 0x20140F, bone='head')
    # Soft slouching cap.
    A.add(lathe([(0.146, 1.560), (0.152, 1.566), (0.150, 1.600)], 28, 0.003).move(0, 0, -0.012), 0xFBF6EA, bone='head')
    A.add(blob(0.165, 4, 0.16, 3, 0.52).rotate(z=-10).move(0.030, 1.655, -0.022), 0xFBF6EA, bone='head')
    top = torso(A, 0xE9C27A, waist=1.24, chest=1.12)
    sleeves(A, 0xE9C27A, end=-0.20, puff=1.3, cuff=0xFBF6EA)
    bare_arms(A, skin)
    hands(A, skin, 1.12)
    hips = layer(A, 0x7A5A8A, [(0.80, 0.142, 0.110, -0.002, 0, 2.6), (0.90, 0.160, 0.122, 0, 0, 2.5), (0.97, 0.146, 0.112, 0, 0, 2.5), (0.98, 0.134, 0.102, 0, 0, 2.5)])
    legs = upper_leg(A, 0x7A5A8A, baggy=1.14, end=0.22)
    apron(A, 0xFBF6EA, 0x7A5A8A, [top, hips, legs, legs.mirrored()])
    A.add(torus(0.078, 0.019, 24, 8).scale(1, 1.2, 1).rotate(x=8).move(0, 1.270, -0.006), 0xC8524A, bone='chest')
    boot(A, 0x4A3228, 0xE8DCC0, top=0.20)
    return A


def traveler():
    A = Asset('traveler')
    skin, hair = 0xF0C8A4, 0x2A2A3A
    face(A, skin, iris=0x8A3A4A, line=0x1A1822, brow=0x2A2A3A, smile=0.6)
    neck(A, skin)
    long_hair(A, hair, 0.12)
    fringe(A, hair, -0.03, 0.9)
    torso(A, 0x3A3A4A)
    # Travel cloak over one shoulder, wide straw hat on the back.
    layer(A, 0xA83E52, [(0.90, 0.178, 0.140, -0.006, 0, 2.3), (0.92, 0.186, 0.146, -0.006, 0, 2.3), (1.08, 0.180, 0.136, -0.004, 0, 2.4), (1.20, 0.172, 0.118, -0.006, 0, 2.5),
                          (1.262, 0.096, 0.080, -0.012, 0, 2.2), (1.285, 0.074, 0.068, -0.010, 0, 2.2)])
    ring = [(math.sin(t) * 0.187, 0.935, math.cos(t) * 0.147 - 0.006) for t in np.linspace(0, 2 * math.pi, 34, endpoint=False)]
    A.add(trunk(sweep(ring, 0.010, seg=6, closed=True, up=(0, 1, 0), aspect=1.5)), 0xF0C878)
    collar(A, 0x8A2E42, 0.074, 1.285, 0.022)
    A.add(ball(0.020, 0.020, 0.010, 14, 8).move(0, 1.235, 0.098), BRASS, 'metal', bone='chest')
    A.add(lathe([(0.205, 0.0), (0.200, 0.012), (0.090, 0.040), (0.070, 0.090), (0.01, 0.105)], 28, 0.004).rotate(x=-100).move(0, 1.13, -0.150), 0xE2C27A, bone='chest')
    sleeves(A, 0x3A3A4A, end=-0.42)
    hands(A, 0x8A5A3C, 1.12)
    upper_leg(A, 0x6A5A48, end=0.24)
    belt(A, LEATHER, y=0.885, k=1.04)
    boot(A, 0x8A5A3C, 0x2B2A36, top=0.34, cuff=0x6A4030, wide=1.06)
    return A


PEOPLE = [bex, vendor, kid, dealer, elder, guard, baker, traveler]


def build(rig, rays=32):
    for fn in PEOPLE:
        A = fn()
        big_head(A, 1.16 if fn is kid else 1.09)
        A.build(rig, ao_range=0.16, rays=rays)


if __name__ == '__main__':
    import clips
    import export
    from person import skeleton
    export.reset()
    rig = skeleton('FolkRig')
    build(rig)
    clips.bake(rig, ['idle', 'idleLook', 'walk'])
    export.save('folk.glb', animations=True)
