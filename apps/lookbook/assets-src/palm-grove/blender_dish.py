"""Runs inside Blender: builds the radio telescope dish of the palm grove and exports it as one `.glb`.

    blender -b --factory-startup --python blender_dish.py -- <dir>

Reads `<dir>/dish.webp`, painted by `paint-world.mjs`, and writes `<dir>/dish.glb`.

A parabolic reflector 14 m across, a nearly closed bowl of panels edge to edge on 24 radial trusses tied by
hoops, a hub behind its vertex and four slender legs that hold the receiver cabin over it, an octagonal
drum with a feed horn. Long out of use: a few panels are gone or hang from their upper edge, one leg is
broken, the cabin has sagged and hangs askew; the rim and the panels beside the gaps are rusted through,
whole panels have faded, and sand dust lies on everything near the ground. Each panel's picture is turned
so that its rust runs down the world. It lies tilted, its bowl turned
to the camera of the page, half sunk in the sand: everything is cut at the
ground, so that the sand plane of the page closes it, and a second mesh, `drift`, is the sand blown against
it along that cut, for the page to draw in its sand. Where three palms grow through it, nothing of the dish
stands within reach of their trunks; empties named `palm_spot_1` to `palm_spot_3` mark the places.

As the palms, it carries no light: the colour is paint and rust, times a vertex colour per part. Units are
metres, the origin on the ground under the vertex of the dish, Blender's z up becomes glTF's y up.
"""

import math
import os
import random
import sys

import bpy
from mathutils import Matrix, Vector, kdtree

OUT = sys.argv[sys.argv.index('--') + 1]

FOCUS = 4.6  # the focal length; the reflector is 2.66 m deep at its rim
RINGS = [1.1, 2.1, 3.1, 4.1, 5.1, 6.05, 7.0]  # the radii of the hoops, the panels lie between them
RIBS = 24
GAP = 0.012  # between two panels: they sit edge to edge, the bowl reads as one surface

# the dish in the world: its axis 60° above the horizon, looking towards glTF's +z turned 20° towards -x, where
# the camera of the page starts, so that a camera low in front looks into the bowl; fallen 10° to the side, its
# low rim and the hub under it in the sand, its vertex 0.3 m above it
PLACE = (
    Matrix.Translation((0, 0, 0.3))
    @ Matrix.Rotation(math.radians(-20), 4, 'Z')
    @ Matrix.Rotation(math.radians(10), 4, 'Y')
    @ Matrix.Rotation(math.radians(30), 4, 'X')
)
TURN = PLACE.to_3x3()
DOWN = TURN.transposed() @ Vector((0, 0, -1))  # the world's down, in the frame of the dish

# where three palms grow through it: the place on the reflector, as radius and angle, above which a trunk rises
SPOTS = [(5.3, math.radians(90)), (4.4, math.radians(126)), (2.9, math.radians(186))]
TRUNK = 0.42  # the reach kept clear around each spot: half a trunk and room to sway

# sand dust settled on everything close to the ground: the colour it multiplies by, and how high it reaches
DUST = (0.9, 0.74, 0.5)
DUSTY = 3.2

# the cells of dish.webp, in pixels: left, top, width, height; the panels from fresh to worn, down in each picture
# being down in the world
SIZE = 1024
PANELS = [((k % 4) * 256, (k // 4) * 256, 256, 256) for k in range(8)]
BACK = (0, 512, 512, 256)
CABIN = (512, 512, 512, 256)
PAINTED, RUSTED = (0, 768, 1024, 128), (0, 896, 1024, 128)


def lerp(a, b, t):
    return a + (b - a) * t


def smoothstep(a, b, x):
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def cell_uv(cell, u, v):
    """A point of a cell, u and v from 0 to 1 over it, as Blender's uv (v from below)."""
    left, top, width, height = cell
    inset = 2 / SIZE
    return (lerp(left / SIZE + inset, (left + width) / SIZE - inset, u), 1 - lerp(top / SIZE + inset, (top + height) / SIZE - inset, v))


def surface(r, a):
    """The point of the paraboloid at radius r and angle a, in the frame of the dish."""
    return Vector((r * math.cos(a), r * math.sin(a), r * r / (4 * FOCUS)))


def normal(p):
    """The normal of the paraboloid at p, towards the focus."""
    return Vector((-p.x / (2 * FOCUS), -p.y / (2 * FOCUS), 1)).normalized()


class Dish:
    """Polygons in the frame of the dish, placed in the world and cut at the ground as they come in."""

    def __init__(self, seed):
        self.rng = random.Random(seed)
        self.co, self.uv, self.normal, self.color, self.tris = [], [], [], [], []
        self.spots = [(PLACE @ surface(r, a)).xy for r, a in SPOTS]
        self.dropped = 0
        self.crossings = []  # where the dish goes into the sand

    def clear(self, points, reach):
        """Whether the points, seen from above, keep `reach` away from every spot."""
        flat = [(PLACE @ p).xy for p in points]
        for spot in self.spots:
            if distance_to_shape(spot, flat) < reach + TRUNK:
                self.dropped += 1
                return False
        return True

    def poly(self, corners):
        """A flat or gently bent polygon, each corner (point, uv, normal, colour) in the frame of the dish, wound
        so that it faces where its normals look."""
        face = (corners[1][0] - corners[0][0]).cross(corners[2][0] - corners[0][0])
        if face.dot(sum((c[2] for c in corners), Vector())) < 0:
            corners = corners[::-1]
        placed = []
        for p, uv, n, c in corners:
            at = PLACE @ p
            dust = smoothstep(DUSTY, 0.3, at.z)
            placed.append((at, uv, (TURN @ n).normalized(), tuple(v * lerp(1, d, dust) for v, d in zip(c, DUST))))
        kept = []
        for k, here in enumerate(placed):
            there = placed[(k + 1) % len(placed)]
            if here[0].z >= 0:
                kept.append(here)
            if (here[0].z >= 0) != (there[0].z >= 0):
                t = here[0].z / (here[0].z - there[0].z)
                kept.append(blend_corner(here, there, t))
                self.crossings.append(kept[-1][0])
        if len(kept) < 3:
            return
        ids = []
        for p, uv, n, c in kept:
            self.co.append((p.x, p.y, max(p.z, 0)))
            self.uv.append(uv)
            self.normal.append(n)
            self.color.append((*c, 1))
            ids.append(len(self.co) - 1)
        for k in range(1, len(ids) - 1):
            self.tris.append((ids[0], ids[k], ids[k + 1]))

    # --- the parts -----------------------------------------------------------------------------------

    def beam(self, p, q, width, cell, tint, up=None):
        """A square beam from p to q, its four faces flat, the strip `cell` along it."""
        way = q - p
        length = way.length
        if length < 1e-4 or not self.clear((p, q), width / 2):
            return
        way.normalize()
        up = up or (Vector((0, 0, 1)) if abs(way.z) < 0.9 else Vector((1, 0, 0)))
        side = way.cross(up).normalized()
        lift = side.cross(way).normalized()
        span = min(1, length / 4)
        u0 = self.rng.uniform(0, 1 - span)
        sides = [side, lift, -side, -lift]
        half = width / 2
        for k in range(4):
            a, b = sides[k], sides[(k + 1) % 4]
            out = (a + b).normalized()
            p0, p1 = p + (a + b) * half, p + (b + sides[(k + 2) % 4]) * half
            v0, v1 = k / 4, (k + 1) / 4
            corners = [
                (p0, cell_uv(cell, u0, v0), out, tint),
                (p0 + way * length, cell_uv(cell, u0 + span, v0), out, tint),
                (p1 + way * length, cell_uv(cell, u0 + span, v1), out, tint),
                (p1, cell_uv(cell, u0, v1), out, tint),
            ]
            # the face lies between the edges a+b and b+c, so it looks along b
            corners = [(co, uv, b, c) for co, uv, _, c in corners]
            self.poly(corners)

    def panels(self):
        """The reflector, panel by panel. First what is gone: a few panels at random, those in the way of the
        palms, and a few that hang loose; then the rest, those beside a gap and in the outer ring rusted through
        at their edges, a few whole panels darker or faded to another grey."""
        rng = self.rng
        plans = []
        for i in range(len(RINGS) - 1):
            for j in range(RIBS):
                for half in (0, 1) if i >= 3 else (None,):
                    r0, r1 = RINGS[i] + GAP / 2, RINGS[i + 1] - GAP / 2
                    a0, a1 = 2 * math.pi * j / RIBS, 2 * math.pi * (j + 1) / RIBS
                    if half is not None:
                        a0, a1 = lerp(a0, a1, half / 2), lerp(a0, a1, (half + 1) / 2)
                    a0, a1 = a0 + GAP / 2 / r0, a1 - GAP / 2 / r0
                    cols = 3 if half is None else 2
                    grid = [[surface(lerp(r0, r1, y / 2), lerp(a0, a1, x / cols)) for x in range(cols + 1)] for y in range(3)]
                    gone = rng.random() < 0.035 or not self.clear([p for row in grid for p in row], 0)
                    loose = not gone and rng.random() < 0.03
                    plans.append({'i': i, 'r': (r0, r1), 'a': (a0, a1), 'grid': grid, 'gone': gone, 'loose': loose,
                                  'middle': surface((r0 + r1) / 2, (a0 + a1) / 2)})
        gaps = [plan['middle'] for plan in plans if plan['gone'] or plan['loose']]
        for plan in plans:
            if plan['gone']:
                continue
            beside = any((plan['middle'] - g).length < 1.05 for g in gaps if g is not plan['middle'])
            edge = (plan['i'] == len(RINGS) - 2 or beside) and rng.random() < 0.6
            self.panel(plan, edge)

    def panel(self, plan, edge):
        """One panel: a front of pale paint and a bare back, its picture turned so that rust runs down the world;
        hanging from its upper edge if it is loose."""
        rng = self.rng
        (r0, r1), (a0, a1), grid, middle = plan['r'], plan['a'], plan['grid'], plan['middle']
        rows, cols = len(grid) - 1, len(grid[0]) - 1
        # down in the world, across the panel: along its radius (t) or around (s)
        outward = (surface(r1, (a0 + a1) / 2) - surface(r0, (a0 + a1) / 2)).normalized()
        around = (surface((r0 + r1) / 2, a1) - surface((r0 + r1) / 2, a0)).normalized()
        down_t, down_s = DOWN.dot(outward), DOWN.dot(around)
        if abs(down_t) >= abs(down_s):
            picture = (lambda s_, t_: (s_, t_)) if down_t > 0 else (lambda s_, t_: (1 - s_, 1 - t_))
            hinge = (grid[0][0], grid[0][cols]) if down_t > 0 else (grid[rows][cols], grid[rows][0])
        else:
            picture = (lambda s_, t_: (1 - t_, s_)) if down_s > 0 else (lambda s_, t_: (t_, 1 - s_))
            hinge = (grid[rows][0], grid[0][0]) if down_s > 0 else (grid[0][cols], grid[rows][cols])
        normals = [[normal(p) for p in row] for row in grid]
        if plan['loose']:
            # hanging from its upper edge, swung down towards the ground
            axis = (hinge[1] - hinge[0]).normalized()
            swing = math.radians(rng.uniform(35, 75))
            turn = Matrix.Rotation(swing, 3, axis)
            if (turn @ (middle - hinge[0])).dot(DOWN) < (middle - hinge[0]).dot(DOWN):
                turn = Matrix.Rotation(-swing, 3, axis)
            grid = [[hinge[0] + turn @ (p - hinge[0]) for p in row] for row in grid]
            normals = [[turn @ n for n in row] for row in normals]
            if not self.clear([p for row in grid for p in row], 0):
                return
        if edge or plan['loose']:
            wear = 6
        elif rng.random() < 0.06:
            wear = 7  # rusted all over
        else:
            wear = min(5, max(0, round(rng.gauss(1.2 + 0.6 * plan['i'], 1.3))))
        pick = rng.random()
        if pick < 0.13:
            tint = (0.78, 0.8, 0.85)  # faded to a cooler grey
        elif pick < 0.26:
            tint = (0.66, 0.62, 0.58)  # darker, dirtier
        elif pick < 0.36:
            tint = (0.92, 0.84, 0.7)  # yellowed
        else:
            shade = rng.uniform(0.94, 1)
            tint = (shade, shade, shade)
        back = (0.9, 0.88, 0.88)
        for y in range(rows):
            for x in range(cols):
                quad = [(x, y), (x + 1, y), (x + 1, y + 1), (x, y + 1)]
                self.poly([(grid[b][a], cell_uv(PANELS[wear], *picture(a / cols, b / rows)), normals[b][a], tint) for a, b in quad])
                self.poly([(grid[b][a] - normals[b][a] * 0.03, cell_uv(BACK, a / cols, b / rows), -normals[b][a], back) for a, b in reversed(quad)])

    def rim(self):
        """The rim of the bowl, rusted through: a band of rust along its edge, in front and behind."""
        steps = 72
        for k in range(steps):
            a0, a1 = 2 * math.pi * k / steps, 2 * math.pi * (k + 1) / steps
            corners = [surface(RINGS[-1] - 0.16, a0), surface(RINGS[-1] + 0.02, a0), surface(RINGS[-1] + 0.02, a1), surface(RINGS[-1] - 0.16, a1)]
            if not self.clear(corners, 0):
                continue
            uvs = [(k % 8 / 8, 0.1), (k % 8 / 8, 0.9), ((k % 8 + 1) / 8, 0.9), ((k % 8 + 1) / 8, 0.1)]
            tint = (0.95, 0.92, 0.9)
            self.poly([(p + normal(p) * 0.012, cell_uv(RUSTED, *uv), normal(p), tint) for p, uv in zip(corners, uvs)])
            self.poly([(p - normal(p) * 0.045, cell_uv(RUSTED, *uv), -normal(p), tint) for p, uv in zip(corners[::-1], uvs[::-1])])

    def truss(self, j):
        """One radial truss under the panels at rib j: a chord under them, one below, posts and crossed diagonals."""
        a = 2 * math.pi * j / RIBS
        top = [surface(r, a) - normal(surface(r, a)) * 0.12 for r in RINGS]
        depth = [lerp(2.0, 0.55, (r - RINGS[0]) / (RINGS[-1] - RINGS[0])) for r in RINGS]
        low = [p - Vector((0, 0, d)) for p, d in zip(top, depth)]
        tint = (0.9, 0.86, 0.86)
        cell = PAINTED if j % 3 else RUSTED
        for k in range(len(RINGS) - 1):
            self.beam(top[k], top[k + 1], 0.14, cell, tint)
            self.beam(low[k], low[k + 1], 0.14, RUSTED, tint)
            self.beam(top[k], low[k + 1], 0.07, RUSTED, tint)
            self.beam(low[k], top[k + 1], 0.07, RUSTED, tint)
        for k in range(len(RINGS)):
            self.beam(top[k], low[k], 0.09, cell, tint)
        return top, low

    def hoops(self, tops, lows):
        for k in range(len(RINGS)):
            for j in range(RIBS):
                self.beam(tops[j][k], tops[(j + 1) % RIBS][k], 0.1, PAINTED if (j + k) % 4 else RUSTED, (0.92, 0.9, 0.88))
                self.beam(lows[j][k], lows[(j + 1) % RIBS][k], 0.08, RUSTED, (0.84, 0.8, 0.82))

    def cylinder(self, centre, axis, radius, length, sides, cell, tint, taper=1.0):
        """A closed cylinder (or a cone, by `taper`) from centre along axis."""
        axis = axis.normalized()
        side = axis.orthogonal().normalized()
        lift = axis.cross(side)
        ring = [side * math.cos(2 * math.pi * k / sides) + lift * math.sin(2 * math.pi * k / sides) for k in range(sides)]
        end = centre + axis * length
        for k in range(sides):
            a, b = ring[k], ring[(k + 1) % sides]
            u0, u1 = k / sides, (k + 1) / sides
            self.poly([
                (centre + a * radius, cell_uv(cell, u0, 1), a, tint),
                (centre + b * radius, cell_uv(cell, u1, 1), b, tint),
                (end + b * radius * taper, cell_uv(cell, u1, 0), b, tint),
                (end + a * radius * taper, cell_uv(cell, u0, 0), a, tint),
            ])
        for at, r, n, order in ((centre, radius, -axis, reversed), (end, radius * taper, axis, list)):
            self.poly([(at + v * r, cell_uv(cell, 0.5 + 0.4 * v.dot(side), 0.5 + 0.4 * v.dot(lift)), n, tint) for v in order(ring)])

    def box(self, centre, frame, size, cell, tint):
        """A box of `size` around centre, its edges along the columns of `frame`."""
        axes = [frame.col[k] for k in range(3)]
        half = [s / 2 for s in size]
        for k in range(3):
            for sign in (1, -1):
                n = axes[k] * sign
                a, b = axes[(k + 1) % 3] * half[(k + 1) % 3], axes[(k + 2) % 3] * half[(k + 2) % 3]
                c = centre + n * half[k]
                quad = [c - a - b, c + a - b, c + a + b, c - a + b]
                uvs = [(0, 1), (1, 1), (1, 0), (0, 0)]
                if sign < 0:
                    quad, uvs = quad[::-1], uvs[::-1]
                self.poly([(p, cell_uv(cell, *uv), n, tint) for p, uv in zip(quad, uvs)])

    def feed(self):
        """The receiver cabin over the middle of the bowl, an octagonal drum with a conical roof, a feed horn
        pointing down into the bowl, a hatch, a railing on top and the stub of a ladder, on four slender legs
        from the rim. One leg has broken: its stump stands on the rim, its upper part hangs from the cabin,
        which has sagged and hangs askew."""
        sag = Vector((0.35, -0.3, -0.45))
        apex = Vector((0, 0, FOCUS)) + sag
        frame = Matrix.Rotation(math.radians(22), 3, Vector((1, 0.4, 0)).normalized())
        up = frame @ Vector((0, 0, 1))

        def at(x, y, z):
            """A point in the frame of the cabin."""
            return apex + frame @ Vector((x, y, z))

        iron = (0.8, 0.78, 0.8)
        self.cylinder(at(0, 0, 0), up, 0.75, 1.3, 8, CABIN, iron)
        self.cylinder(at(0, 0, 1.3), up, 0.78, 0.4, 8, CABIN, (0.72, 0.7, 0.72), taper=0.2)
        self.cylinder(at(0, 0, 0), -up, 0.5, 1.0, 12, RUSTED, (0.85, 0.8, 0.78), taper=0.28)
        self.box(at(0.74, 0, 0.6), frame, (0.06, 0.5, 0.75), RUSTED, (0.7, 0.66, 0.66))
        # the railing on top, and the ladder stub down the side
        ring = [at(0.82 * math.cos(2 * math.pi * k / 8), 0.82 * math.sin(2 * math.pi * k / 8), 1.75) for k in range(8)]
        for k in range(8):
            self.beam(ring[k], ring[(k + 1) % 8], 0.04, RUSTED, iron)
            if k % 2 == 0:
                self.beam(at(0.78 * math.cos(math.pi * k / 4), 0.78 * math.sin(math.pi * k / 4), 1.3), ring[k], 0.04, RUSTED, iron)
        a = math.radians(200)
        side, out = Vector((-math.sin(a), math.cos(a), 0)), Vector((math.cos(a), math.sin(a), 0))
        rails = [frame @ (out * 0.82 + side * w) for w in (-0.17, 0.17)]
        for rail in rails:
            self.beam(apex + rail + up * 1.3, apex + rail - up * 0.25, 0.045, RUSTED, iron)
        for z in (-0.1, 0.25, 0.6, 0.95):
            self.beam(apex + rails[0] + up * z, apex + rails[1] + up * z, 0.035, RUSTED, iron)
        tint = (0.94, 0.92, 0.9)
        for k in range(4):
            a = math.radians(45 + 90 * k)
            foot = surface(RINGS[-1], a) - normal(surface(RINGS[-1], a)) * 0.06
            head = at(0.72 * math.cos(a), 0.72 * math.sin(a), 1.0)
            way = head - foot
            if k != 3:
                # rusted at the foot, where water stood
                self.beam(foot, foot + way * 0.18, 0.13, RUSTED, tint)
                self.beam(foot + way * 0.18, head, 0.13, PAINTED, tint)
                # a brace from the leg's middle to the rim beside it, as on the real ones
                self.beam(foot + way * 0.35, surface(RINGS[-1], a + 0.32) - normal(surface(RINGS[-1], a + 0.32)) * 0.06, 0.07, PAINTED, tint)
            else:
                self.beam(foot, foot + way * 0.33 + DOWN * 0.1, 0.13, RUSTED, tint)
                hang = (DOWN * 0.9 - way.normalized() * 0.1).normalized()
                self.beam(head, head + hang * way.length * 0.45, 0.13, RUSTED, tint)

    def hub(self):
        """The hub behind the vertex, its cap among the inner panels, and the block of the mount under it."""
        self.cylinder(Vector((0, 0, -2.0)), Vector((0, 0, 1)), RINGS[0] + 0.02, 2.0 + RINGS[0] ** 2 / (4 * FOCUS), 16, CABIN, (0.92, 0.9, 0.88))
        self.box(Vector((0, 0, -2.9)), Matrix.Identity(3), (2.6, 1.8, 1.6), RUSTED, (0.8, 0.76, 0.78))

    def build(self, material):
        mesh = bpy.data.meshes.new('dish')
        mesh.from_pydata(self.co, [], self.tris)
        mesh.materials.append(material)
        mesh.polygons.foreach_set('use_smooth', [True] * len(self.tris))
        index = [loop.vertex_index for loop in mesh.loops]
        uv = mesh.uv_layers.new(name='uv')
        uv.data.foreach_set('uv', [c for i in index for c in self.uv[i]])
        color = mesh.color_attributes.new(name='tint', type='BYTE_COLOR', domain='CORNER')
        color.data.foreach_set('color', [c for i in index for c in self.color[i]])
        mesh.color_attributes.active_color = color
        mesh.normals_split_custom_set([self.normal[i] for i in index])
        mesh.validate()
        obj = bpy.data.objects.new('dish', mesh)
        bpy.context.scene.collection.objects.link(obj)
        xs, ys, zs = zip(*self.co)
        print(f'dish: {len(self.tris)} triangles, {len(self.co)} vertices, {max(xs) - min(xs):.2f} x {max(ys) - min(ys):.2f} x {max(zs):.2f} m, '
              f'{self.dropped} parts left out for the palms')
        return obj


def drift(crossings, material):
    """The sand blown against the dish where it goes into the ground: a low ridge along the cut, 0.4 m at most,
    falling to nothing 2 m away. Its own mesh, which the page draws in its sand."""
    tree = kdtree.KDTree(len(crossings))
    for k, p in enumerate(crossings):
        tree.insert(p, k)
    tree.balance()
    step, reach, sigma = 0.4, 2.0, 0.6
    xs, ys = [p.x for p in crossings], [p.y for p in crossings]
    x0, y0 = min(xs) - reach, min(ys) - reach
    nx, ny = int((max(xs) + reach - x0) / step) + 1, int((max(ys) + reach - y0) / step) + 1

    def height(x, y):
        free = 1.0
        for _, _, d in tree.find_range(Vector((x, y, 0)), reach):
            free *= 1 - 0.5 * math.exp(-d * d / (2 * sigma * sigma))
        return 0.42 * (1 - free)

    h = [[height(x0 + i * step, y0 + j * step) for i in range(nx)] for j in range(ny)]
    co, tris, normals = [], [], []
    index = {}
    for j in range(ny - 1):
        for i in range(nx - 1):
            if max(h[j][i], h[j][i + 1], h[j + 1][i], h[j + 1][i + 1]) < 0.01:
                continue
            quad = []
            for a, b in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)):
                if (a, b) not in index:
                    index[a, b] = len(co)
                    co.append((x0 + a * step, y0 + b * step, h[b][a]))
                    dx = h[b][min(a + 1, nx - 1)] - h[b][max(a - 1, 0)]
                    dy = h[min(b + 1, ny - 1)][a] - h[max(b - 1, 0)][a]
                    normals.append(Vector((-dx / (2 * step), -dy / (2 * step), 1)).normalized())
                quad.append(index[a, b])
            tris += [(quad[0], quad[1], quad[2]), (quad[0], quad[2], quad[3])]
    mesh = bpy.data.meshes.new('drift')
    mesh.from_pydata(co, [], tris)
    mesh.materials.append(material)
    mesh.polygons.foreach_set('use_smooth', [True] * len(tris))
    mesh.normals_split_custom_set([normals[loop.vertex_index] for loop in mesh.loops])
    mesh.validate()
    obj = bpy.data.objects.new('drift', mesh)
    bpy.context.scene.collection.objects.link(obj)
    print(f'drift: {len(tris)} triangles, up to {max(max(row) for row in h):.2f} m high')
    return obj


def blend_corner(a, b, t):
    """The corner where the edge from a to b meets the ground."""
    p = a[0].lerp(b[0], t)
    uv = tuple(lerp(x, y, t) for x, y in zip(a[1], b[1]))
    n = a[2].lerp(b[2], t).normalized()
    c = tuple(lerp(x, y, t) for x, y in zip(a[3], b[3]))
    return (Vector((p.x, p.y, 0)), uv, n, c)


def distance_to_shape(p, points):
    """How far p lies from the convex hull of `points` in the plane, 0 inside it."""
    if len(points) == 2:
        return distance_to_segment(p, *points)
    hull = convex_hull(points)
    inside = all((b - a).cross(p - a) >= 0 for a, b in zip(hull, hull[1:] + hull[:1]))
    return 0 if inside else min(distance_to_segment(p, a, b) for a, b in zip(hull, hull[1:] + hull[:1]))


def distance_to_segment(p, a, b):
    ab = b - a
    t = 0 if ab.length_squared < 1e-12 else min(1, max(0, (p - a).dot(ab) / ab.length_squared))
    return (a + ab * t - p).length


def convex_hull(points):
    """Counter-clockwise, Andrew's monotone chain."""
    pts = sorted(set((round(p.x, 6), round(p.y, 6)) for p in points))
    if len(pts) < 3:
        return [Vector(p) for p in pts]

    def half(seq):
        out = []
        for q in seq:
            while len(out) >= 2 and (out[-1][0] - out[-2][0]) * (q[1] - out[-2][1]) - (out[-1][1] - out[-2][1]) * (q[0] - out[-2][0]) <= 0:
                out.pop()
            out.append(q)
        return out

    lower, upper = half(pts), half(reversed(pts))
    return [Vector(p) for p in lower[:-1] + upper[:-1]]


def check_spots(dish):
    """No triangle of the dish within the reach of a trunk, seen from above."""
    for n, spot in enumerate(dish.spots, 1):
        for a, b, c in dish.tris:
            tri = [Vector(dish.co[i][:2]) for i in (a, b, c)]
            if max(dish.co[i][2] for i in (a, b, c)) < 0.05:
                continue  # lies on the sand
            if distance_to_shape(spot, tri) < TRUNK - 0.05:
                at = [round(v, 2) for v in dish.co[a]]
                raise RuntimeError(f'palm_spot_{n} at {spot.x:.2f}, {spot.y:.2f} is not clear of the dish, which reaches it at {at}')


def painted(name, file):
    """The picture times the vertex colour, matt, one-sided."""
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
    return material


def main():
    print('Blender', bpy.app.version_string)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    dish = Dish(1957)
    tops, lows = zip(*(dish.truss(j) for j in range(RIBS)))
    dish.hoops(tops, lows)
    dish.panels()
    dish.rim()
    dish.hub()
    dish.feed()
    check_spots(dish)
    dish.build(painted('dish', 'dish.webp'))
    sand = bpy.data.materials.new('sand')
    sand.diffuse_color = (0.6, 0.42, 0.25, 1)
    sand.use_backface_culling = True
    drift(dish.crossings, sand)
    for n, spot in enumerate(dish.spots, 1):
        marker = bpy.data.objects.new(f'palm_spot_{n}', None)
        marker.location = (spot.x, spot.y, 0)
        bpy.context.scene.collection.objects.link(marker)
        r, a = SPOTS[n - 1]
        print(f'palm_spot_{n}: {spot.x:.2f}, {spot.y:.2f}, the reflector {(PLACE @ surface(r, a)).z:.2f} m above it')
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT, 'dish.glb'),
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
