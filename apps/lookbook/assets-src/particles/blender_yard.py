"""Runs inside Blender: builds "a cold night" — a yard in winter at night: a plank hut with a lit
door and a figure in front of it, a drainpipe over an iced puddle, a generator, a fence and snow —
and renders it through one perspective camera as the backdrop of the demo particles:

    blender -b --factory-startup --python blender_yard.py -- <out-dir> [--draft] [--cpu]

`--draft` renders with an eighth of the samples, `--cpu` on the CPU even where Cycles finds a GPU.

Writes into `<out-dir>`: `yard.png` (1280 × 800, opaque) and `points.json` — the canvas pixels of
the places the particles of the demo start from: the mouth of the figure, the mouth of the pipe,
the middle of the puddle, the top of the exhaust of the generator, and the canvas pixel of the
ground below the pipe (the line the drops fall to).
"""

import json
import math
import sys

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

ARGS = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
OUT = ARGS[0] if ARGS and not ARGS[0].startswith('--') else '/tmp/particles-yard'
DRAFT = '--draft' in ARGS
CPU = '--cpu' in ARGS

WIDTH, HEIGHT = 1280, 800
SAMPLES = 192

print('blender', bpy.app.version_string)


# --- scene ------------------------------------------------------------------------------------


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.render.resolution_x = WIDTH
    scene.render.resolution_y = HEIGHT
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = False
    scene.render.filter_size = 1.2
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGB'
    scene.render.image_settings.color_depth = '8'
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.view_settings.exposure = 0.2
    scene.cycles.seed = 11
    scene.cycles.samples = max(16, SAMPLES // 8) if DRAFT else SAMPLES
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = 'OPENIMAGEDENOISE'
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

    cam = bpy.data.objects.new('camera', bpy.data.cameras.new('camera'))
    cam.data.lens = 30
    cam.data.clip_start = 0.1
    cam.data.clip_end = 200
    cam.location = (-0.6, -6.2, 1.55)
    cam.rotation_euler = (math.radians(87), 0, 0)
    scene.collection.objects.link(cam)
    scene.camera = cam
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


def mat_snow():
    m = Mat('snow')
    fac = m.noise(3, 6, 0.6)
    m.link(m.ramp(fac, [(0.3, (0.62, 0.68, 0.80)), (0.7, (0.86, 0.90, 0.97))]), m.bsdf.inputs['Base Color'])
    m.set(Roughness=0.6, Subsurface_Weight=0.25, Subsurface_Radius=(0.4, 0.5, 0.8))
    m.bump(m.noise(40, 4, 0.7), 0.25)
    return m.m


def mat_planks():
    m = Mat('planks')
    tex = m.node('ShaderNodeTexCoord').outputs['Object']
    wave = m.node('ShaderNodeTexWave', wave_type='BANDS', bands_direction='X')
    wave.inputs['Scale'].default_value = 2.6
    wave.inputs['Distortion'].default_value = 1.5
    wave.inputs['Detail'].default_value = 6
    m.link(tex, wave.inputs['Vector'])
    grain = m.noise(9, 8, 0.65, tex)
    mixed = m.node('ShaderNodeMath', operation='MULTIPLY')
    m.link(wave.outputs['Fac'], mixed.inputs[0])
    m.link(grain, mixed.inputs[1])
    m.link(
        m.ramp(mixed.outputs[0], [(0.05, (0.035, 0.022, 0.016)), (0.35, (0.11, 0.07, 0.045)), (0.7, (0.2, 0.13, 0.08))]),
        m.bsdf.inputs['Base Color'],
    )
    m.set(Roughness=0.85)
    m.bump(mixed.outputs[0], 0.5)
    return m.m


def mat_plain(name, base, rough=0.5, metallic=0.0, emission=None, strength=0.0):
    m = Mat(name)
    m.set(Base_Color=base + (1,), Roughness=rough, Metallic=metallic)
    if emission is not None:
        m.set(Emission_Color=emission + (1,), Emission_Strength=strength)
    return m.m


def mat_enamel(name, base):
    m = Mat(name)
    fac = m.noise(6, 6, 0.6)
    m.link(m.ramp(fac, [(0.35, tuple(c * 0.55 for c in base)), (0.75, base)]), m.bsdf.inputs['Base Color'])
    m.set(Roughness=0.45, Metallic=0.2)
    m.bump(m.noise(70, 3, 0.5), 0.08)
    return m.m


def mat_ice():
    m = Mat('ice')
    m.link(m.ramp(m.noise(5, 5, 0.6), [(0.3, (0.01, 0.015, 0.025)), (0.8, (0.05, 0.07, 0.1))]), m.bsdf.inputs['Base Color'])
    m.set(Roughness=0.06, Specular_IOR_Level=0.9)
    m.bump(m.noise(14, 4, 0.6), 0.04)
    return m.m


def mat_sky(world):
    world.use_nodes = True
    nodes = world.node_tree.nodes
    links = world.node_tree.links
    bg = nodes['Background']
    coord = nodes.new('ShaderNodeTexCoord')
    sep = nodes.new('ShaderNodeSeparateXYZ')
    links.new(coord.outputs['Generated'], sep.inputs[0])
    ramp = nodes.new('ShaderNodeValToRGB')
    els = ramp.color_ramp.elements
    els[0].position = 0.5
    els[0].color = (0.035, 0.05, 0.1, 1)
    els[1].position = 0.75
    els[1].color = (0.004, 0.006, 0.014, 1)
    links.new(sep.outputs['Z'], ramp.inputs['Fac'])
    # stars: the cells of a voronoi whose nearest point is very near, lit
    vor = nodes.new('ShaderNodeTexVoronoi')
    vor.inputs['Scale'].default_value = 420
    links.new(coord.outputs['Generated'], vor.inputs['Vector'])
    star = nodes.new('ShaderNodeMath')
    star.operation = 'LESS_THAN'
    star.inputs[1].default_value = 0.045
    links.new(vor.outputs['Distance'], star.inputs[0])
    bright = nodes.new('ShaderNodeMath')
    bright.operation = 'MULTIPLY'
    bright.inputs[1].default_value = 1.8
    links.new(star.outputs[0], bright.inputs[0])
    add = nodes.new('ShaderNodeMix')
    add.data_type = 'RGBA'
    add.blend_type = 'ADD'
    links.new(bright.outputs[0], add.inputs[0])
    links.new(ramp.outputs['Color'], add.inputs[6])
    add.inputs[7].default_value = (0.75, 0.82, 1.0, 1)
    links.new(add.outputs[2], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 1.0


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


def cylinder(name, mat, center, radius, depth, rotation=(0, 0, 0), vertices=32):
    o = obj(name, bpy.ops.mesh.primitive_cylinder_add, mat, center, (1, 1, 1), rotation, radius=radius, depth=depth, vertices=vertices)
    smooth(o)
    return o


def build(scene):
    snow = mat_snow()
    planks = mat_planks()
    roof = mat_plain('roof', (0.06, 0.06, 0.07), 0.7)
    tin = mat_plain('tin', (0.32, 0.34, 0.36), 0.35, 0.9)
    wool = mat_plain('wool', (0.08, 0.05, 0.05), 0.95)
    scarf = mat_plain('scarf', (0.45, 0.06, 0.05), 0.9)
    skin = mat_plain('skin', (0.55, 0.38, 0.3), 0.6)
    room = mat_plain('room', (0.0, 0.0, 0.0), 1.0, emission=(1.0, 0.55, 0.22), strength=6.0)
    pane = mat_plain('pane', (0.0, 0.0, 0.0), 1.0, emission=(1.0, 0.62, 0.3), strength=3.0)
    olive = mat_enamel('olive', (0.16, 0.19, 0.09))
    steel = mat_plain('steel', (0.08, 0.08, 0.09), 0.4, 1.0)
    pilot = mat_plain('pilot', (0.0, 0.0, 0.0), 1.0, emission=(1.0, 0.08, 0.04), strength=30.0)
    ice = mat_ice()
    post = mat_plain('post', (0.03, 0.025, 0.022), 0.9)

    mat_sky(bpy.data.worlds.new('sky'))
    scene.world = bpy.data.worlds['sky']

    # the ground, drifted
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=160, y_subdivisions=160, size=60, location=(0, 18, 0))
    ground = bpy.context.active_object
    ground.name = 'ground'
    ground.data.materials.append(snow)
    tex = bpy.data.textures.new('drift', 'CLOUDS')
    tex.noise_scale = 1.6
    disp = ground.modifiers.new('drift', 'DISPLACE')
    disp.texture = tex
    disp.strength = 0.3
    disp.mid_level = 0.55
    smooth(ground)

    # the hut, its front at y = 2, from x = -7 to -1.6
    cube('hut', planks, (-4.3, 4.0, 1.6), (5.4, 4.0, 3.2))
    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=3.9, depth=1.3, location=(-4.3, 4.0, 3.85), rotation=(0, 0, math.pi / 4))
    gable = bpy.context.active_object
    gable.scale = (1.0, 0.75, 1.0)
    gable.data.materials.append(snow)
    cube('eaves', roof, (-4.3, 4.0, 3.22), (5.7, 4.3, 0.08))
    # the door: lit inside, its leaf open into the room
    cube('door light', room, (-4.4, 1.985, 1.05), (1.0, 0.02, 2.1))
    cube('door frame l', post, (-4.95, 1.96, 1.08), (0.1, 0.08, 2.2))
    cube('door frame r', post, (-3.85, 1.96, 1.08), (0.1, 0.08, 2.2))
    cube('door frame t', post, (-4.4, 1.96, 2.18), (1.2, 0.08, 0.1))
    cube('door leaf', planks, (-4.95, 2.4, 1.05), (0.06, 0.9, 2.08), rotation=(0, 0, math.radians(-8)))
    cube('window', pane, (-2.55, 1.985, 1.75), (0.8, 0.02, 0.6))
    cube('window bar v', post, (-2.55, 1.97, 1.75), (0.05, 0.03, 0.62))
    cube('window bar h', post, (-2.55, 1.97, 1.75), (0.82, 0.03, 0.05))
    cube('sill snow', snow, (-2.55, 1.93, 1.43), (0.95, 0.14, 0.07))
    door_light = bpy.data.lights.new('door', 'AREA')
    door_light.energy = 150
    door_light.color = (1.0, 0.6, 0.3)
    door_light.size = 1.0
    lamp = bpy.data.objects.new('door', door_light)
    lamp.location = (-4.4, 1.8, 1.2)
    lamp.rotation_euler = (math.radians(-90 + 25), 0, 0)
    scene.collection.objects.link(lamp)

    # the figure in the light of the door, turned a little towards the yard
    fx, fy = -2.95, 1.15
    bpy.ops.mesh.primitive_cone_add(vertices=32, radius1=0.33, radius2=0.2, depth=1.28, location=(fx, fy, 0.7))
    body = bpy.context.active_object
    body.scale = (1.0, 0.8, 1.0)
    body.data.materials.append(wool)
    smooth(body)
    shoulders = obj('shoulders', bpy.ops.mesh.primitive_uv_sphere_add, wool, (fx, fy, 1.3), (1.15, 0.8, 0.55), radius=0.2)
    smooth(shoulders)
    for side in (-1, 1):
        cylinder(f'arm {side}', wool, (fx + side * 0.24, fy - 0.02, 1.0), 0.06, 0.62, rotation=(0, math.radians(side * 8), 0))
    cylinder('boots', post, (fx, fy, 0.04), 0.2, 0.08)
    head = obj('head', bpy.ops.mesh.primitive_uv_sphere_add, skin, (fx + 0.03, fy - 0.02, 1.58), (0.9, 0.95, 1.05), radius=0.14)
    smooth(head)
    bpy.ops.mesh.primitive_torus_add(location=(fx, fy, 1.42), major_radius=0.15, minor_radius=0.06)
    bpy.context.active_object.data.materials.append(scarf)
    cylinder('hat brim', wool, (fx + 0.02, fy - 0.02, 1.7), 0.22, 0.03)
    cylinder('hat crown', wool, (fx + 0.02, fy - 0.02, 1.8), 0.14, 0.2)
    mouth = Vector((fx + 0.17, fy - 0.08, 1.54))

    # the drainpipe down the corner of the hut, an elbow out over the puddle
    px, py = -1.75, 1.88
    cube('gutter', tin, (-4.3, 1.9, 3.12), (5.6, 0.18, 0.12))
    cylinder('pipe', tin, (px, py, 2.05), 0.065, 2.1)
    cylinder('elbow', tin, (px + 0.16, py - 0.12, 0.95), 0.065, 0.42, rotation=(math.radians(35), math.radians(55), 0))
    pipe_mouth = Vector((px + 0.33, py - 0.25, 0.83))
    puddle = Vector((pipe_mouth.x, pipe_mouth.y, 0.03))
    obj('puddle', bpy.ops.mesh.primitive_circle_add, ice, (puddle.x, puddle.y, 0.06), (1.0, 0.65, 1.0), radius=0.55, fill_type='NGON')

    # the generator on the right, its exhaust up
    gx, gy = 2.6, 2.6
    cube('generator', olive, (gx, gy, 0.55), (1.6, 0.9, 0.9))
    cube('generator snow', snow, (gx, gy, 1.03), (1.62, 0.92, 0.08))
    for i in range(7):
        cube(f'grill {i}', steel, (gx - 0.45 + i * 0.12, gy - 0.46, 0.55), (0.05, 0.03, 0.5))
    cube('skid', steel, (gx, gy, 0.07), (1.8, 1.0, 0.1))
    cylinder('exhaust', steel, (gx + 0.55, gy + 0.15, 1.3), 0.06, 0.65)
    cylinder('exhaust cap', steel, (gx + 0.55, gy + 0.15, 1.65), 0.085, 0.07)
    obj('pilot', bpy.ops.mesh.primitive_uv_sphere_add, pilot, (gx + 0.55, gy - 0.47, 0.85), (1, 1, 1), radius=0.035)
    exhaust = Vector((gx + 0.55, gy + 0.15, 1.7))
    pilot_light = bpy.data.lights.new('pilot', 'POINT')
    pilot_light.energy = 6
    pilot_light.color = (1.0, 0.1, 0.05)
    pilot_light.shadow_soft_size = 0.05
    pl = bpy.data.objects.new('pilot', pilot_light)
    pl.location = (gx + 0.55, gy - 0.55, 0.85)
    scene.collection.objects.link(pl)

    # a fence behind the yard, snow on every post
    for i in range(11):
        x = -1.0 + i * 0.75
        z = 0.75 + 0.06 * math.sin(i * 1.7)
        cube(f'post {i}', post, (x, 7.0, z / 2), (0.1, 0.1, z))
        cube(f'cap {i}', snow, (x, 7.0, z + 0.03), (0.14, 0.14, 0.06))
    cube('rail', post, (2.75, 7.0, 0.5), (7.6, 0.05, 0.07))

    # a crate in the snow, a shovel stuck beside it
    cube('crate', planks, (-0.1, -0.2, 0.25), (0.7, 0.6, 0.55), rotation=(0, 0, math.radians(14)))
    cube('crate snow', snow, (-0.1, -0.2, 0.55), (0.74, 0.64, 0.08), rotation=(0, 0, math.radians(14)))
    cylinder('shovel shaft', post, (0.55, -0.4, 0.55), 0.025, 1.2, rotation=(math.radians(-8), math.radians(12), 0))
    cube('shovel blade', tin, (0.5, -0.37, 0.05), (0.28, 0.04, 0.34), rotation=(math.radians(-8), math.radians(12), 0))

    # conifers along the horizon, dark, a little snow on their tops
    needle = mat_plain('needles', (0.01, 0.02, 0.02), 0.9)
    for i in range(26):
        x = -14 + i * 1.25 + 0.4 * math.sin(i * 2.3)
        y = 16 + 3 * math.sin(i * 1.1)
        h = 2.6 + 1.2 * abs(math.sin(i * 0.7))
        for k in range(3):
            bpy.ops.mesh.primitive_cone_add(vertices=10, radius1=0.9 - k * 0.25, depth=h * 0.45, location=(x, y, h * (0.25 + k * 0.25)))
            bpy.context.active_object.data.materials.append(needle if k < 2 else snow)

    # the moon, cold and low behind the right
    moon = bpy.data.lights.new('moon', 'SUN')
    moon.energy = 0.35
    moon.color = (0.55, 0.68, 1.0)
    moon.angle = math.radians(1.5)
    m = bpy.data.objects.new('moon', moon)
    m.rotation_euler = (math.radians(62), math.radians(-28), math.radians(-35))
    scene.collection.objects.link(m)

    return {'mouth': mouth, 'pipeMouth': pipe_mouth, 'puddle': puddle, 'exhaust': exhaust}


def pixel(scene, point):
    v = world_to_camera_view(scene, scene.camera, point)
    return [round(v.x * WIDTH, 1), round((1 - v.y) * HEIGHT, 1)]


def main():
    import os

    os.makedirs(OUT, exist_ok=True)
    scene = reset()
    points = build(scene)
    bpy.context.view_layer.update()
    layout = {name: pixel(scene, p) for name, p in points.items()}
    layout['canvas'] = [WIDTH, HEIGHT]
    with open(os.path.join(OUT, 'points.json'), 'w') as f:
        json.dump(layout, f, indent=2)
    scene.render.filepath = os.path.join(OUT, 'yard.png')
    bpy.ops.render.render(write_still=True)
    print('wrote', OUT)


main()
