"""Runs inside Blender: builds one module of the walls of the emissive maze — a slab of dark steel,
2 m wide and 1.25 m high, with two raised panels, a vent, bolts, a stencilled marking and a band of
yellow and black hazard stripes at its foot — and the cap on top of it, and renders both
orthographically as the textures of the demo:

    blender -b --factory-startup --python blender_walls.py -- <out-dir> [--draft] [--cpu]

Writes into `<out-dir>`: `wall.png` (512 × 320, the face of the module, seen straight on, tiling left
to right: the module ends in half a seam on either side) and `cap.png` (512 × 128, the top of the
module, 2 m × 0.5 m, seen from above, tiling left to right). Both opaque, AgX (Medium High
Contrast), lit from above and a little from the front. Nothing on the walls glows: the hazard stripes
and the stencil are paint, bright and not emissive.
"""

import math
import os
import sys

import bpy
from mathutils import Matrix

ARGS = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
OUT = os.path.abspath(ARGS[0] if ARGS and not ARGS[0].startswith('--') else '/tmp/emissive-maze-walls')
DRAFT = '--draft' in ARGS
CPU = '--cpu' in ARGS

WIDTH, HEIGHT, THICKNESS = 2.0, 1.25, 0.5  # metres of one module
WALL_PX = (512, 320)
CAP_PX = (512, 128)
SAMPLES = 256

print('blender', bpy.app.version_string)
if bpy.app.version[:2] < (5, 2):
    sys.exit(f'Blender 5.2 or later expected, running {bpy.app.version_string}')


def srgb(hex_colour):
    value = int(hex_colour.lstrip('#'), 16)
    channels = [((value >> shift) & 255) / 255 for shift in (16, 8, 0)]
    return [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels] + [1.0]


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = False
    scene.render.filter_size = 1.2
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGB'
    scene.render.image_settings.color_depth = '8'
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.cycles.seed = 5
    scene.cycles.samples = max(16, SAMPLES // 8) if DRAFT else SAMPLES
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = 'OPENIMAGEDENOISE'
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
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.02, 0.025, 0.04, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0
    scene.world = world
    return scene


def material(name, base, metallic, roughness):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = srgb(base)
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = roughness
    return mat


def grimy(mat, scale=6.0, amount=0.18):
    """Breaks up the base colour and the roughness with noise, as wear and dust would."""
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes['Principled BSDF']
    noise = nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = scale
    noise.inputs['Detail'].default_value = 8
    coords = nodes.new('ShaderNodeTexCoord')
    links.new(coords.outputs['Object'], noise.inputs['Vector'])
    mix = nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.blend_type = 'MULTIPLY'
    mix.inputs['Factor'].default_value = amount
    mix.inputs['A'].default_value = bsdf.inputs['Base Color'].default_value
    links.new(noise.outputs['Color'], mix.inputs['B'])
    links.new(mix.outputs['Result'], bsdf.inputs['Base Color'])
    rough = nodes.new('ShaderNodeMapRange')
    rough.inputs['To Min'].default_value = bsdf.inputs['Roughness'].default_value - 0.12
    rough.inputs['To Max'].default_value = bsdf.inputs['Roughness'].default_value + 0.12
    links.new(noise.outputs['Fac'], rough.inputs['Value'])
    links.new(rough.outputs['Result'], bsdf.inputs['Roughness'])
    return mat


def hazard_material():
    """Yellow and black stripes at 45 degrees, 0.25 m apart along x, so that 2 m hold eight of them."""
    mat = material('hazard', '#e8b01c', 0.0, 0.5)
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes['Principled BSDF']
    coords = nodes.new('ShaderNodeTexCoord')
    xyz = nodes.new('ShaderNodeSeparateXYZ')
    links.new(coords.outputs['Object'], xyz.inputs['Vector'])
    add = nodes.new('ShaderNodeMath')
    add.operation = 'ADD'
    links.new(xyz.outputs['X'], add.inputs[0])
    links.new(xyz.outputs['Z'], add.inputs[1])
    scale = nodes.new('ShaderNodeMath')
    scale.operation = 'MULTIPLY'
    scale.inputs[1].default_value = 4.0
    links.new(add.outputs['Value'], scale.inputs[0])
    frac = nodes.new('ShaderNodeMath')
    frac.operation = 'FRACT'
    links.new(scale.outputs['Value'], frac.inputs[0])
    step = nodes.new('ShaderNodeMath')
    step.operation = 'GREATER_THAN'
    step.inputs[1].default_value = 0.5
    links.new(frac.outputs['Value'], step.inputs[0])
    mix = nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.inputs['A'].default_value = srgb('#e8b01c')
    mix.inputs['B'].default_value = srgb('#121316')
    links.new(step.outputs['Value'], mix.inputs['Factor'])
    links.new(mix.outputs['Result'], bsdf.inputs['Base Color'])
    return mat


def add(obj, mat, bevel=0.0):
    obj.data.materials.append(mat)
    if bevel > 0:
        modifier = obj.modifiers.new('bevel', 'BEVEL')
        modifier.width = bevel
        modifier.segments = 3
    return obj


def box(mat, centre, size, bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=centre)
    obj = bpy.context.active_object
    obj.data.transform(Matrix.Diagonal((*size, 1)))
    return add(obj, mat, bevel)


def bolt(mat, x, z, y):
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.018, depth=0.02, location=(x, y, z),
                                        rotation=(math.pi / 2, 0, 0))
    obj = bpy.context.active_object
    obj.data.shade_smooth()
    return add(obj, mat, 0.006)


def text(mat, body, location, size, rotation=(math.pi / 2, 0, 0)):
    curve = bpy.data.curves.new(body, 'FONT')
    curve.body = body
    curve.size = size
    curve.extrude = 0.0008
    curve.align_x = 'CENTER'
    curve.align_y = 'CENTER'
    obj = bpy.data.objects.new(body, curve)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = rotation
    obj.data.materials.append(mat)
    return obj


def build():
    steel = grimy(material('steel', '#2b313d', 0.65, 0.42), scale=5)
    panel = grimy(material('panel', '#363e4d', 0.55, 0.38), scale=9, amount=0.12)
    trim = material('trim', '#5a6273', 0.8, 0.3)
    dark = material('dark', '#0b0d12', 0.3, 0.6)
    paint = grimy(material('paint', '#d9dce2', 0.0, 0.55), scale=30, amount=0.25)
    hazard = hazard_material()
    cap = grimy(material('cap', '#232831', 0.3, 0.62), scale=14, amount=0.2)

    face = -THICKNESS / 2  # the face of the module looks towards -y
    # the slab: its vertical edges are bevelled, so a seam runs where two modules meet
    box(steel, (0, 0, HEIGHT / 2), (WIDTH, THICKNESS, HEIGHT), bevel=0.025)
    # two raised panels, a vent in the left one, a stencil on the right one
    for x in (-0.5, 0.5):
        box(panel, (x, face - 0.015, 0.74), (0.86, 0.04, 0.66), bevel=0.018)
        for bx in (x - 0.39, x + 0.39):
            for bz in (0.45, 1.03):
                bolt(trim, bx, bz, face - 0.04)
    box(dark, (-0.5, face - 0.03, 0.74), (0.5, 0.02, 0.3), bevel=0.01)
    for i in range(6):
        box(trim, (-0.5, face - 0.045, 0.62 + i * 0.048), (0.48, 0.016, 0.018), bevel=0.004)
    text(paint, 'M-07', (0.5, face - 0.036, 0.82), 0.2)
    text(paint, 'MAINT  ACCESS', (0.5, face - 0.036, 0.64), 0.065)
    # the hazard band at the foot, and a trim along the top
    box(hazard, (0, face - 0.012, 0.15), (WIDTH, 0.03, 0.18), bevel=0.006)
    box(trim, (0, face - 0.01, HEIGHT - 0.05), (WIDTH, 0.03, 0.05), bevel=0.008)
    # the cap: a groove down the middle, notches where two modules meet
    box(cap, (0, 0, HEIGHT + 0.01), (WIDTH, THICKNESS - 0.04, 0.03), bevel=0.012)
    box(dark, (0, 0, HEIGHT + 0.024), (WIDTH, 0.03, 0.01))
    for x in (-WIDTH / 2, WIDTH / 2):
        box(dark, (x, 0, HEIGHT + 0.024), (0.04, THICKNESS - 0.12, 0.01))


def light(name, location, rotation, energy, size, colour='#ffffff'):
    data = bpy.data.lights.new(name, 'AREA')
    data.energy = energy
    data.size = size
    data.color = srgb(colour)[:3]
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = rotation
    return obj


def camera(scene, location, rotation, ortho, px):
    data = bpy.data.cameras.new('camera')
    data.type = 'ORTHO'
    data.ortho_scale = ortho
    obj = bpy.data.objects.new('camera', data)
    scene.collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = rotation
    scene.camera = obj
    scene.render.resolution_x, scene.render.resolution_y = px
    return obj


def main():
    os.makedirs(OUT, exist_ok=True)
    scene = reset()
    build()
    # light from above and a little from the front, cool, and a warm bounce from below
    light('top', (0, -1.6, 3.2), (math.radians(28), 0, 0), 420, 4.0, '#dfe8ff')
    light('front', (0, -4, 0.8), (math.radians(80), 0, 0), 90, 4.0, '#ffe2c4')
    # the face: the camera looks along +y, the frame 2 m wide, the module's height tall
    cam = camera(scene, (0, -10, HEIGHT / 2), (math.pi / 2, 0, 0), WIDTH, WALL_PX)
    scene.render.filepath = os.path.join(OUT, 'wall.png')
    bpy.ops.render.render(write_still=True)
    # the cap: from straight above, 2 m by 0.5 m
    bpy.data.objects.remove(cam)
    camera(scene, (0, 0, 10), (0, 0, 0), WIDTH, CAP_PX)
    scene.render.filepath = os.path.join(OUT, 'cap.png')
    bpy.ops.render.render(write_still=True)
    print('rendered wall.png and cap.png')


main()
