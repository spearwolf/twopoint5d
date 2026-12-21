"""Runs inside Blender: builds the four strange tree species of gale-wood and exports them as one `.glb`:

- `tree_corkscrew`: a trunk that winds one and a half turns of a helix, a crown of flat discs stacked
  on its leader, ochre and orange;
- `tree_lantern`: a short bulbous trunk, long branches that arch up and hang down, rose leaves hanging
  from them like curtains, and pods under them like closed eyes;
- `tree_knot`: a trunk that splits and joins again, leaving a hole to look through, and a crown of
  round, offset puffs, orange-red;
- `fir_spire`: a fir whose boughs climb in a spiral, each turn from long to short, the tips curled up.

    blender -b --factory-startup --python blender_trees.py -- <dir>

Reads `<dir>/bark.webp` and `<dir>/leaves.webp`, painted by `paint.mjs`, and writes `<dir>/trees.glb`.

The bark texture holds one strip per species, closed left to right and top to bottom: a trunk maps one
turn around onto the u range of its strip, and is cut into rings whose v runs from 0 to 1, so that the
bark repeats up the trunk without a sampler ever wrapping into the next strip. The leaf cards are flat
quads, or strips along a rib for the fir, cut out by the alpha test. Their normals are turned partly
towards the outside of the body they belong to — a disc, a puff, a curtain, the cone of the fir — so a
crown takes the light as one body, with the cards still readable in it. The vertex colours carry what
belongs to the tree as a whole: darker hearts and undersides, the tint of each disc, puff or bough, and the
ambient occlusion `Tree.occlude()` casts by rays.

Units are metres, the foot of each tree at its origin, Blender's z up becomes glTF's y up.
"""

import math
import os
import random
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree

OUT = sys.argv[sys.argv.index('--') + 1]
UP = Vector((0, 0, 1))
GOLDEN = math.pi * (3 - math.sqrt(5))

# the materials, in the order of their slots
BARK, LEAVES, PODS = range(3)

# the bark strips are 256 of 1024 pixels wide; a pixel and a half stays clear of each side, or the
# linear filter mixes the neighbouring strip into the seam
BARK_INSET = 1.5 / 1024
# the cards of leaves.webp are 512 of 2048 pixels; their edges are clear, so a small inset suffices
CARD_INSET = 3 / 2048
POD_CELL = (3, 1)

# Ambient occlusion is cast by rays over the tree's own triangles and the ground, not baked by Cycles: it needs
# no GPU, and the directions are fixed, so `trees.glb` stays the same byte for byte on every machine.
OCCLUSION_RAYS = 32
OCCLUSION_REACH = 3.0
OCCLUSION_STRENGTH = 0.6


def lerp(a, b, t):
    return a + (b - a) * t


def smoothstep(a, b, x):
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def blend(a, b, t):
    return tuple(lerp(x, y, t) for x, y in zip(a, b))


def scale(color, k):
    return tuple(min(1, c * k) for c in color)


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


def at_height(way, z):
    """The t at which a way that rises all along reaches the height `z`."""
    lo, hi = 0.0, 1.0
    for _ in range(40):
        mid = (lo + hi) / 2
        if way(mid).z < z:
            lo = mid
        else:
            hi = mid
    return (lo + hi) / 2


def turned(v, axis, angle):
    return Quaternion(axis, angle) @ v


def hemisphere():
    """`OCCLUSION_RAYS` directions on the hemisphere about +z, a Fibonacci spiral from its pole to its rim."""
    out = []
    for k in range(OCCLUSION_RAYS):
        z = 1 - (k + 0.5) / OCCLUSION_RAYS
        r = math.sqrt(1 - z * z)
        out.append(Vector((r * math.cos(k * GOLDEN), r * math.sin(k * GOLDEN), z)))
    return out


HEMISPHERE = hemisphere()


class Tree:
    """The vertices and triangles of one tree, each vertex with its uv, its normal and its colour."""

    def __init__(self, name, seed, strip):
        self.name = name
        self.strip = strip
        self.rng = random.Random(seed)
        self.co, self.uv, self.normal, self.color = [], [], [], []
        self.tris, self.slots = [], []

    def vertex(self, co, uv, normal, color):
        self.co.append((co.x, co.y, max(co.z, 0)))  # nothing reaches into the ground
        self.uv.append((uv[0], 1 - uv[1]))  # given from above, Blender counts v from below
        self.normal.append(normal.normalized())
        self.color.append((*color, 1))
        return len(self.co) - 1

    def tri(self, a, b, c, slot):
        self.tris.append((a, b, c))
        self.slots.append(slot)

    # --- bark ---------------------------------------------------------------------------------------

    def tube(self, way, radius, rings, around, tint, reach=None, t0=0.0, t1=1.0, rough=0.05, shade=None):
        """A tube along `way(t)` of radius `radius(t)`, t from `t0` to `t1`, `rings` rings of `around` points. One
        turn maps onto the strip of the species; v climbs one repeat per four circumferences of `reach` (by default
        the mean radius), and the tube is cut where a repeat ends, so each ring of rings spans v from 0 to 1.
        `shade(t, out)` darkens what lies in the shade of the tree itself."""
        rng = self.rng
        ts = [lerp(t0, t1, k / rings) for k in range(rings + 1)]
        if reach is None:
            reach = sum(radius(t) for t in ts) / len(ts)
        per_metre = 1 / (4 * 2 * math.pi * reach)
        # the length along the way, in repeats of the bark
        vs = [0.0]
        for a, b in zip(ts, ts[1:]):
            vs.append(vs[-1] + (way(b) - way(a)).length * per_metre)
        rows = []
        for k, (t, v) in enumerate(zip(ts, vs)):
            if k:
                lo, t_lo = rows[-1][1], rows[-1][0]
                m = math.floor(lo + 1e-9) + 1
                while m < v - 1e-6:
                    rows.append((lerp(t_lo, t, (m - lo) / (v - lo)), float(m)))
                    m += 1
            rows.append((t, v))

        # frames carried along the way without twisting, so a helix does not wring its bark
        frames = []
        side = None
        for t, _ in rows:
            along = (way(min(1, t + 0.004)) - way(max(0, t - 0.004))).normalized()
            if side is None:
                side = along.cross(Vector((0, 1, 0)) if abs(along.y) < 0.9 else Vector((1, 0, 0))).normalized()
            else:
                side = frames[-1][1].rotation_difference(along) @ side
                side = (side - along * side.dot(along)).normalized()
            frames.append((way(t), along, side, along.cross(side)))

        bumps = [[rng.uniform(1 - rough, 1 + rough) for _ in range(around)] for _ in rows]
        u0 = self.strip / 4 + BARK_INSET
        u1 = (self.strip + 1) / 4 - BARK_INSET
        cache = {}

        def ring(k, repeat):
            key = (k, repeat)
            if key not in cache:
                t, v = rows[k]
                at, along, side_, front = frames[k]
                r = radius(t)
                slope = (radius(min(1, t + 0.01)) - radius(max(0, t - 0.01))) / max(
                    1e-6, (way(min(1, t + 0.01)) - way(max(0, t - 0.01))).length
                )
                ids = []
                for j in range(around + 1):
                    a = 2 * math.pi * j / around
                    out = side_ * math.cos(a) + front * math.sin(a)
                    bump = bumps[k][j % around]
                    color = tint(t)
                    if shade:
                        color = scale(color, shade(t, out))
                    ids.append(self.vertex(at + out * r * bump, (lerp(u0, u1, j / around), 1 - (v - repeat)), out - along * slope, color))
                cache[key] = ids
            return cache[key]

        for k in range(len(rows) - 1):
            repeat = math.floor(min(rows[k][1], rows[k + 1][1]) + 1e-9)
            below, above = ring(k, repeat), ring(k + 1, repeat)
            for j in range(around):
                a, b, c, d = below[j], below[j + 1], above[j + 1], above[j]
                self.tri(a, b, c, BARK)
                self.tri(a, c, d, BARK)

    # --- leaves -------------------------------------------------------------------------------------

    def card(self, corner, right, down, cell, outside, round_, color, slot=LEAVES):
        """A quad showing the card `cell` (column, row) of leaves.webp, its top left at `corner`, the picture's x
        along `right`, its y along `down`; it faces `down × right`. Its normals turn by the share `round_` towards
        `outside(point)`."""
        col, row = cell
        u0, u1 = col / 4 + CARD_INSET, (col + 1) / 4 - CARD_INSET
        v0, v1 = row / 4 + CARD_INSET, (row + 1) / 4 - CARD_INSET
        front = down.cross(right).normalized()
        ids = []
        for p, uv in ((corner, (u0, v0)), (corner + right, (u1, v0)), (corner + down, (u0, v1)), (corner + right + down, (u1, v1))):
            ids.append(self.vertex(p, uv, self.lean(front, outside(p), round_), color))
        tl, tr, bl, br = ids
        self.tri(tl, bl, br, slot)
        self.tri(tl, br, tr, slot)

    def card_at(self, centre, front, size, roll, cell, outside, round_, color):
        """A square card of `size` around `centre`, facing `front`, turned by `roll` about it."""
        right = turned(front.orthogonal().normalized(), front, roll) * size
        down = right.cross(front.normalized())
        self.card(centre - right / 2 - down / 2, right, down, cell, outside, round_, color)

    @staticmethod
    def lean(front, outside, round_):
        normal = (front * (1 - round_) + outside * round_).normalized()
        if normal.dot(front) < 0.15:
            normal = (normal + front * (0.3 - normal.dot(front))).normalized()
        return normal

    def spray(self, points, sides, s0, s1, width, cell, outside, round_, colors, steps=3, fold=0.0):
        """A card bent along the rib `points` (with the direction across it, `sides`, at each), from the share `s0`
        of its length to `s1` in `steps` rows: the left edge of the picture at `s0`, the twig along the middle of
        the picture, its top edge to the side of `sides`. Its halves droop from the twig by the angle `fold`, so
        that from the side a bough has a body."""
        col, row = cell
        u0, u1 = col / 4 + CARD_INSET, (col + 1) / 4 - CARD_INSET
        v0, v1 = row / 4 + CARD_INSET, (row + 1) / 4 - CARD_INSET
        n = len(points) - 1
        rows = []
        for i in range(steps + 1):
            f = i / steps
            x = lerp(s0, s1, f) * n
            k = min(n - 1, int(x))
            g = x - k
            at = points[k].lerp(points[k + 1], g)
            side = sides[k].lerp(sides[k + 1], g).normalized()
            along = (points[k + 1] - points[k]).normalized()
            front = along.cross(side).normalized()
            color = colors[min(n, round(x))]
            u = lerp(u0, u1, f)
            row_ = []
            for y, v in ((1, v0), (0, (v0 + v1) / 2), (-1, v1)):
                p = at + side * (width / 2 * y * math.cos(fold)) - front * (width / 2 * abs(y) * math.sin(fold))
                row_.append(self.vertex(p, (u, v), self.lean(front, outside(p), round_), color))
            rows.append(row_)
        for a, b in zip(rows, rows[1:]):
            # a column of the picture runs from its top (a[0]) to its bottom (a[2]); the face looks along front
            for top in range(2):
                tl, bl, tr, br = a[top], a[top + 1], b[top], b[top + 1]
                self.tri(tl, bl, br, LEAVES)
                self.tri(tl, br, tr, LEAVES)

    # --- pods ---------------------------------------------------------------------------------------

    def pod(self, centre, length_way, face, length, radius, color):
        """A spindle body along `length_way`, its seam — the middle row of the pod's picture — towards `face`: its
        length runs along the picture's x, its turn along y, closed top to bottom."""
        col, row = POD_CELL
        u0, u1 = col / 4 + CARD_INSET, (col + 1) / 4 - CARD_INSET
        v0, v1 = row / 4 + CARD_INSET, (row + 1) / 4 - CARD_INSET
        along = length_way.normalized()
        # a = 0 lies opposite the seam, a = π on it, where the picture's middle row is
        side = (face - along * face.dot(along)).normalized() * -1
        front = along.cross(side)
        around = 8
        stations = (0, 0.08, 0.22, 0.38, 0.5, 0.62, 0.78, 0.92, 1)
        rows = []
        for s in stations:
            r = radius * max(0.06, math.sin(math.pi * s) ** 0.75)
            at = centre + along * (s - 0.5) * length
            ids = []
            for j in range(around + 1):
                a = 2 * math.pi * j / around
                out = side * math.cos(a) + front * math.sin(a)
                normal = out - along * (math.cos(math.pi * s) * 0.9)
                below = smoothstep(0.4, -0.8, out.z)
                ids.append(self.vertex(at + out * r, (lerp(u0, u1, s), lerp(v0, v1, j / around)), normal, scale(color, 1 - 0.28 * below)))
            rows.append(ids)
        for a_, b_ in zip(rows, rows[1:]):
            for j in range(around):
                self.tri(a_[j], a_[j + 1], b_[j + 1], PODS)
                self.tri(a_[j], b_[j + 1], b_[j], PODS)

    # --- occlusion ----------------------------------------------------------------------------------

    def occlude(self):
        """Darkens each vertex colour by the share of its rays that meet the tree or, going down, the ground within
        `OCCLUSION_REACH`: the inside of a crown and the foot of a trunk. The alpha stays."""
        bvh = BVHTree.FromPolygons(self.co, self.tris)
        for i, (co, normal) in enumerate(zip(self.co, self.normal)):
            origin = Vector(co) + normal * 0.01
            turn = UP.rotation_difference(normal)
            hits = 0
            for d in HEMISPHERE:
                direction = turn @ d
                if bvh.ray_cast(origin, direction, OCCLUSION_REACH)[0] is not None or (
                    direction.z < 0 and origin.z <= -direction.z * OCCLUSION_REACH
                ):
                    hits += 1
            k = 1 - OCCLUSION_STRENGTH * hits / OCCLUSION_RAYS
            r, g, b, a = self.color[i]
            self.color[i] = (r * k, g * k, b * k, a)

    # --- the object ---------------------------------------------------------------------------------

    def build(self, materials):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.co, [], self.tris)
        for material in materials:
            mesh.materials.append(material)
        mesh.polygons.foreach_set('material_index', self.slots)
        mesh.polygons.foreach_set('use_smooth', [True] * len(self.tris))
        index = [loop.vertex_index for loop in mesh.loops]
        uv = mesh.uv_layers.new(name='uv')
        uv.data.foreach_set('uv', [c for i in index for c in self.uv[i]])
        color = mesh.color_attributes.new(name='tint', type='BYTE_COLOR', domain='CORNER')
        color.data.foreach_set('color', [c for i in index for c in self.color[i]])
        mesh.color_attributes.active_color = color
        mesh.normals_split_custom_set([self.normal[i] for i in index])
        mesh.validate()
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        radius = max(math.hypot(*co) for co in self.co)
        height = max(co[2] for co in self.co)
        # a one-sided face whose normals look away from its winding would vanish from the front
        against = 0
        for (a, b, c), slot in zip(self.tris, self.slots):
            if slot == LEAVES:
                continue
            face = (Vector(self.co[b]) - Vector(self.co[a])).cross(Vector(self.co[c]) - Vector(self.co[a]))
            if face.dot(self.normal[a] + self.normal[b] + self.normal[c]) < 0:
                against += 1
        print(f'{self.name}: {len(self.tris)} triangles, {len(self.co)} vertices, {height:.2f} m high, reaches {radius:.2f} m, {against} wound against their normals')
        return obj


# --- tree_corkscrew ---------------------------------------------------------------------------------


def corkscrew():
    tree = Tree('tree_corkscrew', 101, 0)
    rng = tree.rng
    # one and a half turns of a helix from the foot to 5.4 m, then a slender leader that keeps winding slowly
    points = []
    for i in range(19):
        f = i / 18
        a = 0.5 + 3 * math.pi * f
        r = 0.82 * smoothstep(0, 0.28, f) * lerp(1, 0.5, smoothstep(0.75, 1, f))
        points.append((r * math.cos(a) - 0.0, r * math.sin(a), 5.4 * f))
    end = 0.5 + 3 * math.pi
    for i in range(1, 7):
        f = i / 6
        a = end + 1.2 * f
        r = lerp(0.41, 0.16, f)
        points.append((r * math.cos(a), r * math.sin(a), 5.4 + 3.0 * f))
    way = curve(points)
    split = 18 / 24

    def girth(t):
        r = lerp(0.47, 0.29, smoothstep(0, 0.07, t))
        r = lerp(r, 0.17, smoothstep(0.55, split, t))
        return lerp(r, 0.035, smoothstep(split, 1, t))

    def bark_tint(t):
        return blend((0.86, 0.8, 0.82), (1, 0.97, 0.92), smoothstep(0, 0.3, t))

    tree.tube(way, girth, 120, 12, bark_tint, reach=0.27, shade=lambda t, out: lerp(1, 0.82, smoothstep(split - 0.12, split, t)))

    # the discs, from wide at the bottom to small on top, each a little tilted and set off from the leader
    discs = ((4.6, 2.15), (5.42, 1.88), (6.2, 1.6), (6.92, 1.3), (7.58, 1.0), (8.18, 0.66))
    for n, (z, radius) in enumerate(discs):
        t = at_height(way, z)
        offset = Vector((math.cos(n * 2.4 + 1), math.sin(n * 2.4 + 1), 0)) * 0.18
        centre = way(t) + offset
        tilt = Matrix.Rotation(rng.uniform(0.05, 0.11), 3, Vector((math.cos(n * 1.7), math.sin(n * 1.7), 0)))
        up = tilt @ UP
        rank = n / (len(discs) - 1)
        mood = scale(blend((1, 0.8, 0.66), (1, 0.97, 0.86), rank), 1 - 0.1 * (n % 2))
        mood = blend(mood, (1, 0.78, 0.6), 0.35 * (n % 2))

        def outside(p, centre=centre, tilt=tilt):
            local = tilt.transposed() @ (p - centre)
            return (tilt @ Vector((local.x, local.y, local.z * 3 + 0.05))).normalized()

        def place(rho, phi, lift, face_tilt, size, color, down=False, tilt=tilt, centre=centre, radius=radius):
            out = Vector((math.cos(phi), math.sin(phi), 0))
            p = centre + tilt @ (out * rho + UP * lift)
            face = turned(UP * (-1 if down else 1), UP.cross(out), face_tilt * (-1 if down else 1))
            front = tilt @ face
            tree.card_at(p, front, size, rng.uniform(0, 2 * math.pi), (rng.randrange(4), 0), outside, 0.55, color)

        top = int(radius * radius * 7) + 3
        phi0 = rng.uniform(0, 2 * math.pi)
        for k in range(top):
            rho = radius * 0.8 * math.sqrt((k + 0.5) / top)
            edge = rho / radius
            place(rho, phi0 + k * GOLDEN, 0.13 * (1 - edge * edge) + rng.uniform(-0.02, 0.03),
                  0.45 * edge + rng.uniform(-0.12, 0.12), rng.uniform(0.72, 0.92),
                  scale(mood, rng.uniform(0.9, 1.0)))
        below = int(radius * radius * 3.5) + 2
        for k in range(below):
            rho = radius * 0.72 * math.sqrt((k + 0.5) / below)
            edge = rho / radius
            place(rho, phi0 + 1 + k * GOLDEN, -0.1 * (1 - edge * edge) - 0.06,
                  0.3 * edge, rng.uniform(0.72, 0.9), scale(mood, rng.uniform(0.52, 0.62)), down=True)
        # the rim, a band of cards standing up around the edge: from the side the disc has a body
        rim = int(2 * math.pi * radius / 0.4)
        for k in range(rim):
            phi = phi0 + 2 * math.pi * (k + rng.uniform(-0.3, 0.3)) / rim
            place(radius * rng.uniform(0.86, 0.95), phi, rng.uniform(-0.06, 0.02), math.radians(rng.uniform(62, 78)),
                  rng.uniform(0.6, 0.78), scale(mood, rng.uniform(0.74, 0.86)))
        for k in range(rim * 2 // 3):
            phi = phi0 + 2 * math.pi * (k + 0.5 + rng.uniform(-0.3, 0.3)) / (rim * 2 // 3)
            place(radius * rng.uniform(0.7, 0.8), phi, -0.13, math.radians(rng.uniform(115, 130)),
                  rng.uniform(0.58, 0.72), scale(mood, rng.uniform(0.6, 0.7)))
    return tree


# --- tree_lantern -----------------------------------------------------------------------------------


def lantern():
    tree = Tree('tree_lantern', 202, 1)
    rng = tree.rng
    top = 3.3
    way = curve([(0, 0, 0), (0.05, 0.01, 1.1), (0.03, 0.05, 2.2), (-0.03, 0.03, top)])

    def girth(t):
        z = t * top
        return 0.15 + 0.56 * math.exp(-(((z - 1.35) / 0.8) ** 2)) + 0.16 * math.exp(-((z / 0.25) ** 2))

    tree.tube(way, girth, 30, 14, lambda t: blend((0.82, 0.76, 0.82), (1, 0.98, 0.97), smoothstep(0, 0.25, t)),
              reach=0.4, rough=0.03)

    heart = Vector((0, 0, 4.2))
    count = 6
    start = rng.uniform(0, 2 * math.pi)
    # the arch of a branch in its plane: out from the trunk, up, over and down
    arch = ((0.0, -0.2), (0.28, 0.72), (0.82, 1.72), (1.58, 2.2), (2.3, 1.92), (2.72, 1.05), (2.86, 0.05), (2.8, -0.8))
    for i in range(count):
        azimuth = start + i * 2 * math.pi / count + rng.uniform(-0.25, 0.25)
        size = rng.uniform(0.82, 1.06)
        rise = rng.uniform(0.85, 1.08)
        out = Vector((math.cos(azimuth), math.sin(azimuth), 0))
        across = UP.cross(out)
        bend = rng.uniform(-0.25, 0.25)
        base = way(1)
        pts = [base + out * (x * size) + across * (bend * x * x / 3) + UP * (y * rise * (size if y > 0 else 1)) for x, y in arch]
        # a branch is no pipe: it wavers a little around its arch
        pts = [p + (Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1))) * 0.07 if k > 1 else Vector()) for k, p in enumerate(pts)]
        branch = curve(pts)
        tree.tube(branch, lambda t: lerp(0.1, 0.024, t ** 0.6), 24, 6,
                  lambda t: blend((0.85, 0.8, 0.86), (1, 0.97, 0.97), t), reach=0.09, rough=0.03)

        # the rose leaves hang from the branch, the stems of their pictures from its top edge
        s = 0.24
        while s < 0.99:
            p = branch(s) + UP * -0.04
            for twin in range(3):
                face = turned(out, UP, rng.uniform(-0.7, 0.7) + (math.pi if twin and rng.random() < 0.3 else 0))
                down = (UP * -1 + face * rng.uniform(-0.08, 0.12)).normalized() * rng.uniform(1.05, 1.35)
                right = face.cross(down).normalized() * rng.uniform(0.9, 1.05)
                shift = across * rng.uniform(-0.18, 0.18) + face * (0.06 * twin)
                hang = smoothstep(0.98, 0.3, s)
                color = scale(blend((0.8, 0.74, 0.82), (1, 0.96, 0.96), s), rng.uniform(0.84, 1) * (1 - 0.12 * twin))
                tree.card(p + shift - right / 2, right, down, (rng.randrange(3), 1),
                          lambda q: ((q - heart) * Vector((1, 1, 0.6))).normalized(), 0.5 + 0.15 * hang, color)
            s += rng.uniform(0.055, 0.075)

        # the pods, like closed eyes, hanging under the branch on short stalks, their seams looking out
        for s in rng.sample((0.5, 0.62, 0.74, 0.86), 2):
            hang = rng.uniform(0.36, 0.5)
            p = branch(s)
            centre = p + UP * -hang
            stalk = curve([p + UP * 0.02, centre + UP * 0.15])
            tree.tube(stalk, lambda t: 0.022, 2, 4, lambda t: (0.8, 0.74, 0.78), reach=0.05, rough=0)
            way_ = turned(across, UP, rng.uniform(-0.35, 0.35)) + UP * rng.uniform(-0.12, 0.12)
            face = turned(out, UP, rng.uniform(-0.3, 0.3)) + UP * -0.5
            tree.pod(centre, way_, face, rng.uniform(0.74, 0.86), rng.uniform(0.2, 0.24), scale((1, 0.98, 0.97), rng.uniform(0.92, 1)))
    return tree


# --- tree_knot --------------------------------------------------------------------------------------


def knot():
    tree = Tree('tree_knot', 303, 2)
    rng = tree.rng

    def tint(t):
        return blend((0.84, 0.78, 0.84), (1, 0.96, 0.94), smoothstep(0, 0.4, t))

    foot = curve([(0, 0, 0), (0.02, 0, 0.7), (0, 0.02, 1.4), (0, 0, 1.75)])
    tree.tube(foot, lambda t: 0.38 + 0.26 * math.exp(-((t * 1.75 / 0.32) ** 2)) - 0.16 * smoothstep(0.55, 1, t), 14, 14, tint, reach=0.36)

    # the two limbs part over the foot and meet again under the crown; their plane turns as they climb, so the
    # hole shows from more than one side
    def limb(sign, swell):
        pts = []
        for z, spread in ((1.15, 0.0), (1.72, 0.4), (2.42, 0.63), (3.1, 0.6), (3.7, 0.3), (4.15, 0.0)):
            a = 0.35 + (z - 1.15) * 0.12 + (0 if sign > 0 else math.pi)
            pts.append((spread * math.cos(a), spread * math.sin(a), z))
        return curve(pts), lambda t: 0.215 + swell * math.sin(math.pi * t) + 0.07 * smoothstep(0.8, 1, t)

    for sign, swell in ((1, 0.04), (-1, 0.02)):
        way, girth = limb(sign, swell)
        tree.tube(way, girth, 24, 12, lambda t: tint(0.5 + t / 2), reach=0.26)

    upper = curve([(0, 0, 3.6), (0.02, 0.01, 4.1), (0.1, 0.06, 4.75), (0.16, 0.04, 5.2)])
    tree.tube(upper, lambda t: lerp(0.2, 0.35, smoothstep(0, 0.3, t)) - 0.12 * smoothstep(0.3, 1, t), 12, 12, lambda t: tint(1), reach=0.3)

    # the crown: round puffs set off from each other at different heights, each on a branch of its own
    puffs = (
        (Vector((-1.75, 0.45, 5.2)), 1.15, Vector((0.02, 0.02, 4.35))),
        (Vector((1.6, -0.55, 5.8)), 1.22, Vector((0.08, 0.05, 4.7))),
        (Vector((0.2, 1.2, 6.62)), 0.95, Vector((0.14, 0.05, 5.0))),
        (Vector((-0.6, -1.3, 6.8)), 0.74, Vector((0.15, 0.04, 5.15))),
    )
    for n, (centre, radius, root) in enumerate(puffs):
        rise = root.lerp(centre, 0.55) + UP * 0.35
        branch = curve([root, rise, centre])
        tree.tube(branch, lambda t: lerp(0.17, 0.06, t), 14, 7, lambda t: tint(1), reach=0.12, rough=0.03)
        mood = scale(blend((1, 0.86, 0.8), (1, 0.97, 0.9), n / 3), rng.uniform(0.94, 1))

        # a puff is a ball with two smaller lumps grown into it, so it reads as a cloud and not as a sphere
        lumps = [(centre, radius)]
        for _ in range(2):
            a = rng.uniform(0, 2 * math.pi)
            d = Vector((math.cos(a), math.sin(a), rng.uniform(-0.2, 0.7))).normalized()
            lumps.append((centre + d * radius * rng.uniform(0.55, 0.7), radius * rng.uniform(0.5, 0.65)))

        def outside(p, centre=centre):
            return (p - centre).normalized()

        def shade(p, centre=centre, radius=radius):
            return lerp(0.6, 1, smoothstep(-0.8, 0.6, (p.z - centre.z) / radius))

        for at, size in lumps:
            count = int(size * size * 30) + 4
            for k in range(count):
                z = 1 - 2 * (k + 0.5) / count
                phi = k * GOLDEN + rng.uniform(-0.1, 0.1)
                d = Vector((math.sqrt(1 - z * z) * math.cos(phi), math.sqrt(1 - z * z) * math.sin(phi), z))
                p = at + Vector((d.x, d.y, d.z * (0.8 if d.z < 0 else 0.95))) * size * rng.uniform(0.74, 0.86)
                if any((p - other).length < r * 0.8 for other, r in lumps if other is not at):
                    continue
                face = (d + outside(p)).normalized()
                tree.card_at(p, face, rng.uniform(0.85, 1.05), rng.uniform(0, 2 * math.pi), (rng.randrange(4), 2), outside, 0.7,
                             scale(mood, shade(p) * rng.uniform(0.9, 1)))
        for k in range(int(radius * radius * 8)):
            d = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1))).normalized()
            p = centre + d * radius * 0.45
            tree.card_at(p, d, rng.uniform(0.8, 1.0), rng.uniform(0, 2 * math.pi), (rng.randrange(4), 2), outside, 0.7,
                         scale(mood, shade(p) * 0.72))
    return tree


# --- fir_spire --------------------------------------------------------------------------------------


def fir():
    tree = Tree('fir_spire', 404, 3)
    rng = tree.rng
    height = 11.4
    way = curve([(0, 0, 0), (0.03, 0.02, 3), (0, 0.05, 6), (0.05, 0.03, 9), (0.02, 0, height)])

    def girth(t):
        return lerp(0.26, 0.02, t**0.8) + 0.14 * math.exp(-((t * height / 0.3) ** 2))

    tree.tube(way, girth, 36, 8, lambda t: blend((0.7, 0.66, 0.74), (0.92, 0.88, 0.9), smoothstep(0, 0.3, t)), reach=0.2)

    def outside(p):
        return (Vector((p.x, p.y, 0)).normalized() + UP * 0.45).normalized()

    def rib(start, azimuth, length, lift, curl, n=12):
        """The points of a twig that leaves `start` level, droops, and curls up towards its tip, and the direction
        across it at each."""
        at, points, sides = start.copy(), [], []
        for k in range(n + 1):
            s = k / n
            e = lift - 0.55 * s + curl * smoothstep(0.55, 1, s) ** 1.2
            a = azimuth + 0.3 * s * s
            ahead = Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e)))
            if k:
                at = at + ahead * (length / n)
            points.append(at.copy())
            sides.append(UP.cross(ahead).normalized())
        return points, sides

    per_turn = 14
    turns = 6
    low, high = 1.3, 10.4
    count = int(per_turn * turns)
    for i in range(count):
        f = i / (count - 1)
        z = lerp(low, high, f)
        # along each turn of the spiral the boughs shorten, and the next turn starts long again: a stair
        step = (i % per_turn) / per_turn
        cone = 1 - (z - low) / (height + 0.3 - low)
        length = (0.55 + 2.4 * cone**1.05) * (1 - 0.36 * step) * rng.uniform(0.94, 1.06)
        azimuth = i * 2 * math.pi / per_turn + rng.uniform(-0.08, 0.08)
        lift = rng.uniform(-0.3, -0.15)
        curl = rng.uniform(2.1, 2.5)
        start = way(at_height(way, z))
        colors = [scale(blend((0.54, 0.58, 0.68), (1, 1, 1), smoothstep(0, 0.85, k / 12)), lerp(0.8, 1, f)) for k in range(13)]
        main = rib(start, azimuth, length, lift, curl)
        # a bough is a fan: the main twig and two shorter ones that leave it near the trunk, each a card folded
        # along its twig in two pieces, the outer one bent up into the curl
        twigs = [main]
        for side in (-1, 1):
            twigs.append(rib(main[0][2], azimuth + side * rng.uniform(0.45, 0.6), length * rng.uniform(0.62, 0.72), lift - 0.05, curl * 0.8))
        for points, sides in twigs:
            width = length * 0.88
            for s0, s1, steps in ((0, 0.56, 2), (0.44, 1.0, 2)):
                tree.spray(points, sides, s0, s1, width * (1.0 if s0 == 0 else 0.92), (rng.randrange(4), 3), outside, 0.5,
                           colors, steps=steps, fold=0.95)

    # the leader: sprays standing up around the top
    tip = way(1)
    for k in range(3):
        a = k * 2 * math.pi / 3 + 0.4
        out = Vector((math.cos(a), math.sin(a), 0))
        root = way(at_height(way, height - 0.95))
        points = [root.lerp(tip + out * 0.08 + UP * 0.25, j / 6) + out * 0.12 * math.sin(math.pi * j / 6) for j in range(7)]
        sides = [UP.cross(out).normalized()] * 7
        tree.spray(points, sides, 0, 1, 0.55, (k, 3), lambda p: (Vector((p.x, p.y, 0)) + UP * 0.5).normalized(), 0.6,
                   [(0.7, 0.74, 0.82)] * 2 + [(1, 1, 1)] * 5)
    return tree


# --- materials and export ---------------------------------------------------------------------------


def painted(name, file, cutoff=None, both=False):
    """The picture times the vertex colour, matt; with `cutoff`, cut out by its alpha; `both` shows both its faces."""
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    tree = material.node_tree
    bsdf = tree.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = 1
    bsdf.inputs['Metallic'].default_value = 0
    image = tree.nodes.new('ShaderNodeTexImage')
    image.image = bpy.data.images.load(os.path.join(OUT, file), check_existing=True)
    tint = tree.nodes.new('ShaderNodeVertexColor')
    tint.layer_name = 'tint'
    mix = tree.nodes.new('ShaderNodeMix')
    mix.data_type, mix.blend_type = 'RGBA', 'MULTIPLY'
    mix.inputs[0].default_value = 1
    tree.links.new(image.outputs['Color'], mix.inputs[6])
    tree.links.new(tint.outputs['Color'], mix.inputs[7])
    tree.links.new(mix.outputs[2], bsdf.inputs['Base Color'])
    material.use_backface_culling = not both
    if cutoff is not None:
        # 1 - (alpha < cutoff): what the exporter reads as alphaMode MASK
        below = tree.nodes.new('ShaderNodeMath')
        below.operation = 'LESS_THAN'
        below.inputs[1].default_value = cutoff
        tree.links.new(image.outputs['Alpha'], below.inputs[0])
        kept = tree.nodes.new('ShaderNodeMath')
        kept.operation = 'SUBTRACT'
        kept.inputs[0].default_value = 1
        tree.links.new(below.outputs[0], kept.inputs[1])
        tree.links.new(kept.outputs[0], bsdf.inputs['Alpha'])
    return material


def main():
    print('Blender', bpy.app.version_string)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bark = painted('bark', 'bark.webp')
    leaves = painted('leaves', 'leaves.webp', cutoff=0.4, both=True)
    pods = painted('pods', 'leaves.webp')
    for tree in (corkscrew(), lantern(), knot(), fir()):
        tree.occlude()
        tree.build([bark, leaves, pods] if tree.name == 'tree_lantern' else [bark, leaves])
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT, 'trees.glb'),
        export_format='GLB',
        export_image_format='AUTO',  # the painted WebP as it is
        export_normals=True,
        export_tangents=False,
        export_vertex_color='MATERIAL',
        export_yup=True,
        export_animations=False,
        export_cameras=False,
        export_lights=False,
        export_extras=False,
    )


main()
