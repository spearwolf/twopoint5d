"""Runs inside Blender: teaches the four figures of long-shadows to walk and exports each as a `.glb` with its bones,
its texture and its clips.

    blender -b --factory-startup --python blender_figures.py -- <dir>

Reads `<dir>/<name>.glb`, rigged, and `<dir>/<name>.webp`, the texture that takes the place of the one inside; writes
`<dir>/out/<name>.glb`. The survivor has the clips `stand`, `walk` and `run`, the three dead have `shamble`.

A clip is one turn of its gait, sampled at a whole number of poses, the last leading back to the first. The page takes the
poses out one by one and shows each as it is, as an animator who draws on twos would. The extras of a clip's figure
hold `<clip>_stride`, the metres one turn carries it.

Units are metres, a figure faces -y here and +z in the glTF, its feet are on z = 0 in every pose.
"""

import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

REQUIRED = (5, 3)
if bpy.app.version[:2] != REQUIRED:
    sys.exit(f'Blender {REQUIRED} expected, this is {bpy.app.version_string}')

OUT = sys.argv[sys.argv.index('--') + 1]
FIGURES = {'survivor': 11000, 'suit': 5200, 'dress': 5200, 'hood': 5200}  # triangles
X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))


def bump(p, middle, width):
    """A soft hill around `middle` on the circle of one turn."""
    d = (p - middle + 0.5) % 1 - 0.5
    return math.exp(-((d / width) ** 2))


def wave(p, at=0.0):
    return math.cos(math.tau * (p - at))


class Poser:
    """Turns the bones of a figure about the axes of the world, a parent before its children."""

    def __init__(self, rig):
        self.rig = rig
        self.reset()

    def reset(self):
        for bone in self.rig.pose.bones:
            bone.rotation_mode = 'QUATERNION'
            bone.matrix_basis = Matrix()
        bpy.context.view_layer.update()

    def turn(self, name, axis, degrees):
        bone = self.rig.pose.bones[name]
        head = bone.matrix.translation.copy()
        turn = Matrix.Translation(head) @ Matrix.Rotation(math.radians(degrees), 4, axis) @ Matrix.Translation(-head)
        bone.matrix = turn @ bone.matrix
        bpy.context.view_layer.update()

    def move(self, offset):
        bone = self.rig.pose.bones['Hips']
        bone.matrix = Matrix.Translation(offset) @ bone.matrix
        bpy.context.view_layer.update()

    def at(self, name):
        return self.rig.pose.bones[name].head.copy()


def leg(poser, side, hip, knee, sole, splay=0.0):
    """Swings a leg: `hip` forward, `knee` bent, and the sole at `sole` degrees to the ground, heel up."""
    poser.turn(f'{side}UpLeg', X, -hip)
    if splay:
        poser.turn(f'{side}UpLeg', Z, splay)
    poser.turn(f'{side}Leg', X, knee)
    poser.turn(f'{side}Foot', X, sole - knee + hip)


def hand(poser, side, sign, bend):
    """The arms of the model are held out with open hands: the palm turns to the thigh, the fingers hang."""
    poser.turn(f'{side}ForeArm', X, bend)
    poser.turn(f'{side}ForeArm', Y, 14 * sign)
    poser.turn(f'{side}Hand', X, 34)
    poser.turn(f'{side}Hand', Z, -55 * sign)


def survivor_walk(poser, p):
    lean = 7
    poser.turn('Hips', Z, 6 * wave(p))
    poser.turn('Spine02', X, lean)
    poser.turn('Spine01', Z, -9 * wave(p))
    poser.turn('Spine', X, 4 + 1.5 * wave(2 * p, 0.2))
    poser.turn('Head', X, -4)
    for side, q, sign in (('Left', p, 1), ('Right', p + 0.5, -1)):
        q %= 1
        leg(poser, side, 25 * wave(q, 0.98) + 4, 7 + 11 * bump(q, 0.14, 0.09) + 56 * bump(q, 0.72, 0.13),
            -17 * bump(q, 0.98, 0.06) + 42 * bump(q, 0.6, 0.09) + 14 * bump(q, 0.78, 0.09))
        poser.turn(f'{side}Arm', Y, 18 * sign)
        poser.turn(f'{side}Arm', X, 21 * wave(q, 0.02) - 3)
        hand(poser, side, sign, -2 + 9 * wave(q, 0.05))


def survivor_run(poser, p):
    poser.turn('Hips', Z, 9 * wave(p))
    poser.turn('Spine02', X, 15)
    poser.turn('Spine01', Z, -16 * wave(p))
    poser.turn('Spine', X, 6)
    poser.turn('Head', X, -13)
    for side, q, sign in (('Left', p, 1), ('Right', p + 0.5, -1)):
        q %= 1
        leg(poser, side, 40 * wave(q, 0.93) + 12, 14 + 18 * bump(q, 0.1, 0.09) + 92 * bump(q, 0.62, 0.17),
            -8 * bump(q, 0.98, 0.06) + 52 * bump(q, 0.38, 0.09) + 40 * bump(q, 0.55, 0.12))
        poser.turn(f'{side}Arm', Y, 10 * sign)
        poser.turn(f'{side}Arm', X, 44 * wave(q, 0.0) - 4)
        hand(poser, side, sign, -62 + 16 * wave(q, 0.05))


def survivor_stand(poser, p):
    breath = wave(p)
    poser.turn('Hips', Y, 2.5)
    poser.turn('Spine02', X, 5 + 0.8 * breath)
    poser.turn('Spine', X, 4 + 1.2 * breath)
    poser.turn('Spine01', Y, -3)
    poser.turn('Head', Z, 38 * math.sin(math.tau * p))
    leg(poser, 'Left', 4, 6, 0, 6)
    leg(poser, 'Right', -2, 3, 0, -10)
    for side, sign in (('Left', 1), ('Right', -1)):
        poser.turn(f'{side}Arm', Y, 20 * sign)
        poser.turn(f'{side}Arm', X, 5 - breath)
        hand(poser, side, sign, 8)


def shamble(poser, p, *, hunch, lame, tilt, reach, loll):
    """One leg walks and drags the other: the trunk falls onto the good one and is hauled back up."""
    good, bad = ('Right', 'Left') if lame > 0 else ('Left', 'Right')
    side = 1 if lame > 0 else -1
    fall = wave(p, 0.2)
    poser.turn('Hips', Z, 9 * wave(p) * side)
    poser.turn('Hips', Y, 5 * fall * side)
    poser.turn('Spine02', X, hunch * 0.45 + 3 * wave(2 * p, 0.1))
    poser.turn('Spine01', Y, (tilt + 7 * fall) * side)
    poser.turn('Spine01', Z, -8 * wave(p) * side)
    poser.turn('Spine', X, hunch * 0.55)
    poser.turn('neck', X, 6)
    poser.turn('Head', Y, (loll + 9 * wave(p, 0.35)) * -side)
    poser.turn('Head', X, 8 + 7 * wave(p, 0.55))
    q = p % 1
    leg(poser, good, 19 * wave(q, 0.0) + 7, 13 + 10 * bump(q, 0.16, 0.1) + 40 * bump(q, 0.75, 0.13),
        24 * bump(q, 0.6, 0.1) + 8 * bump(q, 0.78, 0.09))
    q = (p + 0.5) % 1
    leg(poser, bad, 11 * wave(q, 0.05) - 3, 9 + 11 * bump(q, 0.72, 0.16), 30 * bump(q, 0.66, 0.16), 24 * side)
    for name, sign, forward in (('Left', 1, reach[0]), ('Right', -1, reach[1])):
        poser.turn(f'{name}Arm', Y, (15 if forward < 40 else 6) * sign)
        poser.turn(f'{name}Arm', X, -forward - 9 * wave(p, 0.1 if sign > 0 else 0.55))
        poser.turn(f'{name}ForeArm', X, -8 - forward * 0.22 - 6 * wave(p, 0.3))
        poser.turn(f'{name}Hand', X, 22 if forward > 40 else 6)


CLIPS = {
    'survivor': {'stand': (survivor_stand, 16), 'walk': (survivor_walk, 16), 'run': (survivor_run, 12)},
    'suit': {'shamble': (lambda s, p: shamble(s, p, hunch=20, lame=1, tilt=9, reach=(62, 14), loll=22), 10)},
    'dress': {'shamble': (lambda s, p: shamble(s, p, hunch=30, lame=-1, tilt=5, reach=(26, 34), loll=12), 10)},
    'hood': {'shamble': (lambda s, p: shamble(s, p, hunch=36, lame=1, tilt=12, reach=(20, 48), loll=8), 10)},
}


def lowest(obj):
    shown = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh = shown.to_mesh()
    z = min((obj.matrix_world @ v.co).z for v in mesh.vertices)
    shown.to_mesh_clear()
    return z


def animate(rig, obj, name, pose, count):
    action = bpy.data.actions.new(name)
    rig.animation_data_create().action = action
    poser = Poser(rig)
    feet = {'LeftFoot': [], 'RightFoot': []}
    for i in range(count + 1):
        poser.reset()
        pose(poser, i / count)
        poser.move(Vector((0, 0, -lowest(obj))))
        for foot, track in feet.items():
            track.append(poser.at(foot).y)
        for bone in rig.pose.bones:
            bone.keyframe_insert('rotation_quaternion', frame=i)
        rig.pose.bones['Hips'].keyframe_insert('location', frame=i)
    # what stands on the ground runs back under the figure: twice the way of a foot from strike to lift
    rig[f'{name}_stride'] = round(sum(max(t) - min(t) for t in feet.values()), 3)
    track = rig.animation_data.nla_tracks.new()
    track.name = name
    track.strips.new(name, 0, action)
    rig.animation_data.action = None
    poser.reset()


def figure(name):
    bpy.data.batch_remove([*bpy.data.objects, *bpy.data.meshes, *bpy.data.materials, *bpy.data.images, *bpy.data.actions, *bpy.data.armatures])
    bpy.ops.import_scene.gltf(filepath=os.path.join(OUT, f'{name}.glb'))
    rig = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    obj = next(o for o in bpy.data.objects if o.type == 'MESH' and o.parent is rig)
    for other in [o for o in bpy.data.objects if o not in (rig, obj)]:
        bpy.data.objects.remove(other)
    if rig.animation_data:
        rig.animation_data_clear()
    rig.name = name
    obj.name = obj.data.name = f'{name}_body'
    bpy.context.view_layer.objects.active = obj
    count = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    if count > FIGURES[name]:
        thin = obj.modifiers.new('thin', 'DECIMATE')
        thin.ratio = FIGURES[name] / count
        while obj.modifiers.find('thin') > 0:
            bpy.ops.object.modifier_move_up(modifier='thin')
        bpy.ops.object.modifier_apply(modifier='thin')
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes = material.node_tree
    shader = next(n for n in nodes.nodes if n.type == 'BSDF_PRINCIPLED')
    picture = nodes.nodes.new('ShaderNodeTexImage')
    picture.image = bpy.data.images.load(os.path.join(OUT, f'{name}.webp'))
    nodes.links.new(picture.outputs['Color'], shader.inputs['Base Color'])
    shader.inputs['Roughness'].default_value = 1
    obj.data.materials.clear()
    obj.data.materials.append(material)
    bpy.context.scene.render.fps = 24
    for clip, (pose, poses) in CLIPS[name].items():
        animate(rig, obj, clip, pose, poses)
    os.makedirs(os.path.join(OUT, 'out'), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT, 'out', f'{name}.glb'), export_format='GLB', export_yup=True,
        export_image_format='AUTO', export_animations=True, export_animation_mode='NLA_TRACKS',
        export_extras=True, export_tangents=False, export_vertex_color='NONE', export_optimize_animation_size=True)
    strides = {k: v for k, v in rig.items() if k.endswith('_stride')}
    print(name, count, 'triangles', strides)


for each in [n for n in FIGURES if os.path.exists(os.path.join(OUT, f'{n}.glb'))]:
    figure(each)
