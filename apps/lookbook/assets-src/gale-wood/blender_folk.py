"""Runs inside Blender: builds the small blue folk of gale-wood — a puppet 0.9 m tall with a head like a
long, narrow, sharp diamond, two huge blank white eyes, a tiny angular body, stick-thin long arms and
legs and a ragged cape of dark blue triangular leaves — poses it per frame and renders the frames of
its three animations:

    blender -b --factory-startup --python-exit-code 1 --python blender_folk.py -- <cache-dir>

It reads `<cache-dir>/folk-skin.webp` (`paintFolkSkin()` of `paint.mjs`) and writes
`<cache-dir>/folk/<anim>-<nn>.png` and `<cache-dir>/folk/folk.json` (frame size, the metres the frame
is high, the ground point and the cover line as shares of the frame). `--frames=peek-07,hide-00` renders
only those, for a look while the figure is worked on.

- `peek` 0–7: the figure stands hidden beside cover that is not rendered, the cover lying on the
  image left of a vertical line `COVER_X` metres right of the ground point (`coverU` in `folk.json`,
  as a share of the width); frame 0 stands upright, arms at rest, wholly left of the line. Then the
  whole upper body leans out, hinged at the hips over knees that give a little, the head in line with
  the spine; from about frame 4 the leading hand comes up and takes hold of the edge, and in frame 7
  head, eyes, a shoulder and that hand are out on the right of the line, the head cocked a little back,
  curious. It leans to image +x, which is the figure's own left, as it faces the camera; a page that
  wants the other side mirrors the sprite. Played forwards and back, it leans out and hides again.
- `blink` 0–3: the pose of `peek` 7; a dark lid comes down over each eye — open, half shut, shut, half
  shut. `blink` 0 is `peek` 7.
- `hide` 0: squatting low with the cape pulled shut round it, a bundle of leaves: only the head and
  the eyes look out over the collar.

The sprites cannot be relit, so their light is baked — the one texture of the demo that carries the
sun: Eevee lights a white diffuse with one sun from the front left, Shader to RGB reads how lit each
point is, and a ramp turns that into three soft steps of the paint — a violet shade, the cobalt, a
warm light —, times the brush strokes of the skin; a warm rim from the back right lies on the
silhouette, computed from the normal, so it needs no second light. The view transform is Standard, so
the ramp's colours land in the frame as they are written. Eevee renders the same pose to the same
pixels on one machine — now and then one pixel of one frame differs by one level, the GPU's rounding —,
and the PNGs carry no date, so the bytes agree as far as the pixels do; the only random numbers are the
seeded ones that place the leaves of the cape.

The camera is orthographic, straight from the front, `ORTHO` metres high; the ground point under the
figure lands at `ANCHOR_U` of the frame width from its left edge and `ANCHOR_V` of its height from its
bottom edge.
"""

import json
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

ARGS = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
CACHE = os.path.abspath(ARGS[0] if ARGS else '/tmp/gale-wood-cache')
OUT = os.path.join(CACHE, 'folk')
# a look at some frames while the figure is worked on: `--frames=peek-07,hide-00`
ONLY = next((a.split('=', 1)[1].split(',') for a in ARGS if a.startswith('--frames=')), None)

WIDTH, HEIGHT = 256, 384
ORTHO = 1.1  # metres from the bottom of the frame to its top
ANCHOR_U = 0.35  # the ground point under the figure, from the left, as a share of the width
ANCHOR_V = 0.04  # ... and from the bottom, as a share of the height
COVER_X = 0.17  # metres right of the ground point: the edge of the cover the figure hides behind
SAMPLES = 64
SEED = 1218

ANIMATIONS = {'peek': 8, 'blink': 4, 'hide': 1}

print('blender', bpy.app.version_string)
if bpy.app.version[:2] < (5, 2):
    sys.exit(f'Blender 5.2 or later expected, running {bpy.app.version_string}')


def srgb(hex_colour):
    value = int(hex_colour.lstrip('#'), 16)
    channels = [((value >> shift) & 255) / 255 for shift in (16, 8, 0)]
    return [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels] + [1.0]


def smoothstep(edge0, edge1, x):
    t = min(1.0, max(0.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3 - 2 * t)


# --- scene ------------------------------------------------------------------------------------


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = WIDTH
    scene.render.resolution_y = HEIGHT
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.filter_size = 1.5
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.image_settings.color_depth = '8'
    # no date, render time or file name in the PNG's text chunks: two runs write the same bytes
    for stamp in [p for p in dir(scene.render) if p.startswith('use_stamp')]:
        setattr(scene.render, stamp, False)
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.look = 'None'
    scene.eevee.taa_render_samples = SAMPLES
    scene.eevee.use_shadows = True
    scene.eevee.use_raytracing = False
    scene.eevee.use_fast_gi = False
    # no light from the world: what the sun does not reach falls to the shade step of the ramp
    world = bpy.data.worlds.new('world')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.0
    scene.world = world
    return scene


def add_light():
    data = bpy.data.lights.new('key', 'SUN')
    # a sun of strength pi lights a white diffuse facing it to exactly 1, so the ramp reads the cosine
    data.energy = math.pi
    data.angle = math.radians(8)
    data.use_shadow = True
    light = bpy.data.objects.new('key', data)
    bpy.context.scene.collection.objects.link(light)
    light.rotation_euler = (-KEY_FROM).to_track_quat('-Z', 'Y').to_euler()


def add_camera(scene):
    data = bpy.data.cameras.new('camera')
    data.type = 'ORTHO'
    data.ortho_scale = ORTHO  # the larger side of the frame, its height
    data.clip_start = 0.1
    data.clip_end = 20
    camera = bpy.data.objects.new('camera', data)
    scene.collection.objects.link(camera)
    camera.rotation_euler = (math.pi / 2, 0, 0)
    width = ORTHO * WIDTH / HEIGHT
    camera.location = ((0.5 - ANCHOR_U) * width, -5, (0.5 - ANCHOR_V) * ORTHO)
    scene.camera = camera


# --- the paint --------------------------------------------------------------------------------

KEY_FROM = Vector((-1.0, -1.35, 1.45)).normalized()  # towards the sun, from the front left and above
RIM_FROM = Vector((0.85, 0.35, 0.55)).normalized()  # towards the rim light, from the right and behind
RIM = srgb('#ffa656')
STEPS = (0.15, 0.72)  # the lightness where the shade turns into the cobalt, and the cobalt into the light
SOFT = 0.04  # half the width of a step's edge: soft, not a hard cel line

# (shade, mid, light) for an average texel of the skin, sRGB; the strokes of the skin vary around it
PAINTS = {
    'skin': ('#231a5c', '#213a98', '#3f5fc4'),
    'cape': ('#170f45', '#1a2a70', '#2f4aa6'),
    'eye': ('#a9a6d6', '#e9e6f0', '#fff8ea'),
    'joint': ('#1a1548', '#1d2c70', '#33509e'),
}


def skin_image():
    image = bpy.data.images.load(os.path.join(CACHE, 'folk-skin.webp'))
    pixels = image.pixels[:]
    count = len(pixels) // 4
    # a byte image hands out its pixels as stored, in sRGB; the shader samples them linear, so the
    # mean an average texel is measured against is the mean of the linear values
    lut = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in (i / 255 for i in range(256))]
    mean = [sum(lut[round(v * 255)] for v in pixels[c::4]) / count for c in range(3)]
    return image, mean


def toon_material(name, paint, image=None, mean=None, vary=0.0):
    """Emission of the ramp's step colour, times the normalised skin, plus the rim — see the docstring."""
    shade, mid, light = (srgb(h) for h in PAINTS[paint])
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    tree = material.node_tree
    nodes, links = tree.nodes, tree.links
    nodes.remove(nodes['Principled BSDF'])

    def node(kind, **inputs):
        n = nodes.new(kind)
        for key, value in inputs.items():
            n.inputs[key].default_value = value
        return n

    diffuse = node('ShaderNodeBsdfDiffuse', Color=(1, 1, 1, 1))
    lit = nodes.new('ShaderNodeShaderToRGB')
    links.new(diffuse.outputs[0], lit.inputs[0])
    grey = nodes.new('ShaderNodeRGBToBW')
    links.new(lit.outputs['Color'], grey.inputs[0])
    ramp = nodes.new('ShaderNodeValToRGB')
    links.new(grey.outputs[0], ramp.inputs['Fac'])
    stops = [(0.0, shade), (STEPS[0] - SOFT, shade), (STEPS[0] + SOFT, mid), (STEPS[1] - SOFT, mid),
             (STEPS[1] + SOFT, light), (1.0, light)]
    elements = ramp.color_ramp.elements
    while len(elements) < len(stops):
        elements.new(0.5)
    for element, (position, colour) in zip(elements, stops):
        element.position = position
        element.color = colour
    colour = ramp.outputs['Color']

    if image is not None:
        coords = nodes.new('ShaderNodeTexCoord')
        scale = nodes.new('ShaderNodeVectorMath')
        scale.operation = 'SCALE'
        scale.inputs['Scale'].default_value = 3.5  # one tile of the skin per 0.29 m
        links.new(coords.outputs['Object'], scale.inputs[0])
        texture = nodes.new('ShaderNodeTexImage')
        texture.image = image
        texture.projection = 'BOX'
        texture.projection_blend = 0.3
        texture.interpolation = 'Cubic'
        links.new(scale.outputs['Vector'], texture.inputs['Vector'])
        # the skin divided by its mean varies around 1, so the step colours stay what PAINTS says
        normal = nodes.new('ShaderNodeVectorMath')
        normal.operation = 'MULTIPLY'
        normal.inputs[1].default_value = [1 / m for m in mean]
        links.new(texture.outputs['Color'], normal.inputs[0])
        painted = nodes.new('ShaderNodeVectorMath')
        painted.operation = 'MULTIPLY'
        links.new(colour, painted.inputs[0])
        links.new(normal.outputs['Vector'], painted.inputs[1])
        colour = painted.outputs['Vector']

    if vary > 0:
        # each leaf of the cape a little lighter or darker than the next, as a painter varies the mix
        info = nodes.new('ShaderNodeObjectInfo')
        spread = node('ShaderNodeMapRange', **{'From Min': 0.0, 'From Max': 1.0, 'To Min': 1 - vary, 'To Max': 1 + vary})
        links.new(info.outputs['Random'], spread.inputs['Value'])
        varied = nodes.new('ShaderNodeVectorMath')
        varied.operation = 'SCALE'
        links.new(colour, varied.inputs[0])
        links.new(spread.outputs['Result'], varied.inputs['Scale'])
        colour = varied.outputs['Vector']

    geometry = nodes.new('ShaderNodeNewGeometry')
    toward = node('ShaderNodeVectorMath')
    toward.operation = 'DOT_PRODUCT'
    toward.inputs[1].default_value = RIM_FROM
    links.new(geometry.outputs['Normal'], toward.inputs[0])
    side = node('ShaderNodeMapRange', **{'From Min': 0.2, 'From Max': 0.5})
    links.new(toward.outputs['Value'], side.inputs['Value'])
    weight = node('ShaderNodeLayerWeight', Blend=0.5)
    edge = node('ShaderNodeMapRange', **{'From Min': 0.5, 'From Max': 0.68})
    links.new(weight.outputs['Facing'], edge.inputs['Value'])
    rim = node('ShaderNodeMath')
    rim.operation = 'MULTIPLY'
    links.new(side.outputs['Result'], rim.inputs[0])
    links.new(edge.outputs['Result'], rim.inputs[1])
    # the inside of the cape, seen through its opening, faces away: no rim there
    front = node('ShaderNodeMath')
    front.operation = 'SUBTRACT'
    front.inputs[0].default_value = 1.0
    links.new(geometry.outputs['Backfacing'], front.inputs[1])
    rim_front = node('ShaderNodeMath')
    rim_front.operation = 'MULTIPLY'
    links.new(rim.outputs['Value'], rim_front.inputs[0])
    links.new(front.outputs['Value'], rim_front.inputs[1])
    rim = rim_front
    rim_colour = node('ShaderNodeVectorMath')
    rim_colour.operation = 'SCALE'
    rim_colour.inputs[0].default_value = [c * 0.9 for c in RIM[:3]]
    links.new(rim.outputs['Value'], rim_colour.inputs['Scale'])
    total = node('ShaderNodeVectorMath')
    total.operation = 'ADD'
    links.new(colour, total.inputs[0])
    links.new(rim_colour.outputs['Vector'], total.inputs[1])

    emission = node('ShaderNodeEmission', Strength=1.0)
    links.new(total.outputs['Vector'], emission.inputs['Color'])
    links.new(emission.outputs['Emission'], nodes['Material Output'].inputs['Surface'])
    return material


MATERIALS = {}


def make_materials():
    image, mean = skin_image()
    MATERIALS['skin'] = toon_material('skin', 'skin', image, mean)
    MATERIALS['cape'] = toon_material('cape', 'cape', image, mean, vary=0.16)
    MATERIALS['joint'] = toon_material('joint', 'joint', image, mean)
    MATERIALS['eye'] = toon_material('eye', 'eye')


# --- building blocks --------------------------------------------------------------------------


def joint(name, parent, location, rotation=(0, 0, 0)):
    empty = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(empty)
    empty.parent = parent
    empty.location = location
    empty.rotation_mode = 'XYZ'
    empty.rotation_euler = [math.radians(a) for a in rotation]
    return empty


def mesh_object(name, bm, material, parent, location=(0, 0, 0), rotation=(0, 0, 0), smooth=False):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.parent = parent
    obj.location = location
    obj.rotation_mode = 'XYZ'
    obj.rotation_euler = [math.radians(a) for a in rotation]
    mesh.materials.append(MATERIALS[material])
    # flat facets: a carved and painted puppet, not a smooth toy
    if smooth:
        mesh.shade_smooth()
    else:
        mesh.shade_flat()
    return obj


def from_pydata(verts, faces):
    bm = bmesh.new()
    vs = [bm.verts.new(v) for v in verts]
    for face in faces:
        bm.faces.new([vs[i] for i in face])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def stick(material, parent, location, length, r0, r1=None, rotation=(0, 0, 0), sides=6, name='stick'):
    """A tapered six-sided rod from `location` down the local -z, `length` long: a limb from its joint."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=sides, radius1=r1 if r1 else r0,
                          radius2=r0, depth=length)
    bmesh.ops.translate(bm, verts=bm.verts, vec=(0, 0, -length / 2))
    return mesh_object(name, bm, material, parent, location, rotation)


def nub(material, parent, location, radius, scale=(1, 1, 1), name='nub'):
    """A faceted ball: the joints of the puppet, and its eyes."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=radius)
    bmesh.ops.scale(bm, vec=scale, verts=bm.verts)
    return mesh_object(name, bm, material, parent, location)


def ball(material, parent, location, radius, scale=(1, 1, 1), name='ball'):
    """A smooth ball: the eyes, the one round thing on the puppet."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=16, radius=radius)
    bmesh.ops.scale(bm, vec=scale, verts=bm.verts)
    return mesh_object(name, bm, material, parent, location, smooth=True)


def rings_solid(rings, apex_top=None, apex_bottom=None):
    """A closed body from horizontal rings of equal count, each a list of (x, y, z), plus pointed ends."""
    verts = [v for ring in rings for v in ring]
    n = len(rings[0])
    faces = []
    for r in range(len(rings) - 1):
        a, b = r * n, (r + 1) * n
        faces += [(a + i, a + (i + 1) % n, b + (i + 1) % n, b + i) for i in range(n)]
    if apex_bottom is not None:
        verts.append(apex_bottom)
        k = len(verts) - 1
        faces += [((i + 1) % n, i, k) for i in range(n)]
    else:
        faces.append(tuple(reversed(range(n))))
    if apex_top is not None:
        verts.append(apex_top)
        k = len(verts) - 1
        top = (len(rings) - 1) * n
        faces += [(top + i, top + (i + 1) % n, k) for i in range(n)]
    else:
        faces.append(tuple((len(rings) - 1) * n + i for i in range(n)))
    return from_pydata(verts, faces)


def leaf(material, parent, location, width, length, rotation, fold=0.25, name='leaf'):
    """A pointed leaf hanging from its stem edge down the local -z, folded along its midrib: its two
    halves bend back by `fold` of its width, so it catches the light on two facets."""
    w = width / 2
    verts = [(-w, fold * w, 0), (0, 0, 0.004), (w, fold * w, 0), (0, fold * w * 0.4, -length)]
    faces = [(0, 3, 1), (1, 3, 2)]  # wound so the face that looks out of the cape is the front face
    bm = bmesh.new()
    vs = [bm.verts.new(v) for v in verts]
    for face in faces:
        bm.faces.new([vs[i] for i in face])
    return mesh_object(name, bm, material, parent, location, rotation)


# --- the figure -------------------------------------------------------------------------------

HIPS_Z = 0.354
THIGH = 0.17
SHIN = 0.172


def ring(count, width, depth, z, back=1.0):
    """`count` points round an ellipse at height `z`, a point to the front (-y) so a ridge runs down the
    middle of the face; `back` stretches the half behind."""
    points = []
    for i in range(count):
        a = -math.pi / 2 + 2 * math.pi * i / count
        y = depth * math.sin(a)
        points.append((width * math.cos(a), y * (back if y > 0 else 1), z))
    return points


def build_head(parent):
    """A long, narrow diamond 0.276 m high: eight facets above a belt at 0.11 m, eight below, its top
    leaning a little back; two huge blank eyes on the front facets. Each eye has a lid: a dark shell a
    little larger than the eye, half a sphere, that lies round the back of the eye while it is open and
    swings down over its front to shut it. Eye and lid sit in one squashed joint, so the lid turns on
    the eye's own surface."""
    head_h = 0.276
    belt = ring(8, 0.07, 0.05, 0.11, back=1.15)
    bm = rings_solid([belt], apex_top=(0, 0.014, head_h), apex_bottom=(0, -0.004, 0.0))
    mesh_object('head', bm, 'skin', parent)
    lids = []
    for side, sx in (('l', 1), ('r', -1)):
        pivot = joint(f'eye_{side}', parent, (sx * 0.033, -0.038, 0.122), rotation=(0, 0, sx * 24))
        pivot.scale = (1.0, 0.42, 1.06)
        ball('eye', pivot, (0, 0, 0), 0.032, name=f'eye_{side}')
        lid = joint(f'lid_{side}', pivot, (0, 0, 0))
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=16, radius=0.0345)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -1e-6], context='VERTS')
        mesh_object(f'lid_{side}', bm, 'joint', lid, smooth=True)
        lids.append(lid)
    return lids


def build_hand(parent, name):
    """A small wedge of a palm and three long thin fingers, each on a knuckle joint that curls."""
    nub('joint', parent, (0, 0, 0), 0.011, name=f'{name}_wrist')
    bm = rings_solid([ring(4, 0.017, 0.008, 0.0), ring(4, 0.023, 0.007, -0.026)])
    mesh_object(f'{name}_palm', bm, 'skin', parent)
    knuckles = []
    for i, spread in enumerate((-20, 0, 20)):
        knuckle = joint(f'{name}_knuckle_{i}', parent, (math.sin(math.radians(spread)) * 0.016, 0, -0.026),
                        rotation=(0, spread, 0))
        stick('skin', knuckle, (0, 0, 0), 0.056 - abs(spread) * 0.0004, 0.0058, 0.003, name=f'{name}_finger_{i}')
        knuckles.append(knuckle)
    return knuckles


def build_cape(parent, rng):
    """Three rows of dark blue triangular leaves hung round the back and sides of a cone that flares from
    the shoulders down to the knees, open at the front; the lowest row longest and ragged. Returns the
    leaves that close the front, which only the crouch shows, when the folk wraps itself up."""
    # (top of the row, radius of the cone there, leaf length, leaf width, leaves, flare in degrees)
    rows = [(0.03, 0.06, 0.16, 0.08, 9, 12), (-0.06, 0.085, 0.2, 0.095, 11, 12), (-0.15, 0.112, 0.21, 0.095, 13, 12)]
    for r, (z, radius, length, width, count, flare) in enumerate(rows):
        span = math.radians(115 + r * 5)  # the arc from the back round each side; the front stays open
        for i in range(count):
            u = (i + 0.5) / count
            phi = -span + 2 * span * u + rng.uniform(-0.05, 0.05)
            x, y = radius * math.sin(phi), radius * math.cos(phi)
            # turn the leaf's face out of the cone at phi, then tip its point outwards by the flare
            yaw = 180 - math.degrees(phi)
            leaf('cape', parent, (x, y, z + rng.uniform(-0.008, 0.008)), width * rng.uniform(0.9, 1.15),
                 length * rng.uniform(0.85, 1.25), rotation=(-(flare + rng.uniform(-3, 3)), rng.uniform(-6, 6), yaw),
                 name=f'cape_{r}_{i}')
    wrap = []
    for r, (z, radius, length, width, count, flare) in enumerate(rows):
        for i in range(5):
            phi = math.pi + math.radians(-56 + 28 * i + rng.uniform(-4, 4) + 14 * (r % 2))
            x, y = 1.12 * radius * math.sin(phi), 1.12 * radius * math.cos(phi)
            wrap.append(leaf('cape', parent, (x, y, z - 0.01), width * rng.uniform(1.0, 1.2),
                             length * rng.uniform(0.9, 1.15),
                             rotation=(-(flare + rng.uniform(-3, 3)), rng.uniform(-6, 6), 180 - math.degrees(phi)),
                             name=f'wrap_{r}_{i}'))
    # the collar: a star of short leaves round the foot of the neck, pointing out and a little down
    for i in range(9):
        phi = 2 * math.pi * i / 9 + math.pi / 9
        x, y = 0.022 * math.sin(phi), 0.022 * math.cos(phi)
        leaf('cape', parent, (x, y, 0.06), 0.044, rng.uniform(0.07, 0.095),
             rotation=(-rng.uniform(62, 78), 0, 180 - math.degrees(phi)), fold=0.35, name=f'collar_{i}')
    return wrap


def build_folk(root):
    """The puppet, 0.9 m from its soles to the tip of its head, facing -y, standing on z = 0."""
    rng = random.Random(SEED)
    rig = {}
    hips = rig['hips'] = joint('hips', root, (0, 0, HIPS_Z))
    nub('joint', hips, (0, 0, 0.0), 0.022, scale=(1.3, 1.0, 0.8), name='pelvis')
    spine = rig['spine'] = joint('spine', hips, (0, 0, 0.01))
    # the body: a small six-sided bean, narrow at the waist, a ridge down its front
    body = [ring(6, 0.032, 0.028, 0.0), ring(6, 0.056, 0.045, 0.05), ring(6, 0.058, 0.047, 0.11),
            ring(6, 0.044, 0.036, 0.17)]
    mesh_object('body', rings_solid(body, apex_top=(0, 0.004, 0.205)), 'skin', spine)
    chest = rig['chest'] = joint('chest', spine, (0, 0, 0.15))
    # the cape hangs from a joint of its own at the shoulders, so a pose can let it swing back towards
    # the plumb line as the body bends: it is cloth, not armour
    cape = rig['cape'] = joint('cape', chest, (0, 0, 0.03))
    rig['wrap'] = build_cape(cape, rng)
    neck = rig['neck'] = joint('neck', chest, (0, 0, 0.05))
    stick('skin', neck, (0, 0, 0.065), 0.075, 0.0085, 0.01, name='neck')
    head = rig['head'] = joint('head', neck, (0, 0, 0.06))
    rig['lids'] = build_head(head)

    for side, sx in (('l', 1), ('r', -1)):
        shoulder = rig[f'shoulder_{side}'] = joint(f'shoulder_{side}', chest, (sx * 0.05, 0, 0.0))
        nub('joint', shoulder, (0, 0, 0), 0.014, name=f'shoulder_{side}')
        stick('skin', shoulder, (0, 0, 0), 0.165, 0.0105, 0.0085, name=f'upper_arm_{side}')
        elbow = rig[f'elbow_{side}'] = joint(f'elbow_{side}', shoulder, (0, 0, -0.165))
        nub('joint', elbow, (0, 0, 0), 0.0105, name=f'elbow_{side}')
        stick('skin', elbow, (0, 0, 0), 0.155, 0.0085, 0.0075, name=f'forearm_{side}')
        wrist = rig[f'wrist_{side}'] = joint(f'wrist_{side}', elbow, (0, 0, -0.157))
        rig[f'fingers_{side}'] = build_hand(wrist, f'hand_{side}')

        hip = rig[f'hip_{side}'] = joint(f'hip_{side}', hips, (sx * 0.034, 0, -0.008))
        stick('skin', hip, (0, 0, 0), THIGH, 0.0125, 0.0105, name=f'thigh_{side}')
        knee = rig[f'knee_{side}'] = joint(f'knee_{side}', hip, (0, 0, -THIGH))
        nub('joint', knee, (0, 0, 0), 0.0125, name=f'knee_{side}')
        stick('skin', knee, (0, 0, 0), SHIN, 0.0105, 0.0085, name=f'shin_{side}')
        ankle = rig[f'ankle_{side}'] = joint(f'ankle_{side}', knee, (0, 0, -SHIN))
        # the foot: a flat pointed kite with three toes, splayed outwards so it reads from the front
        toes = [(0, 0.016), (0.012, -0.03), (0.02, -0.07), (0.004, -0.052), (0, -0.082), (-0.004, -0.052),
                (-0.02, -0.07), (-0.012, -0.03)]
        bm = rings_solid([[(x, y, -0.012) for x, y in toes], [(x * 0.8, y * 0.85, -0.003) for x, y in toes]])
        foot = joint(f'foot_{side}', ankle, (0, 0, 0), rotation=(0, 0, sx * 28))
        rig[f'foot_{side}'] = foot
        mesh_object(f'foot_{side}', bm, 'skin', foot)
    return rig


# --- poses ------------------------------------------------------------------------------------


def degrees(*angles):
    return [math.radians(a) for a in angles]


def stand(rig):
    """The rest pose: upright, arms hanging a little out, fingers loose, eyes open."""
    for name in ('hips', 'spine', 'chest', 'cape', 'neck', 'head'):
        rig[name].rotation_euler = (0, 0, 0)
    rig['hips'].location = (0, 0, HIPS_Z)
    rig['cape'].scale = (1, 1, 1)
    for obj in rig['wrap']:
        obj.hide_render = True
    for side, sx in (('l', 1), ('r', -1)):
        rig[f'shoulder_{side}'].rotation_euler = degrees(-4, -sx * 9, 0)
        rig[f'elbow_{side}'].rotation_euler = degrees(-10, sx * 4, 0)
        rig[f'wrist_{side}'].rotation_euler = degrees(-6, 0, sx * 10)
        for knuckle in rig[f'fingers_{side}']:
            knuckle.rotation_euler.x = math.radians(-12)
        rig[f'hip_{side}'].rotation_euler = degrees(0, -sx * 2.5, 0)
        rig[f'knee_{side}'].rotation_euler = (0, 0, 0)
        rig[f'ankle_{side}'].rotation_euler = degrees(0, sx * 2.5, 0)
    blink(rig, -90)


def blink(rig, lid):
    """Turns both lids about the eye's horizontal axis by `lid` degrees: at -90 the shell lies behind the
    eye, which is open; at 0 it covers the upper half; at 95 the front of the eye is shut."""
    for joint_ in rig['lids']:
        joint_.rotation_euler = (math.radians(lid), 0, 0)


def reach(upper, lower, target, pole, lengths):
    """Two-bone IK: turns `upper` and bends `lower` (a child hanging from it along -z) so the end of
    `lower` lands on the world point `target`, the bend pointing towards the world direction `pole`."""
    bpy.context.view_layer.update()
    to_local = upper.parent.matrix_world.inverted()
    start = Vector(upper.location)
    goal = to_local @ Vector(target)
    bend_to = (to_local.to_3x3() @ Vector(pole)).normalized()
    l1, l2 = lengths
    d = goal - start
    span = min(d.length, (l1 + l2) * 0.999)
    aim = d.normalized()
    normal = aim.cross(bend_to).normalized()
    # the upper bone turns off the aim towards the pole by the angle the triangle of the two bones makes
    open_ = math.acos(max(-1.0, min(1.0, (l1 * l1 + span * span - l2 * l2) / (2 * l1 * span))))
    u = (Matrix.Rotation(-open_, 3, normal) @ aim).normalized()
    if u.dot(bend_to) < aim.dot(bend_to):
        u = (Matrix.Rotation(open_, 3, normal) @ aim).normalized()
    side = normal.cross(u)
    upper.rotation_euler = Matrix((normal, side, -u)).transposed().to_euler('XYZ')
    elbow = start + u * l1
    f = (start + aim * span - elbow).normalized()
    lower.rotation_euler = (math.atan2(f.dot(side), f.dot(u)), 0, 0)


def level(joint_, turn=0.0, frame=None, share=1.0):
    """Turns `joint_` so it lies in the world as `frame` says — by default flat on the ground, turned
    `turn` degrees about the vertical, as a foot stands —; `share` below 1 turns it only so far there
    from where it hangs."""
    bpy.context.view_layer.update()
    goal = frame if frame is not None else Matrix.Rotation(math.radians(turn), 3, 'Z')
    parent = joint_.parent.matrix_world.to_3x3().normalized()
    local = (parent.inverted() @ goal).to_quaternion()
    joint_.rotation_euler = joint_.rotation_euler.to_quaternion().slerp(local, share).to_euler('XYZ')


def peek(rig, t):
    """The lean out from behind the cover at `t` (0 hidden … 1 out). The whole upper body leans, hinged
    at the hips over knees that give a little, the head in line with the spine and at the end cocked a
    little back the other way, curious; from about frame 4 the leading hand comes up and takes hold of
    the edge of the cover. The arms hang at rest until then.

    A positive turn about y leans a joint's top towards image +x."""
    stand(rig)
    lean = smoothstep(0.1, 1.0, t)
    grip = smoothstep(0.45, 0.95, t)
    tilt = (18 * lean, 14 * lean, 10 * lean)  # hips, spine, chest
    body = sum(tilt)
    rig['hips'].location = (0.04 * lean, 0, HIPS_Z - 0.02 * lean)
    rig['hips'].rotation_euler = degrees(0, tilt[0], 0)
    rig['spine'].rotation_euler = degrees(0, tilt[1], 0)
    rig['chest'].rotation_euler = degrees(0, tilt[2], 0)
    # the cape swings part of the way back towards the plumb line: it is cloth
    rig['cape'].rotation_euler = degrees(0, -0.45 * body, 0)
    rig['neck'].rotation_euler = degrees(0, -2 * lean, 0)
    rig['head'].rotation_euler = degrees(0, -8 * grip, -6 * grip)
    # the feet stay where they stood; as the hips sink the knees bend forwards
    for side, sx in (('l', 1), ('r', -1)):
        reach(rig[f'hip_{side}'], rig[f'knee_{side}'], (sx * 0.042, 0, 0.012), (0, -1, 0), (THIGH, SHIN))
        level(rig[f'ankle_{side}'])
    # both arms hang plumb from the leaning shoulders, the elbows a little bent ...
    bpy.context.view_layer.update()
    arms = (0.165, 0.157)
    for side, sx in (('l', 1), ('r', -1)):
        shoulder = rig[f'shoulder_{side}'].matrix_world.translation
        rest = shoulder + Vector((sx * 0.03, -0.02, -0.31))
        target = rest
        if side == 'l':
            # ... until the leading hand rises and takes hold of the edge of the cover beside the head
            hold = Vector((COVER_X + 0.035, -0.04, 0.6))
            target = rest.lerp(hold, grip)
        reach(rig[f'shoulder_{side}'], rig[f'elbow_{side}'], target, (sx * 0.3, 1, -0.4), arms)
    # the hand holds the edge: fingers pointing back across the edge to image -x, spread up and down,
    # curling away round the cover. Its local -z is where the fingers point, -y where they curl
    holding = Matrix(((0, 0, 1), (0, -1, 0), (1, 0, 0))).transposed()
    level(rig['wrist_l'], frame=holding, share=grip)
    for knuckle in rig['fingers_l']:
        knuckle.rotation_euler.x = math.radians(-12 - 48 * grip)


def hide(rig):
    """Squatting low with the cape pulled shut round it, a bundle of leaves: only the head and the eyes
    look out over the collar. Arms and legs are folded away inside."""
    stand(rig)
    rig['hips'].location = (0, 0, 0.12)
    rig['spine'].rotation_euler = degrees(8, 0, 0)
    rig['neck'].rotation_euler = degrees(-6, 0, 0)
    rig['head'].rotation_euler = degrees(-10, 9, -6)
    # the cape bunches up as the puppet sinks, and flares where it meets the ground
    rig['cape'].rotation_euler = degrees(-8, 0, 0)
    rig['cape'].scale = (1.25, 1.25, 0.76)
    for obj in rig['wrap']:
        obj.hide_render = False
    for side, sx in (('l', 1), ('r', -1)):
        reach(rig[f'hip_{side}'], rig[f'knee_{side}'], (sx * 0.05, 0.0, 0.012), (sx * 0.4, -1, 0.3), (THIGH, SHIN))
        level(rig[f'ankle_{side}'], sx * 12)
        reach(rig[f'shoulder_{side}'], rig[f'elbow_{side}'], (sx * 0.02, -0.06, 0.3), (sx, 0.3, -0.4),
              (0.165, 0.157))
        for knuckle in rig[f'fingers_{side}']:
            knuckle.rotation_euler.x = math.radians(-60)


def pose(rig, anim, frame):
    if anim == 'peek':
        peek(rig, frame / (ANIMATIONS['peek'] - 1))
    elif anim == 'blink':
        peek(rig, 1.0)
        blink(rig, (-90, 0, 95, 0)[frame])
    else:
        hide(rig)


# --- main -------------------------------------------------------------------------------------


def main():
    os.makedirs(OUT, exist_ok=True)
    scene = reset()
    make_materials()
    add_light()
    add_camera(scene)
    rig = build_folk(joint('folk', None, (0, 0, 0)))
    names = [f'{anim}-{frame:02d}' for anim, count in ANIMATIONS.items() for frame in range(count)]
    unknown = sorted(set(ONLY or []) - set(names))
    if unknown:
        sys.exit(f'no such frames: {", ".join(unknown)}; the frames are {", ".join(names)}')
    frames = []
    for anim, count in ANIMATIONS.items():
        for frame in range(count):
            name = f'{anim}-{frame:02d}'
            if ONLY and name not in ONLY:
                continue
            pose(rig, anim, frame)
            bpy.context.view_layer.update()
            scene.render.filepath = os.path.join(OUT, f'{name}.png')
            bpy.ops.render.render(write_still=True)
            frames.append(name)
    print(f'rendered {len(frames)} frames')
    if ONLY:
        return  # a look at some frames leaves folk.json as the last full run wrote it
    width = ORTHO * WIDTH / HEIGHT
    with open(os.path.join(OUT, 'folk.json'), 'w') as file:
        json.dump({'width': WIDTH, 'height': HEIGHT, 'metresHigh': ORTHO, 'anchorU': ANCHOR_U,
                   'anchorV': ANCHOR_V, 'coverU': round(ANCHOR_U + COVER_X / width, 4), 'frames': frames},
                  file, indent=2)


main()
