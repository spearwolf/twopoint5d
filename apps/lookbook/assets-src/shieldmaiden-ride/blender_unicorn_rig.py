"""The skeleton of the unicorn, and its weights.

A joint is (to the left, ahead, up) in metres; ahead is -Y of Blender. The bones of the hair, the tack and the
points a page needs come from the modules that build those parts: `Skeleton.add` takes them in any order.
"""
import bpy
import numpy as np
from mathutils import Vector


def at(left, ahead, up):
    return Vector((left, -ahead, up))


# name: parent, head, tail. Those of the legs are for the left, `sided` makes the right ones.
TRUNK = {
    'root': (None, at(0, 0, 0), at(0, 0.3, 0)),
    'pelvis': ('root', at(0, -0.36, 1.33), at(0, -0.66, 1.33)),
    'spine1': ('pelvis', at(0, -0.36, 1.33), at(0, -0.08, 1.28)),
    'spine2': ('spine1', at(0, -0.08, 1.28), at(0, 0.22, 1.27)),
    'spine3': ('spine2', at(0, 0.22, 1.27), at(0, 0.56, 1.33)),
    'neck1': ('spine3', at(0, 0.62, 1.36), at(0, 0.76, 1.54)),
    'neck2': ('neck1', at(0, 0.76, 1.54), at(0, 0.87, 1.71)),
    'neck3': ('neck2', at(0, 0.87, 1.71), at(0, 0.97, 1.86)),
    'neck4': ('neck3', at(0, 0.97, 1.86), at(0, 1.075, 1.975)),
    'head': ('neck4', at(0, 1.075, 1.975), at(0, 1.43, 1.70)),
    'jaw': ('head', at(0, 1.13, 1.83), at(0, 1.39, 1.625)),
    'tail1': ('pelvis', at(0, -0.74, 1.31), at(0, -0.85, 1.41)),
    'tail2': ('tail1', at(0, -0.85, 1.41), at(0, -0.95, 1.42)),
    # the point on top of the saddle; a bone that points up has the axes of the file: x left, y up, z ahead
    'seat': ('spine2', at(0, 0.14, 1.555), at(0, 0.14, 1.655)),
}
LEG = {
    'scapula_f': ('spine3', at(0.12, 0.54, 1.46), at(0.225, 0.83, 1.10)),
    'upper_f': ('scapula_f', at(0.225, 0.83, 1.10), at(0.245, 0.60, 0.92)),
    'lower_f': ('upper_f', at(0.245, 0.60, 0.92), at(0.225, 0.625, 0.545)),
    'cannon_f': ('lower_f', at(0.225, 0.625, 0.545), at(0.215, 0.62, 0.20)),
    'pastern_f': ('cannon_f', at(0.215, 0.62, 0.20), at(0.235, 0.685, 0.095)),
    'foot_f': ('pastern_f', at(0.235, 0.685, 0.095), at(0.24, 0.78, 0.02)),
    'hoof_f': ('foot_f', at(0.24, 0.70, 0.0), at(0.24, 0.70, 0.08)),
    'upper_b': ('pelvis', at(0.17, -0.55, 1.23), at(0.235, -0.385, 0.94)),
    'lower_b': ('upper_b', at(0.235, -0.385, 0.94), at(0.26, -0.745, 0.575)),
    'cannon_b': ('lower_b', at(0.26, -0.745, 0.575), at(0.27, -0.73, 0.21)),
    'pastern_b': ('cannon_b', at(0.27, -0.73, 0.21), at(0.285, -0.655, 0.10)),
    'foot_b': ('pastern_b', at(0.285, -0.655, 0.10), at(0.29, -0.56, 0.02)),
    'hoof_b': ('foot_b', at(0.29, -0.63, 0.0), at(0.29, -0.63, 0.08)),
}
EAR = ('head', at(0.075, 1.165, 2.075), at(0.085, 1.225, 2.20))
# these carry no skin
POINTS = {'root', 'seat', 'hoof_fl', 'hoof_fr', 'hoof_bl', 'hoof_br', 'reins', 'eye_l', 'eye_r', 'lid_l', 'lid_r'}


def sided(name, side):
    """upper_f and l make upper_fl."""
    return f'{name}{side}'


def bones():
    out = dict(TRUNK)
    for side, sign in (('l', 1), ('r', -1)):
        flip = lambda p: Vector((p.x * sign, p.y, p.z))
        for name, (parent, head, tail) in LEG.items():
            out[sided(name, side)] = (sided(parent, side) if parent in LEG else parent, flip(head), flip(tail))
        out[f'ear_{side}'] = (EAR[0], flip(EAR[1]), flip(EAR[2]))
    return out


def armature(spec):
    """The armature out of name: (parent, head, tail). Every bone has its x to the left, as far as it can."""
    data = bpy.data.armatures.new('skeleton')
    rig = bpy.data.objects.new('unicorn', data)
    bpy.context.scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    for name, (_, head, tail) in spec.items():
        bone = data.edit_bones.new(name)
        bone.head, bone.tail = head, tail
        way = (tail - head).normalized()
        # a bone's y runs along it; its z is up for those that lie level and ahead for those that stand
        bone.align_roll(Vector((0, 0, 1)) if abs(way.z) < 0.7 else Vector((0, -1, 0)))
    for name, (parent, _, _) in spec.items():
        if parent:
            data.edit_bones[name].parent = data.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    return rig


def groups_of(obj):
    """The weights of a mesh as (names, one row per vertex)."""
    names = [g.name for g in obj.vertex_groups]
    w = np.zeros((len(obj.data.vertices), len(names)))
    for v in obj.data.vertices:
        for g in v.groups:
            w[v.index, g.group] = g.weight
    return names, w


def four(weights):
    """The four heaviest of every row, adding up to 1."""
    fourth = np.sort(weights, axis=1)[:, -4][:, None] if weights.shape[1] > 4 else 0
    weights = np.where((weights >= fourth) & (weights > 0.004), weights, 0)
    return weights / np.maximum(weights.sum(1, keepdims=True), 1e-9)


def write_groups(obj, names, weights):
    obj.vertex_groups.clear()
    weights = four(weights)
    for i, name in enumerate(names):
        if not weights[:, i].any():
            continue
        group = obj.vertex_groups.new(name=name)
        for v in np.nonzero(weights[:, i])[0]:
            group.add([int(v)], float(weights[v, i]), 'REPLACE')


def along_neck(ahead, up, names):
    """
    The weights of the neck by the place along it alone: every bone hands over to the next one smoothly, over the whole
    depth of the neck, so that the throat folds softly when the neck goes down.
    """
    chain = ('spine3', 'neck1', 'neck2', 'neck3', 'neck4')
    joints = [np.array([-TRUNK[n][1].y, TRUNK[n][1].z]) for n in chain[1:]] + [np.array([-TRUNK['head'][1].y, TRUNK['head'][1].z])]
    # the line runs on into the trunk, along the way the neck comes out of it
    line = [joints[0] - (joints[1] - joints[0]) * 1.6, *joints]
    points, places = [], []
    for i, (a, b) in enumerate(zip(line, line[1:])):
        for t in np.linspace(0, 1, 16, endpoint=False):
            points.append(a + (b - a) * t)
            places.append(-1.6 + 1.6 * t if i == 0 else i - 1 + t)
    points, places = np.array(points), np.array(places)
    d = (ahead[:, None] - points[:, 0]) ** 2 + (up[:, None] - points[:, 1]) ** 2
    near = np.exp(-(d - d.min(1, keepdims=True)) / (2 * 0.09**2))
    s = (near * places).sum(1) / near.sum(1)
    out = np.zeros((len(ahead), len(names)))
    # the hand-over from one bone to the next is centred on their joint, the first one is the broadest
    reach = [0.95, 0.6, 0.55, 0.5]
    before = np.ones(len(ahead))
    for i, name in enumerate(chain):
        t = np.clip((s - i + reach[i]) / (2 * reach[i]), 0, 1) if i < 4 else np.zeros(len(ahead))
        after = t * t * (3 - 2 * t)
        out[:, names.index(name)] = before * (1 - after)
        before = before * after
    return out


def neighbours(mesh):
    n = len(mesh.vertices)
    edges = np.empty(len(mesh.edges) * 2, int)
    mesh.edges.foreach_get('vertices', edges)
    a, b = edges.reshape(-1, 2).T
    return np.concatenate([a, b]), np.concatenate([b, a]), n


def relax(mesh, values, times, amount):
    """Averages rows of values over the edges of a mesh, `amount` per vertex."""
    a, b, n = neighbours(mesh)
    count = np.bincount(a, minlength=n)[:, None]
    for _ in range(times):
        mean = np.stack([np.bincount(a, values[b, k], n) for k in range(values.shape[1])], 1) / np.maximum(count, 1)
        values = values + (mean - values) * amount
    return values


def bones_of(rig):
    """name: (parent, head, tail) of an armature, parents first."""
    return {b.name: (b.parent.name if b.parent else None, b.head_local.copy(), b.tail_local.copy()) for b in rig.data.bones}


def bind(obj, rig):
    obj.parent = rig
    modifier = obj.modifiers.new('rig', 'ARMATURE')
    modifier.object = rig


def heat(obj, rig, leave_out=()):
    """Weights of the body by the heat of the bones, for all but `leave_out`."""
    for bone in rig.data.bones:
        bone.use_deform = bone.name not in leave_out
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    for bone in rig.data.bones:
        bone.use_deform = True
    # parent_set adds the modifier itself
    names, weights = groups_of(obj)
    print('without weight', int((weights.sum(1) < 1e-6).sum()))
    return names, weights
