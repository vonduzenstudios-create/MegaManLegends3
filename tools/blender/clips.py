"""Animation clips for the shared skeleton, authored as pose functions.

A pose is {bone: (pitch, yaw, roll)} in degrees about the character's own
axes: +pitch swings a hanging limb backward, +yaw turns left, +roll leans
toward the character's right. Legs are placed with two-bone IK so feet
plant properly.
"""
import math

import bpy
import numpy as np
from mathutils import Euler, Quaternion, Vector

from export import to_b
from person import ANKLE_Y, ARM_ANGLE, HIP_X, KNEE_Y

FPS = 30
HIP_Y = 0.86
L1, L2 = HIP_Y - KNEE_Y, KNEE_Y - ANKLE_Y
_a = math.radians(ARM_ANGLE)


def q(p=0.0, y=0.0, r=0.0):
    return Euler((math.radians(p), math.radians(y), math.radians(r)), 'ZXY').to_quaternion()


def _blender(qg):
    v = to_b((qg.x, qg.y, qg.z))
    return Quaternion((qg.w, *v))


class Pose:
    def __init__(self):
        self.q = {}
        self.hips = np.zeros(3)

    def set(self, bone, p=0.0, y=0.0, r=0.0):
        self.q[bone] = q(p, y, r)
        return self

    def arm(self, side, swing=0.0, out=8.0, elbow=15.0, twist=0.0, wrist=0.0):
        """swing: forward is positive. out: degrees away from the body."""
        s = 1 if side == 'L' else -1
        self.q[f'upper_arm.{side}'] = q(-swing, twist * s, 0) @ q(0, 0, s * (out - ARM_ANGLE))
        axis = Vector((math.cos(_a), s * math.sin(_a), 0))
        self.q[f'forearm.{side}'] = Quaternion(axis, math.radians(-elbow))
        self.q[f'hand.{side}'] = Quaternion(axis, math.radians(-wrist))
        return self

    def foot(self, side, z, y=ANKLE_Y, pitch=0.0, splay=4.0, x=0.0):
        """Put the ankle at (z forward, y up); solve the hip and knee."""
        s = 1 if side == 'L' else -1
        dy, dz = y - (HIP_Y + self.hips[1]), z - self.hips[2]
        d = min(math.hypot(dy, dz), (L1 + L2) * 0.9995)
        a = math.atan2(dz, -dy)
        b = math.acos(max(-1, min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))))
        k = math.pi - math.acos(max(-1, min(1, (L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2))))
        th, kn = -math.degrees(a + b), math.degrees(k)
        self.set(f'thigh.{side}', th, s * splay, s * math.degrees(x))
        self.set(f'shin.{side}', kn)
        self.set(f'foot.{side}', pitch - th - kn)
        return self


def loop(points, t):
    """Periodic Catmull-Rom through [(phase, value...), ...]."""
    P = [tuple(p) for p in points]
    n = len(P)
    t = t % 1.0
    i = max((k for k in range(n) if P[k][0] <= t), default=n - 1)

    def at(k):
        w, k = divmod(k, n)
        return np.array((P[k][0] + w, *P[k][1:]))
    p0, p1, p2, p3 = (at(i + j) for j in (-1, 0, 1, 2))
    if p1[0] > t:
        t += 1
    u = (t - p1[0]) / (p2[0] - p1[0])
    m1, m2 = (p2 - p0) / (p2[0] - p0[0]) * (p2[0] - p1[0]), (p3 - p1) / (p3[0] - p1[0]) * (p2[0] - p1[0])
    r = (2 * u ** 3 - 3 * u ** 2 + 1) * p1 + (u ** 3 - 2 * u ** 2 + u) * m1 + (3 * u ** 2 - 2 * u ** 3) * p2 + (u ** 3 - u ** 2) * m2
    return r[1:]


def curve(points, t):
    """Eased interpolation through [(time, value...), ...]."""
    if t <= points[0][0]:
        return np.array(points[0][1:], float)
    for a, b in zip(points, points[1:]):
        if t <= b[0]:
            u = (t - a[0]) / (b[0] - a[0])
            u = u * u * (3 - 2 * u)
            return np.array(a[1:]) * (1 - u) + np.array(b[1:]) * u
    return np.array(points[-1][1:], float)


S = lambda t: math.sin(2 * math.pi * t)
C = lambda t: math.cos(2 * math.pi * t)


def idle(t, T, look=0.0, nod=0.0, lift=0.0):
    u = t / T
    p = Pose()
    br = S(u)
    p.hips = np.array([0.010, -0.014 + 0.004 * S(u + 0.1), 0.0])
    p.set('hips', 0, -7, 1.5)
    p.set('spine', 1 + 0.8 * br, 3, -1.5)
    p.set('chest', -2 - 1.6 * br, 5 + look * 0.15, -1)
    p.set('neck', 2, look * 0.25)
    p.set('head', 0.5 * S(u + 0.2) + nod, 1 + look * 0.65, 1.0)
    p.set('clavicle.L', 0, 0, 1.4 * br).set('clavicle.R', 0, 0, -1.4 * br)
    p.arm('L', 4 + 1.0 * S(u + 0.1), 14 + br, 24 + 1.5 * br)
    p.arm('R', -4 + 92 * lift, 13 + br + 14 * lift, 18 + 1.5 * br + 82 * lift, twist=24 * lift)
    p.foot('L', 0.055, splay=12, x=0.05)
    p.foot('R', -0.045, splay=16, x=0.05)
    return p


def idle_look(t, T):
    look = curve([(0, 0), (0.5, 0), (1.0, 48), (1.9, 44), (2.5, -46), (3.4, -42), (4.0, 0), (T, 0)], t)[0]
    nod = curve([(0, 0), (1.0, -6), (1.9, -3), (2.5, 4), (3.4, 2), (4.0, 0), (T, 0)], t)[0]
    # Shades the eyes with the right hand while scanning the horizon.
    lift = curve([(0, 0), (0.35, 0), (0.95, 1), (3.3, 1), (4.0, 0), (T, 0)], t)[0]
    return idle(t, T / 2, look, nod, lift)


RUN_FOOT = [(0.00, 0.27, 0.135, -16), (0.10, 0.09, 0.110, 0), (0.24, -0.16, 0.118, 8), (0.35, -0.36, 0.215, 48), (0.48, -0.41, 0.455, 80),
            (0.62, -0.10, 0.475, 52), (0.76, 0.24, 0.400, 10), (0.90, 0.37, 0.235, -20)]


def run(t, T):
    u = t / T
    p = Pose()
    p.hips = np.array([0, -0.045 + 0.034 * C(2 * (u - 0.43)), 0.02])
    p.set('hips', 0, 9 * C(u), 2.5 * S(u - 0.05))
    p.set('spine', 9, -9 * C(u), -2 * S(u))
    p.set('chest', 7 + 1.5 * C(2 * u), -13 * C(u), 0)
    p.set('neck', -4, 5 * C(u)).set('head', -9 - 1.5 * C(2 * u), 8 * C(u))
    # The gauntlet is heavy: it swings less and rides lower than the free arm.
    p.arm('L', 2 - 40 * C(u - 0.03), 17, 62 - 12 * C(u - 0.08))
    p.arm('R', 4 + 58 * C(u - 0.03), 13, 84 + 16 * C(u - 0.08))
    for side, ph in (('L', 0), ('R', 0.5)):
        z, y, pit = loop(RUN_FOOT, u + ph)
        p.foot(side, z, y, pit, splay=2)
    return p


WALK_FOOT = [(0.00, 0.21, 0.125, -18), (0.10, 0.13, 0.105, 0), (0.30, -0.05, 0.105, 0), (0.50, -0.21, 0.145, 24), (0.62, -0.22, 0.225, 46),
             (0.76, 0.02, 0.215, 18), (0.90, 0.20, 0.165, -14)]


def walk(t, T):
    u = t / T
    p = Pose()
    p.hips = np.array([0.012 * S(u - 0.05), -0.022 + 0.012 * C(2 * (u - 0.28)), 0])
    p.set('hips', 0, 6 * C(u), 2 * S(u))
    p.set('spine', 2, -4 * C(u)).set('chest', 1, -7 * C(u)).set('head', -2, 5 * C(u))
    p.arm('L', -22 * C(u - 0.04), 9, 18 - 7 * C(u - 0.08))
    p.arm('R', 22 * C(u - 0.04), 9, 18 + 7 * C(u - 0.08))
    for side, ph in (('L', 0), ('R', 0.5)):
        z, y, pit = loop(WALK_FOOT, u + ph)
        p.foot(side, z, y, pit)
    return p


def jump(t, T):
    # hips lift | spine pitch | L ankle z,y,pitch | R ankle z,y,pitch | arms
    k = curve([(0.00, 0.00, 6, 0.10, 0.11, 0, -0.16, 0.14, 30, -20, 30, 30),
               (0.10, 0.03, -4, 0.14, 0.18, 30, -0.26, 0.10, 62, 48, 40, 42),
               (0.28, 0.02, 4, 0.26, 0.42, 18, -0.22, 0.24, 66, 30, 52, 60),
               (0.52, 0.00, 10, 0.20, 0.30, 8, -0.16, 0.20, 44, -6, 68, 40),
               (T, 0.00, 13, 0.16, 0.23, -4, -0.14, 0.19, 28, -14, 78, 34)], t)
    p = Pose()
    p.hips = np.array([0, k[0], 0])
    p.set('spine', k[1] * 0.6).set('chest', k[1] * 0.6).set('head', -k[1] * 0.7)
    p.foot('L', k[2], k[3], k[4])
    p.foot('R', k[5], k[6], k[7])
    p.arm('L', k[8] * 0.8, 14 + (k[9] - 30) * 0.7, k[10])
    p.arm('R', k[8], k[9], k[10])
    return p


def land(t, T):
    k = curve([(0, -0.08, 10, 6, 50, 40), (0.08, -0.235, 24, -14, 34, 46), (0.20, -0.17, 17, -6, 24, 40), (T, -0.014, 1, 0, 14, 22)], t)
    p = Pose()
    p.hips = np.array([0, k[0], -0.02])
    p.set('spine', k[1] * 0.7).set('chest', k[1] * 0.5).set('head', -k[1] * 0.6)
    p.foot('L', 0.075, splay=12, x=0.07)
    p.foot('R', -0.065, splay=16, x=0.07)
    p.arm('L', -k[2], k[3], k[4])
    p.arm('R', k[2] - 6, k[3], k[4])
    return p


CLIPS = {
    'idle': (idle, 2.8),
    'idleLook': (idle_look, 4.6),
    'run': (run, 0.6),
    'walk': (walk, 1.0),
    'jump': (jump, 0.8),
    'land': (land, 0.45),
}


def bake(rig, names=None):
    """Key every clip onto the armature as an NLA track of the same name."""
    rest = {b.name: b.matrix_local.to_quaternion() for b in rig.data.bones}
    rig.animation_data_create()
    for pb in rig.pose.bones:
        pb.rotation_mode = 'QUATERNION'
    for name in names or CLIPS:
        fn, T = CLIPS[name]
        act = bpy.data.actions.new(name)
        rig.animation_data.action = act
        frames = round(T * FPS)
        prev = {}
        for f in range(frames + 1):
            p = fn(f / FPS, T)
            for b, quat in p.q.items():
                r = rest[b]
                local = r.inverted() @ _blender(quat) @ r
                if b in prev:
                    local.make_compatible(prev[b])
                prev[b] = local
                pb = rig.pose.bones[b]
                pb.rotation_quaternion = local
                pb.keyframe_insert('rotation_quaternion', frame=f)
            hb = rig.pose.bones['hips']
            hb.location = rest['hips'].inverted() @ to_b(p.hips)
            hb.keyframe_insert('location', frame=f)
        track = rig.animation_data.nla_tracks.new()
        track.name = name
        track.strips.new(name, 0, act).name = name
        track.mute = True
        rig.animation_data.action = None
    for pb in rig.pose.bones:
        pb.matrix_basis.identity()


def preview(rig, name):
    """Show one clip in the viewport/renderer."""
    for t in rig.animation_data.nla_tracks:
        t.mute = t.name != name
