"""Runs inside Blender: builds the two figures of the emissive maze — the runner, a courier android
in a graphite suit with a cyan visor and cyan light stripes on its arms, shins and chest, and the
crawler, a six-legged maintenance bot with four red eyes and cyan and amber stripes down its back —
poses each per frame of its walk and renders every frame twice from eight directions:

    blender -b --factory-startup --python blender_figures.py -- <out-dir> [--draft] [--cpu]

`--draft` renders with an eighth of the samples, `--cpu` on the CPU even where Cycles finds a GPU.

The two renders of a frame are the colour and the glow, pixel for pixel alike: the same geometry,
camera, pixel filter and seed, so their edges fall on the same pixels.

- **colour** (`<name>.png`): lit with Cycles — a warm key from the front left, a cyan rim from the
  back left, a magenta rim from the back right —, AgX (Medium High Contrast), denoised, transparent
  film, straight alpha. The glowing parts show as lit panels in their colour.
- **glow** (`glow/<name>.png`): no light at all; every material emits its glow colour at strength 1
  under the Standard view transform, a material that does not glow emits black. Opaque, black where
  nothing glows; what lies in front of a glowing part hides it.

The views turn the figure, not the camera, so the lights stay where they are: `front` faces the
camera, `back` away from it, `left` faces screen-left, `right` screen-right, and the four between
them an eighth of a turn apart — `front-right`, `back-right`, `back-left`, `front-left`. The camera is
orthographic, `ORTHO` metres across, looking down at `ELEVATION` degrees; the ground point under the
figure lands at `ANCHOR_V` of the frame height from its bottom, in the middle of its width.

Writes `<out-dir>/<figure>_<view>_<frame>.png`, `<out-dir>/glow/<figure>_<view>_<frame>.png` and
`<out-dir>/renders.json`.
"""

import json
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

ARGS = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
OUT = os.path.abspath(ARGS[0] if ARGS and not ARGS[0].startswith('--') else '/tmp/emissive-maze-figures')
DRAFT = '--draft' in ARGS
CPU = '--cpu' in ARGS
# a look at a few frames while the figures are worked on: `--only=runner --views=front,right --frames=0,2`
ONLY = next((a.split('=', 1)[1] for a in ARGS if a.startswith('--only=')), None)
ONLY_VIEWS = next((a.split('=', 1)[1].split(',') for a in ARGS if a.startswith('--views=')), None)
ONLY_FRAMES = next(([int(f) for f in a.split('=', 1)[1].split(',')] for a in ARGS if a.startswith('--frames=')), None)

FRAME_PX = 512
ORTHO = 2.4  # metres across the frame
ELEVATION = 35  # degrees the camera looks down
ANCHOR_V = 0.14  # the ground point under a figure, as a share of the frame height from its bottom
FRAMES = 8  # frames of a walk cycle
SAMPLES = 128
GLOW_SAMPLES = 32

VIEWS = {
    'front': 0,
    'front-right': 45,
    'right': 90,
    'back-right': 135,
    'back': 180,
    'back-left': -135,
    'left': -90,
    'front-left': -45,
}

print('blender', bpy.app.version_string)
if bpy.app.version[:2] < (5, 2):
    sys.exit(f'Blender 5.2 or later expected, running {bpy.app.version_string}')


# --- scene ------------------------------------------------------------------------------------


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.render.resolution_x = FRAME_PX
    scene.render.resolution_y = FRAME_PX
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.filter_size = 1.5
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.image_settings.color_depth = '8'
    scene.cycles.seed = 7
    scene.cycles.max_bounces = 6
    scene.cycles.sample_clamp_indirect = 4
    try:
        if CPU:
            raise RuntimeError('--cpu asked for')
        prefs = bpy.context.preferences.addons['cycles'].preferences
        for kind in ('OPTIX', 'CUDA', 'HIP', 'ONEAPI', 'METAL'):
            try:
                prefs.compute_device_type = kind
            except TypeError:
                continue
            prefs.get_devices()
            gpus = [d for d in prefs.devices if d.type == kind]
            if gpus:
                for d in prefs.devices:
                    d.use = d.type == kind
                scene.cycles.device = 'GPU'
                break
    except Exception as error:  # noqa: BLE001 - a missing GPU renders on the CPU
        print('no GPU for Cycles, rendering on the CPU:', error)

    world = bpy.data.worlds.new('world')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.012, 0.016, 0.03, 1)
    scene.world = world
    return scene


def colour_mode(scene):
    """The lit render: AgX, the lights on, every material as designed."""
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.view_settings.exposure = 0.0
    scene.render.film_transparent = True
    scene.cycles.samples = max(16, SAMPLES // 8) if DRAFT else SAMPLES
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = 'OPENIMAGEDENOISE'
    scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0
    for light in LIGHTS:
        light.hide_render = False
    for slot, (lit, _glow) in SLOTS:
        slot.material = lit


def glow_mode(scene):
    """The glow render: no light, the Standard view, each material its glow twin."""
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.look = 'None'
    scene.view_settings.exposure = 0.0
    scene.render.film_transparent = False
    scene.cycles.samples = GLOW_SAMPLES
    scene.cycles.use_denoising = False
    scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.0
    for light in LIGHTS:
        light.hide_render = True
    for slot, (_lit, glow) in SLOTS:
        slot.material = glow


# --- materials --------------------------------------------------------------------------------

# (base colour sRGB, metallic, roughness, glow colour sRGB or None, emission strength of the lit render)
MATERIALS = {
    'suit': ('#1a1e28', 0.0, 0.62, None, 0),
    'armour': ('#4a5468', 0.75, 0.32, None, 0),
    'shell': ('#d8dce4', 0.1, 0.34, None, 0),  # off-white plates: bright, and no glow
    'hazard': ('#e2571e', 0.0, 0.45, None, 0),  # safety orange marks
    'joint': ('#0d0f14', 0.4, 0.5, None, 0),
    'visor': ('#04080c', 0.0, 0.12, '#38f4ff', 3.5),
    'stripe': ('#04080c', 0.0, 0.3, '#2ee6ff', 3.0),
    'eye': ('#0a0204', 0.0, 0.15, '#ff2a3c', 4.0),
    'amber': ('#0a0602', 0.0, 0.3, '#ffa01e', 3.0),
}


def srgb(hex_colour):
    value = int(hex_colour.lstrip('#'), 16)
    channels = [((value >> shift) & 255) / 255 for shift in (16, 8, 0)]
    return [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels] + [1.0]


def lit_material(name, base, metallic, roughness, glow, strength):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    bsdf = material.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = srgb(base)
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = roughness
    if glow is not None:
        bsdf.inputs['Emission Color'].default_value = srgb(glow)
        bsdf.inputs['Emission Strength'].default_value = strength
    return material


def glow_material(name, glow):
    material = bpy.data.materials.new(f'{name}.glow')
    material.use_nodes = True
    nodes = material.node_tree.nodes
    nodes.remove(nodes['Principled BSDF'])
    emission = nodes.new('ShaderNodeEmission')
    emission.inputs['Color'].default_value = srgb(glow) if glow is not None else (0, 0, 0, 1)
    emission.inputs['Strength'].default_value = 1.0
    material.node_tree.links.new(emission.outputs['Emission'], nodes['Material Output'].inputs['Surface'])
    return material


PAIRS = {}
SLOTS = []
LIGHTS = []
CUTTERS = set()


def make_materials():
    for name, (base, metallic, roughness, glow, strength) in MATERIALS.items():
        PAIRS[name] = (lit_material(name, base, metallic, roughness, glow, strength), glow_material(name, glow))


# --- building blocks --------------------------------------------------------------------------


def link(obj, parent):
    bpy.context.scene.collection.objects.link(obj)
    obj.parent = parent
    return obj


def joint(name, parent, location, rotation=(0, 0, 0)):
    empty = link(bpy.data.objects.new(name, None), parent)
    empty.location = location
    empty.rotation_mode = 'XYZ'
    empty.rotation_euler = [math.radians(a) for a in rotation]
    return empty


def finish(obj, material, parent, location, rotation, bevel=0.0, subsurf=0, smooth=True):
    """Moves a freshly added primitive under `parent`, gives it its material and its modifiers."""
    for collection in list(obj.users_collection):
        collection.objects.unlink(obj)
    link(obj, parent)
    obj.location = location
    obj.rotation_mode = 'XYZ'
    obj.rotation_euler = [math.radians(a) for a in rotation]
    obj.data.materials.append(PAIRS[material][0])
    SLOTS.append((obj.material_slots[0], PAIRS[material]))
    if bevel > 0:
        modifier = obj.modifiers.new('bevel', 'BEVEL')
        modifier.width = bevel
        modifier.segments = 3
        modifier.limit_method = 'ANGLE'
    if subsurf > 0:
        modifier = obj.modifiers.new('subsurf', 'SUBSURF')
        modifier.levels = subsurf
        modifier.render_levels = subsurf
    if smooth:
        obj.data.shade_smooth()
        if bevel > 0 and subsurf == 0:
            obj.data.set_sharp_from_angle(angle=math.radians(40))
    return obj


def box(material, parent, location, size, rotation=(0, 0, 0), bevel=0.012):
    bpy.ops.mesh.primitive_cube_add(size=1)
    obj = bpy.context.active_object
    obj.data.transform(Matrix.Diagonal((*size, 1)))
    return finish(obj, material, parent, location, rotation, bevel=bevel)


def capsule(material, parent, location, radius, length, rotation=(0, 0, 0), radius2=None, vertices=16):
    """A rounded cylinder from `location` along the local -z, `length` long: `radius` at its start,
    `radius2` at its end. Unturned it hangs down, as a limb from its joint."""
    end = radius if radius2 is None else radius2
    bpy.ops.mesh.primitive_cone_add(vertices=vertices, radius1=end, radius2=radius, depth=length,
                                    end_fill_type='NGON')
    obj = bpy.context.active_object
    obj.data.transform(Matrix.Translation((0, 0, -length / 2)))
    return finish(obj, material, parent, location, rotation, bevel=min(radius, end) * 0.45)


def ball(material, parent, location, radius, scale=(1, 1, 1), rotation=(0, 0, 0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=radius)
    obj = bpy.context.active_object
    obj.data.transform(Matrix.Diagonal((*scale, 1)))
    return finish(obj, material, parent, location, rotation)


def ring(material, parent, location, radius, thickness, rotation=(0, 0, 0), scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_torus_add(major_radius=radius, minor_radius=thickness, major_segments=32,
                                     minor_segments=8)
    obj = bpy.context.active_object
    obj.data.transform(Matrix.Diagonal((*scale, 1)))
    return finish(obj, material, parent, location, rotation)


# --- the runner -------------------------------------------------------------------------------


def build_runner(root):
    """A courier android, 1.85 m: graphite suit, steel plates, off-white shoulders and helmet crown,
    a wide cyan visor, light stripes on forearms, shins and chest. Faces -y, stands on z = 0."""
    rig = {}
    hips = rig['hips'] = joint('hips', root, (0, 0, 0.98))
    box('suit', hips, (0, 0, 0.02), (0.34, 0.2, 0.16), bevel=0.04)
    box('armour', hips, (0, -0.02, 0.02), (0.3, 0.2, 0.1), bevel=0.03)
    box('hazard', hips, (0.0, -0.115, 0.05), (0.06, 0.02, 0.05), bevel=0.008)

    spine = rig['spine'] = joint('spine', hips, (0, 0, 0.1))
    capsule('suit', spine, (0, 0, 0.0), 0.13, 0.22, rotation=(180, 0, 0), radius2=0.16)
    chest = rig['chest'] = joint('chest', spine, (0, 0, 0.22))
    box('armour', chest, (0, -0.01, 0.17), (0.46, 0.27, 0.34), bevel=0.06)
    box('suit', chest, (0, -0.1, 0.2), (0.3, 0.1, 0.2), bevel=0.04)
    # the chest stripe: a chevron of two bars
    box('stripe', chest, (-0.07, -0.152, 0.2), (0.13, 0.012, 0.028), rotation=(0, 30, 0), bevel=0.004)
    box('stripe', chest, (0.07, -0.152, 0.2), (0.13, 0.012, 0.028), rotation=(0, -30, 0), bevel=0.004)
    # the pack on the back, with two vents of light
    box('armour', chest, (0, 0.17, 0.17), (0.32, 0.12, 0.3), bevel=0.04)
    box('stripe', chest, (-0.07, 0.232, 0.2), (0.03, 0.012, 0.18), bevel=0.004)
    box('stripe', chest, (0.07, 0.232, 0.2), (0.03, 0.012, 0.18), bevel=0.004)

    neck = rig['neck'] = joint('neck', chest, (0, 0, 0.36))
    capsule('joint', neck, (0, 0, 0), 0.06, 0.09, rotation=(180, 0, 0))
    head = rig['head'] = joint('head', neck, (0, 0, 0.09))
    ball('armour', head, (0, 0.0, 0.13), 0.145, scale=(0.95, 1.05, 1.08))
    ball('shell', head, (0, 0.02, 0.19), 0.135, scale=(0.9, 1.0, 0.75))
    # the visor: a band round the front of the helmet
    visor = ring('visor', head, (0, -0.005, 0.12), 0.135, 0.036, scale=(1.02, 1.1, 1.6))
    cut = visor.modifiers.new('front', 'BOOLEAN')
    cutter = box('joint', head, (0, 0.13, 0.125), (0.5, 0.26, 0.2), bevel=0)
    CUTTERS.add(cutter.name)
    cut.object = cutter
    cut.operation = 'DIFFERENCE'
    box('joint', head, (0, 0.0, -0.01), (0.16, 0.16, 0.06), bevel=0.02)

    for side, sx in (('l', -1), ('r', 1)):
        shoulder = rig[f'shoulder_{side}'] = joint(f'shoulder_{side}', chest, (sx * 0.29, 0, 0.27))
        ball('joint', shoulder, (0, 0, 0), 0.075)
        box('shell', shoulder, (sx * 0.03, 0, 0.05), (0.15, 0.19, 0.08), rotation=(0, sx * 22, 0), bevel=0.03)
        box('hazard', shoulder, (sx * 0.1, 0, 0.03), (0.02, 0.15, 0.035), rotation=(0, sx * 22, 0), bevel=0.006)
        capsule('suit', shoulder, (0, 0, -0.02), 0.06, 0.28, radius2=0.055)
        elbow = rig[f'elbow_{side}'] = joint(f'elbow_{side}', shoulder, (0, 0, -0.3))
        capsule('armour', elbow, (0, 0, 0), 0.058, 0.26, radius2=0.05)
        ring('stripe', elbow, (0, 0, -0.1), 0.06, 0.012)
        ring('stripe', elbow, (0, 0, -0.16), 0.056, 0.012)
        ball('joint', elbow, (0, 0, -0.3), 0.055, scale=(0.9, 1.1, 1.2))

        hip = rig[f'hip_{side}'] = joint(f'hip_{side}', hips, (sx * 0.11, 0, -0.04))
        capsule('suit', hip, (0, 0, 0), 0.085, 0.42, radius2=0.065)
        box('armour', hip, (0, -0.06, -0.17), (0.13, 0.06, 0.24), bevel=0.025)
        knee = rig[f'knee_{side}'] = joint(f'knee_{side}', hip, (0, 0, -0.44))
        box('shell', knee, (0, -0.06, 0.0), (0.12, 0.07, 0.1), bevel=0.03)
        capsule('armour', knee, (0, 0, 0), 0.07, 0.42, radius2=0.055)
        box('stripe', knee, (0, -0.072, -0.2), (0.025, 0.012, 0.2), bevel=0.004)
        ankle = rig[f'ankle_{side}'] = joint(f'ankle_{side}', knee, (0, 0, -0.45))
        box('joint', ankle, (0, -0.05, -0.045), (0.12, 0.26, 0.09), bevel=0.03)
        box('hazard', ankle, (0, -0.17, -0.05), (0.1, 0.03, 0.05), bevel=0.01)
    return rig


def pose_runner(rig, phase):
    """The walk at `phase` (0..1): legs swing ±26°, the knee bends on the swing, arms against the legs."""
    a = 2 * math.pi * phase
    s = math.sin(a)
    rig['hips'].location.z = 0.98 + 0.025 * math.cos(2 * a)
    rig['hips'].rotation_euler = (0, 0, math.radians(5 * s))
    rig['chest'].rotation_euler = (math.radians(-6), 0, math.radians(-8 * s))
    rig['head'].rotation_euler = (math.radians(4), 0, math.radians(3 * s))
    for side, sign in (('l', 1), ('r', -1)):
        swing = sign * s
        # forward is -y: a positive x rotation swings the leg back, so the swing forward is negative
        rig[f'hip_{side}'].rotation_euler = (math.radians(-26 * swing), 0, 0)
        lift = max(0.0, math.sin(a + (0 if sign > 0 else math.pi) + math.pi / 2))
        rig[f'knee_{side}'].rotation_euler = (math.radians(8 + 42 * lift), 0, 0)
        rig[f'ankle_{side}'].rotation_euler = (math.radians(-10 * swing - 12 * lift), 0, 0)
        rig[f'shoulder_{side}'].rotation_euler = (math.radians(22 * swing), math.radians(-sign * 6), 0)
        rig[f'elbow_{side}'].rotation_euler = (math.radians(-28 - 12 * max(0.0, -swing)), 0, 0)


# --- the crawler ------------------------------------------------------------------------------


def build_crawler(root):
    """A maintenance bot, 1.3 m long: a domed steel body on six legs, a head with four red eyes in
    front, a cyan stripe down the dome between two amber ones. Faces -y, stands on z = 0."""
    rig = {}
    body = rig['body'] = joint('body', root, (0, 0, 0.42))
    ball('armour', body, (0, 0.08, 0.0), 0.3, scale=(1.0, 1.45, 0.62))
    ball('shell', body, (0, 0.1, 0.08), 0.2, scale=(0.9, 1.5, 0.6))
    box('stripe', body, (0, 0.08, 0.215), (0.045, 0.42, 0.02), bevel=0.008)
    box('amber', body, (-0.12, 0.1, 0.17), (0.025, 0.3, 0.02), rotation=(0, -28, 0), bevel=0.006)
    box('amber', body, (0.12, 0.1, 0.17), (0.025, 0.3, 0.02), rotation=(0, 28, 0), bevel=0.006)
    box('hazard', body, (0, 0.5, 0.0), (0.18, 0.06, 0.08), bevel=0.02)
    ball('joint', body, (0, 0.08, -0.12), 0.24, scale=(0.9, 1.3, 0.4))

    head = rig['head'] = joint('head', body, (0, -0.36, 0.02))
    ball('armour', head, (0, -0.02, 0), 0.17, scale=(1.15, 0.9, 0.8))
    box('joint', head, (0, -0.13, 0.0), (0.26, 0.06, 0.14), bevel=0.03)
    for ex, ez, r in ((-0.06, 0.035, 0.042), (0.06, 0.035, 0.042), (-0.115, -0.02, 0.028), (0.115, -0.02, 0.028)):
        ball('eye', head, (ex, -0.165, ez), r, scale=(1, 0.6, 1))
    # two feelers
    for sx in (-1, 1):
        capsule('joint', head, (sx * 0.08, -0.06, 0.1), 0.01, 0.2, rotation=(-150, 0, sx * 25), radius2=0.006, vertices=8)

    for side, sx in (('l', -1), ('r', 1)):
        for i, y in enumerate((-0.2, 0.08, 0.36)):
            name = f'{side}{i}'
            splay = (-30, 0, 30)[i]
            coxa = rig[f'coxa_{name}'] = joint(f'coxa_{name}', body, (sx * 0.24, y, -0.02), rotation=(0, 0, -sx * splay))
            ball('joint', coxa, (0, 0, 0), 0.06)
            femur = rig[f'femur_{name}'] = joint(f'femur_{name}', coxa, (0, 0, 0))
            capsule('armour', femur, (0, 0, 0), 0.045, 0.34, rotation=(0, -sx * 120, 0), radius2=0.035)
            knee = joint(f'knee_{name}', femur, (sx * 0.295, 0, 0.17))
            rig[f'knee_{name}'] = knee
            ball('shell', knee, (0, 0, 0), 0.05)
            capsule('armour', knee, (0, 0, 0), 0.035, 0.6, rotation=(0, -sx * 20, 0), radius2=0.015)
            ring('stripe', knee, (sx * 0.055, 0, -0.15), 0.03, 0.008, rotation=(0, -sx * 20, 0))
    return rig


def pose_crawler(rig, phase):
    """A tripod gait at `phase`: l0, r1, l2 lift and swing while r0, l1, r2 push, then the other way."""
    a = 2 * math.pi * phase
    rig['body'].location.z = 0.42 + 0.018 * math.cos(2 * a)
    rig['body'].rotation_euler = (0, math.radians(3 * math.sin(a)), 0)
    rig['head'].rotation_euler = (math.radians(4 * math.sin(2 * a)), 0, math.radians(5 * math.sin(a)))
    for side, sx in (('l', -1), ('r', 1)):
        for i in range(3):
            name = f'{side}{i}'
            group = (i + (0 if side == 'l' else 1)) % 2
            b = a + group * math.pi
            swing = math.sin(b)
            lift = max(0.0, math.cos(b))
            # forward is -y: a swing about z moves the foot along y
            rig[f'femur_{name}'].rotation_euler = (0, math.radians(sx * -18 * lift), math.radians(sx * 20 * swing))


# --- lights and camera ------------------------------------------------------------------------


def area(name, location, energy, colour, size):
    data = bpy.data.lights.new(name, 'AREA')
    data.energy = energy
    data.color = srgb(colour)[:3]
    data.size = size
    light = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(light)
    light.location = location
    direction = Vector((0, 0, 0.9)) - Vector(location)
    light.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    LIGHTS.append(light)
    return light


def add_lights():
    area('key', (-2.6, -3.2, 3.6), 900, '#ffe6cc', 2.5)
    area('fill', (2.8, -2.4, 1.4), 90, '#7e8cff', 3.0)
    area('rim_left', (-2.4, 2.6, 2.2), 420, '#30e0ff', 1.2)
    area('rim_right', (2.6, 2.4, 2.0), 380, '#ff3ac8', 1.2)


def add_camera(scene):
    data = bpy.data.cameras.new('camera')
    data.type = 'ORTHO'
    data.ortho_scale = ORTHO
    data.clip_start = 0.1
    data.clip_end = 100
    camera = bpy.data.objects.new('camera', data)
    scene.collection.objects.link(camera)
    tilt = math.radians(ELEVATION)
    camera.rotation_euler = (math.pi / 2 - tilt, 0, 0)
    bpy.context.view_layer.update()
    forward = camera.matrix_world.to_quaternion() @ Vector((0, 0, -1))
    up = camera.matrix_world.to_quaternion() @ Vector((0, 1, 0))
    # the ground point under the figure lands ANCHOR_V of the frame above its bottom edge
    centre = up * ((0.5 - ANCHOR_V) * ORTHO)
    camera.location = centre - forward * 20
    scene.camera = camera


# --- main -------------------------------------------------------------------------------------

FIGURES = {'runner': (build_runner, pose_runner), 'crawler': (build_crawler, pose_crawler)}


def main():
    os.makedirs(os.path.join(OUT, 'glow'), exist_ok=True)
    scene = reset()
    make_materials()
    add_lights()
    add_camera(scene)
    roots = {}
    rigs = {}
    for name, (build, _pose) in FIGURES.items():
        roots[name] = joint(name, None, (0, 0, 0))
        rigs[name] = build(roots[name])
    renders = []
    for name, (_build, pose) in FIGURES.items():
        if ONLY and name != ONLY:
            continue
        for other, root in roots.items():
            for obj in [root, *root.children_recursive]:
                obj.hide_render = other != name or obj.name in CUTTERS
        for view, angle in VIEWS.items():
            if ONLY_VIEWS and view not in ONLY_VIEWS:
                continue
            roots[name].rotation_euler = (0, 0, math.radians(angle))
            for frame in range(FRAMES):
                if ONLY_FRAMES and frame not in ONLY_FRAMES:
                    continue
                pose(rigs[name], frame / FRAMES)
                bpy.context.view_layer.update()
                image = f'{name}_{view}_{frame}'
                colour_mode(scene)
                scene.render.filepath = os.path.join(OUT, f'{image}.png')
                bpy.ops.render.render(write_still=True)
                glow_mode(scene)
                scene.render.filepath = os.path.join(OUT, 'glow', f'{image}.png')
                bpy.ops.render.render(write_still=True)
                renders.append({'name': image, 'figure': name, 'view': view, 'frame': frame})
    with open(os.path.join(OUT, 'renders.json'), 'w') as file:
        json.dump({'framePx': FRAME_PX, 'ortho': ORTHO, 'elevation': ELEVATION, 'anchorV': ANCHOR_V,
                   'frames': FRAMES, 'renders': renders}, file, indent=2)
    print(f'rendered {len(renders)} frames')


main()
