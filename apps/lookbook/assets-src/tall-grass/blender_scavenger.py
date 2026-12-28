"""The scavenger, out of raw/scavenger.glb, a rigged figure in an A-pose: thinned, and given its clips, which are worked out here
as paths of the hands and feet, two bones each. A clip that walks lasts one second for two steps; the page plays it as fast as the
ground goes by. The way of two steps in metres stands in the name after the @, 0 for a clip on the spot.

    blender -b --factory-startup --python blender_scavenger.py -- <directory>
"""

import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import stage  # noqa: E402,F401
import kit  # noqa: E402
from blender_rider import aim, reach, rotate  # noqa: E402

ANKLE = 0.15
HIPS = Vector((0, -0.09, 0.984))
FPS = 24
TRIANGLES = 26000

sin = lambda turns: math.sin(turns * math.tau)
mix = lambda a, b, t: a + (b - a) * t


def smooth(a, b, t):
    t = min(1, max(0, (t - a) / (b - a)))
    return t * t * (3 - 2 * t)


def stand(rig, *, hips=0.0, shift=0.0, sway=0.0, bow=0.0, twist=0.0, side=0.0, look=0.0, head=0.0, feet=None, hands=None, pitch=(0, 0)):
    """One moment: the hips lowered by `hips` and moved ahead by `shift`, the back bowed and turned, the ankles on `feet` and the
    wrists on `hands`, left and right, in metres of the world; ahead is -y."""
    for bone in rig.pose.bones:
        bone.matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update()
    pelvis = rig.pose.bones['Hips']
    place = HIPS + Vector((sway, -shift, -hips))
    pelvis.matrix = Matrix.Translation(place - pelvis.head) @ pelvis.matrix
    bpy.context.view_layer.update()
    rotate(rig, 'Hips', 'x', bow * 0.3)
    rotate(rig, 'Hips', 'z', -twist * 0.5)
    for name, share in (('Spine02', 0.25), ('Spine01', 0.25), ('Spine', 0.2)):
        rotate(rig, name, 'x', bow * share)
        rotate(rig, name, 'z', twist * 0.6)
        rotate(rig, name, 'y', side / 3)
    # the face stays level, whatever the back does
    rotate(rig, 'neck', 'x', -bow * 0.35 + head * 0.4)
    rotate(rig, 'Head', 'x', -bow * 0.5 + head * 0.6)
    rotate(rig, 'Head', 'z', look - twist * 1.3)
    feet = feet or ((0.13, -0.02, 0), (-0.13, 0.03, 0))
    for k, (name, hand) in enumerate((('Left', 1), ('Right', -1))):
        if hands:
            wrist = Vector(hands[k])
            reach(rig, f'{name}Arm', f'{name}ForeArm', wrist, Vector((hand * 0.7, 0.8, -0.4)))
            fore = rig.pose.bones[f'{name}ForeArm']
            aim(rig, f'{name}Hand', (fore.tail - fore.head).normalized() + Vector((0, -0.35, -0.25)))
        x, y, z = feet[k]
        reach(rig, f'{name}UpLeg', f'{name}Leg', Vector((x, y - 0.09, ANKLE + z)), Vector((hand * 0.12, -1, 0.15)))
        tip = math.radians(pitch[k])
        aim(rig, f'{name}Foot', Vector((hand * 0.12, -0.82 * math.cos(tip), -0.57 - 0.82 * math.sin(tip))))


def step(phase, length, lift, down):
    """The way of one foot, over the ground for `down` of the cycle and through the air for the rest: ahead, up, toes down."""
    phase %= 1
    if phase < down:
        t = phase / down
        return mix(length / 2, -length / 2, t), 0.11 * smooth(0.75, 1, t), mix(-14, 0, smooth(0, 0.18, t)) + 42 * smooth(0.7, 1, t)
    t = (phase - down) / (1 - down)
    return mix(-length / 2, length / 2, smooth(0, 1, t)), max(lift * math.sin(math.pi * t), 0.11 * (1 - t)), mix(42, -14, smooth(0.1, 0.9, t))


def gait(rig, p, *, length, lift, down=0.6, apart=0.12, arms, **how):
    """A moment of a walk: `length` the ground one foot covers while it stands, `arms(p)` the wrists."""
    left, right = step(p, length, lift, down), step(p + 0.5, length, lift, down)
    bob = how.pop('bob', 0.02)
    stand(
        rig,
        feet=((apart, -left[0], left[1]), (-apart, -right[0], right[1])),
        pitch=(left[2], right[2]),
        sway=0.025 * sin(p - 0.05),
        hands=arms(p),
        hips=how.pop('hips', 0.03) + bob * sin(2 * p + 0.1),
        **how,
    )


def swinging(out, ahead, high, reach_ahead):
    """Wrists that swing against the legs."""
    return lambda p: (
        (out, -(reach_ahead - ahead * sin(p + 0.25)), high + 0.06 * abs(sin(p + 0.25))),
        (-out, -(reach_ahead + ahead * sin(p + 0.25)), high + 0.06 * abs(sin(p + 0.25))),
    )


def parting(p):
    """Bent low, the hands before the face, which part the blades in turn."""
    left, right = 0.5 + 0.5 * sin(p + 0.2), 0.5 + 0.5 * sin(p + 0.7)
    return (
        (mix(0.14, 0.36, left), -mix(0.62, 0.42, left), mix(0.74, 0.62, left)),
        (-mix(0.14, 0.36, right), -mix(0.62, 0.42, right), mix(0.74, 0.62, right)),
    )


def throw(p):
    """The right wrist: back behind the head, over it and down before the body."""
    path = ((0.0, (-0.3, -0.1, 0.92)), (0.32, (-0.42, 0.34, 1.52)), (0.5, (-0.34, 0.0, 1.86)), (0.6, (-0.24, -0.5, 1.6)), (0.78, (-0.05, -0.46, 1.0)), (1.0, (-0.3, -0.1, 0.92)))
    for (a, start), (b, end) in zip(path, path[1:]):
        if p <= b:
            return Vector(start).lerp(Vector(end), smooth(a, b, p))
    return Vector(path[-1][1])


GRIP = ((0.19, -0.56, 1.0), (-0.19, -0.56, 1.0))
HANGING = ((0.3, -0.1, 0.9), (-0.3, -0.1, 0.9))

# name, metres of two steps, frames, the pose at 0 to 1 of the clip, whether its end is its beginning
CLIPS = (
    ('idle', 0, 48, lambda rig, p: stand(rig, hips=0.02 + 0.006 * sin(p), bow=5 + 1.2 * sin(p), look=9 * sin(p + 0.2), hands=HANGING), True),
    ('walk', 1.5, 16, lambda rig, p: gait(rig, p, length=0.8, lift=0.12, arms=swinging(0.29, 0.2, 0.92, 0.12), bow=9, twist=6 * sin(p + 0.25), head=-3), True),
    ('run', 2.7, 14, lambda rig, p: gait(rig, p, length=0.95, lift=0.34, down=0.36, arms=swinging(0.26, 0.3, 1.08, 0.2), bow=26, twist=13 * sin(p + 0.25), bob=0.045, hips=0.09), True),
    ('crouch', 0, 48, lambda rig, p: stand(rig, hips=0.42 + 0.006 * sin(p), shift=-0.06, bow=52 + 1.5 * sin(p), look=16 * sin(p), head=-8, feet=((0.17, -0.24, 0), (-0.17, 0.22, 0.07)), pitch=(0, 26), hands=((0.24, -0.5, 0.62), (-0.26, -0.42, 0.55))), True),
    ('creep', 1.05, 20, lambda rig, p: gait(rig, p, length=0.62, lift=0.09, down=0.62, apart=0.16, arms=parting, bow=56, twist=7 * sin(p + 0.25), head=-10, bob=0.012, hips=0.4, shift=-0.05), True),
    ('push', 1.2, 18, lambda rig, p: gait(rig, p, length=0.68, lift=0.1, arms=lambda p: GRIP, bow=24, twist=3 * sin(p + 0.25), head=-4, hips=0.07, shift=-0.12), True),
    ('throw', 0, 20, lambda rig, p: stand(rig, hips=0.05, shift=0.1 * smooth(0.35, 0.6, p) * smooth(1, 0.75, p) - 0.06, bow=mix(-8, 20, smooth(0.35, 0.62, p)) * smooth(1, 0.8, p) + 5, twist=mix(-26, 22, smooth(0.32, 0.6, p)) * smooth(0, 0.2, p) * smooth(1, 0.8, p), feet=((0.14, -0.3, 0), (-0.15, 0.22, 0.05)), pitch=(0, 20), hands=((0.32, -0.42, 1.25), throw(p))), False),
    ('down', 0, 18, lambda rig, p: stand(rig, hips=0.72 * smooth(0, 0.7, p), shift=0.35 * smooth(0, 0.7, p), bow=72 * smooth(0, 0.7, p), side=18 * smooth(0, 0.6, p), head=20 * smooth(0.2, 0.8, p), feet=((0.16, 0.1 + 0.5 * smooth(0.1, 0.7, p), 0.02), (-0.16, 0.2 + 0.45 * smooth(0.1, 0.7, p), 0.02)), pitch=(50 * smooth(0, 0.6, p), 50 * smooth(0, 0.6, p)), hands=((0.3, -0.75, mix(1.0, 0.12, smooth(0, 0.7, p))), (-0.34, -0.6, mix(1.0, 0.1, smooth(0, 0.7, p))))), False),
)  # fmt: skip


def build():
    new = kit.load('scavenger')
    rig = next(o for o in new if o.type == 'ARMATURE')
    body = next(o for o in new if o.type == 'MESH' and o.parent == rig)
    for o in new:
        if o not in (rig, body):
            bpy.data.objects.remove(o)
    picture = kit.picture_of(body)
    kit.thin(body, TRIANGLES)
    body.name = body.data.name = 'scavenger'
    body.data.materials.clear()
    body.data.materials.append(kit.material('scavenger', picture, 2048))
    for bone in rig.pose.bones:
        bone.rotation_mode = 'QUATERNION'
    bpy.context.scene.render.fps = FPS
    rig.animation_data_create()
    for name, metres, frames, pose, round_trip in CLIPS:
        action = bpy.data.actions.new(f'{name}@{metres}')
        action.use_fake_user = True
        rig.animation_data.action = action
        # half as many keys as frames: they are curves
        for frame in range(0, frames + 1, 2):
            p = frame / frames
            pose(rig, p % 1 if round_trip else p)
            for bone in rig.pose.bones:
                bone.keyframe_insert('rotation_quaternion', frame=frame)
                if bone.name == 'Hips':
                    bone.keyframe_insert('location', frame=frame)
        rig.animation_data.action = None
    return rig, body


if __name__ == '__main__' and '--' in sys.argv:
    kit.fresh()
    build()
    kit.export(os.path.join(sys.argv[sys.argv.index('--') + 1], 'scavenger.glb'), animations=True)
