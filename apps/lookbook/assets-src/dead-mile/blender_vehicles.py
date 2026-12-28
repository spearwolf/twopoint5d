"""Runs inside Blender: the car, the wrecks and the dead of dead-mile, out of the reduced models under `raw/`.

    blender -b --factory-startup --python blender_vehicles.py -- <dir> <raw>

Writes `<dir>/car.glb` (the body and four wheels, each about its own hub), `<dir>/wrecks.glb` (`sedan`, `pickup`, `bus`)
and `<dir>/dead.glb` (one figure on a skeleton of its own, with the clips `stand` and `shamble`).

Units are metres; what faces -y here faces +z in the files.
"""

import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

REQUIRED = (5, 3)
if bpy.app.version[:2] != REQUIRED:
    sys.exit(f'Blender {REQUIRED} expected, this is {bpy.app.version_string}')

OUT, RAW = sys.argv[sys.argv.index('--') + 1 :][:2]
FPS = 30


def empty():
    # by hand and not by read_factory_settings(), which would also end the server of a Blender driven from outside
    for data in (bpy.data.objects, bpy.data.meshes, bpy.data.materials, bpy.data.images, bpy.data.armatures, bpy.data.actions):
        for block in list(data):
            data.remove(block)


def load(name, side):
    """The model `raw/<name>.glb`, its picture `side` pixels wide."""
    bpy.ops.import_scene.gltf(filepath=os.path.join(RAW, f'{name}.glb'))
    obj = bpy.context.scene.objects[name]
    obj.data.transform(obj.matrix_world)
    obj.matrix_world = Matrix()
    image = picture_of(obj)
    image.scale(side, side)
    return obj


def picture_of(obj):
    return next(n for n in obj.data.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE').image


def export(name, quality=82, **more):
    for image in bpy.data.images:
        image.pack()
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, name), export_format='GLB', export_image_format='WEBP', export_image_quality=quality,
                              export_yup=True, **{'export_animations': False, **more})


# ── the car: its wheels come off ──

# the hub in length and height and the radius of the tyre, measured on the model
WHEELS = {'f': (-1.275, 0.555, 0.492), 'r': (1.455, 0.55, 0.54)}
ARCH = 0.12  # the room around a tyre


def car():
    empty()
    body = load('car', 2048)
    dark = darkest(picture_of(body))
    for axle, (y, z, radius) in WHEELS.items():
        for side, name in ((1, 'l'), (-1, 'r')):
            bm = bmesh.new()
            bm.from_mesh(body.data)
            off = lambda v: math.hypot(v.co.y - y, v.co.z - z)
            near = [f for f in bm.faces if all(side * v.co.x > 0.58 for v in f.verts)]
            mine = {f for f in near if all(off(v) < radius for v in f.verts)}
            # welded to the car, the tyre leaves shreds behind: they go, up to the arch over it
            shreds = {f for f in near if all(off(v) < radius + ARCH and v.co.z < z + 0.28 for v in f.verts)}
            wheel = bmesh.new()
            wheel.from_mesh(body.data)
            wheel.faces.ensure_lookup_table()
            bm.faces.index_update()
            keep = {f.index for f in mine}
            bmesh.ops.delete(wheel, geom=[f for f in wheel.faces if f.index not in keep], context='FACES')
            bmesh.ops.delete(bm, geom=list(mine | shreds), context='FACES')
            bm.to_mesh(body.data)
            bm.free()
            hub = Vector((side * 0.9, y, z))
            bmesh.ops.translate(wheel, verts=wheel.verts, vec=-hub)
            # and a dark tyre inside it closes what stayed with the car
            uv = wheel.loops.layers.uv.active
            made = bmesh.ops.create_cone(wheel, cap_ends=True, segments=28, radius1=radius * 0.95, radius2=radius * 0.95, depth=0.42,
                                         matrix=Matrix.Translation((-side * 0.09, 0, 0)) @ Matrix.Rotation(math.pi / 2, 4, 'Y'))
            tread = bmesh.ops.create_cone(wheel, cap_ends=False, segments=28, radius1=radius * 0.965, radius2=radius * 0.965, depth=0.52,
                                          matrix=Matrix.Rotation(math.pi / 2, 4, 'Y'))
            for f in {f for v in [*made['verts'], *tread['verts']] for f in v.link_faces}:
                for loop in f.loops:
                    loop[uv].uv = dark
            mesh = bpy.data.meshes.new(f'wheel_{axle}{name}')
            wheel.to_mesh(mesh)
            wheel.free()
            mesh.materials.append(body.data.materials[0])
            for p in mesh.polygons:
                p.use_smooth = True
            obj = bpy.data.objects.new(mesh.name, mesh)
            obj.location = hub
            bpy.context.scene.collection.objects.link(obj)
    body.name = body.data.name = 'body'
    # what the open arches show: a dark tub under the body
    bm = bmesh.new()
    bm.from_mesh(body.data)
    uv = bm.loops.layers.uv.active
    for lo, hi in (((-0.72, -1.95, 0.32), (0.72, 1.95, 0.8)), ((-0.98, -1.75, 0.72), (0.98, -0.8, 0.95)), ((-0.98, 0.95, 0.78), (0.98, 2.0, 1.02))):
        made = bmesh.ops.create_cube(bm, size=1, matrix=Matrix.LocRotScale((Vector(lo) + Vector(hi)) / 2, None, Vector(hi) - Vector(lo)))
        for f in {f for v in made['verts'] for f in v.link_faces}:
            f.smooth = False
            for loop in f.loops:
                loop[uv].uv = dark
    bm.to_mesh(body.data)
    bm.free()
    calm_normals(body)
    export('car.glb', 88)


def calm_normals(obj):
    """Evens the normals of a thinned out mesh, but not over an edge of the design: cel light turns every dent into a patch."""
    mesh = obj.data
    normals = np.array([v.normal[:] for v in mesh.vertices])
    edges = np.array([e.vertices[:] for e in mesh.edges])
    for _ in range(6):
        a, b = normals[edges[:, 0]], normals[edges[:, 1]]
        w = np.clip(((a * b).sum(axis=1) - 0.75) / 0.2, 0, 1)[:, None]
        total = normals.copy()
        np.add.at(total, edges[:, 0], b * w)
        np.add.at(total, edges[:, 1], a * w)
        normals = total / np.maximum(np.linalg.norm(total, axis=1, keepdims=True), 1e-9)
    mesh.normals_split_custom_set_from_vertices([tuple(n) for n in normals])


def darkest(image):
    """The middle of the darkest patch of a picture, in its texture coordinates."""
    w, h = image.size
    px = np.empty(w * h * 4, np.float32)
    image.pixels.foreach_get(px)
    grey = px.reshape(h, w, 4)[:, :, :3].sum(axis=2)
    n = 32
    blocks = grey[: h // n * n, : w // n * n].reshape(h // n, n, w // n, n).max(axis=(1, 3))
    # the empty rest of a picture is pure black, and so is dark enough
    j, i = np.unravel_index(np.argmin(blocks), blocks.shape)
    return ((i + 0.5) * n / w, (j + 0.5) * n / h)


# ── the wrecks ──


def wrecks():
    empty()
    load('sedan', 1024)
    load('pickup', 1024)
    bus = load('bus', 1024)
    paint_over(bus)
    export('wrecks.glb')


def paint_over(bus):
    """The model carries the slogan of its good side as a smear on the other: there the green becomes rust."""
    image = picture_of(bus)
    w, h = image.size
    px = np.empty(w * h * 4, np.float32)
    image.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)
    mask = np.zeros((h, w), bool)
    uv = bus.data.uv_layers.active.data
    for poly in bus.data.polygons:
        if poly.center.x > -0.3:
            continue
        a, b, c = (uv[i].uv * w for i in poly.loop_indices)
        x0, x1 = int(max(0, min(a.x, b.x, c.x) - 2)), int(min(w - 1, max(a.x, b.x, c.x) + 3))
        y0, y1 = int(max(0, min(a.y, b.y, c.y) - 2)), int(min(h - 1, max(a.y, b.y, c.y) + 3))
        y, x = np.mgrid[y0:y1, x0:x1] + 0.5
        # inside the triangle, or within a pixel and a half of it
        turn = 1 if (b - a).cross(c - a) > 0 else -1
        inside = np.ones(x.shape, bool)
        for p, q in ((a, b), (b, c), (c, a)):
            inside &= turn * ((q.x - p.x) * (y - p.y) - (q.y - p.y) * (x - p.x)) > -1.5 * (q - p).length
        mask[y0:y1, x0:x1] |= inside
    r, g, b = px[:, :, 0], px[:, :, 1], px[:, :, 2]
    green = mask & (g > r * 0.66) & (g > b * 1.6) & (g > 0.1)
    grey = g[green]
    px[:, :, 0][green], px[:, :, 1][green], px[:, :, 2][green] = grey * 0.62, grey * 0.26, grey * 0.14
    image.pixels.foreach_set(px.ravel())
    image.update()


# ── the dead ──

# head and tail of each bone, and the one it hangs on; the left arm and leg are at +x
BONES = {
    'hips': ((0, 0.02, 0.95), (0, 0.02, 1.1), None),
    'spine': ((0, 0.02, 1.1), (0, 0.03, 1.46), 'hips'),
    'neck': ((0, 0.03, 1.46), (0, -0.01, 1.6), 'spine'),
    'head': ((0, -0.01, 1.6), (0, -0.03, 1.88), 'neck'),
}
for side, s in (('l', 1), ('r', -1)):
    BONES |= {
        f'arm_{side}': ((s * 0.18, 0.03, 1.45), (s * 0.31, 0.02, 1.22), 'spine'),
        f'fore_{side}': ((s * 0.31, 0.02, 1.22), (s * 0.45, -0.03, 1.02), f'arm_{side}'),
        f'hand_{side}': ((s * 0.45, -0.03, 1.02), (s * 0.53, -0.08, 0.86), f'fore_{side}'),
        f'thigh_{side}': ((s * 0.1, 0.02, 0.94), (s * 0.15, 0.0, 0.53), 'hips'),
        f'shin_{side}': ((s * 0.15, 0.0, 0.53), (s * 0.2, 0.04, 0.12), f'thigh_{side}'),
        f'foot_{side}': ((s * 0.2, 0.04, 0.12), (s * 0.22, -0.13, 0.03), f'shin_{side}'),
    }


def dead():
    empty()
    body = load('dead', 1024)
    skeleton = bpy.data.armatures.new('skeleton')
    rig = bpy.data.objects.new('rig', skeleton)
    bpy.context.scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    for name, (head, tail, parent) in BONES.items():
        bone = skeleton.edit_bones.new(name)
        bone.head, bone.tail = head, tail
        if parent:
            bone.parent = skeleton.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')

    # each vertex goes with the bones nearest to it, an arm never with a leg
    groups = {name: body.vertex_groups.new(name=name) for name in BONES}
    for v in body.data.vertices:
        near = []
        for name, (head, tail, _) in BONES.items():
            a, b = Vector(head), Vector(tail)
            limb = name.split('_')[0] in ('arm', 'fore', 'hand')
            t = max(0, min(1, (v.co - a).dot(b - a) / (b - a).length_squared))
            d = (v.co - a.lerp(b, t)).length
            if name.endswith(('_l', '_r')) and (v.co.x > 0) != name.endswith('_l'):
                d *= 2.5
            if limb and abs(v.co.x) < 0.16 + max(0, 1.45 - v.co.z) * 0.28:
                d *= 3  # the coat beside the arm
            if name == 'spine':
                d *= 0.62
            near.append((max(d, 0.004), name))
        near.sort()
        near = near[:3]
        weights = [1 / d**4 for d, _ in near]
        for w, (_, name) in zip(weights, near):
            if w / sum(weights) > 0.03:
                groups[name].add([v.index], w / sum(weights), 'REPLACE')
    body.parent = rig
    body.modifiers.new('rig', 'ARMATURE').object = rig
    for bone in rig.pose.bones:
        bone.rotation_mode = 'QUATERNION'

    rig.animation_data_create()
    clip(rig, 'stand', 4.0, stand)
    clip(rig, 'shamble', 1.6, shamble)
    rig.animation_data.action = None
    export('dead.glb', export_animations=True, export_animation_mode='ACTIONS', export_force_sampling=False, export_optimize_animation_size=False,
           export_skins=True)


def clip(rig, name, seconds, pose):
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    rig.animation_data.action = action
    frames = round(seconds * FPS)
    for step in range(0, frames + 1, 3 if seconds < 2 else 6):
        turns, drop = pose(2 * math.pi * step / frames)
        for bone in rig.pose.bones:
            rest = bone.bone.matrix_local.to_quaternion()
            x, y, z = (math.radians(a) for a in turns.get(bone.name, (0, 0, 0)))
            world = Quaternion((0, 0, 1), z) @ Quaternion((0, 1, 0), y) @ Quaternion((1, 0, 0), x)
            bone.rotation_quaternion = rest.inverted() @ world @ rest
            bone.keyframe_insert('rotation_quaternion', frame=step)
        hips = rig.pose.bones['hips']
        hips.location = hips.bone.matrix_local.to_quaternion().inverted() @ Vector(drop)
        hips.keyframe_insert('location', frame=step)


# a turn is about the axes of the figure: x tips forward, y rolls, z looks aside; the arms and legs swing forward by -x


def stand(t):
    s, c = math.sin(t), math.cos(t)
    return {
        'hips': (3, 2 * s, 0), 'spine': (12 + 2 * c, 3 * s, 4 * s), 'neck': (10, -4, 6), 'head': (6 + 3 * s, 12, 10 + 6 * c),
        'arm_l': (-4 + 3 * s, 19, 0), 'arm_r': (2 - 3 * s, -21, 0), 'fore_l': (-14, 12, 0), 'fore_r': (-8, -14, 0),
        'thigh_l': (-6, 0, 0), 'thigh_r': (2, 3, 0), 'shin_l': (8, 0, 0), 'shin_r': (3, 0, 0), 'foot_l': (-5, 0, 0), 'foot_r': (-7, 0, 0),
    }, (0.012 * s, 0, -0.012)


def shamble(t):
    s, c = math.sin(t), math.cos(t)
    lift = max(0, c)  # the left knee comes up while the leg swings ahead; the right foot is dragged
    return {
        'hips': (6, 4 * c, -7 * s), 'spine': (17 + 3 * math.sin(2 * t), -6 * c, 9 * s), 'neck': (8, 5, 0), 'head': (4 + 4 * math.sin(2 * t + 1), 14, -6 * s),
        'arm_l': (-46 + 7 * s, 14, 0), 'arm_r': (6 + 13 * s, -20, 0), 'fore_l': (-26 + 6 * c, 10, 0), 'fore_r': (-14, -12, 0), 'hand_l': (28, 0, 0),
        'thigh_l': (-7 - 21 * s, 0, 0), 'thigh_r': (-3 + 16 * s, 3, 4), 'shin_l': (9 + 34 * lift, 0, 0), 'shin_r': (9 + 9 * max(0, -c), 0, 0),
        'foot_l': (-6 + 8 * s, 0, 0), 'foot_r': (2 - 10 * s, 0, -12),
    }, (0.03 * c, 0, -0.03 - 0.02 * math.cos(2 * t))


car()
wrecks()
dead()
