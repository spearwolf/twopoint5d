"""The figure of hacker-wood: a programmer in an oversized hoodie, sitting cross-legged on the floor of the
clearing with a laptop on the lap, the face lost in the shadow of the hood, blue strands of hair falling out of it.

The page moves the parts, so each is its own mesh with its origin at its pivot (decision 14 of the plan):

- `figure_body`: the hoodie — soft and baggy, its sleeves to the wrists, its front draped over the lap — and the
  crossed legs; origin at the seat;
- `figure_head`: the hood, rounded and soft, its inside near-black, a dark head deep in it and the strands of hair;
  origin at the neck, the head turns and lifts about it;
- `figure_hand_l`, `figure_hand_r`: the hands on the keyboard, origins at the wrists;
- `laptop`: base on the lap, the lid open by 105°; `laptop_screen`: the quad on the lid, uv 0 to 1 over the screen,
  its origin the centre of the screen.

The hoodie and the legs are metaballs — two families, so the trouser legs meet the hoodie in a crisp line instead of
melting into it —, turned into meshes; the hood, the hair, the hands and the laptop are built point by point. Every
part is coloured per vertex, no uv but the screen's. The figure faces +z of the page, three.js's; `at()` takes the
page's (x, y, z) to Blender's (x, −z, y), so every place below reads as the page sees it: x to the figure's left,
y up, z forward.
"""

import math

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector
from trees import SEED, Model, blend, color, curve, lerp, smoothstep, vertex_material

ROBE = color('c9c3cf')
ROBE_SHADE = color('948ca0')  # the cuffs and the rolled hem of the hood
CORD = color('ebe7f0')
TROUSERS = color('463f52')
SOCKS = color('8a8294')
HOOD_INSIDE = color('050308')
HAIR = color('2f6bff')
HAIR_ROOT = color('0c1a52')
SKIN = color('d9c2bb')
SLATE = color('1a1a22')
SCREEN = color('f43fcb')  # the neon (0.9, 0.05, 0.6) of decision 7, in sRGB

SEAT = (0, 0.1, 0)
NECK = (0, 0.72, 0)
WRISTS = {'l': (0.125, 0.29, 0.17), 'r': (-0.125, 0.29, 0.17)}
# the laptop: its base lies on the lap, the hinge at its far edge; the lid is open by 105°
BASE = {'width': 0.33, 'depth': 0.225, 'thick': 0.018, 'front': 0.13, 'y': 0.225}
LID = {'length': 0.225, 'thick': 0.007, 'open': math.radians(105)}


def at(x, y, z):
    """The page's (x, y, z) as a Blender point."""
    return Vector((x, -z, y))


def page(v):
    """A Blender point as the page's (x, y, z)."""
    return Vector((v.x, v.z, -v.y))


# --- the hoodie and the legs: metaballs -----------------------------------------------------------------

THRESHOLD, STIFFNESS = 0.6, 2.0
# a lone element's surface lies at this share of its radius: s (1 − d²/r²)³ = threshold
SURFACE = math.sqrt(1 - (THRESHOLD / STIFFNESS) ** (1 / 3))


class Blob:
    """One metaball element: a capsule from `a` to `b` (a ball where they meet) of surface radius `r`, or, with
    `axes`, an ellipsoid at `a` of those half axes, turned by `turn` (a quaternion in the page's frame). `tint`
    colours the vertices it holds the most of."""

    def __init__(self, a, b=None, r=0.0, axes=None, turn=None, tint=ROBE):
        self.a, self.b, self.r, self.axes, self.tint = Vector(a), Vector(a if b is None else b), r, axes, tint
        self.turn = turn or Quaternion()

    def add(self, mb):
        if self.axes:
            e = mb.elements.new(type='ELLIPSOID')
            e.co = at(*self.a)
            e.radius = 1 / SURFACE
            sx, sy, sz = self.axes
            e.size_x, e.size_y, e.size_z = sx, sz, sy
            e.rotation = self.blender_turn()
        else:
            e = mb.elements.new(type='CAPSULE')
            a, b = at(*self.a), at(*self.b)
            e.co = (a + b) / 2
            e.radius = self.r / SURFACE
            e.size_x = (b - a).length / 2
            e.rotation = Vector((1, 0, 0)).rotation_difference(b - a) if (b - a).length > 0 else Quaternion()
        e.stiffness = STIFFNESS

    def blender_turn(self):
        # the page's frame to Blender's: a turn about the page's axis (x, y, z) is one about (x, −z, y)
        w, x, y, z = self.turn
        return Quaternion((w, x, -z, y))

    def density(self, p):
        """The field of the element at the page's point `p`, as Blender's metaball computes it."""
        if self.axes:
            d = self.turn.inverted() @ (p - self.a)
            d = Vector((d.x / self.axes[0], d.y / self.axes[1], d.z / self.axes[2]))
            q = d.length_squared * SURFACE**2
        else:
            ab = self.b - self.a
            t = 0.0 if ab.length == 0 else min(1, max(0, (p - self.a).dot(ab) / ab.length_squared))
            q = (p - self.a - ab * t).length_squared / (self.r / SURFACE) ** 2
        return STIFFNESS * max(0.0, 1 - q) ** 3


def pitch(degrees):
    """A turn about the page's x axis, forward and down for a positive angle."""
    return Quaternion((1, 0, 0), math.radians(degrees))


def hoodie_blobs():
    """The hoodie: hips, belly and a chest bent over the laptop, dropped shoulders, baggy sleeves to the wrists,
    a collar the hood sinks into, the bunched hood at the nape, its front hanging over the lap."""
    blobs = [
        Blob((0, 0.16, -0.06), axes=(0.22, 0.14, 0.17)),
        Blob((0, 0.33, -0.01), axes=(0.205, 0.14, 0.15)),
        Blob((0, 0.48, 0.035), axes=(0.215, 0.13, 0.13), turn=pitch(24)),
        Blob((0, 0.5, -0.045), axes=(0.19, 0.13, 0.1), turn=pitch(24)),
        Blob((-0.15, 0.59, 0.0), (0.15, 0.59, 0.0), 0.085),
        Blob((0, 0.665, 0.0), axes=(0.13, 0.06, 0.11)),
        Blob((0, 0.655, -0.1), axes=(0.14, 0.075, 0.08)),
        Blob((0, 0.17, 0.12), axes=(0.22, 0.05, 0.12)),
        Blob((0.21, 0.14, 0.09), axes=(0.16, 0.065, 0.11), turn=Quaternion((0, 1, 0), -0.55)),
        Blob((-0.21, 0.14, 0.09), axes=(0.16, 0.065, 0.11), turn=Quaternion((0, 1, 0), 0.55)),
        Blob((0, 0.06, -0.07), axes=(0.23, 0.05, 0.17)),
    ]
    for s in (1, -1):
        shoulder, elbow, wrist = Vector((0.22 * s, 0.57, -0.02)), Vector((0.27 * s, 0.39, 0.05)), Vector(WRISTS['l' if s > 0 else 'r'])
        cuff = wrist + (elbow - wrist).normalized() * 0.03
        blobs += [
            Blob(shoulder, elbow, 0.075),
            Blob(elbow, cuff.lerp(elbow, 0.35), 0.065),
            Blob(cuff.lerp(elbow, 0.35), cuff, 0.058),
            Blob(cuff, wrist + (elbow - wrist).normalized() * 0.005, 0.048, tint=ROBE_SHADE),
        ]
    return blobs


def leg_blobs():
    """The crossed legs: the thighs out to the knees, the left shin in front, crossing to the right foot."""
    return [
        Blob((0.08, 0.1, -0.01), (0.34, 0.115, 0.17), 0.07, tint=TROUSERS),
        Blob((-0.08, 0.1, -0.01), (-0.34, 0.115, 0.17), 0.07, tint=TROUSERS),
        Blob((0.35, 0.105, 0.19), (-0.13, 0.07, 0.3), 0.05, tint=TROUSERS),
        Blob((-0.35, 0.095, 0.17), (0.13, 0.06, 0.1), 0.05, tint=TROUSERS),
        Blob((-0.2, 0.06, 0.31), axes=(0.11, 0.042, 0.05), turn=Quaternion((0, 1, 0), 0.35), tint=SOCKS),
        Blob((0.2, 0.055, 0.1), axes=(0.11, 0.04, 0.05), turn=Quaternion((0, 1, 0), -0.4), tint=SOCKS),
    ]


def metaball(model, name, blobs, resolution):
    """Takes the surface of `blobs` (one metaball family) into `model`, each vertex coloured by the blob that holds
    the most of it."""
    mb = bpy.data.metaballs.new(name)
    mb.resolution = mb.render_resolution = resolution
    mb.threshold = THRESHOLD
    for blob in blobs:
        blob.add(mb)
    obj = bpy.data.objects.new(name, mb)
    bpy.context.scene.collection.objects.link(obj)
    depsgraph = bpy.context.evaluated_depsgraph_get()
    mesh = obj.evaluated_get(depsgraph).to_mesh()

    def tint(co, normal):
        p = page(co)
        return max(blobs, key=lambda b: b.density(p)).tint

    model.take(mesh, Matrix(), tint)
    obj.evaluated_get(depsgraph).to_mesh_clear()
    bpy.data.objects.remove(obj)


def cords(model):
    """The two drawstrings of the hood, hanging from the collar down the chest, each ending in a tip."""
    for s in (1, -1):
        way = curve([at(0.045 * s, 0.665, 0.1), at(0.05 * s, 0.6, 0.135), at(0.047 * s, 0.53, 0.15), at(0.05 * s, 0.47, 0.152)])
        model.tube(way, lambda t: 0.007 + 0.004 * smoothstep(0.85, 0.95, t), 8, 4, lambda t, crest: CORD)


def body():
    model = Model('figure_body', SEED + 10)
    metaball(model, 'hoodie', hoodie_blobs(), 0.03)
    metaball(model, 'legs', leg_blobs(), 0.026)
    cords(model)
    return model


# --- the hood -------------------------------------------------------------------------------------------

HEAD = Vector((0, 0.855, 0.05))  # the middle of the head, in the page's frame
FRONT, UP_, LEFT = Vector((0, 0, 1)), Vector((0, 1, 0)), Vector((1, 0, 0))
PEAK = Vector((0, 0.75, -0.66)).normalized()


def hood_direction(rho, phi):
    """The direction from the middle of the head at `rho` from the front and `phi` around it (0 up, π/2 left)."""
    return FRONT * math.cos(rho) + (UP_ * math.cos(phi) + LEFT * math.sin(phi)) * math.sin(rho)


def hood_radius(d, rho):
    """How far the outside of the hood lies from the middle of the head towards `d`: fuller at the back, a soft
    round crown, a cowl down into the collar, and the brim around the face standing out."""
    r = 0.145
    r += 0.035 * smoothstep(0, -0.9, d.z)
    r += 0.022 * math.exp(-(d - PEAK).length_squared / 0.2)
    r += 0.1 * smoothstep(-0.15, -0.85, d.y) * (1 - 0.6 * max(0.0, d.z))
    r += 0.028 * smoothstep(1.25, 0.45, rho)
    return r


def opening(phi):
    """The angle from the front out to the rim of the face opening: small above, so the brim hangs over the face,
    large below, where the two sides of the hood meet at the collar."""
    return 0.62 - 0.34 * math.cos(phi)


def hood_point(rho, phi, inset=0.0):
    d = hood_direction(rho, phi)
    p = HEAD + d * (hood_radius(d, rho) - inset)
    return at(p.x * (0.9 + 0.3 * smoothstep(-0.3, -0.95, d.y)), p.y, p.z)


def hood(model):
    """The hood: an outer shell from the rim of the face opening back to a pole at the back of the head, rolled
    over at the rim into an inner shell of near-black, and a dark head deep inside."""
    around, rows = 36, 16
    phis = [2 * math.pi * j / around for j in range(around)]

    def shell(inset, steps, tint):
        out = []
        for k in range(steps):
            s = k / steps
            out.append([model.vertex(hood_point(lerp(opening(phi), math.pi, s), phi, inset), tint(s, phi)) for phi in phis])
        pole = model.vertex(hood_point(math.pi, 0, inset), tint(1, 0))
        return out, pole

    outer, back = shell(0.0, rows, lambda s, phi: ROBE)
    inner, inner_back = shell(0.024, 8, lambda s, phi: HOOD_INSIDE)
    hem = [model.vertex(hood_point(opening(phi) - 0.06, phi, 0.012), ROBE_SHADE) for phi in phis]
    for j in range(around):
        k = (j + 1) % around
        for upper, lower in zip(outer, outer[1:]):
            model.face(upper[j], upper[k], lower[k], lower[j])
        model.face(outer[-1][j], outer[-1][k], back)
        for upper, lower in zip(inner, inner[1:]):
            model.face(upper[k], upper[j], lower[j], lower[k])
        model.face(inner[-1][k], inner[-1][j], inner_back)
        model.face(hem[j], hem[k], outer[0][k], outer[0][j])
        model.face(inner[0][j], inner[0][k], hem[k], hem[j])
    # the head in the dark of the hood: it fills the hood, so nothing behind shows through the opening
    model.lathe(at(*(HEAD - Vector((0, 0.125, -0.005)))), Vector((0, 0, 1)), [(0, 0), (0.04, 0.07), (0.12, 0.1), (0.19, 0.098), (0.235, 0.05), (0.245, 0)], 12, lambda h, out: HOOD_INSIDE)


def hair(model):
    """Strands of blue hair falling out of the hood: from under the brim forward over the face, over the lower rim of
    the hood and down onto the chest, in two curtains parted in the middle, the outer strands longer; dark at the
    roots in the hood's shadow."""
    rng = model.rng
    for k in range(18):
        side = 1 if k % 2 else -1
        u = (k // 2) / 8  # 0 by the parting, 1 at the cheek
        x = side * lerp(0.03, 0.075, u) + rng.uniform(-0.004, 0.004)
        drop = lerp(0.2, 0.3, u) + rng.uniform(-0.03, 0.02)
        sway = rng.uniform(-0.012, 0.012)
        pts = [
            Vector((x * 0.6, 0.075, 0.05)),
            Vector((x, 0.035 - 0.02 * u, 0.13 - 0.015 * u)),
            Vector((x * 1.05 + sway, 0.035 - drop * 0.5, 0.15 - 0.015 * u)),
            Vector((x * 1.1 - sway, 0.035 - drop, 0.165 + rng.uniform(-0.01, 0.01))),
        ]
        way = curve([at(*(HEAD + p)) for p in pts])
        width = rng.uniform(0.01, 0.015)
        model.tube(way, lambda t, w=width: lerp(w, w * 0.4, t), 9, 4, lambda t, crest: blend(HAIR_ROOT, HAIR, smoothstep(0.05, 0.35, t)))


def head():
    model = Model('figure_head', SEED + 11)
    hood(model)
    hair(model)
    return model


# --- the hands ------------------------------------------------------------------------------------------


def ellipsoid(model, centre, axes, turn, around, rings, tint):
    """A closed ellipsoid of half axes `axes` (the page's x, y, z) at the page's `centre`, turned by `turn`."""
    start = len(model.co)
    model.lathe(Vector(), Vector((0, 0, 1)), [(-1 + 2 * k / rings, math.sin(math.pi * k / rings)) for k in range(rings + 1)], around, tint)
    for i in range(start, len(model.co)):
        v = model.co[i]  # the lathe's (x, y, z), its axis z: the page's y
        p = turn @ Vector((v.x * axes[0], v.z * axes[1], -v.y * axes[2])) + Vector(centre)
        model.co[i] = at(*p)


def hand(side):
    """A hand resting on the keyboard: the back of the hand, the fingers curled down onto the keys, the thumb
    under them; the wrist at its origin."""
    s = 1 if side == 'l' else -1
    model = Model(f'figure_hand_{side}', SEED + (12 if side == 'l' else 13))
    w = Vector(WRISTS[side])

    def tint(h, out):
        return SKIN

    yaw = Quaternion((0, 1, 0), -0.25 * s)
    ellipsoid(model, w + yaw @ Vector((0, -0.006, 0.045)), (0.04, 0.017, 0.048), yaw @ pitch(8), 10, 6, tint)
    ellipsoid(model, w + yaw @ Vector((0, -0.022, 0.095)), (0.038, 0.016, 0.03), yaw @ pitch(55), 10, 6, tint)
    ellipsoid(model, w + yaw @ Vector((-0.035 * s, -0.016, 0.055)), (0.012, 0.012, 0.03), yaw @ Quaternion((0, 1, 0), 0.5 * s), 6, 4, tint)
    return model


# --- the laptop -----------------------------------------------------------------------------------------


def box(model, centre, size, turn, tint):
    """A box of the page's `size` at the page's `centre`, turned by `turn`, its edges chamfered."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=Vector((size[0], size[2], size[1])), verts=bm.verts)
    bmesh.ops.bevel(bm, geom=bm.edges[:] + bm.verts[:], offset=min(size) * 0.3, segments=1, affect='EDGES')
    mesh = bpy.data.meshes.new('box')
    bm.to_mesh(mesh)
    bm.free()
    w, x, y, z = turn
    model.take(mesh, Matrix.Translation(at(*centre)) @ Quaternion((w, x, -z, y)).to_matrix().to_4x4(), lambda co, normal: tint)
    bpy.data.meshes.remove(mesh)


def lid_frame():
    """The hinge, the direction up the lid and the normal of the screen, in the page's frame."""
    hinge = Vector((0, BASE['y'] + BASE['thick'], BASE['front'] + BASE['depth']))
    tilt = LID['open'] - math.pi / 2
    up = Vector((0, math.cos(tilt), math.sin(tilt)))
    return hinge, up, Vector((0, math.sin(tilt), -math.cos(tilt)))


def laptop():
    model = Model('laptop', SEED + 14)
    base = Vector((0, BASE['y'] + BASE['thick'] / 2, BASE['front'] + BASE['depth'] / 2))
    box(model, base, (BASE['width'], BASE['thick'], BASE['depth']), Quaternion(), SLATE)
    hinge, up, normal = lid_frame()
    centre = hinge + up * (LID['length'] / 2) - normal * (LID['thick'] / 2)
    box(model, centre, (BASE['width'], LID['length'], LID['thick']), Quaternion((1, 0, 0), LID['open'] - math.pi / 2), SLATE)
    return model


def screen_quad():
    """The screen: one quad on the inside of the lid, 1.5 cm in from its sides, uv 0 to 1 over it (u to the right
    as the figure looks at it, v up, in Blender; the glTF exporter flips v, so in the file v runs down the lid), its
    origin its centre."""
    hinge, up, normal = lid_frame()
    width, height = BASE['width'] - 0.03, LID['length'] - 0.04
    centre = hinge + up * (0.02 + height / 2) + normal * 0.0008
    right = Vector((-1, 0, 0))  # the figure's right, as it faces +z
    corners = [centre + right * (u - 0.5) * width + up * (v - 0.5) * height for u, v in ((0, 0), (1, 0), (1, 1), (0, 1))]
    mesh = bpy.data.meshes.new('laptop_screen')
    mesh.from_pydata([tuple(at(*(c - centre))) for c in corners], [], [(0, 1, 2, 3)])
    if mesh.polygons[0].normal.dot(at(*normal)) < 0:
        mesh.polygons[0].flip()
    uv = mesh.uv_layers.new(name='UVMap')
    for loop in mesh.loops:
        uv.data[loop.index].uv = ((0, 0), (1, 0), (1, 1), (0, 1))[loop.vertex_index]
    tint = mesh.color_attributes.new(name='Color', type='BYTE_COLOR', domain='POINT')
    tint.data.foreach_set('color_srgb', [*SCREEN, 1] * 4)
    mesh.color_attributes.active_color = tint
    return mesh, centre


# --- the figure -----------------------------------------------------------------------------------------


def screen_material():
    """`screen`: the vertex colour, glowing in its own colour wherever the glTF is drawn without the page's
    material."""
    material = vertex_material('screen')
    bsdf = material.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Emission Color'].default_value = (0.9, 0.05, 0.6, 1)
    bsdf.inputs['Emission Strength'].default_value = 1
    return material


def build(material):
    """The empty `figure` at the origin, facing +z of the page, and its six parts as its children, each placed at
    its pivot."""
    figure = bpy.data.objects.new('figure', None)
    bpy.context.scene.collection.objects.link(figure)

    def part(model, pivot):
        origin = at(*pivot)
        obj = bpy.data.objects.new(model.name, model.build(material, origin))
        bpy.context.scene.collection.objects.link(obj)
        obj.parent = figure
        obj.location = origin

    part(body(), SEAT)
    part(head(), NECK)
    for side in ('l', 'r'):
        part(hand(side), WRISTS[side])
    part(laptop(), (0, BASE['y'], BASE['front'] + BASE['depth'] / 2))
    mesh, centre = screen_quad()
    mesh.materials.append(screen_material())
    obj = bpy.data.objects.new('laptop_screen', mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.parent = figure
    obj.location = at(*centre)
    return figure
