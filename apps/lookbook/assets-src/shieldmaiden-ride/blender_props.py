"""Runs inside Blender: builds the props of shieldmaiden-ride and exports them as one `.glb`:
`runestone`, `boulder_a`, `boulder_b`, `boulder_c`, `target`, `fence`, `longhouse` and `longship`.

    blender -b --factory-startup --python blender_props.py -- <dir>

Reads `<dir>/props.webp` and `<dir>/rune.webp`, painted by `paint-props.mjs`, and writes
`<dir>/props.glb`.

Stones are cut, not sculpted: a block, and planes that slice pieces off it, their edges broken by a
narrow bevel, so that the cel light meets a few big faces. Everything made of wood is made of single
boards, each with a place of its own on the atlas and a tint of its own. The vertex colours carry the
tints and the ambient occlusion, cast by rays against the prop itself, and no sun.

Units are metres, Blender's z up becomes glTF's y up, and what faces -y here faces +z there.
"""

import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import tessellate_polygon

REQUIRED = (5, 3)
if bpy.app.version[:2] != REQUIRED:
    sys.exit(f'Blender {REQUIRED} expected, this is {bpy.app.version_string}')

OUT = sys.argv[sys.argv.index('--') + 1]
UP = Vector((0, 0, 1))
GOLDEN = math.pi * (3 - math.sqrt(5))
PROPS, RUNE = range(2)

# places on props.webp in pixels: left, top, width, height
ATLAS = 2048
GRANITE = (0, 0, 1024, 1024)
WARM, SILVER, TAR, SPLIT = ((1024, 128 * k, 1024, 128) for k in range(4))
TURF, MOSS = (1024, 512, 512, 512), (1536, 512, 512, 512)
FACE, STRAW = (0, 1024, 512, 512), (512, 1024, 512, 256)
SHIELDS = [(1024 + 256 * k, 1024, 256, 256) for k in range(4)]
BAND = (1024, 1280, 1024, 128)
GOLD, IRON, ROPE, RED, DARK, CREAM, BLUE, LOG = ((1024 + 128 * k + 12, 1420, 104, 104) for k in range(8))
SAIL = (0, 1536, 1024, 512)
PIXELS_PER_METRE = 256  # of a board along its length, and of stone

SHADE = (0.24, 0.24, 0.36)  # what full occlusion leaves of a colour, linear
RAYS = 48


def lerp(a, b, t):
    return a + (b - a) * t


def smoothstep(a, b, x):
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def times(a, b):
    return tuple(x * y for x, y in zip(a, b)) if isinstance(b, tuple) else tuple(x * b for x in a)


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


def on(place, u, v):
    """A point of a place on the atlas, u and v from its top left, 0 to 1."""
    x, y, w, h = place
    inset = 1.5
    return ((x + inset + u * (w - 2 * inset)) / ATLAS, 1 - (y + inset + v * (h - 2 * inset)) / ATLAS)


class Prop:
    def __init__(self, name, seed):
        self.name = name
        self.rng = random.Random(seed)
        self.co, self.uv, self.normal, self.color, self.tris, self.slots = [], [], [], [], [], []

    def vertex(self, co, uv, normal, color):
        self.co.append((co.x, co.y, max(0, co.z)))
        self.uv.append(uv)
        self.normal.append(normal.normalized())
        self.color.append(color)
        return len(self.co) - 1

    def face(self, points, uvs, color=(1, 1, 1), normals=None, slot=PROPS, both=False):
        """A flat, convex face, its corners in turn; `color` is one colour or one for each corner."""
        n = (points[1] - points[0]).cross(points[-1] - points[0])
        if n.length < 1e-10:
            n = (points[2] - points[0]).cross(points[-1] - points[0])
        if n.length < 1e-10:
            return
        colors = color if isinstance(color, list) else [color] * len(points)
        for side in (1, -1) if both else (1,):
            ids = [self.vertex(p, uv, (normals[i] if normals else n) * side, c) for i, (p, uv, c) in enumerate(zip(points, uvs, colors))]
            for k in range(1, len(ids) - 1):
                tri = (ids[0], ids[k], ids[k + 1])
                self.tris.append(tri if side > 0 else tri[::-1])
                self.slots.append(slot)

    # --- wood ---------------------------------------------------------------------------------------

    def board(self, a, b, across, thick, place=WARM, tint=(1, 1, 1), ends=True, back=True, taper=1.0):
        """A board from `a` to `b`: `across` its full width as a vector, `thick` its full depth as a vector."""
        rng = self.rng
        along = b - a
        long = min(0.98, along.length * PIXELS_PER_METRE / place[2]) if place[2] > 200 else 1
        u0 = rng.uniform(0, 1 - long)
        tint = times(tint, rng.uniform(0.86, 1.04))
        h, t = across / 2, thick / 2
        ring = [(-1, -1), (1, -1), (1, 1), (-1, 1)]  # across, thick
        foot = [a + h * x + t * y for x, y in ring]
        head = [b + (h * x + t * y) * taper for x, y in ring]
        if (foot[1] - foot[0]).cross(foot[3] - foot[0]).dot(along) > 0:
            foot, head, ring = foot[::-1], head[::-1], ring[::-1]
        for k in range(4):
            j = (k + 1) % 4
            wide = ring[k][0] != ring[j][0]
            if not back and wide and ring[k][1] < 0:
                continue
            v0, v1 = (0.02, 0.98) if wide else (0.0, 0.14)
            pts = [foot[k], head[k], head[j], foot[j]]
            uvs = [on(place, u0, v0), on(place, u0 + long, v0), on(place, u0 + long, v1), on(place, u0, v1)]
            self.face(pts, uvs, tint if wide else times(tint, 0.86))
        if ends:
            corner = [on(LOG, *c) for c in ((0, 0), (1, 0), (1, 1), (0, 1))]
            self.face(foot, corner, times(tint, 0.9))
            self.face(head[::-1], corner, times(tint, 0.9))

    def log(self, way, radius, rings, around, place=WARM, tint=(1, 1, 1), caps=True, flat=1.0, squash=None):
        """A round timber or a rope along `way(t)` of radius `radius(t)`; `squash` is a direction it is thinner in
        by `flat`."""
        rng = self.rng
        rows, side, along, far, before = [], None, None, 0.0, None
        tint = times(tint, rng.uniform(0.92, 1.04))
        scale_ = PIXELS_PER_METRE / place[2]
        u0 = rng.uniform(0, 0.3)
        for k in range(rings + 1):
            t = k / rings
            ahead = (way(min(1, t + 0.01)) - way(max(0, t - 0.01))).normalized()
            if side is None:
                side = ahead.orthogonal().normalized()
            else:
                side = along.rotation_difference(ahead) @ side
                side = (side - ahead * side.dot(ahead)).normalized()
                far += (way(t) - before).length * scale_
            along, before = ahead, way(t)
            front = along.cross(side)
            row = []
            for j in range(around + 1):
                a = 2 * math.pi * (j % around) / around
                out = side * math.cos(a) + front * math.sin(a)
                step = out * radius(t)
                if squash:
                    step -= squash * step.dot(squash) * (1 - flat)
                u = (u0 + far) % 2
                row.append((before + step, on(place, u if u <= 1 else 2 - u, 0.03 + 0.94 * j / around), out))
            rows.append(row)
        ids = [[self.vertex(p, uv, n, tint) for p, uv, n in row] for row in rows]
        for a, b in zip(ids, ids[1:]):
            for j in range(around):
                self.tris += [(a[j], a[j + 1], b[j + 1]), (a[j], b[j + 1], b[j])]
                self.slots += [PROPS, PROPS]
        if caps:
            for row, turn in ((rows[0], -1), (rows[-1], 1)):
                pts = [p for p, _, _ in row[:-1]][::turn]
                uvs = [on(LOG, 0.5 + 0.45 * math.cos(2 * math.pi * j / around), 0.5 + 0.45 * math.sin(2 * math.pi * j / around)) for j in range(around)]
                self.face(pts, uvs, tint)

    def carved(self, outline, at, ahead, up, thick, place, tint=(1, 1, 1), rim=GOLD, eye=None):
        """A flat carving sawn out along `outline` (forwards, up), both faces and the rim; `eye` its place on it."""
        across = ahead.cross(up).normalized() * thick / 2
        flat = [Vector((x, y, 0)) for x, y in outline]
        lo = [min(p[k] for p in outline) for k in range(2)]
        hi = [max(p[k] for p in outline) for k in range(2)]
        put = lambda p, s: at + ahead * p[0] + up * p[1] + across * s
        uv = lambda p: on(place, 0.1 + 0.5 * (p[1] - lo[1]) / (hi[1] - lo[1]), (p[0] - lo[0]) / (hi[0] - lo[0]))
        for tri in tessellate_polygon([flat]):
            for s in (1, -1):
                pts = [put(outline[i], s) for i in tri]
                uvs = [uv(outline[i]) for i in tri]
                if (pts[1] - pts[0]).cross(pts[2] - pts[0]).dot(across * s) < 0:
                    pts, uvs = pts[::-1], uvs[::-1]
                self.face(pts, uvs, tint)
        area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(outline, outline[1:] + outline[:1]))
        ring = outline if area > 0 else outline[::-1]
        for a, b in zip(ring, ring[1:] + ring[:1]):
            pts = [put(a, -1), put(b, -1), put(b, 1), put(a, 1)]
            out = (ahead * (b[1] - a[1]) - up * (b[0] - a[0]))
            if (pts[1] - pts[0]).cross(pts[3] - pts[0]).dot(out) < 0:
                pts = pts[::-1]
            self.face(pts, [on(rim, *c) for c in ((0, 0), (0.6, 0), (0.6, 0.6), (0, 0.6))])
        if eye:
            x, y, r = eye
            for s in (1, -1):
                for size, place_, lift in ((r, GOLD, 1.12), (r * 0.5, DARK, 1.24)):
                    turn = [(x + size * math.cos(k * math.pi / 4), y + size * math.sin(k * math.pi / 4)) for k in range(8)]
                    pts = [put(p, s * lift) for p in turn]
                    if (pts[1] - pts[0]).cross(pts[2] - pts[0]).dot(across * s) < 0:
                        pts = pts[::-1]
                    self.face(pts, [on(place_, 0.5, 0.5)] * 8)

    def shield(self, centre, out, r, look, roll=0.0):
        """A round shield, bulging towards `out`, with its boss; its back is a flat of dark wood."""
        out = out.normalized()
        side = UP.cross(out).normalized()
        top = out.cross(side)
        n = 14
        place = SHIELDS[look]
        rim = []
        for k in range(n):
            a = 2 * math.pi * k / n + roll
            d = side * math.cos(a) + top * math.sin(a)
            rim.append((centre + d * r, on(place, 0.5 + 0.47 * math.cos(a), 0.5 - 0.47 * math.sin(a)), (out + d * 0.35)))
        for k in range(n):
            (a, ua, na), (b, ub, nb) = rim[k], rim[(k + 1) % n]
            ia, ib = a.lerp(centre, 0.75) + out * r * 0.14, b.lerp(centre, 0.75) + out * r * 0.14
            mid = on(place, 0.5, 0.5)
            iua, iub = (tuple(lerp(x, m, 0.75) for x, m in zip(u, mid)) for u in (ua, ub))
            self.face([a, b, ib, ia], [ua, ub, iub, iua], normals=[na, nb, out, out])
            self.face([ia, ib, centre + out * r * 0.36], [iua, iub, mid], normals=[na, nb, out])
        self.face([p for p, _, _ in rim][::-1], [on(TAR, 0.3 + 0.02 * k, 0.5) for k in range(n)], (0.8, 0.8, 0.8))

    # --- stone --------------------------------------------------------------------------------------

    @staticmethod
    def cut(planes, size):
        """The block of ± `size` that is left behind the `planes`, each a normal and its distance."""
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=2)
        for v in bm.verts:
            v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
        for n, d in planes:
            n = Vector(n).normalized()
            hit = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=n * d, plane_no=n, clear_outer=True)
            edges = [e for e in hit['geom_cut'] if isinstance(e, bmesh.types.BMEdge)]
            if edges:
                bmesh.ops.contextual_create(bm, geom=edges)
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.02)
        return bm

    def stone(self, planes, size, place=Matrix(), bevel=0.05, tint=(1, 1, 1), ground=None):
        """A cut stone, its faces drawn from granite, its broken edges lighter; `ground` is the height under
        which it is darkened as by earth."""
        rng = self.rng
        bm = self.cut(planes, size)
        big = set()
        if bevel:
            made = bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=1, profile=0.5, affect='EDGES', clamp_overlap=True)
            narrow = set(made['faces'])
            big = {f for f in bm.faces if f not in narrow}
        bm.normal_update()
        for f in bm.faces:
            n = f.normal.copy()
            if n.length < 0.5:
                continue
            u = n.cross(UP) if abs(n.z) < 0.9 else Vector((1, 0, 0))
            u = u.normalized()
            v = n.cross(u)
            flat = [(vert.co.dot(u), vert.co.dot(v)) for vert in f.verts]
            lo = [min(p[k] for p in flat) for k in range(2)]
            span = max(max(p[k] for p in flat) - lo[k] for k in range(2))
            scale_ = min(PIXELS_PER_METRE / 1024, 0.98 / max(span, 1e-3))
            room = [1 - (max(p[k] for p in flat) - lo[k]) * scale_ for k in range(2)]
            shift = [rng.uniform(0, max(0, r)) for r in room]
            uvs = [on(GRANITE, shift[0] + (p[0] - lo[0]) * scale_, shift[1] + (p[1] - lo[1]) * scale_) for p in flat]
            pts = [place @ vert.co for vert in f.verts]
            own = times(tint, rng.uniform(0.86, 1.0)) if f in big else times(tint, 1.18)
            colors = [times(own, lerp(0.55, 1, smoothstep(0, ground, p.z)) if ground else 1.0) for p in pts]
            turned = (place.to_3x3() @ n).normalized()
            self.face(pts, uvs, colors, normals=[turned] * len(pts))
        bm.free()

    def moss(self, planes, size, place, line, thick=0.045, slope=(0, 0), tint=(1, 1, 1), ragged=0.16):
        """The blanket of moss over the top of the stone cut by the same `planes`: that stone, `thick` larger, down
        to the height `line`, its hem hanging in tongues."""
        rng = self.rng
        bm = self.cut([(n, d + thick) for n, d in planes], [s + thick for s in size])
        low = Vector((slope[0], slope[1], 1)).normalized()
        bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=2, use_grid_fill=True)
        bmesh.ops.triangulate(bm, faces=bm.faces[:])
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=UP * line, plane_no=-low, clear_outer=True)
        bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if len(e.link_faces) == 1], cuts=2)
        rim = [v for v in bm.verts if any(len(e.link_faces) == 1 for e in v.link_edges)]
        bm.normal_update()
        for v in rim:
            v.co -= UP * rng.uniform(-0.25, 1) * ragged
        bmesh.ops.triangulate(bm, faces=bm.faces[:])
        bm.normal_update()
        hem = set(rim)
        turn = place.to_3x3()
        for f in bm.faces:
            pts = [place @ v.co for v in f.verts]
            normals = [(turn @ v.normal).normalized() for v in f.verts]
            # from above on top, from the side on the hem; a jump of half a tile does not show in moss
            n = f.normal
            if n.z > 0.6:
                flat = [(v.co.x, v.co.y) for v in f.verts]
            else:
                u = n.cross(UP).normalized()
                flat = [(v.co.dot(u), -v.co.z) for v in f.verts]
            jump = [math.floor(min(p[k] for p in flat)) for k in range(2)]
            uvs = [on(MOSS, *(min(1, 0.5 * (p[k] - jump[k])) for k in range(2))) for p in flat]
            colors = [times(tint, 0.62 if v in hem else 1.0) for v in f.verts]
            self.face(pts, uvs, colors, normals=normals)
        bm.free()

    # --- occlusion and the object -------------------------------------------------------------------

    def occlude(self, reach, strength=0.9):
        bvh = BVHTree.FromPolygons(self.co, self.tris)
        rays = []
        for k in range(RAYS):
            z = 1 - (k + 0.5) / RAYS
            r = math.sqrt(1 - z * z)
            rays.append((Vector((r * math.cos(k * GOLDEN), r * math.sin(k * GOLDEN), z)), z))
        whole = sum(w for _, w in rays)
        middle = {}
        for tri in self.tris:
            centre = sum((Vector(self.co[i]) for i in tri), Vector()) / 3
            for i in tri:
                middle.setdefault(i, centre)
        for i, (co, normal) in enumerate(zip(self.co, self.normal)):
            # a little in from the corner, or a ray starts inside the neighbour that touches it
            origin = Vector(co).lerp(middle.get(i, Vector(co)), 0.06) + normal * 0.015
            turn = UP.rotation_difference(normal)
            hidden = 0
            for d, w in rays:
                ray = turn @ d
                far = bvh.ray_cast(origin, ray, reach)[3]
                share = 1 - far / reach if far is not None else 0
                if ray.z < 0:
                    share = max(share, 0.7 * (1 - min(1, origin.z / -ray.z / reach)))
                hidden += w * share**0.7
            o = min(1, strength * hidden / whole)
            self.color[i] = tuple(c * lerp(1, s, o) for c, s in zip(self.color[i], SHADE))

    def build(self, materials):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.co, [], self.tris)
        used = sorted(set(self.slots))
        for slot in used:
            mesh.materials.append(materials[slot])
        mesh.polygons.foreach_set('material_index', [used.index(s) for s in self.slots])
        mesh.polygons.foreach_set('use_smooth', [True] * len(self.tris))
        index = [loop.vertex_index for loop in mesh.loops]
        uv = mesh.uv_layers.new(name='uv')
        uv.data.foreach_set('uv', [c for i in index for c in self.uv[i]])
        color = mesh.color_attributes.new(name='tint', type='BYTE_COLOR', domain='CORNER')
        color.data.foreach_set('color', [c for i in index for c in (*(min(1, v) for v in self.color[i]), 1)])
        mesh.color_attributes.active_color = color
        mesh.normals_split_custom_set([self.normal[i] for i in index])
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        size = [max(c[k] for c in self.co) - min(c[k] for c in self.co) for k in range(3)]
        print(f'{self.name}: {len(self.tris)} triangles, {len(self.co)} vertices, {size[0]:.2f} × {size[2]:.2f} × {size[1]:.2f} m')


# --- stones -----------------------------------------------------------------------------------------


def turned(x=0.0, y=0.0, z=0.0, angle=0.0, axis=(0, 0, 1)):
    return Matrix.Translation((x, y, z)) @ Quaternion(Vector(axis), angle).to_matrix().to_4x4()


def boulder(name, seed, blocks, reach):
    """`blocks`: the planes, the block, where it stands, and the line of its moss, or None."""
    prop = Prop(name, seed)
    for planes, size, place, moss, tint in blocks:
        prop.stone(planes, size, place, bevel=min(size) * 0.055, tint=tint, ground=0.5)
        if moss:
            line, slope = moss
            prop.moss(planes, size, place, line, thick=0.035 + 0.015 * min(size), slope=slope, ragged=0.13 * size[2])
    prop.occlude(reach)
    return prop


def boulder_a():
    tall = [((1, 0.25, 0.35), 1.18), ((-1, 0.1, 0.55), 1.3), ((0.15, -1, 0.28), 0.95), ((-0.55, -0.9, 0.1), 1.2), ((0.7, -0.75, 0.5), 1.25),
            ((0.1, 1, 0.3), 1.0), ((0.75, 0.6, -0.2), 1.3), ((0.25, 0.1, 1), 1.62), ((-0.5, 0.3, 1), 1.72), ((-0.8, 0.8, 0.2), 1.35)]
    slab = [((1, 0, 0.6), 0.85), ((-1, 0.2, 0.4), 0.8), ((0.1, -1, 0.35), 0.62), ((0.2, 1, 0.4), 0.7), ((0.6, -0.8, 0.5), 0.8), ((-0.15, -0.1, 1), 0.62), ((-0.7, -0.7, 0.4), 0.8)]
    return boulder('boulder_a', 5, [
        (tall, (1.6, 1.35, 1.75), turned(-0.25, 0.1, 1.55, 0.3), (0.95, (0.28, -0.1)), (1, 1, 1)),
        (slab, (1.05, 0.85, 0.75), turned(1.25, -0.6, 0.42, -0.5), (0.3, (-0.2, 0.2)), (0.94, 0.95, 1)),
    ], 1.6)


def boulder_b():
    wide = [((1, -0.2, 0.5), 1.12), ((-1, 0, 0.35), 1.2), ((0, -1, 0.5), 0.86), ((-0.6, -0.8, 0.3), 1.12), ((0.6, -0.9, 0.2), 1.12), ((0.1, 1, 0.4), 0.9),
            ((0.12, -0.12, 1), 0.78), ((0.8, 0.7, 0.4), 1.2), ((-0.6, 0.2, 1), 0.98)]
    return boulder('boulder_b', 7, [(wide, (1.4, 1.1, 0.95), turned(0, 0, 0.72, 0.2), (0.42, (-0.2, 0.15)), (1, 0.98, 0.95))], 1.0)


def boulder_c():
    small = [((1, 0.2, 0.5), 0.58), ((-1, 0.3, 0.3), 0.6), ((0.1, -1, 0.45), 0.46), ((0.7, -0.7, 0.3), 0.6), ((-0.7, -0.7, 0.6), 0.62), ((0, 1, 0.4), 0.48), ((0.2, 0.1, 1), 0.52)]
    return boulder('boulder_c', 9, [
        (small, (0.72, 0.6, 0.6), turned(0, 0, 0.42, -0.2), (0.28, (0.2, 0.2)), (1, 1, 1)),
        (small, (0.4, 0.4, 0.36), turned(0.74, -0.24, 0.17, 0.7, (0.3, 0.45, 1)), None, (0.92, 0.94, 1)),
    ], 0.7)


def runestone():
    prop = Prop('runestone', 13)
    # its front is one flat face, on which the carving lies; its back and its shoulders are hewn
    planes = [((0, -1, 0), 0.24), ((1, 0, 0.1), 0.72), ((-1, 0, 0.06), 0.7), ((0.75, 0, 1), 1.27), ((-0.62, 0, 1), 1.31), ((0.12, 0.1, 1), 1.33),
              ((0.35, 1, 0.1), 0.34), ((-0.3, 1, 0.25), 0.36), ((1, 0.8, 0.1), 0.72), ((-1, 0.9, 0), 0.72), ((0.1, 1, 0.9), 0.98)]
    size = (0.8, 0.45, 1.36)
    place = turned(0, 0, 1.28)
    prop.stone(planes, size, place, bevel=0.045, tint=(1, 0.99, 0.96), ground=0.7)
    prop.moss([p for p in planes], size, place, 1.12, thick=0.03, slope=(0.35, 0.95), ragged=0.1)
    # the carving, a sheet a hair in front of the face; red ochre rubbed into the lines
    w, h, y = 1.14, 2.26, -0.24 - 0.006
    lo = Vector((-w / 2 + 0.01, y, 0.14))
    rows, columns = 6, 3
    for r in range(rows):
        for c in range(columns):
            pts, uvs = [], []
            for dx, dz in ((0, 0), (1, 0), (1, 1), (0, 1)):
                u, v = (c + dx) / columns, (r + dz) / rows
                pts.append(lo + Vector((u * w, 0, v * h)))
                uvs.append((u, v))
            prop.face(pts, uvs, (0.62, 0.1, 0.05), slot=RUNE)
    chip = [((1, 0.2, 0.5), 0.2), ((-1, 0.3, 0.3), 0.2), ((0.1, -1, 0.45), 0.16), ((0.7, -0.7, 0.3), 0.2), ((0, 1, 0.4), 0.16), ((0.2, 0.1, 1), 0.17)]
    for x, y_, s, a in ((-0.82, -0.2, 1.15, 0.4), (0.86, -0.12, 1.0, 1.7), (0.62, 0.4, 1.2, 2.6), (-0.5, 0.42, 1.1, 4.0), (0.3, -0.5, 0.62, 3.1)):
        prop.stone([(n, d * s) for n, d in chip], (0.26 * s, 0.22 * s, 0.2 * s), turned(x, y_, 0.08 * s, a), bevel=0.014, tint=(0.95, 0.96, 1), ground=0.3)
    carving = [i for tri, slot in zip(prop.tris, prop.slots) if slot == RUNE for i in tri]
    paint = {i: prop.color[i] for i in carving}
    prop.occlude(0.8)
    for i, c in paint.items():
        prop.color[i] = c
    return prop


# --- target and fence -------------------------------------------------------------------------------


def target():
    prop = Prop('target', 17)
    rng = prop.rng
    centre, r, front, back = Vector((0, 0, 1.08)), 0.58, -0.17, 0.1
    n = 28
    ring = [Vector((math.cos(2 * math.pi * k / n), 0, math.sin(2 * math.pi * k / n))) for k in range(n)]
    out = Vector((0, -1, 0))
    for k in range(n):
        a, b = ring[k], ring[(k + 1) % n]
        at = lambda d, s: centre + d * r * s + Vector((0, front, 0))
        uv = lambda d, s: on(FACE, 0.5 + 0.48 * d.x * s, 0.5 - 0.48 * d.z * s)
        # the face: flat, in two rings, so that the occlusion of the coil around it stays at its edge
        prop.face([at(a, 0.86), at(b, 0.86), centre + Vector((0, front, 0))], [uv(a, 0.86), uv(b, 0.86), uv(a, 0)], normals=[out] * 3)
        prop.face([at(a, 0.99), at(b, 0.99), at(b, 0.86), at(a, 0.86)], [uv(a, 0.99), uv(b, 0.99), uv(b, 0.86), uv(a, 0.86)], normals=[out] * 4)
        prop.face([centre + b * r + Vector((0, back, 0)), centre + a * r + Vector((0, back, 0)), centre + Vector((0, back + 0.03, 0))],
                  [on(STRAW, 0.3, 0.1), on(STRAW, 0.7, 0.1), on(STRAW, 0.5, 0.9)], (0.9, 0.86, 0.8))
    # coils of straw around it, bound with cord
    for y, fat in ((-0.13, 0.075), (0.0, 0.085), (0.11, 0.07)):
        def around(t, y=y, fat=fat):
            a = 2 * math.pi * t
            return centre + Vector((math.cos(a), 0, math.sin(a))) * (r + fat * 0.45) + Vector((0, y, 0))
        prop.log(around, lambda t, fat=fat: fat, 28, 8, STRAW, caps=False)
    for k in range(10):
        a = 2 * math.pi * k / 10 + 0.2
        d = Vector((math.cos(a), 0, math.sin(a)))
        s = Vector((-d.z, 0, d.x)) * 0.035
        hoop = [(0.95, -0.185), (1.03, -0.215), (1.13, -0.205), (1.2, -0.13), (1.22, 0.0), (1.19, 0.11), (1.1, 0.185), (0.98, 0.17)]
        for (q0, y0), (q1, y1) in zip(hoop, hoop[1:]):
            p0, p1 = centre + d * r * q0 + Vector((0, y0, 0)), centre + d * r * q1 + Vector((0, y1, 0))
            pts = [p0 - s, p0 + s, p1 + s, p1 - s]
            if (pts[1] - pts[0]).cross(pts[3] - pts[0]).dot((p0 + p1) / 2 - centre) < 0:
                pts = pts[::-1]
            prop.face(pts, [on(TAR, 0.1, 0.3), on(TAR, 0.12, 0.3), on(TAR, 0.12, 0.6), on(TAR, 0.1, 0.6)])
    # the stand: two legs that cross above, one behind, and a beam the boss rests on
    for side in (-1, 1):
        prop.log(curve([(side * 0.72, 0.1, 0), (side * 0.36, 0.2, 0.88), (side * -0.08, 0.24 + side * 0.03, 1.8)]), lambda t: lerp(0.052, 0.04, t), 5, 8, WARM)
    prop.log(curve([(0.05, 1.0, 0), (0.02, 0.62, 0.95), (0, 0.3, 1.78)]), lambda t: lerp(0.052, 0.04, t), 4, 8, SPLIT)
    prop.log(curve([(-0.78, 0.02, 0.4), (0, 0.0, 0.43), (0.8, 0.04, 0.38)]), lambda t: 0.05, 4, 8, SILVER)
    for z, x in ((0.4, -0.57), (0.4, 0.57)):
        prop.log(lambda t, x=x, z=z: Vector((x + 0.075 * math.cos(9.4 * t), 0.09 + 0.1 * math.sin(9.4 * t), z - 0.05 + 0.1 * t)), lambda t: 0.014, 12, 4, ROPE, caps=False)
    prop.log(lambda t: Vector((0.09 * math.cos(12.5 * t), 0.26 + 0.09 * math.sin(12.5 * t), 1.64 + 0.09 * t)), lambda t: 0.014, 16, 4, ROPE, caps=False)
    prop.occlude(0.5)
    return prop


def fence():
    prop = Prop('fence', 19)
    rng = prop.rng
    looks = (SILVER, SILVER, SPLIT, WARM)
    # rails split from a trunk, laid aslant one on the other; one every 0.25 m, so the next segment goes on
    lean = Vector((math.cos(0.37), 0, math.sin(0.37)))
    for k in range(12):
        x = -1.5 + 0.25 * k
        # each rail starts on the ground and runs up through two pairs of stakes; what would leave the
        # segment is the beginning of the rail of the next one
        long = 3.15 + rng.uniform(-0.12, 0.12)
        a = Vector((x - 0.55, rng.uniform(-0.015, 0.015), 0.06 + rng.uniform(0, 0.03)))
        b = a + lean * long
        wide = rng.uniform(0.1, 0.145)
        prop.board(a, b, Vector((-lean.z, 0, lean.x)) * wide, Vector((0, 1, 0)) * rng.uniform(0.05, 0.075), looks[k % 4], taper=rng.uniform(0.7, 0.9))
    for k in range(3):
        x = -1.0 + k
        for side in (-1, 1):
            top = 1.42 + rng.uniform(-0.1, 0.12)
            prop.log(curve([(x + side * 0.02, side * 0.085, 0), (x + rng.uniform(-0.03, 0.03), side * 0.09, top * 0.6), (x + rng.uniform(-0.05, 0.05), side * 0.1, top)]),
                     lambda t: lerp(0.042, 0.03, t) * (1 if t < 0.97 else 0.5), 5, 7, rng.choice((SILVER, WARM)))
        # the withies: rings of twisted spruce twigs that hold rails and stakes together
        for z in (0.46, 0.98):
            tilt = rng.uniform(-0.05, 0.05)
            prop.log(lambda t, x=x, z=z, tilt=tilt: Vector((x + 0.062 * math.sin(4 * math.pi * t), 0.15 * math.cos(4 * math.pi * t), z + tilt * math.cos(4 * math.pi * t) + 0.05 * t)),
                     lambda t: 0.014, 18, 4, STRAW, tint=(0.72, 0.52, 0.42), caps=False)
    prop.occlude(0.5)
    return prop


# --- longhouse --------------------------------------------------------------------------------------

DRAGON = [(-0.16, 0), (-0.22, 0.2), (-0.2, 0.4), (-0.12, 0.56), (-0.3, 0.6), (-0.13, 0.7), (-0.27, 0.82), (-0.06, 0.83), (-0.12, 0.99), (0.06, 0.92),
          (0.1, 1.06), (0.2, 0.92), (0.36, 0.86), (0.52, 0.9), (0.64, 0.98), (0.72, 0.88), (0.66, 0.77), (0.54, 0.74), (0.5, 0.68), (0.45, 0.73), (0.34, 0.7),
          (0.27, 0.63), (0.38, 0.59), (0.44, 0.64), (0.48, 0.585), (0.6, 0.6), (0.66, 0.52), (0.52, 0.47), (0.34, 0.47), (0.19, 0.42), (0.12, 0.28), (0.13, 0.12), (0.18, 0)]
DRAGON_EYE = (0.2, 0.795, 0.055)


def longhouse():
    prop = Prop('longhouse', 23)
    rng = prop.rng
    L = 6.7  # half the length of the roof
    wall = lambda x: 2.55 * (1 - 0.2 * (x / L) ** 2)  # half the width: the walls bow out like a ship
    ridge = lambda x: 5.25 - 0.75 * (x / L) ** 2
    eave = 1.45
    over = 0.62
    base = 0.32

    def roof(x, s, side):
        """The top of the turf, s from 0 at the ridge to 1 at the eave; it sags outwards like a loaf."""
        y = (wall(x) + over) * s
        z = lerp(ridge(x), eave - 0.12, s) + 0.34 * math.sin(math.pi * min(1, s * 1.05)) ** 0.8
        return Vector((x, side * y, z))

    # stones under the walls
    chip = [((1, 0.1, 0.4), 0.3), ((-1, 0.2, 0.3), 0.3), ((0, -1, 0.3), 0.22), ((0.1, 1, 0.3), 0.22), ((0.1, 0.1, 1), 0.2)]
    for side in (-1, 1):
        for k in range(23):
            x = lerp(-6.35, 6.35, k / 22)
            s = rng.uniform(0.85, 1.2)
            prop.stone([(n, d * s) for n, d in chip], (0.33 * s, 0.24 * s, 0.24 * s), turned(x, side * wall(x), 0.14, rng.uniform(-0.3, 0.3)), bevel=0.025, tint=(0.98, 0.98, 1))
    # walls of upright staves, one a little before the other
    for side in (-1, 1):
        n = 40
        for k in range(n):
            x0, x1 = lerp(-6.35, 6.35, k / n), lerp(-6.35, 6.35, (k + 1) / n)
            x = (x0 + x1) / 2
            y = side * (wall(x) + (0.03 if k % 2 else 0))
            prop.board(Vector((x, y, base - 0.08)), Vector((x, y, eave + 0.35)), Vector((x1 - x0 + 0.01, 0, 0)), Vector((0, 0.1 * side, 0)), (WARM, TAR, SPLIT)[k * 7 % 3], ends=False, back=False)
        rail = curve([(x, side * (wall(x) + 0.1), 0.62) for x in (-6.4, -3, 0, 3, 6.4)])
        prop.log(rail, lambda t: 0.07, 10, 6, TAR)
    # the turf
    columns, rows = 18, 5
    for side in (-1, 1):
        def bump(x, s):
            return 0.05 * math.sin(x * 2.3 + s * 5 + side) + 0.04 * math.sin(x * 4.1 - s * 9)
        grid = {}
        for i in range(columns + 1):
            for j in range(rows + 1):
                x, s = lerp(-L, L, i / columns), j / rows
                grid[i, j] = roof(x, s, side) + UP * bump(x, s) * (1 if 0 < i < columns else 0.3)
        def normal(i, j):
            du = grid[min(columns, i + 1), j] - grid[max(0, i - 1), j]
            dv = grid[i, min(rows, j + 1)] - grid[i, max(0, j - 1)]
            m = du.cross(dv)
            m = m if m.z > 0 else -m
            return (m.normalized() + (UP * 0.6 if j == 0 else Vector())).normalized()
        for i in range(columns):
            for j in range(rows):
                ids = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
                # mirrored from tile to tile, so that no seam shows
                us = [(0.5 if (a % 4) in (1, 3) else (0 if a % 4 == 0 else 1)) for a, _ in ids]
                vs = [(0.5 if (b % 4) in (1, 3) else (0 if b % 4 == 0 else 1)) for _, b in ids]
                colors = [times((1, 1, 0.96), (0.94 + 0.08 * math.sin(a * 1.7 + b)) * lerp(1, 0.8, b / rows)) for a, b in ids]
                pts, uvs, ns = [grid[k] for k in ids], [on(TURF, u, v) for u, v in zip(us, vs)], [normal(*k) for k in ids]
                if (pts[1] - pts[0]).cross(pts[3] - pts[0]).z < 0:
                    pts, uvs, ns, colors = pts[::-1], uvs[::-1], ns[::-1], colors[::-1]
                prop.face(pts, uvs, colors, normals=ns)
                if i in (0, columns - 1):  # boards under the turf where it stands out over the gable
                    prop.face([p - UP * 0.05 for p in pts[::-1]], [on(TAR, u, v) for u, v in ((0, 0), (0.2, 0), (0.2, 1), (0, 1))], (0.7, 0.66, 0.66))
        # the cut edge of the turf over the eave, the log that holds it, and the boards under the roof
        for i in range(columns):
            a, b = grid[i, rows], grid[i + 1, rows]
            drop = UP * 0.26
            inn = Vector((0, -side * 0.1, 0))
            pts = [a, b, b - drop + inn, a - drop + inn]
            uvs = [on(MOSS, (i % 2) * 0.5, 0.1), on(MOSS, (i % 2) * 0.5 + 0.5, 0.1), on(MOSS, (i % 2) * 0.5 + 0.5, 0.4), on(MOSS, (i % 2) * 0.5, 0.4)]
            if (pts[1] - pts[0]).cross(pts[3] - pts[0]).y * side < 0:
                pts, uvs = pts[::-1], uvs[::-1]
            prop.face(pts, uvs, (0.72, 0.6, 0.5))
            x0, x1 = a.x, b.x
            under = [a - drop + inn, b - drop + inn, Vector((x1, side * (wall(x1) - 0.1), eave + 0.36)), Vector((x0, side * (wall(x0) - 0.1), eave + 0.36))]
            if (under[1] - under[0]).cross(under[3] - under[0]).z > 0:
                under = under[::-1]
            prop.face(under, [on(TAR, 0, 0.1), on(TAR, 0.2, 0.1), on(TAR, 0.2, 0.9), on(TAR, 0, 0.9)], (0.7, 0.66, 0.66))
        hold = curve([roof(x, 1, side) + Vector((0, side * 0.05, -0.2)) for x in (-L, -L / 2, 0, L / 2, L)])
        prop.log(hold, lambda t: 0.085, 12, 6, WARM)
        # grass that hangs over the eave and stands on the ridge, in tufts
        def tuft(at, way, size):
            for _ in range(4):
                d = (way + Vector((rng.gauss(0, 0.35), rng.gauss(0, 0.18), rng.gauss(0, 0.12)))).normalized()
                w = Vector((rng.uniform(0.035, 0.07), rng.uniform(-0.02, 0.02), 0))
                p = at + Vector((rng.uniform(-0.14, 0.14), 0, 0))
                long = size * rng.uniform(0.6, 1.2)
                u = rng.uniform(0, 0.8)
                tone = rng.uniform(0.8, 1)
                prop.face([p - w, p + w, p + d * long], [on(TURF, u, 0.6), on(TURF, u + 0.1, 0.6), on(TURF, u + 0.05, 0.4)],
                          [times((0.8, 0.9, 0.7), tone)] * 2 + [times((1, 1, 0.8), tone)], normals=[(UP + Vector((0, side, 0)) * 0.6)] * 3, both=True)
        for k in range(60):
            x = lerp(-L + 0.1, L - 0.1, (k + rng.random()) / 60)
            tuft(roof(x, 0.985, side), Vector((0, side * 0.8, -0.75)), 0.3)
        if side > 0:
            for k in range(46):
                x = lerp(-L + 0.3, L - 0.3, (k + rng.random()) / 46)
                tuft(roof(x, 0, 1) - UP * 0.05, Vector((rng.uniform(-0.4, 0.4), rng.uniform(-0.5, 0.5), 1)), 0.34)
        # raking posts along the wall, and shields between them
        for k in range(6):
            x = lerp(-5.4, 5.4, k / 5)
            prop.log(curve([(x, side * (wall(x) + 1.25), 0), (x, side * (wall(x) + 0.75), 0.75), (x, side * (wall(x) + 0.34), eave + 0.2)]), lambda t: lerp(0.105, 0.08, t), 4, 7, SPLIT)
            if k < 5:
                prop.shield(Vector((x + 1.08, side * (wall(x + 1.08) + 0.12), 1.0)), Vector((0, side, 0.08)), 0.36, (k + (side > 0)) % 4, roll=k)
    # the gables
    for end in (-1, 1):
        x = end * 6.3
        w = wall(x)
        n = 15
        for k in range(n):
            y0, y1 = lerp(-w, w, k / n), lerp(-w, w, (k + 1) / n)
            y = (y0 + y1) / 2
            foot = 2.12 if abs(y) < 0.62 else base - 0.25
            at = x + (0.045 if k % 2 else 0.02) * end
            top = lambda y: roof(x, min(1, abs(y) / (w + over)), 1).z - 0.03
            pts = [Vector((at, y0, foot)), Vector((at, y1, foot)), Vector((at, y1, top(y1))), Vector((at, y0, top(y0)))]
            place, u = ((WARM, SPLIT, TAR)[k * 5 % 3], rng.uniform(0, 0.4))
            uvs = [on(place, u + (p.z - foot) * PIXELS_PER_METRE / place[2] * 0.55, v) for p, v in zip(pts, (0.02, 0.98, 0.98, 0.02))]
            if end < 0:
                pts, uvs = pts[::-1], uvs[::-1]
            prop.face(pts, uvs, times((1, 1, 1), rng.uniform(0.86, 1.04)))
            # no light through the joints
            prop.face([p - Vector((0.05 * end, 0, 0)) for p in pts], [on(DARK, 0.5, 0.5)] * 4)
        # the door: dark boards set back, a frame carved with the band, a sill of stone
        for k in range(4):
            y = -0.45 + 0.3 * k
            prop.board(Vector((x - 0.06 * end, y, 0.1)), Vector((x - 0.06 * end, y, 2.12)), Vector((0, 0.3, 0)), Vector((0.06 * end, 0, 0)), TAR, tint=(0.8, 0.72, 0.72), ends=False, back=False)
        for z in (0.55, 1.65):
            prop.board(Vector((x + 0.0 * end, -0.55, z)), Vector((x + 0.0 * end, 0.45, z)), Vector((0, 0, 0.09)), Vector((0.04 * end, 0, 0)), IRON)
        for s in (-1, 1):
            prop.board(Vector((x + 0.1 * end, s * 0.72, 0)), Vector((x + 0.1 * end, s * 0.72, 2.3)), Vector((0, 0.24, 0)), Vector((0.16 * end, 0, 0)), BAND)
        prop.board(Vector((x + 0.12 * end, -0.98, 2.32)), Vector((x + 0.12 * end, 0.98, 2.32)), Vector((0, 0, 0.28)), Vector((0.2 * end, 0, 0)), BAND)
        prop.stone([((0, 0, 1), 0.09), ((1, 0, 0.5), 0.4), ((-1, 0, 0.5), 0.4)], (0.42, 0.95, 0.1), turned(x + 0.35 * end, 0, 0.06), bevel=0.025)
        prop.board(Vector((x + 0.09 * end, -w * 0.86, 2.62)), Vector((x + 0.09 * end, w * 0.86, 2.62)), Vector((0, 0, 0.2)), Vector((0.14 * end, 0, 0)), TAR)
        prop.shield(Vector((x + 0.16 * end, 0, 3.42)), Vector((end, 0, 0)), 0.46, 0 if end > 0 else 1, roll=0.4)
        # the barge boards along the edge of the turf, crossing over the ridge, a dragon's head at each end
        edge = end * (L + 0.06)
        for side in (-1, 1):
            foot = roof(edge, 1.06, side) + Vector((0.09 * end, 0, -0.16))
            peak = roof(edge, 0, side) + Vector((0.09 * end + 0.07 * end * side, 0, 0.12))
            points = [foot, *(roof(edge, q, side) + Vector((0.09 * end + 0.07 * (1 - q) * end * side, 0, 0.02)) for q in (0.75, 0.5, 0.25)), peak]
            for a, b in zip(points, points[1:]):
                d = (b - a).normalized()
                prop.board(a - d * 0.03, b + d * 0.03, Vector((1, 0, 0)).cross(d) * 0.34, Vector((0.08 * end, 0, 0)), BAND)
            d = (peak - points[-2]).normalized()
            # it leaves the ridge along the board and bends up, looking away from the house
            ahead = Vector((0, -side, 0))
            up = (Vector((0, d.y, 0)) * 0.4 + UP).normalized()
            prop.carved([(p[0] * 1.2, p[1] * 1.35 - 0.1) for p in DRAGON], peak + d * 0.1, (ahead - up * ahead.dot(up)).normalized(), up, 0.13, WARM, (1, 0.86, 0.74),
                        eye=(DRAGON_EYE[0] * 1.2, DRAGON_EYE[1] * 1.35 - 0.1, 0.075))
    # the smoke hole on the ridge under its own little roof
    for side in (-1, 1):
        prop.board(Vector((-0.75, side * 0.36, ridge(0) + 0.42)), Vector((0.75, side * 0.36, ridge(0) + 0.42)), Vector((0, side * 0.62, -0.42)), Vector((0, side * 0.04, 0.06)), SILVER)
        prop.board(Vector((-0.6, side * 0.42, ridge(0) + 0.12)), Vector((0.6, side * 0.42, ridge(0) + 0.12)), Vector((0, 0, 0.3)), Vector((0, side * 0.06, 0)), TAR)
    prop.log(curve([(-0.85, 0, ridge(0) + 0.68), (0, 0, ridge(0) + 0.66), (0.85, 0, ridge(0) + 0.68)]), lambda t: 0.06, 2, 6, WARM)
    prop.occlude(1.5)
    return prop


# --- longship ---------------------------------------------------------------------------------------


def longship():
    prop = Prop('longship', 29)
    rng = prop.rng
    beam = lambda s: 2.05 * max(0, 1 - abs(s) ** 2.4) ** 0.85
    sheer = lambda s: 1.75 + 1.9 * abs(s) ** 3.2
    keel = lambda s: 0.0 + 1.05 * abs(s) ** 4.5

    def hull(s, q, out=0.0):
        z = lerp(keel(s), sheer(s), q**1.35)
        y = beam(s) * q**0.55 + out
        rake = (z - keel(s)) / max(0.1, sheer(s) - keel(s))
        x = math.copysign(7.3 * abs(s) + 1.25 * abs(s) ** 4 * rake, s) if s else 0.0
        return Vector((x, y, z))

    stations, strakes = 20, 8
    for side in (-1, 1):
        flip = Vector((1, side, 1))
        for i in range(stations):
            s0, s1 = lerp(-1, 1, i / stations), lerp(-1, 1, (i + 1) / stations)
            u0, u1 = (i % 5) / 5, (i % 5 + 1) / 5
            for k in range(strakes):
                # clinker built: the lower edge of each strake lies over the one below it
                q0, q1 = max(0.0, k / strakes - 0.012), (k + 1) / strakes
                lap = lambda s: 0.05 * min(1, beam(s) * 2)
                pts = [hull(s0, q0, lap(s0)) * flip, hull(s1, q0, lap(s1)) * flip, hull(s1, q1) * flip, hull(s0, q1) * flip]
                place = BAND if k == strakes - 1 else (WARM, SPLIT, WARM, TAR)[(k + i // 7) % 4]
                tone = lerp(0.72, 1.0, k / strakes) * (0.94 + 0.06 * math.sin(i * 2.4 + k * 1.9))
                uvs = [on(place, u0, 0.98), on(place, u1, 0.98), on(place, u1, 0.02), on(place, u0, 0.02)]
                normals = None
                if side > 0:
                    pts, uvs = pts[::-1], uvs[::-1]
                prop.face(pts, uvs, (tone, tone * 0.95, tone * 0.92), normals)
                if k:  # the thickness of the lap, seen from below
                    lip = [hull(s0, q0) * flip, hull(s1, q0) * flip, hull(s1, q0, lap(s1)) * flip, hull(s0, q0, lap(s0)) * flip]
                    prop.face(lip if side < 0 else lip[::-1], [on(DARK, 0.5, 0.5)] * 4)
            # the inside, and the rim that closes both
            inner = [hull(s, q, -0.07 if beam(s) > 0.1 else 0) * flip for s, q in ((s0, 1), (s1, 1), (s1, 0.45), (s0, 0.45))]
            prop.face(inner if side < 0 else inner[::-1], [on(TAR, u0, 0), on(TAR, u1, 0), on(TAR, u1, 1), on(TAR, u0, 1)], (0.8, 0.75, 0.72))
        rim = curve([hull(lerp(-1, 1, k / 14), 1) * flip + UP * 0.03 for k in range(15)])
        prop.log(rim, lambda t: 0.07, 28, 6, WARM)
        for k in range(13):
            s = lerp(-0.66, 0.66, k / 12)
            at = hull(s, 0.93) * flip
            prop.shield(at + Vector((0, side * 0.13, 0.12)), Vector((0, side, 0.12)), 0.41, (k + (side > 0)) % 4, roll=k * 0.4)
    # the deck
    for i in range(16):
        s0, s1 = lerp(-0.8, 0.8, i / 16), lerp(-0.8, 0.8, (i + 1) / 16)
        s = (s0 + s1) / 2
        z = max(1.0, keel(s) + 0.45)
        q = ((z - keel(s)) / (sheer(s) - keel(s))) ** (1 / 1.35)
        w = beam(s) * q**0.55
        x0, x1 = 7.3 * s0, 7.3 * s1
        prop.board(Vector(((x0 + x1) / 2, -w, z)), Vector(((x0 + x1) / 2, w, z)), Vector((x1 - x0 - 0.02, 0, 0)), Vector((0, 0, 0.05)), (WARM, SILVER, SPLIT)[i % 3], ends=False)
        if i % 3 == 1 and i != 7:
            prop.board(Vector(((x0 + x1) / 2, -w, z + 0.32)), Vector(((x0 + x1) / 2, w, z + 0.32)), Vector((0.26, 0, 0)), Vector((0, 0, 0.06)), WARM)
    # the stems: they sweep up from the keel, one into a dragon, one into a coil
    thin = Vector((0, 1, 0))
    prop.log(curve([(-7.0, 0, 0.62), (-3.5, 0, 0.02), (0, 0, -0.03), (3.5, 0, 0.02), (7.0, 0, 0.62)]), lambda t: 0.1, 16, 6, TAR)
    bow = curve([(6.9, 0, 0.6), (7.75, 0, 1.45), (8.4, 0, 2.6), (8.72, 0, 3.8), (8.62, 0, 4.75)])
    prop.log(bow, lambda t: lerp(0.2, 0.17, t), 14, 8, WARM, tint=(1, 0.9, 0.8), flat=0.6, squash=thin)
    prop.carved([(p[0] * 1.65, p[1] * 1.6) for p in DRAGON], bow(1) - UP * 0.12, Vector((1, 0, 0)), UP, 0.22, WARM, (1, 0.86, 0.74), eye=(DRAGON_EYE[0] * 1.65, DRAGON_EYE[1] * 1.6, 0.1))
    coil = [(-6.9, 0, 0.6), (-7.75, 0, 1.45), (-8.4, 0, 2.6), (-8.75, 0, 3.8)]
    for k in range(1, 12):
        a = -0.1 + k * 0.62
        r = 0.78 * (1 - k / 13)
        coil.append((-8.02 - r * math.cos(a), 0, 4.2 + r * math.sin(a)))
    prop.log(curve(coil), lambda t: lerp(0.2, 0.07, t**2), 40, 8, WARM, tint=(1, 0.9, 0.8), flat=0.6, squash=thin)
    # the steering oar
    prop.log(curve([(-6.2, -1.55, 2.9), (-6.35, -1.75, 1.6), (-6.5, -1.8, 0.4)]), lambda t: 0.06, 4, 6, SPLIT)
    prop.board(Vector((-6.42, -1.79, 1.0)), Vector((-6.6, -1.82, -0.0)), Vector((0.42, 0, -0.05)), Vector((0, 0.05, 0)), SPLIT)
    # mast, yard and sail; the yard is braced round, so the sail shows from the side as from ahead
    foot = Vector((0.35, 0, 1.0))
    prop.log(curve([foot, foot + UP * 4, foot + UP * 8.9]), lambda t: lerp(0.15, 0.09, t), 5, 8, WARM)
    turn = Quaternion(UP, 0.75)
    across, ahead = turn @ Vector((0, 1, 0)), turn @ Vector((1, 0, 0))
    head = foot + UP * 8.15 + ahead * 0.17
    prop.log(curve([head - across * 4.15, head, head + across * 4.15]), lambda t: 0.09 - 0.05 * abs(2 * t - 1), 8, 6, WARM)
    nu, nv, wide, tall = 14, 9, 7.9, 5.4

    def cloth(u, v):
        belly = 1.35 * math.sin(math.pi * min(1, v * 0.9 + 0.02)) ** 0.8 * (1 - (2 * u - 1) ** 2 * 0.75)
        fold = 0.05 * math.sin(u * 9 * math.pi) * (0.3 + v)
        return head - UP * (0.1 + tall * v + 0.25 * math.sin(math.pi * u) * -v) + across * (u - 0.5) * wide * (1 - 0.07 * v) + ahead * (belly + fold)

    for i in range(nu):
        for j in range(nv):
            corners = [(i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j)]
            pts = [cloth(a / nu, b / nv) for a, b in corners]
            normals = []
            for a, b in corners:
                e = 0.02
                du = cloth(min(1, a / nu + e), b / nv) - cloth(max(0, a / nu - e), b / nv)
                dv = cloth(a / nu, min(1, b / nv + e)) - cloth(a / nu, max(0, b / nv - e))
                normals.append(dv.cross(du).normalized())
            uvs = [on(SAIL, a / nu, b / nv) for a, b in corners]
            if (pts[1] - pts[0]).cross(pts[3] - pts[0]).dot(ahead) < 0:
                pts, uvs, normals = pts[::-1], uvs[::-1], normals[::-1]
            normals = [m if m.dot(ahead) > 0 else -m for m in normals]
            prop.face(pts, uvs, (1, 0.98, 0.95), normals=normals, both=True)
    rope = lambda a, b, sag=0.0: prop.log(curve([a, (Vector(a) + Vector(b)) / 2 - UP * sag, b]), lambda t: 0.022, 3, 4, ROPE, tint=(0.8, 0.7, 0.6), caps=False)
    top = foot + UP * 8.75
    rope(top, bow(0.9))
    rope(top, Vector((-7.7, 0, 3.0)))
    for x in (-0.9, 1.4):
        for side in (-1, 1):
            rope(top - UP * 0.2, Vector((x, side * 1.95, 1.8)))
    for u, at in ((0, (-3.6, -1.85, 1.9)), (1, (-2.2, 1.95, 1.8))):
        rope(cloth(u, 1), Vector(at), 0.2)
    flag = [top + UP * 0.35, top + UP * 0.02, top + ahead * 1.5 + UP * 0.02]
    prop.log(curve([top - UP * 0.1, top + UP * 0.2, top + UP * 0.45]), lambda t: 0.04, 2, 5, GOLD)
    prop.face(flag, [on(RED, 0, 0), on(RED, 0, 1), on(RED, 1, 0.5)], both=True)
    prop.occlude(1.2)
    return prop


# --- materials and export ---------------------------------------------------------------------------


def painted(name, file, cutoff=None):
    """The picture times the vertex colour, matt; with `cutoff`, cut out by its alpha."""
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
    material.use_backface_culling = True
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
    materials = [painted('props', 'props.webp'), painted('rune', 'rune.webp', cutoff=0.4)]
    for make in (runestone, boulder_a, boulder_b, boulder_c, target, fence, longhouse, longship):
        make().build(materials)
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT, 'props.glb'),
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
