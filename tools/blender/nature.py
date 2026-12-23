"""Trees, rocks, undergrowth and fences for the valley."""
import math

import numpy as np

from export import Asset
from shapes import Mesh, ball, blob, box, cyl, join, lathe, sweep

BARK = 0x7A4E34
BARK_DK = 0x5A3828
LEAF = (0x4FA04A, 0x5DB352, 0x3F8E48)
GOLD = (0xF0B23A, 0xF6C552, 0xDD9428)
PINE = (0x2F7A58, 0x3A8C62, 0x276A50)
STONE = 0xA9A39A
MOSS = 0x86A05A


def split_top(m, limit=0.62):
    """Separate the faces that point up, for moss and snow."""
    up, rest = [], []
    for f in m.f:
        a, b, c = m.v[f[0]], m.v[f[1]], m.v[f[2]]
        n = np.cross(b - a, c - a)
        (up if n[1] / (np.linalg.norm(n) + 1e-12) > limit else rest).append(f)
    return Mesh(m.v, up), Mesh(m.v, rest)


def leaves(rng, centres, radii, count, size):
    """Loose leaf shapes on the canopy surface, to break up the silhouette."""
    v, f = [], []
    centres, radii = np.array(centres), np.array(radii)
    while len(f) < count:
        i = rng.integers(len(centres))
        d = rng.normal(size=3)
        d /= np.linalg.norm(d)
        p = centres[i] + d * radii[i] * 1.0
        if (np.linalg.norm((centres - p), axis=1) < radii * 0.96).any():
            continue
        side = np.cross(d, rng.normal(size=3))
        side /= np.linalg.norm(side)
        up = np.cross(side, d)
        s = size * rng.uniform(0.7, 1.3)
        k = len(v)
        v += [p - d * 0.04, p + side * s * 0.42 + d * s * 0.30 + up * s * 0.4, p + d * s * 0.42 + up * s * 1.15, p - side * s * 0.42 + d * s * 0.30 + up * s * 0.4]
        f.append((k, k + 1, k + 2, k + 3))
    m = Mesh(v, f)
    back = Mesh(v, [q[::-1] for q in f])
    return join(m, back)


def trunk(A, rng, h, r, lean=0.12, branches=3, spread=0.8, color=BARK):
    path = [(0, -0.25, 0), (0, 0.15, 0), (lean * 0.3, h * 0.4, lean * 0.2), (lean, h * 0.75, 0), (lean * 0.9, h, 0)]
    A.add(sweep(path, [r * 1.55, r * 1.12, r * 0.82, r * 0.66, r * 0.4], seg=10, samples=10), color)
    for i in range(5):  # root flare
        a = i * 1.257 + rng.uniform(-0.2, 0.2)
        A.add(sweep([(math.sin(a) * r * 0.5, 0.34, math.cos(a) * r * 0.5), (math.sin(a) * r * 1.4, 0.10, math.cos(a) * r * 1.4), (math.sin(a) * r * 2.3, -0.08, math.cos(a) * r * 2.3)],
                    [r * 0.34, r * 0.42, r * 0.18], seg=7, samples=5), color)
    for i in range(branches):
        a = i * 2.2 + rng.uniform(0, 1)
        y = h * (0.55 + 0.12 * i)
        A.add(sweep([(lean * 0.5, y, 0), (math.sin(a) * spread * 0.5, y + 0.30, math.cos(a) * spread * 0.5), (math.sin(a) * spread, y + 0.75, math.cos(a) * spread)],
                    [r * 0.42, r * 0.34, r * 0.18], seg=7, samples=6), color)


def broadleaf(name, seed, palette, h=2.1, wide=1.0, bark=BARK):
    rng = np.random.default_rng(seed)
    A = Asset(name)
    trunk(A, rng, h, 0.21, color=bark)
    cs, rs = [(0.05, h + 0.95, 0)], [1.02 * wide]
    for i in range(6):
        a = i * 1.047 + rng.uniform(-0.25, 0.25)
        cs.append((math.sin(a) * 0.95 * wide, h + 0.38 + rng.uniform(-0.12, 0.25), math.cos(a) * 0.95 * wide))
        rs.append(rng.uniform(0.58, 0.76) * wide)
    for i in range(3):
        a = i * 2.09 + rng.uniform(0, 1)
        cs.append((math.sin(a) * 0.52 * wide, h + 1.52 + rng.uniform(-0.1, 0.12), math.cos(a) * 0.52 * wide))
        rs.append(rng.uniform(0.50, 0.64) * wide)
    for i, (c, r) in enumerate(zip(cs, rs)):
        A.add(blob(r, seed + i, 0.16, 2, 0.88).move(*c), palette[i % 2 if c[1] > h + 0.9 else 2 * (i % 2)])
    A.add(leaves(rng, cs, [r * 0.95 for r in rs], 420, 0.21), palette[1], ink=False, ao=0.5)
    return A


def conifer(name, seed, tiers=5, height=4.4):
    rng = np.random.default_rng(seed)
    A = Asset(name)
    A.add(sweep([(0, -0.25, 0), (0, 0.4, 0), (0.03, 2.2, 0), (0, height - 0.6, 0)], [0.32, 0.20, 0.14, 0.04], seg=9, samples=7), BARK_DK)
    for t in range(tiers):
        k = t / (tiers - 1)
        r = 1.42 * (1 - k) + 0.42 * k
        y = 0.95 + (height - 1.75) * k
        n, turn = 9 if t < 3 else 7, rng.uniform(0, 1)
        top = 0.78 - 0.12 * k
        # A drooping skirt with separate, slightly ragged boughs.
        v, f = [(0, y + top, 0)], []
        seg = n * 2
        for ring_r, ring_y in ((0.42, 0.46), (0.78, 0.12), (1.0, -0.16)):
            for i in range(seg):
                a = 2 * math.pi * (i + turn) / seg
                tip = i % 2 == 0
                rr = r * ring_r * (1.0 if tip else (0.94, 0.80, 0.66)[(0.42, 0.78, 1.0).index(ring_r)])
                yy = y + ring_y * top - (0.05 if tip else -0.05) * ring_r + rng.uniform(-0.03, 0.03)
                v.append((math.sin(a) * rr, yy, math.cos(a) * rr))
        v.append((0, y + 0.10, 0))
        f += [(0, 1 + i, 1 + (i + 1) % seg) for i in range(seg)]
        for q in (0, 1):
            a0, b0 = 1 + q * seg, 1 + (q + 1) * seg
            f += [(a0 + i, b0 + i, b0 + (i + 1) % seg, a0 + (i + 1) % seg) for i in range(seg)]
        c0 = 1 + 2 * seg
        f += [(c0 + (i + 1) % seg, c0 + i, len(v) - 1) for i in range(seg)]
        A.add(Mesh(v, f).outward(), PINE[t % 3])
    A.add(lathe([(0.12, 0), (0.05, 0.3), (0.001, 0.55)], 7).move(0, height - 0.55, 0), PINE[1])
    return A


def rock(name, seed, squash, moss=True, pieces=1):
    A = Asset(name)
    rng = np.random.default_rng(seed)
    for i in range(pieces):
        s = 1.0 if i == 0 else rng.uniform(0.35, 0.55)
        m = blob(s, seed + i * 7, 0.35, 3, squash, facet=9)
        if i:
            a = rng.uniform(0, 6.28)
            m.move(math.sin(a) * 1.05, -0.12, math.cos(a) * 1.05)
        m.move(0, 0.28, 0)
        top, rest = split_top(m, 0.80)
        A.add(rest, STONE if i % 2 == 0 else 0x98948C)
        A.add(top, MOSS if moss else 0xBDB8AC)
    return A


def bush(name, seed, palette, berries=None):
    rng = np.random.default_rng(seed)
    A = Asset(name)
    cs, rs = [], []
    for i in range(6):
        a = i * 1.05
        k = 0 if i == 0 else 0.42
        cs.append((math.sin(a) * k, 0.34 + (0.16 if i == 0 else rng.uniform(-0.06, 0.05)), math.cos(a) * k))
        rs.append(0.44 if i == 0 else rng.uniform(0.27, 0.36))
        A.add(blob(rs[-1], seed + i, 0.18, 2, 0.9).move(*cs[-1]), palette[i % 3])
    A.add(leaves(rng, cs, [r * 0.95 for r in rs], 70, 0.12), palette[1], ink=False, ao=0.5)
    if berries:
        for i in range(16):
            j = rng.integers(len(cs))
            d = rng.normal(size=3)
            d[1] = abs(d[1])
            d /= np.linalg.norm(d)
            A.add(ball(0.042, seg=7, rings=5).move(*(np.array(cs[j]) + d * rs[j] * 1.0)), berries, ink=False)
    return A


def blade_fan(n, h, w, curl, seed, splay=0.5, segs=3):
    """Grass-like blades; each is a tapering curved strip."""
    rng = np.random.default_rng(seed)
    v, f = [], []
    for i in range(n):
        a = i * 2.399 + rng.uniform(-0.3, 0.3)
        hh, d = h * rng.uniform(0.65, 1.1), np.array([math.sin(a), 0, math.cos(a)])
        side = np.array([d[2], 0, -d[0]])
        base = d * rng.uniform(0.01, 0.07)
        k = len(v)
        for s in range(segs):
            t = s / segs
            p = base + np.array([0, hh * (t - 0.25 * curl * t * t), 0]) + d * hh * splay * (0.3 * t + curl * t * t)
            ww = w * (1 - t * 0.55) * 0.5
            v += [p - side * ww, p + side * ww]
        v.append(base + np.array([0, hh * (1 - 0.25 * curl), 0]) + d * hh * splay * (0.3 + curl))
        for s in range(segs - 1):
            j = k + s * 2
            f.append((j, j + 1, j + 3, j + 2))
        f.append((k + segs * 2 - 2, k + segs * 2 - 1, k + segs * 2))
    return Mesh(v, f)


def two_sided(m):
    return join(m, Mesh(m.v, [q[::-1] for q in m.f]))


def grass():
    A = Asset('grass')
    A.add(blade_fan(8, 0.46, 0.052, 0.55, 3), 0xFFFFFF, ink=False)
    return A


def fern():
    A = Asset('fern')
    m = []
    for i in range(7):
        a = i * 0.9
        d = np.array([math.sin(a), 0, math.cos(a)])
        side = np.array([d[2], 0, -d[0]])
        v, f = [], []
        for s in range(9):
            t = s / 8
            p = d * 0.75 * t + np.array([0, 0.62 * t - 0.62 * t * t * 0.95 + 0.03, 0])
            w = 0.13 * math.sin(math.pi * (0.12 + 0.88 * t)) * (1.0 if s % 2 else 0.55)
            v += [p - side * w + [0, -0.02, 0], p + [0, 0.015, 0], p + side * w + [0, -0.02, 0]]
        for s in range(8):
            j = s * 3
            f += [(j, j + 1, j + 4, j + 3), (j + 1, j + 2, j + 5, j + 4)]
        m.append(Mesh(v, f))
    A.add(two_sided(join(*m)), 0x4E9A56, ink=False)
    return A


def flower(name, petals, r, cup, seed):
    """White petals; the game tints each plant."""
    A = Asset(name)
    v, f = [], []
    for i in range(petals):
        a = i * 2 * math.pi / petals
        d, s = np.array([math.sin(a), 0, math.cos(a)]), np.array([math.cos(a), 0, -math.sin(a)])
        k = len(v)
        c = np.array([0, 0.40, 0])
        v += [c, c + d * r * 0.55 - s * r * 0.34 + [0, cup * 0.45, 0], c + d * r + [0, cup, 0], c + d * r * 0.55 + s * r * 0.34 + [0, cup * 0.45, 0]]
        f.append((k, k + 1, k + 2, k + 3))
    A.add(two_sided(Mesh(v, f)), 0xFFFFFF, ink=False, ao=0.3)
    return A


def flower_stem():
    A = Asset('stem')
    A.add(sweep([(0, 0, 0), (0.01, 0.2, 0.01), (0, 0.40, 0)], 0.011, seg=5, samples=4), 0x5DA048, ink=False)
    A.add(two_sided(blade_fan(3, 0.20, 0.05, 0.6, 5)), 0x5DA048, ink=False)
    A.add(ball(0.030, 0.022, 0.030, 8, 5).move(0, 0.408, 0), 0xF6C23A, ink=False)
    return A


def log():
    A = Asset('log')
    A.add(cyl(0.34, 2.3, 14, r2=0.30, bevel=0.03).rotate(z=88).move(0, 0.28, 0), BARK)
    for x, r in ((1.14, 0.27), (-1.16, 0.30)):
        A.add(cyl(r, 0.04, 14, bevel=0.005).rotate(z=88).move(x, 0.28 + x * 0.034, 0), 0xD2A873)
        A.add(cyl(r * 0.55, 0.05, 12, bevel=0.005).rotate(z=88).move(x, 0.28 + x * 0.034, 0), 0xB98A58)
    A.add(sweep([(0.3, 0.45, 0.1), (0.42, 0.75, 0.2), (0.62, 0.92, 0.22)], [0.10, 0.07, 0.03], seg=8, samples=6), BARK)
    for x, z in ((-0.6, 0.0), (-0.2, 0.08), (0.75, -0.05)):
        A.add(blob(0.20, int(abs(x) * 10), 0.2, 2, 0.35).move(x, 0.60, z), MOSS)
    for x, y, z in ((-0.85, 0.42, 0.29), (-0.68, 0.34, 0.33), (-0.95, 0.28, 0.32)):
        A.add(lathe([(0.11, 0), (0.09, 0.05), (0.01, 0.07)], 12, 0.008).move(x, y, z), 0xE07A3A)
    return A


def fence():
    P = Asset('fencepost')
    P.add(lathe([(0.10, -0.3), (0.095, 0.1), (0.085, 0.98), (0.07, 1.04), (0.01, 1.07)], 9, 0.012).warp(lambda x, y, z: (x + 0.015 * math.sin(y * 4), y, z)), BARK)
    P.add(cyl(0.105, 0.07, 9, bevel=0.012).move(0, 0.80, 0), 0xD8C49A)
    R = Asset('fencerail')  # one unit long down +Z; the game stretches it
    for y, r in ((0.45, 0.05), (0.80, 0.055)):
        R.add(sweep([(0.05, y, z) for z in np.linspace(-0.5, 0.5, 5)], r, seg=8, up=(0, 1, 0), aspect=1.3), 0xA06C42)
    return P, R


def build():
    for A, reach in ((broadleaf('tree0', 1, LEAF), 1.1), (broadleaf('tree1', 5, LEAF, 2.5, 0.92), 1.1), (broadleaf('tree2', 9, GOLD, 2.2, 0.95, 0x8A6A58), 1.1),
                     (conifer('tree3', 2), 0.8), (conifer('tree4', 7, 6, 5.2), 0.8)):
        A.build(ao_range=reach, ground=True, gradient=0.28, rays=24)
    for i, (sq, n) in enumerate(((0.72, 1), (0.95, 2), (0.55, 3))):
        rock(f'rock{i}', 11 + i * 5, sq, True, n).build(ao_range=0.8, ground=True, gradient=0.25, crease=24)
    bush('bush0', 21, LEAF, 0xE4574A).build(ao_range=0.4, ground=True, gradient=0.3)
    bush('bush1', 31, (0x6CA84E, 0x86BC58, 0x5A9648)).build(ao_range=0.4, ground=True, gradient=0.3)
    grass().build(ao_strength=0, gradient=0.3)
    fern().build(ao_strength=0, gradient=0.4)
    flower('petals0', 6, 0.12, 0.03, 1).build(ao_strength=0, gradient=0)
    flower('petals1', 5, 0.09, 0.10, 2).build(ao_strength=0, gradient=0)
    flower_stem().build(ao_strength=0, gradient=0.4)
    log().build(ao_range=0.5, ground=True)
    for A in fence():
        A.build(ao_range=0.3)


if __name__ == '__main__':
    import export
    export.reset()
    build()
    export.save('nature.glb')
