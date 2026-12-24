"""The city around Saffron Rise: four districts, each with its own building
language, all original designs.

- Downtown: copper-roofed trading houses in warm brick and plaster, shop
  fronts with awnings, and the Exchange with its clock tower.
- Uptown: pale limestone villas with teal copper, balconies and the
  observatory on the mesa.
- West Town: the salvage yards. Corrugated sheds, warehouses, a water tower
  and a gantry crane, in timber, rust and patched iron.
- East Town: the windmill quarter. Half-timbered houses with steep roofs,
  greenhouses and wind pumps.

Every building stands on y = 0 with its front facing +Z and its footprint
centred on the origin; the footprints (w x d) match the colliders in
src/game/level/city/buildings.ts.
"""
import math

import numpy as np

from export import Asset
from shapes import Mesh, ball, box, cyl, lathe, slab, sweep, torus
from town import (BRASS, COPPER, COPPER_LT, CREAM, GLASS, IRON, LEAF, STONE, STONE_DK, TIMBER, TIMBER_LT, WARM,
                  arch, awning, chimney, dome, door, shade, tiles, window)

FLOOR = 3.0
BRICK = 0xB8643F
RUST = 0xA85A32
LIME = 0xEDE4D0
SLATE = 0x56606E
TEAL = 0x2F8E92
ZINC = 0x8C96A0

# --- shared pieces ------------------------------------------------------------


def walls(A, w, d, h, color, trim, plinth=STONE_DK):
    A.add(box(w, h, d, 0.06).move(0, h / 2, 0), color)
    A.add(box(w + 0.16, 0.55, d + 0.16, 0.05).move(0, 0.27, 0), plinth)
    # String courses between floors.
    for k in range(1, int(h / FLOOR + 0.01)):
        A.add(box(w + 0.12, 0.16, d + 0.12, 0.03).move(0, k * FLOOR, 0), trim)


def cornice(A, w, d, h, trim):
    A.add(box(w + 0.40, 0.22, d + 0.40, 0.05).move(0, h + 0.05, 0), trim)
    A.add(box(w + 0.24, 0.30, d + 0.24, 0.04).move(0, h - 0.18, 0), shade(trim, 0.9))


def flat_roof(A, w, d, h, trim, seed):
    A.add(box(w - 0.3, 0.12, d - 0.3, 0).move(0, h + 0.08, 0), 0x9A8E7C, ao=0.2, ink=False)
    for s in (-1, 1):
        A.add(box(w + 0.1, 0.6, 0.24, 0.04).move(0, h + 0.35, s * (d / 2 - 0.05)), trim)
        A.add(box(0.24, 0.6, d + 0.1, 0.04).move(s * (w / 2 - 0.05), h + 0.35, 0), trim)
    rng = np.random.default_rng(seed)
    if rng.random() < 0.6:  # rooftop water tank on legs
        x, z = rng.uniform(-0.25, 0.25) * w, -d * 0.2
        for a in range(4):
            A.add(cyl(0.06, 1.2, 6, bevel=0).move(x + (0.55 if a % 2 else -0.55), h + 0.7, z + (0.55 if a < 2 else -0.55)), IRON, 'metal')
        A.add(cyl(0.85, 1.5, 16, bevel=0.04).move(x, h + 2.0, z), TIMBER_LT)
        for y in (1.5, 2.3):
            A.add(torus(0.87, 0.04, 16, 4).move(x, h + y, z), IRON, 'metal')
        A.add(cyl(0.9, 0.5, 16, r2=0.05, bevel=0.02).move(x, h + 3.0, z), RUST, 'metal')
    else:
        chimney(A, w * 0.3, h + 0.1, -d * 0.25, tall=1.6)


def mansard(A, w, d, h, color, wall):
    A.add(box(w + 0.1, 2.0, d + 0.1, 0.05, top=((w - 1.6) / w, (d - 1.6) / d)).move(0, h + 1.0, 0), color, 'metal')
    A.add(box(w - 1.5, 0.2, d - 1.5, 0.04).move(0, h + 2.05, 0), shade(color, 0.8), 'metal')
    for x in np.linspace(-w / 2 + 1.5, w / 2 - 1.5, max(1, round(w / 3))):
        A.add(box(1.0, 1.2, 0.9, 0.04).move(x, h + 0.9, d / 2 - 0.25), wall)
        A.add(slab(arch(0.6, 0.85), 0.06, 0).move(x, h + 0.45, d / 2 + 0.22), GLASS, 'glass')


def cwin(A, x, y, z, w=0.9, h=1.4, shutter=None, lit=False, turn=0, box_=False, seed=0):
    """A light arched window for buildings repeated across the city."""
    def put(m, c, mat='matte', **k):
        A.add(m.rotate(y=turn).move(x, y, z), c, mat, **k)
    put(slab(arch(w, h, 3), 0.05, 0), WARM if lit else GLASS, 'glow' if lit else 'glass')
    put(box(w + 0.16, 0.14, 0.12, 0.02, seg=1).move(0, h + 0.04, 0.02), CREAM)
    for s in (-1, 1):
        put(box(0.08, h, 0.1, 0.0).move(s * (w / 2 + 0.03), h / 2, 0.02), CREAM)
        if shutter:
            put(box(w * 0.48, h - 0.1, 0.05, 0.01, seg=1).rotate(y=-s * 20).move(s * (w * 0.78), h / 2 - 0.05, 0.12), shutter)
    put(box(0.04, h - 0.1, 0.06, 0).move(0, h / 2 - 0.05, 0.03), CREAM)
    put(box(w + 0.3, 0.1, 0.24, 0.02, seg=1).move(0, -0.04, 0.08), STONE)
    if box_:
        put(box(w * 0.95, 0.22, 0.26, 0.02, seg=1).move(0, -0.18, 0.2), TIMBER)
        for i in range(4):
            put(ball(0.1, 0.08, 0.1, 6, 4).move((i / 3 - 0.5) * w * 0.8, -0.02, 0.22), (0xE8596A, 0xF0A32A, LEAF, 0xB58AE0)[(seed + i) % 4], ink=False)


def window_rows(A, w, d, h, floors, seed, lit=0.2, shutter=None, start=1, side=True, flowers=0.25):
    """Arched windows across the front and back, a few on the sides."""
    rng = np.random.default_rng(seed)
    n = max(1, int((w - 1.0) / 2.1))
    xs = np.linspace(-(n - 1) * 1.05, (n - 1) * 1.05, n)
    for k in range(start, floors):
        y = k * FLOOR + 0.75
        for x in xs:
            cwin(A, x, y, d / 2 + 0.02, 0.9, 1.4, shutter=shutter if rng.random() < 0.6 else None,
                   lit=rng.random() < lit, box_=rng.random() < flowers, seed=int(rng.integers(99)))
            cwin(A, x, y, -d / 2 - 0.02, 0.9, 1.4, turn=180, lit=rng.random() < lit, box_=False, seed=1)
        if side:
            m = max(1, int((d - 1.5) / 3))
            for z in np.linspace(-(m - 1) * 1.5, (m - 1) * 1.5, m):
                for s in (-1, 1):
                    cwin(A, s * (w / 2 + 0.02), y, z, 0.8, 1.3, turn=s * 90, lit=rng.random() < lit, box_=False, seed=2)


def shopfront(A, w, d, color, cloth, seed):
    """Ground floor: a glazed front either side of the door, an awning and a name board."""
    z = d / 2 + 0.03
    door(A, 0, z, color=color)
    for s in (-1, 1):
        x = s * (w / 4 + 0.3)
        ww = w / 2 - 2.0
        if ww < 0.8:
            continue
        A.add(box(ww, 1.7, 0.08, 0.02).move(x, 1.45, z), WARM if (seed + s) % 3 == 0 else GLASS, 'glow' if (seed + s) % 3 == 0 else 'glass')
        A.add(box(ww + 0.2, 0.14, 0.14, 0.03).move(x, 2.35, z + 0.02), CREAM)
        A.add(box(ww + 0.3, 0.5, 0.3, 0.03).move(x, 0.35, z + 0.1), STONE)
        for k in (-1, 1):
            A.add(box(0.08, 1.7, 0.1, 0.02).move(x + k * ww / 2, 1.45, z + 0.02), CREAM)
    awning(A, w - 0.8, 2.85, z, *cloth, reach=1.1, drop=0.35, stripes=2 * round(w / 1.6) + 1)
    A.add(box(min(3.4, w - 1), 0.7, 0.09, 0.035).move(0, 2.62 + 0.6, z), TIMBER)


def balcony(A, x, y, z, w, color=IRON):
    A.add(box(w, 0.14, 0.9, 0.03).move(x, y, z + 0.45), STONE)
    A.add(box(w, 0.06, 0.06, 0.01).move(x, y + 0.9, z + 0.88), color, 'metal')
    for t in np.linspace(-w / 2 + 0.05, w / 2 - 0.05, max(3, round(w / 0.25))):
        A.add(box(0.035, 0.85, 0.035, 0).move(x + t, y + 0.47, z + 0.88), color, 'metal')


def vine(A, x, z, h, seed):
    from shapes import blob
    for k in range(int(h / 0.4)):
        A.add(blob(0.16 + 0.05 * (k % 3), seed * 9 + k, 0.3, 1, 0.9).move(x + 0.14 * math.sin(k * 1.4), 0.5 + k * 0.36, z), (LEAF, 0x4E9446)[k % 2], ink=False)


# --- generic town house -------------------------------------------------------

def house(name, w, d, floors, wall, roof, roof_style, ground, seed, cloth=(0xD08A35, CREAM), shutter=None, balconies=False):
    A = Asset(name)
    h = floors * FLOOR
    trim = shade(wall, 0.84)
    walls(A, w, d, h, wall, trim)
    if ground == 'shop':
        shopfront(A, w, d, (0x3F7F86, 0xA8573A, 0x5F7F4A, 0x8A5A78)[seed % 4], cloth, seed)
        start = 1
    elif ground == 'arcade':
        n = max(2, round(w / 2.6))
        for i in range(n + 1):
            x = -w / 2 + 0.3 + i * (w - 0.6) / n
            A.add(box(0.5, 2.6, 0.5, 0.05).move(x, 1.3, d / 2 + 0.9), STONE)
        A.add(box(w + 0.2, 0.5, 1.6, 0.05).move(0, 2.85, d / 2 + 0.6), trim)
        door(A, 0, d / 2 + 0.03)
        start = 1
    else:
        door(A, 0, d / 2 + 0.03, color=(0x3F7F86, 0xA8573A, 0x5F7F4A, 0x8A5A78)[seed % 4])
        for s in (-1, 1):
            if w > 5:
                cwin(A, s * (w / 2 - 1.3), 0.95, d / 2 + 0.02, 0.9, 1.3, shutter=shutter, box_=True, seed=seed + s)
        start = 1
    window_rows(A, w, d, h, floors, seed, shutter=shutter, start=start)
    if balconies:
        for k in range(1, floors):
            balcony(A, 0, k * FLOOR + 0.55, d / 2, min(w - 1, 3.4))
    if roof_style == 'tiles':
        cornice(A, w, d, h, trim)
        tiles(A, w + 0.6, d / 2 + 0.45, d * 0.35, h + 0.12, roof, shade(roof, 0.8))
        chimney(A, w * 0.28, h + d * 0.18, -d * 0.2)
    elif roof_style == 'flat':
        cornice(A, w, d, h, trim)
        flat_roof(A, w, d, h + 0.15, trim, seed)
    elif roof_style == 'mansard':
        cornice(A, w, d, h, trim)
        mansard(A, w, d, h + 0.15, roof, wall)
    elif roof_style == 'dome':
        cornice(A, w, d, h, trim)
        flat_roof(A, w, d, h + 0.15, trim, seed + 1)
        dome(A, min(w, d) * 0.22, h + 0.7, roof, COPPER_LT, h=0.9)
    elif roof_style == 'steep':
        # Half-timbered gable for East Town.
        tiles(A, w + 0.5, d / 2 + 0.5, d * 0.75, h + 0.05, roof, shade(roof, 0.8), curve=0.1)
        A.add(slab([(-d / 2, 0), (d / 2, 0), (0, d * 0.72)], w - 0.1, 0).rotate(y=90).move(0, h, 0), wall)
        for x in (-w / 2 - 0.02, w / 2 + 0.02):
            for k in range(floors):
                for z in np.linspace(-d / 2 + 0.1, d / 2 - 0.1, 4):
                    A.add(box(0.14, FLOOR - 0.2, 0.14, 0.02).move(x, k * FLOOR + FLOOR / 2, z), TIMBER)
        for z in (d / 2 + 0.04, -d / 2 - 0.04):
            for k in range(floors):
                for x in np.linspace(-w / 2 + 0.1, w / 2 - 0.1, 4):
                    A.add(box(0.14, FLOOR - 0.6, 0.14, 0.02).move(x, k * FLOOR + FLOOR / 2 + 0.2, z), TIMBER)
                A.add(box(w, 0.16, 0.16, 0.02).move(0, k * FLOOR + FLOOR - 0.05, z), TIMBER)
    if seed % 3 == 0:
        vine(A, w / 2 - 0.2, d / 2 + 0.05, min(h, 6), seed)
    return A


# --- Downtown -----------------------------------------------------------------

def exchange():
    """The Exchange: a colonnaded trading hall with a clock tower. 18 x 12, tower to 24."""
    A = Asset('dt_exchange')
    w, d, h = 18, 12, 8
    walls(A, w, d, h, 0xF0DDBA, 0xCDB48E)
    for i in range(8):
        x = -w / 2 + 1.2 + i * (w - 2.4) / 7
        A.add(lathe([(0.42, 0), (0.42, 0.3), (0.32, 0.45), (0.30, 6.0), (0.40, 6.2), (0.45, 6.5)], 16, 0.02).move(x, 0.55, d / 2 + 1.6), LIME)
    A.add(box(w + 0.4, 0.55, 3.4, 0.05).move(0, 0.27, d / 2 + 1.3), STONE)
    A.add(box(w + 0.6, 1.2, 3.6, 0.06).move(0, 7.6, d / 2 + 1.4), 0xCDB48E)
    A.add(slab([(-w / 2 - 0.3, 0), (w / 2 + 0.3, 0), (0, 2.4)], 0.8, 0.05).move(0, 8.2, d / 2 + 2.6), 0xF0DDBA)
    A.add(slab(arch(2.0, 1.6), 0.1, 0).move(0, 8.5, d / 2 + 3.05), WARM, 'glow')
    for x in (-5, 0, 5):
        A.add(slab(arch(2.0, 4.2), 0.1, 0.01).move(x, 0.6, d / 2 + 0.04), GLASS if x else 0x3F6F7A, 'glass')
    window_rows(A, w, d, h, 3, 41, start=1, side=True, flowers=0)
    A.add(box(w - 0.4, 0.3, d - 0.4, 0.04).move(0, h + 0.1, 0), 0xCDB48E)
    tiles(A, w + 0.4, d / 2 + 0.4, 3.0, h + 0.25, COPPER, COPPER_LT, curve=0.2)
    # Clock tower behind the portico.
    tx, tz = 0, -d / 2 + 2.5
    A.add(box(4.2, 12, 4.2, 0.08).move(tx, h + 6, tz), 0xF0DDBA)
    A.add(box(4.6, 0.4, 4.6, 0.05).move(tx, h + 12.1, tz), 0xCDB48E)
    for a in range(4):
        m = cyl(1.3, 0.12, 32, bevel=0.02).rotate(x=90).move(0, h + 10, 2.12)
        A.add(m.rotate(y=a * 90, about=(0, 0, 0)).move(tx, 0, tz), 0xFFF2C8, 'glow')
        ring_ = torus(1.32, 0.09, 32, 6).rotate(x=90).move(0, h + 10, 2.16)
        A.add(ring_.rotate(y=a * 90).move(tx, 0, tz), BRASS, 'metal')
        hand = box(0.1, 1.0, 0.04, 0).move(0, h + 10.45, 2.22)
        A.add(hand.rotate(y=a * 90).move(tx, 0, tz), IRON, 'metal')
        hand2 = box(0.1, 0.7, 0.04, 0).rotate(z=-60, about=(0, h + 10, 0)).move(0, 0, 2.22)
        A.add(hand2.rotate(y=a * 90).move(tx, 0, tz), IRON, 'metal')
        for s in (-1, 1):
            A.add(slab(arch(0.9, 2.2), 0.1, 0).move(s * 0.9, h + 5.5, 2.12).rotate(y=a * 90).move(tx, 0, tz), GLASS, 'glass')
    A.add(box(3.6, 2.6, 3.6, 0.05).move(tx, h + 13.5, tz), 0xF0DDBA)
    for a in range(4):
        A.add(slab(arch(1.4, 2.0), 0.12, 0).move(0, h + 12.4, 1.82).rotate(y=a * 90).move(tx, 0, tz), 0x2A2A30)
    A.add(lathe([(2.4, 0), (1.6, 1.2), (0.6, 3.2), (0.08, 5.0), (0.02, 6.0)], 4, 0.03).rotate(y=45).move(tx, h + 14.8, tz), COPPER, 'metal')
    A.add(ball(0.25, seg=10, rings=6).move(tx, h + 20.6, tz), BRASS, 'metal')
    return A


def signal_mast():
    """A tall iron mast with a brass weathervane and a lamp; marks the downtown crossroads."""
    A = Asset('dt_mast')
    A.add(box(1.4, 0.6, 1.4, 0.05).move(0, 0.3, 0), STONE)
    A.add(lathe([(0.22, 0), (0.16, 6), (0.1, 9)], 10, 0.01).move(0, 0.6, 0), IRON, 'metal')
    for y in (3, 6):
        A.add(torus(0.28, 0.05, 12, 5).move(0, y, 0), BRASS, 'metal')
    A.add(sweep([(0, 9.4, -0.8), (0, 9.4, 0.8)], 0.04, seg=6), IRON, 'metal')
    A.add(slab([(0, 0), (0.9, 0.3), (0, 0.6)], 0.04, 0).move(0, 9.1, 0.8), BRASS, 'metal')
    A.add(ball(0.28, seg=12, rings=8).move(0, 9.8, 0), WARM, 'glow')
    A.add(lathe([(0.02, 0.3), (0.36, 0.05), (0.38, 0)], 12).move(0, 9.9, 0), COPPER, 'metal')
    return A


# --- Uptown -------------------------------------------------------------------

def observatory():
    """Round limestone tower on a terrace, a slotted copper dome and a brass telescope. 9 x 9, to 18."""
    A = Asset('up_observatory')
    A.add(cyl(4.4, 1.2, 32, bevel=0.06).move(0, 0.6, 0), STONE)
    A.add(lathe([(3.2, 0), (3.0, 12), (3.3, 12.3), (3.3, 12.8), (3.0, 12.9)], 32, 0.04).move(0, 1.2, 0), LIME)
    for y in (4.5, 8.5):
        A.add(torus(3.12, 0.12, 32, 6).move(0, y, 0), 0xCFC5B0)
        for a in range(0, 360, 60):
            A.add(slab(arch(0.8, 1.6), 0.1, 0).move(0, y + 0.4, 3.05).rotate(y=a), WARM if a % 120 else GLASS, 'glow' if a % 120 else 'glass')
    door(A, 0, 3.1)
    A.add(box(3.2, 0.3, 2.2, 0.03).move(0, 1.1, 4.2), STONE)
    dome(A, 3.1, 14.1, COPPER, COPPER_LT, h=0.95)
    A.add(box(0.7, 3.2, 3.4, 0.02).rotate(x=-35).move(0, 15.8, 1.0), 0x1E2430)
    A.add(cyl(0.32, 4.0, 14, r2=0.42, bevel=0.03).rotate(x=-50).move(0, 16.4, 1.6), BRASS, 'metal')
    for a in range(0, 360, 30):
        A.add(cyl(0.09, 1.0, 6, bevel=0).move(4.2 * math.sin(math.radians(a)), 1.7, 4.2 * math.cos(math.radians(a))), CREAM)
    A.add(torus(4.2, 0.07, 48, 5).move(0, 2.2, 0), CREAM)
    return A


def gazebo():
    """An open copper-roofed pavilion for the uptown gardens. 5 x 5."""
    A = Asset('up_gazebo')
    A.add(cyl(2.6, 0.4, 8, bevel=0.04).rotate(y=22.5).move(0, 0.2, 0), STONE)
    for a in range(8):
        x, z = 2.2 * math.sin(a * math.pi / 4), 2.2 * math.cos(a * math.pi / 4)
        A.add(lathe([(0.14, 0), (0.12, 2.7), (0.2, 2.9)], 10).move(x, 0.4, z), CREAM)
    A.add(lathe([(2.8, 0), (2.6, 0.3), (1.2, 1.4), (0.1, 2.2), (0.02, 2.6)], 8, 0.03).rotate(y=22.5).move(0, 3.3, 0), COPPER, 'metal')
    A.add(cyl(0.9, 0.5, 16, bevel=0.03).move(0, 0.65, 0), STONE_DK)
    return A


def balustrade():
    """One 4 m length of stone balustrade along the mesa edge."""
    A = Asset('up_balustrade')
    A.add(box(4.0, 0.2, 0.5, 0.03).move(0, 0.1, 0), STONE)
    A.add(box(4.0, 0.16, 0.55, 0.03).move(0, 1.02, 0), LIME)
    for x in np.linspace(-1.8, 1.8, 10):
        A.add(lathe([(0.1, 0), (0.14, 0.2), (0.07, 0.45), (0.13, 0.65), (0.08, 0.82)], 8).move(x, 0.18, 0), LIME)
    return A


def retaining_wall():
    """4 m of dressed-stone retaining wall, 6 m tall; sunk into the ground as needed."""
    A = Asset('city_wall')
    A.add(box(4.0, 6.0, 1.0, 0.04).move(0, 3.0, 0), 0xA99C86)
    rng = np.random.default_rng(7)
    for r in range(10):
        off = 0.5 if r % 2 else 0
        for c in range(4):
            x = -1.5 + c + off
            if x > 1.9:
                continue
            A.add(box(0.96, 0.56, 0.08, 0.03).move(x, 0.3 + r * 0.6, 0.52), shade(0xB9AD98, rng.uniform(0.85, 1.05)))
    A.add(box(4.1, 0.25, 1.2, 0.03).move(0, 6.1, 0), STONE)
    return A


# --- West Town ----------------------------------------------------------------

def corrugated(A, w, length, y, z0, z1, color, dark):
    """A sheet of corrugated iron from z0 (height y) to z1, w wide across X."""
    n = max(6, round(w / 0.25))
    v, f = [], []
    rows = 2
    for r in range(rows + 1):
        t = r / rows
        for c in range(n * 2 + 1):
            x = -w / 2 + c * w / (n * 2)
            v.append((x, y[0] + (y[1] - y[0]) * t + (0.05 if c % 2 else 0), z0 + (z1 - z0) * t))
    for r in range(rows):
        for c in range(n * 2):
            a = r * (n * 2 + 1) + c
            f.append((a, a + 1, a + n * 2 + 2, a + n * 2 + 1))
    m = Mesh(v, f)
    A.add(m, color, 'metal')
    A.add(Mesh(np.array(v) - [0, 0.03, 0], [q[::-1] for q in f]), dark, 'metal', ink=False)


def warehouse():
    """Salvage warehouse: timber frame, corrugated walls and roof, sliding doors. 14 x 10."""
    A = Asset('wt_warehouse')
    w, d, h = 14, 10, 6
    A.add(box(w, h, d, 0.05).move(0, h / 2, 0), 0x8E7A62)
    A.add(box(w + 0.2, 0.5, d + 0.2, 0.04).move(0, 0.25, 0), STONE_DK)
    for x in np.linspace(-w / 2, w / 2, 6):
        for z in (d / 2 + 0.06, -d / 2 - 0.06):
            A.add(box(0.3, h, 0.2, 0.03).move(x, h / 2, z), TIMBER)
    for z in np.linspace(-d / 2, d / 2, 4):
        for x in (w / 2 + 0.06, -w / 2 - 0.06):
            A.add(box(0.2, h, 0.3, 0.03).move(x, h / 2, z), TIMBER)
    A.add(slab([(-d / 2, 0), (d / 2, 0), (0, 3)], w, 0).rotate(y=90).move(0, h, 0), 0x8E7A62)
    for s in (-1, 1):
        corrugated(A, w + 0.8, 0, (h + 3.15, h - 0.15), 0, s * (d / 2 + 0.6), RUST if s > 0 else ZINC, 0x5A4030)
    # Big sliding doors, one ajar.
    A.add(box(4.4, 4.6, 0.16, 0.03).move(-1.2, 2.3, d / 2 + 0.2), 0x6F5A44)
    A.add(box(4.4, 4.6, 0.16, 0.03).move(2.6, 2.3, d / 2 + 0.32), 0x7F6A50)
    A.add(box(9.6, 0.2, 0.3, 0.02).move(0.7, 4.75, d / 2 + 0.3), IRON, 'metal')
    A.add(box(3.8, 4.4, 0.05, 0).move(-1.2, 2.3, d / 2 + 0.1), 0x1C1A1A)
    for k in range(4):
        A.add(box(0.12, 4.4, 0.06, 0).rotate(z=45 if k % 2 else -45).move(-1.2 + (k - 1.5) * 0.9 + 0.45, 2.3, d / 2 + 0.3), TIMBER_LT)
    for x in (-4.5, 4.5):
        A.add(slab(arch(1.4, 1.2), 0.08, 0).move(x, 4.2, d / 2 + 0.06), WARM, 'glow')
    A.add(box(3.6, 0.8, 0.12, 0.03).move(-4.5, 5.6, d / 2 + 0.2), 0x3A5A5E)
    return A


def shed(name='wt_shed', w=8, d=6, seed=0):
    """A lean-to workshop with a patched roof and a stovepipe. 8 x 6."""
    A = Asset(name)
    h = 3.6
    A.add(box(w, h, d, 0.04).move(0, h / 2, 0), (0x9A8468, 0x7E8A84, 0xA07258)[seed % 3])
    A.add(box(w + 0.2, 0.4, d + 0.2, 0.04).move(0, 0.2, 0), STONE_DK)
    corrugated(A, w + 0.6, 0, (h + 1.2, h - 0.2), -d / 2 - 0.4, d / 2 + 0.6, (RUST, ZINC, 0x7A8A6A)[seed % 3], 0x5A4030)
    A.add(slab([(-d / 2, h), (d / 2, h), (-d / 2, h + 1.15)], w - 0.05, 0).rotate(y=90), shade(0x9A8468, 0.9))
    door(A, -w * 0.2, d / 2 + 0.03, color=0x5F7F4A)
    A.add(box(2.2, 1.2, 0.08, 0.02).move(w * 0.22, 1.7, d / 2 + 0.03), WARM if seed % 2 else GLASS, 'glow' if seed % 2 else 'glass')
    A.add(box(2.4, 0.14, 0.2, 0.02).move(w * 0.22, 1.05, d / 2 + 0.06), TIMBER)
    for k in range(3):  # patched panels
        A.add(box(1.1, 0.8, 0.05, 0.01).rotate(z=(k - 1) * 6).move(-w / 2 + 1 + k * 2.6, 2.7, -d / 2 - 0.05), (RUST, ZINC, 0xB08A40)[(k + seed) % 3], 'metal')
    A.add(cyl(0.16, 2.2, 10, bevel=0).move(w / 2 - 1, h + 1.6, -d / 4), IRON, 'metal')
    A.add(cyl(0.3, 0.2, 10, r2=0.05, bevel=0).move(w / 2 - 1, h + 2.8, -d / 4), IRON, 'metal')
    return A


def water_tower():
    """Riveted tank on four braced legs. 5 x 5, 13 tall."""
    A = Asset('wt_watertower')
    for sx in (-1, 1):
        for sz in (-1, 1):
            A.add(box(0.3, 9, 0.3, 0.03).move(sx * 1.8, 4.5, sz * 1.8), TIMBER)
            A.add(box(0.8, 0.4, 0.8, 0.03).move(sx * 1.8, 0.2, sz * 1.8), STONE)
    for y in (2.5, 6):
        for s in (-1, 1):
            A.add(box(3.7, 0.16, 0.16, 0.02).rotate(z=35).move(0, y, s * 1.8), TIMBER_LT)
            A.add(box(0.16, 0.16, 3.7, 0.02).rotate(x=35).move(s * 1.8, y, 0), TIMBER_LT)
    A.add(lathe([(2.5, 0), (2.5, 3.2), (2.6, 3.3), (0.4, 4.6), (0.02, 4.8)], 24, 0.03).move(0, 9, 0), RUST, 'metal')
    for y in (9.6, 10.6, 11.6):
        A.add(torus(2.52, 0.06, 24, 4).move(0, y, 0), IRON, 'metal')
    A.add(slab([(-1.4, 0), (1.4, 0), (1.4, 0.9), (-1.4, 0.9)], 0.06, 0.01).move(0, 10.4, 2.52), CREAM)
    for k in range(8):
        A.add(box(0.06, 0.06, 0.8, 0).move(-2.1, 0.5 + k * 1.1, 2.1), IRON, 'metal')
    return A


def crane():
    """A rail-mounted gantry crane over the salvage yard. 12 x 4, 9 tall."""
    A = Asset('wt_crane')
    for sx in (-1, 1):
        for sz in (-1, 1):
            A.add(box(0.35, 8, 0.35, 0.02).move(sx * 5.8, 4, sz * 1.6), 0xD8A030, 'metal')
        A.add(box(0.5, 0.5, 4.0, 0.03).move(sx * 5.8, 0.25, 0), IRON, 'metal')
        for y in (2, 5):
            A.add(box(0.12, 3.6, 0.12, 0).rotate(x=40).move(sx * 5.8, y + 1.4, 0), 0xC08820, 'metal')
    for sz in (-1, 1):
        A.add(box(12.2, 0.6, 0.4, 0.03).move(0, 8.2, sz * 1.6), 0xD8A030, 'metal')
    A.add(box(2.0, 1.2, 3.6, 0.04).move(1.5, 7.4, 0), 0x3A5A5E)
    A.add(cyl(0.05, 3.6, 6, bevel=0).move(1.5, 5.0, 0), IRON, 'metal')
    A.add(torus(0.3, 0.07, 12, 5).rotate(x=90).move(1.5, 3.0, 0), IRON, 'metal')
    A.add(box(1.6, 0.6, 0.6, 0.02).move(1.5, 3.4, 0), RUST, 'metal')
    return A


def scrap_pile(seed=0):
    """A heap of salvage: plates, pipes, a wheel, a crate. About 3 x 3."""
    A = Asset(f'wt_scrap{seed}')
    rng = np.random.default_rng(seed + 5)
    for k in range(9):
        c = (RUST, ZINC, 0x6A6E74, 0xB08A40, 0x7A8A6A)[k % 5]
        A.add(box(rng.uniform(0.6, 1.6), rng.uniform(0.08, 0.5), rng.uniform(0.6, 1.4), 0.03)
              .rotate(x=rng.uniform(-25, 25), y=rng.uniform(0, 180), z=rng.uniform(-25, 25))
              .move(rng.uniform(-1, 1), 0.15 + k * 0.12, rng.uniform(-1, 1)), c, 'metal')
    A.add(cyl(0.15, 2.2, 10, bevel=0).rotate(z=80, y=rng.uniform(0, 90)).move(0, 0.4, 0.6), IRON, 'metal')
    A.add(torus(0.55, 0.16, 16, 6).rotate(x=70).move(-0.8, 0.6, -0.5), 0x2A2A2E)
    return A


# --- East Town ----------------------------------------------------------------

def windmill():
    """Tapered plaster tower with a turning cap. The sails are their own model. 6 x 6, 12 tall."""
    A = Asset('et_windmill')
    A.add(lathe([(3.0, 0), (2.9, 0.5), (2.3, 9.5), (2.5, 9.7), (2.5, 10.0)], 20, 0.04), 0xF2E6CC)
    for y in (3.2, 6.4):
        A.add(slab(arch(0.8, 1.3), 0.1, 0).move(0, y, 2.6 - y * 0.06), WARM if y > 5 else GLASS, 'glow' if y > 5 else 'glass')
    door(A, 0, 2.95, color=0x3F7F86)
    A.add(torus(2.75, 0.08, 24, 5).move(0, 6.1, 0), TIMBER)
    A.add(lathe([(2.6, 0), (2.6, 0.4), (1.8, 1.8), (0.6, 2.6), (0.05, 2.8)], 16, 0.03).move(0, 10.0, 0), 0x5F7F4A)
    A.add(cyl(0.35, 1.4, 12, bevel=0.03).rotate(x=90).move(0, 11.2, 2.4), TIMBER)
    return A


def sails():
    """Four cloth sails on timber lattices, spinning about local +Z at the origin."""
    A = Asset('et_sails')
    A.add(cyl(0.45, 0.5, 12, bevel=0.04).rotate(x=90), BRASS, 'metal')
    for a in range(4):
        arm = box(0.2, 5.6, 0.16, 0.02).move(0, 3.0, 0.1)
        A.add(arm.rotate(z=a * 90), TIMBER)
        cloth = box(1.3, 4.4, 0.04, 0.01).move(0.75, 3.4, 0.16)
        A.add(cloth.rotate(z=a * 90), (CREAM, 0xE9C98A)[a % 2])
        for k in range(5):
            A.add(box(1.4, 0.06, 0.06, 0).move(0.75, 1.4 + k * 1.0, 0.18).rotate(z=a * 90), TIMBER_LT)
    return A


def greenhouse():
    """Iron-and-glass greenhouse with planting beds inside. 10 x 6."""
    A = Asset('et_greenhouse')
    w, d, h = 10, 6, 2.6
    A.add(box(w + 0.2, 0.6, d + 0.2, 0.04).move(0, 0.3, 0), BRICK)
    A.add(box(w, h, d, 0).move(0, 0.6 + h / 2, 0), 0x9FD4D8, 'glass', ink=False)
    A.add(slab([(-d / 2, 0), (d / 2, 0), (0, 2)], w, 0).rotate(y=90).move(0, 0.6 + h, 0), 0x9FD4D8, 'glass', ink=False)
    for x in np.linspace(-w / 2, w / 2, 9):
        for s in (-1, 1):
            A.add(box(0.07, h, 0.07, 0).move(x, 0.6 + h / 2, s * d / 2), 0xE8ECE4, 'metal')
            A.add(sweep([(x, 0.6 + h, s * d / 2), (x, 0.6 + h + 2, 0)], 0.04, seg=4), 0xE8ECE4, 'metal')
    A.add(box(w + 0.1, 0.1, 0.1, 0).move(0, 2.6 + h - 0.6 + 2, 0), 0xE8ECE4, 'metal')
    for s in (-1, 1):
        A.add(box(w - 1, 0.5, 1.4, 0.03).move(0, 0.9, s * 1.6), TIMBER)
        for x in np.linspace(-w / 2 + 1, w / 2 - 1, 7):
            from shapes import blob
            A.add(blob(0.35, int(x * 7 + s * 3 + 100), 0.3, 1, 0.9).move(x, 1.4, s * 1.6), (LEAF, 0x4E9446, 0x78B957)[int(x + 50) % 3], ink=False)
    return A


def wind_pump():
    """A lattice tower with a many-bladed rotor, pumping water for the gardens. 3 x 3, 9 tall."""
    A = Asset('et_windpump')
    for sx in (-1, 1):
        for sz in (-1, 1):
            A.add(box(0.12, 8.4, 0.12, 0).rotate(x=sz * 4, z=-sx * 4).move(sx * 0.9, 4.2, sz * 0.9), IRON, 'metal')
    for y in (2, 4, 6):
        for s in (-1, 1):
            A.add(box(2.0 - y * 0.12, 0.06, 0.06, 0).move(0, y, s * (1.0 - y * 0.06)), IRON, 'metal')
            A.add(box(0.06, 0.06, 2.0 - y * 0.12, 0).move(s * (1.0 - y * 0.06), y, 0), IRON, 'metal')
    A.add(cyl(0.2, 0.8, 10, bevel=0.02).rotate(x=90).move(0, 8.6, 0), IRON, 'metal')
    for a in range(16):
        A.add(box(0.28, 1.4, 0.03, 0).move(0, 0.9, 0).rotate(y=12).rotate(z=a * 22.5).move(0, 8.6, 0.4), 0xE8ECE4, 'metal')
    A.add(slab([(0, 0), (2.0, 0.5), (2.0, -0.5)], 0.04, 0).rotate(y=90).move(0, 8.6, -1.6), 0xD9653A)
    A.add(cyl(1.0, 1.0, 16, bevel=0.03).move(1.8, 0.5, 0), STONE)
    return A


# --- shared street pieces -------------------------------------------------------

def signpost():
    """A finger post with four blank boards; the game paints district names on them."""
    A = Asset('city_signpost')
    A.add(box(0.2, 3.2, 0.2, 0.03).move(0, 1.6, 0), TIMBER)
    A.add(ball(0.16, seg=10, rings=6).move(0, 3.25, 0), BRASS, 'metal')
    return A


def market_cart():
    A = Asset('city_cart')
    A.add(box(2.2, 0.8, 1.2, 0.04).move(0, 1.0, 0), TIMBER_LT)
    for s in (-1, 1):
        A.add(torus(0.5, 0.07, 16, 5).rotate(x=90).move(-0.4, 0.5, s * 0.66), TIMBER)
        A.add(sweep([(1.1, 1.0, s * 0.4), (2.0, 0.6, s * 0.4)], 0.04, seg=5), TIMBER)
    for k in range(6):
        A.add(ball(0.18, seg=8, rings=6).move(-0.7 + (k % 3) * 0.5, 1.5, -0.25 + (k // 3) * 0.5), (0xF0A32A, 0xD9653A, LEAF)[k % 3], ink=False)
    return A


# --- the build ----------------------------------------------------------------

# name, w, d, floors, wall, roof, roof style, ground floor, cloth, shutter, balconies
HOUSES = [
    # Downtown
    ('dt_trade0', 8, 8, 3, 0xEBC9A0, COPPER, 'flat', 'shop', (0xD08A35, CREAM), None, False),
    ('dt_trade1', 8, 8, 3, BRICK, COPPER, 'tiles', 'shop', (0x2F7F8E, CREAM), 0x2F7F8E, False),
    ('dt_trade2', 10, 8, 4, 0xF1D9A6, 0x3E8F9C, 'mansard', 'arcade', None, None, True),
    ('dt_trade3', 6, 8, 3, 0xDCB49A, 0xB5563C, 'tiles', 'shop', (0xC8524A, CREAM), 0xA8485A, False),
    ('dt_trade4', 10, 10, 4, 0xC97B55, COPPER, 'dome', 'shop', (0x5F9A5A, CREAM), None, True),
    # Uptown
    ('up_villa0', 12, 10, 2, LIME, TEAL, 'tiles', 'door', None, 0x2F8E92, True),
    ('up_villa1', 10, 10, 3, 0xF4EEE0, 0x3E8F9C, 'mansard', 'door', None, None, True),
    ('up_manor', 14, 12, 3, 0xEFE6D2, COPPER, 'dome', 'arcade', None, None, True),
    ('up_terrace', 8, 9, 3, 0xE7DDC8, SLATE, 'mansard', 'door', None, 0x5F7F4A, True),
    # East Town
    ('et_house0', 7, 7, 2, 0xF2E6CC, 0x8A4A3A, 'steep', 'door', None, 0x5F7F4A, False),
    ('et_house1', 6, 8, 2, 0xEADCC0, 0x5F6F8A, 'steep', 'door', None, 0xA8573A, False),
    ('et_row', 6, 9, 3, 0xF2DCC0, 0x7C5A44, 'steep', 'shop', (0x7F9A45, CREAM), 0x7F9A45, True),
    # West Town
    ('wt_cottage', 6, 6, 1, 0xC9B79A, RUST, 'tiles', 'door', None, None, False),
]

def build():
    for i, (name, w, d, floors, wall, roof, style, ground, cloth, shutter, balc) in enumerate(HOUSES):
        house(name, w, d, floors, wall, roof, style, ground, i * 7 + 3, cloth or (0xD08A35, CREAM), shutter, balc).build(ao_range=0.9, ground=True, gradient=0.10, rays=12)
    for A in (exchange(), observatory(), warehouse(), water_tower(), crane(), windmill(), greenhouse(), wind_pump(),
              shed('wt_shed0', 8, 6, 0), shed('wt_shed1', 6, 5, 1), shed('wt_shed2', 7, 6, 2), gazebo()):
        A.build(ao_range=0.9, ground=True, gradient=0.10, rays=12)
    for A in (signal_mast(), balustrade(), retaining_wall(), scrap_pile(0), scrap_pile(1), signpost(), market_cart()):
        A.build(ao_range=0.5, ground=True, rays=12)
    sails().build(ao_range=0.4, ground=False, rays=8)


if __name__ == '__main__':
    import export
    export.reset()
    build()
    export.save('city.glb')
