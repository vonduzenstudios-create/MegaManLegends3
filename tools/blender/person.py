"""The shared skeleton and body parts for everyone in the game.

All characters use one rig, so the clips in clips.py play on any of them.
Rest pose: arms lowered 35 degrees from vertical, legs straight, facing +Z.
"""
import math

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from export import to_b
from shapes import Mesh, ball, box, cyl, join, loft, oval, project, sweep, torus

ARM_ANGLE = 35
UPPER, FORE = 0.235, 0.215
_a = math.radians(ARM_ANGLE)
ARM_DIR = np.array([math.sin(_a), -math.cos(_a), 0])
SHOULDER = np.array([0.158, 1.232, -0.01])
ELBOW = SHOULDER + ARM_DIR * UPPER
WRIST = ELBOW + ARM_DIR * FORE
HIP_X = 0.088
KNEE_Y, ANKLE_Y = 0.47, 0.105

# name: (parent, head, tail)
BONES = {
    'hips': (None, (0, 0.88, 0), (0, 0.98, 0)),
    'spine': ('hips', (0, 0.98, 0), (0, 1.10, 0)),
    'chest': ('spine', (0, 1.10, 0), (0, 1.285, -0.01)),
    'neck': ('chest', (0, 1.285, -0.01), (0, 1.345, 0)),
    'head': ('neck', (0, 1.345, 0), (0, 1.62, 0)),
    'clavicle.L': ('chest', (0.03, 1.235, -0.01), tuple(SHOULDER)),
    'upper_arm.L': ('clavicle.L', tuple(SHOULDER), tuple(ELBOW)),
    'forearm.L': ('upper_arm.L', tuple(ELBOW), tuple(WRIST)),
    'hand.L': ('forearm.L', tuple(WRIST), tuple(WRIST + ARM_DIR * 0.09)),
    'thigh.L': ('hips', (HIP_X, 0.86, 0), (HIP_X, KNEE_Y, 0.004)),
    'shin.L': ('thigh.L', (HIP_X, KNEE_Y, 0.004), (HIP_X, ANKLE_Y, -0.012)),
    'foot.L': ('shin.L', (HIP_X, ANKLE_Y, -0.012), (HIP_X, 0.035, 0.10)),
}


def skeleton(name, extra=None):
    """Build the armature; `extra` adds character-only bones (scarf, tails)."""
    arm = bpy.data.objects.new(name, bpy.data.armatures.new(name))
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    spec = dict(BONES)
    for b, (p, h, t) in list(BONES.items()):
        if b.endswith('.L'):
            r = b[:-1] + 'R'
            spec[r] = (p[:-1] + 'R' if p.endswith('.L') else p, (-h[0], *h[1:]), (-t[0], *t[1:]))
    spec.update(extra or {})
    for b, (_, h, t) in spec.items():
        e = arm.data.edit_bones.new(b)
        e.head, e.tail = to_b(h), to_b(t)
    for b, (p, _, _) in spec.items():
        if p:
            arm.data.edit_bones[b].parent = arm.data.edit_bones[p]
    bpy.ops.object.mode_set(mode='OBJECT')
    return arm


# --- weights ----------------------------------------------------------------

def blend(chain, r=0.04):
    """Weights along a run of bones. `chain` is [(bone, start), ...] ordered by
    a falling or rising coordinate; each start is a joint blended over +-r."""
    up = chain[-1][1] > chain[0][1]

    def at(t):
        w, left = {}, 1.0
        for (b, _), (_, nxt) in zip(chain, chain[1:]):
            d = (t - nxt) if up else (nxt - t)
            s = min(1, max(0, d / (2 * r) + 0.5))
            s = s * s * (3 - 2 * s)
            w[b] = left * (1 - s)
            left *= s
        w[chain[-1][0]] = left
        return w
    return at


TRUNK = blend([('hips', 0.8), ('spine', 0.97), ('chest', 1.09)], 0.05)
LEG = blend([('thigh.L', 0.86), ('shin.L', KNEE_Y), ('foot.L', ANKLE_Y - 0.01)], 0.05)
ARM = blend([('upper_arm.L', 0.0), ('forearm.L', -UPPER), ('hand.L', -UPPER - FORE)], 0.035)


def trunk(m):
    return m.weigh(lambda p: TRUNK(p[1]))


def leg(m, stiff=None):
    """Weight a left-leg part modelled in place (x already at the hip)."""
    return m.bone(stiff) if stiff else m.weigh(lambda p: LEG(p[1]))


def arm(m, stiff=None):
    """Weight a left-arm part modelled hanging from the origin, then pose it."""
    m = m.bone(stiff) if stiff else m.weigh(lambda p: ARM(p[1]))
    return m.rotate(z=ARM_ANGLE).move(*SHOULDER)


# --- body parts -------------------------------------------------------------

HEAD_RINGS = [
    (1.334, 0.018, 0.020, 0.066),
    (1.343, 0.046, 0.044, 0.056),
    (1.362, 0.076, 0.080, 0.032),
    (1.392, 0.104, 0.112, 0.012),
    (1.430, 0.122, 0.130, 0.002),
    (1.478, 0.131, 0.139, -0.002),
    (1.528, 0.130, 0.140, -0.006),
    (1.572, 0.114, 0.124, -0.009),
    (1.605, 0.080, 0.088, -0.011),
    (1.621, 0.034, 0.038, -0.012),
    (1.625, 0.002, 0.002, -0.012),
]


def head_mesh(jaw=1.0, wide=1.0):
    rings = []
    for y, rx, rz, cz in HEAD_RINGS:
        k = jaw if y < 1.4 else 1.0
        rings.append((y, rx * wide * k, rz, cz))
    return loft(rings, seg=36, samples=26)


def stroke(head, pts, r, taper=True, lift=0.0, aspect=0.6, samples=12):
    """A painted line on the face: lashes, brows, mouths."""
    tree = BVHTree.FromPolygons([Vector(p) for p in head.v], head.f)
    out = []
    for x, y in pts:
        hit = tree.ray_cast(Vector((x, y, 1)), Vector((0, 0, -1)))[0]
        out.append((x, y, (hit.z if hit else 0.1) + lift))
    n = len(out)
    rad = [r * (0.35 + 0.65 * math.sin(math.pi * (0.12 + 0.76 * i / (n - 1)))) if taper else r for i in range(n)]
    return sweep(out, rad, seg=6, samples=samples, up=(0, 0, 1), aspect=aspect)


def face(A, skin, iris, line=0x2A1A22, brow=0x2A1A22, jaw=1.0, wide=1.0, eye=1.0, eye_y=1.462, brow_tilt=0.0,
         smile=0.5, age=False, blush=0xE8886A, simple=False):
    """Head, ears, nose and an expressive painted face. Returns the head mesh."""
    H = head_mesh(jaw, wide)
    A.add(H, skin, bone='head', ao=0.7)
    ear = ball(0.016, 0.036, 0.024, 12, 8).rotate(z=-10).move(0.131 * wide, 1.456, -0.008)
    A.add(ear, skin, bone='head', both=True)
    nose = ball(0.012, 0.013, 0.015, 10, 8).rotate(x=-20).move(0, 1.424, 0.131)
    A.add(nose, skin, bone='head', ao=0.3)
    ex = 0.053 * wide
    rx, ry = 0.029 * eye, 0.036 * eye

    def patch(pts, color, lift, mat='matte'):
        # Eyes stay flat and bright: no baked shading on them.
        m = project(pts, H, lift=lift, grid=3)
        A.add(m, color, mat, bone='head', both=True, ao=0)

    # Almond eye: rounder below, flatter lid.
    sclera = [(ex + x, eye_y + (y * 0.82 if y > 0 else y)) for x, y in oval(0, 0, rx, ry, 22, 2.5)]
    patch(sclera, 0xFFFDF6, 0.0012)
    ix = ex - 0.003
    patch(oval(ix, eye_y - 0.001, rx * 0.66, ry * 0.80, 20), iris, 0.0026)
    dark = tuple(int(((iris >> s) & 255) * 0.45) for s in (16, 8, 0))
    patch(oval(ix, eye_y + ry * 0.30, rx * 0.60, ry * 0.46, 18), dark[0] << 16 | dark[1] << 8 | dark[2], 0.0034)
    patch(oval(ix, eye_y, rx * 0.30, ry * 0.40, 14), 0x140E18, 0.0042)
    for s in (-1, 1):  # catchlights fall on the same side of both eyes
        m = project(oval(s * ix + 0.008, eye_y + ry * 0.36, 0.0062 * eye, 0.0078 * eye, 10), H, lift=0.0058, grid=2)
        A.add(m, 0xFFFFFF, bone='head', ao=0)
        m = project(oval(s * ix - 0.007, eye_y - ry * 0.42, 0.0034 * eye, 0.0034 * eye, 8), H, lift=0.0058, grid=2)
        A.add(m, 0xFFFFFF, bone='head', ao=0)
    lid = [(ex - rx * 1.02, eye_y + ry * 0.36), (ex - rx * 0.6, eye_y + ry * 0.76), (ex, eye_y + ry * 0.88),
           (ex + rx * 0.7, eye_y + ry * 0.70), (ex + rx * 1.18, eye_y + ry * 0.22)]
    A.add(stroke(H, lid, 0.0062, lift=0.003), line, bone='head', both=True, ao=0)
    by = eye_y + ry + 0.020
    bpts = [(ex - rx * 0.95, by - 0.004 - brow_tilt), (ex, by + 0.008), (ex + rx * 1.1, by + 0.001 + brow_tilt)]
    A.add(stroke(H, bpts, 0.0072, lift=0.003), brow, bone='head', both=True, ao=0)
    k = smile * 0.012
    A.add(stroke(H, [(-0.026, 1.386 + k), (-0.010, 1.383), (0.012, 1.383), (0.030, 1.387 + k)], 0.0036, lift=0.001),
          0x7A3230, bone='head', ao=0)
    if blush:
        c = _mix(skin, blush, 0.32)
        A.add(project(oval(ex + 0.022, eye_y - ry - 0.010, 0.019, 0.009, 14), H, lift=0.0010, grid=3), c, bone='head', both=True, ao=0)
    return H


def _mix(a, b, t):
    c = [round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) for s in (16, 8, 0)]
    return c[0] << 16 | c[1] << 8 | c[2]


def neck(A, skin):
    m = loft([(1.24, 0.062, 0.058, -0.012), (1.29, 0.047, 0.047, -0.008), (1.37, 0.047, 0.050, 0.0)], seg=18, samples=6)
    A.add(m.weigh(lambda p: blend([('chest', 1.2), ('neck', 1.285), ('head', 1.35)], 0.03)(p[1])), skin)


def torso(A, color, waist=1.0, chest=1.0, top=1.27, bottom=0.82):
    rings = [(bottom, 0.118 * waist, 0.088 * waist, -0.004, 0, 2.6), (0.88, 0.132 * waist, 0.096 * waist, -0.004, 0, 2.6),
             (0.96, 0.112 * waist, 0.084 * waist, 0.0, 0, 2.5), (1.05, 0.124 * chest, 0.092 * chest, 0.004, 0, 2.6),
             (1.15, 0.146 * chest, 0.100 * chest, 0.002, 0, 2.7), (1.22, 0.138 * chest, 0.086 * chest, -0.006, 0, 2.6),
             (top, 0.070, 0.062, -0.010, 0, 2.2)]
    m = loft(rings, seg=30, samples=22)
    shoulders(A, color)
    return A.add(trunk(m), color)


def shoulders(A, color, k=1.0):
    """Slope from the neck to the arm so sleeves flow out of the torso."""
    m = sweep([(0.030, 1.248, -0.010), (0.075, 1.246, -0.010), (0.120, 1.232, -0.010), (0.160, 1.206, -0.010)],
              [0.030 * k, 0.044 * k, 0.052 * k, 0.050 * k], seg=14, samples=10, up=(0, 0, 1), aspect=1.12)
    w = blend([('chest', 0.0), ('clavicle.L', 0.06), ('upper_arm.L', 0.150)], 0.035)
    return A.add(m.weigh(lambda p: w(p[0])), color, both=True)


def upper_leg(A, color, baggy=1.0, end=0.30, start=1.0):
    """Trouser leg from the hip to `end`, with a soft knee. A lower `start`
    leaves off the part hidden under a skirt or robe."""
    b = baggy
    rings = [(0.885, 0.074, 0.082, -0.004), (0.80, 0.080 * b, 0.086 * b, -0.002), (0.64, 0.069 * b, 0.073 * b, 0.0),
             (0.50, 0.057 * b, 0.061 * b, 0.004), (0.44, 0.057 * b, 0.061 * b, 0.002), (end + 0.06, 0.060 * b, 0.064 * b, -0.008),
             (end, 0.052 * b, 0.056 * b, -0.010)]
    m = loft([(y, rx, rz, cz, HIP_X) for y, rx, rz, cz in rings if y <= start], seg=20, samples=24)
    return A.add(leg(m), color, both=True)


def upper_arm(A, color, r=1.0, end=-0.40, puff=1.0):
    rings = [(0.052, 0.006, 0.006), (0.046, 0.032 * puff, 0.034 * puff), (0.020, 0.051 * puff, 0.053 * puff), (-0.06, 0.049 * r * puff, 0.050 * r * puff),
             (-0.16, 0.039 * r, 0.040 * r), (-0.235, 0.036 * r, 0.038 * r), (-0.30, 0.038 * r, 0.039 * r), (end, 0.028 * r, 0.029 * r)]
    rings = [q for q in rings if q[0] >= end]
    if rings[-1][0] > end:
        rings.append((end, rings[-1][1], rings[-1][2]))
    m = loft([(y, rx, rz) for y, rx, rz in rings], seg=16, samples=max(10, int(-end * 55)))
    return arm(m)


def hand(skin_scale=1.0):
    """A relaxed left hand hanging from the wrist, in arm space."""
    k = skin_scale
    w = -UPPER - FORE
    parts = [loft([(w + 0.012, 0.019, 0.022), (w - 0.012, 0.018, 0.030), (w - 0.040, 0.0165, 0.036), (w - 0.066, 0.014, 0.034),
                   (w - 0.074, 0.008, 0.026)], seg=14, samples=9)]
    for i, (z, ln) in enumerate(((0.025, 0.052), (0.0085, 0.060), (-0.008, 0.056), (-0.024, 0.044))):
        y = w - 0.062
        parts.append(sweep([(0, y, z), (-0.004, y - ln * 0.5, z), (-0.016, y - ln * 0.86, z), (-0.026, y - ln, z)],
                           [0.0098, 0.0096, 0.0088, 0.006], seg=8, samples=8, up=(0, 0, 1)))
    parts.append(sweep([(0, w - 0.018, 0.024), (-0.006, w - 0.036, 0.044), (-0.013, w - 0.062, 0.052)], [0.012, 0.0115, 0.0075],
                       seg=8, samples=7))
    m = join(*parts)
    m.w = None
    return m.scale(k, k, k, about=(0, w, 0))


def boot(A, color, sole, top=0.30, toe=None, wide=1.0, cuff=None):
    """A chunky left boot, mirrored to the right."""
    x = HIP_X
    shaft = loft([(top, 0.066 * wide, 0.070 * wide, -0.010, x), (top - 0.03, 0.068 * wide, 0.072 * wide, -0.010, x),
                  (0.20, 0.060 * wide, 0.066 * wide, -0.012, x), (0.12, 0.057 * wide, 0.068 * wide, -0.008, x),
                  (0.055, 0.058 * wide, 0.074 * wide, -0.004, x)], seg=20, samples=14)
    A.add(leg(shaft), color, both=True)
    # Foot: a rounded wedge swept heel to toe.
    prof = [(-0.082, 0.040, 0.030, 0.062), (-0.070, 0.054, 0.050, 0.070), (-0.02, 0.058, 0.056, 0.078), (0.04, 0.060, 0.046, 0.070),
            (0.10, 0.064, 0.037, 0.060), (0.145, 0.056, 0.030, 0.053), (0.170, 0.026, 0.018, 0.046)]
    vamp = loft([(z, rx * wide, ry, -cy, 0, 2.5) for z, rx, ry, cy in prof], seg=20, samples=18).rotate(x=90).move(x, 0, 0)
    A.add(leg(vamp, 'foot.L'), color, both=True)
    outline = [(-0.090, 0.044), (-0.05, 0.058), (0.02, 0.060), (0.09, 0.068), (0.15, 0.060), (0.182, 0.030)]
    pts = [(rx * wide, z) for z, rx in outline] + [(-rx * wide, z) for z, rx in reversed(outline)]
    from shapes import slab
    s = slab(pts, 0.036, 0.008).rotate(x=90).move(x, 0.018, 0)
    A.add(leg(s, 'foot.L'), sole, both=True)
    if toe:
        cap = loft([(z, rx * wide * 1.06, ry * 1.10, -cy, 0, 2.5) for z, rx, ry, cy in
                    ((0.090, 0.0645, 0.038, 0.061), (0.10, 0.064, 0.037, 0.060), (0.145, 0.056, 0.030, 0.053), (0.174, 0.026, 0.018, 0.046))],
                   seg=20, samples=9).rotate(x=90).move(x, 0, 0)
        A.add(leg(cap, 'foot.L'), toe, both=True)
    if cuff:
        c = torus(0.069 * wide, 0.013, seg=20, rseg=8).scale(1, 1.25, 1.05).move(x, top - 0.012, -0.010)
        A.add(leg(c, 'shin.L'), cuff, both=True)


def lock(path, width, thick=0.35, samples=9, seg=8, up=(0, 0, 1)):
    """A pointed, slightly flattened tuft of hair."""
    n = len(path)
    r = [width * k for k in ([0.75, 1.0, 0.72, 0.06] if n == 4 else [0.8, 0.9, 0.06] if n == 3 else
                             list(np.interp(np.linspace(0, 1, n), [0, 0.35, 0.7, 1], [0.75, 1.0, 0.72, 0.06])))]
    return sweep(path, r, seg=seg, samples=samples, up=up, aspect=thick)


def tuft(az, el, length, width, drop=0.0, flare=0.6, twist=0.0, R=(0.136, 0.148, 0.146), c=(0, 1.478, -0.006), thick=0.42):
    """A lock rooted on the scalp at (azimuth, elevation) degrees, 0 = front."""
    def pt(a, e, k):
        a, e = math.radians(a), math.radians(e)
        d = np.array([math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e)])
        return np.array(c) + d * np.array(R) * k
    p0 = pt(az, el, 0.93)
    n = pt(az, el, 1.0) - np.array(c)
    n /= np.linalg.norm(n)
    # Follow the scalp downward, lifting off by `flare`.
    pts = [p0]
    for i in range(1, 4):
        t = i / 3
        ang = math.degrees(length * t / 0.14)
        q = pt(az + twist * t, el - ang, 1.03 + flare * t * t)
        q[1] -= drop * t * t
        pts.append(q)
    return lock(pts, width, thick, up=tuple(n))


def big_head(A, k=1.09):
    """Enlarge everything rigid to the head, for the stylised proportions."""
    for m, *_ in A.parts:
        if m.w and all(w.get('head', 0) > 0.99 for w in m.w):
            m.scale(k, k, k, about=(0, 1.35, 0))
