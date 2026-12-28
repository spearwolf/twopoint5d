"""The courier, out of raw/rider.glb, a rigged figure in a T-pose: the hands closed, seated on the bike in five poses that the
page blends, the hair weighted for the wind.

    blender -b --factory-startup --python blender_rider.py -- <directory>
"""

import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit  # noqa: E402

# the places of the bike, in Blender's axes: ahead is -y, the left of the rider +x
SEAT = Vector((0, 0.35, 1.09))
GRIP = Vector((0.415, -0.265, 1.275))
PEG = Vector((0.31, 0.3, 0.43))

AXIS = {'x': Vector((1, 0, 0)), 'y': Vector((0, 1, 0)), 'z': Vector((0, 0, 1))}


def rotate(rig, name, axis, degrees):
    """Turns a bone about its head, about an axis of the world."""
    bone = rig.pose.bones[name]
    head = bone.head.copy()
    turn = Matrix.Translation(head) @ Matrix.Rotation(math.radians(degrees), 4, AXIS[axis]) @ Matrix.Translation(-head)
    bone.matrix = turn @ bone.matrix
    bpy.context.view_layer.update()


def aim(rig, name, direction):
    """Swings a bone the shortest way until it points along `direction`."""
    bone = rig.pose.bones[name]
    swing = (bone.tail - bone.head).normalized().rotation_difference(direction.normalized())
    head = bone.head.copy()
    bone.matrix = Matrix.Translation(head) @ swing.to_matrix().to_4x4() @ Matrix.Translation(-head) @ bone.matrix
    bpy.context.view_layer.update()


def reach(rig, upper, lower, end, pole):
    """Two bones to a point: the elbow or the knee gives way towards `pole`."""
    a = rig.pose.bones[upper].head.copy()
    long = rig.data.bones[upper].length
    # the way from the lower bone's head to the joint of the hand or the foot
    child = rig.data.bones[lower].children[0]
    fore = (child.head_local - rig.data.bones[lower].head_local).length
    way = end - a
    d = min(way.length, (long + fore) * 0.995)
    along = way.normalized()
    cos = (long * long + d * d - fore * fore) / (2 * long * d)
    out = (pole - along * pole.dot(along)).normalized()
    joint = a + along * (long * cos) + out * (long * math.sqrt(max(0, 1 - cos * cos)))
    aim(rig, upper, joint - a)
    aim(rig, lower, a + along * d - rig.pose.bones[lower].head)


def seat(rig, *, shift=0.0, back=0.0, rise=0.0, bow=62, side=0, twist=0, look=0, tilt=0, knee=(0, 0), elbow=0.0):
    """One way to sit: the hips moved, the back bowed and leant to a side, the hands on the grips, the boots on the pegs."""
    for bone in rig.pose.bones:
        bone.matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update()
    hips = rig.pose.bones['Hips']
    place = SEAT + Vector((shift, back, rise))
    hips.matrix = Matrix.Translation(place - hips.head) @ hips.matrix
    bpy.context.view_layer.update()
    rotate(rig, 'Hips', 'x', bow * 0.42)
    rotate(rig, 'Hips', 'y', side * 0.45)
    for name, share in (('Spine02', 0.2), ('Spine01', 0.22), ('Spine', 0.16)):
        rotate(rig, name, 'x', bow * share)
        rotate(rig, name, 'y', side * 0.2)
        rotate(rig, name, 'z', twist / 3)
    # the head comes up again, and looks where the bike goes
    rotate(rig, 'neck', 'x', -bow * 0.35)
    rotate(rig, 'Head', 'x', -bow * 0.38 + tilt)
    rotate(rig, 'Head', 'z', look)
    rotate(rig, 'Head', 'y', -side * 0.5)
    for k, (name, sign) in enumerate((('Left', 1), ('Right', -1))):
        mirror = lambda v: Vector((v.x * sign, v.y, v.z))
        rotate(rig, f'{name}Shoulder', 'z', sign * -14)
        wrist = mirror(GRIP) + Vector((0, 0.085, 0.035))
        reach(rig, f'{name}Arm', f'{name}ForeArm', wrist, Vector((sign * (0.9 + elbow), 0.25, 0.25 + elbow * 0.5)))
        aim(rig, f'{name}Hand', Vector((sign * 0.12, -1, -0.22)))
        reach(rig, f'{name}UpLeg', f'{name}Leg', mirror(PEG), Vector((sign * (0.35 + knee[k]), -1, 0.35)))
        aim(rig, f'{name}Foot', Vector((sign * 0.12, -0.62, -0.52)))


POSES = {
    'ride': dict(),
    'left': dict(shift=0.07, side=9, twist=5, look=16, knee=(1.0, -0.15), elbow=0.2, bow=66),
    'right': dict(shift=-0.07, side=-9, twist=-5, look=-16, knee=(-0.15, 1.0), elbow=0.2, bow=66),
    'tuck': dict(back=0.05, rise=-0.01, bow=80, tilt=-4, elbow=-0.35),
    'air': dict(back=0.05, rise=0.16, bow=62, knee=(0.25, 0.25), elbow=0.4, tilt=6),
}


def close_hands(obj):
    """Rolls the fingers of the T-pose, which reach out flat, around a grip that lies under the knuckles."""
    at = kit.points(obj)
    knuckle, radius = 0.715, 0.034
    for sign in (-1, 1):
        x = at[:, 0] * sign
        fingers = x > knuckle
        level = 1.383 if sign > 0 else 1.392
        out = x[fingers] - knuckle
        lift = at[fingers, 2] - level + radius
        angle = np.minimum(out / radius, math.radians(230)) * 0.8
        at[fingers, 0] = sign * (knuckle + np.sin(angle) * lift)
        at[fingers, 2] = level - radius + np.cos(angle) * lift
    obj.data.vertices.foreach_set('co', at.ravel())
    obj.data.update()


def weigh_hair(obj, rig):
    """Red of the vertex colours: how far a strand flies, 0 at the scalp to 1 at the tips."""
    at = kit.points(obj)
    groups = {g.index: g.name for g in obj.vertex_groups}
    of_head = np.array([sum(g.weight for g in v.groups if groups[g.group] in ('Head', 'head_end', 'headfront')) for v in obj.data.vertices])
    middle = np.array((-0.005, 0.0, 1.585))
    away = np.linalg.norm((at - middle) / (1.0, 1.1, 1.15), axis=1)
    # the face looks along -y and stays as it is
    face = np.clip((-(at[:, 1]) - 0.06) / 0.05, 0, 1) * (np.abs(at[:, 0]) < 0.085) * (at[:, 2] < 1.63)
    loose = np.clip((away - 0.105) / 0.13, 0, 1) * of_head * (1 - face) * (at[:, 2] > 1.44)
    paint = obj.data.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
    rgba = np.zeros((len(at), 4))
    rgba[:, 0] = loose
    rgba[:, 3] = 1
    paint.data.foreach_set('color', rgba.ravel())
    obj.data.color_attributes.active_color = paint


def build():
    new = kit.load('rider')
    rig = next(o for o in new if o.type == 'ARMATURE')
    body = next(o for o in new if o.type == 'MESH' and o.parent == rig)
    for o in new:
        if o not in (rig, body):
            bpy.data.objects.remove(o)
    picture = kit.picture_of(body)
    kit.thin(body, 30000)
    close_hands(body)
    weigh_hair(body, rig)
    body.name = body.data.name = 'rider'
    body.data.materials.clear()
    body.data.materials.append(kit.material('courier', picture, 2048))
    for name, how in POSES.items():
        seat(rig, **how)
        action = bpy.data.actions.new(name)
        rig.animation_data_create().action = action
        for frame in (1, 2):
            for bone in rig.pose.bones:
                bone.rotation_mode = 'QUATERNION'
                bone.keyframe_insert('rotation_quaternion', frame=frame)
                if bone.name == 'Hips':
                    bone.keyframe_insert('location', frame=frame)
        action.use_fake_user = True
        rig.animation_data.action = None
    return rig, body


if __name__ == '__main__' and '--' in sys.argv:
    kit.fresh()
    build()
    kit.export(os.path.join(sys.argv[sys.argv.index('--') + 1], 'rider.glb'), animations=True)
