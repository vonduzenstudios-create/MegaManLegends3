"""The Runnels: the brick storm drains under the city, and the Sumpers in them.

Saffron Rise's builders dug their drains in warm red brick with granite
curbs and copper pipework that has gone green. Later someone left a fleet of
little copper drain-cleaning drones running down here; nobody remembers
whose, and they have stopped being friendly. src/game/underground assembles
the kit to fit a grid of six-metre cells. Wall fronts face +Z.
"""
import math

import numpy as np

from export import Asset
from ruin import petal
from shapes import Mesh, ball, box, cyl, lathe, slab, sweep, torus

BRICK = (0xA4553B, 0x96492F, 0xB2654A, 0x8C4530, 0x9E5A44)
BRICK_DK = 0x5E2E22
GRANITE = (0x8A8C90, 0x7C7E83, 0x96989B)
GRANITE_DK = 0x55575D
COPPER = 0xC07A45
VERDIGRIS = (0x5FA58E, 0x4E8F7B, 0x6DB59C)
IRON = 0x3B3E46
IRON_LT = 0x5B606B
AMBER = 0xFFB347
AMBER_LT = 0xFFE0A0
GRIME = 0x3C3A2C
WOOD = (0x7A5A3C, 0x6B4E33, 0x86643F)

WALL_H = 5.0


def back(A, y0, y1, w=3.0):
    A.add(Mesh([(-w / 2, y0, -0.2), (w / 2, y0, -0.2), (w / 2, y1, -0.2), (-w / 2, y1, -0.2)], [(0, 1, 2, 3)]), 0x2A1712, ink=False)


def bricks(A, x0, x1, y0, y1, rng, bw=0.6, bh=0.3, z=0.0, stain=None):
    """Running-bond brick courses on the plane z (fronts at z)."""
    rows = max(1, round((y1 - y0) / bh))
    h = (y1 - y0) / rows
    for r in range(rows):
        y = y0 + (r + 0.5) * h
        x = x0 - (bw / 2 if r % 2 else 0)
        while x < x1 - 1e-3:
            a, b = max(x, x0), min(x + bw, x1)
            if b - a > 0.05:
                col = BRICK[rng.integers(len(BRICK))]
                if stain is not None and y < stain:
                    col = GRIME if rng.random() < 0.5 else BRICK_DK
                A.add(box(b - a - 0.03, h - 0.03, 0.14, 0).move((a + b) / 2, y, z - 0.07 + rng.uniform(-0.015, 0.015)), col)
            x += bw


def walls():
    out = []
    for v in range(2):
        A = Asset(f'sewer_wall{v}')
        rng = np.random.default_rng(70 + v)
        back(A, 0, WALL_H)
        # Granite plinth along the walkway, green with damp.
        A.add(box(3.0, 0.5, 0.3, 0.04, 1).move(0, 0.25, -0.05), GRANITE_DK)
        A.add(box(3.0, 0.08, 0.36, 0.02, 1).move(0, 0.52, -0.04), GRANITE[0])
        bricks(A, -1.5, 1.5, 0.56, 3.5, rng, stain=1.1)
        # Corbel course and the copper main that runs the length of every tunnel.
        A.add(box(3.0, 0.16, 0.30, 0.03, 1).move(0, 3.58, -0.02), GRANITE[1])
        A.add(cyl(0.16, 3.0, 14, bevel=0).rotate(z=90).move(0, 3.88, 0.12), COPPER, 'metal')
        for s in (-1, 1):
            A.add(torus(0.17, 0.035, 14, 6).rotate(z=90).move(s * 1.1, 3.88, 0.12), VERDIGRIS[0], 'metal')
            A.add(box(0.06, 0.4, 0.3, 0.01, 1).move(s * 1.1, 3.7, -0.02), IRON)
        bricks(A, -1.5, 1.5, 3.66, WALL_H, rng)
        if v:
            # An outfall: a round mouth with a grille, trickling.
            A.add(torus(0.42, 0.09, 20, 8).rotate(x=90).move(0, 1.7, 0.02), GRANITE[2])
            A.add(cyl(0.40, 0.1, 20, bevel=0).rotate(x=90).move(0, 1.7, -0.08), 0x120A08, ink=False)
            for i in range(-2, 3):
                A.add(box(0.04, 0.74 * math.cos(i * 0.32), 0.04, 0).move(i * 0.15, 1.7, 0.02), IRON_LT, 'metal')
            A.add(box(0.36, 1.0, 0.03, 0).move(0, 1.05, 0.03), VERDIGRIS[1], ink=False)
            # A caged lamp on a bracket.
            lamp(A, 1.0, 2.7, 0.0)
        out.append(A)
    return out


def lamp(A, x, y, z):
    A.add(box(0.12, 0.12, 0.42, 0.02, 1).move(x, y + 0.42, z + 0.2), IRON)
    A.add(cyl(0.13, 0.08, 10, bevel=0.01).move(x, y + 0.32, z + 0.38), COPPER, 'metal')
    A.add(ball(0.11, 0.15, 0.11, 10, 8).move(x, y + 0.15, z + 0.38), AMBER, 'glow')
    for i in range(4):
        a = math.radians(i * 90 + 45)
        A.add(sweep([(x + math.sin(a) * 0.13, y + 0.30, z + 0.38 + math.cos(a) * 0.13), (x + math.sin(a) * 0.15, y + 0.12, z + 0.38 + math.cos(a) * 0.15),
                     (x, y - 0.04, z + 0.38)], 0.012, seg=4, samples=6), IRON_LT, 'metal')


def vault():
    """A brick rib across a 6 m tunnel (local X), the ceiling and the curbs."""
    R = Asset('sewer_rib')
    out = []
    n = 13
    for i in range(n):
        a0, a1 = math.pi * i / n, math.pi * (i + 1) / n
        pts = []
        for a in (a0, a1):
            pts.append((-math.cos(a) * 3.0, 3.6 + math.sin(a) * 1.35))
        inner = [(-math.cos(a) * 2.55, 3.6 + math.sin(a) * 1.0) for a in (a1, a0)]
        R.add(slab(pts + inner, 0.5, 0.0).move(0, 0, 0), BRICK[i % 5])
    for s in (-1, 1):
        R.add(box(0.5, 0.3, 0.6, 0.04, 1).move(s * 2.75, 3.6, 0), GRANITE[2])
    R.add(box(0.5, 0.42, 0.62, 0.05, 1).move(0, 4.82, 0), GRANITE[0])
    out.append(R)

    roof = Asset('sewer_roof')  # six metres square, faces down
    roof.add(Mesh([(-3, 0, -3), (3, 0, -3), (3, 0, 3), (-3, 0, 3)], [(0, 1, 2, 3)]), 0x3A1D16, ink=False)
    rng = np.random.default_rng(3)
    for i in range(6):
        roof.add(box(6.0, 0.12, 0.9, 0).move(0, -0.06, -2.55 + i * 1.02), BRICK[rng.integers(5)])
    out.append(roof)

    curb = Asset('sewer_curb')  # one metre along Z; top at y 0, face drops to -0.75 toward +X
    curb.add(box(0.36, 0.22, 0.98, 0.03, 1).move(-0.18, -0.11, 0), GRANITE[0])
    curb.add(box(0.30, 0.56, 1.0, 0.02, 1).move(-0.15, -0.5, 0), GRANITE_DK)
    curb.add(box(0.03, 0.26, 1.0, 0).move(0.005, -0.58, 0), VERDIGRIS[2], ink=False)
    out.append(curb)
    return out


def props():
    out = []
    lad = Asset('sewer_ladder')  # up a shaft from the walkway to y 8, against a wall at z = 0
    for s in (-1, 1):
        lad.add(box(0.07, 8.0, 0.07, 0.01, 1).move(s * 0.3, 4.0, 0.2), IRON, 'metal')
    for i in range(26):
        lad.add(cyl(0.025, 0.6, 6, bevel=0).rotate(z=90).move(0, 0.3 + i * 0.3, 0.2), IRON_LT, 'metal')
    out.append(lad)

    shaft = Asset('sewer_shaft')  # a round brick shaft 2.4 m across, 5 m to 9 m up
    rng = np.random.default_rng(8)
    for k in range(10):
        for i in range(16):
            a = (i + (k % 2) * 0.5) * 22.5
            shaft.add(box(0.46, 0.38, 0.2, 0).move(0, 5.2 + k * 0.4, 1.3).rotate(y=a), BRICK[rng.integers(5)])
    shaft.add(torus(1.25, 0.12, 24, 6).move(0, 5.0, 0), GRANITE[1])
    out.append(shaft)

    grate = Asset('sewer_grate')  # bars across a 6 m tunnel, 5 m tall, centred on x
    for i in range(16):
        x = -2.85 + i * 0.38
        grate.add(cyl(0.035, 5.0, 6, bevel=0).move(x, 2.5, 0), IRON, 'metal')
    for y in (0.4, 2.0, 3.6):
        grate.add(box(6.0, 0.14, 0.1, 0.02, 1).move(0, y, 0), IRON_LT, 'metal')
    out.append(grate)

    valve = Asset('sewer_valve')  # stands on the walkway; wheel faces +Z at 1.2 m
    valve.add(cyl(0.16, 1.1, 12, bevel=0.02).move(0, 0.55, 0), COPPER, 'metal')
    valve.add(cyl(0.26, 0.12, 14, bevel=0.02).move(0, 0.06, 0), IRON)
    valve.add(cyl(0.2, 0.2, 12, bevel=0.02).rotate(x=90).move(0, 1.2, 0.1), VERDIGRIS[0], 'metal')
    out.append(valve)
    wheel = Asset('sewer_wheel')  # spins about Z
    wheel.add(torus(0.36, 0.035, 24, 6).rotate(x=90), 0xC23A2A)
    for i in range(5):
        wheel.add(box(0.03, 0.72, 0.03, 0).rotate(z=i * 36), IRON_LT, 'metal')
    wheel.add(cyl(0.06, 0.08, 10, bevel=0).rotate(x=90), IRON)
    out.append(wheel)

    bridge = Asset('sewer_bridge')  # spans 2.4 m of channel along X, 1.6 m wide, top at y 0.05
    for i in range(6):
        bridge.add(box(2.8, 0.08, 0.24, 0.02, 1).move(0, 0.01, -0.65 + i * 0.26), WOOD[i % 3])
    for s in (-1, 1):
        bridge.add(box(2.8, 0.1, 0.08, 0.01, 1).move(0, -0.08, s * 0.7), IRON, 'metal')
        bridge.add(box(0.05, 0.9, 0.05, 0.01, 1).move(1.2, 0.45, s * 0.75), IRON, 'metal')
        bridge.add(box(0.05, 0.9, 0.05, 0.01, 1).move(-1.2, 0.45, s * 0.75), IRON, 'metal')
        bridge.add(box(2.5, 0.05, 0.05, 0.01, 1).move(0, 0.88, s * 0.75), COPPER, 'metal')
    out.append(bridge)

    barrel = Asset('sewer_barrel')
    barrel.add(lathe([(0.3, 0), (0.36, 0.2), (0.38, 0.5), (0.36, 0.8), (0.3, 1.0), (0.01, 1.0)], 16), VERDIGRIS[1], 'metal')
    for y in (0.18, 0.82):
        barrel.add(torus(0.365, 0.03, 16, 4).move(0, y, 0), IRON, 'metal')
    out.append(barrel)

    crate = Asset('sewer_crate')
    crate.add(box(0.9, 0.9, 0.9, 0.03, 1).move(0, 0.45, 0), WOOD[0])
    for s in (-1, 1):
        crate.add(box(0.92, 0.12, 0.92, 0.02, 1).move(0, 0.45 + s * 0.36, 0), WOOD[2])
        crate.add(box(0.1, 0.9, 0.94, 0.02, 1).move(s * 0.4, 0.45, 0), WOOD[1])
    out.append(crate)

    heap = Asset('junk_heap')  # the sort of pile a salvager can't walk past
    rng = np.random.default_rng(12)
    for i in range(14):
        a, r = rng.uniform(0, 6.28), rng.uniform(0, 0.7)
        y = 0.08 + (0.7 - r) * 0.4
        kind = i % 4
        p = (math.sin(a) * r, y, math.cos(a) * r)
        if kind == 0:
            m = torus(0.14, 0.04, 12, 4)  # a gear-ish ring
            for k in range(8):
                heap.add(box(0.06, 0.06, 0.06, 0).move(0, 0, 0.18).rotate(y=k * 45).rotate(x=rng.uniform(-60, 60)).move(*p), IRON_LT, 'metal')
            heap.add(m.rotate(x=rng.uniform(-60, 60)).move(*p), IRON_LT, 'metal')
        elif kind == 1:
            heap.add(cyl(0.06, rng.uniform(0.5, 0.9), 8, bevel=0).rotate(x=90, y=rng.uniform(0, 180)).move(*p), COPPER, 'metal')
        elif kind == 2:
            heap.add(box(rng.uniform(0.2, 0.4), 0.06, rng.uniform(0.2, 0.4), 0.01, 1).rotate(rng.uniform(-30, 30), rng.uniform(0, 90), 0).move(*p), VERDIGRIS[i % 3], 'metal')
        else:
            heap.add(cyl(0.09, 0.2, 10, bevel=0.01).rotate(z=rng.uniform(0, 90)).move(*p), GRANITE[1])
    heap.add(ball(0.06, 0.06, 0.06, 8, 6).move(0.1, 0.5, 0.05), AMBER, 'glow')
    out.append(heap)

    frame = Asset('hatch_frame')  # a manhole set into the street, 1.4 m across
    frame.add(torus(0.72, 0.07, 28, 6, flat=0.5).move(0, 0.02, 0), IRON, 'metal')
    frame.add(cyl(0.66, 0.02, 24, bevel=0).move(0, -0.005, 0), 0x0A0706, ink=False)
    out.append(frame)
    lid = Asset('hatch_lid')  # hinge on its -X edge at the origin
    lid.add(cyl(0.64, 0.06, 28, bevel=0.015).move(0.64, 0.03, 0), IRON_LT, 'metal')
    for i in range(6):
        lid.add(slab(petal(0.26, 0.46, 6), 0.02, 0).rotate(x=-90).move(0, 0.065, 0).rotate(y=i * 60).move(0.64, 0, 0), COPPER, 'metal', ink=False)
    lid.add(torus(0.55, 0.02, 28, 4).move(0.64, 0.065, 0), COPPER, 'metal', ink=False)
    out.append(lid)
    return out


def sumper():
    """A copper drain-cleaning drone. Body origin 0.45 m above the floor; legs pivot at the hips."""
    B = Asset('sumper')
    shell = lathe([(0.56, -0.12), (0.58, 0.0), (0.52, 0.16), (0.38, 0.30), (0.18, 0.38), (0.01, 0.40)], 24)
    B.add(shell, COPPER, 'metal')
    B.add(lathe([(0.48, -0.25), (0.58, -0.13), (0.01, -0.13)], 24), IRON)
    B.add(torus(0.575, 0.03, 28, 6).move(0, -0.04, 0), VERDIGRIS[0], 'metal')
    B.add(torus(0.42, 0.025, 24, 6).move(0, 0.27, 0), VERDIGRIS[1], 'metal')
    for i in range(10):
        B.add(ball(0.03, 0.03, 0.03, 6, 4).move(0, -0.04, 0.6).rotate(y=i * 36 + 18), IRON_LT, 'metal', ink=False)
    # One big lamp eye under a hood.
    B.add(cyl(0.2, 0.12, 18, bevel=0.02).rotate(x=90).move(0, 0.08, 0.52), IRON)
    B.add(ball(0.15, 0.15, 0.06, 16, 8).move(0, 0.08, 0.59), AMBER, 'glow')
    B.add(ball(0.06, 0.06, 0.03, 10, 6).move(0, 0.08, 0.63), AMBER_LT, 'glow')
    B.add(slab([(-0.24, 0), (0.24, 0), (0.18, 0.1), (-0.18, 0.1)], 0.22, 0.01).rotate(x=-20).move(0, 0.22, 0.5), COPPER, 'metal')
    # A scrub-brush jaw.
    B.add(box(0.5, 0.1, 0.16, 0.02, 1).move(0, -0.18, 0.5), IRON)
    for i in range(9):
        B.add(box(0.03, 0.12, 0.03, 0).move(-0.2 + i * 0.05, -0.28, 0.52), 0xD9C56A, ink=False)
    # Exhaust stack.
    B.add(cyl(0.06, 0.22, 10, bevel=0.01).move(0, 0.48, -0.18), IRON_LT, 'metal')
    B.add(cyl(0.04, 0.02, 10, bevel=0).move(0, 0.6, -0.18), AMBER, 'glow')

    L = Asset('sumper_leg')  # hip at the origin, foot 0.5 m out along +X and down
    L.add(ball(0.08, 0.08, 0.08, 10, 6), IRON)
    L.add(sweep([(0, 0, 0), (0.3, 0.12, 0), (0.48, -0.4, 0)], [0.05, 0.045, 0.03], seg=6, samples=10), COPPER, 'metal')
    L.add(cyl(0.05, 0.06, 8, bevel=0.01).move(0.48, -0.42, 0), IRON)
    return [B, L]


def build():
    for A in walls():
        A.build(ao_range=0.35, gradient=0.1, rays=20)
    for A in vault():
        A.build(ao_range=0.4, gradient=0, rays=20)
    for A in props():
        A.build(ao_range=0.4, ground=A.name in ('sewer_barrel', 'sewer_crate', 'junk_heap', 'sewer_valve'), rays=24)
    for A in sumper():
        A.build(ao_range=0.3)


if __name__ == '__main__':
    import export
    export.reset()
    build()
    export.save('sewer.glb')
