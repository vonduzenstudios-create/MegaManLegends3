"""Geometry toolkit for the game's models.

Everything here works in the game's own axes: +X left of the character,
+Y up, +Z forward. `export.py` converts to Blender's axes at the end, so a
number in a model script is the same number the game code uses.

A `Mesh` is a bag of vertices and faces plus per-face shade (used to lighten
worn edges) and optional per-vertex bone weights.
"""
import math

import bmesh
import numpy as np
from mathutils import Euler, Matrix, Vector


def rot(x=0.0, y=0.0, z=0.0):
    """Rotation matrix from degrees, applied X then Y then Z."""
    return np.array(Euler((math.radians(x), math.radians(y), math.radians(z)), 'XYZ').to_matrix())


class Mesh:
    def __init__(self, v, f, shade=None):
        self.v = np.asarray(v, float).reshape(-1, 3)
        self.f = [tuple(int(i) for i in face) for face in f]
        self.shade = list(shade) if shade is not None else [1.0] * len(self.f)
        self.w = None  # list of {bone: weight}, one per vertex

    def copy(self):
        m = Mesh(self.v.copy(), self.f, self.shade)
        m.w = [dict(w) for w in self.w] if self.w else None
        return m

    # --- transforms (each returns self so calls chain) ---
    def move(self, x=0.0, y=0.0, z=0.0):
        self.v = self.v + np.array([x, y, z])
        return self

    def rotate(self, x=0.0, y=0.0, z=0.0, about=(0, 0, 0)):
        p = np.array(about, float)
        self.v = (self.v - p) @ rot(x, y, z).T + p
        return self

    def scale(self, x=1.0, y=None, z=None, about=(0, 0, 0)):
        s = np.array([x, x if y is None else y, x if z is None else z], float)
        p = np.array(about, float)
        self.v = (self.v - p) * s + p
        if s.prod() < 0:
            self.f = [f[::-1] for f in self.f]
        return self

    def aim(self, a, b):
        """Rotate +Y onto the direction a->b and move the origin to a."""
        d = Vector(np.subtract(b, a)).normalized()
        q = Vector((0, 1, 0)).rotation_difference(d)
        self.v = self.v @ np.array(q.to_matrix()).T + np.array(a, float)
        return self

    def warp(self, fn):
        self.v = np.array([fn(*p) for p in self.v], float)
        return self

    def mirrored(self):
        m = self.copy().scale(-1, 1, 1)
        if m.w:
            m.w = [{swap_side(b): k for b, k in w.items()} for w in m.w]
        return m

    # --- weights ---
    def bone(self, name):
        self.w = [{name: 1.0} for _ in self.v]
        return self

    def weigh(self, fn):
        self.w = [fn(p) for p in self.v]
        return self

    # --- edits ---
    def bevel(self, width, seg=2, angle=30, edge=1.14):
        """Round hard edges; the new faces are lightened like worn paint."""
        bm = self.to_bm()
        lim = math.radians(angle)
        edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > lim]
        if edges:
            before = set(bm.faces)
            res = bmesh.ops.bevel(bm, geom=edges, offset=width, offset_type='OFFSET', segments=seg,
                                  profile=0.5, affect='EDGES', clamp_overlap=True, material=1)
            del before, res
        shades = [edge if f.material_index == 1 else 1.0 for f in bm.faces]
        self._from_bm(bm)
        self.shade = shades
        return self

    def subdivide(self, cuts=1):
        bm = self.to_bm()
        bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True)
        self._from_bm(bm)
        self.shade = [1.0] * len(self.f)
        return self

    def smooth(self, levels=1):
        """Catmull-Clark subdivision."""
        import bpy
        me = bpy.data.meshes.new('tmp')
        me.from_pydata(self.v.tolist(), [], self.f)
        ob = bpy.data.objects.new('tmp', me)
        bpy.context.scene.collection.objects.link(ob)
        mod = ob.modifiers.new('s', 'SUBSURF')
        mod.levels = levels
        ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        self.v = np.array([p.co[:] for p in ev.vertices])
        self.f = [tuple(p.vertices) for p in ev.polygons]
        self.shade = [1.0] * len(self.f)
        bpy.data.objects.remove(ob)
        bpy.data.meshes.remove(me)
        return self

    def outward(self):
        bm = self.to_bm()
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        shade = self.shade
        self._from_bm(bm)
        self.shade = shade
        return self

    def to_bm(self):
        bm = bmesh.new()
        vs = [bm.verts.new(p) for p in self.v]
        for f in self.f:
            try:
                bm.faces.new([vs[i] for i in f])
            except ValueError:
                pass  # duplicate face
        bm.normal_update()
        return bm

    def _from_bm(self, bm):
        bm.verts.index_update()
        self.v = np.array([v.co[:] for v in bm.verts])
        self.f = [tuple(v.index for v in f.verts) for f in bm.faces]
        self.w = None
        bm.free()


def swap_side(name):
    if name.endswith('.L'):
        return name[:-2] + '.R'
    if name.endswith('.R'):
        return name[:-2] + '.L'
    return name


def join(*meshes):
    v, f, s, w, off = [], [], [], [], 0
    for m in meshes:
        v.append(m.v)
        f += [tuple(i + off for i in face) for face in m.f]
        s += m.shade
        w += m.w if m.w else [{}] * len(m.v)
        off += len(m.v)
    out = Mesh(np.vstack(v), f, s)
    out.w = w if any(m.w for m in meshes) else None
    return out


# --- primitives -------------------------------------------------------------

def box(w, h, d, bevel=0.02, seg=2, top=(1, 1), shift=(0, 0)):
    """A box centred on the origin; `top` scales and `shift` slides its top face."""
    v = []
    for y, (sx, sz), (ox, oz) in ((-h / 2, (1, 1), (0, 0)), (h / 2, top, shift)):
        for x, z in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            v.append((x * w / 2 * sx + ox, y, z * d / 2 * sz + oz))
    f = [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
    m = Mesh(v, f).outward()
    return m.bevel(bevel, seg) if bevel else m


def lathe(profile, seg=24, bevel=0.0, bseg=2, arc=360.0):
    """Spin [(radius, y), ...] around Y. Ends are capped."""
    v, f = [], []
    full = arc >= 359.9
    n = seg if full else seg + 1
    for r, y in profile:
        for i in range(n):
            a = math.radians(arc) * i / seg
            v.append((math.sin(a) * max(r, 1e-5), y, math.cos(a) * max(r, 1e-5)))
    for k in range(len(profile) - 1):
        for i in range(seg):
            j = (i + 1) % n
            f.append((k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i))
    if profile[0][0] > 1e-4:
        f.append(tuple(reversed(range(n))))
    if profile[-1][0] > 1e-4:
        f.append(tuple((len(profile) - 1) * n + i for i in range(n)))
    if not full:
        f.append(tuple(k * n for k in range(len(profile))))
        f.append(tuple(k * n + n - 1 for k in reversed(range(len(profile)))))
    m = weld(Mesh(v, f), 1e-4).outward()
    return m.bevel(bevel, bseg) if bevel else m


def cyl(r, h, seg=20, r2=None, bevel=0.01, bseg=2):
    """A cylinder (or cone) centred on the origin, standing on Y."""
    return lathe([(r, -h / 2), (r if r2 is None else r2, h / 2)], seg, bevel, bseg)


def ball(rx, ry=None, rz=None, seg=20, rings=12):
    ry = rx if ry is None else ry
    rz = rx if rz is None else rz
    prof = [(math.sin(math.pi * i / rings), -math.cos(math.pi * i / rings)) for i in range(rings + 1)]
    return lathe(prof, seg).scale(rx, ry, rz)


def torus(R, r, seg=28, rseg=10, arc=360.0, start=0.0, flat=1.0):
    """A ring lying in the XZ plane."""
    pts = [(math.sin(math.radians(start + arc * i / seg)) * R, 0, math.cos(math.radians(start + arc * i / seg)) * R)
           for i in range(seg + (0 if arc >= 359.9 else 1))]
    return sweep(pts, r, seg=rseg, closed=arc >= 359.9, up=(0, 1, 0), aspect=flat)


def slab(points, depth, bevel=0.01, seg=2, edge=1.14):
    """Extrude a 2D outline [(x, y), ...] by `depth`, centred on Z."""
    n = len(points)
    v = [(x, y, -depth / 2) for x, y in points] + [(x, y, depth / 2) for x, y in points]
    f = [tuple(reversed(range(n))), tuple(range(n, 2 * n))]
    f += [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
    m = Mesh(v, f).outward()
    return m.bevel(bevel, seg, edge=edge) if bevel else m


def weld(m, dist=1e-4):
    bm = m.to_bm()
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=dist)
    m._from_bm(bm)
    m.shade = [1.0] * len(m.f)
    return m


def catmull(pts, samples):
    """Resample a list of vectors with a Catmull-Rom spline."""
    P = np.asarray(pts, float)
    n = len(P)
    if n < 3:
        t = np.linspace(0, 1, samples)[:, None]
        return P[0] * (1 - t) + P[-1] * t
    out = []
    for t in np.linspace(0, n - 1, samples):
        i = min(int(t), n - 2)
        u = t - i
        p0 = P[i - 1] if i > 0 else 2 * P[0] - P[1]
        p1, p2 = P[i], P[i + 1]
        p3 = P[i + 2] if i + 2 < n else 2 * P[-1] - P[-2]
        out.append(0.5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u ** 2
                          + (3 * p1 - p0 - 3 * p2 + p3) * u ** 3))
    return np.array(out)


def ring(a, b, seg, power=2.0):
    """Superellipse outline: power 2 is an ellipse, 4+ is a rounded box."""
    out = []
    for i in range(seg):
        t = 2 * math.pi * i / seg
        s, c = math.sin(t), math.cos(t)
        out.append((math.copysign(abs(s) ** (2 / power), s) * a, math.copysign(abs(c) ** (2 / power), c) * b))
    return out


def loft(rings, seg=20, samples=None, cap=True):
    """Skin over horizontal cross-sections.

    Each ring is (y, half_width_x, half_depth_z[, centre_z[, centre_x[, power]]]).
    With `samples`, the rings are splined into a smooth surface.
    """
    R = np.array([tuple(r) + (0.0, 0.0, 2.0)[len(r) - 3:] for r in rings], float)
    if samples:
        R = catmull(R, samples)
        R[:, 1:3] = np.maximum(R[:, 1:3], 1e-4)
    v, f = [], []
    for y, rx, rz, cz, cx, p in R:
        v += [(x + cx, y, z + cz) for x, z in ring(rx, rz, seg, max(p, 1.2))]
    for k in range(len(R) - 1):
        for i in range(seg):
            j = (i + 1) % seg
            f.append((k * seg + i, k * seg + j, (k + 1) * seg + j, (k + 1) * seg + i))
    if cap:
        f.append(tuple(reversed(range(seg))))
        f.append(tuple((len(R) - 1) * seg + i for i in range(seg)))
        return Mesh(v, f).outward()
    return Mesh(v, f)


def sweep(path, radius, seg=10, samples=None, closed=False, up=(0, 0, 1), aspect=1.0, power=2.0, cap=True):
    """Run a cross-section along a path. `radius` may be a list (tapers).

    `aspect` squashes the section along `up`, for ribbons and hair.
    """
    P = np.asarray(path, float)
    rad = np.full(len(P), radius, float) if np.isscalar(radius) else np.asarray(radius, float)
    if samples:
        full = catmull(np.column_stack([P, rad]), samples)
        P, rad = full[:, :3], np.maximum(full[:, 3], 1e-4)
    n = len(P)
    U = np.array(up, float)
    v, f = [], []
    sec = ring(1, 1, seg, power)
    for i in range(n):
        a = P[i - 1] if (i > 0 or closed) else P[i]
        b = P[(i + 1) % n] if (i < n - 1 or closed) else P[i]
        t = b - a
        t /= np.linalg.norm(t) + 1e-9
        side = np.cross(U, t)
        if np.linalg.norm(side) < 1e-3:
            side = np.cross((1, 0, 0), t)
        side /= np.linalg.norm(side)
        top = np.cross(t, side)
        v += [P[i] + side * x * rad[i] + top * z * rad[i] * aspect for x, z in sec]
    for k in range(n if closed else n - 1):
        for i in range(seg):
            j = (i + 1) % seg
            k2 = (k + 1) % n
            f.append((k * seg + i, k * seg + j, k2 * seg + j, k2 * seg + i))
    if cap and not closed:
        f.append(tuple(reversed(range(seg))))
        f.append(tuple((n - 1) * seg + i for i in range(seg)))
    return Mesh(v, f).outward()


def shell(outer, inner):
    """Close two matching open lofts into one thick surface (cloth, hoods)."""
    n = len(outer.v)
    seg = None
    edges = {}
    for face in outer.f:
        for a, b in zip(face, face[1:] + face[:1]):
            edges[(a, b)] = edges.get((a, b), 0) + 1
    border = [(a, b) for (a, b) in edges if (b, a) not in edges]
    f = list(outer.f) + [tuple(i + n for i in reversed(face)) for face in inner.f]
    f += [(b, a, a + n, b + n) for a, b in border]
    del seg
    return Mesh(np.vstack([outer.v, inner.v]), f).outward()


def blob(size, seed=0, rough=0.18, detail=2, squash=1.0, facet=0.0):
    """A lumpy ball for rocks and foliage."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=detail, radius=1.0)
    v = np.array([p.co[:] for p in bm.verts])
    f = [tuple(p.index for p in q.verts) for q in bm.faces]
    bm.free()
    rng = np.random.default_rng(seed)
    dirs = rng.normal(size=(9, 3))
    dirs /= np.linalg.norm(dirs, axis=1)[:, None]
    amp = rng.uniform(-1, 1, 9)
    k = 1 + rough * (np.maximum(0, v @ dirs.T) ** 3 @ amp)
    v = v * k[:, None]
    for i in range(int(facet)):
        # Slice flat faces off, for chiselled stone.
        d, h = dirs[i % 9], rng.uniform(0.62, 0.86)
        over = np.maximum(0, v @ d - h)
        v = v - over[:, None] * d
    v[:, 1] *= squash
    return Mesh(v * size, f).outward()


def boolean(a, b, op='DIFFERENCE'):
    """Cut or merge two closed meshes with Blender's exact solver."""
    import bpy
    obs = []
    for m in (a, b):
        me = bpy.data.meshes.new('tmp')
        me.from_pydata(m.v.tolist(), [], m.f)
        ob = bpy.data.objects.new('tmp', me)
        bpy.context.scene.collection.objects.link(ob)
        obs.append(ob)
    mod = obs[0].modifiers.new('b', 'BOOLEAN')
    mod.operation, mod.object, mod.solver = op, obs[1], 'EXACT'
    ev = obs[0].evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    out = Mesh([p.co[:] for p in ev.vertices], [tuple(p.vertices) for p in ev.polygons])
    for ob in obs:
        me = ob.data
        bpy.data.objects.remove(ob)
        bpy.data.meshes.remove(me)
    return out


def project(points, target, direction=(0, 0, -1), lift=0.002, start=1.0, grid=5):
    """Drape a flat outline over another mesh: eyes, badges, painted trim.

    `points` is a convex 2D outline in the plane facing `direction`; the
    result is a thin curved patch `lift` above the target's surface.
    """
    from mathutils.bvhtree import BVHTree
    tree = BVHTree.FromPolygons([Vector(p) for p in target.v], target.f)
    d = np.array(direction, float)
    d /= np.linalg.norm(d)
    right = np.cross((0, 1, 0), -d)
    right = right / np.linalg.norm(right) if np.linalg.norm(right) > 1e-6 else np.array([1.0, 0, 0])
    up = np.cross(-d, right)
    pts = np.array(points, float)
    c = pts.mean(axis=0)
    n = len(pts)
    flat = [c] + [c + (p - c) * k / grid for k in range(1, grid + 1) for p in pts]
    v = []
    for x, y in flat:
        o = right * x + up * y
        hit, nrm, _, _ = tree.ray_cast(Vector(o - d * start), Vector(d))
        if hit is None:
            hit, nrm, _, _ = tree.find_nearest(Vector(o))
        v.append(np.array(hit) - d * lift)
    f = [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)]
    for k in range(grid - 1):
        a, b = 1 + k * n, 1 + (k + 1) * n
        f += [(a + i, b + i, b + (i + 1) % n, a + (i + 1) % n) for i in range(n)]
    m = Mesh(v, f)
    # Face toward the viewer.
    p = m.v[list(m.f[0])]
    if np.dot(np.cross(p[1] - p[0], p[2] - p[0]), d) > 0:
        m.f = [q[::-1] for q in m.f]
    return m


def oval(cx, cy, rx, ry, seg=20, power=2.0):
    return [(cx + x, cy + y) for x, y in ring(rx, ry, seg, power)]
