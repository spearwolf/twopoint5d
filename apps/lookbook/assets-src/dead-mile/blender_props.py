"""Runs inside Blender: builds what people left along the highway of dead-mile and exports it as one `.glb`.

    blender -b --factory-startup --python blender_props.py -- <dir>

Reads `<dir>/walls.webp` and `<dir>/prints.webp`, made by `paint.mjs`, and writes `<dir>/props.glb`. Every prop is
one mesh of boxes, beams and turned shapes, each face with a place of its own on the sheets, its foot at the origin.
The vertex colours carry a tint per part and the shade below and inside, and no sun.

Units are metres, Blender's z up becomes glTF's y up, and what faces -y here faces +z there.
"""

import math
import os
import random
import sys

import bpy
from mathutils import Matrix, Vector

REQUIRED = (5, 3)
if bpy.app.version[:2] != REQUIRED:
    sys.exit(f'Blender {REQUIRED} expected, this is {bpy.app.version_string}')

OUT = sys.argv[sys.argv.index('--') + 1]
WALLS, PRINTS, NEON, GLOW = range(4)

# the nine swatches of walls.webp, three by three
CELLS = {name: (i % 3, i // 3) for i, name in enumerate(
    ['tin', 'plaster', 'planks', 'concrete', 'steel', 'paint', 'panes', 'shutter', 'tar'])}
METRES = 3.6  # a swatch is so wide and so high on a wall
SHEET = 2048
# the pictures of prints.webp in pixels: left, top, width, height
POSTERS = [((i % 2) * 1024, (i // 2) * 512, 1024, 512) for i in range(6)]
GASP, MOTEL, VACANCY, ROAD_SIGN = (4, 1540, 670, 484), (686, 1540, 494, 505), (1192, 1540, 470, 286), (1674, 1540, 370, 459)


class Prop:
    def __init__(self, name):
        self.name = name
        self.rng = random.Random(name)
        self.co, self.uv, self.color, self.faces, self.slots, self.smooth = [], [], [], [], [], []
        self.frame = Matrix()

    def face(self, points, uvs, slot, shade):
        first = len(self.co)
        n = (points[1] - points[0]).cross(points[2] - points[0])
        up = (self.frame.to_3x3() @ n).normalized().z if n.length > 0 else 0
        side = 1.0 if up > 0.5 else 0.62 if up < -0.5 else 0.92
        for p, uv in zip(points, uvs):
            q = self.frame @ p
            # what stands on the ground is darker at its foot
            foot = 0.62 + 0.38 * min(1, max(0, q.z) / 0.9)
            c = side * shade * foot
            self.co.append(q)
            self.uv.append(uv)
            self.color.append((c, c * 0.985, c * 0.97, 1))
        self.faces.append(tuple(range(first, first + len(points))))
        self.slots.append(slot)

    def panel(self, a, across, up, cell, shade=1.0, fit=False):
        """A flat wall from the corner `a` along `across` and `up`, in as many swatches as it takes; `fit`: one, whole."""
        w, h = across.length, up.length
        cols, rows = (1, 1) if fit else (max(1, math.ceil(w / METRES - 0.05)), max(1, math.ceil(h / METRES - 0.05)))
        cx, cy = CELLS[cell]
        for i in range(cols):
            for j in range(rows):
                fw, fh = (1, 1) if fit else (min(1, w / cols / METRES), min(1, h / rows / METRES))
                u0, v0 = self.rng.uniform(0, 1 - fw), self.rng.uniform(0, 1 - fh)
                at = lambda x, y: ((cx + 0.012 + 0.976 * (u0 + fw * x)) / 3, 1 - (cy + 0.012 + 0.976 * (v0 + fh * (1 - y))) / 3)
                p = a + across * (i / cols) + up * (j / rows)
                x, y = across / cols, up / rows
                self.face([p, p + x, p + x + y, p + y], [at(0, 0), at(1, 0), at(1, 1), at(0, 1)], WALLS, shade)

    def box(self, center, size, cell, turn=None, shade=1.0, top=None, fit=False):
        """A box of `size` about `center`; `top` is the swatch of its upper side."""
        shade *= self.rng.uniform(0.86, 1.04)
        c = Vector(center)
        m = turn.to_3x3() if turn else Matrix.Identity(3)
        x, y, z = (m @ (Vector(axis) * s) for axis, s in zip(((1, 0, 0), (0, 1, 0), (0, 0, 1)), size))
        lo = c - (x + y + z) / 2
        self.panel(lo, x, z, cell, shade, fit)  # front
        self.panel(lo + x + y, -x, z, cell, shade, fit)  # back
        self.panel(lo + x, y, z, cell, shade, fit)
        self.panel(lo + y, -y, z, cell, shade, fit)
        self.panel(lo + z, x, y, top or cell, shade, fit)
        self.panel(lo + y, x, -y, cell, shade, fit)

    def beam(self, a, b, thick, cell='steel', wide=None, shade=1.0):
        """A beam from `a` to `b`."""
        a, b = Vector(a), Vector(b)
        way = b - a
        turn = way.to_track_quat('Z', 'Y').to_matrix()
        self.box((a + b) / 2, (wide or thick, thick, way.length), cell, turn, shade)

    def turned(self, rings, around, cell, at=(0, 0, 0), turn=None, shade=1.0, repeat=2, slot=WALLS, caps=True):
        """A turned shape: `rings` of (radius, height) along its axis."""
        cx, cy = CELLS[cell]
        m = Matrix.Translation(at) @ (turn.to_4x4() if turn else Matrix())
        shade *= self.rng.uniform(0.9, 1.03)
        point = lambda r, z, k: m @ Vector((r * math.cos(2 * math.pi * k / around), r * math.sin(2 * math.pi * k / around), z))
        length = [0]
        for (r0, z0), (r1, z1) in zip(rings, rings[1:]):
            length.append(length[-1] + math.hypot(r1 - r0, z1 - z0))
        total = max(length[-1], 1e-6)
        tall = min(1, total / METRES)
        first = len(self.faces)
        for j, ((r0, z0), (r1, z1)) in enumerate(zip(rings, rings[1:])):
            for k in range(around):
                u0, u1 = (k / around * repeat) % 1, (k / around * repeat) % 1 + repeat / around
                at_ = lambda u, v: ((cx + 0.012 + 0.976 * min(u, 1)) / 3, 1 - (cy + 0.012 + 0.976 * tall * (1 - v)) / 3)
                v0, v1 = length[j] / total, length[j + 1] / total
                self.face([point(r0, z0, k), point(r0, z0, k + 1), point(r1, z1, k + 1), point(r1, z1, k)],
                          [at_(u0, v0), at_(u1, v0), at_(u1, v1), at_(u0, v1)], slot, shade)
        self.smooth += list(range(first, len(self.faces)))
        if caps:
            for (r, z), way in ((rings[0], -1), (rings[-1], 1)):
                if r < 0.01:
                    continue
                pts = [point(r, z, k) for k in range(around)][::way]
                flat = [((cx + 0.5 + 0.4 * min(1, 2 * r / METRES) * math.cos(6.283 * k / around)) / 3,
                         1 - (cy + 0.5 + 0.4 * min(1, 2 * r / METRES) * math.sin(6.283 * k / around)) / 3) for k in range(around)][::way]
                self.face(pts, flat, slot, shade * 0.95)

    def picture(self, center, width, height, place, slot, turn=None, back='steel'):
        """A picture of prints.webp that faces -y."""
        m = turn.to_3x3() if turn else Matrix.Identity(3)
        c = Vector(center)
        x, z = m @ Vector((width / 2, 0, 0)), m @ Vector((0, 0, height / 2))
        left, top, w, h = place
        u0, u1, v0, v1 = (left + 2) / SHEET, (left + w - 2) / SHEET, 1 - (top + h - 2) / SHEET, 1 - (top + 2) / SHEET
        self.face([c - x - z, c + x - z, c + x + z, c - x + z], [(u0, v0), (u1, v0), (u1, v1), (u0, v1)], slot, 1.0)
        if back is None:  # a cut-out sign: the same picture from behind, mirrored
            self.face([c + x - z, c - x - z, c - x + z, c + x + z], [(u1, v0), (u0, v0), (u0, v1), (u1, v1)], slot, 0.55)

    def glow(self, center, size, turn=None):
        """Something that shines: a tube, a lamp, spray paint."""
        first = len(self.slots)
        self.box(center, size, 'concrete', turn, fit=True)
        for i in range(first, len(self.slots)):
            self.slots[i] = GLOW

    def build(self, materials):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata([tuple(p) for p in self.co], [], self.faces)
        uv = mesh.uv_layers.new(name='UVMap')
        color = mesh.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER')
        for i, loop in enumerate(mesh.loops):
            uv.data[i].uv = self.uv[loop.vertex_index]
            color.data[i].color = self.color[loop.vertex_index]
        for m in materials:
            mesh.materials.append(m)
        mesh.polygons.foreach_set('material_index', self.slots)
        flags = [False] * len(self.faces)
        for i in self.smooth:
            flags[i] = True
        mesh.polygons.foreach_set('use_smooth', flags)
        mesh.validate()
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        if self.smooth:  # the quads of a turned shape share no vertex: weld them for a round shade
            import bmesh
            bm = bmesh.new()
            bm.from_mesh(mesh)
            verts = {v for f in bm.faces if f.smooth for v in f.verts}
            bmesh.ops.remove_doubles(bm, verts=list(verts), dist=0.0005)
            bm.to_mesh(mesh)
            bm.free()
        return obj


def rot(x=0, y=0, z=0):
    return Matrix.Rotation(math.radians(z), 3, 'Z') @ Matrix.Rotation(math.radians(y), 3, 'Y') @ Matrix.Rotation(math.radians(x), 3, 'X')


# ── the props ──


def station():
    """GASP: a roof over two pumps, a shop behind it. Faces -y, the road."""
    p = Prop('station')
    p.box((0, 0, 0.09), (15, 9, 0.18), 'concrete')  # the island
    roof = rot(y=2.2, x=-1)
    p.box((0, 0, 5.0), (15.5, 9.5, 0.75), 'paint', roof, top='tar')
    p.box((0, 0, 4.55), (14.6, 8.6, 0.15), 'steel', roof, 0.7)
    for x in (-6.2, 6.2):
        for y in (-3.2, 3.2):
            p.beam((x, y, 0.1), (x, y, 4.75), 0.42, 'paint')
            p.box((x, y, 0.3), (0.75, 0.75, 0.5), 'concrete')
    p.glow((-3.2, -1.2, 4.35), (2.6, 0.16, 0.1), roof)
    p.glow((3.4, 1.2, 4.33), (2.6, 0.16, 0.1), rot(y=9))
    for x in (-2.6, 2.6):  # the pumps
        p.box((x, 0, 0.3), (1.5, 0.95, 0.26), 'concrete')
        p.box((x, 0, 1.25), (0.95, 0.62, 1.75), 'paint')
        p.box((x, 0, 2.3), (1.1, 0.74, 0.42), 'steel')
        p.box((x, -0.33, 1.72), (0.66, 0.06, 0.46), 'panes', fit=True)
        p.beam((x + 0.5, -0.1, 1.5), (x + 0.75, -0.25, 0.5), 0.07, 'tar')
        p.beam((x + 0.75, -0.25, 0.5), (x + 0.52, -0.3, 1.1), 0.07, 'tar')
    # the shop
    p.box((0, 8.4, 2.0), (12.5, 6, 4.0), 'plaster', top='tar')
    p.box((0, 8.4, 4.15), (13, 6.5, 0.4), 'paint', top='tar')
    p.panel(Vector((-5.6, 5.38, 0.8)), Vector((3.2, 0, 0)), Vector((0, 0, 2.3)), 'panes', fit=True)
    p.panel(Vector((-2.2, 5.38, 0.8)), Vector((2.3, 0, 0)), Vector((0, 0, 2.3)), 'panes', fit=True)
    p.panel(Vector((2.6, 5.38, 0.1)), Vector((3.2, 0, 0)), Vector((0, 0, 3.1)), 'shutter', fit=True)
    p.box((1.2, 5.34, 1.25), (1.35, 0.1, 2.5), 'tar', shade=0.25)
    p.glow((1.2, 5.3, 2.72), (1.6, 0.12, 0.09))
    p.box((-3.5, 9, 4.8), (1.8, 1.4, 1.0), 'steel')  # what cooled the shop
    p.box((3.6, 9.4, 4.65), (1.1, 1.1, 0.7), 'tin')
    # the sign on the roof
    for x in (-5.4, -1.8, 1.6):
        p.beam((x, -1.2, 5.2), (x, -1.2, 9.2), 0.18)
        p.beam((x, 1.6, 5.2), (x, -1.1, 8.4), 0.14)
    p.beam((-5.8, -1.2, 6.0), (2.0, -1.2, 6.0), 0.16)
    p.box((-1.9, -1.22, 7.75), (7.4, 0.16, 3.9), 'steel', shade=0.6)
    p.picture((-2.0, -1.45, 7.8), 8.0, 5.78, GASP, NEON, back=None)
    # what stands around
    for x, y, lean in ((7.3, -3.4, 0), (8.2, -2.7, 4), (-7.4, 3.2, -3)):
        barrel(p, (x, y, 0), rot(x=lean))
    return p


def barrel(p, at, turn=None, cell='paint'):
    p.turned([(0.29, 0), (0.3, 0.28), (0.325, 0.3), (0.3, 0.32), (0.3, 0.58), (0.325, 0.6), (0.3, 0.62), (0.29, 0.9), (0.26, 0.88)],
             14, cell, at, turn, repeat=1)


def motel():
    """Two floors of doors behind a gallery."""
    p = Prop('motel')
    wide, rooms = 25.0, 5
    p.box((0, 4, 3.1), (wide, 6.5, 6.2), 'plaster', top='tar')
    p.box((0, 3.4, 6.45), (wide + 1, 8.6, 0.5), 'paint', rot(x=-1.5), top='tar')
    p.box((0, -0.25, 3.05), (wide + 0.6, 2.2, 0.22), 'concrete')
    p.box((0, -0.25, 0.1), (wide + 0.6, 2.4, 0.2), 'concrete')
    for floor in (0.2, 3.16):
        for i in range(rooms):
            x = (i - (rooms - 1) / 2) * wide / rooms
            gone = p.rng.random() < 0.3
            p.box((x - 1.25, 0.72, floor + 1.15), (1.1, 0.1, 2.3), 'tar' if gone else 'steel', shade=0.2 if gone else 1, fit=not gone)
            p.panel(Vector((x - 0.3, 0.72, floor + 0.85)), Vector((2.2, 0, 0)), Vector((0, 0, 1.4)),
                    'planks' if p.rng.random() < 0.35 else 'panes', fit=True)
            p.box((x - 1.25, 0.6, floor + 2.55), (0.3, 0.25, 0.14), 'steel')
    for i in range(rooms + 1):
        x = (i - rooms / 2) * wide / rooms * 0.985
        p.beam((x, -1.25, 0), (x, -1.25, 6.2), 0.2, 'paint')
    p.beam((-wide / 2, -1.25, 4.15), (wide / 2 - 5, -1.25, 4.15), 0.1)
    p.beam((-wide / 2, -1.25, 3.65), (wide / 2 - 5, -1.25, 3.65), 0.07)
    p.beam((wide / 2 - 5, -1.25, 4.15), (wide / 2 - 1.4, -1.5, 2.0), 0.1)  # and there it hangs down
    # the stairs
    for i in range(12):
        p.box((wide / 2 + 0.75 + i * 0.32, -0.3, 2.95 - i * 0.25), (0.34, 1.4, 0.08), 'steel')
    for y in (-1.0, 0.4):
        p.beam((wide / 2 + 0.5, y, 3.05), (wide / 2 + 4.6, y, -0.05), 0.14, wide=0.3)
    return p


def motel_sign():
    p = Prop('motel_sign')
    for x in (-1.72, 1.72):
        p.beam((x, 0.12, 0), (x, 0.12, 5.2), 0.22, 'paint')
        p.box((x, 0.12, 0.2), (0.7, 0.7, 0.4), 'concrete')
    p.picture((0, 0, 6.0), 5.7, 5.83, MOTEL, NEON, back=None)
    p.beam((-1.7, 0.12, 2.5), (1.7, 0.12, 2.5), 0.12)
    p.picture((0, -0.04, 2.0), 2.5, 1.52, VACANCY, NEON, back=None)
    return p


def water_tower():
    p = Prop('water_tower')
    feet, heads = [], []
    for i in range(4):
        a = math.pi / 4 + i * math.pi / 2
        feet.append(Vector((4.6 * math.cos(a), 4.6 * math.sin(a), 0)))
        heads.append(Vector((3.1 * math.cos(a), 3.1 * math.sin(a), 13)))
        p.beam(feet[-1], heads[-1], 0.42, 'steel')
        p.box(feet[-1] + Vector((0, 0, 0.25)), (1.1, 1.1, 0.5), 'concrete')
    for lo, hi in ((0.03, 0.36), (0.36, 0.68), (0.68, 0.98)):
        for i in range(4):
            a, b = (feet[i].lerp(heads[i], t) for t in (lo, hi))
            c, d = (feet[(i + 1) % 4].lerp(heads[(i + 1) % 4], t) for t in (lo, hi))
            p.beam(a, d, 0.11)
            p.beam(c, b, 0.11)
            p.beam(b, d, 0.2)
    p.turned([(0.35, 0), (0.35, 13.2)], 10, 'steel')
    p.turned([(4.45, 13.0), (4.45, 13.16)], 24, 'steel', repeat=6)
    p.turned([(0.3, 12.0), (3.4, 13.2), (3.55, 13.5), (3.55, 19.3), (3.75, 19.35), (3.7, 19.6), (1.6, 21.2), (0.25, 21.8), (0.2, 22.3)],
             24, 'paint', repeat=3)
    for z in (15.3, 17.4):
        p.turned([(3.57, z), (3.62, z + 0.06), (3.57, z + 0.12)], 24, 'steel', repeat=6, caps=False)
    for i in range(16):  # the rail of the gallery
        a, b = (2 * math.pi * k / 16 for k in (i, i + 1))
        q = [Vector((4.35 * math.cos(t), 4.35 * math.sin(t), 14.15)) for t in (a, b)]
        p.beam(q[0], q[0] - Vector((0, 0, 1)), 0.06)
        if i not in (3, 4):
            p.beam(*q, 0.07)
    for x in (-0.28, 0.28):  # the ladder
        p.beam((x, -4.6, 0), (x, -3.75, 19.6), 0.07)
    for i in range(38):
        t = (i + 0.5) / 38
        p.beam((-0.28, -4.6 + 0.85 * t, 19.6 * t), (0.28, -4.6 + 0.85 * t, 19.6 * t), 0.045)
    return p


def billboard():
    """The frame; the poster on it is a prop of its own, six of them."""
    p = Prop('billboard')
    for x in (-4.4, 0, 4.4):
        p.beam((x, 0.35, 0), (x, 0.35, 10.6), 0.34)
        p.beam((x, 2.9, 0), (x, 0.5, 6.8), 0.2)
    p.box((0, 0.1, 7.7), (12.6, 0.2, 6.3), 'tin', shade=0.75)
    p.box((0, -0.5, 4.35), (12.8, 1.2, 0.12), 'steel')
    for x in (-6, -2, 2, 6):
        p.beam((x, 0, 4.3), (x, -1.05, 4.35), 0.12)
    for x in (-4.2, 0, 4.2):  # the lamps that lit it
        p.beam((x, 0, 10.85), (x, -1.3, 11.15), 0.08)
        p.box((x, -1.35, 11.05), (0.7, 0.34, 0.22), 'paint', rot(x=25))
    return p


def poster(i):
    p = Prop(f'poster_{i}')
    p.picture((0, -0.06, 7.7), 12.2, 6.1, POSTERS[i], PRINTS)
    return p


def pole():
    """A telephone pole. The wires hang at (±1.05, 0, 8.75) and (0, 0, 9.45): highways.ts says so too."""
    p = Prop('pole')
    p.turned([(0.17, 0), (0.15, 4.5), (0.115, 9.4)], 9, 'planks', repeat=1)
    p.box((0, -0.14, 8.55), (2.5, 0.12, 0.16), 'planks')
    p.box((0, -0.14, 7.75), (1.7, 0.1, 0.13), 'planks')
    for x in (-0.9, 0.9):
        p.beam((x, -0.14, 8.5), (0, -0.12, 7.95), 0.05)
    for x, z in ((-1.05, 8.63), (1.05, 8.63), (-0.7, 7.8), (0.7, 7.8), (0, 9.35)):
        p.turned([(0.05, 0), (0.065, 0.05), (0.04, 0.09), (0.055, 0.14)], 6, 'concrete', (x, -0.14 if x else 0, z), repeat=1)
    p.box((0.22, 0, 6.6), (0.42, 0.4, 0.75), 'steel')
    return p


def siren():
    p = Prop('siren')
    p.box((0, 0, 0.3), (1.5, 1.5, 0.6), 'concrete')
    for x, y in ((-0.35, -0.35), (0.35, -0.35), (0.35, 0.35), (-0.35, 0.35)):
        p.beam((x * 1.6, y * 1.6, 0.5), (x * 0.6, y * 0.6, 8.6), 0.1)
    for i in range(7):
        k = 1.6 - i * 0.14
        z = 0.8 + i * 1.12
        a, b = 0.35 * k, 0.35 * (k - 0.14)
        for s, t in (((-1, -1), (1, -1)), ((1, -1), (1, 1)), ((1, 1), (-1, 1)), ((-1, 1), (-1, -1))):
            p.beam((s[0] * a, s[1] * a, z), (t[0] * b, t[1] * b, z + 1.12), 0.05)
    p.box((0, -0.62, 1.7), (0.6, 0.3, 0.9), 'paint')
    p.box((0, 0, 8.75), (0.7, 0.7, 0.5), 'steel')
    for z in (0, 180, 90):
        turn = rot(z=z) @ rot(x=90)
        p.turned([(0.1, 0.2), (0.14, 0.55), (0.3, 1.0), (0.62, 1.45), (0.66, 1.46)], 14, 'paint', (0, 0, 9.35 if z != 90 else 8.7), turn, caps=False)
        p.turned([(0.6, 1.43), (0.27, 0.98), (0.02, 0.5)], 14, 'tar', (0, 0, 9.35 if z != 90 else 8.7), turn, shade=0.35, caps=False)
    p.box((0, 0, 9.35), (0.5, 0.5, 0.6), 'steel')
    p.glow((0, 0, 10.0), (0.3, 0.3, 0.42))
    return p


def crate():
    p = Prop('crate')
    s = 1.15
    p.box((0, 0, s / 2), (s * 0.94, s * 0.94, s * 0.94), 'planks')
    for x in (-1, 1):
        for y in (-1, 1):
            p.box((x * s * 0.46, y * s * 0.46, s / 2), (0.13, 0.13, s), 'steel')
        for z in (0.07, s - 0.07):
            p.box((x * s * 0.46, 0, z), (0.13, s, 0.13), 'steel')
            p.box((0, x * s * 0.46, z), (s, 0.13, 0.13), 'steel')
    for turn in (0, 90, 180, 270):
        m = rot(z=turn)
        for a in (45, -45):
            p.glow(m @ Vector((0, -s * 0.485, s / 2)), (0.13, 0.02, 0.8), m @ rot(y=a))
    for a in (45, -45):
        p.glow((0, 0, s * 0.985), (0.13, 0.8, 0.02), rot(z=a))
    return p


def fuel():
    """A jerry can, taken by driving over it."""
    p = Prop('fuel')
    p.box((0, 0, 0.42), (0.62, 0.3, 0.8), 'paint', fit=True)
    p.glow((0, 0, 0.42), (0.64, 0.2, 0.3))
    for x in (-0.18, 0, 0.18):
        p.beam((x, -0.02, 0.8), (x, -0.02, 0.96), 0.05)
    p.beam((-0.22, 0, 0.96), (0.22, 0, 0.96), 0.06)
    p.beam((0.2, 0, 0.8), (0.36, 0, 1.0), 0.1)
    return p


def barrier():
    p = Prop('barrier')
    half = [(0.34, 0), (0.34, 0.12), (0.14, 0.42), (0.1, 0.92)]
    ring = [Vector((0, -y, z)) for y, z in half] + [Vector((0, y, z)) for y, z in reversed(half)]
    long = Vector((3.2, 0, 0))
    for a, b in zip(ring, ring[1:]):
        p.panel(a - long / 2, long, b - a, 'concrete')
    for x, way in ((-1.6, 1), (1.6, -1)):
        pts = [q + Vector((x, 0, 0)) for q in ring][::way]
        cx, cy = CELLS['concrete']
        p.face(pts, [((cx + 0.5 + q.y) / 3, 1 - (cy + 0.95 - q.z * 0.6) / 3) for q in pts], WALLS, 0.8)
    for x in (-1.0, 1.0):
        p.beam((x, 0, 0.9), (x, 0.03, 1.02), 0.05)
    return p


def drum():
    """An oil drum with a fire in it, holes knocked into its side."""
    p = Prop('drum')
    barrel(p, (0, 0, 0))
    p.glow((0, 0, 0.86), (0.4, 0.4, 0.06))
    for i in range(6):
        a = i * math.pi / 3
        p.glow((0.305 * math.cos(a), 0.305 * math.sin(a), 0.2 + 0.24 * (i % 2)), (0.03, 0.09, 0.1), rot(z=math.degrees(a)))
    return p


def barrels():
    p = Prop('barrels')
    barrel(p, (-0.36, 0, 0))
    barrel(p, (0.36, 0.1, 0), cell='steel')
    barrel(p, (0.02, 0.05, 0.9), cell='paint')
    barrel(p, (1.0, -0.5, 0.31), rot(x=90, z=25), 'tin')
    return p


def tyres():
    p = Prop('tyres')
    for i, (x, y, n) in enumerate(((0, 0, 4), (0.95, 0.2, 2), (0.3, -0.9, 1))):
        for k in range(n):
            j = p.rng.uniform(-0.07, 0.07)
            p.turned([(0.24, 0.02), (0.42, 0), (0.48, 0.07), (0.48, 0.19), (0.42, 0.26), (0.24, 0.24), (0.2, 0.13), (0.24, 0.02)], 14, 'tar',
                     (x + j, y - j, k * 0.255), shade=0.6, repeat=3, caps=False)
    return p


def lamp():
    p = Prop('lamp')
    p.box((0, 0, 0.25), (0.5, 0.5, 0.5), 'concrete')
    p.turned([(0.13, 0.4), (0.09, 7.4)], 8, 'paint', repeat=1)
    p.beam((0, 0, 7.35), (0, -2.3, 7.95), 0.1)
    p.box((0, -2.55, 7.93), (0.34, 0.95, 0.18), 'steel', rot(x=-8))
    p.glow((0, -2.6, 7.82), (0.24, 0.7, 0.07), rot(x=-8))
    return p


def road_sign():
    p = Prop('road_sign')
    p.beam((0, 0.07, 0), (0, 0.07, 3.4), 0.09)
    p.picture((0, 0, 2.7), 1.7, 2.1, ROAD_SIGN, PRINTS, back=None)
    return p


def shack():
    p = Prop('shack')
    p.box((0, 0, 1.3), (5, 4, 2.6), 'tin')
    p.box((0, -0.2, 2.75), (5.8, 5.2, 0.12), 'tin', rot(x=6))
    p.box((-1.2, -2.02, 1.05), (1.0, 0.06, 2.1), 'tar', shade=0.22)
    p.panel(Vector((0.4, -2.03, 1.0)), Vector((1.4, 0, 0)), Vector((0, 0, 1.0)), 'panes', fit=True)
    p.box((3.1, 0.6, 1.0), (0.12, 2.6, 2.2), 'planks', rot(y=-14))
    p.turned([(0.12, 2.6), (0.12, 4.1)], 8, 'steel', (1.6, 1.0, 0), repeat=1)
    p.beam((-2.3, 1.7, 2.6), (-2.3, 1.7, 5.4), 0.06)  # an aerial
    for z in (4.6, 5.0, 5.3):
        p.beam((-2.9, 1.7, z), (-1.7, 1.7, z), 0.035)
    return p


def rock(name, wide, deep, high, cuts):
    """A block with pieces cut off, so that the light meets a few big faces."""
    import bmesh
    p = Prop(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2)
    for _ in range(cuts):
        n = Vector((p.rng.gauss(0, 1), p.rng.gauss(0, 1), p.rng.uniform(-0.1, 1.3))).normalized()
        got = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=n * p.rng.uniform(0.72, 1.0),
                                     plane_no=n, clear_outer=True)
        edges = [e for e in got['geom_cut'] if isinstance(e, bmesh.types.BMEdge)]
        if edges:
            bmesh.ops.contextual_create(bm, geom=edges)
    cx, cy = CELLS['tar']
    for f in bm.faces:
        pts = [Vector((v.co.x * wide / 2, v.co.y * deep / 2, (v.co.z + 1) * high / 2)) for v in f.verts]
        n = (pts[1] - pts[0]).cross(pts[2] - pts[0]).normalized()
        a = n.orthogonal().normalized()
        b = n.cross(a)
        us, vs = [q.dot(a) for q in pts], [q.dot(b) for q in pts]
        size = max(max(us) - min(us), max(vs) - min(vs), 0.1)
        k = 0.96 / max(size, 2.4)
        uvs = [((cx + 0.02 + (u - min(us)) * k) / 3, 1 - (cy + 0.02 + (v - min(vs)) * k) / 3) for u, v in zip(us, vs)]
        p.face(pts, uvs, WALLS, p.rng.uniform(0.95, 1.25))
    bm.free()
    return p


def material(name, image, clip=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    shader = nodes['Principled BSDF']
    shader.inputs['Roughness'].default_value = 1
    shader.inputs['Metallic'].default_value = 0
    if image:
        tex = nodes.new('ShaderNodeTexImage')
        tex.image = image
        links.new(tex.outputs['Color'], shader.inputs['Base Color'])
        if clip:
            cut = nodes.new('ShaderNodeMath')
            cut.operation = 'GREATER_THAN'
            cut.inputs[1].default_value = 0.5
            links.new(tex.outputs['Alpha'], cut.inputs[0])
            links.new(cut.outputs[0], shader.inputs['Alpha'])
    else:
        shader.inputs['Base Color'].default_value = (0.565, 1, 0.01, 1)
    m.use_backface_culling = True
    return m


def main():
    # emptied by hand and not by read_factory_settings(), which would also end the server of a Blender driven from outside
    for data in (bpy.data.objects, bpy.data.meshes, bpy.data.materials, bpy.data.images):
        for block in list(data):
            data.remove(block)
    walls, prints = (bpy.data.images.load(os.path.join(OUT, f)) for f in ('walls.webp', 'prints.webp'))
    materials = [material('walls', walls), material('prints', prints, True), material('neon', prints, True), material('glow', None)]
    props = [station(), motel(), motel_sign(), water_tower(), billboard(), *(poster(i) for i in range(6)), pole(), siren(), crate(), fuel(),
             barrier(), drum(), barrels(), tyres(), lamp(), road_sign(), shack(), rock('rock_a', 3.4, 2.6, 2.3, 16), rock('rock_b', 6.5, 4.6, 4.8, 22),
             rock('rock_c', 2.0, 1.7, 1.1, 14)]
    for p in props:
        p.build(materials)
        print(f'{p.name}: {len(p.faces)} faces')
    # the empty material slots go, so that a prop is as many meshes as it has materials
    for obj in bpy.context.scene.objects:
        bpy.context.view_layer.objects.active = obj
        used = {poly.material_index for poly in obj.data.polygons}
        for i in reversed(range(len(obj.data.materials))):
            if i not in used:
                obj.active_material_index = i
                bpy.ops.object.material_slot_remove()
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'props.glb'), export_format='GLB', export_image_format='WEBP', export_image_quality=84,
                              export_yup=True, export_apply=True, export_animations=False, export_vertex_color='ACTIVE')


main()
