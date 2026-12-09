"""Runs inside Blender: builds "the specimen room after hours" — the back room of a natural history
collection at night: shelves of specimen jars along the back wall, a pinned beetle in a glass frame,
a desk under a green lamp with a key and a magnifying glass, a high window in moonlight, and a tall
cabinet in the foreground that hides the left end of the shelves — and renders it through one
perspective camera as the art of the demo pick-targets:

    blender -b --factory-startup --python blender_room.py -- <out-dir> [--draft] [--cpu]

`--draft` renders with an eighth of the samples, `--cpu` on the CPU even where Cycles finds a GPU.

Writes into `<out-dir>`: `room.png` (1280 × 800, opaque, the room without the cabinet),
`cabinet.png` (1280 × 800, the cabinet alone over transparency, lit in the room), `moth-0.png` and
`moth-1.png` (96 × 96, a moth from above, wings out and wings raised, over transparency), and
`points.json` — for every thing of the room a target of the demo stands for, the canvas pixel of
its anchor and the box of its bounding box on the canvas, `[left, top, right, bottom]`.
"""

import json
import math
import os
import sys

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

ARGS = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
OUT = ARGS[0] if ARGS and not ARGS[0].startswith('--') else '/tmp/pick-targets-room'
DRAFT = '--draft' in ARGS
CPU = '--cpu' in ARGS

WIDTH, HEIGHT = 1280, 800
SAMPLES = 256

print('blender', bpy.app.version_string)


# --- scene ------------------------------------------------------------------------------------


def use_gpu(scene):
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
                return
    except Exception as error:  # noqa: BLE001 - a missing GPU renders on the CPU
        print('no GPU for Cycles, rendering on the CPU:', error)


def reset(width, height, samples):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.render.filter_size = 1.2
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_depth = '8'
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.view_settings.exposure = 1.2
    scene.cycles.seed = 7
    scene.cycles.samples = max(16, samples // 8) if DRAFT else samples
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = 'OPENIMAGEDENOISE'
    scene.cycles.max_bounces = 8
    scene.cycles.transparent_max_bounces = 8
    scene.cycles.sample_clamp_indirect = 6
    use_gpu(scene)
    world = bpy.data.worlds.new('dark')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.004, 0.006, 0.012, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0
    scene.world = world
    return scene


class Mat:
    """A Principled BSDF material and a few node helpers."""

    def __init__(self, name):
        self.m = bpy.data.materials.new(name)
        self.m.use_nodes = True
        self.nodes = self.m.node_tree.nodes
        self.bsdf = self.nodes['Principled BSDF']

    def node(self, kind, **props):
        n = self.nodes.new(kind)
        for key, value in props.items():
            setattr(n, key, value)
        return n

    def link(self, out, inp):
        self.m.node_tree.links.new(out, inp)

    def set(self, **values):
        for key, value in values.items():
            self.bsdf.inputs[key.replace('_', ' ')].default_value = value

    def noise(self, scale, detail=4.0, rough=0.55, vec=None):
        n = self.node('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = scale
        n.inputs['Detail'].default_value = detail
        n.inputs['Roughness'].default_value = rough
        if vec is not None:
            self.link(vec, n.inputs['Vector'])
        return n.outputs['Fac']

    def ramp(self, fac, stops):
        n = self.node('ShaderNodeValToRGB')
        els = n.color_ramp.elements
        while len(els) < len(stops):
            els.new(0.5)
        for el, (pos, color) in zip(els, stops):
            el.position = pos
            el.color = color + (1,) if len(color) == 3 else color
        self.link(fac, n.inputs['Fac'])
        return n.outputs['Color']

    def bump(self, height, strength=0.2, distance=0.02):
        n = self.node('ShaderNodeBump')
        n.inputs['Strength'].default_value = strength
        n.inputs['Distance'].default_value = distance
        self.link(height, n.inputs['Height'])
        self.link(n.outputs['Normal'], self.bsdf.inputs['Normal'])


def mat_wood(name, dark, light, scale=6.0, direction='X'):
    m = Mat(name)
    tex = m.node('ShaderNodeTexCoord').outputs['Object']
    wave = m.node('ShaderNodeTexWave', wave_type='BANDS', bands_direction=direction)
    wave.inputs['Scale'].default_value = scale
    wave.inputs['Distortion'].default_value = 3.0
    wave.inputs['Detail'].default_value = 6
    m.link(tex, wave.inputs['Vector'])
    grain = m.noise(14, 8, 0.6, tex)
    mixed = m.node('ShaderNodeMath', operation='MULTIPLY')
    m.link(wave.outputs['Fac'], mixed.inputs[0])
    m.link(grain, mixed.inputs[1])
    m.link(m.ramp(mixed.outputs[0], [(0.0, dark), (0.9, light)]), m.bsdf.inputs['Base Color'])
    m.set(Roughness=0.42, Coat_Weight=0.35, Coat_Roughness=0.25)
    m.bump(mixed.outputs[0], 0.25)
    return m.m


def mat_plaster():
    m = Mat('plaster')
    fac = m.noise(2.5, 6, 0.65)
    m.link(m.ramp(fac, [(0.3, (0.03, 0.05, 0.045)), (0.75, (0.075, 0.11, 0.095))]), m.bsdf.inputs['Base Color'])
    m.set(Roughness=0.9)
    m.bump(m.noise(30, 5, 0.7), 0.15)
    return m.m


def mat_plain(name, base, rough=0.5, metallic=0.0, emission=None, strength=0.0):
    m = Mat(name)
    m.set(Base_Color=base + (1,), Roughness=rough, Metallic=metallic)
    if emission is not None:
        m.set(Emission_Color=emission + (1,), Emission_Strength=strength)
    return m.m


def mat_glass(name, tint=(0.92, 0.97, 0.95)):
    m = Mat(name)
    m.set(Base_Color=tint + (1,), Roughness=0.03, Transmission_Weight=1.0, IOR=1.47)
    return m.m


def mat_liquid(name, tint):
    m = Mat(name)
    m.set(Base_Color=tint + (1,), Roughness=0.05, Transmission_Weight=1.0, IOR=1.34)
    return m.m


def mat_flesh(name, base):
    m = Mat(name)
    fac = m.noise(18, 5, 0.6)
    m.link(m.ramp(fac, [(0.3, tuple(c * 0.7 for c in base)), (0.8, base)]), m.bsdf.inputs['Base Color'])
    m.set(Roughness=0.45, Subsurface_Weight=0.6, Subsurface_Radius=(0.3, 0.15, 0.1))
    m.bump(m.noise(60, 4, 0.6), 0.3)
    return m.m


def obj(name, mesh_op, mat, location, scale=(1, 1, 1), rotation=(0, 0, 0), **kw):
    mesh_op(location=location, rotation=rotation, **kw)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    if mat is not None:
        o.data.materials.append(mat)
    bpy.ops.object.transform_apply(scale=True)
    return o


def smooth(o):
    for p in o.data.polygons:
        p.use_smooth = True


def cube(name, mat, center, size, rotation=(0, 0, 0)):
    return obj(name, bpy.ops.mesh.primitive_cube_add, mat, center, size, rotation, size=1)


def cylinder(name, mat, center, radius, depth, rotation=(0, 0, 0), vertices=40):
    o = obj(name, bpy.ops.mesh.primitive_cylinder_add, mat, center, (1, 1, 1), rotation, radius=radius, depth=depth, vertices=vertices)
    smooth(o)
    return o


def sphere(name, mat, center, radius, scale=(1, 1, 1), rotation=(0, 0, 0)):
    o = obj(name, bpy.ops.mesh.primitive_uv_sphere_add, mat, center, scale, rotation, radius=radius, segments=32, ring_count=16)
    smooth(o)
    return o


def point_light(name, location, energy, color, size=0.05):
    light = bpy.data.lights.new(name, 'POINT')
    light.energy = energy
    light.color = color
    light.shadow_soft_size = size
    o = bpy.data.objects.new(name, light)
    o.location = location
    bpy.context.scene.collection.objects.link(o)
    return o


# --- the room ---------------------------------------------------------------------------------


def jar(name, glass, liquid, specimen, x, y, z, radius, height):
    """A specimen jar standing at (x, y, z): glass, the liquid to its shoulder, a lid, and a specimen built by `specimen`."""
    parts = [
        cylinder(f'{name} glass', glass, (x, y, z + height / 2), radius, height),
        cylinder(f'{name} liquid', liquid, (x, y, z + height * 0.42), radius * 0.92, height * 0.8),
        cylinder(f'{name} lid', LID, (x, y, z + height + 0.012), radius * 1.06, 0.03),
    ]
    for part in specimen(x, y, z, radius, height):
        # named after its jar, so that the jars of the cabinet leave the room with their specimens
        part.name = f'{name} {part.name}'
        parts.append(part)
    return parts


def blob(mat):
    def build(x, y, z, r, h):
        return [sphere('blob', mat, (x, y, z + h * 0.4), r * 0.55, (1.0, 0.8, 1.3), (0.3, 0.2, 0.5))]

    return build


def octopus(mat):
    def build(x, y, z, r, h):
        parts = [sphere('mantle', mat, (x, y, z + h * 0.6), r * 0.42, (1, 0.9, 1.25))]
        for i in range(6):
            a = i / 6 * math.tau + 0.4
            parts.append(
                cylinder(
                    f'arm {i}', mat, (x + math.cos(a) * r * 0.32, y + math.sin(a) * r * 0.32, z + h * 0.3), r * 0.07, h * 0.42,
                    rotation=(math.sin(a) * 0.5, -math.cos(a) * 0.5, 0), vertices=12,
                )
            )
        return parts

    return build


def bounds(objects):
    corners = []
    for o in objects:
        corners += [o.matrix_world @ Vector(c) for c in o.bound_box]
    return corners


def build(scene):
    global LID
    plaster = mat_plaster()
    walnut = mat_wood('walnut', (0.05, 0.026, 0.014), (0.12, 0.064, 0.032))
    boards = mat_wood('floor boards', (0.035, 0.022, 0.014), (0.08, 0.048, 0.028), 5.0, 'Y')
    LID = mat_plain('lid', (0.18, 0.12, 0.05), 0.35, 1.0)
    brass = mat_plain('brass', (0.62, 0.45, 0.16), 0.22, 1.0)
    glass = mat_glass('glass')
    formalin = mat_liquid('formalin', (0.95, 0.85, 0.5))
    brine = mat_liquid('brine', (0.75, 0.9, 0.8))
    pale = mat_flesh('pale', (0.82, 0.72, 0.62))
    grey = mat_flesh('grey', (0.55, 0.55, 0.5))
    bone = mat_plain('bone', (0.78, 0.72, 0.6), 0.55)
    paper = mat_plain('paper', (0.72, 0.66, 0.5), 0.8)
    ink = mat_plain('ink', (0.03, 0.03, 0.04), 0.6)
    felt = mat_plain('felt', (0.02, 0.05, 0.03), 1.0)
    shade = mat_plain('shade', (0.02, 0.12, 0.06), 0.25, 0.3)
    bulb = mat_plain('bulb', (0, 0, 0), 1, emission=(1.0, 0.78, 0.45), strength=40)
    moonpane = mat_plain('moon pane', (0, 0, 0), 1, emission=(0.45, 0.6, 1.0), strength=2.5)
    beetle_shell = mat_plain('beetle', (0.01, 0.06, 0.03), 0.18, 0.9)

    # floor, back wall at y = 2.2, side walls at x = ±4.2
    cube('floor', boards, (0, -1, -0.05), (8.4, 7, 0.1))
    cube('back wall', plaster, (0, 2.25, 2), (8.4, 0.1, 4))
    cube('left wall', plaster, (-4.25, -1, 2), (0.1, 7, 4))
    cube('right wall', plaster, (4.25, -1, 2), (0.1, 7, 4))
    cube('wainscot', walnut, (0, 2.17, 0.45), (8.4, 0.06, 0.9))

    # the shelves along the back wall, from x = -3.1 to 1.05
    sx0, sx1, sy = -3.1, 1.05, 1.95
    for i, z in enumerate((0.95, 1.6, 2.25, 2.9)):
        cube(f'shelf {i}', walnut, ((sx0 + sx1) / 2, sy, z), (sx1 - sx0, 0.42, 0.04))
    for i, x in enumerate((sx0, -0.95, sx1)):
        cube(f'upright {i}', walnut, (x, sy, 1.95), (0.06, 0.42, 2.0))

    things = {}

    # jars along the shelves; the ones a target stands for go into `things`
    rows = [
        (0.97, [(-2.85, 0.11, 0.3, brine, blob(grey)), (-2.45, 0.09, 0.24, formalin, blob(pale)), (-1.9, 0.13, 0.34, formalin, octopus(pale)),
                (-1.4, 0.08, 0.22, brine, blob(grey)), (-0.6, 0.1, 0.28, formalin, blob(pale)), (-0.2, 0.07, 0.2, brine, blob(grey)),
                (0.3, 0.1, 0.3, formalin, octopus(grey)), (0.8, 0.08, 0.24, brine, blob(pale))]),
        (1.62, [(-2.8, 0.1, 0.26, formalin, blob(pale)), (-2.3, 0.08, 0.2, brine, blob(grey)), (-1.8, 0.11, 0.3, formalin, octopus(grey)),
                (-1.25, 0.08, 0.22, brine, blob(pale)), (0.15, 0.09, 0.26, brine, blob(grey)), (0.7, 0.11, 0.32, formalin, blob(pale))]),
        (2.27, [(-2.85, 0.07, 0.2, formalin, blob(pale)), (-2.05, 0.09, 0.25, brine, blob(grey)), (-0.55, 0.08, 0.24, formalin, blob(pale)),
                (0.05, 0.06, 0.18, brine, blob(grey)), (0.55, 0.09, 0.27, formalin, octopus(pale))]),
    ]
    for z, row in rows:
        for i, (x, r, h, liquid, specimen) in enumerate(row):
            jar(f'jar {z} {i}', glass, liquid, specimen, x, sy - 0.02, z, r, h)

    # the jar: a large one, a pale octopus in yellow formalin, its label tied on
    things['jar'] = jar('the jar', glass, formalin, octopus(pale), -0.48, sy - 0.03, 1.62, 0.15, 0.4)
    things['jar'].append(cube('the jar label', paper, (-0.48, sy - 0.19, 1.78), (0.14, 0.01, 0.09)))

    # the skull: a bird skull on the upper shelf, behind the cabinet in the foreground
    sk = sphere('skull cranium', bone, (-2.6, sy, 2.36), 0.09, (1.0, 0.85, 0.8))
    bk = obj('skull beak', bpy.ops.mesh.primitive_cone_add, bone, (-2.41, sy - 0.04, 2.33), (1, 1, 1), (0, math.radians(-100), math.radians(-18)), radius1=0.045, depth=0.26)
    things['skull'] = [sk, bk]

    # the vial: a slim corked tube of blue liquid, just right of the cabinet's edge
    vx = -1.62
    things['vial'] = [
        cylinder('vial glass', glass, (vx, sy - 0.05, 2.27 + 0.11), 0.028, 0.22),
        cylinder('vial liquid', mat_liquid('blue', (0.3, 0.55, 1.0)), (vx, sy - 0.05, 2.27 + 0.07), 0.024, 0.12),
        cylinder('vial cork', mat_plain('cork', (0.35, 0.22, 0.1), 0.9), (vx, sy - 0.05, 2.27 + 0.235), 0.026, 0.04),
    ]

    # the tag: a paper tag on a string under the top shelf, tiny from here
    things['tag'] = [
        cube('tag', paper, (0.86, sy - 0.2, 2.72), (0.05, 0.005, 0.075), (0, math.radians(8), 0)),
        cylinder('tag string', ink, (0.86, sy - 0.2, 2.82), 0.0025, 0.14, vertices=8),
    ]

    # the beetle: a green-black beetle pinned in a glass frame on the wall above the desk
    bx, bz = 1.95, 2.3
    frame = [
        cube('frame back', felt, (bx, 2.18, bz), (0.34, 0.02, 0.42)),
        cube('frame top', walnut, (bx, 2.16, bz + 0.22), (0.4, 0.05, 0.04)),
        cube('frame bottom', walnut, (bx, 2.16, bz - 0.22), (0.4, 0.05, 0.04)),
        cube('frame left', walnut, (bx - 0.19, 2.16, bz), (0.04, 0.05, 0.46)),
        cube('frame right', walnut, (bx + 0.19, 2.16, bz), (0.04, 0.05, 0.46)),
        cube('frame glass', glass, (bx, 2.14, bz), (0.34, 0.005, 0.42)),
    ]
    body = sphere('beetle body', beetle_shell, (bx, 2.16, bz), 0.035, (0.75, 0.4, 1.0))
    head = sphere('beetle head', beetle_shell, (bx, 2.16, bz + 0.045), 0.016, (1, 0.6, 1))
    legs = [
        cylinder(f'beetle leg {i}', ink, (bx + s * 0.035, 2.165, bz + dz), 0.002, 0.05, rotation=(0, s * math.radians(70), 0), vertices=6)
        for i, (s, dz) in enumerate([(-1, 0.02), (1, 0.02), (-1, -0.005), (1, -0.005), (-1, -0.03), (1, -0.03)])
    ]
    things['beetle'] = [body, head] + legs
    things['frame'] = frame

    # the desk with its lamp, a key and a magnifying glass; an open ledger
    dx0, dx1, dy, dz = 1.0, 3.5, 0.9, 0.8
    cube('desk top', walnut, ((dx0 + dx1) / 2, dy, dz), (dx1 - dx0, 0.9, 0.05))
    for i, (x, y) in enumerate([(dx0 + 0.08, dy - 0.38), (dx1 - 0.08, dy - 0.38), (dx0 + 0.08, dy + 0.38), (dx1 - 0.08, dy + 0.38)]):
        cube(f'desk leg {i}', walnut, (x, y, dz / 2), (0.06, 0.06, dz))
    cube('blotter', felt, (2.0, dy - 0.05, dz + 0.03), (1.1, 0.6, 0.01))
    cube('ledger l', paper, (1.8, dy - 0.05, dz + 0.045), (0.4, 0.5, 0.02), (0, math.radians(-3), 0))
    cube('ledger r', paper, (2.21, dy - 0.05, dz + 0.045), (0.4, 0.5, 0.02), (0, math.radians(3), 0))
    for i in range(9):
        cube(f'line {i}', ink, (1.8, dy - 0.25 + i * 0.05, dz + 0.056), (0.3, 0.004, 0.002))

    # the lamp: a brass stem, a green glass shade, a warm bulb
    lx = 2.95
    cylinder('lamp foot', brass, (lx, dy + 0.15, dz + 0.04), 0.1, 0.03)
    cylinder('lamp stem', brass, (lx, dy + 0.15, dz + 0.25), 0.015, 0.42)
    obj('lamp shade', bpy.ops.mesh.primitive_cone_add, shade, (lx - 0.05, dy + 0.05, dz + 0.48), (1, 1, 1), (math.radians(-20), math.radians(-30), 0), radius1=0.2, radius2=0.06, depth=0.18, vertices=40)
    sphere('lamp bulb', bulb, (lx - 0.07, dy + 0.02, dz + 0.42), 0.04)
    point_light('lamp', (lx - 0.07, dy + 0.0, dz + 0.4), 160, (1.0, 0.75, 0.42), 0.04)
    things['lamp'] = [bpy.data.objects['lamp bulb']]

    # the key: a small brass key on the blotter
    kx, ky = 2.5, dy - 0.25
    key = [
        cylinder('key bow', brass, (kx, ky, dz + 0.04), 0.025, 0.008, (0, 0, 0), 24),
        cube('key shank', brass, (kx + 0.07, ky, dz + 0.04), (0.1, 0.008, 0.008)),
        cube('key bit', brass, (kx + 0.115, ky + 0.012, dz + 0.04), (0.012, 0.022, 0.008)),
    ]
    things['key'] = key

    # the lens: a magnifying glass, its brass rim and a dark handle, lying at an angle
    gx, gy = 1.4, dy - 0.3
    rim = obj('lens rim', bpy.ops.mesh.primitive_torus_add, brass, (gx, gy, dz + 0.05), (1, 1, 1), (0, 0, 0), major_radius=0.075, minor_radius=0.008)
    smooth(rim)
    lens_glass = cylinder('lens glass', glass, (gx, gy, dz + 0.05), 0.072, 0.008)
    handle = cylinder('lens handle', mat_plain('ebony', (0.015, 0.01, 0.01), 0.3), (gx - 0.15, gy - 0.07, dz + 0.05), 0.013, 0.16, (0, math.radians(90), math.radians(25)))
    things['lens'] = [rim, lens_glass, handle]

    # the high window on the right, moonlight falling in
    cube('window pane', moonpane, (3.4, 2.2, 2.75), (0.8, 0.02, 0.9))
    for i, (cx, cz, w, h) in enumerate([(3.4, 3.22, 0.9, 0.05), (3.4, 2.28, 0.9, 0.05), (2.98, 2.75, 0.05, 0.95), (3.82, 2.75, 0.05, 0.95), (3.4, 2.75, 0.03, 0.9)]):
        cube(f'window bar {i}', walnut, (cx, 2.17, cz), (w, 0.04, h))
    moon = bpy.data.lights.new('moon', 'AREA')
    moon.energy = 160
    moon.color = (0.5, 0.65, 1.0)
    moon.size = 0.9
    m = bpy.data.objects.new('moon', moon)
    m.location = (3.4, 2.1, 2.75)
    m.rotation_euler = (math.radians(70), 0, math.radians(15))
    scene.collection.objects.link(m)

    # a dim cool fill, so that the shadows keep their shapes
    fill = bpy.data.lights.new('fill', 'AREA')
    fill.energy = 70
    fill.color = (0.6, 0.7, 1.0)
    fill.size = 4
    f = bpy.data.objects.new('fill', fill)
    f.location = (-1.0, -3.0, 3.6)
    f.rotation_euler = (math.radians(40), 0, 0)
    scene.collection.objects.link(f)

    # a cool shaft from a skylight above, onto the shelves
    sky = bpy.data.lights.new('skylight', 'SPOT')
    sky.energy = 900
    sky.color = (0.55, 0.68, 1.0)
    sky.spot_size = math.radians(55)
    sky.spot_blend = 0.6
    sky.shadow_soft_size = 0.4
    so = bpy.data.objects.new('skylight', sky)
    so.location = (-0.9, -0.4, 4.2)
    so.rotation_euler = (math.radians(-28), 0, 0)
    scene.collection.objects.link(so)

    # the cabinet in the foreground, on the left: dark walnut, glass doors, a brass handle
    cx0, cx1, cy, ch = -1.95, -1.16, -0.5, 2.4
    cab = [
        cube('cabinet body', walnut, ((cx0 + cx1) / 2, cy, ch / 2), (cx1 - cx0, 0.55, ch)),
        cube('cabinet crown', walnut, ((cx0 + cx1) / 2, cy - 0.02, ch + 0.05), (cx1 - cx0 + 0.08, 0.62, 0.1)),
        cube('cabinet plinth', walnut, ((cx0 + cx1) / 2, cy - 0.02, 0.06), (cx1 - cx0 + 0.06, 0.6, 0.12)),
        cube('cabinet door', glass, ((cx0 + cx1) / 2, cy - 0.28, 1.55), (cx1 - cx0 - 0.16, 0.02, 1.7)),
        cube('cabinet panel', walnut, ((cx0 + cx1) / 2, cy - 0.28, 0.45), (cx1 - cx0 - 0.16, 0.03, 0.55)),
        cylinder('cabinet handle', brass, (cx1 - 0.14, cy - 0.31, 1.3), 0.012, 0.16),
    ]
    for i in range(3):
        cube(f'cabinet shelf {i}', walnut, ((cx0 + cx1) / 2, cy - 0.1, 1.0 + i * 0.55), (cx1 - cx0 - 0.1, 0.3, 0.02))
        jar(f'cabinet jar {i}', glass, formalin if i % 2 else brine, blob(pale if i % 2 else grey), (cx0 + cx1) / 2 + 0.1 * (i - 1), cy - 0.08, 1.02 + i * 0.55, 0.07, 0.2)
    things['cabinet'] = cab
    return things


def camera(scene):
    cam = bpy.data.objects.new('camera', bpy.data.cameras.new('camera'))
    cam.data.lens = 30
    cam.data.clip_start = 0.1
    cam.data.clip_end = 100
    cam.location = (0.0, -4.5, 1.65)
    cam.rotation_euler = (math.radians(88), 0, 0)
    scene.collection.objects.link(cam)
    scene.camera = cam


def pixel(scene, point):
    v = world_to_camera_view(scene, scene.camera, point)
    return [round(v.x * WIDTH, 1), round((1 - v.y) * HEIGHT, 1)]


def layout(scene, things):
    """The anchor — the middle of the bounding box — and the box on the canvas of every thing."""
    out = {'canvas': [WIDTH, HEIGHT]}
    for name, objects in things.items():
        corners = bounds(objects)
        middle = sum(corners, Vector()) / len(corners)
        px = [pixel(scene, c) for c in corners]
        xs = [p[0] for p in px]
        ys = [p[1] for p in px]
        out[name] = {'anchor': pixel(scene, middle), 'box': [min(xs), min(ys), max(xs), max(ys)]}
    return out


def render_room():
    scene = reset(WIDTH, HEIGHT, SAMPLES)
    things = build(scene)
    camera(scene)
    bpy.context.view_layer.update()
    points = layout(scene, things)
    with open(os.path.join(OUT, 'points.json'), 'w') as f:
        json.dump(points, f, indent=2)

    cabinet = set(things['cabinet']) | {o for o in bpy.data.objects if o.name.startswith('cabinet ')}

    # the room without the cabinet
    for o in cabinet:
        o.hide_render = True
    scene.render.film_transparent = False
    scene.render.image_settings.color_mode = 'RGB'
    scene.render.filepath = os.path.join(OUT, 'room.png')
    bpy.ops.render.render(write_still=True)

    # the cabinet alone, lit in the room: everything else holds out
    for o in bpy.data.objects:
        if o.type != 'MESH':
            continue
        if o in cabinet:
            o.hide_render = False
        else:
            o.is_holdout = True
    scene.render.film_transparent = True
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.filepath = os.path.join(OUT, 'cabinet.png')
    bpy.ops.render.render(write_still=True)


def render_moth():
    """A moth from above, 96 × 96, twice: wings out, and wings raised in a beat."""
    for raised, name in ((0, 'moth-0.png'), (1, 'moth-1.png')):
        scene = reset(96, 96, 128)
        scene.render.film_transparent = True
        scene.render.image_settings.color_mode = 'RGBA'
        wing = Mat('wing')
        fac = wing.noise(24, 6, 0.6)
        bands = wing.node('ShaderNodeTexWave', wave_type='RINGS')
        bands.inputs['Scale'].default_value = 7
        bands.inputs['Distortion'].default_value = 4
        mix = wing.node('ShaderNodeMath', operation='MULTIPLY')
        wing.link(fac, mix.inputs[0])
        wing.link(bands.outputs['Fac'], mix.inputs[1])
        wing.link(wing.ramp(fac, [(0.38, (0.035, 0.024, 0.015)), (0.5, (0.12, 0.085, 0.05)), (0.62, (0.3, 0.22, 0.13))]), wing.bsdf.inputs['Base Color'])
        wing.set(Roughness=0.9, Sheen_Weight=0.2)
        wing.bump(mix.outputs[0], 0.4)
        fur = mat_plain('fur', (0.16, 0.11, 0.07), 1.0)
        sphere('thorax', fur, (0, 0.05, 0.02), 0.07, (0.8, 1, 0.8))
        sphere('abdomen', fur, (0, -0.12, 0.01), 0.06, (0.7, 1.7, 0.6))
        sphere('head', fur, (0, 0.14, 0.02), 0.04)
        for side in (-1, 1):
            lift = math.radians(55 if raised else 8) * side
            for k, (length, width, sweep, y) in enumerate(((0.34, 0.17, 35, 0.06), (0.24, 0.13, -25, -0.04))):
                bpy.ops.mesh.primitive_circle_add(vertices=40, radius=1, fill_type='NGON', location=(0, 0, 0))
                w = bpy.context.active_object
                w.name = f'wing {side} {k}'
                w.data.materials.append(wing.m)
                for v in w.data.vertices:
                    # a wing: an ellipse stretched outward from the body, swept back
                    v.co.x = (v.co.x + 1) / 2 * length
                    v.co.y = v.co.y * width / 2 * (1.1 - v.co.x / length * 0.4)
                w.rotation_euler = (lift, 0, math.radians(sweep * -side) + (0 if side > 0 else math.pi))
                w.location = (0.03 * side, y, 0.02)
        key = bpy.data.lights.new('key', 'AREA')
        key.energy = 2.5
        key.color = (1.0, 0.8, 0.55)
        key.size = 0.6
        k = bpy.data.objects.new('key', key)
        k.location = (0.4, 0.2, 0.8)
        k.rotation_euler = (math.radians(-15), math.radians(25), 0)
        scene.collection.objects.link(k)
        cam = bpy.data.objects.new('camera', bpy.data.cameras.new('camera'))
        cam.data.type = 'ORTHO'
        cam.data.ortho_scale = 0.8
        cam.location = (0, 0, 2)
        scene.collection.objects.link(cam)
        scene.camera = cam
        scene.render.filepath = os.path.join(OUT, name)
        bpy.ops.render.render(write_still=True)


def main():
    os.makedirs(OUT, exist_ok=True)
    render_room()
    render_moth()
    print('wrote', OUT)


main()
