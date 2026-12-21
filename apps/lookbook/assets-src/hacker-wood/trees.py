"""The wood of hacker-wood: four strange tree species, ink-dark with bone-white parts, and their planting.

- `maskwood`: a fluted trunk that twists as it rises and splits into four limbs, each ending in a scroll,
  with side twigs and tendrils hanging from them; buttress roots, and between two of them, half sunk and
  leaning against the trunk, a long bone-white mask with two slanted eye holes and drip ridges;
- `bulbtree`: an S-leaning trunk whose five branches bend over into crooks, a pale egg-shaped bulb hanging
  from each, and the trunk itself ending in the highest crook;
- `lampstalks`: four thin tall stalks out of one knot of roots, jointed like cane, each capped by a pale
  bell with a scalloped hem whose points drip;
- `paleferns`: a fan of eight pale fronds, their leaflets as geometry, two of them still rolled up.

Every species is one mesh data block at the origin, its foot at z = 0 (Blender's z up, glTF's y up), with
one vertex colour per vertex and no uv. `plant()` sets them out as the copies of decisions 4 and 5 of the
plan, an empty per species at the origin whose children are linked duplicates of its mesh, so the glTF
exporter writes them with `EXT_mesh_gpu_instancing`. Every random draw comes from `random.Random(SEED)`
or, one per species, `random.Random(SEED + k)`: the file is the same byte for byte on every run.

The planting works in the ground plane of the page, three.js's (x, z); a Blender object stands at (x, −z).
"""

import math
import random

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

SEED = 20261221
UP = Vector((0, 0, 1))


def color(hex_):
    return tuple(int(hex_[i : i + 2], 16) / 255 for i in (0, 2, 4))


# sRGB, as the plan names them; `build()` writes them through `color_srgb`, the exporter writes linear
INK = color('15121c')
VIOLET = color('2a1f3d')
BONE = color('e8e2d0')
FERN = color('cfd6c8')
BONE_SHADE = color('9d9585')


def lerp(a, b, t):
    return a + (b - a) * t


def smoothstep(a, b, x):
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def blend(a, b, t):
    return tuple(lerp(x, y, t) for x, y in zip(a, b))


def curve(points):
    """A smooth way through `points`, t from 0 to 1 (Catmull-Rom)."""
    p = [Vector(v) for v in points]
    p = [p[0] * 2 - p[1], *p, p[-1] * 2 - p[-2]]

    def at(t):
        x = min(max(t, 0), 1) * (len(p) - 3)
        i = min(int(x), len(p) - 4)
        f = x - i
        a, b, c, d = p[i : i + 4]
        return (b * 2 + (c - a) * f + (a * 2 - b * 5 + c * 4 - d) * f**2 + (b * 3 - a - c * 3 + d) * f**3) / 2

    return at


def scroll(start, ahead, side, radius, turns, steps):
    """The points of a scroll: from `start`, heading `ahead`, a spiral that curls towards `side` and in on itself,
    its radius shrinking from `radius` to a fifth of it over `turns` turns."""
    ahead, side = ahead.normalized(), side.normalized()
    out = []
    centre = start + side * radius
    for k in range(1, steps + 1):
        f = k / steps
        a = 2 * math.pi * turns * f
        r = radius * lerp(1, 0.2, f)
        out.append(centre - side * (r * math.cos(a)) + ahead * (r * math.sin(a)))
    return out


class Model:
    """The vertices, colours and faces of one species."""

    def __init__(self, name, seed):
        self.name = name
        self.rng = random.Random(seed)
        self.co, self.color, self.faces = [], [], []

    def vertex(self, co, color_):
        self.co.append(Vector(co))
        self.color.append(color_)
        return len(self.co) - 1

    def face(self, *ids):
        self.faces.append(ids)

    def tube(self, way, radius, rings, around, tint, lobes=0, depth=0.0, twist=0.0, tip=True):
        """A tube along `way(t)`, t from 0 to 1, of radius `radius(t)`: `rings` rings of `around` points, fluted by
        `lobes` lobes `depth` deep that turn `twist` times about the way. `tint(t, crest)` colours a point, `crest`
        from 0 in a groove to 1 on a ridge. With `tip` the last ring closes in a point, else it stays open; the
        first is always open, hidden in whatever the tube grows out of."""
        frames, side = [], None
        for k in range(rings + 1):
            t = k / rings
            along = (way(min(1, t + 0.004)) - way(max(0, t - 0.004))).normalized()
            if side is None:
                side = along.cross(Vector((0, 1, 0)) if abs(along.y) < 0.9 else Vector((1, 0, 0))).normalized()
            else:
                side = frames[-1][1].rotation_difference(along) @ side
                side = (side - along * side.dot(along)).normalized()
            frames.append((way(t), along, side, along.cross(side)))
        last = rings if tip else rings + 1
        ids = []
        for k in range(last):
            t = k / rings
            at, _, side_, front = frames[k]
            ring = []
            for j in range(around):
                a = 2 * math.pi * j / around
                wave = math.cos(lobes * a + 2 * math.pi * twist * t) if lobes else 0.0
                r = radius(t) * (1 + depth * wave)
                ring.append(self.vertex(at + (side_ * math.cos(a) + front * math.sin(a)) * r, tint(t, (wave + 1) / 2)))
            ids.append(ring)
        for below, above in zip(ids, ids[1:]):
            for j in range(around):
                self.face(below[j], below[(j + 1) % around], above[(j + 1) % around], above[j])
        if tip:
            end = self.vertex(frames[-1][0], tint(1, 1))
            ring = ids[-1]
            for j in range(around):
                self.face(ring[j], ring[(j + 1) % around], end)

    def lathe(self, base, axis, profile, around, tint):
        """A closed body of revolution about `axis` from `base`: `profile` the (height, radius) pairs from bottom to
        top, both ends a pole; `tint(height share, out)` colours a point."""
        axis = axis.normalized()
        side = axis.orthogonal().normalized()
        front = axis.cross(side)
        top = profile[-1][0]
        bottom = self.vertex(base + axis * profile[0][0], tint(0, -axis))
        rows = []
        for h, r in profile[1:-1]:
            row = []
            for j in range(around):
                a = 2 * math.pi * j / around
                out = side * math.cos(a) + front * math.sin(a)
                row.append(self.vertex(base + axis * h + out * r, tint(h / top, out)))
            rows.append(row)
        pole = self.vertex(base + axis * top, tint(1, axis))
        for j in range(around):
            self.face(rows[0][(j + 1) % around], rows[0][j], bottom)
            self.face(rows[-1][j], rows[-1][(j + 1) % around], pole)
        for below, above in zip(rows, rows[1:]):
            for j in range(around):
                self.face(below[j], below[(j + 1) % around], above[(j + 1) % around], above[j])

    def take(self, mesh, matrix, tint):
        """The faces of a Blender mesh, moved by `matrix`, its edges sharper than 50° split so they stay crisp;
        `tint(local point, local normal)` colours a vertex."""
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.split_edges(bm, edges=[e for e in bm.edges if e.is_manifold and e.calc_face_angle() > math.radians(50)])
        bm.normal_update()
        ids = {}
        for v in bm.verts:
            ids[v.index] = self.vertex(matrix @ v.co, tint(v.co, v.normal))
        for f in bm.faces:
            self.face(*(ids[v.index] for v in f.verts))
        bm.free()

    def build(self, material, origin=(0, 0, 0)):
        """The mesh data block: faces wholly below the ground dropped, what reaches below it lifted onto it, and
        its points moved so that `origin` (where the model was built) is the origin of the mesh."""
        faces = [f for f in self.faces if max(self.co[i].z for i in f) > 1e-4]
        used = sorted({i for f in faces for i in f})
        index = {old: new for new, old in enumerate(used)}
        ox, oy, oz = origin
        co = [(self.co[i].x - ox, self.co[i].y - oy, max(0.0, self.co[i].z) - oz) for i in used]
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(co, [], [tuple(index[i] for i in f) for f in faces])
        mesh.polygons.foreach_set('use_smooth', [True] * len(faces))
        tint = mesh.color_attributes.new(name='Color', type='BYTE_COLOR', domain='POINT')
        tint.data.foreach_set('color_srgb', [c for i in used for c in (*self.color[i], 1)])
        mesh.color_attributes.active_color = tint
        mesh.materials.append(material)
        mesh.validate()
        triangles = sum(len(f) - 2 for f in faces)
        height = max(c[2] for c in co) + oz
        print(f'{self.name}: {triangles} triangles, {len(co)} vertices, {height:.2f} m high')
        return mesh


def bark(dark=0.0):
    """Ink with the violet on its ridges; `dark` takes a share of the violet back towards the ink at the foot."""

    def tint(t, crest):
        return blend(INK, VIOLET, smoothstep(0.55, 0.95, crest) * lerp(1 - dark, 1, smoothstep(0, 0.2, t)))

    return tint


# --- maskwood ---------------------------------------------------------------------------------------


def mask_width(v):
    """The half width of the mask as a share of its largest, `v` from its sunk end to its rounded crown."""
    return math.sin(math.pi * v) ** (0.6 if v < 0.6 else 0.28) * (1 + 0.3 * (v - 0.5))


def mask(model, at, facing, lean, roll):
    """The mask: a long oval shell, widest at the eyes, convex in front, two slanted eye holes cut through it and
    ridges running down from them like drips; `at` the point of its long axis at the ground, its front towards
    `facing`, leaning back by `lean` and rolled by `roll`. Built as a Blender mesh — a solidified grid, the eyes cut by a boolean —, then
    taken over by the model."""
    length, width, depth, sunk = 2.5, 1.0, 0.24, 0.75
    cols, rows = 14, 26
    verts, faces = [], []
    for i in range(rows + 1):
        v = i / rows
        half = width / 2 * mask_width(v)
        for j in range(cols + 1):
            u = j / cols * 2 - 1
            bulge = depth * (1 - u * u) ** 0.6 * math.sin(math.pi * v) ** 0.35
            verts.append((u * half, bulge, v * length - sunk))
    for i in range(rows):
        for j in range(cols):
            a = i * (cols + 1) + j
            faces.append((a, a + cols + 1, a + cols + 2, a + 1))
    mesh = bpy.data.meshes.new('mask_shell')
    mesh.from_pydata(verts, [], faces)
    shell = bpy.data.objects.new('mask_shell', mesh)
    bpy.context.scene.collection.objects.link(shell)
    solid = shell.modifiers.new('solid', 'SOLIDIFY')
    solid.thickness = 0.06
    solid.offset = -1
    # the eyes: slanted almonds, their inner corners lower, cut through the shell
    eyes = []
    for sign in (-1, 1):
        cut = bpy.data.meshes.new('eye')
        outline = []
        n = 16
        for k in range(n):
            a = 2 * math.pi * k / n
            x = 0.2 * math.cos(a)
            y = 0.085 * math.sin(a) * (1 - 0.4 * math.cos(a) * sign)
            outline.append((x, y))
        tilt = math.radians(22) * sign
        centre = (sign * 0.23, 1.72 - sunk)
        ring = []
        for x, y in outline:
            px = centre[0] + x * math.cos(tilt) - y * math.sin(tilt)
            pz = centre[1] + x * math.sin(tilt) + y * math.cos(tilt)
            ring.append((px, pz))
        cut_verts = [(px, yy, pz) for yy in (-0.5, 0.6) for px, pz in ring]
        # wound so its normals face out: the boolean takes an inside-out cutter for empty
        cut_faces = [tuple(range(n)), tuple(range(n, 2 * n))[::-1]]
        cut_faces += [(k, n + k, n + (k + 1) % n, (k + 1) % n) for k in range(n)]
        cut.from_pydata(cut_verts, [], cut_faces)
        cutter = bpy.data.objects.new('eye', cut)
        bpy.context.scene.collection.objects.link(cutter)
        hole = shell.modifiers.new(f'eye{sign}', 'BOOLEAN')
        hole.operation = 'DIFFERENCE'
        hole.solver = 'EXACT'
        hole.object = cutter
        eyes.append((cutter, centre))
    depsgraph = bpy.context.evaluated_depsgraph_get()
    evaluated = shell.evaluated_get(depsgraph).to_mesh()

    turn = Matrix.Rotation(math.atan2(facing.y, facing.x) - math.pi / 2, 4, 'Z')
    place = Matrix.Translation(at) @ turn @ Matrix.Rotation(lean, 4, 'X') @ Matrix.Rotation(roll, 4, 'Y')

    def tint(co, normal):
        near_eye = min((Vector((co.x - cx, co.z - cz)).length for _, (cx, cz) in eyes))
        if near_eye < 0.24 and abs(normal.y) < 0.7:
            return INK  # the walls of the eye holes
        if normal.y > 0.3:
            # the front: a shade darker in the grooves between the drips, darker towards the ground
            return blend(BONE_SHADE, BONE, smoothstep(-0.55, 0.2, co.z) * 0.6 + 0.4)
        if normal.y < -0.3:
            return blend(INK, VIOLET, 0.5)  # the back, against the trunk
        return BONE_SHADE  # the rim

    model.take(evaluated, place, tint)
    shell.evaluated_get(depsgraph).to_mesh_clear()
    for cutter, _ in eyes:
        bpy.data.objects.remove(cutter)
    bpy.data.objects.remove(shell)

    # the drips: raised ridges on the front, running down from under the eyes, each ending in a bead
    rng = model.rng
    for sign in (-1, 1):
        for k, (u, top, bottom) in enumerate(((0.11, 1.56, 0.85), (0.22, 1.54, 0.3), (0.33, 1.6, 1.05))):
            x = sign * (u + rng.uniform(-0.015, 0.015))
            z0, z1 = top - sunk, bottom - sunk + rng.uniform(-0.1, 0.1)

            def surface(z, x=x):
                v = (z + sunk) / length
                bulge = depth * max(0.0, 1 - (x / (width / 2 * max(0.05, mask_width(v)))) ** 2) ** 0.6
                return Vector((x, bulge * math.sin(math.pi * v) ** 0.35 + 0.004, z))

            way = curve([surface(lerp(z0, z1, f)) for f in (0, 0.33, 0.66, 1)])
            model.tube(
                lambda t: place @ way(t),
                lambda t: 0.03 * (1 - 0.45 * t) + 0.035 * smoothstep(0.78, 0.92, t),
                7,
                5,
                lambda t, crest: BONE,
            )


def maskwood():
    model = Model('maskwood', SEED + 0)
    rng = model.rng
    top = 4.4
    trunk = curve([(0, 0, -0.5), (0.15, 0.05, 1.1), (-0.18, 0.14, 2.4), (0.1, -0.1, 3.5), (0.2, 0.02, top)])

    def girth(t):
        z = lerp(-0.5, top, t)
        return lerp(0.6, 0.46, smoothstep(0, top, z)) + 0.62 * math.exp(-((max(z, 0) / 0.75) ** 2))

    model.tube(trunk, girth, 22, 16, bark(0.4), lobes=4, depth=0.24, twist=0.8, tip=False)

    # the roots: buttresses that leave the trunk and dive into the ground; a gap is left for the mask
    gap = math.radians(-90)
    for k in range(6):
        a = gap + math.radians(42) + k * math.radians(55) + rng.uniform(-0.12, 0.12)
        out = Vector((math.cos(a), math.sin(a), 0))
        reach = rng.uniform(1.9, 2.8)
        rise = rng.uniform(1.0, 1.5)
        way = curve([
            out * 0.2 + UP * rise,
            out * 0.8 + UP * rise * 0.75,
            out * (reach * 0.75) + UP * 0.35,
            out * (reach + 0.3) + UP * -0.35,
        ])
        model.tube(way, lambda t: lerp(0.42, 0.1, t ** 0.8), 8, 7, bark(0.6), lobes=2, depth=0.25, tip=True)

    # the limbs: four, out of the top of the trunk, each reaching out low first, then bending up at an elbow
    # and ending in a scroll that curls out and down — a hand of crooked fingers
    limbs = []
    base_a = rng.uniform(0, 2 * math.pi)
    for k, (reach, rise, curl) in enumerate(((4.3, 3.4, 0.75), (3.0, 4.6, 0.62), (1.5, 5.6, 0.55), (3.8, 2.6, 0.7))):
        a = base_a + k * math.pi / 2 + rng.uniform(-0.25, 0.25)
        out = Vector((math.cos(a), math.sin(a), 0))
        across = UP.cross(out)
        root = trunk(0.9)
        sway = rng.choice((-1, 1)) * rng.uniform(0.6, 1.1)
        # out nearly level and sagging, then a kink one way, a kink back and up: gnarled, never a fork
        pts = [
            root,
            root + out * (0.3 + reach * 0.3) + UP * 0.5,
            root + out * (reach * 0.68) + across * sway + UP * (rise * 0.18),
            root + out * (reach * 0.8) - across * sway * 0.4 + UP * (rise * 0.55),
            root + out * reach + across * sway * 0.3 + UP * rise,
        ]
        ahead = (pts[-1] - pts[-2]).normalized()
        pts += scroll(pts[-1], ahead, (out - UP * 0.3).normalized(), curl, 1.35, 8)
        way = curve(pts)
        limbs.append((way, out, across))
        model.tube(way, lambda t: lerp(0.44, 0.022, t ** 0.6), 28, 8, bark(), lobes=3, depth=0.16, twist=0.8)

    # side twigs that end in scrolls of their own, and tendrils hanging from the limbs
    for way, out, across in limbs:
        flip = rng.choice((-1, 1))
        for n, s in enumerate((0.34, 0.52, 0.7)):
            p = way(s)
            side = across * (flip if n % 2 else -flip)
            reach = rng.uniform(0.9, 1.6) * (1 - 0.3 * s)
            start = [way(s - 0.03), p + side * reach * 0.55 + UP * reach * 0.3]
            twig = curve(start + scroll(start[-1], (side + UP * 0.8).normalized(), (side - UP * 0.5).normalized(), reach * 0.28, 1.2, 5))
            r0 = lerp(0.42, 0.022, s ** 0.7) * 0.5
            model.tube(twig, lambda t, r0=r0: lerp(r0, 0.012, t ** 0.7), 10, 5, bark())
        for s in rng.sample((0.3, 0.4, 0.5, 0.6, 0.7, 0.78), 3):
            p = way(s) + UP * -0.05
            hang = rng.uniform(1.4, 3.4)
            drift = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), 0)) * 0.3
            tendril = curve([p, p + drift * 0.5 + UP * (-hang * 0.4), p + drift + UP * (-hang * 0.75), p + drift * 0.6 + UP * -hang])
            model.tube(tendril, lambda t: lerp(0.04, 0.008, t), 8, 3, lambda t, crest: blend(INK, VIOLET, 0.4 * t))

    facing = Vector((math.cos(gap), math.sin(gap), 0))
    mask(model, facing * 1.42, facing, math.radians(22), math.radians(-17))
    return model


# --- bulbtree ---------------------------------------------------------------------------------------


def egg(model, top, length, radius, axis):
    """A pale egg hanging from `top` along `axis` (pointing down), narrow end up, a band of ink where it is held."""

    def tint(h, out):
        # h is 0 at the hanging bottom, 1 at the narrow top
        return blend(BONE, INK, smoothstep(0.8, 0.95, h)) if h < 0.99 else INK

    profile = []
    for k in range(10):
        s = k / 9
        r = radius * math.sin(math.pi * s) ** 0.75 * lerp(1.12, 0.72, s)
        profile.append((length * s, r))
    model.lathe(top + axis.normalized() * length, -axis, profile, 12, tint)


def bulbtree():
    model = Model('bulbtree', SEED + 1)
    rng = model.rng
    trunk_pts = [
        Vector(p)
        for p in ((0, 0, -0.3), (0.32, 0, 1.0), (0.12, 0.08, 2.2), (-0.38, 0.05, 3.3), (-0.42, -0.04, 4.4), (-0.05, 0, 5.4), (0.5, 0, 6.0))
    ]
    ahead = (trunk_pts[-1] - trunk_pts[-2]).normalized()
    trunk_pts += scroll(trunk_pts[-1], ahead, Vector((0.35, 0, -1)), 0.32, 0.55, 4)
    trunk = curve(trunk_pts)

    def girth(t):
        z = trunk(t).z
        return lerp(0.3, 0.05, t ** 1.1) + 0.3 * math.exp(-((max(z, 0) / 0.5) ** 2))

    model.tube(trunk, girth, 40, 12, bark(0.4), lobes=4, depth=0.12, twist=0.45)
    end = trunk(1)
    egg(model, end + Vector((0, 0, -0.04)), 0.72, 0.26, Vector((0, 0, -1)))

    # roots
    for k in range(4):
        a = k * math.pi / 2 + rng.uniform(-0.3, 0.3)
        out = Vector((math.cos(a), math.sin(a), 0))
        reach = rng.uniform(0.9, 1.3)
        root = curve([UP * 0.7, out * 0.45 + UP * 0.4, out * reach + UP * -0.25])
        model.tube(root, lambda t: lerp(0.22, 0.06, t), 6, 6, bark(0.6))

    # the branches: they leave the trunk, rise and bend over into a crook, the bulb hanging from its end;
    # the low ones stay short, so nothing below the camera's 3.3 m reaches out of 1.7 m
    branches = ((0.28, 1.2, 0.95, 0.5), (0.4, 1.6, 1.1, 0.58), (0.52, 1.9, 0.9, 0.62), (0.63, 1.7, 1.0, 0.55), (0.74, 1.3, 0.8, 0.48))
    for k, (s, reach, rise, size) in enumerate(branches):
        a = 2.4 * k + rng.uniform(-0.25, 0.25)
        out = Vector((math.cos(a), math.sin(a), 0))
        p = trunk(s)
        pts = [p, p + out * reach * 0.35 + UP * rise * 0.55, p + out * reach * 0.8 + UP * rise]
        ahead = (pts[-1] - pts[-2]).normalized()
        pts += scroll(pts[-1], ahead, (out - UP * 1.2).normalized(), 0.3, 0.62, 5)
        way = curve(pts)
        model.tube(way, lambda t: lerp(0.11, 0.035, t ** 0.8), 18, 7, bark(), lobes=3, depth=0.12, twist=0.3)
        egg(model, way(1) + Vector((0, 0, -0.03)), size * 1.12, size * 0.43, Vector((rng.uniform(-0.1, 0.1), rng.uniform(-0.1, 0.1), -1)))
    return model


# --- lampstalks -------------------------------------------------------------------------------------


def bell(model, apex, axis, radius, height, scallops, drips):
    """A pale bell hanging over `apex` along `axis` (pointing up): a finial, a dome, a flared skirt with a
    scalloped hem whose points drip by `drips` (metres, one per point). Bone outside, ink inside."""
    axis = axis.normalized()
    side = axis.orthogonal().normalized()
    front = axis.cross(side)
    around = scallops * 4
    # the outer surface from the top of the finial down to the hem: (share of height, radius share)
    rows = [(1.0, 0.0), (0.88, 0.07), (0.76, 0.24), (0.58, 0.44), (0.36, 0.6), (0.15, 0.8), (0.0, 1.0)]

    def point(h, r, j, inset=0.0):
        a = 2 * math.pi * j / around
        out = side * math.cos(a) + front * math.sin(a)
        # the arcs between the points of the hem, and the drip a point may carry, at the hem alone
        lift = 0.1 * height * math.sin(math.pi * (j % 4) / 4) ** 0.7 * (1 - h) ** 2 if h < 0.5 else 0
        drip = drips[j // 4] if h == 0 and j % 4 == 0 else 0
        return apex + axis * (h * height + lift - drip) + out * max(0.0, r * radius - inset)

    pole = model.vertex(apex + axis * height, BONE)
    outer = []
    for h, r in rows[1:]:
        tint = blend(BONE, BONE_SHADE, 0.35 * (1 - h)) if h > 0 else BONE_SHADE
        outer.append([model.vertex(point(h, r, j), tint) for j in range(around)])
    for j in range(around):
        model.face(outer[0][j], outer[0][(j + 1) % around], pole)
    for upper, lower in zip(outer, outer[1:]):
        for j in range(around):
            model.face(lower[j], lower[(j + 1) % around], upper[(j + 1) % around], upper[j])
    # the inside: the hem again, 3 cm in, and two rings up into a dark hollow
    inner = []
    for h, r in ((0.0, 1.0), (0.3, 0.8), (0.58, 0.42)):
        inner.append([model.vertex(point(h, r, j, inset=0.03), INK) for j in range(around)])
    top = model.vertex(apex + axis * (0.7 * height), INK)
    for lower, upper in zip(inner, inner[1:]):
        for j in range(around):
            model.face(lower[(j + 1) % around], lower[j], upper[j], upper[(j + 1) % around])
    for j in range(around):
        model.face(inner[-1][(j + 1) % around], inner[-1][j], top)
    # the rim between them, its own vertices so it stays a crisp edge
    rim_out = [model.vertex(model.co[outer[-1][j]], BONE_SHADE) for j in range(around)]
    rim_in = [model.vertex(model.co[inner[0][j]], BONE_SHADE) for j in range(around)]
    for j in range(around):
        k = (j + 1) % around
        model.face(rim_in[j], rim_in[k], rim_out[k], rim_out[j])


def lampstalks():
    model = Model('lampstalks', SEED + 2)
    rng = model.rng
    # the knot of roots they grow out of
    for k in range(5):
        a = k * 2 * math.pi / 5 + rng.uniform(-0.3, 0.3)
        out = Vector((math.cos(a), math.sin(a), 0))
        reach = rng.uniform(0.6, 1.0)
        root = curve([UP * 0.5, out * 0.3 + UP * 0.35, out * reach + UP * -0.2])
        model.tube(root, lambda t: lerp(0.15, 0.04, t), 6, 5, bark(0.5))
    knot = [(0, 0), (0.2, 0.3), (0.5, 0.34), (0.8, 0.22), (1.0, 0.0)]
    model.lathe(Vector((0, 0, -0.3)), UP, knot, 10, lambda h, out: blend(INK, VIOLET, 0.3 * h))

    # the stalks: height of the bell's hem, lean, bell radius, bell height, drips at its points
    stalks = (
        (7.0, 0.06, 0.66, 1.35, 7),
        (5.9, 0.12, 0.58, 1.2, 6),
        (4.9, 0.16, 0.52, 1.05, 6),
        (4.1, 0.2, 0.46, 0.95, 5),
    )
    a0 = rng.uniform(0, 2 * math.pi)
    for k, (height, lean, radius, tall, scallops) in enumerate(stalks):
        a = a0 + k * 2.2 + rng.uniform(-0.2, 0.2)
        out = Vector((math.cos(a), math.sin(a), 0))
        foot = out * 0.12 + UP * 0.2
        bow = Vector((-out.y, out.x, 0)) * rng.uniform(-0.25, 0.25)
        top = foot + out * (height * lean) + bow * 0.5 + UP * height
        mid = foot.lerp(top, 0.5) + bow + out * (height * lean * -0.15)
        way = curve([foot, foot.lerp(mid, 0.5), mid, mid.lerp(top, 0.6), top])
        joints = rng.uniform(1.0, 1.3)

        def girth(t, height=height, joints=joints):
            z = t * height
            node = math.exp(-(((z % joints) - joints / 2) / 0.05) ** 2 * 0.5)
            return lerp(0.085, 0.05, t) * (1 + 0.45 * node)

        model.tube(way, girth, 22, 5, bark(0.3), tip=False)
        axis = (way(1) - way(0.92)).normalized().lerp(UP, 0.4)
        drips = [rng.choice((0.0, rng.uniform(0.15, 0.3), rng.uniform(0.35, 0.7))) for _ in range(scallops)]
        bell(model, top + axis * -0.15, axis, radius, tall, scallops, drips)
    return model


# --- paleferns --------------------------------------------------------------------------------------


def leaflet(model, base, ahead, side, length, width, color_, back):
    """A lance-shaped leaflet out of `base` along `ahead`, folded along its rib, a front and a back 4 mm apart, the
    back in the colour `back`."""
    normal = ahead.cross(side).normalized()
    tip = base + ahead * length
    edges = [base + ahead * (0.38 * length) + side * (s * width / 2) - normal * (0.18 * width) for s in (1, -1)]
    for k, sign in ((0, 1), (1, -1)):
        lift = normal * (0.002 * sign)
        b, t, e0, e1 = (model.vertex(p + lift, color_ if sign > 0 else back) for p in (base, tip, *edges))
        if sign > 0:
            model.face(b, e1, t)
            model.face(b, t, e0)
        else:
            model.face(b, t, e1)
            model.face(b, e0, t)


def paleferns():
    model = Model('paleferns', SEED + 3)
    rng = model.rng
    count = 8
    a0 = rng.uniform(0, 2 * math.pi)
    for k in range(count):
        a = a0 + k * 2 * math.pi / count + rng.uniform(-0.25, 0.25)
        out = Vector((math.cos(a), math.sin(a), 0))
        rolled = k in (2, 6)
        length = rng.uniform(2.5, 3.1) * (0.78 if rolled else 1)
        rise = math.radians(rng.uniform(80, 86) if rolled else rng.uniform(58, 80))
        droop = rng.uniform(0.05, 0.12) if rolled else rng.uniform(0.5, 0.68)
        # the rachis: up and out, arching over; a rolled frond ends in a fiddlehead
        pts = []
        for i in range(7):
            f = i / 6
            pts.append(out * (length * (math.cos(rise) * f + 0.25 * f * f) + 0.06) + UP * (length * (math.sin(rise) * f - droop * f * f)))
        ahead = (pts[-1] - pts[-2]).normalized()
        if rolled:
            pts += scroll(pts[-1], ahead, (UP * -1 + out * 0.6).normalized(), 0.2, 1.4, 12)
        way = curve(pts)
        model.tube(way, lambda t: lerp(0.03, 0.007, t), 26 if rolled else 12, 4, lambda t, crest: blend(blend(INK, FERN, 0.25), FERN, smoothstep(0.1, 0.6, t)))
        pairs = 6 if rolled else 13
        span = 0.5 if rolled else 0.92
        for i in range(pairs):
            s = 0.12 + span * (i + 0.5) / pairs * (1 - 0.12)
            p = way(s)
            along = (way(min(1, s + 0.01)) - way(max(0, s - 0.01))).normalized()
            side = along.cross(UP).normalized()
            up = side.cross(along).normalized()
            size = math.sin(math.pi * lerp(0.15, 1, (i + 0.5) / pairs)) ** 0.7
            for sign in (1, -1):
                ahead = (side * sign + along * 0.7 + up * 0.25).normalized()
                across = up.cross(ahead).normalized()
                shade = blend(blend(INK, FERN, 0.55), FERN, smoothstep(0.0, 0.45, s))
                leaflet(model, p + along * (0.012 * sign), ahead, across, 0.4 * size + 0.05, 0.075 * size + 0.015, shade, blend(INK, shade, 0.4))
    # the crown the fronds come out of
    model.lathe(Vector((0, 0, -0.15)), UP, [(0, 0), (0.12, 0.16), (0.3, 0.14), (0.42, 0.0)], 8, lambda h, out: blend(INK, FERN, 0.2))
    return model


# --- the material and the species -------------------------------------------------------------------


def vertex_material(name):
    """A material of the vertex colour as the base colour, matt, one-sided: `ink` for every tree, `figure` and
    `screen` for the figure."""
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    tree = material.node_tree
    bsdf = tree.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = 1
    bsdf.inputs['Metallic'].default_value = 0
    tint = tree.nodes.new('ShaderNodeVertexColor')
    tint.layer_name = 'Color'
    tree.links.new(tint.outputs['Color'], bsdf.inputs['Base Color'])
    material.use_backface_culling = True
    return material


BUILDERS = {'maskwood': maskwood, 'bulbtree': bulbtree, 'lampstalks': lampstalks, 'paleferns': paleferns}


def build_species(material):
    """The four meshes, by name."""
    return {name: build().build(material) for name, build in BUILDERS.items()}


# --- the planting -----------------------------------------------------------------------------------

# decision 12: the camera lane, r(θ) = RADIUS + SWING sin(LOBES θ) around the origin, at x = r cos θ, z = r sin θ
LANE_RADIUS, LANE_SWING, LANE_LOBES, LANE_SAMPLES = 24, 9, 3, 720
CLEARING_RADIUS = 14
WOOD_RADIUS = 170
RIM = 40  # the density falls off over the last 40 m of the disc
GROVE = 40  # the cell of the grove noise, metres
SCALE = (0.85, 1.2)
# name: straight copies, tilts of the tilted ones (degrees), least gap, lane clearance (decision 4 and 5)
SPECIES = {
    'maskwood': (318, (11, 14), 7.0, 5.0),
    'bulbtree': (519, (9,), 4.5, 2.4),
    'lampstalks': (698, (12, 16), 3.5, 2.0),
    'paleferns': (1400, (), 1.5, 2.6),
}


def lane_points():
    """The lane as a closed polyline of `LANE_SAMPLES` points, (x, z)."""
    out = []
    for k in range(LANE_SAMPLES):
        theta = 2 * math.pi * k / LANE_SAMPLES
        r = LANE_RADIUS + LANE_SWING * math.sin(LANE_LOBES * theta)
        out.append((r * math.cos(theta), r * math.sin(theta)))
    return np.array(out)


LANE = lane_points()
LANE_NEXT = np.roll(LANE, -1, axis=0)
LANE_SPAN = LANE_NEXT - LANE
LANE_SPAN_SQ = (LANE_SPAN**2).sum(axis=1)


def lane_distance(x, z):
    """The ground distance from (x, z) to the lane, the nearest of its segments."""
    d = np.array((x, z)) - LANE
    t = np.clip((d * LANE_SPAN).sum(axis=1) / LANE_SPAN_SQ, 0, 1)
    return float(np.sqrt(((d - LANE_SPAN * t[:, None]) ** 2).sum(axis=1)).min())


def lane_at(theta):
    """The point of the lane at θ and its outward normal, (x, z)."""
    r = LANE_RADIUS + LANE_SWING * math.sin(LANE_LOBES * theta)
    dr = LANE_SWING * LANE_LOBES * math.cos(LANE_LOBES * theta)
    p = Vector((r * math.cos(theta), r * math.sin(theta)))
    tangent = Vector((dr * math.cos(theta) - r * math.sin(theta), dr * math.sin(theta) + r * math.cos(theta))).normalized()
    normal = Vector((tangent.y, -tangent.x))
    return p, normal if normal.dot(p) > 0 else -normal


class Grove:
    """Value noise with a cell of `GROVE` metres, 0 to 1, its lattice drawn from the planting's random."""

    def __init__(self, rng):
        n = int(WOOD_RADIUS / GROVE) + 2
        self.n = n
        self.values = [[rng.random() for _ in range(2 * n + 1)] for _ in range(2 * n + 1)]

    def __call__(self, x, z):
        fx, fz = x / GROVE + self.n, z / GROVE + self.n
        i, j = int(math.floor(fx)), int(math.floor(fz))
        u, v = smoothstep(0, 1, fx - i), smoothstep(0, 1, fz - j)
        row = self.values
        return lerp(lerp(row[i][j], row[i + 1][j], u), lerp(row[i][j + 1], row[i + 1][j + 1], u), v)


class Stand:
    """The trees set out so far, by a grid of cells for the gap test."""

    CELL = 7.0

    def __init__(self):
        self.cells = {}
        self.trees = []

    def free(self, x, z, gap):
        cx, cz = int(math.floor(x / self.CELL)), int(math.floor(z / self.CELL))
        for i in range(cx - 1, cx + 2):
            for j in range(cz - 1, cz + 2):
                for ox, oz, other in self.cells.get((i, j), ()):
                    if math.hypot(x - ox, z - oz) < (gap + other) / 2:
                        return False
        return True

    def add(self, tree, gap):
        x, z = tree['x'], tree['z']
        self.cells.setdefault((int(math.floor(x / self.CELL)), int(math.floor(z / self.CELL))), []).append((x, z, gap))
        self.trees.append(tree)


def set_out():
    """The places of every copy, decisions 4 and 5: the tilted copies and the ones that brush the lane first, set
    where the camera passes them, then the rest by darts — inside the disc, its rim thinning, out of the clearing
    and the lane, each species where its grove noise is high, every two trees at least the mean of their gaps
    apart. A tree is a dict of `species`, `x`, `z` (three.js's ground plane), `yaw`, `scale` and, tilted, `tilt`
    (degrees) and `lean` (the ground direction its top leans towards, as an angle)."""
    rng = random.Random(SEED)
    stand = Stand()

    def put(species, x, z, **extra):
        _, _, gap, clearance = SPECIES[species]
        r = math.hypot(x, z)
        assert CLEARING_RADIUS <= r <= WOOD_RADIUS, f'{species} at ({x:.1f}, {z:.1f}) out of the wood'
        assert lane_distance(x, z) >= clearance, f'{species} at ({x:.1f}, {z:.1f}) on the lane'
        if not stand.free(x, z, gap):
            return False
        stand.add({'species': species, 'x': x, 'z': z, 'yaw': rng.uniform(-math.pi, math.pi), 'scale': rng.uniform(*SCALE), **extra}, gap)
        return True

    # the tilted copies, 6 to 12 m off the lane where the camera circles past them: (species, θ, side: 1 outside
    # the lane, -1 inside, off, turn: which way along the lane the top leans)
    tilted = (
        ('maskwood', 0.52, -1, 8.0, 1),
        ('maskwood', 2.62, 1, 9.0, -1),
        ('bulbtree', 4.70, -1, 6.5, 1),
        ('lampstalks', 1.55, 1, 7.0, -1),
        ('lampstalks', 3.70, 1, 7.5, 1),
    )
    tilts = {name: list(SPECIES[name][1]) for name in SPECIES}
    for species, theta, side, off, turn in tilted:
        p, normal = lane_at(theta)
        q = p + normal * (side * off)
        # the top leans across the line of sight from the lane, a little towards it
        to_lane = -normal * side
        direction = (to_lane * 0.4 + Vector((-to_lane.y, to_lane.x)) * turn).normalized()
        tilt = tilts[species].pop(0)
        assert 6 <= lane_distance(q.x, q.y) <= 12, f'tilted {species} {lane_distance(q.x, q.y):.2f} m off the lane'
        if not put(species, q.x, q.y, tilt=tilt, lean=math.atan2(direction.y, direction.x)):
            raise AssertionError(f'no place for the tilted {species} at θ {theta}')

    # the copies the flight brushes past, between their clearance and clearance + 1 m off the lane
    brushing = (('bulbtree', 0.15, 1), ('lampstalks', 0.95, 1), ('bulbtree', 2.0, 1), ('lampstalks', 2.75, -1),
                ('bulbtree', 3.3, 1), ('lampstalks', 4.1, 1), ('bulbtree', 4.85, -1), ('lampstalks', 5.6, 1))
    for species, theta, side in brushing:
        clearance = SPECIES[species][3]
        p, normal = lane_at(theta)
        for off in (0.5, 0.35, 0.65, 0.25, 0.8):
            q = p + normal * (side * (clearance + off))
            if clearance + 0.1 <= lane_distance(q.x, q.y) <= clearance + 0.9 and put(species, q.x, q.y):
                break
        else:
            raise AssertionError(f'no place for the {species} that brushes the lane at θ {theta}')

    # the rest, by darts
    for species, (straight, angles, gap, clearance) in SPECIES.items():
        grove = Grove(rng)
        want = straight + len(angles)
        have = sum(1 for t in stand.trees if t['species'] == species)
        tries = 0
        while have < want:
            tries += 1
            assert tries < 2_000_000, f'{species}: only {have} of {want} placed'
            r = WOOD_RADIUS * math.sqrt(rng.random())
            a = rng.uniform(0, 2 * math.pi)
            x, z = r * math.cos(a), r * math.sin(a)
            if r < CLEARING_RADIUS or rng.random() > smoothstep(WOOD_RADIUS, WOOD_RADIUS - RIM, r):
                continue
            if rng.random() > 0.04 + 0.96 * smoothstep(0.3, 0.75, grove(x, z)):
                continue
            # the lane lies 15 to 33 m from the middle; farther off no point needs the exact distance
            if max(15 - r, r - 33) < clearance and lane_distance(x, z) < clearance:
                continue
            if put(species, x, z):
                have += 1
        print(f'{species}: {have} copies after {tries} darts')
    return stand.trees


def plant(meshes):
    """An empty per species at the origin, its copies linked duplicates of the species' mesh as its children, named
    `<species>.<nnnn>` so they sort in the order they were set out."""
    trees = set_out()
    for name in SPECIES:
        holder = bpy.data.objects.new(name, None)
        bpy.context.scene.collection.objects.link(holder)
        copies = [t for t in trees if t['species'] == name]
        for i, tree in enumerate(copies):
            obj = bpy.data.objects.new(f'{name}.{i:04d}', meshes[name])
            bpy.context.scene.collection.objects.link(obj)
            obj.parent = holder
            obj.location = (tree['x'], -tree['z'], 0)
            obj.scale = (tree['scale'],) * 3
            obj.rotation_mode = 'QUATERNION'
            turn = Quaternion(UP, tree['yaw'])
            if 'tilt' in tree:
                lean = Vector((math.cos(tree['lean']), -math.sin(tree['lean']), 0))
                turn = Quaternion(UP.cross(lean), math.radians(tree['tilt'])) @ turn
            obj.rotation_quaternion = turn
    return trees
