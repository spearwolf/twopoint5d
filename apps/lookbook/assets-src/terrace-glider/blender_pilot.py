"""Runs inside Blender: brings the pilot of `raw/pilot.glb`, rigged and moved by the generator, into the shape the demo
loads, and adds the pose the generator has none for: prone under the wing, both hands on the bar.

    blender -b --factory-startup --python blender_pilot.py -- <out> <raw>

Writes `<out>/pilot.glb` with the clips `idle`, `run`, `fall`, `land` and `fly`.
"""

import math
import os
import sys

import bpy
from mathutils import Quaternion, Vector

REQUIRED = (5, 3)
if bpy.app.version[:2] != REQUIRED:
    sys.exit(f'Blender {REQUIRED} expected, this is {bpy.app.version_string}')

OUT, RAW = sys.argv[sys.argv.index('--') + 1:][:2]
# where the bar is for a pilot who lies under the wing, from the feet: aside, before the chest, up along the body
GRIP = Vector((0.36, -0.3, 1.93))


def load():
    """The rig with its body and the clip `run`, and `idle`, which came with a rig of its own."""
    bpy.ops.wm.read_homefile(use_empty=True, use_factory_startup=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(RAW, 'pilot-idle.glb'))
    (idle,) = bpy.data.actions  # one clip, of one rig
    idle.name = 'idle'
    for other in list(bpy.data.objects):
        bpy.data.objects.remove(other)
    bpy.ops.import_scene.gltf(filepath=os.path.join(RAW, 'pilot.glb'))
    next(a for a in bpy.data.actions if a.name != 'idle').name = 'run'
    for action in bpy.data.actions:
        action.use_fake_user = True
    rig = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    body = next(o for o in bpy.data.objects if o.type == 'MESH' and o.parent == rig)
    for other in [o for o in bpy.data.objects if o not in (rig, body)]:
        bpy.data.objects.remove(other)
    return rig, body


class Pose:
    """A pose of the figure, as a clip of its own: bones are turned about the axes of the figure, whatever theirs are."""

    def __init__(self, rig, name):
        self.rig, self.name, self.held = rig, name, []
        rig.animation_data.action = None
        for track in list(rig.animation_data.nla_tracks):
            rig.animation_data.nla_tracks.remove(track)
        bpy.context.view_layer.objects.active = rig
        bpy.ops.object.mode_set(mode='POSE')
        for bone in rig.pose.bones:
            bone.matrix_basis.identity()
        self.into = rig.matrix_world.inverted().to_quaternion()

    def bend(self, name, axis, degrees):
        bone = self.rig.pose.bones[name]
        rest = bone.bone.matrix_local.to_quaternion()
        turn = Quaternion(self.into @ Vector(axis), math.radians(degrees))
        bone.rotation_mode = 'QUATERNION'
        bone.rotation_quaternion = bone.rotation_quaternion @ (rest.inverted() @ turn @ rest)

    def reach(self, name, goal):
        """The end of a limb goes to a place, by inverse kinematics."""
        hold = bpy.data.objects.new('hold', None)
        bpy.context.collection.objects.link(hold)
        hold.location = goal
        ik = self.rig.pose.bones[name].constraints.new('IK')
        ik.target, ik.chain_count = hold, 2
        self.held.append(hold)

    def lower(self, metres):
        hips = self.rig.pose.bones['Hips']
        rest = hips.bone.matrix_local.to_quaternion()
        hips.location = rest.inverted() @ (self.into @ Vector((0, 0, -metres)))

    def bake(self):
        bpy.context.view_layer.update()
        bpy.ops.pose.select_all(action='SELECT')
        bpy.ops.nla.bake(frame_start=1, frame_end=2, only_selected=False, visual_keying=True, clear_constraints=True,
                         use_current_action=False, bake_types={'POSE'})
        action = self.rig.animation_data.action
        action.name, action.use_fake_user = self.name, True
        bpy.ops.object.mode_set(mode='OBJECT')
        for hold in self.held:
            bpy.data.objects.remove(hold)


ASIDE, AHEAD = (1, 0, 0), (0, 1, 0)


def fly(rig):
    """Prone: the hands on the bar, the head up to look ahead, the feet stretched."""
    pose = Pose(rig, 'fly')
    pose.bend('neck', ASIDE, -28)
    pose.bend('Head', ASIDE, -36)
    pose.bend('Spine02', ASIDE, -8)
    for name, side in (('Left', 1), ('Right', -1)):
        pose.reach(f'{name}ForeArm', Vector((GRIP.x * side, GRIP.y, GRIP.z)))
        pose.bend(f'{name}UpLeg', AHEAD, -4 * side)
        pose.bend(f'{name}Leg', ASIDE, 8)
        pose.bend(f'{name}Foot', ASIDE, 46)
    pose.bake()


def fall(rig):
    """Out of the wing: arms thrown out and up, the legs drawn in."""
    pose = Pose(rig, 'fall')
    pose.bend('Spine', ASIDE, 12)
    pose.bend('neck', ASIDE, 14)
    for name, side, leg in (('Left', 1, 0), ('Right', -1, 1)):
        pose.bend(f'{name}Arm', AHEAD, -62 * side)
        pose.bend(f'{name}ForeArm', AHEAD, -24 * side)
        pose.bend(f'{name}UpLeg', ASIDE, -58 - 24 * leg)
        pose.bend(f'{name}Leg', ASIDE, 78 + 16 * leg)
        pose.bend(f'{name}Foot', ASIDE, 26)
    pose.bake()


def land(rig):
    """The impact: down on one knee, one fist on the ground, the other arm thrown back."""
    pose = Pose(rig, 'land')
    pose.lower(0.56)
    pose.bend('Hips', ASIDE, 24)
    pose.bend('Spine', ASIDE, 22)
    pose.bend('neck', ASIDE, -18)
    pose.bend('Head', ASIDE, -16)
    pose.bend('LeftUpLeg', ASIDE, -122)
    pose.bend('LeftLeg', ASIDE, 118)
    pose.bend('LeftFoot', ASIDE, -20)
    pose.bend('RightUpLeg', ASIDE, -34)
    pose.bend('RightUpLeg', AHEAD, 18)
    pose.bend('RightLeg', ASIDE, 118)
    pose.bend('RightFoot', ASIDE, 10)
    pose.reach('RightForeArm', Vector((-0.34, -0.5, 0.16)))
    pose.bend('LeftArm', AHEAD, -46)
    pose.bend('LeftArm', ASIDE, 40)
    pose.bake()


def export(rig, body):
    for material in body.data.materials:
        for node in material.node_tree.nodes:
            if node.type == 'TEX_IMAGE' and node.image:
                node.image.scale(1024, 1024)
                node.image.pack()
    bpy.ops.object.select_all(action='DESELECT')
    rig.select_set(True)
    body.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT, 'pilot.glb'), export_format='GLB', use_selection=True, export_yup=True,
        export_image_format='WEBP', export_image_quality=84, export_animations=True, export_animation_mode='ACTIONS',
        export_force_sampling=True, export_optimize_animation_size=True, export_frame_step=2, export_cameras=False,
        export_lights=False, export_extras=False)


rig, body = load()
for pose in (fly, fall, land):
    pose(rig)
# a clip is exported for a rig it was assigned to; `idle` came with another one
idle = bpy.data.actions['idle']
idle.slots[0].name_display = bpy.data.actions['run'].slots[0].name_display
rig.animation_data.action = idle
rig.animation_data.action_slot = idle.slots[0]
export(rig, body)
