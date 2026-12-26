"""Runs inside Blender: builds the six trees of shieldmaiden-ride and exports them as one `.glb`:
`birch`, `spruce`, `pine`, `rowan`, `oak` and the bush `juniper`.

    blender -b --factory-startup --python blender_trees.py -- <dir>

Reads `<dir>/bark.webp` and `<dir>/leaves.webp`, painted by `paint-trees.mjs`, and writes
`<dir>/trees.glb`.

A crown is a heap of puffs: ellipsoids, each with smaller ones grown into it, like a painted cloud. The
puffs themselves are never drawn; they carry the cards. Leaf cards lie on their skin, tilted this way
and that, so that the silhouette is made of leaves, while the normals of the cards are those of the
puffs, so that a cel light in two or three steps draws big soft volumes. The occlusion in the vertex
colours is cast against the puffs too, not against the cards: it darkens the creases between two clouds
and the heart of the crown, without the noise of single cards.

The wind lies in the second UV set: u is how far a vertex moves, 0 at the trunk to 1 at the tips, v the
phase of the puff it belongs to, 0 to 1; a branch carries the phase of the puff at its end.

Units are metres, the foot of each tree at its origin, Blender's z up becomes glTF's y up.
"""

import math
import os
import random
import sys

import bpy
import numpy as np
from mathutils import Quaternion, Vector

REQUIRED = (5, 3)
if bpy.app.version[:2] != REQUIRED:
    sys.exit(f'Blender {REQUIRED} expected, this is {bpy.app.version_string}')

OUT = sys.argv[sys.argv.index('--') + 1]
UP = Vector((0, 0, 1))
GOLDEN = math.pi * (3 - math.sqrt(5))

BARK, LEAVES = range(2)
# the strips of bark.webp
BIRCH, PINE, OAK, GREY = range(4)
# half a texel of the smallest mip level that matters stays clear of the edge of a strip or a cell
BARK_INSET = 2 / 2048
CARD_INSET = 3 / 2048

# what full occlusion leaves of a colour, linear: the hearts go dark and cool, never black
LEAF_SHADE = (0.2, 0.36, 0.42)
BARK_SHADE = (0.36, 0.3, 0.4)
OCCLUSION_RAYS = 40


def lerp(a, b, t):
    return a + (b - a) * t


def smoothstep(a, b, x):
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def blend(a, b, t):
    return tuple(lerp(x, y, t) for x, y in zip(a, b))


def times(a, b):
    return tuple(x * y for x, y in zip(a, b)) if isinstance(b, tuple) else tuple(x * b for x in a)


def polar(azimuth, r=1.0, z=0.0):
    return Vector((math.cos(azimuth) * r, math.sin(azimuth) * r, z))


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


class Puff:
    """An ellipsoid, flatter below than above, with the tint, the wind and the phase of its leaves."""

    def __init__(self, centre, radii, tint, wind, phase, flat=0.6, size=None):
        self.centre = Vector(centre)
        self.radii = Vector(radii)
        self.tint = tint
        self.wind = wind
        self.phase = phase
        self.flat = flat
        self.size = size  # of its cards; None: that of the crown

    def scaled(self, d):
        r = self.radii
        return Vector((d.x * r.x, d.y * r.y, d.z * r.z * (self.flat if d.z < 0 else 1)))

    def depth(self, p):
        """0 at the centre, 1 on the skin, more outside."""
        q = p - self.centre
        r = self.radii
        return Vector((q.x / r.x, q.y / r.y, q.z / (r.z * (self.flat if q.z < 0 else 1)))).length

    def normal(self, p):
        q = p - self.centre
        r = self.radii
        n = Vector((q.x / r.x**2, q.y / r.y**2, q.z / (r.z * (self.flat if q.z < 0 else 1)) ** 2))
        return n.normalized() if n.length > 1e-9 else UP.copy()


class Tree:
    """The vertices and triangles of one tree, each vertex with its uv, wind, normal and colour."""

    def __init__(self, name, seed, strip):
        self.name = name
        self.strip = strip
        self.rng = random.Random(seed)
        self.co, self.uv, self.wind, self.normal, self.color = [], [], [], [], []
        self.tris, self.slots = [], []
        self.puffs = []

    def vertex(self, co, uv, wind, normal, color):
        self.co.append((co.x, co.y, max(co.z, 0)))  # nothing reaches into the ground
        self.uv.append((uv[0], 1 - uv[1]))  # given from above, Blender counts v from below
        self.wind.append((min(1, max(0, wind[0])), 1 - wind[1]))
        self.normal.append(normal.normalized())
        self.color.append(color)
        return len(self.co) - 1

    def tri(self, a, b, c, slot):
        self.tris.append((a, b, c))
        self.slots.append(slot)

    # --- bark ---------------------------------------------------------------------------------------

    def tube(self, way, radius, rings, around, tint, wind=(0, 0), phase=0.0, turns=1, shape=None, strip=None, stretch=1.0, bias=1.0):
        """A tube along `way(t)` of radius `radius(t)`, `rings` rings of `around` points, crowded towards the foot
        by `bias` > 1. The strip of bark goes `turns` times around it and climbs in the proportion of the picture
        (`stretch` drags it out); v runs on past 1, as the strip closes from top to bottom. `shape(t, a)` swells
        the ring at the angle `a`. The wind grows from `wind[0]` at the foot to `wind[1]` at the end."""
        strip = self.strip if strip is None else strip
        u0, u1 = strip / 4 + BARK_INSET, (strip + 1) / 4 - BARK_INSET
        ts = [(k / rings) ** bias for k in range(rings + 1)]
        girth = 2 * math.pi * sum(radius(t) for t in ts) / len(ts) / turns
        per_metre = 1 / (girth * 2 * stretch)
        first = len(self.tris)
        side, along, v, before = None, None, self.rng.random(), None
        rows = []
        for t in ts:
            ahead = (way(min(1, t + 0.004)) - way(max(0, t - 0.004))).normalized()
            if side is None:
                side = ahead.cross(Vector((0, 1, 0)) if abs(ahead.y) < 0.9 else Vector((1, 0, 0))).normalized()
            else:
                side = along.rotation_difference(ahead) @ side
                side = (side - ahead * side.dot(ahead)).normalized()
                v += (way(t) - before).length * per_metre
            along, before = ahead, way(t)
            front = along.cross(side)
            row = []
            per_turn = around // turns
            for j in range(around + 1):
                a = 2 * math.pi * (j % around) / around
                out = side * math.cos(a) + front * math.sin(a)
                r = radius(t) * (shape(t, a) if shape else 1)
                p = before + out * r
                ids = []
                # a seam of the strip has its vertex twice, once at each end of the picture
                for u in {j % per_turn / per_turn, 1.0 if j and j % per_turn == 0 else j % per_turn / per_turn}:
                    ids.append((u, self.vertex(p, (lerp(u0, u1, u), 1 - v), (lerp(*wind, t**1.5), phase), out, tint(t))))
                row.append(sorted(ids))
            rows.append(row)
        for below, above in zip(rows, rows[1:]):
            for j in range(around):
                a, d = below[j][0][1], above[j][0][1]
                b, c = below[j + 1][-1][1], above[j + 1][-1][1]
                self.tri(a, b, c, BARK)
                self.tri(a, c, d, BARK)
        self.smooth(first)

    def smooth(self, first):
        """The normals of the triangles from `first` on, averaged over the vertices in one place."""
        sums = {}
        key = lambda i: tuple(round(c, 5) for c in self.co[i])
        for tri in self.tris[first:]:
            a, b, c = (Vector(self.co[i]) for i in tri)
            n = (b - a).cross(c - a)
            for i in tri:
                sums[key(i)] = sums.get(key(i), Vector()) + n
        for tri in self.tris[first:]:
            for i in tri:
                n = sums[key(i)]
                if n.length > 1e-12:
                    self.normal[i] = n.normalized()

    def limb(self, points, r0, r1, tint, wind, phase, rings=8, around=7, strip=None, power=1.0, stretch=1.0):
        way = curve(points)
        self.tube(way, lambda t: lerp(r0, r1, t**power), rings, around, tint, wind, phase, strip=strip, stretch=stretch)
        return way

    # --- leaves -------------------------------------------------------------------------------------

    def card(self, centre, front, size, up, cell, normal, wind, color, dome=0.14, aspect=1.0):
        """A card of `size` around `centre` facing `front`, the top of its picture towards `up`, its middle raised
        by `dome`: four triangles that show a body from the side. `normal(p)`, `wind(p)` and `color(p)` are asked
        for every vertex."""
        col, row = cell
        u0, u1 = col / 4 + CARD_INSET, (col + 1) / 4 - CARD_INSET
        v0, v1 = row / 4 + CARD_INSET, (row + 1) / 4 - CARD_INSET
        front = front.normalized()
        down = up - front * up.dot(front)
        down = (down if down.length > 1e-6 else front.orthogonal()).normalized() * -size * aspect
        right = down.cross(front).normalized() * -size
        # seen from the front, x to the right and y down
        right = front.cross(down).normalized() * size
        places = [(centre - right / 2 - down / 2, (u0, v0)), (centre + right / 2 - down / 2, (u1, v0)),
                  (centre + right / 2 + down / 2, (u1, v1)), (centre - right / 2 + down / 2, (u0, v1)),
                  (centre + front * size * dome, ((u0 + u1) / 2, (v0 + v1) / 2))]
        ids = [self.vertex(p, uv, wind(p), normal(p), color(p)) for p, uv in places]
        turn = ids[:4]
        for k in range(4):
            a, b = turn[k], turn[(k + 1) % 4]
            tri = (ids[4], b, a)
            pa, pb, pc = (Vector(self.co[i]) for i in tri)
            self.tri(*(tri if (pb - pa).cross(pc - pa).dot(front) > 0 else (ids[4], a, b)), LEAVES)

    def strip_card(self, points, sides, width, cell, columns, normal, wind, color, fold=0.0, flip=False):
        """A card bent along `points`, `sides` the direction across it at each: the picture `cell`, `columns` wide,
        lies with its left edge at the first point — or, with `flip`, with its top edge there. Its halves droop
        from the rib by the angle `fold`."""
        col, row = cell
        u0, u1 = col / 4 + CARD_INSET, (col + columns) / 4 - CARD_INSET
        v0, v1 = row / 4 + CARD_INSET, (row + 1) / 4 - CARD_INSET
        rows = []
        for k, (at, side) in enumerate(zip(points, sides)):
            f = k / (len(points) - 1)
            along = (points[min(k + 1, len(points) - 1)] - points[max(0, k - 1)]).normalized()
            front = along.cross(side).normalized()
            ids = []
            for y in (1, 0, -1):
                p = at + side * (width / 2 * y * math.cos(fold)) - front * (width / 2 * abs(y) * math.sin(fold))
                across = (1 - y) / 2
                uv = (lerp(u0, u1, across), lerp(v0, v1, f)) if flip else (lerp(u0, u1, f), lerp(v0, v1, across))
                ids.append(self.vertex(p, uv, wind(f), normal(p, f, y), color(f, y)))
            rows.append(ids)
        for a, b in zip(rows, rows[1:]):
            for j in range(2):
                self.tri(a[j], a[j + 1], b[j + 1], LEAVES)
                self.tri(a[j], b[j + 1], b[j], LEAVES)

    def cloud(self, centre, radii, tint, wind, phase, lumps=5, share=(0.46, 0.62), rise=(-0.25, 0.85), flat=0.6, size=None):
        """A puff and the smaller ones grown into its upper side."""
        rng = self.rng
        main = Puff(centre, radii, tint, wind, phase, flat, size)
        found = [main]
        start = rng.uniform(0, 6)
        for k in range(lumps):
            z = rng.uniform(*rise)
            d = polar(start + (k + rng.uniform(-0.2, 0.2)) * 2 * math.pi / lumps, math.sqrt(max(0, 1 - z * z)), z)
            part = rng.uniform(*share)
            at = main.centre + main.scaled(d) * (1.02 - part * 0.62)
            r = main.radii * part
            round_ = (r.x + r.y + r.z) / 3
            r = r.lerp(Vector((round_,) * 3), 0.55)
            found.append(Puff(at, r, times(tint, rng.uniform(0.9, 1.08)), min(1, wind * 1.08), phase, flat + 0.15, size))
        self.puffs += found
        return found

    def leaf_normal(self, p, own, crown, soft=0.25):
        """The normal of the skin at `p`: that of the puff, melted into those it touches, a little that of the
        whole crown."""
        total = Vector()
        for puff in self.near(own):
            w = math.exp(-((max(0, puff.depth(p) - 0.85) * 4.5) ** 2))
            if puff is own:
                w += 0.6
            total += puff.normal(p) * w
        return (total.normalized() * (1 - soft) + crown.normal(p) * soft).normalized()

    def near(self, own):
        if not hasattr(own, 'around'):
            reach = max(own.radii)
            own.around = [q for q in self.puffs if (q.centre - own.centre).length < reach + max(q.radii)]
        return own.around

    def clothe(self, crown, size, cells, cover=2.4, tilt=0.5, up=None, core=0.0, dome=0.14, sunk=0.93, jitter=0.12, below=1.0, only=None):
        """Lays cards on the skin of all puffs, leaving out what is buried in another one. `cover` is how many
        times the cards cover the skin, `tilt` the largest angle between card and skin."""
        rng = self.rng
        for puff in only or self.puffs:
            s = (puff.size or size)
            r = puff.radii
            area = 4 * math.pi * (((r.x * r.y) ** 1.6 + (r.x * r.z) ** 1.6 + (r.y * r.z) ** 1.6) / 3) ** (1 / 1.6)
            count = max(6, round(cover * area / (s * s * 0.5)))
            others = [q for q in self.near(puff) if q is not puff]
            start = rng.uniform(0, 6)
            for k in range(count):
                z = 1 - 2 * (k + 0.5) / count
                if z < -0.35 and rng.random() > below:
                    continue
                d = polar(start + k * GOLDEN + rng.uniform(-0.15, 0.15), math.sqrt(1 - z * z), z)
                p = puff.centre + puff.scaled(d) * sunk * rng.uniform(0.94, 1.05)
                if any(q.depth(p) < 0.8 for q in others):
                    continue
                n = puff.normal(p)
                axis = n.orthogonal()
                axis.rotate(Quaternion(n, rng.uniform(0, 2 * math.pi)))
                front = Quaternion(axis, rng.uniform(0.25, 1) * tilt) @ n
                own = s * rng.uniform(0.82, 1.16)
                wobble = Vector((rng.gauss(0, jitter), rng.gauss(0, jitter), rng.gauss(0, jitter)))
                shade = rng.uniform(0.86, 1.06)
                tint = times(puff.tint, shade)
                if up is None:
                    way = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1)))
                else:
                    way = up(d, rng)
                self.card(p, front, own, way, rng.choice(cells),
                          lambda q: self.leaf_normal(q, puff, crown) + wobble,
                          lambda q: (puff.wind * lerp(0.75, 1.1, min(1.2, puff.depth(q))), puff.phase),
                          lambda q: tint, dome=dome)
            if core:
                self.core(puff, core, cells[0], crown)

    def fringe(self, crown, size, cells, spacing, up=None, dome=0.1, only=None, low=-0.55):
        """Smaller cards that stand up from the skin: from the front hardly there, at the edge of the crown they
        break its outline into leaves."""
        rng = self.rng
        for puff in only or self.puffs:
            r = puff.radii
            area = 4 * math.pi * ((r.x + r.y + r.z) / 3) ** 2
            count = max(4, round(area / spacing**2))
            others = [q for q in self.near(puff) if q is not puff]
            for k in range(count):
                z = lerp(1, low, (k + 0.5) / count)
                d = polar(k * GOLDEN + rng.uniform(-0.3, 0.3), math.sqrt(1 - z * z), z)
                p = puff.centre + puff.scaled(d) * rng.uniform(0.98, 1.06)
                if any(q.depth(p) < 0.96 for q in others):
                    continue
                n = puff.normal(p)
                axis = n.orthogonal()
                axis.rotate(Quaternion(n, rng.uniform(0, 2 * math.pi)))
                front = Quaternion(axis, rng.uniform(0.7, 1.1)) @ n
                tint = times(puff.tint, rng.uniform(0.95, 1.12))
                self.card(p, front, size * rng.uniform(0.8, 1.2), up(d, rng) if up else n, rng.choice(cells),
                          lambda q: self.leaf_normal(q, puff, crown),
                          lambda q: (puff.wind * lerp(0.8, 1.2, min(1.3, puff.depth(q))), puff.phase), lambda q: tint, dome=dome)

    def core(self, puff, share, cell, crown):
        """A dark ball inside a puff, so that no light falls through the crown: it shows the dense middle of a
        cluster."""
        rings, around = 5, 8
        col, row = cell
        cu, cv = (col + 0.5) / 4, (row + 0.5) / 4
        rows = []
        for i in range(rings + 1):
            z = math.cos(math.pi * i / rings)
            ids = []
            for j in range(around):
                d = polar(2 * math.pi * (j + i * 0.5) / around, math.sqrt(max(0, 1 - z * z)), z)
                p = puff.centre + puff.scaled(d) * share
                n = self.leaf_normal(p, puff, crown)
                uv = (cu + d.x * 0.055 + 0.0, cv + (d.y + z) * 0.04)
                ids.append(self.vertex(p, uv, (puff.wind * 0.7, puff.phase), n, times(puff.tint, 0.5)))
            rows.append(ids)
        for a, b in zip(rows, rows[1:]):
            for j in range(around):
                k = (j + 1) % around
                for tri in ((a[j], b[j], b[k]), (a[j], b[k], a[k])):
                    x, y, z = (Vector(self.co[i]) for i in tri)
                    if (y - x).cross(z - x).length > 1e-9:
                        self.tri(*tri, LEAVES)

    # --- occlusion ----------------------------------------------------------------------------------

    def occlude(self, reach, strength=1.0, solid=0.82):
        """Tints each vertex colour by the share of the sky about its normal that the puffs, shrunk to `solid`,
        and the ground take away, near ones more than those at `reach`."""
        co = np.array(self.co)
        normals = np.array([tuple(n) for n in self.normal])
        k = np.arange(OCCLUSION_RAYS) + 0.5
        z = 1 - 2 * k / OCCLUSION_RAYS
        r = np.sqrt(1 - z * z)
        rays = np.stack([r * np.cos(k * GOLDEN), r * np.sin(k * GOLDEN), z], 1)
        centres = np.array([tuple(p.centre) for p in self.puffs])
        radii = np.array([(p.radii.x, p.radii.y, p.radii.z * (1 + p.flat) / 2) for p in self.puffs]) * solid
        occlusion = np.zeros(len(co))
        for start in range(0, len(co), 2000):
            p, n = co[start : start + 2000], normals[start : start + 2000]
            weight = np.clip(n @ rays.T + 0.25, 0, None)  # vertices × rays
            hidden = np.zeros_like(weight)
            for c, s in zip(centres, radii):
                q, d = (p - c) / s, rays / s
                a = (d * d).sum(1)[None]
                b = q @ d.T
                e = (q * q).sum(1)[:, None] - 1
                root = b * b - a * e
                t = np.where(e < 0, 0, np.where((root > 0) & (b < 0), (-b - np.sqrt(np.maximum(root, 0))) / a, reach))
                hidden = np.maximum(hidden, np.clip(1 - t / reach, 0, 1) ** 0.7)
            ground = np.where(rays[:, 2] < 0, -p[:, 2:] / np.minimum(rays[:, 2], -1e-6), 1e9)
            hidden = np.maximum(hidden, np.clip(1 - ground / 3, 0, 1) * 0.5)
            hidden = np.where(rays[:, 2] < -0.2, np.maximum(hidden, 0.35), hidden)  # less light from below
            occlusion[start : start + 2000] = (hidden * weight).sum(1) / weight.sum(1)
        slot_of = {}
        for tri, slot in zip(self.tris, self.slots):
            for i in tri:
                slot_of[i] = slot
        for i, o in enumerate(occlusion):
            o = min(1, o * strength)
            shade = LEAF_SHADE if slot_of.get(i) == LEAVES else BARK_SHADE
            self.color[i] = times(self.color[i], blend((1, 1, 1), shade, o))
        self.lit = 1 - occlusion

    # --- the object ---------------------------------------------------------------------------------

    def build(self, materials):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.co, [], self.tris)
        for material in materials:
            mesh.materials.append(material)
        mesh.polygons.foreach_set('material_index', self.slots)
        mesh.polygons.foreach_set('use_smooth', [True] * len(self.tris))
        index = [loop.vertex_index for loop in mesh.loops]
        for name, values in (('uv', self.uv), ('wind', self.wind)):
            layer = mesh.uv_layers.new(name=name)
            layer.data.foreach_set('uv', [c for i in index for c in values[i]])
        color = mesh.color_attributes.new(name='tint', type='BYTE_COLOR', domain='CORNER')
        color.data.foreach_set('color', [c for i in index for c in (*(min(1, v) for v in self.color[i]), 1)])
        mesh.color_attributes.active_color = color
        mesh.normals_split_custom_set([self.normal[i] for i in index])
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        size = [max(c[k] for c in self.co) - min(c[k] for c in self.co) for k in range(3)]
        print(f'{self.name}: {len(self.tris)} triangles ({self.slots.count(BARK)} bark), {len(self.co)} vertices, '
              f'{size[0]:.1f} × {size[2]:.1f} × {size[1]:.1f} m')


def plain(*color):
    return lambda t: color


# --- oak --------------------------------------------------------------------------------------------


def oak():
    tree = Tree('oak', 11, OAK)
    rng = tree.rng
    trunk = curve([(0, 0, 0), (0.06, 0.03, 0.9), (-0.1, 0.12, 1.9), (0.08, 0.05, 3.0), (0.2, 0.0, 3.9)])

    def girth(t):
        return 0.8 + 0.5 * math.exp(-t * 7) + 0.14 * smoothstep(0.55, 0.95, t)

    def gnarl(t, a):
        roots = math.exp(-t * 6.5) * 0.85 * max(0, math.cos(a * 3 + 0.6 + math.sin(a) * 0.9)) ** 2
        ridges = 0.075 * math.sin(a * 4 + t * 5) + 0.05 * math.sin(a * 7 - t * 9)
        knot = 0.2 * math.exp(-((t - 0.52) ** 2) / 0.008 - (math.atan2(math.sin(a - 2.4), math.cos(a - 2.4)) ** 2) / 0.12)
        return 1 + roots + ridges + knot

    def bark(t):
        return blend((0.66, 0.74, 0.42), (1, 0.95, 0.9), smoothstep(0.02, 0.32, t))

    tree.tube(trunk, girth, 16, 24, bark, turns=3, shape=gnarl, bias=1.5, wind=(0, 0.02))

    crown = Puff((0, 0, 6.4), (7.6, 7.3, 5.6), None, 0, 0)
    # (azimuth, distance, height, radii, lumps) of the clouds around, and the ones on top
    clouds = [
        (0.15, 5.1, 6.6, (2.5, 2.3, 1.75), 6),
        (1.15, 4.6, 7.5, (2.4, 2.5, 1.8), 6),
        (2.1, 5.2, 6.0, (2.35, 2.2, 1.6), 6),
        (3.2, 5.0, 7.1, (2.6, 2.4, 1.85), 6),
        (4.25, 4.8, 5.9, (2.3, 2.3, 1.55), 6),
        (5.3, 4.7, 7.3, (2.5, 2.4, 1.8), 6),
        (0.7, 1.9, 9.3, (2.7, 2.6, 2.1), 7),
        (3.6, 1.9, 9.6, (2.6, 2.6, 2.1), 7),
        (5.2, 0.6, 8.2, (2.4, 2.4, 1.7), 0),
    ]
    warm, cool = (1.0, 0.98, 0.72), (0.74, 0.95, 0.86)
    for k, (azimuth, distance, height, radii, lumps) in enumerate(clouds):
        phase = (k * 0.37) % 1
        centre = polar(azimuth, distance, height)
        rank = smoothstep(5.5, 9.8, height)
        tint = times(blend(cool, warm, min(1, max(0, rank + rng.uniform(-0.25, 0.25)))), lerp(0.78, 1.0, rank) * rng.uniform(0.92, 1.04))
        wind = 0.45 + 0.35 * min(1, distance / 5)
        tree.cloud(centre, radii, tint, wind, phase, lumps, flat=0.62)
        if not lumps:
            continue
        # a limb: it leaves the trunk low, kinks twice and dives into its cloud
        out = polar(azimuth)
        side = UP.cross(out)
        root = trunk(rng.uniform(0.72, 0.9))
        bend = rng.uniform(0.55, 0.85) * (1 if k % 2 else -1)
        end = centre + UP * -0.35 - out * 0.3
        low = min(root.z + 0.9, end.z - 0.4)
        points = [root - out * 0.1, root + out * distance * 0.22 + side * bend * 0.5 + UP * (low - root.z) * 0.75,
                  root.lerp(end, 0.52) + side * bend + UP * (-0.35 if distance > 3 else 0.2), root.lerp(end, 0.8) - side * bend * 0.35 + UP * 0.12, end]
        way = tree.limb(points, 0.46 if distance > 3 else 0.4, 0.09, plain(0.9, 0.86, 0.84), (0.02, wind * 0.75), phase, rings=11, around=9, power=0.75, stretch=1.6)
        for s in (0.5, 0.68):
            at = way(s)
            to = centre + polar(azimuth + rng.choice((-1, 1)) * rng.uniform(0.8, 1.6), radii[0] * 0.6, rng.uniform(-0.1, 0.5))
            tree.limb([at, at.lerp(to, 0.5) + UP * 0.25 + side * rng.uniform(-0.2, 0.2), to], 0.14, 0.04, plain(0.85, 0.82, 0.82),
                      (wind * 0.75 * s**1.5, wind * 0.75), phase, rings=4, around=5, stretch=1.6)
    # one bare stub, where a limb broke off long ago
    at = trunk(0.62)
    tree.limb([at, at + Vector((0.55, -0.75, 0.28)), at + Vector((0.8, -1.1, 0.75))], 0.24, 0.1, plain(0.86, 0.82, 0.82), (0, 0), 0, rings=3, around=7)

    tree.clothe(crown, 1.75, [(0, 2), (1, 2)], cover=1.45, tilt=0.65, core=0.72, below=0.7)
    tree.fringe(crown, 1.15, [(0, 2), (1, 2)], 1.25)
    tree.occlude(3.6, 1.15)
    return tree


# --- birch ------------------------------------------------------------------------------------------


def birch():
    tree = Tree('birch', 23, BIRCH)
    rng = tree.rng
    crown = Puff((0.2, 0, 6.6), (2.6, 2.5, 4.6), None, 0, 0, flat=1)
    stems = [
        (curve([(0, 0, 0), (-0.1, 0.05, 2), (-0.02, -0.06, 4.4), (0.22, 0.02, 7), (0.16, 0.05, 9.4), (0.3, 0.05, 10.7)]), 0.17, 10.7, 30, 0.0),
        (curve([(0.16, 0.04, 0), (0.55, 0.18, 1.5), (0.92, 0.14, 3.6), (1.05, 0.3, 5.6), (1.3, 0.3, 8.1)]), 0.115, 8.1, 15, 2.0),
    ]

    def bark(t):
        return blend((0.58, 0.52, 0.55), (1, 1, 1), smoothstep(0, 0.09, t))

    def curtain(p, o, puff, width, fall, tint, wind):
        """A veil of strands from `p`, out along `o` a little and down."""
        points = [curve([p, p + o * width * 0.3 - UP * fall * 0.3, p + o * width * 0.36 - UP * fall])(x) for x in (0, 0.28, 0.62, 1)]
        tree.strip_card(points, [UP.cross(o)] * 4, width, (rng.choice((2, 3)), 0), 1,
                        lambda q, f, y: tree.leaf_normal(q, puff, crown, 0.4) + o * 0.2,
                        lambda f: (lerp(wind, min(1, wind + 0.45), f), puff.phase),
                        lambda f, y: times(tint, lerp(0.9, 1.06, f)), fold=0.35, flip=True)

    for n, (way, r, height, count, turn) in enumerate(stems):
        tree.tube(way, lambda t: lerp(r, 0.018, t**0.85) + 0.1 * math.exp(-t * height / 0.28), 20, 9, bark, wind=(0, 0.3), bias=1.15)
        low = 2.7 if n == 0 else 3.2
        for k in range(count):
            f = (k + rng.uniform(0.2, 0.8)) / count
            z = lerp(low, height - 0.15, f)
            root = way(at_height(way, z))
            azimuth = turn + k * GOLDEN + rng.uniform(-0.3, 0.3)
            if n:  # the second stem leans out and leaves the side of the first one alone
                azimuth = 0.2 + math.sin(azimuth) * 1.9
            # longest a little below the middle, so the crown is an egg
            reach = (0.35 + 1.75 * math.sin(math.pi * min(1, 0.2 + f * 0.78)) ** 0.9) * rng.uniform(0.7, 1.12) * (0.8 if n else 1)
            rise = lerp(0.7, 1.2, f) * reach * rng.uniform(0.7, 1)
            out = polar(azimuth)
            side = UP.cross(out)
            phase = rng.random()
            tip = root + out * reach + UP * rise * 0.7
            wind = 0.35 + 0.35 * min(1, reach / 2.2)
            branch = tree.limb([root, root + out * reach * 0.45 + UP * rise * 0.62 + side * rng.uniform(-0.12, 0.12), tip + UP * 0.03, tip + out * 0.3 - UP * 0.4],
                               0.05 * lerp(1, 0.45, f), 0.012, plain(0.62, 0.55, 0.56), (0.1 * f, wind), phase, rings=4, around=4, stretch=2)

            warmth = rng.uniform(0, 1) * 0.7 + 0.3 * f
            tint = times(blend((0.72, 0.95, 0.72), (1.0, 0.97, 0.7), warmth), rng.uniform(0.86, 1.0))
            spread = rng.uniform(0.5, 0.72) * lerp(1.12, 0.7, f)
            tall = spread * rng.uniform(1.5, 1.9)
            puff = Puff(tip - UP * tall * 0.45, (spread, spread, tall), tint, wind, phase, flat=1)
            tree.puffs.append(puff)
            golden = rng.random() < 0.18

            # veils along the branch, from both its sides, and strands that hang on out of the foot of the puff
            for s in (0.5, 0.75, 0.95):
                for turned in (-1, 1):
                    o = polar(azimuth + turned * rng.uniform(0.5, 1.5) * (1 if s < 0.9 else 0.6))
                    own = times(tint, rng.uniform(0.84, 1.06))
                    curtain(branch(s) - UP * tall * rng.uniform(0.1, 0.5) * s, o, puff, spread * rng.uniform(1.0, 1.4),
                            tall * lerp(0.75, 1.25, s) * rng.uniform(0.75, 1.15), own, wind * lerp(0.6, 1, s))
            # sprigs all over the puff, the lower ones hanging, so that no veil shows a hem
            for i in range(15):
                z_ = 0.97 - 1.5 * i / 14
                d = polar(i * GOLDEN + azimuth, math.sqrt(1 - z_ * z_), z_)
                at = puff.centre + puff.scaled(d) * rng.uniform(0.62, 0.92)
                own = times(tint, rng.uniform(0.92, 1.1))
                front = d * Vector((1, 1, 0.35)) + Vector((rng.gauss(0, 0.45), rng.gauss(0, 0.45), rng.gauss(0, 0.15)))
                tree.card(at, front, spread * rng.uniform(1.05, 1.5), UP + d * 0.25 + polar(rng.uniform(0, 6), 0.3), (1 if golden or rng.random() < 0.12 else 0, 0),
                          lambda q: tree.leaf_normal(q, puff, crown, 0.35), lambda q: (wind, phase), lambda q, own=own: own)
    tree.occlude(1.5, 0.9, solid=0.7)
    return tree


# --- spruce -----------------------------------------------------------------------------------------


def spruce():
    tree = Tree('spruce', 31, GREY)
    rng = tree.rng
    height = 15.0
    way = curve([(0, 0, 0), (0.04, 0.02, 4), (0, 0.05, 8), (0.05, 0.02, 12), (0.02, 0, height - 0.5)])
    tree.tube(way, lambda t: lerp(0.27, 0.02, t**0.9) + 0.16 * math.exp(-t * height / 0.35), 14, 9,
              plain(0.62, 0.42, 0.36), wind=(0, 0.25), bias=1.2)
    low, high = 2.0, height - 1.1
    z, tier = low, 0
    while z < high:
        f = (z - low) / (high - low)
        reach = lerp(4.5, 0.75, f**0.84) * rng.uniform(0.94, 1.05) * (0.92 if tier == 0 else 1)
        count = max(5, round(2 * math.pi * reach / lerp(1.7, 0.75, f)))
        turn = rng.uniform(0, 6)
        start = way(at_height(way, z))
        phase = rng.random()
        # what the occlusion is cast against: the heart of the tier
        tree.puffs.append(Puff(start - UP * reach * 0.3, (reach * 0.66, reach * 0.66, reach * 0.3 + 0.1), None, 0.3, phase, flat=1))
        for i in range(count):
            for under in (True, False):
                azimuth = turn + (i + (0.5 if under else 0) + rng.uniform(-0.2, 0.2)) * 2 * math.pi / count
                length = reach * rng.uniform(0.84, 1.14) * (0.86 if under else 1)
                e = lerp(0.22, 0.6, f**1.6) - (0.3 if under else 0) + rng.uniform(-0.09, 0.09)
                n = 4
                at = start + UP * rng.uniform(-0.12, 0.12) - UP * (0.1 * reach if under else 0)
                out = polar(azimuth)
                points = [at.copy()]
                for k in range(1, n + 1):
                    s = (k - 0.5) / n
                    # out, sinking under its own weight, and up again at the tip
                    pitch = e - 1.15 * smoothstep(0, 0.75, s) * lerp(1, 0.7, f) + 0.3 * smoothstep(0.75, 1, s)
                    at = at + (out * math.cos(pitch) + UP * math.sin(pitch)) * (length / n)
                    points.append(at.copy())
                side = out.cross(UP)
                tone = rng.uniform(0.86, 1.06) * (0.7 if under else 1)
                own = times(blend((0.72, 0.92, 1.0), (0.98, 1.0, 0.84), min(1, max(0, f + rng.uniform(-0.35, 0.35)))), tone)
                wind = lerp(0.35, 0.8, f)
                # a bough is a back: its middle looks up, its halves to their sides, its tip out
                normal = lambda p, s, y, out=out, side=side: UP * lerp(1.1, 0.5, s) + out * lerp(0.4, 1.0, s) + side * (0.45 * y)
                tree.strip_card(points, [side] * (n + 1), length * lerp(0.7, 0.9, f) * rng.uniform(0.92, 1.1), (rng.choice((0, 2)), 1), 2, normal,
                                lambda s: (wind * s**1.3, phase),
                                lambda s, y, own=own: times(own, lerp(0.5, 1.05, smoothstep(0.02, 0.8, s))), fold=0.3 if not under else 0.45)
        z += lerp(1.12, 0.55, f) * rng.uniform(0.92, 1.08)
        tier += 1
    # the leader: three small boughs standing up around the top
    top = way(1) - UP * 0.7
    for k in range(5):
        out = polar(k * 2 * math.pi / 5 + 0.4)
        long = 1.5 if k == 0 else rng.uniform(0.75, 0.95)
        lean = 0.02 if k == 0 else 0.5
        points = [top + out * lean * s * long + UP * long * s * (1 - 0.35 * lean) for s in (0, 0.33, 0.66, 1)]
        tree.strip_card(points, [UP.cross(out)] * 4, 0.42, (0, 1), 2, lambda p, s, y, out=out: out + UP * (0.5 + s),
                        lambda s: (0.8, 0.5), lambda s, y: times((0.98, 1, 0.84), lerp(0.8, 1, s)), fold=0.5)
    tree.occlude(1.5, 0.85, solid=0.9)
    tree.puffs = []
    return tree


# --- pine -------------------------------------------------------------------------------------------


def pine():
    tree = Tree('pine', 47, PINE)
    rng = tree.rng
    trunk = curve([(0, 0, 0), (0.22, 0.05, 1.8), (0.1, -0.12, 3.9), (-0.42, -0.1, 6.0), (-0.3, 0.2, 7.9), (0.35, 0.25, 9.6), (0.55, 0.1, 11.3)])

    def bark(t):
        # grey plates below, the orange skin of a Scots pine above
        return blend((0.36, 0.42, 0.52), (1, 0.98, 0.95), smoothstep(0.18, 0.55, t))

    def shape(t, a):
        return 1 + 0.06 * math.sin(a * 3 + t * 8) + math.exp(-t * 26) * 0.5 * max(0, math.cos(a * 2.0 + 0.5)) ** 2

    tree.tube(trunk, lambda t: lerp(0.33, 0.11, t**0.9) + 0.12 * math.exp(-t * 28), 24, 12, bark, wind=(0, 0.12), shape=shape, bias=1.1)
    crown = Puff((0.2, 0.1, 9.2), (3.8, 3.6, 3.8), None, 0, 0)
    # height on the trunk, azimuth, distance, rise, radii
    pads = [
        (5.6, 3.5, 2.5, 0.5, (1.15, 1.0, 0.5), 4),
        (7.0, 0.2, 3.0, 0.75, (1.6, 1.35, 0.68), 5),
        (7.7, 2.5, 2.7, 0.9, (1.5, 1.4, 0.66), 5),
        (8.4, 4.6, 2.7, 0.95, (1.65, 1.4, 0.72), 5),
        (9.1, 1.2, 2.5, 1.1, (1.45, 1.4, 0.66), 5),
        (9.5, 3.4, 2.4, 1.3, (1.55, 1.45, 0.72), 5),
        (10.0, 5.7, 2.1, 1.35, (1.5, 1.4, 0.72), 5),
        (10.8, 2.0, 1.0, 1.35, (1.55, 1.5, 0.8), 6),
        (11.0, 4.9, 0.75, 1.0, (1.6, 1.5, 0.85), 5),
    ]
    for k, (z, azimuth, distance, rise, radii, lumps) in enumerate(pads):
        root = trunk(at_height(trunk, z))
        out = polar(azimuth)
        side = UP.cross(out)
        phase = (k * 0.41 + 0.1) % 1
        centre = root + out * distance + UP * rise
        rank = k / (len(pads) - 1)
        tint = times(blend((0.72, 0.92, 0.92), (1, 0.98, 0.74), min(1, max(0, rank + rng.uniform(-0.3, 0.2)))), rng.uniform(0.88, 1))
        wind = 0.3 + 0.3 * min(1, distance / 2.5) + 0.1 * rank
        tree.cloud(centre, radii, tint, wind, phase, lumps, share=(0.44, 0.6), rise=(-0.05, 0.6), flat=0.5)
        bend = rng.uniform(0.2, 0.45) * (1 if k % 2 else -1)
        end = centre - UP * 0.12
        points = [root, root + out * distance * 0.35 + UP * rise * 0.12 + side * bend, root.lerp(end, 0.72) - side * bend * 0.4 + UP * -0.1, end]
        limb = tree.limb(points, lerp(0.13, 0.09, rank), 0.035, plain(0.98, 0.9, 0.88), (0.05, wind * 0.75), phase, rings=8, around=6, stretch=1.4)
        for s in (0.55, 0.75):
            at = limb(s)
            to = centre + polar(azimuth + rng.choice((-1, 1)) * rng.uniform(0.9, 1.7), radii[0] * 0.55, 0)
            tree.limb([at, at.lerp(to, 0.5) - UP * 0.08, to], 0.045, 0.018, plain(0.95, 0.88, 0.86), (wind * 0.75 * s**1.5, wind * 0.75), phase, rings=3, around=4, stretch=1.4)
    # dead stubs along the bare trunk
    for z, azimuth, long in ((3.4, 1.0, 0.7), (4.4, 4.4, 0.95), (5.0, 0.3, 0.55), (6.3, 5.3, 1.1)):
        at = trunk(at_height(trunk, z))
        out = polar(azimuth)
        tree.limb([at, at + out * long * 0.6 + UP * 0.02, at + out * long + UP * long * 0.3], 0.05, 0.014, plain(0.5, 0.52, 0.6), (0, 0.05), 0, rings=3, around=4)
    tree.clothe(crown, 1.05, [(0, 3), (1, 3)], cover=1.55, tilt=0.65, core=0.68, below=0.75, dome=0.18)
    tree.fringe(crown, 0.72, [(0, 3), (1, 3)], 0.72)
    tree.occlude(2.2, 1.0)
    return tree


# --- rowan ------------------------------------------------------------------------------------------


def rowan():
    tree = Tree('rowan', 59, GREY)
    rng = tree.rng
    foot = curve([(0, 0, 0), (0.05, 0.02, 0.6), (0.0, 0.03, 1.3), (0.04, 0, 1.75)])
    bark = lambda t: blend((0.66, 0.62, 0.56), (1, 0.93, 0.9), smoothstep(0, 0.2, t))
    tree.tube(foot, lambda t: 0.125 + 0.1 * math.exp(-t * 9), 8, 9, bark, wind=(0, 0.05))
    crown = Puff((0, 0, 3.9), (2.2, 2.2, 2.1), None, 0, 0, flat=1)
    places = [(0, 0, 5.0, 1.05), (0.3, 1.25, 4.1, 0.95), (1.5, 1.2, 3.5, 0.92), (2.6, 1.3, 4.2, 0.95), (3.7, 1.25, 3.4, 0.9),
              (4.6, 1.2, 4.3, 0.92), (5.6, 1.3, 3.3, 0.88), (2.0, 0.6, 4.8, 0.85), (5.2, 0.5, 3.6, 1.0)]
    for k, (azimuth, distance, z, r) in enumerate(places):
        phase = (k * 0.29) % 1
        centre = polar(azimuth, distance, z)
        tint = times(blend((0.76, 0.95, 0.88), (1, 0.98, 0.72), min(1, max(0, (z - 3.2) / 1.8 + rng.uniform(-0.3, 0.3)))), rng.uniform(0.9, 1))
        wind = 0.45 + 0.2 * distance / 1.3
        tree.cloud(centre, (r, r, r * 0.88), tint, wind, phase, 4, share=(0.42, 0.56), rise=(-0.4, 0.8), flat=0.8)
        root = foot(rng.uniform(0.75, 1))
        tree.limb([root, root.lerp(centre, 0.35) + polar(azimuth + 0.8, 0.16) + UP * 0.05, root.lerp(centre, 0.7) - polar(azimuth + 0.8, 0.12), centre], 0.08, 0.02, plain(1, 0.93, 0.9), (0.04, wind * 0.75), phase, rings=6, around=6, stretch=1.5)
    tree.clothe(crown, 0.85, [(2, 2), (3, 2)], cover=1.45, tilt=0.65, core=0.7)
    tree.fringe(crown, 0.58, [(2, 2), (3, 2)], 0.58)
    # the berries: bunches that hang out of the leaves, more of them low and at the sides
    bunches = []
    tries = 0
    while len(bunches) < 74 and tries < 4000:
        tries += 1
        puff = rng.choice(tree.puffs)
        z = rng.uniform(-0.75, 0.55)
        d = polar(rng.uniform(0, 2 * math.pi), math.sqrt(1 - z * z), z)
        p = puff.centre + puff.scaled(d) * 1.2
        if any(q.depth(p) < 1.12 for q in tree.puffs if q is not puff) or any((p - b).length < 0.36 for b in bunches):
            continue
        bunches.append(p)
        front = (d + crown.normal(p) * 0.5) * Vector((1, 1, 0.35))
        shade = rng.uniform(0.85, 1)
        tree.card(p - UP * 0.08, front, rng.uniform(0.36, 0.5), UP + polar(rng.uniform(0, 6), 0.2), (3, 3), lambda q: tree.leaf_normal(q, puff, crown) + front.normalized() * 0.5,
                  lambda q: (min(1, puff.wind + 0.15), puff.phase), lambda q: (shade, shade * 0.96, shade * 0.96), dome=0.08)
    tree.occlude(1.5, 0.95)
    return tree


# --- juniper ----------------------------------------------------------------------------------------


def juniper():
    tree = Tree('juniper', 61, GREY)
    rng = tree.rng
    crown = Puff((0, 0, 0.45), (1.0, 0.95, 1.1), None, 0, 0, flat=1)
    # a low heap of a bush, and out of it pointed shoots, all of them reaching for the light
    heap = [((0, 0, 0.5), (0.55, 0.52, 0.56)), ((0.42, 0.12, 0.36), (0.42, 0.4, 0.4)), ((-0.4, 0.2, 0.34), (0.42, 0.42, 0.38)),
            ((0.02, -0.42, 0.34), (0.44, 0.4, 0.38)), ((-0.05, 0.45, 0.32), (0.4, 0.38, 0.34))]
    for k, (centre, radii) in enumerate(heap):
        tree.puffs.append(Puff(centre, radii, times((0.8, 0.95, 0.96), rng.uniform(0.76, 0.86)), 0.3, (k * 0.23) % 1, flat=1, size=0.4))
    upward = lambda d, rng: UP * 1.5 + Vector((d.x, d.y, 0)) * 0.8 + polar(rng.uniform(0, 6), 0.35)
    tree.clothe(crown, 0.4, [(2, 3)], cover=1.8, tilt=0.7, core=0.8, up=upward, dome=0.2, below=0.4)
    shoots = 30
    for k in range(shoots):
        f = (k + 0.5) / shoots
        azimuth = k * GOLDEN
        lean = 1.25 * f**0.7
        way = polar(azimuth, math.sin(lean), math.cos(lean))
        foot = Vector((0, 0, 0.36)) + Vector((way.x * 0.58, way.y * 0.58, way.z * 0.42))
        long = lerp(0.86, 0.5, f) * rng.uniform(0.82, 1.15)
        rise = (way * Vector((0.8, 0.8, 1)) + UP * 0.45).normalized()
        phase = rng.random()
        tint = times(blend((0.8, 0.95, 0.96), (1, 1, 0.8), rng.random()), rng.uniform(0.88, 1.05))
        middle = foot + rise * long * 0.42
        puff = Puff(middle, (0.17, 0.17, long * 0.5), tint, 0.5, phase, flat=1)
        if k % 3 == 0:
            tree.puffs.append(puff)
        # three flames around the shoot, each looking out, their points together
        for j in range(3):
            o = polar(azimuth + j * 2 * math.pi / 3)
            o = (o - rise * o.dot(rise)).normalized()
            tree.card(middle + o * 0.05, o, long * 0.78, rise, (2, 3),
                      lambda q, o=o: (o * 0.7 + (q - Vector((0, 0, 0.3))).normalized()).normalized(),
                      lambda q: (lerp(0.3, 1, smoothstep(-0.5, 0.5, (q - middle).dot(rise) / long)), phase),
                      lambda q: times(tint, lerp(0.55, 1.1, smoothstep(-0.45, 0.4, (q - middle).dot(rise) / long))), dome=0.12, aspect=1.25)
    for k in range(4):
        tree.limb([(0, 0, 0), polar(k * 1.7, 0.1, 0.16), polar(k * 1.7, 0.3, 0.42)], 0.045, 0.02, plain(0.6, 0.45, 0.4), (0, 0.3), 0, rings=2, around=5)
    tree.occlude(0.7, 0.9)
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
    materials = [painted('bark', 'bark.webp'), painted('leaves', 'leaves.webp', cutoff=0.4, both=True)]
    for grow in (birch, spruce, pine, rowan, oak, juniper):
        grow().build(materials)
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
