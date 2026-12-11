"""Runs inside Blender: builds the hallway of "The Painting in the Hallway" as a real room — the
floor, the two walls with their skirting, dado rail and cornice, the ceiling, the far wall with the
gilt frame and the picture lamp over it, the three doors in their architraves, the ten sconces on
their brass arms — and bakes the light that falls on the floor, one picture per lamp, so the demo
can let every lamp flicker by itself and still show its real light: the pools under the sconces,
the shadows of their arms and cups, the dark along the skirting, the colour the walls throw back.

    blender -b --factory-startup --python blender_hallway.py -- <dir> [--draft] [--view]

Reads `<dir>/scene.json` — the numbers of the hallway, written by `light.mjs` from `kit.mjs` — and
the albedo of the wall, the floor and the doors beside it (`wall.webp`, `floor.webp`, `doors.webp`),
which colour the light they throw back. Writes `<dir>/light.json` (`width`, `height`, the `names`
of the lights, the Blender version and the device) and, for each light, `<dir>/<name>.f32`: the
diffuse light on the floor, direct and indirect, without the colour of the floor — raw 32-bit
floats, three per texel, scene-linear Rec.709, the row at the far wall first, x from left to right.
`--view` also renders `<dir>/view.png`, the hallway as the demo's camera sees it with every lamp
lit, for tuning the scene; `--draft` bakes and renders with few samples.

Units of the stage throughout — x across, y up, z along the hallway from the far wall towards the
viewer — at a centimetre each, so the hallway is 3.6 m wide and 4.2 m high.
"""

import json
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

ARGS = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
DIR = ARGS[0] if ARGS else '/tmp/hallway'
DRAFT = '--draft' in ARGS
VIEW = '--view' in ARGS

BAKE_SAMPLES = 64 if DRAFT else 4096
VIEW_SAMPLES = 48 if DRAFT else 256

# metres per unit of the stage
S = 0.01
# how far the hallway reaches towards the viewer, in units from the far wall
HALL_LENGTH = 2000

SCONCE_COLOR = (1.0, 0.62, 0.3)
PICTURE_LAMP_COLOR = (1.0, 0.78, 0.5)
DOOR_LIGHT_COLOR = (1.0, 0.55, 0.22)


def P(x, y, z):
    """A point of the stage in Blender's space: z up, the hallway running along -y."""
    return Vector((x * S, -z * S, y * S))


# --- scene ------------------------------------------------------------------------------------


def reset():
    """An empty scene with Cycles. Headless it starts from the factory settings and picks a GPU; in
    a Blender someone is sitting at it only empties the scene and leaves the preferences alone."""
    if bpy.app.background:
        bpy.ops.wm.read_factory_settings(use_empty=True)
    else:
        for block in (bpy.data.objects, bpy.data.meshes, bpy.data.curves, bpy.data.materials, bpy.data.images):
            for item in list(block):
                block.remove(item)
        for item in list(bpy.data.cameras) + list(bpy.data.lights):
            (bpy.data.cameras if isinstance(item, bpy.types.Camera) else bpy.data.lights).remove(item)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.seed = 13
    scene.cycles.max_bounces = 8
    scene.cycles.diffuse_bounces = 6
    scene.cycles.glossy_bounces = 3
    # light that reaches the floor over polished brass is a caustic: noise, and next to nothing
    scene.cycles.caustics_reflective = False
    scene.cycles.caustics_refractive = False
    scene.cycles.use_denoising = True
    # every texel gets all its samples: the dark far from a lamp is not cut short
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.device = 'GPU'
    if bpy.app.background:
        try:
            prefs = bpy.context.preferences.addons['cycles'].preferences
            for kind in ('OPTIX', 'CUDA', 'HIP', 'ONEAPI', 'METAL'):
                try:
                    prefs.compute_device_type = kind
                except TypeError:
                    continue
                prefs.get_devices()
                if any(d.type == kind for d in prefs.devices):
                    for d in prefs.devices:
                        d.use = d.type == kind
                    break
            else:
                scene.cycles.device = 'CPU'
        except Exception as error:  # noqa: BLE001 - a missing GPU bakes on the CPU
            print('no GPU for Cycles, baking on the CPU:', error)
            scene.cycles.device = 'CPU'
    world = scene.world or bpy.data.worlds.new('night')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.0
    scene.world = world
    return scene


def link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def mesh_obj(name, verts, faces, material, uvs=None):
    """A mesh of points of the stage. `uvs`: per layer name, the (u, v) of every corner of every
    face, in the order of `faces`."""
    me = bpy.data.meshes.new(name)
    me.from_pydata([P(*v) for v in verts], [], faces)
    for layer, corners in (uvs or {}).items():
        uv = me.uv_layers.new(name=layer)
        flat = [c for face in corners for corner in face for c in corner]
        uv.data.foreach_set('uv', flat)
    me.update()
    obj = link(bpy.data.objects.new(name, me))
    if material:
        me.materials.append(material)
    return obj


def box(name, lo, hi, material, uv=None):
    """An axis-aligned box of the stage from `lo` to `hi`; `uv(x, y, z)` gives the albedo's (u, v)."""
    x0, y0, z0 = lo
    x1, y1, z1 = hi
    verts = [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
    faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    uvs = {'albedo': [[uv(*verts[i]) for i in face] for face in faces]} if uv else None
    return mesh_obj(name, verts, faces, material, uvs)


def lathe(name, axis, profile, material, segments=24):
    """Turns a profile of (radius, y) round the vertical through `axis` (x, z): open at both ends."""
    ax, az = axis
    verts = []
    for r, y in profile:
        for k in range(segments):
            a = 2 * math.pi * k / segments
            verts.append((ax + r * math.cos(a), y, az + r * math.sin(a)))
    faces = []
    for i in range(len(profile) - 1):
        for k in range(segments):
            a, b = i * segments + k, i * segments + (k + 1) % segments
            faces.append((a, b, b + segments, a + segments))
    obj = mesh_obj(name, verts, faces, material)
    for poly in obj.data.polygons:
        poly.use_smooth = True
    return obj


def tube(name, points, radius, material):
    """A round bar through points of the stage."""
    curve = bpy.data.curves.new(name, 'CURVE')
    curve.dimensions = '3D'
    curve.bevel_depth = radius * S
    curve.bevel_resolution = 3
    curve.use_fill_caps = True
    spline = curve.splines.new('NURBS')
    spline.points.add(len(points) - 1)
    for point, p in zip(spline.points, points):
        point.co = (*P(*p), 1)
    spline.use_endpoint_u = True
    spline.order_u = 3
    curve.materials.append(material)
    return link(bpy.data.objects.new(name, curve))


# --- materials --------------------------------------------------------------------------------


def surface(name, color=None, image=None, rough=0.7, metal=0.0):
    """A Principled surface, coloured by a linear colour or by an sRGB image over the UVs `albedo`."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    if image:
        uv = nt.nodes.new('ShaderNodeUVMap')
        uv.uv_map = 'albedo'
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = image
        nt.links.new(uv.outputs['UV'], tex.inputs['Vector'])
        nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    else:
        bsdf.inputs['Base Color'].default_value = (*color, 1)
    return mat


def glow(name, color):
    """What a lamp shines with: frosted glass or a slit of light, dark until its bake."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.remove(nt.nodes['Principled BSDF'])
    emission = nt.nodes.new('ShaderNodeEmission')
    emission.inputs['Color'].default_value = (*color, 1)
    emission.inputs['Strength'].default_value = 0.0
    nt.links.new(emission.outputs['Emission'], nt.nodes['Material Output'].inputs['Surface'])
    return mat


def load_image(name):
    return bpy.data.images.load(os.path.join(DIR, name))


# --- the hallway ------------------------------------------------------------------------------

# What stands on the floor stays within this of the plane of its wall: the demo draws its walls
# flat, and the middle of the first texel of the floor's light, a unit from the wall, has to lie
# in front of it — a texel under a skirting that stood out further would be baked black.
FOOT = 0.8


# the wall in section: how far each height stands out of the plane of the wall, (out, y)
def wall_profile(cfg):
    floor, ceiling = cfg['hall']['floor'], cfg['hall']['ceiling']
    w = cfg['wall']
    return [
        (FOOT, floor),
        (FOOT, w['skirting'] - 2),
        (0.4, w['skirting']),
        (0.4, w['rail']),
        (4, w['rail'] + 1),
        (4.5, (w['rail'] + w['paper']) / 2),
        (4, w['paper'] - 1),
        (0, w['paper']),
        (0, w['cornice']),
        (3, w['cornice'] + 1),
        (3, w['cornice'] + 4),
        (7, w['cornice'] + 10),
        (9, w['cornice'] + 11),
        (9, w['cornice'] + 18),
        (15, w['cornice'] + 20),
        (23, w['cornice'] + 28),
        (25, ceiling),
    ]


def build_wall(name, cfg, materials, at, along, uv, above=None):
    """A wall as its section drawn out along `along` = (from, to). `at(out, y, t)` is the point of
    the stage `out` units in front of the wall, `uv(t, y)` the albedo's (u, v) there. `above`: only
    the part of the wall over this height, the wall over a door."""
    profile = wall_profile(cfg)
    if above is not None:
        profile = [(0, above)] + [point for point in profile if point[1] > above]
    w = cfg['wall']
    t0, t1 = along
    verts, faces, uvs, slots = [], [], [], []
    for out, y in profile:
        verts += [at(out, y, t0), at(out, y, t1)]
    for i in range(len(profile) - 1):
        a, b = 2 * i, 2 * i + 2
        faces.append((a, a + 1, b + 1, b))
        ya, yb = profile[i][1], profile[i + 1][1]
        uvs.append([uv(t0, ya), uv(t1, ya), uv(t1, yb), uv(t0, yb)])
        mid = (ya + yb) / 2
        slots.append(0 if mid < w['paper'] else 1 if mid < w['cornice'] else 2)
    obj = mesh_obj(name, verts, faces, None, {'albedo': uvs})
    for mat in materials:
        obj.data.materials.append(mat)
    obj.data.polygons.foreach_set('material_index', slots)
    return obj


def build_hall(cfg, mats):
    hall = cfg['hall']
    hw, floor, ceiling = hall['halfWidth'], hall['floor'], hall['ceiling']
    height = ceiling - floor
    portal_z = cfg['portal']['z']
    light = cfg['light']
    wall_mats = [mats['wall_wood'], mats['wall_paper'], mats['wall_plaster']]

    # the floor the light is baked on: its UVs `bake` are the picture, the far wall at the top
    def floor_uv(x, z):
        return ((x + hw) / (2 * hw), (z + portal_z) / cfg['floorPeriod'])

    def floor_quad(name, z0, z1):
        verts = [(-hw, floor, z1), (hw, floor, z1), (hw, floor, z0), (-hw, floor, z0)]
        uvs = {
            'albedo': [[floor_uv(x, z) for x, _, z in verts]],
            'bake': [[((x + hw) / (2 * hw), 1 - z / light['length']) for x, _, z in verts]],
        }
        return mesh_obj(name, verts, [(0, 1, 2, 3)], mats['floor'], uvs)

    baked = floor_quad('floor', 0, light['length'])
    assert baked.data.polygons[0].normal.z > 0.99, 'the floor faces up: the bake looks at it from above'
    floor_quad('floor near', light['length'], HALL_LENGTH)

    verts = [(-hw, ceiling, 0), (hw, ceiling, 0), (hw, ceiling, HALL_LENGTH), (-hw, ceiling, HALL_LENGTH)]
    mesh_obj('ceiling', verts, [(0, 1, 2, 3)], mats['ceiling'])

    period = cfg['wallPeriod']
    v = lambda y: (y - floor) / height  # noqa: E731
    # the side walls stand between the doors: a door fills its own opening
    for side, name in ((-1, 'left wall'), (1, 'right wall')):
        edges = [0.0]
        for d in sorted((d for d in cfg['doors'] if d['side'] == side), key=lambda d: d['z']):
            edges += [d['z'] - cfg['door']['w'] / 2, d['z'] + cfg['door']['w'] / 2]
        edges.append(HALL_LENGTH)
        # every second stretch is a door: there the wall goes on from the head of the architrave up
        for k in range(len(edges) - 1):
            build_wall(
                f'{name} {k}', cfg, wall_mats, lambda out, y, z, side=side: (side * (hw - out), y, z),
                (edges[k], edges[k + 1]), lambda z, y, side=side: (-side * (z + portal_z) / period, v(y)),
                above=floor + cfg['door']['h'] if k % 2 else None,
            )
    build_wall(
        'far wall', cfg, wall_mats, lambda out, y, x: (x, y, out), (-hw, hw),
        lambda x, y: (x / period + 0.5, v(y)),
    )
    return baked


def build_frame(cfg, mats):
    """The portrait: a carved gilt moulding round a spandrel, the canvas dark in its oval, and the
    brass picture lamp over it — a hood open towards the canvas, a tube of light inside."""
    f = cfg['frame']
    px, py = cfg['portal']['x'], cfg['portal']['y']
    hw, hh, m = f['hw'], f['hh'], f['moulding']
    gold = mats['gilt']
    box('frame spandrel', (px - hw + m, py - hh + m, 0), (px + hw - m, py + hh - m, 3), gold)
    # the moulding in section, from the outer edge in: a roll, the torus, a cove, the ogee
    section = [(0, 0), (0, 6), (4, 10), (10, 12), (15, 9), (21, 9), (30, 5), (m, 4), (m, 0)]
    for name, corner, across, along_axis in (
        ('top', (px - hw, py + hh), (0, -1), (1, 0)),
        ('bottom', (px + hw, py - hh), (0, 1), (-1, 0)),
        ('left', (px - hw, py - hh), (1, 0), (0, 1)),
        ('right', (px + hw, py + hh), (-1, 0), (0, -1)),
    ):
        length = 2 * (hw if along_axis[0] else hh)
        verts, faces = [], []
        for t, out in section:
            # mitred: each end pulls in by as much as the section has gone across
            for s in (t, length - t):
                verts.append((
                    corner[0] + across[0] * t + along_axis[0] * s,
                    corner[1] + across[1] * t + along_axis[1] * s,
                    out,
                ))
        for i in range(len(section) - 1):
            a = 2 * i
            faces.append((a, a + 1, a + 3, a + 2))
        mesh_obj(f'frame {name}', verts, faces, gold)
    # the canvas
    n = 48
    verts = [(px + f['rx'] * math.cos(2 * math.pi * k / n), py + f['ry'] * math.sin(2 * math.pi * k / n), 3.2) for k in range(n)]
    mesh_obj('canvas', verts, [tuple(range(n))], mats['canvas'])

    # the picture lamp: the hood is a tube with the quarter towards the canvas left open
    lamp_y, lamp_z, r, half = py + hh + 6, 20, 6, 61
    open_dir = math.atan2(-1, -0.32)  # in the plane (z, y): down and back to the wall
    steps = 20
    verts, faces = [], []
    for k in range(steps + 1):
        a = open_dir + math.radians(68) + (2 * math.pi - math.radians(136)) * k / steps
        for x in (px - half, px + half):
            verts.append((x, lamp_y + r * math.sin(a), lamp_z + r * math.cos(a)))
    for k in range(steps):
        a = 2 * k
        faces.append((a, a + 1, a + 3, a + 2))
    hood = mesh_obj('picture lamp hood', verts, faces, mats['brass'])
    for poly in hood.data.polygons:
        poly.use_smooth = True
    for x in (px - half, px + half):
        cap = [(x, lamp_y + r * math.sin(2 * math.pi * k / 16), lamp_z + r * math.cos(2 * math.pi * k / 16)) for k in range(16)]
        mesh_obj('picture lamp cap', cap, [tuple(range(16))], mats['brass'])
    tube('picture lamp tube', [(px - half + 6, lamp_y, lamp_z), (px, lamp_y, lamp_z), (px + half - 6, lamp_y, lamp_z)], 1.4, mats['light picture-lamp'])
    # its arms to the wall
    for x in (px - 30, px + 30):
        tube('picture lamp arm', [(x, lamp_y + r, lamp_z), (x * 0.6, lamp_y + 26, lamp_z - 8), (px, lamp_y + 34, 1)], 1.0, mats['brass'])


def build_doors(cfg, mats):
    """The doors on the side walls: a slab in an architrave that stands out of the wall. Under the
    one whose room is lit, a slit of light at the floor."""
    hall, door = cfg['hall'], cfg['door']
    hw, floor = hall['halfWidth'], hall['floor']
    w, h = door['w'], door['h']
    atlas_w = max(frame['x'] + frame['w'] for frame in door['frames'].values())
    for index, d in enumerate(cfg['doors']):
        rect = door['frames'][d['frame']]
        side, dz = d['side'], d['z']
        wall_x = side * hw

        def uv(x, y, z, rect=rect, side=side, dz=dz):
            # as the demo hangs the image: on the left wall it runs against z, on the right along it
            t = (dz + w / 2 - z) / w if side < 0 else (z - dz + w / 2) / w
            return ((rect['x'] + t * rect['w']) / atlas_w, (y - floor) / h)

        def piece(name, z0, z1, y0, y1, out, uv=uv, wall_x=wall_x, side=side, dz=dz):
            x0, x1 = sorted((wall_x - side * 0.2, wall_x - side * out))
            box(f'{d["frame"]} {name} {index}', (x0, floor + y0, dz + z0), (x1, floor + y1, dz + z1), mats['door'], uv)

        # the numbers of the door as `hall.mjs` draws it: stiles of 18 units, the slab up to 262
        piece('slab', -w / 2 + 18, w / 2 - 18, 1.6 if index == cfg['litDoor'] else 0.4, 262, 0.5)
        piece('jamb', -w / 2 + 18, w / 2 - 18, 262, 272, 0.3)
        piece('stile a', -w / 2, -w / 2 + 18, 0, 272, FOOT)
        piece('stile b', w / 2 - 18, w / 2, 0, 272, FOOT)
        piece('head', -w / 2 - 2, w / 2 + 2, 272, h, 5.5)
        if index == cfg['litDoor']:
            x = wall_x - side * 0.6
            z0, z1 = dz - w / 2 + 20, dz + w / 2 - 20
            verts = [(x, floor + 0.1, z0), (x, floor + 1.5, z0), (x, floor + 1.5, z1), (x, floor + 0.1, z1)]
            mesh_obj('light under the door', verts, [(0, 1, 2, 3)], mats['light door'])


def sconce_at(cfg, index):
    """Where sconce `index` hangs: the side of its wall and its z, as the demo counts them."""
    lamps = cfg['lamps']
    return (-1 if index % 2 == 0 else 1), lamps['first'] + (index // 2) * lamps['spacing']


def build_sconces(cfg, mats):
    """The sconces as the sprite draws them in profile: a back plate, an arm that sweeps out and
    down and up again, a cup, and in it a tulip of frosted glass, open at the top."""
    hw = cfg['hall']['halfWidth']
    y = cfg['lamps']['y']
    brass = mats['brass']
    for index in range(cfg['lamps']['perSide'] * 2):
        side, z = sconce_at(cfg, index)
        out = lambda d: side * (hw - d)  # noqa: E731
        x0, x1 = sorted((out(0), out(4)))
        box(f'sconce plate {index}', (x0, y - 21, z - 3), (x1, y + 8, z + 3), brass)
        tube(
            f'sconce arm {index}',
            [(out(4), y - 6, z), (out(12), y - 9, z), (out(22), y - 17, z), (out(29), y - 14, z), (out(30), y - 2, z)],
            1.6, brass,
        )
        lathe(f'sconce cup {index}', (out(30), z), [(0.1, y - 2), (3.2, y - 1), (6.5, y + 4)], brass, 16)
        lathe(
            f'sconce tulip {index}', (out(30), z),
            [(3, y + 3), (7.5, y + 5), (10.5, y + 10), (12, y + 16), (12, y + 22), (11, y + 26), (12.5, y + 30)],
            mats[f'light sconce-{index}'],
        )


def build_camera(cfg, scene):
    """The demo's camera at the far end of its walk: 480 units from a view 540 units high."""
    cam_data = bpy.data.cameras.new('view')
    cam_data.sensor_fit = 'VERTICAL'
    cam_data.sensor_height = 24
    cam_data.lens = 24 * 480 / 540
    cam_data.clip_start = 0.05
    cam = link(bpy.data.objects.new('view', cam_data))
    cam.location = P(0, 20, 1000)
    cam.rotation_euler = (math.pi / 2, 0, 0)
    scene.camera = cam
    return cam


def build(cfg):
    scene = reset()
    wall, floor, doors = load_image('wall.webp'), load_image('floor.webp'), load_image('doors.webp')
    mats = {
        'floor': surface('floor', image=floor, rough=0.55),
        'wall_wood': surface('wall wood', image=wall, rough=0.45),
        'wall_paper': surface('wall paper', image=wall, rough=0.9),
        'wall_plaster': surface('wall plaster', image=wall, rough=0.85),
        'door': surface('door', image=doors, rough=0.4),
        # the plaster of the demo's ceiling
        'ceiling': surface('ceiling', color=(0.1, 0.085, 0.07), rough=0.9),
        'gilt': surface('gilt', color=(0.39, 0.19, 0.03), rough=0.42, metal=1.0),
        'brass': surface('brass', color=(0.55, 0.34, 0.1), rough=0.3, metal=1.0),
        'canvas': surface('canvas', color=(0.02, 0.035, 0.045), rough=0.6),
    }
    lights = [f'sconce-{i}' for i in range(cfg['lamps']['perSide'] * 2)] + ['picture-lamp', 'door']
    for name in lights:
        color = SCONCE_COLOR if name.startswith('sconce') else PICTURE_LAMP_COLOR if name == 'picture-lamp' else DOOR_LIGHT_COLOR
        mats[f'light {name}'] = glow(f'light {name}', color)
    baked = build_hall(cfg, mats)
    build_frame(cfg, mats)
    build_doors(cfg, mats)
    build_sconces(cfg, mats)
    build_camera(cfg, scene)
    return scene, baked, {name: mats[f'light {name}'] for name in lights}


# --- light ------------------------------------------------------------------------------------

# the radiance of each kind of lamp, W/m²/sr: what counts is their ratio, `light.mjs` sets the level
STRENGTH = {'sconce': 40.0, 'picture-lamp': 60.0, 'door': 400.0}


def strength_of(name):
    return STRENGTH['sconce' if name.startswith('sconce') else name]


def set_lit(lights, lit):
    for name, mat in lights.items():
        emission = next(n for n in mat.node_tree.nodes if n.type == 'EMISSION')
        emission.inputs['Strength'].default_value = strength_of(name) if name in lit else 0.0


def bake(scene, floor, lights, cfg):
    """For each light alone: the diffuse light on the floor, direct and indirect, without the
    floor's own colour, as raw floats — the far wall in the first row."""
    width = round(2 * cfg['hall']['halfWidth'] * cfg['light']['texelsPerUnit'])
    height = round(cfg['light']['length'] * cfg['light']['texelsPerUnit'])
    image = bpy.data.images.new('floor light', width, height, float_buffer=True, alpha=False)
    image.colorspace_settings.name = 'Non-Color'
    nt = floor.material_slots[0].material.node_tree
    target = nt.nodes.new('ShaderNodeTexImage')
    target.image = image
    for node in nt.nodes:
        node.select = False
    target.select = True
    nt.nodes.active = target

    for obj in scene.objects:
        obj.select_set(False)
    floor.select_set(True)
    bpy.context.view_layer.objects.active = floor
    scene.cycles.samples = BAKE_SAMPLES
    scene.render.bake.margin = 0
    pixels = np.empty(width * height * 4, dtype=np.float32)
    for name in lights:
        set_lit(lights, {name})
        bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, uv_layer='bake', use_clear=True)
        image.pixels.foreach_get(pixels)
        # Blender counts rows from the bottom, the file from the far wall, the top of the picture
        rows = pixels.reshape(height, width, 4)[::-1, :, :3]
        rows.astype('<f4').tofile(os.path.join(DIR, f'{name}.f32'))
        print(f'baked {name}: max {rows.max():.4f}, mean {rows.mean():.5f}')
    nt.nodes.remove(target)
    bpy.data.images.remove(image)
    with open(os.path.join(DIR, 'light.json'), 'w') as file:
        json.dump(
            {
                'width': width,
                'height': height,
                'names': list(lights),
                'blender': bpy.app.version_string,
                'device': scene.cycles.device,
                'samples': BAKE_SAMPLES,
            },
            file,
            indent=2,
        )


def render_view(scene, lights):
    set_lit(lights, set(lights))
    scene.cycles.samples = VIEW_SAMPLES
    scene.render.resolution_x, scene.render.resolution_y = (960, 540) if DRAFT else (1920, 1080)
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = 'Standard'
    scene.render.image_settings.file_format = 'PNG'
    scene.render.filepath = os.path.join(DIR, 'view.png')
    bpy.ops.render.render(write_still=True)


def main():
    print(f'blender_hallway: Blender {bpy.app.version_string}')
    with open(os.path.join(DIR, 'scene.json')) as file:
        cfg = json.load(file)
    scene, floor, lights = build(cfg)
    if VIEW:
        render_view(scene, lights)
    bake(scene, floor, lights, cfg)


if __name__ == '__main__':
    main()
