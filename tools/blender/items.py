"""Small things you kick, collect or fire."""
import math

from export import Asset
from ruin import BRASS, SLATE_DK, gem, petal
from shapes import ball, box, cyl, lathe, project, slab, sweep, torus


def can():
    """A dented sunpear soda can, 0.13 m across and 0.32 m tall."""
    A = Asset('can')
    body = lathe([(0.095, -0.16), (0.118, -0.145), (0.13, -0.12), (0.13, 0.115), (0.112, 0.145), (0.112, 0.155)], 28)
    body.warp(lambda x, y, z: (x * (1 - 0.10 * math.exp(-((y - 0.02) / 0.06) ** 2) * max(0, -x / 0.13)), y, z))
    A.add(body, 0xE2482F)
    A.add(lathe([(0.1325, -0.055), (0.1325, 0.075)], 28).warp(lambda x, y, z: (x * (1 - 0.10 * math.exp(-((y - 0.02) / 0.06) ** 2) * max(0, -x / 0.13)), y, z)), 0xFFF1D6, ink=False)
    # A sunpear on the label.
    A.add(slab([(math.sin(t) * (0.036 + 0.010 * math.cos(t)) * 0.95, -math.cos(t) * 0.042) for t in [i * math.pi / 10 for i in range(20)]], 0.012, 0).move(0, 0.002, 0.131), 0xF2A32C, ink=False)
    A.add(slab(petal(0.022, 0.045, 5), 0.012, 0).rotate(z=-50).move(0.004, 0.043, 0.131), 0x4E9A45, ink=False)
    for y in (-0.155, 0.152):
        A.add(torus(0.108, 0.008, 28, 6).move(0, y, 0), 0xC9D0DA, 'metal')
    A.add(cyl(0.104, 0.008, 24, bevel=0).move(0, 0.147, 0), 0xB4BCC8, 'metal')
    A.add(torus(0.026, 0.007, 14, 5, flat=0.6).move(0, 0.157, 0.022), 0xDDE3EA, 'metal')
    A.add(cyl(0.028, 0.004, 14, bevel=0).move(0, 0.153, 0.062), 0x2A2D38, ink=False)
    return A


def chit(name, color, light, r, h):
    """Origin in the middle, about one unit tall so the game can size it."""
    A = Asset(name)
    A.add(gem(r, h, 6, 2, 0.4), color, 'glow')
    A.add(gem(r * 0.62, h * 1.06, 6, 4, 0.4), light, 'glow')
    for i in range(3):
        A.add(slab(petal(r * 0.95, h * 0.95, 7), 0.10, 0.02, 1).rotate(x=-20).move(0, -h * 0.98, r * 0.36).rotate(y=i * 120), BRASS, 'metal')
    return A


def vial():
    """Life energy in a brass-capped flask."""
    A = Asset('vial')
    A.add(ball(0.62, 0.62, 0.62, 18, 12), 0x54D6FF, 'glow')
    A.add(ball(0.34, 0.34, 0.34, 12, 8).move(-0.16, 0.18, 0.42), 0xD8F8FF, 'glow')
    for s in (-1, 1):
        A.add(lathe([(0.52, 0.42), (0.58, 0.50), (0.44, 0.68), (0.22, 0.80), (0.24, 0.92), (0.01, 0.94)], 18).scale(1, s, 1), BRASS, 'metal')
    for i in range(3):
        A.add(sweep([(0, -0.5, 0.50), (0, 0, 0.74), (0, 0.5, 0.50)], 0.06, seg=7, samples=11, up=(1, 0, 0)).rotate(y=60 + i * 120), BRASS, 'metal')
    return A


def seeker():
    A = Asset('seeker')
    A.add(lathe([(0.05, -0.24), (0.085, -0.20), (0.09, 0.10), (0.07, 0.12)], 14).rotate(x=90), 0xF3EBDC)
    A.add(lathe([(0.082, 0.10), (0.06, 0.22), (0.01, 0.31)], 14).rotate(x=90), 0xE8663C)
    A.add(torus(0.088, 0.013, 16, 6).rotate(x=90).move(0, 0, 0.10), BRASS, 'metal')
    for i in range(3):
        A.add(slab([(0, -0.22), (0, 0.0), (0.12, -0.20), (0.12, -0.28)], 0.018, 0.004, 1).rotate(x=90).move(0.07, 0, 0).rotate(z=i * 120 + 90), 0x2F7F86)
    A.add(ball(0.055, 0.055, 0.12, 10, 7).move(0, 0, -0.27), 0xFFD27A, 'glow')
    return A


def core():
    """The Graven core and its brass cage; the cage turns on its own."""
    H = Asset('graven_core')
    H.add(gem(0.36, 0.60, 8, 7), 0xFFC83D, 'glow')
    for s in (-1, 1):
        H.add(lathe([(0.20, 0.60), (0.12, 0.70), (0.17, 0.78), (0.01, 0.92)], 12).scale(1, s, 1), BRASS, 'metal')
        for i in range(6):
            H.add(slab(petal(0.20, 0.36, 7), 0.04, 0.01, 1).rotate(x=-38).move(0, 0.28, 0.36).rotate(y=i * 60).scale(1, s, 1), BRASS, 'metal')
    C = Asset('graven_cage')
    C.add(torus(0.80, 0.045, 48, 8), BRASS, 'metal')
    for i in range(6):
        C.add(slab(petal(0.16, 0.26, 6), 0.05, 0).rotate(x=90).move(0, 0, 0.80).rotate(y=i * 60), 0x7DF3E4, 'glow')
    C.add(torus(0.68, 0.028, 44, 6).rotate(x=62), SLATE_DK, 'metal')
    return H, C


def build():
    for A in (can(), chit('chit0', 0x57E06A, 0xC9FFC0, 0.62, 0.95), chit('chit1', 0x3F9BFF, 0xC4E6FF, 0.62, 0.95), chit('chit2', 0xFF5070, 0xFFD0D8, 0.66, 0.95),
              vial(), seeker(), *core()):
        A.build(ao_range=0.2 if A.name != 'can' else 0.05, gradient=0.05)


if __name__ == '__main__':
    import export
    export.reset()
    build()
    export.save('items.glb')
