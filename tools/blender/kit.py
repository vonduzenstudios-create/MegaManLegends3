"""Kit Marrow, the hero: a young salvager with a home-built arc gauntlet."""
import math

import numpy as np

from export import Asset
from person import (FORE, HIP_X, UPPER, arm, big_head, blend, boot, face, hand, leg, lock, neck, shoulders, torso, trunk, tuft,
                    upper_arm, upper_leg)
from shapes import ball, box, cyl, lathe, loft, shell, slab, sweep, torus

SKIN = 0xC98A5E
HAIR = 0x43284F
STREAK = 0xF2E4C4
JACKET = 0xF08A24
JACKET_DK = 0xC8621A
SUIT = 0x1D4B55
SUIT_LT = 0x2E6F78
CREAM = 0xF4E8CC
BRASS = 0xD9A441
LEATHER = 0x6A4030
DARK = 0x2B2A36
SCARF = 0x7FDCC4
GLOW = 0x6FF7E4

SCARF_BONES = {}
for side, sx in (('L', 0.034), ('R', -0.034)):
    y, z = 1.27, -0.105
    parent = 'chest'
    for i in range(4):
        n = f'scarf{i + 1}.{side}'
        SCARF_BONES[n] = (parent, (sx * (1 + i * 0.35), y - i * 0.125, z - i * 0.022), (sx * (1.35 + i * 0.35), y - (i + 1) * 0.125, z - (i + 1) * 0.022))
        parent = n


def build():
    A = Asset('kit')
    face(A, SKIN, iris=0xE09A2C, line=0x2A1622, brow=0x33203E, smile=0.7, brow_tilt=0.004)
    neck(A, SKIN)
    hair(A)
    goggles(A)
    outfit(A)
    gauntlet(A)
    scarf(A)
    pack(A)
    big_head(A)
    return A


def hair(A):
    cap = loft([(1.452, 0.128, 0.110, -0.040), (1.50, 0.143, 0.140, -0.022), (1.55, 0.142, 0.146, -0.014), (1.60, 0.114, 0.124, -0.014),
                (1.635, 0.066, 0.074, -0.014), (1.650, 0.004, 0.004, -0.014)], seg=28, samples=14)
    # Pull the front edge up into a hairline.
    cap.warp(lambda x, y, z: (x, max(y, 1.545) if z > 0.06 else y, z))
    A.add(cap, HAIR, bone='head')
    locks = []
    # Back and sides: layered, short, kicked out at the ends.
    for i, az in enumerate(range(105, 256, 17)):
        locks.append(tuft(az, 12, 0.15 + 0.02 * (i % 2), 0.034, flare=0.16 + 0.05 * (i % 3), twist=8 * (-1) ** i))
        locks.append(tuft(az + 8, 42, 0.17, 0.036, flare=0.24, twist=-6 * (-1) ** i))
    for s in (-1, 1):
        locks.append(tuft(s * 74, 34, 0.150, 0.030, flare=0.06, twist=s * 6))
        locks.append(tuft(s * 92, 26, 0.150, 0.032, flare=0.14, twist=s * 4))
        locks.append(tuft(s * 62, 52, 0.135, 0.028, flare=0.14, twist=s * 20))
    # Crown: a wind-blown crest sweeping up and to the side.
    for x, z, dx, dy, dz, w in ((0.02, 0.05, 0.085, 0.085, 0.030, 0.040), (-0.03, 0.03, 0.03, 0.105, -0.01, 0.040),
                                (0.05, 0.0, 0.110, 0.055, -0.03, 0.038), (-0.06, 0.0, -0.075, 0.070, -0.025, 0.036),
                                (0.0, -0.04, 0.03, 0.090, -0.075, 0.040), (0.05, -0.07, 0.075, 0.045, -0.085, 0.036),
                                (-0.05, -0.07, -0.06, 0.050, -0.090, 0.036)):
        b = np.array([x, 1.618 - abs(x) * 0.2, z - 0.012])
        d = np.array([dx, dy, dz])
        locks.append(lock([b - d * 0.15, b + d * 0.35 + [0, 0.012, 0], b + d * 0.75 + [0, 0.008, 0], b + d * 1.1], w, 0.5, up=(0, 0.3, 1)))
    pale = len(locks) - 5  # one streak in the crest
    for i, m in enumerate(locks):
        A.add(m, STREAK if i == pale else HAIR, bone='head', ao=0.8)
    # Short fringe spilling out from under the goggles.
    for x, ln, dx, w in ((-0.112, 0.090, -0.014, 0.024), (-0.078, 0.074, -0.026, 0.026), (-0.038, 0.052, -0.022, 0.024), (0.004, 0.040, 0.016, 0.022),
                         (0.044, 0.060, 0.026, 0.025), (0.084, 0.078, 0.022, 0.026), (0.114, 0.092, 0.010, 0.023)):
        z = math.sqrt(max(0.0, 1 - (x / 0.146) ** 2)) * 0.136
        p = [(x * 0.92, 1.584, z - 0.012), (x, 1.572, z + 0.010), (x + dx * 0.5, 1.560 - ln * 0.5, z + 0.016), (x + dx, 1.560 - ln, z + 0.006)]
        A.add(lock(p, w, 0.40, up=(x, 0, z)), HAIR, bone='head', ao=0.6)


def goggles(A):
    band = torus(1, 0.011, seg=40, rseg=8).scale(0.148, 1.5, 0.150).rotate(x=-13).move(0, 1.572, -0.012)
    A.add(band, LEATHER, bone='head')
    for s in (-1, 1):
        def place(m, d=0.0, s=s):
            return m.rotate(x=90).move(0, 0, d).rotate(x=-34, y=s * 22).move(s * 0.045, 1.612, 0.122)
        A.add(place(lathe([(0.036, -0.012), (0.039, 0.0), (0.038, 0.016), (0.031, 0.020), (0.029, 0.012)], 20)), BRASS, 'metal', bone='head')
        A.add(place(ball(0.031, 0.009, 0.031, 18, 8), 0.012), 0xF2A63A, 'glass', bone='head')
    A.add(box(0.030, 0.014, 0.016, 0.004).rotate(x=-34).move(0, 1.614, 0.136), BRASS, 'metal', bone='head')


def outfit(A):
    torso(A, SUIT)
    # Cropped flight jacket, open at the front over the suit.
    rings = [(1.035, 0.142, 0.108, 0.002, 0, 2.7), (1.050, 0.147, 0.113, 0.003, 0, 2.7), (1.10, 0.151, 0.116, 0.003, 0, 2.7),
             (1.17, 0.160, 0.115, 0.0, 0, 2.8), (1.225, 0.150, 0.100, -0.008, 0, 2.6), (1.268, 0.104, 0.080, -0.012, 0, 2.3)]

    # Part the front edge: squeeze the centre columns out to a lapel line.
    def gap(y):
        return 0.044 + max(0, y - 1.10) * 0.20

    def lapel(x, y, z):
        if z > 0.02 and abs(x) < gap(y):
            x = math.copysign(gap(y), x if abs(x) > 1e-6 else 1)
        return x, y, z
    seg = 36
    outer = loft(rings, seg=seg, samples=14, cap=False)
    inner = loft([(y, rx - 0.014, rz - 0.014, cz, cx, p) for y, rx, rz, cz, cx, p in rings], seg=seg, samples=14, cap=False)
    for m in (outer, inner):
        m.warp(lapel)
        # Drop the front column of faces to leave the jacket open.
        front = lambda p: p[2] > 0.02 and abs(p[0]) <= gap(p[1]) + 1e-4
        keep = [f for f in m.f if not all(front(m.v[i]) for i in f)]
        m.f, m.shade = keep, [1.0] * len(keep)
    A.add(trunk(shell(outer, inner)), JACKET)
    shoulders(A, JACKET, 1.12)
    hem = [(math.sin(a) * 0.150, 1.044, math.cos(a) * 0.115 + 0.002) for a in np.linspace(0.30, 2 * math.pi - 0.30, 34)]
    A.add(trunk(sweep(hem, 0.013, seg=8, up=(0, 1, 0), aspect=1.5)), JACKET_DK)
    # Yoke stripe across the back and chest.
    for s in (-1, 1):
        edge = [(s * 0.046, 1.045, 0.114), (s * 0.044, 1.12, 0.119), (s * 0.052, 1.19, 0.113), (s * 0.074, 1.245, 0.086)]
        A.add(trunk(sweep(edge, 0.0085, seg=8, samples=10, up=(0, 0, 1), aspect=0.8)), CREAM)
        A.add(trunk(box(0.050, 0.042, 0.016, 0.005).rotate(y=s * 24).move(s * 0.092, 1.105, 0.110)), JACKET_DK)
        A.add(trunk(box(0.054, 0.014, 0.019, 0.004).rotate(y=s * 24).move(s * 0.092, 1.128, 0.110)), JACKET)
    # Suit chest: seam and a small beacon.
    A.add(trunk(box(0.050, 0.120, 0.012, 0.004).move(0, 1.13, 0.102)), SUIT_LT)
    A.add(cyl(0.015, 0.012, 16, bevel=0.003).rotate(x=90).move(0, 1.175, 0.110), BRASS, 'metal', bone='chest')
    A.add(ball(0.0105, 0.0105, 0.006, 12, 6).move(0, 1.175, 0.117), GLOW, 'glow', bone='chest')

    # Sleeves: puffed jacket sleeve rolled above the elbow, suit below.
    sleeve = upper_arm(A, JACKET, puff=1.28, end=-0.165)
    A.add(sleeve, JACKET, both=True)
    A.add(arm(torus(0.050, 0.015, 20, 8).scale(1, 1.2, 1).move(0, -0.160, 0)), JACKET_DK, both=True)
    A.add(arm(cyl(0.057, 0.020, 20, bevel=0.004).move(0, -0.105, 0)), CREAM, both=True)
    A.add(upper_arm(A, SUIT, end=-0.42, r=1.04), SUIT, both=True)
    # Right hand: bracer and work glove (mirrored to the right side).
    brace = arm(loft([(-0.285, 0.046, 0.047), (-0.30, 0.050, 0.051), (-0.36, 0.047, 0.048), (-0.41, 0.040, 0.041), (-0.42, 0.036, 0.037)], 18, 12), 'forearm.L')
    A.add(brace.mirrored(), CREAM)
    A.add(arm(box(0.018, 0.085, 0.050, 0.006).move(0.044, -0.355, 0), 'forearm.L').mirrored(), JACKET)
    for y in (-0.315, -0.395):
        A.add(arm(cyl(0.050 if y > -0.35 else 0.045, 0.012, 18, bevel=0.003).move(0, y, 0), 'forearm.L').mirrored(), LEATHER)
    glove = arm(hand(1.16), 'hand.L')
    A.add(glove.mirrored(), LEATHER)
    A.add(arm(cyl(0.031, 0.026, 16, bevel=0.007).move(0, -UPPER - FORE + 0.004, 0), 'hand.L').mirrored(), LEATHER)

    # Belt, buckle, pouches.
    belt = loft([(0.905, 0.128, 0.096, -0.003, 0, 2.6), (0.910, 0.133, 0.101, -0.003, 0, 2.6), (0.940, 0.127, 0.096, -0.002, 0, 2.6),
                 (0.945, 0.121, 0.091, -0.002, 0, 2.6)], seg=32)
    A.add(belt, LEATHER, bone='hips')
    A.add(box(0.056, 0.044, 0.018, 0.006).move(0, 0.925, 0.100), BRASS, 'metal', bone='hips')
    A.add(box(0.030, 0.020, 0.012, 0.003).move(0, 0.925, 0.108), SUIT, bone='hips')
    for x, z, ry, w in ((0.118, 0.052, 58, 0.052), (0.132, -0.024, 98, 0.058), (-0.098, 0.070, -42, 0.046)):
        A.add(box(w, 0.066, 0.034, 0.010).rotate(y=ry).move(x, 0.895, z), LEATHER, bone='hips')
        A.add(box(w * 1.08, 0.026, 0.040, 0.008).rotate(y=ry).move(x, 0.920, z), 0x855540, bone='hips')
    # A little lantern swinging from the right hip.
    L = (-0.146, 0.862, -0.012)
    A.add(cyl(0.022, 0.012, 14, bevel=0.003).move(L[0], L[1] + 0.034, L[2]), BRASS, 'metal', bone='hips')
    A.add(cyl(0.024, 0.012, 14, bevel=0.003).move(L[0], L[1] - 0.030, L[2]), BRASS, 'metal', bone='hips')
    A.add(cyl(0.017, 0.056, 14, bevel=0.004).move(L[0], L[1], L[2]), GLOW, 'glow', bone='hips')
    A.add(torus(0.013, 0.003, 14, 6).rotate(x=90).move(L[0], L[1] + 0.050, L[2]), BRASS, 'metal', bone='hips')

    # Trousers, knee plates, boots.
    upper_leg(A, SUIT, baggy=1.10, end=0.27)
    for z, hgt in ((0.066, 0.0),):
        plate = slab([(-0.040, -0.040), (0.040, -0.040), (0.046, 0.020), (0.026, 0.056), (-0.026, 0.056), (-0.046, 0.020)], 0.022, 0.007)
        plate.warp(lambda x, y, zz: (x, y, zz - abs(x) * abs(x) * 7)).move(HIP_X, 0.470, z + 0.008)
        A.add(leg(plate, 'shin.L'), CREAM, both=True)
        A.add(leg(box(0.030, 0.046, 0.010, 0.004).move(HIP_X, 0.474, z + 0.018), 'shin.L'), JACKET, both=True)
    strap = torus(0.064, 0.006, 20, 6).scale(1, 1.6, 1.05)
    A.add(leg(strap.copy().move(HIP_X, 0.455, 0), 'shin.L'), LEATHER, both=True)
    # Side stripe down the thigh.
    A.add(leg(sweep([(HIP_X + 0.080, 0.83, 0), (HIP_X + 0.080, 0.74, 0), (HIP_X + 0.071, 0.60, 0.002), (HIP_X + 0.066, 0.54, 0.003)],
                    [0.013, 0.013, 0.012, 0.010], seg=8, samples=10, up=(1, 0, 0), aspect=0.45)), SUIT_LT, both=True)
    boot(A, LEATHER, DARK, top=0.330, toe=CREAM, wide=1.16, cuff=JACKET)
    shin = loft([(0.300, 0.044, 0.020, 0.068, HIP_X, 2.6), (0.292, 0.050, 0.026, 0.068, HIP_X, 2.6), (0.22, 0.046, 0.026, 0.064, HIP_X, 2.6),
                 (0.145, 0.038, 0.024, 0.066, HIP_X, 2.6), (0.135, 0.032, 0.018, 0.066, HIP_X, 2.6)], seg=18, samples=10)
    A.add(leg(shin, 'shin.L'), CREAM, both=True)
    for y in (0.250, 0.175):
        A.add(leg(torus(0.074, 0.007, 22, 6).scale(1, 1.5, 1.08).move(HIP_X, y, -0.008), 'shin.L'), DARK, both=True)
    A.add(leg(box(0.018, 0.018, 0.012, 0.004).move(HIP_X + 0.080, 0.250, -0.008), 'shin.L'), BRASS, 'metal', both=True)


def gauntlet(A):
    """The arc gauntlet covers the whole left forearm. Arm space, -Y is out."""
    F = 'forearm.L'
    e = -UPPER

    def put(m, c, mat='matte'):
        A.add(arm(m, F), c, mat)
    put(torus(0.050, 0.014, 22, 8).move(0, e - 0.040, 0), LEATHER)
    # Cream housing with a waist, flaring to the barrel.
    put(lathe([(0.046, e - 0.030), (0.066, e - 0.042), (0.078, e - 0.075), (0.080, e - 0.150), (0.074, e - 0.185), (0.066, e - 0.190)], 26, 0.004), CREAM)
    put(lathe([(0.070, e - 0.185), (0.070, e - 0.222)], 24, 0.003), DARK, 'metal')
    put(lathe([(0.076, e - 0.216), (0.086, e - 0.226), (0.088, e - 0.262), (0.080, e - 0.300), (0.066, e - 0.310), (0.056, e - 0.300)], 26, 0.003), BRASS, 'metal')
    put(cyl(0.057, 0.02, 22, bevel=0.0).move(0, e - 0.294, 0), DARK)
    put(ball(0.044, 0.018, 0.044, 20, 8).move(0, e - 0.300, 0), GLOW, 'glow')
    # Orange shroud plates over the housing.
    for a in (0, 120, 240):
        plate = slab([(-0.030, -0.066), (0.030, -0.066), (0.036, 0.034), (0.022, 0.062), (-0.022, 0.062), (-0.036, 0.034)], 0.018, 0.006)
        plate.warp(lambda x, y, z: (x, y, z - x * x * 6)).move(0, e - 0.120, 0.082).rotate(y=a + 90)
        put(plate, JACKET)
        # Claws that frame the lens.
        claw = sweep([(0, e - 0.215, 0.088), (0, e - 0.275, 0.106), (0, e - 0.325, 0.100), (0, e - 0.355, 0.074)], [0.013, 0.017, 0.014, 0.004],
                     seg=8, samples=10, up=(1, 0, 0), aspect=1.4, power=3).rotate(y=a + 30)
        put(claw, CREAM)
    # Glowing coil visible at the waist, and a pressure tank on top.
    put(torus(0.0715, 0.0055, 26, 6).move(0, e - 0.196, 0), GLOW, 'glow')
    put(torus(0.0715, 0.0055, 26, 6).move(0, e - 0.210, 0), GLOW, 'glow')
    tank = lathe([(0.006, -0.056), (0.018, -0.050), (0.021, -0.036), (0.021, 0.036), (0.018, 0.050), (0.006, 0.056)], 16)
    put(tank.move(0.0, e - 0.105, -0.092), SUIT_LT, 'metal')
    put(sweep([(0, e - 0.045, -0.092), (0, e - 0.020, -0.088), (0, e - 0.020, -0.060)], 0.007, seg=6, samples=7, up=(1, 0, 0)), BRASS, 'metal')


def scarf(A):
    # Wrap: a thick soft roll round the neck, sitting inside the collar.
    path = [(math.sin(t) * 0.086, 1.290 + 0.012 * math.cos(t) * -1 + 0.005 * math.sin(3 * t), math.cos(t) * 0.086 - 0.004) for t in
            np.linspace(0, 2 * math.pi, 30, endpoint=False)]
    A.add(sweep(path, 0.030, seg=12, closed=True, up=(0, 1, 0), aspect=0.95), SCARF, bone='chest')
    path = [(math.sin(t) * 0.078, 1.318 + 0.008 * math.sin(t + 0.6), math.cos(t) * 0.074 - 0.002) for t in np.linspace(0, 2 * math.pi, 28, endpoint=False)]
    A.add(sweep(path, 0.021, seg=10, closed=True, up=(0, 1, 0), aspect=0.9), SCARF, bone='chest')
    for side, s in (('L', 1), ('R', -1)):
        bones = [SCARF_BONES[f'scarf{i + 1}.{side}'] for i in range(4)]
        pts = [b[1] for b in bones] + [bones[-1][2]]
        m = sweep([(s * 0.02, 1.295, -0.082)] + pts, [0.024, 0.030, 0.038, 0.043, 0.046, 0.048], seg=12, samples=22, up=(0, 0, 1), aspect=0.16, power=3)
        ch = blend([('chest', 1.33)] + [(f'scarf{i + 1}.{side}', 1.27 - i * 0.125) for i in range(4)], 0.05)
        A.add(m.weigh(lambda p, ch=ch: ch(p[1])), SCARF)
        for y0, col in ((0.835, CREAM), (0.800, CREAM)):
            t = (1.27 - y0) / 0.5
            c = np.array(pts[0]) * (1 - t) + np.array(pts[-1]) * t
            band = box(0.098, 0.014, 0.018, 0.003).rotate(x=10).move(c[0], y0, c[2])
            A.add(band.weigh(lambda p, ch=ch: ch(p[1])), col)


def pack(A):
    """A slim salvage pack that sits under the scarf tails."""
    A.add(box(0.170, 0.190, 0.070, 0.022, 3, top=(0.86, 0.9)).move(0, 1.120, -0.135), LEATHER, bone='chest')
    A.add(box(0.150, 0.060, 0.080, 0.018, 3).move(0, 1.195, -0.137), 0x855540, bone='chest')
    A.add(cyl(0.034, 0.200, 18, bevel=0.010).rotate(z=90).move(0, 1.000, -0.128), SUIT_LT, bone='chest')
    for s in (-1, 1):
        A.add(cyl(0.037, 0.018, 18, bevel=0.004).rotate(z=90).move(s * 0.066, 1.000, -0.128), BRASS, 'metal', bone='chest')
        A.add(box(0.016, 0.110, 0.010, 0.003).move(s * 0.045, 1.13, -0.173), CREAM, bone='chest')


if __name__ == '__main__':
    import clips
    import export
    from person import skeleton
    export.reset()
    rig = skeleton('KitRig', SCARF_BONES)
    build().build(rig, ao_range=0.16)
    clips.bake(rig)
    export.save('kit.glb', animations=True)
