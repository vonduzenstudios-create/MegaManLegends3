"""Turns collections of shapes into shaded, game-ready GLB files.

Colour, baked ambient occlusion and edge wear all live in vertex colours, so
the game needs no textures and only a handful of materials: `matte`, `metal`,
`glass` and `glow` (see src/engine/models.ts for how the game shades them).
"""
import math
import os

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

from shapes import Mesh

OUT = os.path.join(os.path.dirname(__file__), 'out')
# Game axes (x, y up, z forward) -> Blender axes (x, -z forward, y up).
TO_BLENDER = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float)


def to_b(p):
    return Vector(TO_BLENDER @ np.asarray(p, float))


def rgb(c):
    """0xRRGGBB (sRGB) -> linear RGB."""
    s = np.array([(c >> 16) & 255, (c >> 8) & 255, c & 255]) / 255
    return np.where(s <= 0.04045, s / 12.92, ((s + 0.055) / 1.055) ** 2.4)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.fps = 30
    for name, rough, metal in (('matte', 0.75, 0.0), ('metal', 0.32, 0.8), ('glass', 0.08, 0.2), ('glow', 0.5, 0.0)):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        nt = m.node_tree
        b = nt.nodes['Principled BSDF']
        a = nt.nodes.new('ShaderNodeVertexColor')
        a.layer_name = 'Color'
        nt.links.new(a.outputs[0], b.inputs['Base Color'])
        b.inputs['Roughness'].default_value = rough
        b.inputs['Metallic'].default_value = metal
        if name == 'glow':
            nt.links.new(a.outputs[0], b.inputs['Emission Color'])
            b.inputs['Emission Strength'].default_value = 2.5


class Asset:
    """One named model: add shapes with a colour and material, then build()."""

    def __init__(self, name):
        self.name = name
        self.parts = []

    def add(self, mesh, color, mat='matte', bone=None, both=False, ao=1.0, ink=True):
        """`both` also adds the mirror image. `ao` scales the baked shading;
        `ink=False` (or ao=0) leaves the part without an outline."""
        if bone:
            mesh.bone(bone)
        self.parts.append((mesh, color, mat, ao, ink and ao > 0))
        if both:
            self.parts.append((mesh.mirrored(), color, mat, ao, ink and ao > 0))
        return mesh

    def merge(self, other, at=(0, 0, 0), yaw=0.0, scale=1.0):
        for m, c, mat, ao, ink in other.parts:
            self.parts.append((m.copy().scale(scale).rotate(y=yaw).move(*at), c, mat, ao, ink))
        return self

    def build(self, armature=None, ao_range=0.6, ao_strength=0.75, ground=False, gradient=0.12, crease=38, rays=40, origin=(0, 0, 0)):
        V, F, col, mats, weights, aos, inks, off = [], [], [], [], [], [], [], 0
        order = ['matte', 'metal', 'glass', 'glow']
        for m, c, mat, ao, ink in self.parts:
            V.append(m.v)
            F += [tuple(i + off for i in f) for f in m.f]
            base = rgb(c)
            col += [base * s for s in m.shade]
            mats += [order.index(mat)] * len(m.f)
            aos += [ao] * len(m.v)
            inks += [ink] * len(m.v)
            weights += m.w if m.w else [{}] * len(m.v)
            off += len(m.v)
        V = np.vstack(V) - np.array(origin, float)
        me = bpy.data.meshes.new(self.name)
        me.from_pydata((V @ TO_BLENDER.T).tolist(), [], F)
        used = sorted(set(mats))
        for i in used:
            me.materials.append(bpy.data.materials[order[i]])
        me.polygons.foreach_set('material_index', [used.index(i) for i in mats])
        me.polygons.foreach_set('use_smooth', [True] * len(F))
        me.update()
        me.set_sharp_from_angle(angle=math.radians(crease))

        # Bake occlusion, a soft ground-up gradient and edge wear to colours.
        occ = self._occlusion(V, F, ao_range, ground, rays) if ao_strength else np.zeros(len(V))
        lo, hi = V[:, 1].min(), V[:, 1].max()
        grad = 1 - gradient * (1 - (V[:, 1] - lo) / max(hi - lo, 1e-6)) ** 1.5
        k = (1 - occ * ao_strength * np.array(aos)) * grad
        attr = me.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER')
        out = np.ones((len(me.loops), 4))
        # Alpha carries ink-outline thickness: none on glows and painted faces.
        i = 0
        for fi, f in enumerate(F):
            glow = mats[fi] == 3
            for vi in f:
                # Shadowed creases shift slightly toward violet, not grey.
                tint = 1.0 if glow else np.array([k[vi] ** 1.04, k[vi] ** 1.1, k[vi] ** 0.9])
                out[i, :3] = np.clip(col[fi] * tint, 0, 1)
                out[i, 3] = 0 if glow or not inks[vi] else 1
                i += 1
        attr.data.foreach_set('color', out.ravel())
        me.color_attributes.active_color = attr

        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        mod = ob.modifiers.new('normals', 'WEIGHTED_NORMAL')
        mod.keep_sharp = True
        if armature:
            groups = {}
            for vi, w in enumerate(weights):
                for b, x in w.items():
                    if x > 0.004:
                        groups.setdefault(b, []).append((vi, x))
            for b, items in groups.items():
                assert b in armature.data.bones, f'no bone {b}'
                g = ob.vertex_groups.new(name=b)
                for vi, x in items:
                    g.add([vi], x, 'REPLACE')
            ob.parent = armature
            ob.modifiers.new('rig', 'ARMATURE').object = armature
        tris = sum(len(f) - 2 for f in F)
        print(f'  {self.name}: {tris} tris, {len(V)} verts')
        return ob

    @staticmethod
    def _occlusion(V, F, reach, ground, rays):
        polys = [Vector(p) for p in V]
        tree = BVHTree.FromPolygons(polys, F)
        N = np.zeros_like(V)
        for f in F:
            a, b, c = V[f[0]], V[f[1]], V[f[2]]
            n = np.cross(b - a, c - a)
            if len(f) > 3:
                n = np.cross(V[f[2]] - V[f[0]], V[f[3]] - V[f[1]])
            ln = np.linalg.norm(n)
            if ln > 1e-12:
                for i in f:
                    N[i] += n / ln
        N /= np.maximum(np.linalg.norm(N, axis=1), 1e-9)[:, None]
        # Fibonacci sphere, folded onto each vertex's hemisphere.
        i = np.arange(rays) + 0.5
        phi = np.arccos(1 - 2 * i / rays)
        th = math.pi * (1 + 5 ** 0.5) * i
        D = np.column_stack([np.cos(th) * np.sin(phi), np.sin(th) * np.sin(phi), np.cos(phi)])
        occ = np.zeros(len(V))
        for vi in range(len(V)):
            n = N[vi]
            dirs = D + n * 1.02  # cosine-weighted
            dirs /= np.maximum(np.linalg.norm(dirs, axis=1), 1e-9)[:, None]
            o = V[vi] + n * reach * 0.012
            vo = Vector(o)
            total = 0.0
            for d in dirs:
                dist = tree.ray_cast(vo, Vector(d), reach)[3]
                if ground and d[1] < -1e-3:
                    t = o[1] / -d[1]
                    if 0 <= t < reach and (dist is None or t < dist):
                        dist = t
                if dist is not None:
                    total += (1 - dist / reach) ** 0.7
            occ[vi] = total / rays
        return np.clip(occ * 1.25, 0, 1)


def save(filename, animations=False):
    """Export everything in the scene. tools/pack-models.mjs compresses it."""
    path = os.path.abspath(os.path.join(OUT, filename))
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', export_yup=True, export_apply=not animations,
        export_texcoords=False, export_normals=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False,
        export_materials='EXPORT', export_animations=animations, export_animation_mode='NLA_TRACKS' if animations else 'ACTIONS',
        export_skins=True, export_def_bones=False, export_optimize_animation_size=True, export_morph=False,
    )
    print(f'wrote {path} ({os.path.getsize(path) / 1024:.0f} KB)')


def render(path, target=(0, 1, 0), dist=5.0, yaw=30.0, pitch=12.0, size=(900, 900), lens=60, samples=24, only=None, frame=None):
    """A quick Cycles picture for checking a model. Not used by the game."""
    sc = bpy.context.scene
    if frame is not None:
        sc.frame_set(frame)
    tmp = []
    y, p = math.radians(yaw), math.radians(pitch)
    eye = np.array(target) + dist * np.array([math.sin(y) * math.cos(p), math.sin(p), math.cos(y) * math.cos(p)])
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.lens = lens
    cam.data.clip_end = 500
    cam.location = to_b(eye)
    cam.rotation_euler = (to_b(target) - to_b(eye)).to_track_quat('-Z', 'Y').to_euler()
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy, sun.data.angle = 3.6, 0.15
    sun.data.color = (1, 0.93, 0.82)
    sd = np.array([math.sin(y - 0.9), 1.1, math.cos(y - 0.9)])
    sun.rotation_euler = (-to_b(sd)).to_track_quat('-Z', 'Y').to_euler()
    rim = bpy.data.objects.new('rim', bpy.data.lights.new('rim', 'SUN'))
    rim.data.energy = 2.0
    rim.data.color = (0.65, 0.85, 1)
    rd = np.array([math.sin(y + 2.6), 0.6, math.cos(y + 2.6)])
    rim.rotation_euler = (-to_b(rd)).to_track_quat('-Z', 'Y').to_euler()
    pm = bpy.data.meshes.new('floor')
    s = dist * 30
    pm.from_pydata([(-s, -s, 0), (s, -s, 0), (s, s, 0), (-s, s, 0)], [], [(0, 1, 2, 3)])
    fm = bpy.data.materials.new('floor')
    fm.use_nodes = True
    fm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.42, 0.47, 0.5, 1)
    pm.materials.append(fm)
    floor = bpy.data.objects.new('floor', pm)
    tmp += [cam, sun, rim, floor]
    for o in tmp:
        sc.collection.objects.link(o)
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.62, 0.78, 0.95, 1)
    world.node_tree.nodes['Background'].inputs[1].default_value = 0.7
    sc.world = world
    hidden = []
    if only:
        for o in sc.objects:
            if o.type == 'MESH' and o not in tmp and o.name not in only:
                o.hide_render = True
                hidden.append(o)
    sc.camera = cam
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 3
    sc.view_settings.view_transform = 'Standard'
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.render.filepath = os.path.abspath(path)
    bpy.ops.render.render(write_still=True)
    for o in hidden:
        o.hide_render = False
    for o in tmp:
        bpy.data.objects.remove(o)
