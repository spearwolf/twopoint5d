"""What is built onto the body: a kit for meshes with weights, the horn and the eyes."""
import math

import bpy
import numpy as np
from mathutils import Vector

from blender_unicorn_rig import at, bind, write_groups


def lerp(a, b, t):
    return a + (b - a) * t


def spline(points, t):
    """Catmull-Rom through `points`, t from 0 to 1 by their number."""
    n = len(points)
    x = min(max(t, 0), 1) * (n - 1)
    i = min(n - 2, int(x))
    f = x - i
    p = [Vector(points[min(n - 1, max(0, i + k))]) for k in (-1, 0, 1, 2)]
    return 0.5 * (2 * p[1] + (p[2] - p[0]) * f + (2 * p[0] - 5 * p[1] + 4 * p[2] - p[3]) * f * f + (3 * p[1] - p[0] - 3 * p[2] + p[3]) * f**3)


class Kit:
    """A mesh in the making: `color` is metal, hair, skin and the width of the ink."""

    def __init__(self):
        self.co, self.faces, self.uvs, self.colors, self.weights = [], [], [], [], []
        self.color, self.weight = (0, 0, 0, 1), {}

    def vertex(self, co, weight=None, color=None):
        self.co.append(Vector(co))
        self.colors.append(color or self.color)
        self.weights.append(weight if weight is not None else self.weight)
        return len(self.co) - 1

    def face(self, indices, uvs):
        self.faces.append(tuple(indices))
        self.uvs.append(uvs)

    def grid(self, rows, uv, closed=False, flip=False):
        """Quads between rows of vertices; `uv(i, j)` for row i and column j."""
        for i in range(len(rows) - 1):
            a, b = rows[i], rows[i + 1]
            count = len(a) if closed else len(a) - 1
            for j in range(count):
                k = (j + 1) % len(a)
                quad = [(a[j], uv(i, j)), (a[k], uv(i, j + 1)), (b[k], uv(i + 1, j + 1)), (b[j], uv(i + 1, j))]
                if flip:
                    quad.reverse()
                # a row that has shrunk to a point
                seen, kept = set(), []
                for v, t in quad:
                    if v not in seen:
                        seen.add(v)
                        kept.append((v, t))
                if len(kept) > 2:
                    self.face([v for v, _ in kept], [t for _, t in kept])

    def tube(self, points, radius, sides, uv, up=Vector((0, 0, 1)), caps=True, weight=None, squash=1.0, closed=False):
        """
        A tube along points. `radius` is a number or a function of the share of the way, `uv(share, around)` likewise,
        `squash` flattens it across `up`.
        """
        rows, n = [], len(points)
        for i, p in enumerate(points):
            before, after = (points[i - 1], points[(i + 1) % n]) if closed else (points[max(0, i - 1)], points[min(n - 1, i + 1)])
            way = (after - before).normalized()
            side = way.cross(up)
            side = side.normalized() if side.length > 1e-6 else way.orthogonal().normalized()
            top = side.cross(way)
            t = i / (n if closed else n - 1)
            r = radius(t) if callable(radius) else radius
            w = weight(t) if callable(weight) else weight
            rows.append([self.vertex(p + (side * math.cos(a) + top * math.sin(a) * squash) * r, w) for a in (2 * math.pi * k / sides for k in range(sides))])
        if closed:
            rows.append(rows[0])
        steps = len(rows) - 1
        self.grid(rows, lambda i, j: uv(i / steps, j / sides), closed=True, flip=True)
        if caps and not closed:
            self.face(rows[0], [uv(0, 0)] * sides)
            self.face(rows[-1][::-1], [uv(1, 0)] * sides)

    def ball(self, center, radius, uv, rings=5, sides=8, weight=None, scale=(1, 1, 1)):
        rows = []
        for i in range(rings + 1):
            a = math.pi * i / rings
            if i in (0, rings):
                v = self.vertex(center + Vector((0, 0, math.cos(a) * radius * scale[2])), weight)
                rows.append([v] * sides)
            else:
                rows.append([
                    self.vertex(center + Vector((math.sin(a) * math.cos(b) * scale[0], math.sin(a) * math.sin(b) * scale[1], math.cos(a) * scale[2])) * radius, weight)
                    for b in (2 * math.pi * k / sides for k in range(sides))
                ])
        self.grid(rows, lambda i, j: uv, closed=True, flip=True)

    def object(self, name, material, rig):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.co, [], self.faces)
        uv = mesh.uv_layers.new(name='uv')
        uv.data.foreach_set('uv', [x for face in self.uvs for pair in face for x in pair])
        paint(mesh, self.colors)
        mesh.materials.append(material)
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        names = sorted({b for w in self.weights for b in w})
        table = np.zeros((len(self.co), max(5, len(names))))
        for i, w in enumerate(self.weights):
            for b, share in w.items():
                table[i, names.index(b)] = share
        write_groups(obj, names, table)
        for p in mesh.polygons:
            p.use_smooth = True
        bind(obj, rig)
        return obj


def paint(mesh, colors):
    layer = mesh.color_attributes.new('regions', 'FLOAT_COLOR', 'POINT')
    layer.data.foreach_set('color', np.asarray(colors, np.float32).ravel())
    mesh.color_attributes.active_color = layer
    mesh.color_attributes.render_color_index = 0


# the foot of the horn on the forehead, in metres, and where it points
HORN = (at(0, 1.287, 1.985), Vector((0, -0.66, 0.75)).normalized())
HORN_LENGTH, HORN_RADIUS, COILS = 0.60, 0.040, 7.0


def horn(kit):
    """A spiral of one ridge, wound closer to the tip."""
    foot, axis = HORN
    side = Vector((1, 0, 0))
    front = axis.cross(side)
    rings, sides = 84, 14
    kit.color, kit.weight = (1, 0, 0, 0.8), {'head': 1}
    rows, turns = [], []
    for i in range(rings + 1):
        t = i / rings
        coil = COILS * (t**0.86)
        turns.append(coil)
        if i == rings:
            rows.append([kit.vertex(foot + axis * HORN_LENGTH)] * sides)
            break
        row = []
        for j in range(sides):
            a = 2 * math.pi * j / sides
            phase = (coil + j / sides) % 1.0
            # the ridge swells over a coil and falls into the groove
            swell = math.sin(math.pi * phase) ** 0.7
            r = HORN_RADIUS * (1 - t) ** 0.9 * (0.84 + 0.24 * swell) + 0.0012
            row.append(kit.vertex(foot + axis * (t * HORN_LENGTH - 0.03) + (side * math.cos(a) + front * math.sin(a)) * r))
        rows.append(row)
    for i in range(rings):
        for j in range(sides):
            k = (j + 1) % sides
            quad = [(rows[i][j], i, j), (rows[i][k], i, j + 1), (rows[i + 1][k], i + 1, j + 1), (rows[i + 1][j], i + 1, j)]
            if rows[i + 1][k] == rows[i + 1][j]:
                quad = quad[:3]
            base = math.floor(turns[i] + (j + 0.5) / sides + 0.01)
            uvs = [((0.004 + 0.49 * r / rings), 0.004 + 0.112 * min(1, max(0, turns[r] + c / sides - base))) for _, r, c in quad]
            kit.face([v for v, _, _ in quad], uvs)


# the middle of the left eye, the way from its back corner to the front one is tilted down by this many degrees
EYE_WIDTH, EYE_HEIGHT, EYE_TILT = 0.062, 0.043, -20


def eye_center(tree):
    """Where the left eye sits on the body."""
    hit, normal, _, _ = tree.ray_cast(at(0.6, 1.268, 1.918), Vector((-1, 0, 0)))
    return hit, normal


def eyes(kit, tree):
    """
    Both eyes as shells on the coat, with the picture eye.webp, and their lashes as solid strokes of ink. The bones
    `eye_l` and `eye_r` squash the shells flat along their y, `lid_l` and `lid_r` bring the upper lashes down.
    """
    middle, out = eye_center(tree)
    out = (out + Vector((0.5, -0.12, 0.10))).normalized()
    tilt = math.radians(EYE_TILT)
    # across runs to the front corner, over to the brow
    across = Vector((0, -math.cos(tilt), math.sin(tilt)))
    across = (across - out * across.dot(out)).normalized()
    over = across.cross(out).normalized()
    if over.z < 0:
        over.negate()
    upper = lambda s: EYE_HEIGHT * 0.88 * max(0, 1 - abs(s * 0.96 + 0.05) ** 2.3) ** 0.62 * (1.0 + 0.10 * s)
    lower = lambda s: -EYE_HEIGHT * 0.80 * max(0, 1 - abs(s) ** 2.2) ** 0.75

    def on_skin(u, v, lift):
        p = middle + across * u + over * v
        hit = tree.ray_cast(p + out * 0.12, -out)[0]
        # beside the head, where nothing is hit
        return (hit if hit else p) + out * lift

    for side, bone in ((1, 'eye_l'), (-1, 'eye_r')):
        kit.weight = {bone: 1}
        put = lambda p: kit.vertex(Vector((p.x * side, p.y, p.z)))
        kit.color = (0, 0, 0, 0)
        columns, lines = 18, 10
        rows, places = [], []
        for i in range(lines + 1):
            row, place = [], []
            for j in range(columns + 1):
                s = -1 + 2 * j / columns
                a, b = lower(s), upper(s)
                v = lerp(a, b, i / lines)
                bulge = max(0, 1 - s * s) * max(0, 1 - (2 * i / lines - 1) ** 2)
                row.append(put(on_skin(s * EYE_WIDTH, v, 0.0022 + 0.006 * bulge)))
                place.append((0.5 + s * 0.5 * 0.96, 0.5 + v / (EYE_HEIGHT * 1.15) * 0.5))
            rows.append(row)
            places.append(place)
        kit.grid(rows, lambda i, j: (places[i][j][0], places[i][j][1] * 0.875 + 0.125), flip=side > 0)

        kit.color = (0, 0, 0, 0)
        ink = (0.03, 0.04)

        def stroke(way, width, lift, thick, count=16):
            """A flat brush stroke along way(t), (u, v) on the eye, `width(t)` wide."""
            top_rows = []
            for i in range(count + 1):
                t = i / count
                u, v = way(t)
                u2, v2 = way(min(1, t + 0.02))
                u1, v1 = way(max(0, t - 0.02))
                d = Vector((u2 - u1, v2 - v1)).normalized()
                w = max(0.0004, width(t)) / 2
                left, right = (u - d.y * w, v + d.x * w), (u + d.y * w, v - d.x * w)
                h = lift(t) if callable(lift) else lift
                top_rows.append([put(on_skin(*left, h)), put(on_skin(u, v, h + thick)), put(on_skin(*right, h)), put(on_skin(u, v, h - thick * 0.6))])
            kit.grid(top_rows, lambda i, j: ink, closed=True, flip=side < 0)

        # from the front corner over the eye and out behind it in a flick
        lid = lambda t: ((lerp(1.04, -1.0, t) * EYE_WIDTH), upper(min(0.999, max(-0.999, lerp(1.0, -1.0, t)))) + 0.002) if t < 0.88 else (
            lerp(-0.795, -1.38, (t - 0.88) / 0.12) * EYE_WIDTH, lerp(upper(-0.795) + 0.002, 0.021, (t - 0.88) / 0.12))
        kit.weight = {bone.replace('eye', 'lid'): 1}
        stroke(lid, lambda t: 0.0035 + 0.0115 * math.sin(math.pi * min(1, t**1.35)) ** 0.8, 0.007, 0.0035, 30)
        for s, length, turned, w in ((-0.86, 0.030, 158, 0.0075), (-0.62, 0.032, 136, 0.0075), (-0.34, 0.027, 116, 0.006), (-0.04, 0.020, 100, 0.005)):
            start = (s * EYE_WIDTH, upper(s) + 0.002)
            a = math.radians(turned)
            bend = lambda t, a=a, start=start, length=length: (
                start[0] + math.cos(a - 0.35 * t) * length * t, start[1] + math.sin(a - 0.35 * t) * length * t)
            stroke(bend, lambda t, w=w: w * (1 - t) ** 0.8, lambda t: 0.007 + 0.010 * t, 0.002, 6)
        kit.weight = {bone: 1}
        stroke(lambda t: (lerp(0.98, -0.98, t) * EYE_WIDTH, lower(lerp(0.98, -0.98, t)) - 0.0012), lambda t: 0.0012 + 0.0032 * t**2 * (1 - t) ** 0.4 * 2, 0.0045, 0.0012, 18)
    return middle, across, over, out
