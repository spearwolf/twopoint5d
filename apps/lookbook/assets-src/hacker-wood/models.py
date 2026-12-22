"""The four tree species of hacker-wood: torn silhouettes of black bark, claws for twigs, and old bone.

- `mawtree`: a huge trunk that stands on arched roots like on fingers, two slanted hollow eyes and a torn maw with
  teeth in it, a dripping skull hung in the cage of its roots, a crown of claws with vines hanging from it;
- `clawtree`: the bulk of the wood, a thin dead trunk that kinks as it rises, its limbs jagged as lightning,
  ending in points, thorns along them;
- `hollowtree`: a stout leaning trunk with a round hole in it, a clutch of pale veined eggs in the hole, a crown
  of thorns and of blade leaves;
- `skullstalks`: five thin kinked stalks out of a tuft of blades, each carrying a dripping skull for a cap.

Every species is one mesh at the origin, its foot at z = 0 (Blender's z up), of two materials: slot `BARK` and
slot `BONE`. A vertex has one uv — the bark runs its grain along a limb, a tile per `TILE` metres — and one
colour, which multiplies the painted texture: the tint of the part times the occlusion cast by rays, black in a
hollow. Every random draw comes from a `random.Random` of the species, so the file repeats byte for byte.
"""

import math
import random

import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

SEED = 20261222
UP = Vector((0, 0, 1))
BARK, BONE = 0, 1
TILE = 1.7  # metres of bark, or of bone, a tile of its texture covers around a limb
TALL = 2  # how much longer than wide a tile lies: the bark is laid over its mirror

BLACK = (0.0, 0.0, 0.0)
WHITE = (1.0, 1.0, 1.0)
COLD = (0.78, 0.9, 1.0)
VIOLET = (0.82, 0.66, 0.95)
BLADE = (0.42, 0.72, 0.78)
STAIN = (0.62, 0.52, 0.5)

OCCLUSION_RAYS = 24
OCCLUSION_REACH = 2.2
OCCLUSION_STRENGTH = 0.85


def lerp(a, b, t):
    return a + (b - a) * t


def smoothstep(a, b, x):
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def blend(a, b, t):
    return tuple(lerp(x, y, t) for x, y in zip(a, b))


def scaled(c, k):
    return tuple(x * k for x in c)


def hemisphere():
    golden = math.pi * (3 - math.sqrt(5))
    out = []
    for k in range(OCCLUSION_RAYS):
        z = 1 - (k + 0.5) / OCCLUSION_RAYS
        r = math.sqrt(1 - z * z)
        out.append(Vector((r * math.cos(golden * k), r * math.sin(golden * k), z)))
    return out


HEMISPHERE = hemisphere()


def smooth_way(points):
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


def sample(way, count):
    return [way(k / (count - 1)) for k in range(count)]


class Model:
    """The vertices — place, uv, colour — and the faces of one species, each face in the slot of its material."""

    def __init__(self, name, seed):
        self.name = name
        self.rng = random.Random(seed)
        self.co, self.uv, self.color, self.faces, self.slots = [], [], [], [], []

    def vertex(self, co, uv, color):
        self.co.append(Vector(co))
        self.uv.append(uv)
        self.color.append(color)
        return len(self.co) - 1

    def face(self, slot, *ids):
        self.faces.append(ids)
        self.slots.append(slot)

    def limb(self, points, radii, around, tint, ridge=0.0, lobes=5, twist=0.0, point=True, slot=BARK):
        """A limb through `points` with a radius at each: straight from point to point, so a kink stays a kink. Its
        section has `lobes` sharp ridges `ridge` deep that turn `twist` times about it. With `point` it ends in
        its last point; its first ring is open, sunk in what it grows out of. `tint(t, crest)` colours a point."""
        rng = self.rng
        last = len(points) - 1
        side = None
        rings, grain, around_tiles = [], rng.random(), max(1, round(2 * math.pi * max(radii) / TILE))
        before = None
        v = grain
        for k, at in enumerate(points):
            along = (points[min(last, k + 1)] - points[max(0, k - 1)]).normalized()
            if side is None:
                side = along.cross(Vector((0, 1, 0)) if abs(along.y) < 0.9 else Vector((1, 0, 0))).normalized()
            else:
                side = (side - along * side.dot(along)).normalized()
            front = along.cross(side)
            if before is not None:
                v += (at - before).length / (TILE * TALL)
            before = at
            t = k / last
            if point and k == last:
                break
            ring = []
            for j in range(around + 1):
                a = 2 * math.pi * (j % around) / around
                # a ridge is sharp at its crest and round in its groove
                crest = 1 - abs(math.sin(lobes * a / 2 + math.pi * twist * t)) if ridge else 0.5
                r = radii[k] * (1 + ridge * (crest * 1.6 - 0.6))
                uv = (grain + around_tiles * j / around, v)
                ring.append(self.vertex(at + (side * math.cos(a) + front * math.sin(a)) * r, uv, tint(t, crest)))
            rings.append(ring)
        for below, above in zip(rings, rings[1:]):
            for j in range(around):
                self.face(slot, below[j], below[j + 1], above[j + 1], above[j])
        if point:
            ring = rings[-1]
            for j in range(around):
                tip = self.vertex(points[-1], (grain + around_tiles * (j + 0.5) / around, v), tint(1, 1))
                self.face(slot, ring[j], ring[j + 1], tip)

    def thorn(self, at, out, length, radius, tint=WHITE):
        """A thorn of three sides out of `at` towards `out`."""
        out = out.normalized()
        side = out.orthogonal().normalized()
        front = out.cross(side)
        ring = [
            self.vertex(at + (side * math.cos(a) + front * math.sin(a)) * radius, (a / 6.3, 0), tint)
            for a in (0, 2.1, 4.2)
        ]
        tip = self.vertex(at + out * length, (0.5, length / TILE), scaled(tint, 1.25))
        for j in range(3):
            self.face(BARK, ring[j], ring[(j + 1) % 3], tip)

    def blade(self, at, out, length, width, droop, tint, steps=5):
        """A blade leaf out of `at`: folded along its rib, widest at a third, drooping by `droop`, a front and a back."""
        out = out.normalized()
        side = out.cross(UP)
        side = side.normalized() if side.length > 1e-3 else Vector((1, 0, 0))
        for sign in (1, -1):
            rows = []
            for k in range(steps + 1):
                f = k / steps
                mid = at + out * (length * f) - UP * (droop * length * f * f)
                half = width / 2 * math.sin(math.pi * min(1, 0.18 + 0.82 * f) ** 0.7)
                fold = UP * (0.35 * half)
                lift = UP * (0.004 * sign)
                shade = scaled(tint, lerp(0.35, 1.1, f) * (1 if sign > 0 else 0.6))
                rows.append([
                    self.vertex(mid + side * (s * half) + (fold if s else Vector()) + lift, (0.5 + s * half / TILE, f * length / TILE), shade)
                    for s in (-1, 0, 1)
                ])
            for a, b in zip(rows, rows[1:]):
                for j in range(2):
                    ids = (a[j], a[j + 1], b[j + 1], b[j])
                    self.face(BARK, *(ids if sign > 0 else ids[::-1]))

    def dome(self, base, up, front, radius, height, around, rows, shape, tint, slot):
        """A closed dome over `base`: `shape(a, v)` answers the radius and height shares and the drip in metres of a
        point, `a` its angle from `front`, `v` from 0 at the crown to 1 at the hem; `tint(a, v)` its colour."""
        up = up.normalized()
        front = (front - up * front.dot(up)).normalized()
        side = front.cross(up)
        grid = []
        for k in range(rows + 1):
            v = k / rows
            row = []
            for j in range(around + 1):
                a = 2 * math.pi * (j % around) / around
                a = a if a <= math.pi else a - 2 * math.pi
                r, h, drip = shape(a, v)
                at = base + up * (height * h - drip) + (front * math.cos(a) + side * math.sin(a)) * (radius * r)
                row.append(self.vertex(at, (radius * 6.3 * j / around / TILE, v * height * 1.4 / TILE), tint(a, v)))
            grid.append(row)
        for above, below in zip(grid, grid[1:]):
            for j in range(around):
                self.face(slot, above[j], above[j + 1], below[j + 1], below[j])

    def build(self, materials):
        """The mesh data block: what lies wholly under the ground dropped, what reaches below it lifted onto it, its
        normals smooth across the seams of the uv, its colours darkened by the occlusion."""
        keep = [i for i, f in enumerate(self.faces) if max(self.co[v].z for v in f) > 1e-4]
        used = sorted({v for i in keep for v in self.faces[i]})
        index = {old: new for new, old in enumerate(used)}
        co = [Vector((self.co[i].x, self.co[i].y, max(0.0, self.co[i].z))) for i in used]
        faces = [tuple(index[v] for v in self.faces[i]) for i in keep]
        # one normal per place, whatever the seam: the points of a place gather the faces around it
        gathered = {}
        key = [tuple(round(c * 5000) for c in v) for v in co]
        for f in faces:
            a, b, c = co[f[0]], co[f[1]], co[f[2]]
            n = (b - a).cross(c - a)
            if len(f) == 4:
                n += (c - a).cross(co[f[3]] - a)
            for v in f:
                gathered[key[v]] = gathered.get(key[v], Vector()) + n
        normals = [gathered[k].normalized() if gathered[k].length > 1e-12 else UP.copy() for k in key]
        bvh = BVHTree.FromPolygons(co, faces)
        colors = []
        for i, at, normal in zip(used, co, normals):
            turn = UP.rotation_difference(normal)
            origin = at + normal * 0.015
            hits = 0
            for d in HEMISPHERE:
                ray = turn @ d
                if bvh.ray_cast(origin, ray, OCCLUSION_REACH)[0] is not None or (ray.z < 0 and origin.z <= -ray.z * OCCLUSION_REACH):
                    hits += 1
            k = 1 - OCCLUSION_STRENGTH * hits / OCCLUSION_RAYS
            colors.append(scaled(self.color[i], k))
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(co, [], faces)
        for material in materials:
            mesh.materials.append(material)
        mesh.polygons.foreach_set('material_index', [self.slots[i] for i in keep])
        mesh.polygons.foreach_set('use_smooth', [True] * len(faces))
        corners = [loop.vertex_index for loop in mesh.loops]
        mesh.uv_layers.new(name='uv').data.foreach_set('uv', [c for v in corners for c in self.uv[used[v]]])
        tint = mesh.color_attributes.new(name='Color', type='BYTE_COLOR', domain='POINT')
        tint.data.foreach_set('color_srgb', [min(1, c) for rgb in colors for c in (*rgb, 1)])
        mesh.color_attributes.active_color = tint
        mesh.normals_split_custom_set([normals[v] for v in corners])
        mesh.validate()
        return mesh


# --- what the species share ---------------------------------------------------------------------------


def bark(base=WHITE, foot=0.0):
    """The tint of bark: dark in a groove, the crest of a ridge cold; `foot` darkens the first part of a limb."""

    def tint(t, crest):
        return scaled(blend(base, COLD, 0.6 * crest), lerp(0.45, 1.1, crest) * lerp(1 - foot, 1, smoothstep(0, 0.25, t)))

    return tint


def kinked(rng, start, ahead, length, steps, kink, lift=0.0):
    """The points of a limb that goes on ahead and breaks its direction at every step, by up to `kink` radians to
    alternating sides; `lift` bends it up, below 0 down."""
    ahead = ahead.normalized()
    axis = ahead.orthogonal().normalized()
    axis.rotate(Matrix.Rotation(rng.uniform(0, 2 * math.pi), 3, ahead))
    points = [start]
    sign = rng.choice((-1, 1))
    for k in range(steps):
        turn = Matrix.Rotation(sign * kink * rng.uniform(0.5, 1), 3, axis)
        way = (turn @ ahead + UP * (lift * (k + 1) / steps)).normalized()
        points.append(points[-1] + way * (length / steps * rng.uniform(0.75, 1.25)))
        axis.rotate(Matrix.Rotation(rng.uniform(-0.7, 0.7), 3, ahead))
        ahead = (ahead + UP * (lift * 0.25)).normalized()
        sign = -sign
    return points


def claw(model, start, ahead, length, radius, depth, kink=0.55, lift=0.15, thorns=0.5, tint=WHITE):
    """A limb that breaks its way outwards and forks into smaller ones out of the outside of its kinks, `depth`
    generations of them, every one ending in a point, with thorns on the way."""
    rng = model.rng
    steps = 6 if depth >= 2 else 5 if depth == 1 else 3
    points = kinked(rng, start, ahead, length, steps, kink, lift)
    radii = [radius * (1 - k / steps) ** 0.8 + 0.006 for k in range(steps + 1)]
    model.limb(points, radii, 7 if depth >= 2 else 5 if depth == 1 else 3, bark(tint), ridge=0.22 if depth >= 1 else 0, lobes=3)
    for k in range(1, steps):
        out = (points[k] * 2 - points[k - 1] - points[k + 1])
        out = out.normalized() if out.length > 1e-4 else ahead.orthogonal().normalized()
        on = (points[k + 1] - points[k]).normalized()
        if depth > 0 and rng.random() < 0.9:
            claw(model, points[k], out * 0.9 + on * 0.7, length * rng.uniform(0.36, 0.55), radii[k] * 0.62, depth - 1, kink, lift, thorns, tint)
        if rng.random() < thorns:
            model.thorn(points[k].lerp(points[k + 1], rng.uniform(0.2, 0.7)), out + on * 0.4, rng.uniform(1.6, 3.2) * radii[k] + 0.05, radii[k] * 0.55, tint)
    return points


def hollow(model, at, out, width, height, tilt, around=16, depth=0.12, jag=0.0):
    """A hole in a trunk: a torn lip of bark around a pit of black, at `at`, facing `out`, turned by `tilt`."""
    rng = model.rng
    out = out.normalized()
    side = UP.cross(out).normalized()
    top = out.cross(side)
    turn = Matrix.Rotation(tilt, 3, out)
    side, top = turn @ side, turn @ top
    grain = rng.random()
    # from outside the lip, over its crest, into the pit: share of the hole's size, height over the bark, tint
    profile = ((1.45, -0.1, 0.7), (1.18, depth, 1.25), (1.0, depth * 0.75, 0.6), (0.86, 0.02, 0.0), (0.45, 0.012, 0.0))
    torn = [1 + jag * rng.uniform(-1, 1) for _ in range(around)]
    rings = []
    for share, rise, light in profile:
        ring = []
        for j in range(around + 1):
            a = 2 * math.pi * (j % around) / around
            s = share * (torn[j % around] if share < 1.3 else 1)
            place = at + side * (math.cos(a) * width / 2 * s) + top * (math.sin(a) * height / 2 * s) + out * rise
            ring.append(model.vertex(place, (grain + 2 * j / around, share), scaled(COLD, light)))
        rings.append(ring)
    for outer, inner in zip(rings, rings[1:]):
        for j in range(around):
            model.face(BARK, outer[j], outer[j + 1], inner[j + 1], inner[j])
    middle = model.vertex(at + out * 0.01, (0, 0), BLACK)
    for j in range(around):
        model.face(BARK, rings[-1][j], rings[-1][j + 1], middle)
    return side, top


def tooth(model, at, down, length, radius):
    """A bone tooth, slightly bent."""
    side = down.orthogonal().normalized()
    points = [at, at + down * length * 0.55 + side * radius * 0.3, at + down * length]
    model.limb(points, [radius, radius * 0.7, 0], 5, lambda t, c: blend(STAIN, WHITE, smoothstep(0, 0.6, t)), slot=BONE)


def skull(model, base, up, front, radius, height, drip, around=36, rows=16):
    """A skull for a cap or a mask: a dome drawn in under its cheeks, two big slanted sockets and a nose pushed into
    it and black, a brow over them, and a hem that runs down in long drips; a black inside."""
    rng = model.rng
    runs = [0.0] * around
    for j in range(around):
        if j % 3 == 0:
            runs[j] = drip * rng.choice((0.25, 0.5, 0.8, 1.0)) * rng.uniform(0.7, 1.1)
    lean = rng.uniform(0.1, 0.35)

    def socket(a, v):
        """how far (a, v) lies from a socket's middle as a share of its size, below 1 within it"""
        x, y = abs(a) - 0.62, v - 0.6
        x, y = x * math.cos(lean) + y * 2 * math.sin(lean), y - x * math.sin(lean) * 0.5
        eye = math.hypot(x / 0.4, y / 0.2)
        nose = math.hypot(a / (0.16 * smoothstep(0.7, 0.9, v) + 0.02), (v - 0.84) / 0.07)
        return min(eye, nose)

    def shape(a, v):
        r = math.sin(math.pi / 2 * min(1, v * 1.25)) ** 0.8
        r *= 1 + 0.12 * math.cos(a) - 0.2 * smoothstep(0.62, 0.95, v)
        d = socket(a, v)
        r += -0.42 * (1 - d * d) if d < 1 else 0.07 * smoothstep(1.5, 1.05, d) * smoothstep(0, 0.4, v)
        j = round((a if a >= 0 else a + 2 * math.pi) / (2 * math.pi) * around) % around
        run = runs[j] * smoothstep(0.9, 1, v)
        return max(0.0, r), (1 - v**1.7), run

    def tint(a, v):
        d = socket(a, v)
        stain = blend(WHITE, STAIN, smoothstep(0.55, 1, v) * 0.8)
        return scaled(stain, smoothstep(0.78, 1.05, d))

    model.dome(base, up, front, radius, height, around, rows, shape, tint, BONE)
    # the inside, seen from under a cap: the same dome smaller and wound the other way
    first = len(model.faces)
    model.dome(base, up, front, radius * 0.74, height * 0.8, 12, 4, lambda a, v: (math.sin(math.pi / 2 * v), 1 - v**1.7, 0), lambda a, v: BLACK, BONE)
    model.faces[first:] = [f[::-1] for f in model.faces[first:]]


def vine(model, at, length, sway):
    """A vine that hangs from `at`, torn threads of moss on it."""
    rng = model.rng
    drift = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), 0)) * sway
    points = [at + drift * f * f - UP * (length * f) for f in (0, 0.3, 0.6, 0.85, 1)]
    model.limb(points, [0.03, 0.025, 0.022, 0.015, 0], 3, lambda t, c: scaled(BLADE, 0.7))
    for k in range(1, 4):
        a = rng.uniform(0, 6.3)
        model.thorn(points[k], Vector((math.cos(a), math.sin(a), -2.2)), rng.uniform(0.2, 0.5), 0.035, scaled(BLADE, 0.8))


# --- the species --------------------------------------------------------------------------------------


def mawtree():
    model = Model('mawtree', SEED)
    rng = model.rng
    front = Vector((0, -1, 0))
    way = smooth_way([(0, 0.1, 1.9), (0.1, 0, 3.2), (-0.15, 0.1, 4.9), (0.25, 0.15, 6.6), (0.1, 0, 7.9)])
    points = sample(way, 17)
    radii = [1.05 - 0.45 * smoothstep(0, 0.55, k / 16) + 0.25 * smoothstep(0.75, 1, k / 16) for k in range(17)]
    model.limb(points, radii, 30, bark(foot=0.4), ridge=0.17, lobes=11, twist=0.7, point=False)

    # it stands on its roots as on fingers: out of the trunk, up over a knuckle and down into the ground
    for k in range(9):
        a = -math.pi / 2 + math.radians(38) + k * math.radians(284 / 8) + rng.uniform(-0.08, 0.08)
        out = Vector((math.cos(a), math.sin(a), 0))
        across = UP.cross(out)
        reach = rng.uniform(1.9, 2.9)
        rise = rng.uniform(2.5, 3.4)
        bend = across * rng.uniform(-0.5, 0.5)
        root = [
            out * 0.1 + UP * (rise + 1.1),
            out * 0.75 + UP * (rise + 0.25),
            out * (reach * 0.62) + bend + UP * (rise * 0.72),
            out * (reach * 0.8) + bend * 0.4 + UP * (rise * 0.36),
            out * reach - bend * 0.3 + UP * 0.12,
            out * (reach + 0.6) + UP * -0.3,
        ]
        model.limb(sample(smooth_way(root), 11), [lerp(0.44, 0.09, (i / 10) ** 0.8) * smoothstep(-0.15, 0.2, i / 10) for i in range(11)], 9, bark(foot=0.3), ridge=0.25, lobes=4, twist=0.6)
        for i in (1, 2):
            claw(model, root[2 + i], out * 0.6 + across * rng.choice((-1, 1)) - UP * 0.5, rng.uniform(0.7, 1.3), 0.09, 0, lift=-0.4, thorns=0)

    # the face: slanted hollow eyes, a torn maw, teeth in it
    for sign in (-1, 1):
        a = -math.pi / 2 + sign * 0.52
        out = Vector((math.cos(a), math.sin(a), 0.05))
        hollow(model, way(0.55) + out * 0.56, out, 0.5, 1.15, sign * 0.95, depth=0.16, jag=0.16)
    mouth = way(0.24) + front * 0.84
    hollow(model, mouth, front, 0.95, 1.5, 0.1, around=24, depth=0.2, jag=0.22)
    for k in range(7):
        x = (k - 3) * 0.12
        edge = 0.7 * math.sqrt(max(0.1, 1 - (x / 0.48) ** 2))
        tooth(model, mouth + Vector((x, -0.08, edge)), Vector((rng.uniform(-0.1, 0.1), -0.12, -1)).normalized(), rng.uniform(0.3, 0.75), 0.055)
        if k % 2:
            tooth(model, mouth + Vector((x, -0.08, -edge)), Vector((rng.uniform(-0.1, 0.1), -0.12, 1)).normalized(), rng.uniform(0.2, 0.4), 0.045)

    # the skull in the cage of its roots
    skull(model, Vector((0, -1.05, 0.8)), Vector((0.12, -0.2, 1)), front, 0.62, 1.75, 0.75, around=42, rows=20)

    # the crown: claws that reach out and up, vines from the long ones
    for k in range(7):
        a = k * 2 * math.pi / 7 + rng.uniform(-0.25, 0.25)
        out = Vector((math.cos(a), math.sin(a), 0))
        low = k % 2 == 0
        limb = claw(model, way(0.82 if low else 0.97), out + UP * (0.25 if low else 1.1), rng.uniform(4.2, 5.4), 0.36, 2, kink=0.6, lift=0.3)
        for i in (2, 3, 4):
            if low and limb[i].z > 5:
                vine(model, limb[i], rng.uniform(1.2, 3.2), 0.35)
    return model


def clawtree():
    model = Model('clawtree', SEED + 1)
    rng = model.rng
    points = [Vector((0, 0, -0.2)), Vector((0.2, 0.05, 1.3)), Vector((-0.3, 0.15, 2.6)), Vector((0.3, -0.2, 4.0)),
              Vector((-0.25, 0.1, 5.4)), Vector((0.5, 0.25, 6.8)), Vector((-0.05, -0.2, 8.2)), Vector((0.55, 0, 9.7)), Vector((0.3, 0.15, 11.6))]
    dense = [p for a, b in zip(points, points[1:]) for p in (a, a.lerp(b, 0.5))] + [points[-1]]
    radii = [0.24 * (1 - k / 16) ** 0.75 + 0.3 * math.exp(-((k / 1.3) ** 2)) + 0.01 for k in range(17)]
    model.limb(dense, radii, 10, bark(foot=0.5), ridge=0.24, lobes=5, twist=1.2)
    for k in range(5):
        a = k * 1.26 + rng.uniform(-0.3, 0.3)
        out = Vector((math.cos(a), math.sin(a), 0))
        claw(model, UP * 0.45 + out * 0.1, out - UP * 0.45, rng.uniform(1, 1.5), 0.16, 0, kink=0.35, lift=0, thorns=0.3)
    for k in range(12):
        s = 4 + k
        a = 2.4 * k + rng.uniform(-0.4, 0.4)
        out = Vector((math.cos(a), math.sin(a), 0))
        length = lerp(3.3, 1.2, k / 11) * rng.uniform(0.8, 1.15)
        claw(model, dense[s], out + UP * rng.uniform(-0.1, 0.7), length, radii[s] * 0.7, 1, kink=0.85, lift=0.35, thorns=0.9)
    # broken stumps up the bare part of the trunk
    for k in range(12):
        a = rng.uniform(0, 6.3)
        out = Vector((math.cos(a), math.sin(a), 0.5))
        at = dense[1].lerp(dense[4], k / 11)
        model.thorn(at, out, rng.uniform(0.4, 0.75), 0.08)
    return model


def hollowtree():
    model = Model('hollowtree', SEED + 2)
    rng = model.rng
    way = smooth_way([(0, 0, -0.3), (0.25, 0.1, 1.0), (0.05, 0.1, 2.4), (-0.3, 0.05, 3.7), (-0.1, 0, 5.0)])
    points = sample(way, 15)
    radii = [0.42 + 0.5 * math.exp(-((k / 2.4) ** 2)) + 0.3 * math.exp(-(((k - 8.4) / 2.2) ** 2)) for k in range(15)]
    model.limb(points, radii, 24, bark(VIOLET, foot=0.5), ridge=0.16, lobes=8, twist=0.9, point=False)
    for k in range(7):
        a = k * 0.9 + rng.uniform(-0.2, 0.2)
        out = Vector((math.cos(a), math.sin(a), 0))
        claw(model, UP * 0.55 + out * 0.45, out - UP * 0.42, rng.uniform(1.1, 1.7), 0.22, 0, kink=0.4, lift=0, thorns=0.4, tint=VIOLET)

    # the hole and its clutch
    front = Vector((0, -1, 0.05))
    at = way(0.57) + front * 0.72
    hollow(model, at, front, 0.98, 1.2, 0.15, around=26, depth=0.2, jag=0.1)
    for x, z, size, tilt in ((-0.17, -0.2, 0.3, 0.25), (0.16, -0.24, 0.27, -0.3), (0.02, 0.12, 0.24, 0.05)):
        up = Vector((math.sin(tilt), -0.15, math.cos(tilt)))
        model.dome(at + Vector((x, -0.02, z - size * 0.9)), up, front, size * 0.66, size * 1.9, 14, 9,
                   lambda a, v: (math.sin(math.pi * v) ** 0.8 * lerp(0.75, 1.1, v), 1 - v, 0),
                   lambda a, v: blend(WHITE, STAIN, smoothstep(0.5, 1, v)), BONE)

    # a crown of thorns, and blades among them
    for k in range(9):
        a = k * 0.7 + rng.uniform(-0.2, 0.2)
        out = Vector((math.cos(a), math.sin(a), 0))
        claw(model, way(0.96) + out * 0.2, out * rng.uniform(0.6, 1.2) + UP, rng.uniform(1.9, 3.1), 0.17, 1, kink=0.65, lift=0.2, thorns=0.9, tint=VIOLET)
    for k in range(14):
        a = k * 2.4
        out = Vector((math.cos(a), math.sin(a), 0))
        model.blade(way(0.97) + out * 0.25, out * 0.8 + UP * rng.uniform(0.5, 1.8), rng.uniform(1.1, 2.1), 0.32, rng.uniform(0.1, 0.5), BLADE)
    return model


def skullstalks():
    model = Model('skullstalks', SEED + 3)
    rng = model.rng
    for k, (height, size) in enumerate(((7.6, 0.62), (6.1, 0.5), (4.9, 0.55), (3.9, 0.38), (3.1, 0.42))):
        a = 2.4 * k + rng.uniform(-0.2, 0.2)
        out = Vector((math.cos(a), math.sin(a), 0))
        points = kinked(rng, out * 0.12 - UP * 0.15, UP + out * 0.12, height, 9, 0.2)
        points = [p for u, w in zip(points, points[1:]) for p in (u, u.lerp(w, 0.5))] + [points[-1]]
        model.limb(points, [lerp(0.085, 0.04, i / 18) for i in range(19)], 5, bark(foot=0.4), ridge=0.2, lobes=3, point=False)
        for i in range(3, 17, 2):
            b = rng.uniform(0, 6.3)
            model.thorn(points[i], Vector((math.cos(b), math.sin(b), 0.7)), rng.uniform(0.12, 0.3), 0.03)
        face = Vector((math.cos(a + 0.9), math.sin(a + 0.9), 0))
        up = (points[-1] - points[-3]).normalized() + UP + face * 0.25
        skull(model, points[-1] - UP * (size * 0.85), up, face, size, size * 1.75, size * 1.1, around=30, rows=13)
    for k in range(26):
        a = k * 2.4
        out = Vector((math.cos(a), math.sin(a), 0))
        model.blade(out * 0.1, out * rng.uniform(0.5, 1.1) + UP * rng.uniform(0.8, 1.8), rng.uniform(0.8, 1.7), 0.13, rng.uniform(0.2, 0.6), BLADE, steps=4)
    return model


BUILDERS = {'mawtree': mawtree, 'clawtree': clawtree, 'hollowtree': hollowtree, 'skullstalks': skullstalks}


def painted_material(name, folder):
    """A material of the painted `<name>.webp` and its normal map; the vertex colour multiplies it as `COLOR_0`."""
    import os

    material = bpy.data.materials.new(name)
    material.use_nodes = True
    tree = material.node_tree
    bsdf = tree.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = 1
    bsdf.inputs['Metallic'].default_value = 0

    def picture(file):
        node = tree.nodes.new('ShaderNodeTexImage')
        node.image = bpy.data.images.load(os.path.join(folder, file))
        return node

    paint = picture(f'{name}.webp')
    tint = tree.nodes.new('ShaderNodeVertexColor')
    tint.layer_name = 'Color'
    mix = tree.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.blend_type = 'MULTIPLY'
    mix.inputs[0].default_value = 1
    tree.links.new(paint.outputs['Color'], mix.inputs[6])
    tree.links.new(tint.outputs['Color'], mix.inputs[7])
    tree.links.new(mix.outputs[2], bsdf.inputs['Base Color'])
    relief = picture(f'{name}-normal.webp')
    relief.image.colorspace_settings.name = 'Non-Color'
    bump = tree.nodes.new('ShaderNodeNormalMap')
    tree.links.new(relief.outputs['Color'], bump.inputs['Color'])
    tree.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    material.use_backface_culling = True
    return material


def build_species(folder):
    """The four meshes, by name, in the painted materials of `folder`."""
    materials = [painted_material(name, folder) for name in ('bark', 'bone')]
    meshes = {}
    for name, build in BUILDERS.items():
        mesh = meshes[name] = build().build(materials)
        triangles = sum(len(p.vertices) - 2 for p in mesh.polygons)
        print(f'{name}: {triangles} triangles, {len(mesh.vertices)} vertices, {max(v.co.z for v in mesh.vertices):.2f} m high')
    return meshes
