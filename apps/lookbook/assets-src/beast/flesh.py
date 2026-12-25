"""What the creatures of the site have in common in Blender: tentacles as tubes along lines traced from a
painting, their skin, a skeleton to bend them, and the clips. blender_beast.py and ../gulper/blender_gulper.py
build their creature with it.

A unit is 100 pixels of the painting; the ground under the middle of the creature is the origin, and it looks
along -Y of Blender, which is +Z of the file. The painting is the pose at rest, as a camera sees it that stands
`distance` in front of the plane of the painting at the height `eye`: what lies nearer to it is drawn in by as
much as the perspective enlarges it.

The vertex colour says how much of the flesh is ink: white is flesh, black has run into the shadow.
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

CACHE = sys.argv[sys.argv.index('--') + 1]
SKIN_PICTURE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'raw', 'skin.webp')
ATLAS = 2048
FPS = 30
MOST_TRIANGLES = 10000


class Stand:
    """Where the painting stands: its pixels at x = 0 and on the ground, and the camera it is seen by. Above
    `hips` the body moves as one, on the ground nothing does (hips in the specs of src/landing)."""

    middle, ground, distance, eye, hips = 0, 0, 36, 0, 0


def at(px, py, depth=0.0):
    """A pixel of the painting, `depth` units nearer to the viewer, in the space of Blender."""
    near = (Stand.distance - depth) / Stand.distance
    return Vector(((px - Stand.middle) / 100 * near, -depth, Stand.eye + ((Stand.ground - py) / 100 - Stand.eye) * near))


def lerp(a, b, t):
    return a + (b - a) * t


def smooth(a, b, x):
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


# ---- the tentacles --------------------------------------------------------------------------------------

AROUND, ALONG, BONES = 12, 36, 10
SUCKER_SIDES = 8

# the parts of the atlas, v upwards: the arms above, the skin of the tentacles, and two swatches below
SKIN = (0.06, 0.37)
SWATCH = {'rim': (0.1, 0.02), 'cup': (0.3, 0.02)}


def spline(points, t):
    """Catmull-Rom through `points`, t from 0 to 1 by the number of points."""
    x = t * (len(points) - 1)
    i = min(len(points) - 2, int(x))
    f = x - i
    p = [np.array(points[min(len(points) - 1, max(0, i + k))], float) for k in (-1, 0, 1, 2)]
    return 0.5 * (2 * p[1] + (p[2] - p[0]) * f + (2 * p[0] - 5 * p[1] + 4 * p[2] - p[3]) * f * f + (3 * p[1] - p[0] - 3 * p[2] + p[3]) * f ** 3)


class Line:
    """The line of a tentacle by its length: `along + 1` places, each with its radius and its frame."""

    def __init__(self, spec):
        self.along, self.bones = spec.get('rings', ALONG), spec.get('bones', BONES)
        fine = [spline(spec['line'], i / 600) for i in range(601)]
        places = [(at(x, y, z), 1.06 * r / 100 * (Stand.distance - z) / Stand.distance) for x, y, r, z in fine]
        lengths = [0.0]
        for (a, _), (b, _) in zip(places, places[1:]):
            lengths.append(lengths[-1] + (b - a).length)
        self.length = lengths[-1]
        self.points, self.radii = [], []
        for k in range(self.along + 1):
            # the rings stand closer where it is thin and curls
            s = (k / self.along) ** 0.82 * self.length
            i = min(len(places) - 2, max(0, int(np.searchsorted(lengths, s)) - 1))
            f = min(1, max(0, (s - lengths[i]) / (lengths[i + 1] - lengths[i])))
            self.points.append(places[i][0].lerp(places[i + 1][0], f))
            self.radii.append(max(0.02, lerp(places[i][1], places[i + 1][1], f)))
        self.shares = [(k / self.along) ** 0.82 for k in range(self.along + 1)]
        self.side = spec['side']
        self.frames = frames_of(self.points, self.side)


def frames_of(points, side):
    """Of every point the way of the line, the way to the viewer across it, and the way to the suckers."""
    out = []
    for i in range(len(points)):
        along = (points[min(len(points) - 1, i + 1)] - points[max(0, i - 1)]).normalized()
        front = Vector((0, -1, 0))
        front = (front - along * front.dot(along)).normalized()
        out.append((along, front, front.cross(along) * side))
    return out


class Builder:
    def __init__(self):
        self.co, self.faces, self.uvs, self.ink, self.weights = [], [], [], [], []

    def vertex(self, co, ink, weights):
        self.co.append(co)
        self.ink.append(ink)
        self.weights.append(weights)
        return len(self.co) - 1

    def face(self, indices, uvs):
        self.faces.append(indices)
        self.uvs.append(uvs)


def skin_v(angle):
    """Where the skin is read around a tentacle: once down its front, and mirrored behind it."""
    front = math.radians(100)
    if abs(angle) <= front:
        t = (angle + front) / (2 * front)
    else:
        t = 0.5 + math.copysign(0.5 * (math.pi - abs(angle)) / (math.pi - front), angle)
    # the suckers are at the lower edge of the skin
    return lerp(SKIN[1], SKIN[0], 0.04 + 0.92 * t)


def tentacle(b, name, spec):
    """
    Adds a tentacle to `b` and answers its line. `line` lists x and y in the painting, the radius in its pixels
    and the depth in units, 1 to the viewer. `side` is where the suckers sit, 1 on the right of a tentacle that
    hangs down. `ink` lists where it is ink, as shares of its length: from, to. `suckers` is how many there are,
    how large against the usual, and how far they are turned from the side to the viewer. `rings` and `bones` say
    how finely it is divided, more for one that rolls up tightly.
    """
    suckers, sucker_size, sucker_turn = spec.get('suckers', (9, 1, 18))
    line = Line(spec)

    def ink_at(share):
        ink = 0
        for start, end in spec['ink']:
            ink = max(ink, smooth(start - 0.07, start + 0.03, share) * (1 - smooth(end - 0.03, end + 0.09, share)))
        return ink

    def weights_at(share):
        x = share * line.bones - 0.5
        i = math.floor(x)
        f = x - i
        low, high = min(line.bones - 1, max(0, i)), min(line.bones - 1, max(0, i + 1))
        return {f'{name}.{low}': 1.0} if low == high else {f'{name}.{low}': 1 - f, f'{name}.{high}': f}

    rings = []
    for k, (p, r, (_, front, side)) in enumerate(zip(line.points, line.radii, line.frames)):
        ring = []
        for j in range(AROUND):
            a = (j / AROUND) * 2 * math.pi - math.pi
            ring.append(b.vertex(p + (front * math.cos(a) + side * math.sin(a)) * r, ink_at(line.shares[k]), weights_at(line.shares[k])))
        rings.append(ring)
    angles = [(j / AROUND) * 2 * math.pi - math.pi for j in range(AROUND + 1)]
    turned = line.side > 0
    for k in range(line.along):
        u0, u1 = line.shares[k], line.shares[k + 1]
        for j in range(AROUND):
            n = (j + 1) % AROUND
            quad = [rings[k][j], rings[k][n], rings[k + 1][n], rings[k + 1][j]]
            uvs = [(u0, skin_v(angles[j])), (u0, skin_v(angles[j + 1])), (u1, skin_v(angles[j + 1])), (u1, skin_v(angles[j]))]
            if turned:
                quad, uvs = quad[::-1], uvs[::-1]
            b.face(quad, uvs)

    # the suckers stand on the skin, a rim with a cup in it, and shrink to the tip
    for n in range(suckers):
        share = lerp(0.2, 0.93, n / (suckers - 1))
        k = min(line.along - 1, next(i for i, s in enumerate(line.shares) if s >= share))
        along, front, side = line.frames[k]
        out = (front * math.cos(math.radians(90 - sucker_turn)) + side * math.sin(math.radians(90 - sucker_turn))).normalized()
        r = line.radii[k]
        size = sucker_size * (0.36 * r + 0.03)
        across = out.cross(along)
        base = line.points[k] + out * r * 0.9
        ink, weights = ink_at(line.shares[k]), weights_at(line.shares[k])
        loops = []
        for radius, height in ((size, 0), (size * 0.86, size * 0.62), (size * 0.5, size * 0.34)):
            loops.append([
                b.vertex(base + out * height + (along * math.cos(t) + across * math.sin(t)) * radius, ink, weights)
                for t in (2 * math.pi * i / SUCKER_SIDES for i in range(SUCKER_SIDES))
            ])
        for (low, high), swatch in zip(zip(loops, loops[1:]), ('rim', 'cup')):
            for i in range(SUCKER_SIDES):
                j = (i + 1) % SUCKER_SIDES
                b.face([low[i], low[j], high[j], high[i]], [SWATCH[swatch]] * 4)
        b.face(loops[-1], [SWATCH['cup']] * SUCKER_SIDES)
    return line


# ---- the colours ---------------------------------------------------------------------------------------

def ramp(stops, t):
    """The colour of `stops`, (at, hex) from 0 to 1, for every value of `t`."""
    xs = [x for x, _ in stops]
    colors = [[int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)] for _, c in stops]
    return np.stack([np.interp(t, xs, [c[k] for c in colors]) for k in range(3)], axis=-1)


# the ramps of poster/generate.mjs: the green of the painting turns magenta, the rest violet
MAGENTA = [(0, '#0a0a12'), (0.27, '#0a0a12'), (0.34, '#8a0a86'), (0.41, '#ff2bd0'), (0.72, '#ff2bd0'), (1, '#ffd6f6')]
VIOLET = [(0, '#0a0a12'), (0.12, '#0a0a12'), (0.3, '#2d12a0'), (0.6, '#8f7bff'), (0.9, '#ffffff'), (1, '#ffffff')]


def dye(rgb, flesh=False, ramp_of_flesh=MAGENTA):
    """`flesh` says that nothing but flesh is in the picture: its highlights keep its colour to the last pixel."""
    top, low = rgb.max(axis=-1), rgb.min(axis=-1)
    saturation = (top - low) / np.maximum(top, 1e-4)
    green = flesh | (saturation > 0.14) & (rgb[..., 1] >= top - 0.03) & (top > 0.12)
    light = rgb @ np.array([0.3, 0.59, 0.11])
    return np.where(green[..., None], ramp(ramp_of_flesh, top), ramp(VIOLET, light))


def only(*objects):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[-1]


# ---- the clips -----------------------------------------------------------------------------------------

def place_on(line, points, share):
    i = min(line.along - 1, max(0, int(np.searchsorted(line.shares, share)) - 1))
    f = (share - line.shares[i]) / (line.shares[i + 1] - line.shares[i])
    return points[i].lerp(points[i + 1], min(1, max(0, f)))


def turn(axis, degrees):
    return Quaternion(axis, math.radians(degrees))


X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))


class Clip:
    """A clip, `seconds` long, of a pose worked out for every key: `pose(t)` sets the bones at the share t."""

    def __init__(self, rig, lines, name, seconds, step):
        self.rig, self.lines, self.step = rig, lines, step
        self.frames = round(seconds * FPS)
        self.keys = {}
        self.name = name

    def key(self, frame, bone, location=None, rotation=None, scale=None):
        store = self.keys.setdefault(bone, {'location': {}, 'rotation_quaternion': {}, 'scale': {}})
        for path, value in (('location', location), ('rotation_quaternion', rotation), ('scale', scale)):
            if value is not None:
                store[path][frame] = value

    def turned(self, frame, bone, rotation, location=None, scale=None):
        """Turns a bone about its head by a rotation given in the axes of the scene."""
        rest = self.rig.data.bones[bone].matrix_local.to_quaternion()
        moved = None if location is None else rest.inverted() @ location
        self.key(frame, bone, moved, rest.inverted() @ rotation @ rest, scale)

    def tentacle(self, frame, name, body, sway, is_planted=True):
        """
        Bends a tentacle: its root goes with the body, its foot stays on the ground if it is planted, and it
        swings by `sway(share)`, an offset in units to the side, to the viewer and up; the end curls by the
        fourth value, in degrees.
        """
        line = self.lines[name]
        points = []
        for p, share in zip(line.points, line.shares):
            held = smooth(0, Stand.hips, p.z) if is_planted else 1
            x, y, z, _ = sway(share)
            points.append(p.lerp(body @ p, held) + Vector((x, -y, z)))
        # the end rolls in and out about each of its places in turn
        curl = sway(1)[3]
        first = next(i for i, s in enumerate(line.shares) if s > 0.74)
        for i in range(first, line.along):
            about = turn(Y, curl / (line.along - first) * line.side)
            for k in range(i + 1, line.along + 1):
                points[k] = points[i] + about @ (points[k] - points[i])
        for i in range(line.bones):
            p, q = place_on(line, points, i / line.bones), place_on(line, points, (i + 1) / line.bones)
            bone = self.rig.data.bones[f'{name}.{i}']
            rest = bone.matrix_local
            about = (bone.tail_local - bone.head_local).rotation_difference(q - p)
            basis = rest.inverted() @ (Matrix.Translation(p) @ about.to_matrix().to_4x4() @ rest.to_3x3().to_4x4())
            self.key(frame, f'{name}.{i}', basis.to_translation(), basis.to_quaternion())

    def write(self):
        rig = self.rig
        action = bpy.data.actions.new(self.name)
        action.use_fake_user = True
        slot = action.slots.new(id_type='OBJECT', name='beast')
        layer = action.layers.new('clip')
        strip = layer.strips.new(type='KEYFRAME')
        bag = strip.channelbag(slot, ensure=True)
        for bone, paths in self.keys.items():
            for path, keys in paths.items():
                if not keys:
                    continue
                frames = sorted(keys)
                values = [keys[f] for f in frames]
                if path == 'rotation_quaternion':
                    for a, c in zip(values, values[1:]):
                        c.make_compatible(a)
                for k in range(len(values[0])):
                    curve = bag.fcurves.new(f'pose.bones["{bone}"].{path}', index=k)
                    curve.keyframe_points.add(len(frames))
                    curve.keyframe_points.foreach_set('co', [x for f, v in zip(frames, values) for x in (f, v[k])])
                    for point in curve.keyframe_points:
                        point.interpolation = 'LINEAR'
        rig.animation_data_create()
        track = rig.animation_data.nla_tracks.new()
        track.name = self.name
        strip = track.strips.new(self.name, 0, action)
        strip.action_slot = slot
        track.mute = True
        return action


def body_at(offset, roll, scale=1.0):
    pivot = Matrix.Translation((0, 0, Stand.hips))
    return Matrix.Translation(offset) @ pivot @ turn(Y, roll).to_matrix().to_4x4() @ Matrix.Scale(scale, 4) @ pivot.inverted()


# ---- all of it -----------------------------------------------------------------------------------------

def painted(atlas):
    material = bpy.data.materials.new('flesh')
    material.use_nodes = True
    tree = material.node_tree
    bsdf = tree.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = 0.6
    bsdf.inputs['Metallic'].default_value = 0
    image = tree.nodes.new('ShaderNodeTexImage')
    image.image = atlas
    ink = tree.nodes.new('ShaderNodeVertexColor')
    ink.layer_name = 'flesh'
    mix = tree.nodes.new('ShaderNodeMix')
    mix.data_type, mix.blend_type = 'RGBA', 'MULTIPLY'
    mix.inputs[0].default_value = 1
    tree.links.new(image.outputs['Color'], mix.inputs[6])
    tree.links.new(ink.outputs['Color'], mix.inputs[7])
    tree.links.new(mix.outputs[2], bsdf.inputs['Base Color'])
    material.use_backface_culling = True
    return material


def paint_skin(atlas, flesh=MAGENTA, rim='#ff9deb', cup='#8a0a86'):
    """The skin of the tentacles and the swatches of the suckers into the atlas."""
    skin = bpy.data.images.load(SKIN_PICTURE)
    v0, v1 = round((SKIN[0] - 0.02) * ATLAS), round((SKIN[1] + 0.02) * ATLAS)
    skin.scale(ATLAS, v1 - v0)
    pixels = np.array(atlas.pixels[:], dtype=np.float32).reshape(ATLAS, ATLAS, 4)
    pixels[v0:v1, :, :3] = dye(np.array(skin.pixels[:], dtype=np.float32).reshape(v1 - v0, ATLAS, 4)[..., :3], flesh=True, ramp_of_flesh=flesh)
    for (u, v), color in ((SWATCH['rim'], rim), (SWATCH['cup'], cup)):
        x, y = round(u * ATLAS), round(v * ATLAS)
        pixels[max(0, y - 36):y + 36, x - 90:x + 90, :3] = [int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    pixels[..., 3] = 1
    atlas.pixels = pixels.ravel()


def open_scene(name):
    """An empty scene to build in, and the atlas of the creature, all ink."""
    print('Blender', bpy.app.version_string)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = FPS
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 4
    scene.view_settings.view_transform = 'Standard'
    atlas = bpy.data.images.new(name, ATLAS, ATLAS)
    atlas.pixels = np.tile(np.array([10 / 255, 10 / 255, 18 / 255, 1], dtype=np.float32), ATLAS * ATLAS)
    return atlas


def flesh_of(name, b, atlas):
    """The one mesh of the creature out of what was built, painted with the atlas."""
    atlas.filepath_raw = os.path.join(CACHE, 'atlas.png')
    atlas.file_format = 'PNG'
    atlas.save()
    mesh = bpy.data.meshes.new(f'{name}_flesh')
    mesh.from_pydata(b.co, [], b.faces)
    uv = mesh.uv_layers.new(name='uv')
    uv.data.foreach_set('uv', [x for face in b.uvs for pair in face for x in pair])
    colors = mesh.color_attributes.new('flesh', 'FLOAT_COLOR', 'POINT')
    colors.data.foreach_set('color', [x for ink in b.ink for x in (1 - ink, 1 - ink, 1 - ink, 1)])
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    mesh.materials.append(painted(atlas))
    mesh.validate()
    body = bpy.data.objects.new('flesh', mesh)
    bpy.context.scene.collection.objects.link(body)
    triangles = sum(len(p.vertices) - 2 for p in mesh.polygons)
    print('triangles', triangles)
    if triangles > MOST_TRIANGLES:
        raise RuntimeError(f'{triangles} triangles, more than {MOST_TRIANGLES}')
    return body


def skeleton(name, lines, face, more=None):
    """
    The bones: `root` on the ground, `body` at the hips, `face` at the middle of the face, and those of every
    tentacle; `more(bone, body)` adds what else hangs on the body.
    """
    data = bpy.data.armatures.new(f'{name}_bones')
    rig = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(rig)
    only(rig)
    bpy.ops.object.mode_set(mode='EDIT')

    def bone(name, head, tail, parent=None):
        new = data.edit_bones.new(name)
        new.head, new.tail = head, tail
        new.parent = parent
        return new

    root = bone('root', (0, 0, 0), (0, 0, 1))
    body = bone('body', (0, 0, Stand.hips), (0, 0, Stand.hips + 3), root)
    bone('face', face, face + Vector((0, 0, 1)), body)
    if more:
        more(bone, body)
    for tentacle_name, line in lines.items():
        for i in range(line.bones):
            p, q = place_on(line, line.points, i / line.bones), place_on(line, line.points, (i + 1) / line.bones)
            bone(f'{tentacle_name}.{i}', p, q, root)
    bpy.ops.object.mode_set(mode='OBJECT')
    for pose in rig.pose.bones:
        pose.rotation_mode = 'QUATERNION'
    return rig


def bind(b, body, rig):
    """Hangs the mesh on the bones by the weights it was built with."""
    for bone in rig.data.bones:
        if bone.name not in ('root', 'body', 'face'):
            body.vertex_groups.new(name=bone.name)
    for i, weights in enumerate(b.weights):
        for bone, weight in weights.items():
            body.vertex_groups[bone].add([i], weight, 'REPLACE')
    body.parent = rig
    body.modifiers.new('bones', 'ARMATURE').object = rig


def export(name, seconds):
    """Writes the scene with its clips, the longest `seconds` long, into the cache."""
    bpy.context.scene.frame_start, bpy.context.scene.frame_end = 0, seconds * FPS
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(CACHE, f'{name}.glb'),
        export_format='GLB',
        export_image_format='WEBP',
        export_image_quality=88,
        export_normals=True,
        export_tangents=False,
        export_vertex_color='MATERIAL',
        export_yup=True,
        export_animations=True,
        export_animation_mode='NLA_TRACKS',
        export_force_sampling=True,
        export_frame_step=2,
        export_optimize_animation_size=True,
        export_optimize_animation_keep_anim_armature=False,
        export_def_bones=False,
        export_skins=True,
        export_all_influences=False,
        export_cameras=False,
        export_lights=False,
        export_extras=False,
    )
