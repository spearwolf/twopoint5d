"""Runs inside Blender: builds what people left standing on the plain of long-shadows and exports it as one
`.glb`: `car`, `pylon`, `tower`, `billboard`, `windpump`, `windwheel`, `fence`, `tree_a`, `tree_b`, `tree_c`, `rock_a`, `rock_b`.

    blender -b --factory-startup --python blender_structures.py -- <dir>

Reads `<dir>/poster.webp`, whose clear pixels are torn away, and the raw model `<dir>/car.glb` with its picture
`<dir>/car.webp`; writes `<dir>/out/structures.glb`.

The demo is about shadows, so every hole that light falls through is geometry: a lattice is made of single
struts, and the poster of small squares that are left out where its paper is gone. Materials are bare names
(`steel`, `sheet`, `bark`, `rock`), which the page dresses in ink, but for `poster` and `car`, which carry their pictures; the vertex colour holds how light a part is.

Units are metres, the foot of every object lies at the origin on z = 0, Blender's z up becomes glTF's y up, and what
faces -y here faces +z there.
"""

import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

REQUIRED = (5, 3)
if bpy.app.version[:2] != REQUIRED:
    sys.exit(f'Blender {REQUIRED} expected, this is {bpy.app.version_string}')

OUT = sys.argv[sys.argv.index('--') + 1]
UP = Vector((0, 0, 1))
MATERIALS = ('steel', 'sheet', 'bark', 'rock', 'poster')
STEEL, SHEET, BARK, ROCK, POSTER = range(5)


def lerp(a, b, t):
    return a + (b - a) * t


class Build:
    """A mesh in the making: corners with a place on their texture, in metres, and a lightness."""

    def __init__(self, name, seed=1):
        self.name = name
        self.rng = random.Random(seed)
        self.co, self.uv, self.tone, self.faces, self.slots, self.smooth = [], [], [], [], [], []

    def face(self, points, uvs, tone=0.5, slot=STEEL, smooth=False):
        first = len(self.co)
        tones = tone if isinstance(tone, (list, tuple)) else [tone] * len(points)
        self.co += [tuple(p) for p in points]
        self.uv += uvs
        self.tone += tones
        self.faces.append(tuple(range(first, first + len(points))))
        self.slots.append(slot)
        self.smooth.append(smooth)

    def tube(self, points, radii, sides=6, tone=0.5, slot=STEEL, cap=True, twist=0.0):
        """A tube through `points`, each with a radius of its own."""
        points = [Vector(p) for p in points]
        radii = radii if isinstance(radii, (list, tuple)) else [radii] * len(points)
        tones = tone if isinstance(tone, (list, tuple)) else [tone] * len(points)
        along = (points[1] - points[0]).normalized()
        side = along.cross(UP if abs(along.z) < 0.9 else Vector((1, 0, 0))).normalized()
        rings, v = [], 0.0
        for i, p in enumerate(points):
            ahead = points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]
            along = ahead.normalized()
            side = (side - along * side.dot(along)).normalized()
            up = along.cross(side)
            if i:
                v += (points[i] - points[i - 1]).length
            ring = []
            for k in range(sides + 1):
                a = math.tau * k / sides + twist
                n = side * math.cos(a) + up * math.sin(a)
                ring.append((p + n * radii[i], (k / sides * max(1, round(math.tau * radii[0] * 2)) / 2, v)))
            rings.append(ring)
        for i in range(len(rings) - 1):
            for k in range(sides):
                a, b, c, d = rings[i][k], rings[i][k + 1], rings[i + 1][k + 1], rings[i + 1][k]
                self.face([a[0], b[0], c[0], d[0]], [a[1], b[1], c[1], d[1]],
                          [tones[i], tones[i], tones[i + 1], tones[i + 1]], slot, sides > 4)
        if cap:
            for ring, flip in ((rings[0], True), (rings[-1], False)):
                p = [r[0] for r in ring[:-1]]
                self.face(p[::-1] if flip else p, [(q.x, q.y) for q in (p[::-1] if flip else p)],
                          tones[0] if flip else tones[-1], slot)

    def strut(self, a, b, width, tone=0.42):
        """An angle iron, or what is left of one from a distance: a square bar."""
        self.tube([a, b], width * 0.7071, 4, tone + self.rng.uniform(-0.08, 0.08), cap=False, twist=math.pi / 4)

    def box(self, middle, size, turn=None, tone=0.5, slot=STEEL):
        half = Vector(size) / 2
        m = Matrix.Translation(middle) @ (turn.to_4x4() if turn else Matrix())
        for axis in range(3):
            for sign in (-1, 1):
                u, w = (axis + 1) % 3, (axis + 2) % 3
                pts, uvs = [], []
                for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                    p = Vector((0, 0, 0))
                    p[axis], p[u], p[w] = sign * half[axis], a * half[u], b * half[w]
                    pts.append(m @ p)
                    uvs.append((p[u], p[w]))
                if sign < 0:
                    pts, uvs = pts[::-1], uvs[::-1]
                self.face(pts, uvs, tone, slot)

    def lattice(self, half_at, levels, leg, brace, tone=0.4, broken=0.0):
        """A tower of four legs: `half_at(z)` is half its width; every side of every level is crossed."""
        ring = lambda z: [Vector((sx * half_at(z), sy * half_at(z), z)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        for low, high in zip(levels, levels[1:]):
            a, b = ring(low), ring(high)
            for k in range(4):
                j = (k + 1) % 4
                self.strut(a[k], b[k], leg, tone - 0.06)
                self.strut(b[k], b[j], brace, tone)
                for p, q in ((a[k], b[j]), (a[j], b[k])):
                    if self.rng.random() < broken:
                        # torn off at its upper end, it hangs down from the lower one
                        self.strut(p, p + (q - p).normalized() * (q - p).length * 0.45 + Vector((0, 0, -0.5)), brace, tone)
                    else:
                        self.strut(p, q, brace, tone)

    def finish(self, floor=0.0):
        """The object; what reaches below the `floor` lies on it."""
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata([(x, y, max(floor, z)) for x, y, z in self.co], [], self.faces)
        for name in MATERIALS:
            mesh.materials.append(bpy.data.materials[name])
        mesh.polygons.foreach_set('material_index', self.slots)
        mesh.polygons.foreach_set('use_smooth', self.smooth)
        uv = mesh.uv_layers.new(name='UVMap')
        color = mesh.color_attributes.new('Color', 'BYTE_COLOR', 'CORNER')
        for loop in mesh.loops:
            uv.data[loop.index].uv = self.uv[loop.vertex_index]
            t = min(1, max(0, self.tone[loop.vertex_index]))
            color.data[loop.index].color = (t, t, t, 1)
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005)
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        used = sorted({p.material_index for p in mesh.polygons})
        remap = {old: new for new, old in enumerate(used)}
        indices = [remap[p.material_index] for p in mesh.polygons]
        for slot in reversed(range(len(MATERIALS))):
            if slot not in used:
                mesh.materials.pop(index=slot)
        mesh.polygons.foreach_set('material_index', indices)
        return obj


def hanging(rng, top, length, away):
    """The points of a torn cable that hangs down from `top` and curls at its end."""
    n = 9
    pts = []
    for i in range(n + 1):
        t = i / n
        swing = away * (t * t) + Vector((math.sin(t * 7 + top.x), math.cos(t * 5 + top.y), 0)) * 0.22 * t
        pts.append(top + swing + Vector((0, 0, -length * (t - 0.12 * t**4))))
    return pts


def pylon():
    b = Build('pylon', 11)
    waist, height = 17.0, 25.0
    half = lambda z: lerp(3.1, 0.85, (z / waist) ** 0.92) if z < waist else lerp(0.85, 0.42, (z - waist) / (height - waist))
    b.lattice(half, [0, 3.6, 6.8, 9.6, 12.0, 14.0, 15.6, waist, 18.4, 19.8, 21.2, 22.4, 23.6, height], 0.3, 0.13, broken=0.07)
    for z, reach, droop in ((18.4, 7.2, 1.5), (22.4, 5.0, 1.25)):
        h, top = half(z), half(z + 1.4)
        for sx in (-1, 1):
            tip = Vector((sx * reach, 0, z + 0.45))
            lows = [Vector((sx * h, sy * h, z)) for sy in (-1, 1)]
            highs = [Vector((sx * top, sy * top, z + 1.4)) for sy in (-1, 1)]
            for p in lows + highs:
                b.strut(p, tip, 0.15)
            steps = 5
            for i in range(steps):
                s, t = i / steps, (i + 1) / steps
                b.strut(lows[0].lerp(tip, t), lows[1].lerp(tip, t), 0.08)
                for lo, hi in zip(lows, highs):
                    b.strut(lo.lerp(tip, s), hi.lerp(tip, t), 0.08)
                    b.strut(hi.lerp(tip, t), lo.lerp(tip, t), 0.08)
                b.strut(lows[0].lerp(tip, s), lows[1].lerp(tip, t), 0.08)
            # the insulator: a string of bells
            end = tip + Vector((0, 0, -droop))
            beads = 11
            b.tube([tip.lerp(end, i / beads) for i in range(beads + 1)], [0.12 if i % 2 else 0.09 for i in range(beads + 1)], 6, 0.75)
    # what is left of the wires that tore: they hang from the arms
    for x, z, length in ((-7.2, 17.35, 9.5), (5.0, 21.6, 12.0), (-5.0, 21.6, 5.5)):
        for k in range(2):
            top = Vector((x, 0.03 * k, z))
            away = Vector((b.rng.uniform(-1.4, 1.4), b.rng.uniform(-1, 1), 0))
            b.tube(hanging(b.rng, top, length * (1 - 0.3 * k), away), 0.045, 4, 0.2)
    # rags the wind left in the lattice
    for k in range(5):
        z = b.rng.uniform(8, 21)
        x = b.rng.choice((-1, 1)) * half(z)
        w, l = b.rng.uniform(0.3, 0.8), b.rng.uniform(0.8, 2.6)
        for i in range(3):
            y0, y1 = lerp(w, 0.05, i / 3), lerp(w, 0.05, (i + 1) / 3)
            sway = lambda t: Vector((0.3 * t * t, 0.9 * t * t, 0))
            p = lambda y, t: Vector((x, y - w / 2, z - l * t)) + sway(t)
            quad = [p(0, i / 3), p(y0, i / 3), p(y1, (i + 1) / 3), p(0, (i + 1) / 3)]
            uv = [(q.y, q.z) for q in quad]
            b.face(quad, uv, 0.3)
            b.face(quad[::-1], uv[::-1], 0.3)
    b.strut((-0.42, 0, height), (0, 0, height + 1.5), 0.12)
    b.strut((0.42, 0, height), (0, 0, height + 1.5), 0.12)
    # a pylon that gives way leans as a whole; its feet stay on the ground
    lean = lambda x, y, z: (x + z * 0.13 + 0.0012 * z * z, y + z * 0.03, z)
    b.co = [lean(*p) for p in b.co]
    obj = b.finish()
    # where a wire is hung up, x, y and z of each in the axes of the glTF
    ends = [lean(x, 0, z) for x, z in ((-7.2, 17.35), (7.2, 17.35), (-5.0, 21.6), (5.0, 21.6))]
    obj['tips'] = [round(v, 3) for x, y, z in ends for v in (x, z, -y)]
    return obj


def tower():
    b = Build('tower', 5)
    legs, base, neck, foot, head = 6, 4.9, 3.7, 0.0, 15.0
    at = lambda k, z: Vector((math.cos(math.tau * k / legs + 0.3), math.sin(math.tau * k / legs + 0.3), 0)) * lerp(base, neck, z / head) + UP * z
    stages = (0, 4.6, 9.4, 14.0)
    for k in range(legs):
        b.tube([at(k, foot), at(k, head + 0.6)], [0.26, 0.2], 6, 0.36)
        for i, (low, high) in enumerate(zip(stages, stages[1:])):
            b.strut(at(k, high), at(k + 1, high), 0.18)
            for p, q in ((at(k, low + 0.3), at(k + 1, high)), (at(k + 1, low + 0.3), at(k, high))):
                if (k, i) not in ((1, 0), (4, 1)):
                    b.tube([p, q], 0.045, 4, 0.4)
    b.tube([(0, 0, 0), (0, 0, head - 1)], 0.42, 8, 0.45, SHEET)
    # the tank: rounded below, plates above, one of them stove in
    sides, r = 28, 4.6
    profile = [(0.42, head - 1.9), (2.2, head - 1.5), (3.6, head - 0.6), (r, head + 0.8)]
    profile += [(r, head + 0.8 + 1.7 * k) for k in range(1, 5)]
    eaves = profile[-1][1]
    profile += [(r + 0.35, eaves), (2.4, eaves + 1.3), (0.35, eaves + 2.1), (0.35, eaves + 2.5), (0.02, eaves + 2.6)]
    def shell(k, i):
        rad, z = profile[i]
        a = math.tau * k / sides
        dent = 0.0
        if 3 <= i <= 7:
            d = math.hypot(((a - 4.5 + math.pi) % math.tau - math.pi) * 2.2, (z - eaves + 3.4) / 2.2)
            dent = 1.15 * max(0, 1 - d * d)
        rad -= dent
        return Vector((rad * math.cos(a), rad * math.sin(a), z)), (a * r, z)
    for i in range(len(profile) - 1):
        for k in range(sides):
            c = [shell(k, i), shell(k + 1, i), shell(k + 1, i + 1), shell(k, i + 1)]
            b.face([p for p, _ in c], [q for _, q in c], 0.72 if i < 7 else 0.5, SHEET, 2 < i < 7 or i < 2)
    # the walkway around it
    z, inner, outer = head + 0.55, r + 0.02, r + 1.15
    for k in range(24):
        a, c = math.tau * k / 24, math.tau * (k + 1) / 24
        ring = lambda rad, ang, up=0.0: Vector((rad * math.cos(ang), rad * math.sin(ang), z + up))
        for up, order in ((0.05, 1), (-0.05, -1)):
            quad = [ring(inner, a, up), ring(outer, a, up), ring(outer, c, up), ring(inner, c, up)][::order]
            b.face(quad, [(q.x, q.y) for q in quad], 0.35)
        if k in (6, 7):
            continue  # the rail is gone here
        b.strut(ring(outer, a), ring(outer, a, 1.1), 0.07)
        for up in (0.55, 1.1):
            b.strut(ring(outer, a, up), ring(outer, c, up), 0.06)
    # the ladder up one leg, its foot torn away
    side = Vector((-math.sin(0.3), math.cos(0.3), 0)) * 0.24
    out = Vector((math.cos(0.3), math.sin(0.3), 0)) * 0.42
    for s in (-1, 1):
        b.strut(at(0, 3.2) + out + side * s, at(0, head + 1.6) + out * 2.6 + side * s, 0.06)
    for i in range(36):
        p = (at(0, 3.2) + out).lerp(at(0, head + 1.6) + out * 2.6, i / 35)
        b.strut(p - side, p + side, 0.04)
    b.co = [(x + z * 0.025, y - z * 0.045, z) for x, y, z in b.co]
    return b.finish()


def billboard():
    b = Build('billboard', 3)
    image = bpy.data.images.load(os.path.join(OUT, 'poster.webp'))
    iw, ih = image.size
    alpha = image.pixels[:][3::4]
    wide, low = 15.0, 4.2
    tall = wide * ih / iw
    top = low + tall
    posts = [-6.3, -2.1, 2.1, 6.3]
    for x in posts:
        b.tube([(x, 0.55, 0), (x, 0.42, top + 0.2)], [0.2, 0.17], 6, 0.35)
        b.strut((x, 2.6, 0), (x, 0.5, low + tall * 0.7), 0.16)
        b.strut((x, 1.6, low * 0.62), (x, 0.52, low * 0.62), 0.1)
    for i in range(5):
        z = low + tall * i / 4
        b.strut((-wide / 2 - 0.15, 0.26, z), (wide / 2 + 0.15, 0.26, z), 0.14)
    for i in range(11):
        x = lerp(-wide / 2, wide / 2, i / 10)
        b.strut((x, 0.14, low - 0.1), (x, 0.14, top + 0.1), 0.1)
    # the catwalk below it
    b.box((0, -0.55, low - 0.35), (wide, 0.9, 0.07), None, 0.35)
    for x in posts:
        b.strut((x, 0.4, low - 1.1), (x, -0.95, low - 0.4), 0.09)
    # the lamps that lit it
    for x in (-5, 0, 5):
        b.strut((x, -0.9, low - 0.35), (x + 0.1, -1.9, low + 0.25), 0.07)
        b.box((x + 0.1, -1.95, low + 0.3), (0.7, 0.35, 0.22), Matrix.Rotation(0.6, 3, 'X'), 0.3)
    nx, ny = 72, round(72 * ih / iw)
    curl = lambda u, v: 0.02 * math.sin(u * 9) + 0.35 * max(0, u - 0.8) * max(0, 0.6 - v) * 4
    for j in range(ny):
        for i in range(nx):
            u, v = i / nx, j / ny
            # a square with any paper in it stays: the alpha of the poster cuts its edge
            looks = [(int((u + a / nx) * iw), int((v + c / ny) * ih)) for a, c in ((0.1, 0.1), (0.9, 0.1), (0.5, 0.5), (0.9, 0.9), (0.1, 0.9))]
            if sum(alpha[py * iw + px] > 0.5 for px, py in looks) < 2:
                continue
            quad, uvs = [], []
            for a, c in ((0, 0), (1, 0), (1, 1), (0, 1)):
                uu, vv = (i + a) / nx, (j + c) / ny
                quad.append((lerp(-wide / 2, wide / 2, uu), -curl(uu, vv), low + tall * vv))
                uvs.append((uu, vv))
            b.face(quad, uvs, 0.8, POSTER, smooth=True)
            b.face([(x, y + 0.12, z) for x, y, z in quad[::-1]], [(x / 2, z / 2) for x, _, z in quad[::-1]], 0.4, SHEET)
    b.co = [(x + z * 0.05, y + z * 0.04, z) for x, y, z in b.co]
    return b.finish()


def windpump():
    b = Build('windpump', 8)
    b.lattice(lambda z: lerp(1.3, 0.16, z / 9.4), [0, 2.0, 3.8, 5.4, 6.8, 8.0, 9.4], 0.13, 0.06, broken=0.05)
    b.tube([(0, 0, 0), (0, 0, 9.4)], 0.035, 4, 0.5)
    b.box((0, 0, 9.75), (0.34, 0.75, 0.4), None, 0.4)
    b.strut((0, 0.3, 9.8), (0, 2.8, 10.0), 0.07)
    vane = [(0, 2.0, 9.55), (0, 3.3, 9.3), (0, 3.15, 10.1), (0, 3.4, 10.75), (0, 2.0, 10.35)]
    for order in (1, -1):
        pts = [(x + 0.01 * order, y, z) for x, y, z in vane][::order]
        b.face(pts, [(p[1], p[2]) for p in pts], 0.75, SHEET)
    return b.finish()


def windwheel():
    """The wheel of the pump, about its own hub at the origin, facing -y: the page turns it."""
    b = Build('windwheel', 21)
    n, r = 16, 2.05
    b.tube([(0, -0.18, 0), (0, 0.18, 0)], 0.17, 8, 0.4)
    ring = lambda rad, a, y=0.0: Vector((math.cos(a) * rad, y, math.sin(a) * rad))
    for k in range(n):
        a, c = math.tau * k / n, math.tau * (k + 1) / n
        b.strut(ring(1.72, a), ring(1.72, c), 0.045)
        if k % 2 == 0:
            b.strut(ring(0.1, a), ring(1.75, a), 0.05)
        if k in (2, 3, 8, 11):
            continue  # torn off by some storm
        mid, bent = (a + c) / 2, 0.5 if k == 9 else 0
        quad = [ring(0.75, mid - 0.13, -0.08), ring(r - bent, mid - 0.15, -0.16), ring(r - bent, mid + 0.15, 0.16), ring(0.75, mid + 0.13, 0.08)]
        uv = [(q.x, q.z) for q in quad]
        b.face(quad, uv, 0.7, SHEET)
        b.face(quad[::-1], uv[::-1], 0.55, SHEET)
    return b.finish(-3)


def fence():
    """Twelve metres of it along x: posts that no longer agree which way is up, and three wires."""
    b = Build('fence', 31)
    tops = []
    for i in range(6):
        x = -5 + 2 * i
        h, lean, way = b.rng.uniform(1.15, 1.45), b.rng.uniform(0, 0.28), b.rng.uniform(0, math.tau)
        top = Vector((x + math.cos(way) * lean, math.sin(way) * lean, h))
        b.tube([(x, 0, 0), Vector((x, 0, 0)).lerp(top, 0.55) + Vector((0.02, 0.01, 0)), top], [0.075, 0.065, 0.05], 6, 0.45, BARK)
        tops.append((Vector((x, 0, 0)), top))
    for wire, t in enumerate((0.42, 0.68, 0.92)):
        for i, ((f0, t0), (f1, t1)) in enumerate(zip(tops, tops[1:])):
            p, q = f0.lerp(t0, t), f1.lerp(t1, t)
            if (wire, i) == (2, 2):
                b.tube([p, p + Vector((0.5, 0.2, -0.5)), p + Vector((0.7, 0.4, -1.05))], 0.014, 4, 0.3)
                continue
            b.tube([p, p.lerp(q, 0.5) - UP * b.rng.uniform(0.03, 0.12), q], 0.014, 4, 0.3)
    return b.finish()


def tree(name, seed, height, spread, depth):
    """Dead wood: every branch forks into two or three thinner ones, each off at an angle, none with a leaf."""
    b = Build(name, seed)
    rng = b.rng
    def grow(start, heading, length, radius, level):
        n = 5 if level == 0 else 4
        pts, radii, p, d = [start], [radius * (1.55 if level == 0 else 1)], start.copy(), heading.copy()
        for i in range(n):
            wobble = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 0.6))) * (0.2 + 0.06 * level)
            d = (d + wobble + UP * (0.05 if level else 0.1)).normalized()
            p = p + d * length / n
            pts.append(p.copy())
            radii.append(max(0.012, radius * lerp(1, 0.6, (i + 1) / n)))
        tip = level >= depth
        if tip:
            radii[-1] = 0.006
        b.tube(pts, radii, 8 if level == 0 else 6 if level == 1 else 4, 0.5 - 0.04 * level, BARK, cap=level == 0)
        if tip:
            return
        for k in range(3 if level == 0 or rng.random() < 0.42 else 2):
            at = len(pts) - 1 if k < 2 else rng.randint(2, len(pts) - 2)
            away = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0.1, 0.5)))
            away = (away - d * away.dot(d)).normalized()
            grow(pts[at], (d + away * rng.uniform(0.55, 1.05) * spread).normalized(), length * rng.uniform(0.6, 0.92), radii[at] * rng.uniform(0.7, 0.88), level + 1)
    grow(Vector((0, 0, 0)), Vector((rng.gauss(0, 0.12), rng.gauss(0, 0.12), 1)).normalized(), height * 0.36, height * 0.034, 0)
    # the roots that still hold it
    for k in range(5):
        a = math.tau * k / 5 + rng.uniform(-0.4, 0.4)
        r = height * 0.034
        out = Vector((math.cos(a), math.sin(a), 0))
        b.tube([out * r * 0.4 + UP * r * 2.6, out * r * 1.7 + UP * r * 0.9, out * r * 4.2 + UP * 0.01], [r * 0.8, r * 0.5, r * 0.08], 5, 0.42, BARK, cap=False)
    return b.finish()


def rock(name, seed, size):
    """Cut, not sculpted: a block, and planes that slice pieces off it, so that ink meets a few big faces."""
    rng = random.Random(seed)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2)
    for _ in range(17):
        n = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0.35, 0.8))).normalized()
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        cut = bmesh.ops.bisect_plane(bm, geom=geom, plane_co=n * rng.uniform(0.72, 1.02), plane_no=n, clear_outer=True)
        edges = [e for e in cut['geom_cut'] if isinstance(e, bmesh.types.BMEdge)]
        if edges:
            bmesh.ops.edgeloop_fill(bm, edges=edges)
    bmesh.ops.transform(bm, matrix=Matrix.Diagonal((*size, 1)), verts=bm.verts)
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=0.035 * size[0], segments=1, affect='EDGES', profile=0.5)
    low = -size[2] * 0.35
    geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0, 0, low), plane_no=(0, 0, -1), clear_outer=True)
    bm.normal_update()
    b = Build(name, seed)
    for f in bm.faces:
        n = f.normal
        u = n.cross(UP if abs(n.z) < 0.9 else Vector((1, 0, 0))).normalized()
        w = n.cross(u)
        pts = [v.co - Vector((0, 0, low)) for v in f.verts]
        b.face(pts, [(p.dot(u) * 0.6, p.dot(w) * 0.6) for p in pts], 0.55, ROCK)
    bm.free()
    return b.finish()


def car():
    """The wreck, 4.3 m long along x, its flat tyres on the ground."""
    bpy.ops.import_scene.gltf(filepath=os.path.join(OUT, 'car.glb'))
    obj = next(o for o in bpy.context.selected_objects if o.type == 'MESH')
    obj.parent = None
    mesh = obj.data
    mesh.transform(obj.matrix_world)
    obj.matrix_world = Matrix()
    low, high = (Vector(f(v.co[i] for v in mesh.vertices) for i in range(3)) for f in (min, max))
    size = 4.3 / (high.x - low.x)
    mesh.transform(Matrix.Scale(size, 4) @ Matrix.Translation((-(low.x + high.x) / 2, -(low.y + high.y) / 2, -low.z)))
    obj.name = mesh.name = 'car'
    mesh.materials.clear()
    mesh.materials.append(bpy.data.materials['car'])
    return obj


def pictured(name):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    tree = material.node_tree
    picture = tree.nodes.new('ShaderNodeTexImage')
    picture.image = bpy.data.images.load(os.path.join(OUT, f'{name}.webp'))
    shader = next(n for n in tree.nodes if n.type == 'BSDF_PRINCIPLED')
    tree.links.new(picture.outputs['Color'], shader.inputs['Base Color'])
    if name == 'poster':
        tree.links.new(picture.outputs['Alpha'], shader.inputs['Alpha'])


def main():
    bpy.data.batch_remove([*bpy.data.objects, *bpy.data.meshes, *bpy.data.materials, *bpy.data.images])
    for name in MATERIALS:
        if name == 'poster':
            pictured(name)
        else:
            bpy.data.materials.new(name)
    pictured('car')
    for material in bpy.data.materials:
        material.use_backface_culling = True
    built = [
        car(),
        pylon(), tower(), billboard(), windpump(), windwheel(), fence(),
        tree('tree_a', 4, 11.0, 1.0, 5), tree('tree_b', 17, 8.0, 1.15, 5), tree('tree_c', 29, 4.2, 1.3, 4),
        rock('rock_a', 2, (1.25, 0.9, 0.75)), rock('rock_b', 9, (0.7, 0.85, 0.45)),
    ]
    for obj in built:
        print(obj.name, len(obj.data.vertices), 'vertices', sum(len(p.vertices) - 2 for p in obj.data.polygons), 'triangles')
    os.makedirs(os.path.join(OUT, 'out'), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT, 'out', 'structures.glb'), export_format='GLB', export_yup=True, export_apply=True,
        export_materials='EXPORT', export_image_format='AUTO', export_vertex_color='ACTIVE', export_extras=True, export_animations=False,
        export_all_vertex_colors=False)


main()
