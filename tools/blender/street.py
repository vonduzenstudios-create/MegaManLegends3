"""Life on the city streets: passers-by, cars and the strays of West Town.

All original designs.

- streetfolk.glb: fifteen passers-by on the shared rig (person.py), with the
  idle, idleLook and walk clips. Each district dresses its own way: West Town
  in patched hand-me-downs, downtown in work and shop clothes, East Town in
  farm and mill gear, uptown in silk, gold and fur.
- street.glb: six cars (front faces +Z, wheels left off: the game spins
  `veh_wheel_*` at axle spots listed in src/game/street/vehicles.ts), and
  cats and possums split into body, head, tail and leg so the game can move
  each part (pivots listed in src/game/street/strays.ts).

    .venv-blender/bin/python tools/blender/street.py          # both files
    .venv-blender/bin/python tools/blender/street.py props    # street.glb only
"""
import math
import sys

import numpy as np

from export import Asset
from folk import (BRASS, CREAM, LEATHER, belt, bare_arms, buttons, collar, curls, fringe, hands, layer, long_hair, scalp,
                  short_hair, skirt, skirt_weights, sleeves)
from person import (FORE, HIP_X, UPPER, arm, big_head, boot, face, leg, lock, neck, torso, trunk, tuft, upper_leg)
from shapes import ball, blob, box, cyl, lathe, loft, oval, project, slab, sweep, torus

GOLD = 0xE8B84A
CHROME = 0xD6DCE4
GLASS = 0x2F5566
RUST = 0xA85A32
TYRE = 0x24232A


# --- shared clothing ------------------------------------------------------------

def patch(A, target, x, y, w, h, color, both=False):
    """A sewn-on square patch pressed onto a garment's front."""
    m = project([(x - w, y - h), (x + w, y - h * 0.9), (x + w * 0.9, y + h), (x - w * 1.05, y + h * 0.95)], target, lift=0.004)
    A.add(trunk(m) if y > 0.8 else leg(m), color, both=both)


def coat(A, c, length=0.42, flare=1.25, top=1.24, open_front=False):
    """A long coat from the shoulders to below the knee: a torso layer and a skirt."""
    t = layer(A, c, [(0.90, 0.150, 0.118, -0.004, 0, 2.6), (1.00, 0.140, 0.108, 0.0, 0, 2.6), (1.10, 0.160, 0.112, 0.002, 0, 2.7),
                     (1.20, 0.160, 0.104, -0.004, 0, 2.6), (top, 0.118, 0.086, -0.010, 0, 2.3), (1.28, 0.078, 0.068, -0.010, 0, 2.2)])
    s = skirt(A, c, length, flare)
    if open_front:
        A.add(trunk(box(0.012, 0.42, 0.010, 0.003).move(0, 1.0, 0.124)), 0x2A2630)
    return t, s


def tie(A, c, y=1.24):
    A.add(trunk(slab([(-0.016, y), (0.016, y), (0.026, y - 0.21), (0, y - 0.24), (-0.026, y - 0.21)], 0.010, 0.003).move(0, 0, 0.112)), c)


def strap(A, c, a=0.13, b=-0.13):
    """A bag strap across the chest from one shoulder to the other hip."""
    A.add(trunk(sweep([(a, 1.25, -0.02), (a * 0.8, 1.20, 0.10), (0, 1.07, 0.122), (b * 0.8, 0.94, 0.115), (b, 0.90, 0.02)], 0.012, seg=6, samples=16,
                      up=(0, 0, 1), aspect=0.4)), c)


def scarf_head(A, c, knot=True):
    """A headscarf wrapped over the hair and knotted at the nape."""
    A.add(loft([(1.43, 0.150, 0.158, -0.022), (1.50, 0.156, 0.162, -0.018), (1.56, 0.150, 0.156, -0.016), (1.62, 0.118, 0.128, -0.016),
                (1.655, 0.06, 0.07, -0.016), (1.668, 0.004, 0.004, -0.016)], seg=24, samples=10)
          .warp(lambda x, y, z: (x, max(y, 1.54) if z > 0.05 else y, z)), c, bone='head')
    if knot:
        A.add(ball(0.036, 0.030, 0.028, 10, 6).move(0, 1.46, -0.160), c, bone='head')
        for s in (-1, 1):
            A.add(lock([(s * 0.01, 1.45, -0.165), (s * 0.03, 1.38, -0.17), (s * 0.04, 1.31, -0.15)], 0.030, 0.3), c, bone='head')


def beanie(A, c, cuff=None):
    A.add(lathe([(0.158, 1.50), (0.160, 1.56), (0.148, 1.62), (0.11, 1.675), (0.05, 1.70), (0.002, 1.705)], 24).move(0, 0, -0.012), c, bone='head')
    A.add(torus(0.160, 0.018, 24, 6).scale(1, 1.6, 1).move(0, 1.515, -0.012), cuff or c, bone='head')


def brim_hat(A, c, band, brim=0.23, crown=0.10, y=1.57, droop=0.0):
    A.add(lathe([(brim, y - droop), (brim - 0.004, y + 0.008 - droop), (0.150, y + 0.018), (0.146, y + 0.03), (0.140, y + 0.03 + crown),
                 (0.11, y + 0.05 + crown), (0.01, y + 0.052 + crown)], 30, 0.004).move(0, 0, -0.012), c, bone='head')
    A.add(lathe([(0.150, y + 0.024), (0.147, y + 0.055)], 30).move(0, 0, -0.012), band, bone='head')


def shades(A, c=0x15151C, rim=GOLD):
    """Dark round sunglasses."""
    for s in (-1, 1):
        A.add(cyl(0.032, 0.008, 18, bevel=0.002).rotate(x=90).move(s * 0.054, 1.458, 0.150), c, 'glass', bone='head', ao=0)
        A.add(torus(0.033, 0.0035, 18, 5).rotate(x=90).move(s * 0.054, 1.458, 0.152), rim, 'metal', bone='head')
    A.add(sweep([(-0.022, 1.462, 0.154), (0.022, 1.462, 0.154)], 0.003, seg=5), rim, 'metal', bone='head')


def necklace(A, c, n=14, r=0.078, y=1.258, size=0.010, mat='metal'):
    for i in range(n):
        t = math.pi * (0.15 + 0.7 * i / (n - 1))
        A.add(ball(size, seg=8, rings=5).move(math.cos(t) * r * 1.2, y - math.sin(t) * 0.05, math.sin(t) * r + 0.02), c, mat, bone='chest', ao=0.3)


def stubble(A, H, c):
    A.add(project([(-0.07, 1.36), (0.07, 1.36), (0.06, 1.41), (-0.06, 1.41)], H, lift=0.0012, grid=3), c, bone='head', ao=0)


def beard(A, c, n=7, long=1.0):
    for i in range(n):
        x = (i - (n - 1) / 2) * 0.026
        A.add(lock([(x, 1.392, 0.118 - abs(x) * 0.55), (x * 1.05, 1.352, 0.130 - abs(x) * 0.6), (x * 0.8, 1.33 - 0.03 * long, 0.128 - abs(x) * 0.4)],
                   0.028, 0.6), c, bone='head')


def sneaker(A, c, sole=0xF2EEE6, stripe=None):
    boot(A, c, sole, top=0.13, toe=sole, wide=1.04)
    if stripe:
        A.add(leg(torus(0.062, 0.008, 18, 5).scale(1, 1, 1.15).move(HIP_X, 0.07, -0.005)), stripe, both=True)


# --- West Town: patched, faded, made to last ---------------------------------------

def wt_drifter():
    A = Asset('wt_drifter')
    skin = 0x5A3826
    H = face(A, skin, iris=0x3A2418, line=0x150D0A, brow=0x8C8A84, jaw=1.12, smile=0.1, brow_tilt=0.006, eye=0.92)
    stubble(A, H, 0x3E2A20)
    neck(A, skin)
    beanie(A, 0x56664A, 0x46543C)
    t, s = coat(A, 0x6B5A44, 0.44, 1.30)
    for x, y, w, h, c in ((-0.07, 1.10, 0.03, 0.035, 0x8A6A4A), (0.08, 0.98, 0.028, 0.03, 0x4E5A6A)):
        patch(A, t, x, y, w, h, c)
    patch(A, s, 0.06, 0.66, 0.035, 0.04, 0x7A3E34)
    sleeves(A, 0x6B5A44, end=-0.40, r=1.22, puff=1.15, cuff=0x5A4A38)
    hands(A, skin, 1.12)
    A.add(arm(lathe([(0.034, -0.380), (0.050, -0.384), (0.047, -0.43), (0.034, -0.455)], 16, 0.004), 'forearm.L'), 0x3E3A36, both=True)
    upper_leg(A, 0x55565C, baggy=1.2, end=0.24, start=0.62)
    boot(A, 0x4A3A2E, 0x2A2626, top=0.24, wide=1.1)
    return A


def wt_hoodie():
    A = Asset('wt_hoodie')
    skin, hair = 0xC08A62, 0x1A1416
    face(A, skin, iris=0x4A3020, line=0x1A1214, brow=hair, smile=0.4, eye=1.04)
    neck(A, skin)
    scalp(A, hair)
    fringe(A, hair, 0.04, 1.1)
    red = 0x9A4A44
    top = torso(A, red, waist=1.12, chest=1.08)
    # Hood down, a pouch pocket and frayed cuffs.
    A.add(torus(0.10, 0.040, 22, 8).scale(1.1, 0.9, 1.0).rotate(x=-20).move(0, 1.27, -0.05), red, bone='chest')
    A.add(trunk(project([(-0.08, 0.95), (0.08, 0.95), (0.06, 1.04), (-0.06, 1.04)], top, lift=0.006)), 0x864038)
    patch(A, top, -0.07, 1.14, 0.028, 0.03, 0x5A6A7A)
    for s in (-1, 1):
        A.add(trunk(sweep([(s * 0.03, 1.25, 0.08), (s * 0.034, 1.17, 0.110)], 0.004, seg=5)), CREAM)
    sleeves(A, red, end=-0.43, r=1.18, puff=1.1, cuff=0x864038)
    hands(A, skin)
    legs = upper_leg(A, 0x46506A, baggy=1.14, end=0.14)
    A.add(leg(project([(HIP_X + x, 0.48 + y) for x, y in ((-0.03, -0.04), (0.034, -0.035), (0.03, 0.04), (-0.034, 0.036))], legs, lift=0.004)), 0x6A5A44, both=True)
    sneaker(A, 0x8A8A86, 0xC8C2B4, stripe=0x9A4A44)
    return A


def wt_shawl():
    A = Asset('wt_shawl')
    skin = 0xA87A54
    face(A, skin, iris=0x4A5A2A, line=0x1E140E, brow=0x2A1A12, smile=0.7, wide=0.98)
    neck(A, skin)
    scalp(A, 0x2A1A12)
    scarf_head(A, 0x3E7A78)
    top = torso(A, 0x5A6A7A, waist=1.08)
    sleeves(A, 0x5A6A7A, end=-0.41, cuff=0x4A5868)
    hands(A, skin)
    # A crocheted shawl over the shoulders, tied in front.
    layer(A, 0xB0705A, [(1.06, 0.168, 0.128, -0.004, 0, 2.3), (1.14, 0.176, 0.128, -0.002, 0, 2.4), (1.22, 0.168, 0.114, -0.006, 0, 2.4),
                         (1.27, 0.100, 0.080, -0.012, 0, 2.2), (1.29, 0.076, 0.068, -0.010, 0, 2.2)])
    A.add(ball(0.030, 0.026, 0.022, 10, 6).move(0, 1.10, 0.140), 0xB0705A, bone='chest')
    sk = skirt(A, 0x5A4E6A, 0.64, 1.30, trim=0x3E7A78)
    patch(A, sk, -0.05, 0.56, 0.04, 0.04, 0x8A6A44)
    upper_leg(A, 0x3A3436, end=0.16, start=0.5)
    boot(A, 0x5A4232, 0x2A2626, top=0.16)
    return A


def wt_scrapper():
    A = Asset('wt_scrapper')
    skin, hair = 0xF0C8A8, 0xB8582E
    H = face(A, skin, iris=0x5A7A4A, line=0x2A1A16, brow=hair, smile=0.9, eye=0.98)
    for x, y in ((0.036, 1.420), (0.050, 1.426), (0.062, 1.414), (0.044, 1.410)):
        A.add(project(oval(x, y, 0.0026, 0.0026, 6), H, lift=0.0014, grid=1), 0xC07A54, bone='head', both=True, ao=0)
    neck(A, skin)
    short_hair(A, hair, 0.20)
    # Undershirt with braces, trousers rolled at the shin, a sack on the back.
    top = torso(A, 0xD8D0BC, waist=0.96, chest=0.98)
    patch(A, top, 0.05, 1.04, 0.03, 0.02, 0xA8A090)
    bare_arms(A, skin)
    hands(A, 0x7A6A5A, 1.14)
    for s in (-1, 1):
        A.add(trunk(sweep([(s * 0.06, 0.92, 0.112), (s * 0.068, 1.12, 0.112), (s * 0.07, 1.262, 0.01), (s * 0.05, 1.12, -0.10), (s * 0.05, 0.92, -0.104)], 0.010,
                          seg=6, samples=18, up=(0, 0, 1), aspect=0.4)), 0x8A3A2E)
    upper_leg(A, 0x6A6A5A, baggy=1.18, end=0.30)
    A.add(leg(torus(0.064, 0.016, 18, 6).move(HIP_X, 0.30, -0.008)), 0x5A5A4C, both=True)
    belt(A, 0x3A2A22, y=0.905, buckle=False)
    boot(A, 0x5A4232, 0x2A2626, top=0.26, wide=1.08)
    sack = blob(0.17, 7, 0.22, 2, 0.85).scale(1, 1.25, 0.7).move(0, 1.12, -0.19)
    A.add(sack, 0x9A8A6A, bone='chest')
    A.add(cyl(0.012, 0.5, 6, bevel=0).rotate(z=60).move(0.04, 1.20, -0.22), 0x6A6A70, 'metal', bone='chest')
    return A


# --- Downtown: work and shop clothes ------------------------------------------------

def dt_clerk():
    A = Asset('dt_clerk')
    skin, hair = 0x4A2E22, 0x120C0A
    face(A, skin, iris=0x2A1A12, line=0x0E0808, brow=hair, jaw=1.04, smile=0.6)
    neck(A, skin)
    scalp(A, hair, 1.52)
    curls(A, hair, (0, 1.58, -0.01), 0.128, 40, 0.024, seed=11)
    torso(A, 0xF4F0E6, waist=1.04)
    layer(A, 0x2E4A5A, [(0.86, 0.134, 0.104, -0.002, 0, 2.6), (0.98, 0.130, 0.100, 0, 0, 2.6), (1.10, 0.152, 0.106, 0.002, 0, 2.7), (1.19, 0.152, 0.098, -0.004, 0, 2.6),
                         (1.235, 0.11, 0.08, -0.010, 0, 2.4)])
    tie(A, 0x2F8E92)
    buttons(A, BRASS, (0.94, 1.0, 1.06))
    collar(A, 0xF4F0E6, 0.072, 1.27, 0.014)
    sleeves(A, 0xF4F0E6, end=-0.42, cuff=0xF4F0E6)
    hands(A, skin)
    upper_leg(A, 0x2A2A34, end=0.12)
    belt(A, 0x2A1E18, y=0.885)
    boot(A, 0x2A1E18, 0x161418, top=0.12, wide=1.0)
    # A satchel at the hip.
    strap(A, 0x6A4030)
    A.add(box(0.18, 0.14, 0.05, 0.01).move(-0.15, 0.88, 0.04), 0x7A4A34, bone='hips')
    return A


def dt_courier():
    A = Asset('dt_courier')
    skin, hair = 0xEBC4A0, 0x14121A
    face(A, skin, iris=0x2A1E1A, line=0x14121A, brow=hair, smile=0.8, eye=0.94)
    neck(A, skin)
    long_hair(A, hair, 0.06)
    fringe(A, hair, -0.02, 0.9)
    # Cap with the peak forward.
    A.add(lathe([(0.152, 1.54), (0.150, 1.60), (0.12, 1.66), (0.05, 1.69), (0.002, 1.692)], 24).move(0, 0, -0.012), 0x2F8E92, bone='head')
    A.add(slab([(-0.10, 0), (0.10, 0), (0.08, 0.10), (-0.08, 0.10)], 0.012, 0.004).rotate(x=90).rotate(x=-8).move(0, 1.555, 0.14), 0x24707A, bone='head')
    top = torso(A, 0xE8A630, waist=1.08, chest=1.04)
    A.add(trunk(box(0.012, 0.34, 0.012, 0.003).move(0, 1.06, 0.106)), 0x8A5A1A)
    collar(A, 0xC88A20, 0.072, 1.26, 0.018)
    sleeves(A, 0xE8A630, end=-0.32, cuff=0x2F8E92)
    bare_arms(A, skin)
    hands(A, 0x2A2A30, 1.12)
    strap(A, 0x2A2A30, -0.13, 0.13)
    A.add(box(0.26, 0.20, 0.09, 0.02).move(0.12, 0.92, -0.12), 0x3A4A5A, bone='hips')
    upper_leg(A, 0x3A3A46, baggy=1.05, end=0.12)
    sneaker(A, 0xF2EEE6, 0x2A2A30, stripe=0xE8A630)
    return A


def dt_shopper():
    A = Asset('dt_shopper')
    skin, hair = 0x8C5A3C, 0x24160E
    face(A, skin, iris=0x5A3A1A, line=0x180E0A, brow=hair, smile=1.0, wide=1.02)
    neck(A, skin)
    scalp(A, hair)
    for s in (-1, 1):
        curls(A, hair, (s * 0.09, 1.66, -0.06), 0.072, 26, 0.024, seed=20 + s)
    dress = 0x5F9A5A
    torso(A, dress, waist=1.02, chest=1.06)
    skirt(A, dress, 0.40, 1.40, trim=CREAM)
    for y in (0.72, 0.82, 1.08):
        for a in range(0, 360, 60):
            x, z = math.sin(math.radians(a)) * 0.16, math.cos(math.radians(a)) * 0.13
            if z > 0:
                A.add(ball(0.012, seg=6, rings=4).move(x * (1.2 if y < 0.9 else 0.9), y, z * (1.2 if y < 0.9 else 0.85) + 0.005), 0xF0D060, bone='hips' if y < 0.9 else 'chest', ao=0)
    sleeves(A, dress, end=-0.16, puff=1.3, cuff=CREAM)
    bare_arms(A, skin)
    hands(A, skin)
    # Handbag hung on the forearm.
    A.add(arm(box(0.05, 0.12, 0.16, 0.015).move(0.0, -UPPER - 0.08, 0.06), 'forearm.L'), 0xA83E52)
    A.add(arm(torus(0.05, 0.007, 14, 5).rotate(z=90).move(0.0, -UPPER - 0.02, 0.06), 'forearm.L'), 0xD9A441, 'metal')
    upper_leg(A, skin, end=0.14, start=0.5)
    boot(A, 0xA83E52, 0x2A1A1A, top=0.11)
    return A


def dt_porter():
    A = Asset('dt_porter')
    skin = 0xC89870
    face(A, skin, iris=0x3A5A7A, line=0x2A1A14, brow=0x3A2418, jaw=1.2, wide=1.08, smile=0.7)
    neck(A, skin)
    scalp(A, skin, 1.60)
    beard(A, 0x3A2418, 9, 1.4)
    torso(A, 0xB8643F, waist=1.22, chest=1.18)
    sleeves(A, 0xB8643F, end=-0.20, puff=1.3, cuff=0x9A5030)
    bare_arms(A, skin)
    hands(A, skin, 1.2)
    # Dungarees with a bib.
    layer(A, 0x4A5E7A, [(0.80, 0.146, 0.112, -0.004, 0, 2.6), (0.90, 0.160, 0.122, -0.002, 0, 2.6), (0.985, 0.150, 0.114, 0, 0, 2.5), (0.995, 0.140, 0.106, 0, 0, 2.5)])
    A.add(trunk(slab([(-0.08, 0.98), (0.08, 0.98), (0.07, 1.15), (-0.07, 1.15)], 0.02, 0.006).warp(lambda x, y, z: (x, y, z + 0.124 - x * x * 2))), 0x4A5E7A)
    for s in (-1, 1):
        A.add(trunk(sweep([(s * 0.06, 1.14, 0.13), (s * 0.07, 1.24, 0.09), (s * 0.07, 1.275, 0.0), (s * 0.06, 1.20, -0.105), (s * 0.04, 1.0, -0.115)], 0.016, seg=8, samples=18,
                          up=(0, 0, 1), aspect=0.5)), 0x4A5E7A)
    upper_leg(A, 0x4A5E7A, baggy=1.24, end=0.22)
    boot(A, 0x5A3B2E, 0x2B2A36, top=0.26, wide=1.16, toe=0x8A8A90)
    return A


# --- East Town: fields and mills -----------------------------------------------------

def et_farmer():
    A = Asset('et_farmer')
    skin = 0xD8A47C
    face(A, skin, iris=0x5A7A9A, line=0x2A1A14, brow=0x8A6A3A, smile=0.9, jaw=1.06)
    neck(A, skin)
    short_hair(A, 0xA8803A, 0.12, top=False)
    brim_hat(A, 0xE2C27A, 0x8A3A2E, brim=0.25, crown=0.09, droop=0.012)
    top = torso(A, 0xB84A3A, waist=1.08)
    for y in np.linspace(0.96, 1.22, 5):
        A.add(trunk(loft([(y, 0.150, 0.104, 0.003, 0, 2.7), (y + 0.012, 0.151, 0.105, 0.002, 0, 2.7)], seg=30)), 0x7A2A2A)
    sleeves(A, 0xB84A3A, end=-0.26, cuff=0x7A2A2A)
    bare_arms(A, skin)
    hands(A, skin, 1.1)
    layer(A, 0x7F8A4A, [(0.80, 0.134, 0.102, -0.004, 0, 2.6), (0.90, 0.148, 0.112, -0.003, 0, 2.6), (0.985, 0.138, 0.106, 0, 0, 2.5), (0.995, 0.128, 0.098, 0, 0, 2.5)])
    A.add(trunk(slab([(-0.072, 0.98), (0.072, 0.98), (0.060, 1.13), (-0.060, 1.13)], 0.018, 0.006).warp(lambda x, y, z: (x, y, z + 0.114 - x * x * 2))), 0x7F8A4A)
    for s in (-1, 1):
        A.add(trunk(sweep([(s * 0.050, 1.12, 0.12), (s * 0.062, 1.235, 0.085), (s * 0.06, 1.272, 0.0), (s * 0.05, 1.21, -0.095), (s * 0.035, 1.0, -0.104)], 0.014, seg=8, samples=18,
                          up=(0, 0, 1), aspect=0.5)), 0x7F8A4A)
    upper_leg(A, 0x7F8A4A, baggy=1.16, end=0.26)
    boot(A, 0x6A4A2E, 0x2B2A36, top=0.30, wide=1.12)
    return A


def et_miller():
    A = Asset('et_miller')
    skin = 0x7A4E36
    face(A, skin, iris=0x3A2A1A, line=0x180E0A, brow=0xD8D2C8, smile=1.0, eye=0.9, wide=1.04)
    neck(A, skin)
    scalp(A, 0xD8D2C8)
    scarf_head(A, 0xE2A32E, knot=True)
    top = torso(A, 0x6A7A9A, waist=1.18, chest=1.1)
    sleeves(A, 0x6A7A9A, end=-0.30, cuff=CREAM)
    bare_arms(A, skin)
    hands(A, skin)
    sk = skirt(A, 0x4A5A7A, 0.58, 1.32)
    # A floury apron.
    from folk import apron
    apron(A, 0xF4EEE0, 0xD8CEB8, [top, sk])
    upper_leg(A, 0x3A3436, end=0.14, start=0.5)
    boot(A, 0x6A4A2E, 0x2B2A36, top=0.16)
    return A


def et_gardener():
    A = Asset('et_gardener')
    skin, hair = 0xB07A52, 0x2A1A12
    face(A, skin, iris=0x3A5A2A, line=0x1A100C, brow=hair, smile=0.7)
    neck(A, skin)
    scalp(A, hair)
    fringe(A, hair, 0.02, 0.8)
    # A long braid down the back.
    for i in range(7):
        A.add(ball(0.034 - i * 0.002, 0.030, 0.030, 10, 6).move(0, 1.48 - i * 0.055, -0.155 - i * 0.004), hair, bone='head' if i < 3 else 'chest')
    smock = 0x5F7F4A
    torso(A, smock, waist=1.10)
    layer(A, smock, [(0.80, 0.150, 0.118, -0.004, 0, 2.5), (0.90, 0.150, 0.116, -0.002, 0, 2.5), (0.97, 0.130, 0.102, 0, 0, 2.5)])
    collar(A, 0xF4E8CC, 0.072, 1.27, 0.015)
    sleeves(A, smock, end=-0.36, puff=1.15, cuff=0xF4E8CC)
    hands(A, 0x8A6A3A, 1.1)
    upper_leg(A, 0x8A6A4A, baggy=1.1, end=0.24)
    belt(A, LEATHER, y=0.90)
    A.add(cyl(0.010, 0.26, 6, bevel=0).rotate(z=20).move(-0.15, 0.82, 0.07), 0x7A4C30, bone='hips')
    boot(A, 0x4A3A2E, 0x2B2A36, top=0.32, wide=1.08, cuff=0x5F7F4A)
    return A


# --- Uptown: silk, gold and fur -------------------------------------------------------

def up_gent():
    A = Asset('up_gent')
    skin = 0x6A4430
    face(A, skin, iris=0x2A1A12, line=0x140A08, brow=0xECE6DC, jaw=1.08, smile=0.3, brow_tilt=0.004)
    neck(A, skin)
    scalp(A, 0xECE6DC)
    for i in range(3):  # goatee
        x = (i - 1) * 0.02
        A.add(lock([(x, 1.37, 0.130), (x * 0.6, 1.33, 0.128), (0, 1.30, 0.118)], 0.022, 0.6), 0xECE6DC, bone='head')
    # Tall hat with a gold band; a monocle.
    A.add(lathe([(0.21, 1.56), (0.205, 1.572), (0.145, 1.58), (0.140, 1.74), (0.150, 1.80), (0.002, 1.802)], 28, 0.004).move(0, 0, -0.012), 0x1E1A24, bone='head')
    A.add(lathe([(0.143, 1.585), (0.142, 1.618)], 28).move(0, 0, -0.012), GOLD, 'metal', bone='head')
    A.add(torus(0.030, 0.004, 18, 5).rotate(x=90).move(-0.054, 1.458, 0.152), GOLD, 'metal', bone='head')
    A.add(sweep([(-0.08, 1.44, 0.14), (-0.10, 1.35, 0.10), (-0.08, 1.24, 0.12)], 0.002, seg=4), GOLD, 'metal', bone='chest')
    torso(A, 0xF4F0E6)
    t, s = coat(A, 0x4A1E3A, 0.40, 1.20)
    A.add(trunk(box(0.05, 0.12, 0.010, 0.004).move(0, 1.18, 0.118)), 0xF4F0E6)
    tie(A, GOLD, 1.25)
    buttons(A, GOLD, (0.96, 1.02, 1.08), 0.122)
    collar(A, 0x3A1630, 0.082, 1.262, 0.022)
    sleeves(A, 0x4A1E3A, end=-0.40, r=1.18, cuff=0x3A1630)
    hands(A, 0xF4F0E6, 1.12)
    upper_leg(A, 0x24202A, end=0.12, start=0.6)
    boot(A, 0x161418, 0x0E0C10, top=0.12, toe=0x2A2630)
    # Cane in the right hand.
    A.add(arm(cyl(0.012, 0.86, 8, bevel=0).move(0, -UPPER - FORE - 0.43 + 0.07, 0.03), 'hand.L').mirrored(), 0x1E1A24)
    A.add(arm(ball(0.026, seg=10, rings=6).move(0, -UPPER - FORE - 0.02 + 0.07, 0.03), 'hand.L').mirrored(), GOLD, 'metal')
    return A


def up_lady():
    A = Asset('up_lady')
    skin, hair = 0xF2D0B4, 0xE8C46A
    face(A, skin, iris=0x3A7A8A, line=0x2A1A22, brow=0xA8803A, smile=0.8, eye=1.04, blush=0xE87A7A)
    neck(A, skin)
    long_hair(A, hair, 0.08)
    fringe(A, hair, 0.04, 0.8)
    # A wide sun hat with a plume.
    brim_hat(A, 0xF4EEE0, 0x2F8E92, brim=0.30, crown=0.07, droop=0.03)
    for i in range(3):
        A.add(lock([(0.10, 1.66, -0.06 + i * 0.02), (0.18, 1.74, -0.12), (0.26, 1.72, -0.20 + i * 0.03)], 0.034, 0.5, up=(0, 1, 0)), 0x2F8E92, bone='head')
    gown = 0xF0E4C8
    torso(A, gown, waist=0.96, chest=1.04)
    skirt(A, gown, 0.80, 1.55, trim=GOLD)
    A.add(trunk(sweep([(math.sin(t) * 0.12, 0.965, math.cos(t) * 0.095) for t in np.linspace(0, 2 * math.pi, 26, endpoint=False)], 0.012, seg=6, closed=True,
                      up=(0, 1, 0))), GOLD, 'metal')
    necklace(A, 0xFBF6EA, 16, size=0.011, mat='glass')
    bare_arms(A, skin)
    A.add(arm(lathe([(0.030, -0.14), (0.034, -0.15), (0.030, -0.30), (0.028, -0.42)], 14, 0.003)), 0xF4EEE0, both=True)
    hands(A, 0xF4EEE0)
    A.add(arm(torus(0.034, 0.006, 14, 5).move(0, -0.36, 0), 'forearm.L'), GOLD, 'metal', both=True)
    upper_leg(A, skin, end=0.14, start=0.2)
    boot(A, GOLD, 0x6A4A2A, top=0.10)
    return A


def up_dandy():
    A = Asset('up_dandy')
    skin, hair = 0xB27A56, 0x161014
    face(A, skin, iris=0x3A2418, line=0x161014, brow=hair, jaw=1.04, smile=0.9)
    neck(A, skin)
    scalp(A, hair, 1.53)
    for i, az in enumerate(range(-60, 61, 20)):  # slicked back
        A.add(tuft(az, 60, 0.20, 0.05, flare=0.02, twist=0), hair, bone='head', ao=0.5)
    shades(A)
    suit = 0xF6F2EA
    torso(A, 0x2F8E92, waist=1.04)
    layer(A, suit, [(0.84, 0.140, 0.108, -0.002, 0, 2.6), (0.98, 0.134, 0.104, 0, 0, 2.6), (1.10, 0.158, 0.110, 0.002, 0, 2.7), (1.19, 0.158, 0.102, -0.004, 0, 2.6),
                     (1.235, 0.112, 0.082, -0.010, 0, 2.4)])
    A.add(trunk(slab([(-0.03, 1.26), (0.03, 1.26), (0.02, 1.06), (-0.02, 1.06)], 0.012, 0.003).move(0, 0, 0.112)), 0x2F8E92)
    for s in (-1, 1):  # lapels
        A.add(trunk(slab([(s * 0.03, 1.25), (s * 0.08, 1.18), (s * 0.045, 1.07), (s * 0.02, 1.08)], 0.012, 0.003).move(0, 0, 0.118)), 0xEAE4D8)
    A.add(trunk(sweep([(-0.05, 1.20, 0.122), (0, 1.12, 0.126), (0.05, 1.20, 0.122)], 0.006, seg=5, samples=10)), GOLD, 'metal')
    A.add(trunk(project(oval(0.085, 1.16, 0.02, 0.02, 10), loft([(1.1, 0.16, 0.112, 0, 0, 2.7), (1.2, 0.16, 0.104, 0, 0, 2.6)], seg=30), lift=0.008)), 0xE8596A)
    sleeves(A, suit, end=-0.42, cuff=0x2F8E92)
    hands(A, skin)
    A.add(arm(torus(0.036, 0.008, 14, 5).move(0, -0.40, 0), 'forearm.L'), GOLD, 'metal')
    upper_leg(A, suit, end=0.12)
    belt(A, 0x6A3A2A, y=0.885)
    boot(A, 0x8A4A2A, 0x3A2A1A, top=0.12, toe=0x6A3A22)
    return A


def up_socialite():
    A = Asset('up_socialite')
    skin, hair = 0x3E2418, 0x0E0806
    face(A, skin, iris=0x2A1A0E, line=0x0A0606, brow=hair, smile=0.9, eye=1.04, blush=0xA8484A)
    neck(A, skin)
    scalp(A, hair)
    curls(A, hair, (0, 1.70, -0.03), 0.13, 46, 0.034, seed=31)
    for s in (-1, 1):
        A.add(ball(0.016, 0.024, 0.016, 10, 6).move(s * 0.142, 1.40, 0.0), GOLD, 'metal', bone='head')
    dress = 0xB0306A
    torso(A, dress, waist=0.98, chest=1.04)
    skirt(A, dress, 0.62, 1.20)
    # Shimmering sequins: a few metal dots over the dress.
    rng = np.random.default_rng(5)
    for _ in range(36):
        a, y = rng.uniform(-1.2, 1.2), rng.uniform(0.40, 1.15)
        r = 0.15 if y < 0.9 else 0.13
        A.add(ball(0.010, seg=6, rings=4).move(math.sin(a) * r * (1.25 if y < 0.8 else 1.0), y, math.cos(a) * r * 0.85 + 0.01), 0xF080B0, 'metal', bone='hips' if y < 0.9 else 'chest', ao=0)
    # A fur stole round the shoulders.
    ring = [(math.sin(t) * 0.150, 1.245 - 0.03 * math.cos(t), math.cos(t) * 0.10 - 0.01) for t in np.linspace(0, 2 * math.pi, 30, endpoint=False)]
    A.add(trunk(sweep(ring, 0.058, seg=10, closed=True, up=(0, 1, 0), aspect=0.9)), 0xF4EEE6)
    for s in (-1, 1):
        A.add(trunk(sweep([(s * 0.10, 1.22, 0.10), (s * 0.08, 1.05, 0.12), (s * 0.07, 0.92, 0.11)], [0.05, 0.045, 0.03], seg=10, samples=10)), 0xF4EEE6)
    bare_arms(A, skin)
    hands(A, skin)
    A.add(arm(torus(0.034, 0.007, 14, 5).move(0, -0.38, 0), 'forearm.L'), GOLD, 'metal', both=True)
    upper_leg(A, skin, end=0.14, start=0.5)
    boot(A, 0x1A1418, GOLD, top=0.10, toe=GOLD)
    return A


PEOPLE = [wt_drifter, wt_hoodie, wt_shawl, wt_scrapper, dt_clerk, dt_courier, dt_shopper, dt_porter,
          et_farmer, et_miller, et_gardener, up_gent, up_lady, up_dandy, up_socialite]


def thin(ob, ratio):
    """Passers-by come in crowds and are seen from a distance: collapse each
    to a fraction of its triangles before it is skinned."""
    import bpy
    mod = ob.modifiers.new('thin', 'DECIMATE')
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = ob
    while ob.modifiers[0].name != 'thin':
        bpy.ops.object.modifier_move_up(modifier='thin')
    bpy.ops.object.modifier_apply(modifier='thin')
    print(f'    thinned to {len(ob.data.polygons)} faces')


def build_folk(rig, rays=16, ratio=0.4):
    for fn in PEOPLE:
        A = fn()
        big_head(A, 1.09)
        thin(A.build(rig, ao_range=0.16, rays=rays), ratio)


# --- cars -------------------------------------------------------------------------------

def side(points, width, bevel=0.06):
    """Extrude a side profile [(z, y), ...] across the car's width."""
    return slab(points, width, bevel).warp(lambda x, y, z: (z, y, x)).outward()


def glass_band(A, points, width, inset=0.02):
    """Side and end windows: a slightly wider, glassy copy of the cabin profile."""
    A.add(side(points, width + inset * 2, 0.02), GLASS, 'glass', ao=0.2)


def lights(A, z, y, x, color=0xFFF1C8, r=0.11, back=False):
    for s in (-1, 1):
        A.add(cyl(r, 0.06, 14, bevel=0.01).rotate(x=90).move(s * x, y, z), color if not back else 0xE8302A, 'glow', ink=False)
        A.add(torus(r, 0.016, 14, 5).rotate(x=90).move(s * x, y, z), CHROME, 'metal')


def wheel_arches(A, zs, x, r, color):
    for z in zs:
        for s in (-1, 1):
            A.add(torus(r + 0.07, 0.05, 14, 5, arc=180, start=0).rotate(z=90).move(s * x, r + 0.02, z), color)


def jalopy():
    """West Town: a tired little sedan, more patch than paint."""
    A = Asset('veh_jalopy')
    mint, primer = 0x7FA08C, 0x8A8A84
    A.add(side([(-1.9, 0.28), (1.9, 0.28), (1.92, 0.78), (1.1, 0.86), (-1.85, 0.86)], 1.66, 0.08), mint)
    A.add(side([(1.08, 0.84), (0.55, 1.42), (-1.1, 1.42), (-1.5, 0.84)], 1.48, 0.06), mint)
    glass_band(A, [(0.98, 0.88), (0.52, 1.34), (-1.05, 1.34), (-1.40, 0.88)], 1.48)
    # A grey primer door, rust bubbling through, a cracked screen.
    A.add(box(0.012, 0.48, 0.9, 0.0).move(0.835, 0.55, -0.2), primer, ink=False)
    for z, y, w in ((1.5, 0.45, 0.25), (-1.4, 0.38, 0.32), (-0.5, 0.33, 0.2)):
        A.add(box(1.68, 0.12, w, 0.01).move(0, y, z), RUST, ink=False)
    A.add(box(1.69, 0.42, 0.5, 0.01).move(0, 0.58, -1.05), 0xA88A5A, ink=False)
    A.add(sweep([(0.2, 1.10, 0.82), (-0.1, 1.2, 0.71), (-0.35, 1.25, 0.63)], 0.006, seg=4).rotate(y=90).move(0, 0, 0), 0xE8F0F0, ink=False)
    A.add(box(1.80, 0.16, 0.22, 0.04).move(0, 0.36, 1.98), 0x5A5650, 'metal')
    A.add(box(1.80, 0.16, 0.22, 0.04).move(0, 0.36, -1.96), RUST, 'metal')
    lights(A, 1.93, 0.62, 0.58, r=0.10)
    A.add(cyl(0.10, 0.06, 12, bevel=0.01).rotate(x=90).move(0.58, 0.62, 1.95), 0x2A2A2A, ink=False)  # a dead lamp
    lights(A, -1.88, 0.66, 0.62, r=0.07, back=True)
    # Roof rack with junk roped on.
    for z in (-0.7, 0.2):
        A.add(box(1.4, 0.05, 0.05, 0).move(0, 1.48, z), 0x444955, 'metal')
    A.add(box(0.8, 0.30, 0.6, 0.04).rotate(y=8).move(-0.2, 1.66, -0.3), TIMBER)
    A.add(cyl(0.22, 0.6, 12).rotate(z=90).move(0.35, 1.72, 0.1), 0x5A6A7A, 'metal')
    A.add(sweep([(-0.7, 1.5, -0.65), (0, 1.82, -0.62), (0.7, 1.5, -0.62)], 0.012, seg=4), 0xC8B48A)
    wheel_arches(A, (1.25, -1.2), 0.82, 0.32, 0x4E6A5A)
    return A


TIMBER = 0x7A4C30


def cab():
    """Downtown: a saffron cab with a teal stripe and a lit roof sign."""
    A = Asset('veh_cab')
    body, stripe = 0xE8A630, 0x2F8E92
    A.add(side([(-2.1, 0.28), (2.1, 0.28), (2.14, 0.72), (1.2, 0.84), (-2.05, 0.86), (-2.12, 0.62)], 1.74, 0.09), body, 'metal')
    A.add(side([(1.16, 0.82), (0.55, 1.40), (-0.95, 1.40), (-1.55, 0.84)], 1.56, 0.07), body, 'metal')
    glass_band(A, [(1.05, 0.86), (0.52, 1.32), (-0.90, 1.32), (-1.42, 0.86)], 1.56)
    A.add(box(1.76, 0.10, 4.0, 0.0).move(0, 0.64, 0), stripe, ink=False)
    A.add(box(0.5, 0.18, 0.24, 0.04).move(0, 1.50, -0.2), 0xFFE7A8, 'glow', ink=False)
    A.add(box(0.56, 0.05, 0.28, 0.02).move(0, 1.42, -0.2), 0x2A2A30)
    for z in (2.17, -2.15):
        A.add(box(1.86, 0.16, 0.20, 0.06).move(0, 0.38, z), CHROME, 'metal')
    A.add(box(1.0, 0.24, 0.04, 0.02).move(0, 0.56, 2.16), 0x2A2A30, 'metal')
    lights(A, 2.15, 0.60, 0.62)
    lights(A, -2.13, 0.66, 0.66, r=0.08, back=True)
    wheel_arches(A, (1.35, -1.3), 0.86, 0.33, 0xC88A20)
    return A


def van():
    """Downtown and East Town: a tall delivery van with a copper stripe and a sunpear on the side."""
    A = Asset('veh_van')
    cream, copper = 0xF2E8D2, 0x4FA591
    A.add(side([(-2.3, 0.30), (2.3, 0.30), (2.34, 0.92), (1.65, 1.10), (1.30, 1.95), (1.0, 2.15), (-2.3, 2.15)], 1.86, 0.10), cream)
    glass_band(A, [(1.64, 1.14), (1.32, 1.86), (0.70, 1.86), (0.70, 1.14)], 1.86)
    A.add(box(1.88, 0.16, 4.5, 0.0).move(0, 0.95, -0.05), copper, ink=False)
    for s in (-1, 1):
        A.add(cyl(0.34, 0.02, 20, bevel=0).rotate(z=90).move(s * 0.94, 1.45, -0.8), 0xF2A32C, ink=False)
        A.add(slab([(0, 0), (0.1, 0.12), (0.02, 0.22), (-0.06, 0.1)], 0.02, 0).rotate(y=90).move(s * 0.95, 1.76, -0.75), 0x4E9A45, ink=False)
    A.add(box(1.94, 0.18, 0.22, 0.06).move(0, 0.40, 2.36), 0x5A5650, 'metal')
    A.add(box(1.94, 0.18, 0.22, 0.06).move(0, 0.40, -2.34), 0x5A5650, 'metal')
    A.add(box(0.012, 1.6, 0.012, 0).move(0, 1.2, -2.31), 0x8A8270, ink=False)
    lights(A, 2.33, 0.74, 0.70)
    lights(A, -2.32, 0.80, 0.78, r=0.08, back=True)
    wheel_arches(A, (1.55, -1.45), 0.94, 0.36, 0xD8CEB8)
    return A


def truck():
    """East Town: a brick-red flatbed hauling hay and crates."""
    A = Asset('veh_truck')
    red = 0x9A3E2E
    A.add(side([(0.6, 0.32), (2.3, 0.32), (2.34, 0.92), (1.6, 1.04), (1.3, 1.70), (0.6, 1.72)], 1.80, 0.10), red)
    glass_band(A, [(1.56, 1.08), (1.30, 1.62), (0.75, 1.62), (0.75, 1.08)], 1.80)
    A.add(box(1.3, 0.36, 0.06, 0.02).move(0, 0.62, 2.33), 0x5A5650, 'metal')
    # Timber bed with sides.
    A.add(box(1.96, 0.16, 2.9, 0.03).move(0, 0.82, -0.9), TIMBER)
    for s in (-1, 1):
        A.add(box(0.08, 0.36, 2.9, 0.02).move(s * 0.94, 1.08, -0.9), 0xA8713F)
    A.add(box(1.96, 0.36, 0.08, 0.02).move(0, 1.08, -2.32), 0xA8713F)
    A.add(box(1.6, 0.5, 0.18, 0.03).move(0, 0.55, -0.9), 0x2A2A30, 'metal')
    for x, z in ((-0.45, -0.4), (0.45, -0.5), (0, -1.5)):
        A.add(box(0.8, 0.5, 0.8, 0.06).rotate(y=x * 30).move(x, 1.15, z), 0xE2C27A)
        A.add(box(0.82, 0.05, 0.82, 0).rotate(y=x * 30).move(x, 1.2, z), 0xC8A458, ink=False)
    A.add(box(0.6, 0.5, 0.6, 0.03).move(0.5, 1.15, -1.8), 0xA8713F)
    lights(A, 2.33, 0.74, 0.62)
    lights(A, -2.34, 0.70, 0.72, r=0.07, back=True)
    wheel_arches(A, (1.55, -1.4), 0.92, 0.38, 0x7A2E22)
    return A


def limo():
    """Uptown: a long plum limousine with gold trim and chrome everywhere."""
    A = Asset('veh_limo')
    plum = 0x4A1E3A
    A.add(side([(-2.95, 0.30), (2.95, 0.30), (3.0, 0.70), (1.9, 0.86), (-2.9, 0.88), (-3.0, 0.62)], 1.86, 0.10), plum, 'metal')
    A.add(side([(1.86, 0.84), (1.2, 1.42), (-2.0, 1.42), (-2.5, 0.86)], 1.70, 0.07), plum, 'metal')
    glass_band(A, [(1.74, 0.88), (1.16, 1.34), (-1.94, 1.34), (-2.38, 0.88)], 1.70)
    for y in (0.62, 0.84):
        for s in (-1, 1):
            A.add(box(0.03, 0.035, 5.6, 0.0).move(s * 0.935, y, 0), GOLD, 'metal', ink=False)
    for z in (3.02, -3.0):
        A.add(box(1.96, 0.18, 0.22, 0.07).move(0, 0.40, z), CHROME, 'metal')
    for x in np.linspace(-0.45, 0.45, 7):
        A.add(box(0.04, 0.32, 0.04, 0.01).move(x, 0.58, 3.0), CHROME, 'metal')
    A.add(ball(0.05, seg=10, rings=6).move(0, 0.92, 2.6), GOLD, 'metal')
    A.add(sweep([(0, 0.95, 2.6), (0, 1.02, 2.72), (0, 0.98, 2.84)], [0.018, 0.012, 0.004], seg=6), GOLD, 'metal')
    lights(A, 3.0, 0.60, 0.66, r=0.12)
    lights(A, -2.99, 0.68, 0.70, r=0.09, back=True)
    wheel_arches(A, (2.05, -1.95), 0.94, 0.34, 0x3A1630)
    return A


def coupe():
    """Uptown: an ivory coupe with tail fins, a long bonnet and a teal roof."""
    A = Asset('veh_coupe')
    ivory, teal = 0xF2EAD8, 0x2F8E92
    A.add(side([(-2.2, 0.28), (2.2, 0.28), (2.24, 0.62), (0.7, 0.78), (-1.9, 0.80), (-2.25, 0.92), (-2.25, 0.6)], 1.80, 0.10), ivory, 'metal')
    A.add(side([(0.66, 0.76), (0.1, 1.22), (-1.0, 1.22), (-1.5, 0.78)], 1.52, 0.07), teal, 'metal')
    glass_band(A, [(0.56, 0.80), (0.08, 1.15), (-0.95, 1.15), (-1.38, 0.80)], 1.52)
    for s in (-1, 1):
        A.add(slab([(0, 0), (0.7, 0), (0.75, 0.32), (0.55, 0.28)], 0.06, 0.02).warp(lambda x, y, z: (z, y, x)).outward().move(s * 0.84, 0.70, -2.25), ivory, 'metal')
        A.add(box(0.03, 0.04, 3.9, 0.0).move(s * 0.91, 0.56, 0), CHROME, 'metal', ink=False)
    for z in (2.26, -2.24):
        A.add(box(1.88, 0.14, 0.20, 0.06).move(0, 0.34, z), CHROME, 'metal')
    lights(A, 2.24, 0.52, 0.64, r=0.10)
    lights(A, -2.24, 0.70, 0.78, r=0.07, back=True)
    wheel_arches(A, (1.4, -1.35), 0.90, 0.32, 0xD8CEB8)
    return A


def wheel(name, r, w, hub, rim, mat='metal', whitewall=False):
    """A wheel on the X axis, centred on the origin."""
    A = Asset(name)
    A.add(lathe([(r * 0.62, -w / 2), (r * 0.92, -w / 2), (r, -w * 0.32), (r, w * 0.32), (r * 0.92, w / 2), (r * 0.62, w / 2)], 14).rotate(z=90), TYRE)
    if whitewall:
        for s in (-1, 1):
            A.add(torus(r * 0.76, 0.03, 14, 4).rotate(z=90).move(s * w / 2, 0, 0), 0xF4F0E6, ink=False)
    for s in (-1, 1):
        A.add(cyl(r * 0.62, 0.02, 12, bevel=0).rotate(z=90).move(s * w / 2, 0, 0), rim, mat)
        A.add(cyl(r * 0.22, 0.04, 8, bevel=0).rotate(z=90).move(s * (w / 2 + 0.01), 0, 0), hub, 'metal')
        for i in range(3):  # spokes so the spin shows
            A.add(box(0.02, r * 1.05, 0.05, 0).rotate(x=i * 60).move(s * (w / 2 + 0.012), 0, 0), hub, 'metal', ao=0)
    return A


# --- strays -------------------------------------------------------------------------------
#
# Each animal is split into parts the game moves: body (origin on the ground
# under its middle), head (origin at the neck), tail (origin at its root) and
# one leg (origin at the hip, foot at y = -hip height). Pivots must match
# src/game/street/strays.ts.

CAT = {'hip': 0.20, 'legs': [(0.055, 0.13), (0.055, -0.13)], 'neck': (0, 0.29, 0.19), 'tail': (0, 0.27, -0.21)}
POSSUM = {'hip': 0.13, 'legs': [(0.07, 0.15), (0.07, -0.15)], 'neck': (0, 0.20, 0.21), 'tail': (0, 0.17, -0.23)}


def cat(coat):
    name, base, dark, belly, eyes = coat
    body = Asset(f'cat_{name}_body')
    body.add(ball(0.095, 0.10, 0.20, 18, 10).move(0, 0.25, -0.01), base)
    body.add(ball(0.085, 0.09, 0.10, 14, 8).move(0, 0.26, 0.12), base)
    body.add(ball(0.07, 0.06, 0.15, 14, 8).move(0, 0.20, 0.0), belly)
    if dark:
        for z in np.linspace(-0.14, 0.08, 4):  # tabby stripes over the back
            body.add(torus(0.094, 0.006, 16, 3, arc=140, start=-70, flat=0.5).rotate(z=90).rotate(y=90).scale(1, 1.1, 1).move(0, 0.255, z), dark, ink=False)
    head = Asset(f'cat_{name}_head')
    hx, hy, hz = 0, 0.06, 0.07
    head.add(ball(0.078, 0.070, 0.072, 16, 10).move(hx, hy, hz), base)
    head.add(ball(0.040, 0.030, 0.034, 12, 6).move(0, hy - 0.020, hz + 0.055), belly)
    head.add(ball(0.010, 0.008, 0.008, 8, 4).move(0, hy - 0.005, hz + 0.088), 0xD88A8A, ao=0)
    for s in (-1, 1):
        head.add(cyl(0.032, 0.06, 4, r2=0.002, bevel=0.004).rotate(z=-s * 18).move(s * 0.045, hy + 0.075, hz - 0.01), base)
        head.add(cyl(0.020, 0.04, 4, r2=0.001, bevel=0).rotate(z=-s * 18).move(s * 0.045, hy + 0.072, hz - 0.004), 0xD8A0A0, ao=0, ink=False)
        head.add(ball(0.016, 0.019, 0.010, 10, 6).move(s * 0.033, hy + 0.012, hz + 0.066), eyes, 'glow', ao=0)
        head.add(ball(0.005, 0.015, 0.004, 6, 4).move(s * 0.033, hy + 0.012, hz + 0.075), 0x101010, ao=0, ink=False)
        for k in (-1, 1):
            head.add(sweep([(s * 0.03, hy - 0.02, hz + 0.08), (s * 0.08, hy - 0.02 + k * 0.012, hz + 0.08)], 0.0016, seg=3), 0xF4F0E6, ink=False, ao=0)
    if dark:
        head.add(torus(0.05, 0.008, 12, 4, arc=120, start=-60).rotate(x=90).move(0, hy + 0.05, hz + 0.04), dark, ink=False)
    tail = Asset(f'cat_{name}_tail')
    tail.add(sweep([(0, 0, 0), (0, 0.05, -0.10), (0, 0.15, -0.17), (0, 0.27, -0.16), (0.02, 0.32, -0.10)], [0.026, 0.024, 0.022, 0.020, 0.014], seg=10, samples=16), base)
    if dark:
        tail.add(ball(0.022, seg=8, rings=5).move(0.02, 0.32, -0.10), dark)
    legm = Asset(f'cat_{name}_leg')
    h = CAT['hip']
    legm.add(lathe([(0.026, 0.02), (0.030, -0.04), (0.020, -0.12), (0.018, -h + 0.03), (0.022, -h + 0.01), (0.001, -h)], 12), base)
    legm.add(ball(0.024, 0.014, 0.032, 10, 6).move(0, -h + 0.012, 0.012), belly if not dark else base)
    return [body, head, tail, legm]


CATS = [('ginger', 0xE08A3A, 0xB05A1E, 0xF4E2C8, 0x9AD04A), ('grey', 0x8A8E96, None, 0xC8CCD2, 0xF0C040), ('tux', 0x23222A, None, 0xF4F0E6, 0x8ADA6A)]


def possum():
    body = Asset('possum_body')
    grey, light, pink = 0x8E8A88, 0xE8E4DE, 0xE8A0A0
    body.add(ball(0.11, 0.105, 0.23, 18, 10).move(0, 0.18, -0.01), grey)
    body.add(ball(0.085, 0.07, 0.17, 14, 8).move(0, 0.12, 0.01), 0xB8B4AE)
    rng = np.random.default_rng(3)
    for _ in range(10):  # scruffy guard hairs
        a, z = rng.uniform(-1.1, 1.1), rng.uniform(-0.18, 0.15)
        body.add(cyl(0.010, 0.05, 4, r2=0.001, bevel=0).rotate(z=math.degrees(a)).move(math.sin(a) * 0.10, 0.18 + math.cos(a) * 0.10, z), 0x6A6664, ink=False)
    head = Asset('possum_head')
    hy, hz = 0.02, 0.05
    head.add(ball(0.062, 0.056, 0.070, 16, 10).move(0, hy, hz), light)
    head.add(lathe([(0.042, 0), (0.030, 0.06), (0.012, 0.11), (0.001, 0.12)], 14).rotate(x=90).move(0, hy - 0.01, hz + 0.03), light)
    head.add(ball(0.014, 0.012, 0.012, 8, 5).move(0, hy - 0.008, hz + 0.145), pink, ao=0)
    head.add(ball(0.05, 0.03, 0.05, 12, 6).move(0, hy + 0.04, hz - 0.01), 0x9A9694)
    for s in (-1, 1):
        head.add(cyl(0.026, 0.012, 14, bevel=0.004).rotate(z=90 + s * 20).rotate(y=s * 20).move(s * 0.050, hy + 0.055, hz - 0.02), 0x1E1A1C)
        head.add(ball(0.012, 0.012, 0.008, 8, 5).move(s * 0.030, hy + 0.02, hz + 0.058), 0x0E0C0E, 'glass', ao=0)
        head.add(ball(0.004, seg=6, rings=4).move(s * 0.028, hy + 0.025, hz + 0.066), 0xFFFFFF, ao=0, ink=False)
    tail = Asset('possum_tail')
    tail.add(sweep([(0, 0, 0), (0, -0.06, -0.12), (0, -0.10, -0.26), (0.04, -0.08, -0.38), (0.08, -0.03, -0.42)], [0.030, 0.022, 0.016, 0.010, 0.005], seg=10, samples=16), pink)
    tail.add(sweep([(0, 0, 0.02), (0, -0.04, -0.07)], [0.045, 0.03], seg=10, samples=6), 0x5A5654)
    legm = Asset('possum_leg')
    h = POSSUM['hip']
    legm.add(lathe([(0.030, 0.02), (0.028, -0.04), (0.020, -h + 0.02), (0.001, -h)], 12), 0x2A2628)
    legm.add(ball(0.026, 0.012, 0.030, 10, 6).move(0, -h + 0.010, 0.014), pink, ao=0.5)
    return [body, head, tail, legm]


def build_props():
    for A in (jalopy(), cab(), van(), truck(), limo(), coupe()):
        A.build(ao_range=0.5, ground=True, gradient=0.08, rays=16)
    for A in (wheel('veh_wheel_plain', 0.34, 0.24, 0x8A8E96, 0x5A5E66), wheel('veh_wheel_rust', 0.32, 0.22, 0x6A5A4A, RUST),
              wheel('veh_wheel_chrome', 0.34, 0.24, CHROME, CHROME, whitewall=True), wheel('veh_wheel_big', 0.38, 0.28, 0x8A8E96, 0x3A3E46)):
        A.build(ao_range=0.15, rays=8)
    for A in [p for c in CATS for p in cat(c)] + possum():
        A.build(ao_range=0.12, ground=A.name.endswith('_body'), gradient=0.1, rays=12)


if __name__ == '__main__':
    import export
    what = sys.argv[1:] or ['props', 'folk']
    if 'props' in what:
        export.reset()
        build_props()
        export.save('street.glb')
    if 'folk' in what:
        import clips
        from person import skeleton
        export.reset()
        rig = skeleton('FolkRig')
        build_folk(rig)
        clips.bake(rig, ['idle', 'idleLook', 'walk'])
        export.save('streetfolk.glb', animations=True)
