"""The 3D half of the beast: four tentacles and two arms on one skeleton, with the clips `idle` and `boo`.

Run headless by generate.mjs: blender -b --factory-startup --python blender_beast.py -- <cache>

It reads the arms (raw/arm-left.glb, arm-right.glb), and flesh.py the skin of the tentacles (raw/skin.webp), and
writes <cache>/beast.glb. The space it is built in is described in flesh.py.
"""
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import flesh as kit  # noqa: E402
from flesh import X, Y, Z, Builder, Clip, Stand, at, body_at, dye, lerp, only, smooth, tentacle, turn  # noqa: E402

RAW = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'raw')

# the same numbers are in src/landing/beast.ts
Stand.middle, Stand.ground, Stand.eye, Stand.hips = 895, 2140, 9.65, 9.5
ARM_TRIANGLES = 2250

# what an entry holds: flesh.py, tentacle()
TENTACLES = {
    't1': {'side': 1, 'ink': [(-1, 0.1)], 'line': [
        (820, 1140, 40, -0.6), (770, 1195, 62, 0.0), (690, 1230, 80, 0.7), (600, 1262, 85, 1.2), (495, 1305, 84, 1.6), (390, 1400, 76, 1.8),
        (334, 1520, 66, 1.9), (355, 1650, 64, 2.0), (430, 1755, 62, 2.0), (535, 1835, 60, 2.0), (640, 1915, 58, 2.1),
        (702, 2010, 50, 2.3), (688, 2095, 44, 2.5), (610, 2140, 40, 2.7), (525, 2118, 36, 2.9), (497, 2055, 28, 3.0),
        (530, 2022, 19, 3.1), (566, 2030, 11, 3.1), (582, 2058, 3, 3.1)]},
    't2': {'side': 1, 'ink': [(-1, 0.12)], 'line': [
        (825, 1130, 40, -0.4), (820, 1210, 55, 0.5), (815, 1300, 68, 1.3), (818, 1410, 80, 2.0), (823, 1530, 84, 2.5), (838, 1660, 80, 2.9),
        (860, 1790, 66, 3.2), (890, 1910, 50, 3.5), (902, 2020, 46, 3.8), (888, 2110, 44, 4.0), (825, 2155, 42, 4.1),
        (766, 2122, 35, 4.2), (758, 2065, 26, 4.2), (790, 2038, 16, 4.2), (820, 2044, 9, 4.2), (834, 2062, 3, 4.2)]},
    't3': {'side': -1, 'ink': [(-1, 0.1), (0.57, 0.76)], 'line': [
        (900, 1140, 40, -0.5), (935, 1220, 52, 0.3), (975, 1315, 68, 1.0), (1025, 1415, 80, 1.6), (1090, 1510, 84, 2.0), (1145, 1610, 78, 2.2),
        (1160, 1710, 72, 2.3), (1125, 1805, 64, 2.4), (1070, 1890, 58, 2.5), (1025, 1980, 54, 2.7), (1005, 2065, 46, 2.9),
        (1045, 2138, 40, 3.1), (1115, 2125, 35, 3.3), (1148, 2065, 27, 3.4), (1122, 2022, 18, 3.4), (1090, 2020, 10, 3.4),
        (1072, 2036, 3, 3.4)]},
    't4': {'side': -1, 'ink': [(-1, 0.1), (0.62, 0.83)], 'line': [
        (980, 1140, 40, -0.8), (1050, 1220, 52, -0.2), (1130, 1295, 64, 0.4), (1220, 1362, 72, 0.9), (1310, 1430, 72, 1.2), (1378, 1525, 66, 1.4),
        (1398, 1635, 60, 1.5), (1345, 1745, 54, 1.5), (1245, 1835, 48, 1.5), (1145, 1915, 45, 1.5), (1090, 2000, 42, 1.5),
        (1110, 2085, 38, 1.6), (1185, 2130, 34, 1.8), (1265, 2122, 32, 1.9), (1305, 2060, 25, 2.0), (1280, 2008, 16, 2.0),
        (1240, 1996, 9, 2.0), (1214, 2010, 3, 2.0)]},
}
# ---- the arms ------------------------------------------------------------------------------------------

# `box`: where the picture the arm was modelled from lies on the painting (ink.mjs, ARMS), `size` the size of
# that picture. The joints are pixels of it: the arm from the shoulder to the palm, and every finger from its
# root to the tip of its claw. `ink` is the way out of the shoulder, in units, over which ink turns to flesh
ARMS = {
    'l': {
        'file': 'arm-left.glb', 'box': (90, 650, 580, 740), 'size': (912, 1152), 'uv': (0.0, 0.4, 0.5, 1.0), 'depth': 0.5, 'ink': (0.5, 1.7),
        'arm': [(775, 290), (620, 440), (480, 610), (430, 680)],
        'fingers': [
            [(400, 590), (345, 560), (325, 660), (345, 760)],
            [(290, 620), (195, 625), (168, 730), (190, 835)],
            [(190, 760), (150, 850), (160, 975)],
            [(320, 740), (245, 800), (255, 920), (300, 1035)],
            [(530, 700), (600, 710), (580, 830), (606, 930)]],
    },
    'r': {
        'file': 'arm-right.glb', 'box': (1080, 500, 600, 820), 'size': (880, 1200), 'uv': (0.5, 0.4, 1.0, 1.0), 'depth': 0.5, 'ink': (0.8, 2.0),
        'arm': [(345, 200), (660, 300), (580, 520), (515, 680), (505, 740)],
        'fingers': [
            [(400, 755), (235, 772), (190, 835), (130, 905)],
            [(440, 805), (395, 910), (362, 980), (342, 1068)],
            [(505, 825), (475, 925), (450, 990), (415, 1035)],
            [(575, 775), (636, 875), (628, 975), (575, 1050)]],
    },
}


def load_arm(spec):
    """The arm as it was modelled, put where the painting has it, dyed."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(RAW, spec['file']))
    new = [o for o in bpy.data.objects if o not in before]
    arm = next(o for o in new if o.type == 'MESH')
    arm.data.transform(arm.matrix_world)
    arm.parent = None
    arm.matrix_world = Matrix()
    for o in new:
        if o is not arm:
            bpy.data.objects.remove(o)

    # the outline of the model lies on the outline of the picture
    picture = bpy.data.images.load(os.path.join(RAW, spec['file'].replace('.glb', '.webp')))
    w, h = picture.size
    pixels = np.array(picture.pixels[:], dtype=np.float32).reshape(h, w, 4)[::-1, :, :3]
    ys, xs = np.nonzero(pixels.min(axis=-1) < 0.8)
    x0, x1, y0, y1 = np.percentile(xs, 0.1), np.percentile(xs, 99.9), np.percentile(ys, 0.1), np.percentile(ys, 99.9)
    left, top, width, height = spec['box']
    px = lambda x, y: ((left + x / w * width - Stand.middle) / 100, (Stand.ground - top - y / h * height) / 100)
    (ax, az), (bx, bz) = px(x0, y1), px(x1, y0)
    co = np.array([v.co for v in arm.data.vertices])
    lo, hi = co.min(axis=0), co.max(axis=0)
    sx, sz = (bx - ax) / (hi[0] - lo[0]), (bz - az) / (hi[2] - lo[2])
    flat = np.stack([ax + (co[:, 0] - lo[0]) * sx, co[:, 1] * (sx + sz) / 2, az + (co[:, 2] - lo[2]) * sz], axis=1)
    # the shoulder on the plane of the painting
    tree = BVHTree.FromPolygons([Vector(v) for v in flat], [tuple(p.vertices) for p in arm.data.polygons])

    def middle(x, y):
        """The middle of the limb behind a pixel of the picture."""
        gx, gz = px(x, y)
        hit = tree.ray_cast(Vector((gx, -50, gz)), Vector((0, 1, 0)))
        if hit[0] is None:
            near = tree.find_nearest(Vector((gx, 0, gz)))
            return near[0]
        back = tree.ray_cast(hit[0] + Vector((0, 0.03, 0)), Vector((0, 1, 0)))
        deep = back[0].y if back[0] is not None else hit[0].y + 0.3
        return Vector((gx, (hit[0].y + deep) / 2, gz))

    joints = {'arm': [middle(*p) for p in spec['arm']], 'fingers': [[middle(*p) for p in f] for f in spec['fingers']]}
    shift = -joints['arm'][0].y - spec['depth']

    def place(v):
        depth = -(v[1] + shift)
        near = (Stand.distance - depth) / Stand.distance
        return Vector((v[0] * near, -depth, Stand.eye + (v[2] - Stand.eye) * near))

    for vertex, v in zip(arm.data.vertices, flat):
        vertex.co = place(v)
    joints = {'arm': [place(p) for p in joints['arm']], 'fingers': [[place(p) for p in f] for f in joints['fingers']]}

    source = next(n for n in arm.data.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE' and any(l.to_socket.name == 'Base Color' for l in n.outputs[0].links))
    w, h = source.image.size
    pixels = np.array(source.image.pixels[:], dtype=np.float32).reshape(h, w, 4)
    pixels[..., :3] = dye(pixels[..., :3])
    pixels[..., 3] = 1
    dyed = bpy.data.images.new(f"{spec['file']} dyed", w, h)
    dyed.pixels = pixels.ravel()
    material = bpy.data.materials.new('dyed')
    material.use_nodes = True
    tree = material.node_tree
    tree.nodes.clear()
    image, emit, out = (tree.nodes.new(t) for t in ('ShaderNodeTexImage', 'ShaderNodeEmission', 'ShaderNodeOutputMaterial'))
    image.image = dyed
    tree.links.new(image.outputs[0], emit.inputs[0])
    tree.links.new(emit.outputs[0], out.inputs[0])
    arm.data.materials.clear()
    arm.data.materials.append(material)
    return arm, joints


def outer_skin(mesh):
    """Leaves the pieces of a mesh that enclose something from outside: the model of an arm has a skin inside too."""
    bm = bmesh.new()
    bm.from_mesh(mesh)
    seen, gone = set(), []
    for start in bm.faces:
        if start in seen:
            continue
        seen.add(start)
        piece, open_ = [], [start]
        while open_:
            face = open_.pop()
            piece.append(face)
            for edge in face.edges:
                for other in edge.link_faces:
                    if other not in seen:
                        seen.add(other)
                        open_.append(other)
        volume = sum(f.verts[0].co.dot(a.co.cross(b.co)) / 6 for f in piece for a, b in zip(f.verts[1:], f.verts[2:]))
        if volume < 0.02:
            gone += piece
    bmesh.ops.delete(bm, geom=gone, context='FACES')
    bm.to_mesh(mesh)
    bm.free()


def low_arm(high, spec, atlas):
    """The arm with few triangles, unwrapped into its part of the atlas, the colours of `high` baked into it."""
    low = high.copy()
    low.data = high.data.copy()
    bpy.context.scene.collection.objects.link(low)
    only(low)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.remove_doubles(threshold=0.004)
    bpy.ops.object.mode_set(mode='OBJECT')
    # one closed skin, of whatever pieces the model came in
    outer_skin(low.data)
    low.data.remesh_voxel_size = 0.045
    low.data.remesh_voxel_adaptivity = 0
    bpy.ops.object.voxel_remesh()
    outer_skin(low.data)
    modifier = low.modifiers.new('few', 'DECIMATE')
    modifier.ratio = ARM_TRIANGLES / sum(len(p.vertices) - 2 for p in low.data.polygons)
    modifier.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier='few')
    print(spec['file'], len(high.data.polygons), 'to', len(low.data.polygons), 'triangles')
    for layer in list(low.data.uv_layers):
        low.data.uv_layers.remove(layer)
    low.data.uv_layers.new(name='uv')
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.012, area_weight=0.2)
    bpy.ops.object.mode_set(mode='OBJECT')
    u0, v0, u1, v1 = spec['uv']
    for loop in low.data.uv_layers['uv'].data:
        loop.uv = (lerp(u0, u1, loop.uv[0]), lerp(v0, v1, loop.uv[1]))

    material = bpy.data.materials.new('bake')
    material.use_nodes = True
    node = material.node_tree.nodes.new('ShaderNodeTexImage')
    node.image = atlas
    material.node_tree.nodes.active = node
    low.data.materials.clear()
    low.data.materials.append(material)
    for polygon in low.data.polygons:
        polygon.use_smooth = True
    only(high, low)
    bpy.ops.object.bake(type='EMIT', use_selected_to_active=True, cage_extrusion=0.12, max_ray_distance=0.4, margin=10, use_clear=False)
    return low


def distance_to(p, a, b):
    ab = b - a
    t = min(1, max(0, (p - a).dot(ab) / max(1e-6, ab.length_squared)))
    return (p - a - ab * t).length


def add_arm(b, name, low, joints, spec):
    """The low arm into the one mesh, each vertex held by the bones it is near to."""
    segments = []  # the bone, from, to
    arm = joints['arm']
    for i in range(len(arm) - 1):
        segments.append((f'arm_{name}.{i}', arm[i], arm[i + 1]))
    for n, finger in enumerate(joints['fingers']):
        for i in range(len(finger) - 1):
            segments.append((f'finger_{name}{n}.{min(i, 1)}', finger[i], finger[i + 1]))
    mesh = low.data
    weights = []
    for v in mesh.vertices:
        near = {}
        for bone, p, q in segments:
            near[bone] = max(near.get(bone, 0), 1 / (distance_to(v.co, p, q) + 0.04) ** 5)
        weights.append(near)
    around = [[] for _ in mesh.vertices]
    for edge in mesh.edges:
        a, c = edge.vertices
        around[a].append(c)
        around[c].append(a)

    def normalized(w):
        top = sorted(w.items(), key=lambda e: -e[1])[:4]
        total = sum(x for _, x in top)
        return {k: x / total for k, x in top if x / total > 0.02}

    weights = [normalized(w) for w in weights]
    for _ in range(2):
        mixed = []
        for i, w in enumerate(weights):
            sums = {k: x * 2 for k, x in w.items()}
            for n in around[i]:
                for k, x in weights[n].items():
                    sums[k] = sums.get(k, 0) + x * 2 / len(around[i])
            mixed.append(normalized(sums))
        weights = mixed
    start, end = spec['ink']
    index = [
        b.vertex(v.co.copy(), 1 - smooth(start, end, (v.co - arm[0]).length), w) for v, w in zip(mesh.vertices, weights)
    ]
    uv = mesh.uv_layers['uv'].data
    for polygon in mesh.polygons:
        b.face([index[i] for i in polygon.vertices], [tuple(uv[i].uv) for i in polygon.loop_indices])


# ---- the skeleton and its clips ------------------------------------------------------------------------

def arm_bones(arms):
    """Adds the bones of the arms and the fingers to the body, for skeleton()."""

    def more(bone, body):
        for name, joints in arms.items():
            parent = body
            for i, (p, q) in enumerate(zip(joints['arm'], joints['arm'][1:])):
                parent = bone(f'arm_{name}.{i}', p, q, parent)
            for n, finger in enumerate(joints['fingers']):
                first = bone(f'finger_{name}{n}.0', finger[0], finger[1], parent)
                bone(f'finger_{name}{n}.1', finger[1], finger[-1], first)

    return more


def finger_axis(finger):
    axis = (finger[1] - finger[0]).cross(finger[-1] - finger[1])
    return axis.normalized() if axis.length > 1e-3 else X.copy()


def idle(rig, lines, arms):
    clip = Clip(rig, lines, 'idle', 6, 3)
    wave = lambda t, times, phase=0.0: math.sin(2 * math.pi * (t * times + phase))
    for frame in range(0, clip.frames + 1, clip.step):
        t = frame / clip.frames
        # two breaths a loop, down faster than up
        lift = 0.3 * wave(t + 0.03 * wave(t, 2), 2)
        lean = 0.14 * wave(t, 1, 0.1)
        roll = 1.5 * wave(t, 1, 0.22)
        clip.turned(frame, 'body', turn(Y, roll), Vector((lean, 0, lift)))
        clip.turned(frame, 'face', turn(Y, 5 * wave(t, 1, -0.05)), Vector((0.08 * wave(t, 1, 0.3), 0, 0.1 * wave(t, 2, -0.12))))
        body = body_at((lean, 0, lift), roll)
        for n, name in enumerate(lines):
            phase = (0, 0.37, 0.71, 0.18)[n]

            def sway(share, n=n, phase=phase):
                # a swing that runs down the tentacle, still at the root and where it lies on the ground
                held = math.sin(math.pi * min(1, share / 0.72)) ** 1.2 if share < 0.72 else 0
                x = held * (0.5 * wave(t, 1, phase - share * 0.7) + 0.16 * wave(t, 3, phase - share * 1.5))
                y = held * (0.75 * wave(t, 1, phase + 0.27 - share * 0.8) + 0.2 * wave(t, 2, phase - share))
                return (x, y, 0, 26 * wave(t, 2 if n % 2 else 1, phase + 0.4) + 8 * wave(t, 3, phase))

            clip.tentacle(frame, name, body, sway)
        for name, joints in arms.items():
            out = 1 if name == 'r' else -1
            phase = 0.0 if name == 'r' else 0.43
            clip.turned(frame, f'arm_{name}.0', turn(Y, out * 5 * wave(t, 1, phase)) @ turn(Z, 9 * wave(t, 1, phase + 0.2)) @ turn(X, 5 * wave(t, 2, phase)))
            clip.turned(frame, f'arm_{name}.1', turn(Y, out * 7 * wave(t, 1, phase - 0.16)) @ turn(X, 6 * wave(t, 1, phase + 0.1)))
            last = len(joints['arm']) - 2
            clip.turned(frame, f'arm_{name}.{last}', turn(X, 9 * wave(t, 2, phase - 0.2)) @ turn(Y, 6 * wave(t, 1, phase - 0.3)))
            for i, finger in enumerate(joints['fingers']):
                # one after the other, as on a table
                drum = 15 * wave(t, 2, phase - i * 0.13) + 6 * wave(t, 3, phase + i * 0.21)
                axis = finger_axis(finger)
                clip.turned(frame, f'finger_{name}{i}.0', turn(axis, 0.6 * drum))
                clip.turned(frame, f'finger_{name}{i}.1', turn(axis, 1.2 * drum))
    return clip.write()


def boo(rig, lines, arms):
    """It ducks, then goes for the viewer with both hands, holds them there wriggling, and sinks back."""
    clip = Clip(rig, lines, 'boo', 2.4, 2)

    def way(t, keys):
        for (a, x), (c, y) in zip(keys, keys[1:]):
            if t <= c:
                return lerp(x, y, smooth(a, c, t))
        return keys[-1][1]

    for frame in range(0, clip.frames + 1, clip.step):
        t = frame / clip.frames
        duck = way(t, [(0, 0), (0.13, 1), (0.24, -0.25), (0.34, 0), (1, 0)])
        lunge = way(t, [(0, 0), (0.12, -0.25), (0.25, 1.12), (0.33, 1), (0.68, 1), (0.96, 0), (1, 0)])
        shake = way(t, [(0, 0), (0.24, 0), (0.32, 1), (0.6, 1), (0.8, 0), (1, 0)]) * math.sin(t * 2 * math.pi * 14)
        lift = -1.0 * duck + 0.55 * lunge
        size = 1 + 0.07 * lunge - 0.05 * duck
        clip.turned(frame, 'body', turn(Y, 1.4 * shake), Vector((0, 0, lift)), Vector((size, size, size)))
        big = 1 + 0.24 * lunge - 0.1 * duck
        clip.turned(frame, 'face', turn(Y, -7 * lunge + 2 * shake), Vector((0, 0, 0.25 * lunge)), Vector((big, big, big)))
        body = body_at((0, 0, lift), 1.4 * shake, size)
        for n, name in enumerate(lines):

            def sway(share, n=n):
                held = math.sin(math.pi * min(1, share / 0.72)) if share < 0.72 else 0
                out = (-1.0, -0.4, 0.5, 1.0)[n]
                return (held * out * (0.5 * duck + 0.35 * lunge + 0.06 * shake), held * (0.9 * lunge + 0.8 * duck), 0, 45 * lunge - 30 * duck + 5 * shake)

            clip.tentacle(frame, name, body, sway)
        for name, joints in arms.items():
            out = 1 if name == 'r' else -1
            # the whole arm shoots out of the ink to the viewer and up, the back of the hand in front
            reach = Vector((-out * 0.75, -4.2 * lunge + 0.6 * duck, 0.5 * lunge))
            clip.turned(frame, f'arm_{name}.0', turn(Y, -out * (30 * lunge - 14 * duck)) @ turn(X, 8 * lunge), reach * min(1, abs(lunge) + duck))
            clip.turned(frame, f'arm_{name}.1', turn(Y, -out * 16 * lunge) @ turn(X, 10 * lunge + 12 * duck))
            last = len(joints['arm']) - 2
            clip.turned(frame, f'arm_{name}.{last}', turn(X, 14 * lunge) @ turn(Y, 5 * shake - out * 10 * lunge))
            for i, finger in enumerate(joints['fingers']):
                axis = finger_axis(finger)
                wriggle = 10 * max(0, lunge) * math.sin(t * 2 * math.pi * 5 + i * 1.3)
                clip.turned(frame, f'finger_{name}{i}.0', turn(axis, -18 * lunge + 20 * duck + wriggle))
                clip.turned(frame, f'finger_{name}{i}.1', turn(axis, -10 * lunge + 30 * duck + 1.4 * wriggle))
    return clip.write()


# ---- all of it -----------------------------------------------------------------------------------------

def main():
    atlas = kit.open_scene('beast')
    b = Builder()
    lines = {name: tentacle(b, name, spec) for name, spec in TENTACLES.items()}
    arms = {}
    for name, spec in ARMS.items():
        high, joints = load_arm(spec)
        low = low_arm(high, spec, atlas)
        add_arm(b, name, low, joints, spec)
        arms[name] = joints
        bpy.data.objects.remove(high)
        bpy.data.objects.remove(low)
    kit.paint_skin(atlas)
    body = kit.flesh_of('beast', b, atlas)
    # the middle of the square of the painting a cell of the face shows (face.mjs, FACE)
    rig = kit.skeleton('beast', lines, at(889, 522), arm_bones(arms))
    kit.bind(b, body, rig)
    idle(rig, lines, arms)
    boo(rig, lines, arms)
    kit.export('beast', 6)


if __name__ == '__main__':
    main()
