"""Runs inside Blender: builds the date palms of the palm grove and exports them as one `.glb`:

- `palm_tall`: a slender trunk of 8 m in a round, dense crown, bunches of dates under it and a skirt
  of dry fronds;
- `palm_young`: a squat plant whose crown begins almost at the ground, two suckers beside it;
- `palm_pair`: two trunks of different height, leaning away from each other out of one root.

    blender -b --factory-startup --python blender_palms.py -- <dir>

Reads `<dir>/fronds.webp` and `<dir>/bark.webp`, painted by `paint.mjs`, and writes `<dir>/palms.glb`.

The trunk is a lattice of rhombs wound around a curve, one low pyramid each, the stump of a leaf: the
outline of the trunk is as rough as its picture. A frond is a strip along an arched rib, folded along
it into a shallow V, its leaflets painted and cut out by the alpha test. Its normals are those of the
rib, turned partly towards the outside of the crown: the crown takes the light as one round body, with
the fronds still readable in it. The vertex colours carry what belongs to the plant as a whole: the
dark heart of the crown, its darker lower ranks, the tint of each frond.

Units are metres, the foot of each palm at its origin, Blender's z up becomes glTF's y up.
"""

import math
import os
import random
import sys

import bpy
from mathutils import Quaternion, Vector

OUT = sys.argv[sys.argv.index('--') + 1]
UP = Vector((0, 0, 1))
GOLDEN = math.pi * (3 - math.sqrt(5))

# the materials, in the order of their slots: what is one strip for both faces, what has a strip for each, the trunk
BOTH, EACH, BARK = range(3)

# where a frond shows what: the left, right, top and bottom of its picture in fronds.webp, v from above
GREEN = [(0.0, 1.0, 0.0, 0.25), (0.0, 1.0, 0.25, 0.5)]
DRY = (0.0, 1.0, 0.5, 0.75)
DATES = (0.0, 0.5, 0.75, 1.0)
SPEAR = (0.5, 1.0, 0.75, 1.0)

# half the width of a strip along its length, as a share of half its picture: as tight as the leaflets allow
FROND = [(0, 0.15), (0.16, 0.55), (0.34, 0.93), (0.5, 0.95), (0.65, 0.86), (0.8, 0.69), (0.91, 0.48), (1, 0.14)]
BUNCH = [(0, 0.12), (0.3, 0.2), (0.42, 0.75), (0.65, 0.9), (0.92, 0.85)]
BLADE = [(0, 0.35), (0.35, 0.8), (0.7, 0.9), (1, 0.2)]


def lerp(a, b, t):
    return a + (b - a) * t


def smoothstep(a, b, x):
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def blend(a, b, t):
    return tuple(lerp(x, y, t) for x, y in zip(a, b))


class Palm:
    """The vertices and triangles of one palm, each vertex with its uv, its normal and its colour."""

    def __init__(self, name, seed):
        self.name = name
        self.rng = random.Random(seed)
        self.co, self.uv, self.normal, self.color = [], [], [], []
        self.tris, self.slots = [], []

    def vertex(self, co, uv, normal, color):
        self.co.append((co.x, co.y, max(co.z, 0)))  # nothing reaches into the ground
        self.uv.append((uv[0], 1 - uv[1]))  # Blender counts v from below
        self.normal.append(normal.normalized())
        self.color.append((*color, 1))
        return len(self.co) - 1

    def tri(self, a, b, c, slot):
        self.tris.append((a, b, c))
        self.slots.append(slot)

    # --- the trunk --------------------------------------------------------------------------------

    def trunk(self, centre, radius, height, around, rhomb, young=None):
        """A lattice of rhombs `rhomb` high, `around` of them in a ring, along `centre(t)` and `radius(t)`, t from
        0 to 1. From `young` on the stumps stand out further and show the colours of fresh wood."""
        rng = self.rng
        rings = round(height / (rhomb / 2))
        twist = rng.choice((-1, 1)) * 0.1
        points = []
        for k in range(rings + 1):
            t = k / rings
            at, r = centre(t), radius(t)
            along = (centre(min(1, t + 0.02)) - centre(max(0, t - 0.02))).normalized()
            side = along.cross(Vector((0, 1, 0))).normalized()
            front = side.cross(along).normalized() * -1
            ring = []
            for j in range(around):
                a = 2 * math.pi * (j + ((k + 1) % 2) / 2) / around + twist * k
                out = side * math.cos(a) + front * math.sin(a)
                wobble = 0 if k in (0, rings) else rng.uniform(-0.1, 0.1) * rhomb
                ring.append((at + out * r * rng.uniform(0.96, 1.04) + along * wobble, out))
            points.append((ring, r, along))

        for k in range(rings):
            ring, r, along = points[k]
            t = k / rings
            fresh = smoothstep(young, 1, t + rng.uniform(-0.05, 0.05)) if young else 0
            for i in range(around):
                # this rhomb lies between two neighbours of ring k, over one point of the ring below
                left = ring[(i - (k + 1) % 2) % around]
                right = ring[(i + 1 - (k + 1) % 2) % around]
                top = points[k + 1][0][i]
                out = (left[1] + right[1]).normalized()
                foot = points[k - 1][0][i][0] if k else (left[0] + right[0]) / 2
                stump = rng.uniform(0.17, 0.27) * r * (1 - 0.35 * smoothstep(0.1, 0, t)) + 0.12 * fresh
                apex = (left[0] + right[0]) / 2 + out * (r * 0.1 + stump) + along * rhomb * (0.1 + 0.3 * fresh)
                cell = rng.choice((6, 7)) if rng.random() < fresh * 0.9 else rng.randrange(6)
                u0, v0 = (cell % 4) / 4, (cell // 4) / 2

                def uv(x, y):
                    inset = 0.04
                    return (u0 + lerp(inset, 1 - inset, x) / 4, v0 + lerp(inset, 1 - inset, y) / 2)

                tint = self.bark_tint(t, fresh)
                deep = blend(tint, (0.5, 0.42, 0.5), 0.55)
                # two patches, the scale below and the cut face above, each with its own normals: the edge stays
                down = out + along * -0.25
                a1 = self.vertex(foot, uv(0.5, 1), down, deep)
                b1 = self.vertex(left[0], uv(0, 0.5), left[1] * 1.2 + down * 0.2, deep)
                c1 = self.vertex(right[0], uv(1, 0.5), right[1] * 1.2 + down * 0.2, deep)
                d1 = self.vertex(apex, uv(0.5, 0.4), out, tint)
                self.tri(a1, c1, d1, BARK)
                self.tri(a1, d1, b1, BARK)
                up = out * 0.6 + along
                b2 = self.vertex(left[0], uv(0, 0.5), up, tint)
                c2 = self.vertex(right[0], uv(1, 0.5), up, tint)
                d2 = self.vertex(apex, uv(0.5, 0.4), up, tint)
                e2 = self.vertex(top[0], uv(0.5, 0), up, deep)
                self.tri(c2, e2, d2, BARK)
                self.tri(b2, d2, e2, BARK)

    def bark_tint(self, t, fresh):
        rng = self.rng
        dusty = blend((0.86, 0.78, 0.8), (1.0, 0.93, 0.86), rng.random())
        shade = rng.uniform(0.82, 1) * lerp(0.85, 1, smoothstep(0, 0.12, t))
        return tuple(c * shade for c in blend(dusty, (1, 0.97, 0.88), fresh))

    # --- the crown --------------------------------------------------------------------------------

    def strip(self, rib, frames, shape, picture, width, fold, colors, heart, round_=0.45, slot=BOTH, under=False):
        """A strip of two halves along the points of `rib`, folded by the angle `fold` along it. `round_` turns its
        normals towards the outside of the crown around `heart`, by that share. `under` makes it the lower face of a
        frond, in the same place and wound the other way round, with normals of its own."""
        left, right, top, bottom = picture
        middle = (top + bottom) / 2
        rows = []
        for (s, w), at, (side, up), color in zip(shape, rib, frames, colors):
            half = width / 2 * w
            reach = (bottom - top) / 2 * w
            lift = up * half * math.sin(fold) if w > 0.2 else Vector((0, 0, 0))
            across = side * half * math.cos(fold)
            face = up * -1 if under else up
            outside = (at - heart).normalized() if (at - heart).length > 1e-4 else UP
            normal = (face * (1 - round_) + outside * round_).normalized()
            if normal.dot(face) < 0.15:
                normal = (normal + face * (0.3 - normal.dot(face))).normalized()
            tilt = side * (-0.3 if under else 0.3)
            u = lerp(left, right, min(s, 0.997))
            rows.append((
                self.vertex(at - across + lift, (u, middle - reach), normal + tilt, color),
                self.vertex(at, (u, middle), normal, color),
                self.vertex(at + across + lift, (u, middle + reach), normal - tilt, color),
            ))
        for (a, b, c), (d, e, f) in zip(rows, rows[1:]):
            for q in ((a, e, b), (a, d, e), (b, f, c), (b, e, f)):
                self.tri(*(reversed(q) if under else q), slot)

    def rib(self, shape, start, azimuth, elevation, length, bend, sway, roll, power=1.5):
        """The points of an arched rib, and at each the direction across it and the one its upper face looks to. It
        leaves `start` at `elevation` and sinks by `bend` towards its tip, all angles in radians."""
        steps = 32
        at, points, ways = start.copy(), [start.copy()], []
        for n in range(steps + 1):
            s = n / steps
            e = max(elevation - bend * s**power, math.radians(-86))
            a = azimuth + sway * s * s
            way = Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e)))
            ways.append(way)
            if n < steps:
                at = at + way * (length / steps)
                points.append(at.copy())
        rib, frames = [], []
        for s, _ in shape:
            n = min(steps, round(s * steps))
            f = s * steps - n
            way = ways[n]
            level = Vector((-math.sin(azimuth + sway * s * s), math.cos(azimuth + sway * s * s), 0))
            side = Quaternion(way, roll * s) @ level
            rib.append(points[n] + way * (f * length / steps))
            frames.append((side, way.cross(side)))
        return rib, frames

    def crown(self, heart, axis, count, length, width, *, low=-44, high=86, droop=1.0, dry=0, hang=0.6, backs=0.6, floor=False):
        """`count` green fronds around `heart` in the spiral of the plant, the youngest upright in the middle, the
        oldest hanging, and `dry` dead ones against the trunk under them. The younger ones, up to the share
        `backs`, show their lower faces to a camera beside the palm and get one of their own; `floor` lays what
        would hang into the ground on the sand."""
        rng = self.rng
        tilt = UP.rotation_difference(axis.normalized()).to_matrix()
        start = rng.uniform(0, 2 * math.pi)
        for i in range(count + dry):
            dead = i >= count
            rank = min(1, i / (count - 1))
            azimuth = start + i * GOLDEN + rng.uniform(-0.12, 0.12)
            if dead:
                elevation, bend = math.radians(rng.uniform(-48, -30)), math.radians(rng.uniform(34, 46))
                size = rng.uniform(0.66, 0.82)
                picture = DRY
            else:
                elevation = math.radians(lerp(high, low, rank**0.86) + rng.uniform(-6, 6))
                bend = math.radians(lerp(26, 62, math.sin(math.pi / 2 * min(1, rank * 1.7))) * droop * rng.uniform(0.8, 1.2))
                size = lerp(0.88, 1, smoothstep(0, 0.25, rank)) * lerp(1, 0.84, smoothstep(0.7, 1, rank)) * rng.uniform(0.9, 1.06)
                picture = GREEN[0] if rng.random() < lerp(0.9, 0.35, rank) else GREEN[1]
            out = Vector((math.cos(azimuth), math.sin(azimuth), 0))
            begin = out * lerp(0.04, 0.2, rank) * length / 3.6 + UP * (-hang * rank * length / 3.6)
            if dead:
                begin += UP * rng.uniform(-0.45, -0.1) * length / 3.6
            rib, frames = self.rib(
                FROND, begin, azimuth, elevation, length * size, bend, rng.uniform(-0.35, 0.35), rng.uniform(-0.75, 0.75)
            )
            rib = [heart + tilt @ p for p in rib]
            if floor:
                rib = [Vector((p.x, p.y, 0.06 + math.log1p(math.exp((p.z - 0.06) * 14)) / 14)) for p in rib]
            frames = [(tilt @ side, tilt @ up) for side, up in frames]
            shade, mood = rng.uniform(0.8, 1), blend((1, 0.95, 0.72), (0.74, 0.95, 1), rng.random())
            colors = [tuple(a * b * shade for a, b in zip(self.leaf_tint(s, rank, dead), mood)) for s, _ in FROND]
            place = (FROND, picture, width * size**0.5 * (0.8 if dead else 1), math.radians(rng.uniform(22, 36)))
            middle = heart - axis.normalized() * 0.3 * length
            faced = not dead and rank < backs
            self.strip(rib, frames, *place, colors, middle, slot=EACH if faced else BOTH)
            if faced:
                lower = [blend((0, 0, 0), c, 0.8) for c in colors]
                self.strip(rib, frames, *place, lower, middle, round_=0.62, slot=EACH, under=True)

    def leaf_tint(self, s, rank, dead):
        """Dark and cool in the heart, darker in the lower ranks, the full colours of the picture at the tips."""
        if dead:
            return blend((0.5, 0.42, 0.46), (0.96, 0.9, 0.86), smoothstep(0.05, 0.7, s))
        old = smoothstep(0.25, 1, rank)
        tip = blend((1, 1, 0.94), (0.66, 0.78, 0.84), old)
        # from above the youngest, upright ones are the heart
        tip = blend((0.76, 0.8, 0.8), tip, smoothstep(0, 0.16, rank))
        base = blend((0.46, 0.56, 0.54), (0.24, 0.31, 0.42), smoothstep(0, 0.35, rank))
        return blend(base, tip, smoothstep(0.05, 0.66 + 0.1 * old, s))

    def sucker(self, azimuth, reach, count):
        """A young shoot out of the root, `reach` beside the trunk, leaning away from it."""
        at = Vector((math.cos(azimuth) * reach, math.sin(azimuth) * reach, 0.03))
        self.crown(at, UP + at * 0.5, count, 1.2, 0.5, low=14, high=80, droop=0.8, hang=0, backs=0, floor=True)

    def spear(self, heart, axis, length, width):
        """The folded youngest leaves, two crossed blades."""
        tilt = UP.rotation_difference(axis.normalized()).to_matrix()
        for a in (0.4, 0.4 + math.pi / 2):
            rib, frames = self.rib(BLADE, Vector(), a, math.radians(87), length, math.radians(10), 0, 0)
            self.strip([heart + tilt @ p for p in rib], [(tilt @ x, tilt @ y) for x, y in frames], BLADE, SPEAR, width,
                       0.25, [blend((0.45, 0.56, 0.5), (0.9, 0.95, 0.85), smoothstep(0, 0.8, s)) for s, _ in BLADE], heart, 0.3)

    def bunches(self, heart, count, length, width, start):
        """Bunches of dates on arched stalks from under the crown, two crossed strips each."""
        rng = self.rng
        for i in range(count):
            azimuth = start + i * 2 * math.pi / count + rng.uniform(-0.3, 0.3)
            size = length * rng.uniform(0.85, 1.1)
            elevation, bend = math.radians(rng.uniform(8, 24)), math.radians(rng.uniform(92, 108))
            out = Vector((math.cos(azimuth), math.sin(azimuth), 0))
            rib, frames = self.rib(BUNCH, heart + out * 0.1, azimuth, elevation, size, bend, 0, 0, power=0.8)
            shade = rng.uniform(0.84, 1)
            colors = [tuple(v * shade for v in blend((0.6, 0.5, 0.5), (1, 1, 1), smoothstep(0, 0.4, s))) for s, _ in BUNCH]
            self.strip(rib, frames, BUNCH, DATES, width, 0.5, colors, heart, 0.35)
            turned = [(up, side * -1) for side, up in frames]
            self.strip(rib, turned, BUNCH, DATES, width, 0.5, colors, heart, 0.35)

    # --- the object -------------------------------------------------------------------------------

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
        print(f'{self.name}: {len(self.tris)} triangles, {len(self.co)} vertices, reaches {radius:.2f} m')
        return obj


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


def girth(foot, waist, neck):
    """The radius of a trunk: a flared foot, a slender length, a thicker neck under the crown that closes on top."""

    def at(t):
        r = lerp(foot, waist, smoothstep(0, 0.14, t))
        r = lerp(r, neck, smoothstep(0.72, 0.95, t))
        return r * lerp(1, 0.45, smoothstep(0.95, 1, t))

    return at


def tall():
    palm = Palm('palm_tall', 7)
    way = curve([(0, 0, 0), (0.1, 0.03, 2.7), (0.02, -0.04, 5.4), (0.16, 0.02, 8.1)])
    palm.trunk(way, girth(0.36, 0.215, 0.3), 8.1, 7, 0.42, young=0.8)
    axis = way(1) - way(0.95)
    heart = way(1) - UP * 0.1
    palm.crown(heart, axis, 78, 3.7, 0.98, dry=8, backs=0.52)
    palm.spear(heart, axis, 1.7, 0.45)
    palm.bunches(heart - UP * 0.35, 6, 2.0, 0.66, 0.4)
    return palm


def young():
    palm = Palm('palm_young', 19)
    way = curve([(0, 0, 0), (0.01, 0, 0.3), (0.03, 0.01, 0.62)])
    palm.trunk(way, girth(0.34, 0.3, 0.27), 0.62, 8, 0.26, young=0.2)
    palm.crown(way(1), UP, 78, 2.4, 0.84, low=-6, high=86, droop=0.95, dry=5, hang=0.5, floor=True)
    palm.spear(way(1), UP, 1.2, 0.36)
    for azimuth, reach in ((0.7, 0.62), (3.5, 0.55)):
        palm.sucker(azimuth, reach, 10)
    return palm


def pair():
    palm = Palm('palm_pair', 31)
    first = curve([(-0.16, 0, 0.1), (-0.5, 0.05, 1.9), (-1.2, 0.12, 4.2), (-1.6, 0.1, 6.8)])
    second = curve([(0.16, 0.02, 0.1), (0.66, -0.08, 1.2), (1.4, -0.2, 2.6), (1.85, -0.25, 4.4)])
    palm.trunk(curve([(0, 0, 0), (0, 0, 0.2), (0, 0, 0.46)]), lambda t: lerp(0.62, 0.3, t**1.6), 0.46, 9, 0.3)
    palm.trunk(first, girth(0.34, 0.215, 0.29), 6.9, 6, 0.5, young=0.78)
    palm.trunk(second, girth(0.32, 0.21, 0.28), 4.7, 6, 0.5, young=0.7)
    for way, count, length, dry, bunches in ((first, 40, 3.3, 4, 4), (second, 34, 2.95, 3, 0)):
        axis = (way(1) - way(0.95)).normalized() + UP * 0.8
        heart = way(1) - axis.normalized() * 0.1
        palm.crown(heart, axis, count, length, 1.0, dry=dry, backs=0.48)
        palm.spear(heart, axis, 1.5, 0.42)
        if bunches:
            palm.bunches(heart - UP * 0.3, bunches, 1.8, 0.62, 1.1)
    palm.sucker(1.5, 0.5, 6)
    palm.sucker(4.5, 0.55, 5)
    return palm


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
    materials = [
        painted('fronds', 'fronds.webp', cutoff=0.4, both=True),
        painted('fronds_faced', 'fronds.webp', cutoff=0.4),
        painted('bark', 'bark.webp'),
    ]
    for palm in (tall(), young(), pair()):
        palm.build(materials)
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT, 'palms.glb'),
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
