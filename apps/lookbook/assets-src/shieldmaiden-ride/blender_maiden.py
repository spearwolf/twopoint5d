"""The rider of shieldmaiden-ride. Run by maiden.mjs as
    blender -b --factory-startup --python blender_maiden.py -- <cache>
with the painted textures in <cache>; writes <cache>/maiden.glb. The parts are in blender_maiden_body.py (armour, legs),
blender_maiden_head.py (face, hair), blender_maiden_gear.py (what she wears and carries) and blender_maiden_moves.py
(poses and clips). maiden.mjs describes the file."""
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import blender_maiden_body as body
import blender_maiden_gear as gear
import blender_maiden_head as head
import blender_maiden_moves as moves
from blender_maiden_kit import *

CACHE = sys.argv[sys.argv.index('--') + 1]
if bpy.app.version[:2] != (5, 3):
    print(f'built with Blender 5.3, this is {bpy.app.version_string}')


def material(name, picture, sided=False):
    m = bpy.data.materials.new(name)
    tree = m.node_tree
    shader = next(n for n in tree.nodes if n.type == 'BSDF_PRINCIPLED')
    shader.inputs['Roughness'].default_value = 0.9
    shader.inputs['Metallic'].default_value = 0
    t = tree.nodes.new('ShaderNodeTexImage')
    t.image = picture
    tree.links.new(t.outputs['Color'], shader.inputs['Base Color'])
    m.use_backface_culling = not sided
    return m


def picture(name):
    return bpy.data.images.load(os.path.join(CACHE, f'{name}.png'))


def emblem():
    """What is engraved on the armour: the ornament of the breastplate, and beaded rims by where a place is."""
    image = picture('plate')
    w, h = image.size
    px = np.empty(w * h * 4, np.float32)
    image.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)[:, :, 0]
    bpy.data.images.remove(image)
    dark, bright = body.hexed('#a8661c'), body.hexed('#ffe79c')

    def ornament(place, kind, legs, out):
        x, y, z = place.T
        gold = kind == body.GOLD
        # the plate ahead: 0.13 of the raw model wide, its middle 0.19 up
        i = gold & ~legs & (y < -0.03) & (np.abs(x) < 0.058) & (z > 0.135) & (z < 0.245)
        u, v = (x[i] / 0.116 + 0.5) * (w - 1), ((z[i] - 0.133) / 0.116) * (h - 1)
        a = px[np.clip(v, 0, h - 1).astype(int), np.clip(u, 0, w - 1).astype(int)][:, None]
        out[i] = np.where(a > 0.5, out[i] * (1 - (a - 0.5) * 2 * 0.8) + bright * (a - 0.5) * 2 * 0.8, out[i] * (a * 2) + dark * (1 - a * 2))

        def rim(mask, t, places, width):
            """Raised bands across a plate: a light line between two dark ones."""
            for c in places:
                d = np.abs(t - c) / width
                k = mask & (d < 1.6)
                s = smooth(0.75, 0.5, d[k])[:, None]
                e = (smooth(0.7, 0.95, d[k]) * smooth(1.6, 1.3, d[k]))[:, None]
                out[k] = out[k] * (1 - s * 0.75) + bright * s * 0.75
                out[k] = out[k] * (1 - e * 0.8) + dark * e * 0.8
        e, r = np.array([0.17, 0.002, 0.135]), np.array([0.2275, -0.022, 0.084])
        t = ((place * [0, 1, 1] + np.abs(place) * [1, 0, 0]) - e) @ (r - e) / ((r - e) @ (r - e))
        rim(gold & ~legs & (np.abs(x) > 0.165), t, (0.55, 0.93), 0.035)
        k, a = body.LEG_RAW[1], body.LEG_RAW[2]
        t = ((place * [0, 1, 1] + np.abs(place) * [1, 0, 0]) - k) @ (a - k) / ((a - k) @ (a - k))
        rim(gold & legs, t, (0.24, 0.86), 0.021)
        return out

    return ornament


def smooth_joint(shape, names, low, high):
    """Weights that go from one bone to the next between two heights."""
    s = smooth(low, high, shape.co[:, 2])
    shape.weights = [{names[0]: 1 - float(v), names[1]: float(v)} for v in s]
    return shape


def skeleton(chains, hand_bones):
    """The bones: {name: (4x4 at rest, length, parent)}. Attachments look along +Z with +Y up in the file."""
    bones = {}

    def bone(name, a, b, parent, front=(0, -1, 0)):
        a, b = np.asarray(a, float), np.asarray(b, float)
        y = unit(b - a)
        f = np.asarray(front, float)
        if abs(y @ unit(f)) > 0.95:
            f = np.array([0, 0, 1.0])
        z = unit(f - y * (f @ y))
        m = np.eye(4)
        m[:3, 0], m[:3, 1], m[:3, 2], m[:3, 3] = np.cross(y, z), y, z, a
        bones[name] = (m, float(np.linalg.norm(b - a)), parent)

    j = body.JOINTS
    bone('root', (0, 0, 0), (0, 0, 0.08), None)
    order = ['hips', 'spine', 'chest', 'neck', 'head']
    for i, n in enumerate(order):
        end = j[order[i + 1]] if i < 4 else np.array(j['head']) + [0, 0, 0.18]
        bone(n, j[n], end, order[i - 1] if i else 'root')
    for side, s in (('_l', 1), ('_r', -1)):
        m = np.array([s, 1, 1])
        arm, leg = [p * m for p in body.ARM], [p * m for p in body.LEG]
        bone('shoulder' + side, (0.045 * s, 0.055, 0.535), arm[0], 'chest')
        bone('pauldron' + side, arm[0], arm[0] + [0.09 * s, 0, 0.03], 'shoulder' + side)
        bone('upper_arm' + side, arm[0], arm[1], 'shoulder' + side)
        bone('forearm' + side, arm[1], arm[2], 'upper_arm' + side)
        for n, (a, b) in hand_bones.items():
            base = n[:-2]
            parent = 'forearm' + side if base == 'hand' else 'hand' + side if base.endswith('1') else base[:-1] + '1' + side
            bone(base + side, a * m, b * m, parent)
        bone('thigh' + side, leg[0], leg[1], 'hips')
        bone('shin' + side, leg[1], leg[2], 'thigh' + side)
        bone('foot' + side, leg[2], leg[3], 'shin' + side, (0, 0, 1))
    hand = gear.hand_frame()
    # the frame of the bow in the hand: thumb up, knuckles ahead
    b = np.eye(4)
    b[:3, 0], b[:3, 1], b[:3, 2] = hand[:3, 1], -hand[:3, 2], -hand[:3, 0]
    b[:3, 3] = hand[:3, :3] @ np.array([0, -0.030, 0.066]) + hand[:3, 3]
    up, ahead = b[:3, 2], -b[:3, 1]
    at = lambda p: b[:3, :3] @ np.asarray(p, float) + b[:3, 3]
    bone('bow_grip', at((0, 0, 0)), at((0, 0, 0.08)), 'hand_l', ahead)
    bone('bow_up', at((0, 0, 0.10)), at((0, 0, 0.30)), 'bow_grip', ahead)
    bone('bow_low', at((0, 0, -0.10)), at((0, 0, -0.30)), 'bow_grip', ahead)
    bone('arrow_rest', at((0.014, 0, 0.022)), at((0.014, 0, 0.072)), 'bow_grip', ahead)
    bone('string_nock', at(gear.NOCK), at(gear.NOCK + [0, 0, 0.05]), 'bow_grip', ahead)
    r = np.eye(4)
    r[:3, 3] = 0
    right = np.diag([-1.0, 1, 1]) @ hand[:3, :3]
    c = right @ np.array([-0.020, -0.030, 0.100]) + hand[:3, 3] * [-1, 1, 1]
    bone('arrow_hand', c, c - right[:, 0] * 0.05, 'hand_r', right[:, 2])
    for name, (joints, parent) in chains.items():
        for i in range(len(joints) - 1):
            bone(f'spring_{name}_{i}', joints[i], joints[i + 1], parent if i == 0 else f'spring_{name}_{i - 1}', (0, 1, 0))
    return bones, b


def armature(bones):
    data = bpy.data.armatures.new('maiden')
    rig = bpy.data.objects.new('maiden', data)
    bpy.context.scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    for name, (m, length, parent) in bones.items():
        b = data.edit_bones.new(name)
        b.head, b.tail = (0, 0, 0), (0, max(0.01, length), 0)
        b.matrix = Matrix(m.tolist())
        b.length = max(0.01, length)
        if parent:
            b.parent = data.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    return rig


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    rng = random.Random(5)

    face, raw_head = head.face()
    skin = head.placed(face).add(head.placed(head.ears(raw_head)))
    skin.bind('head')
    skin.add(smooth_joint(head.placed(head.neck()), ('neck', 'head'), 0.575, 0.63))
    crown, bangs = head.crown(rng), head.bangs(rng)
    long, hair_chains = head.long_hair(rng)
    clasp = long.clasp
    hair = crown.bind('head').add(bangs.bind('head')).add(long)

    armour, paint, _ = body.build(emblem())
    tree = BVHTree.FromPolygons([tuple(p) for p in armour.co], armour.faces)

    left, hand_bones = gear.glove()
    outfit = gear.tiara().add(gear.collar(tree, rng)).add(gear.brooches(tree)).add(left).add(gear.mirrored(left)).add(gear.pelvis()).add(gear.skirt())
    # the ring that holds the plait
    ring = gear.lathe([(0.016, -0.014), (0.022, -0.010), (0.0235, 0.0), (0.022, 0.010), (0.016, 0.014)], gear.METAL, [gear.swatch('gold', t) for t in (0.1, 0.5, 1, 0.6, 0.2)], 14)
    outfit.add(ring.moved(np.array(Matrix.Translation(clasp))).bind('spring_hair0_5'))
    cloak, cape_chains = gear.cape()

    chains = dict(hair_chains)
    chains.update({n: (j, 'chest') for n, j in cape_chains.items()})
    bones, bow_frame = skeleton(chains, hand_bones)
    rig = armature(bones)

    image = bpy.data.images.new('body', body.SIZE, body.SIZE)
    image.pixels.foreach_set(np.concatenate([paint, np.ones((body.SIZE, body.SIZE, 1))], 2).astype(np.float32).ravel())
    image.filepath_raw = os.path.join(CACHE, 'body.png')
    image.file_format = 'PNG'
    image.save()
    mats = {'body': material('body', image), 'face': material('face', picture('face')), 'hair': material('hair', picture('hair')), 'gear': material('gear', picture('gear')), 'cape': material('cape', picture('cape'))}

    held = lambda s: s.moved(bow_frame)
    parts = [('body', armour, 'body'), ('head', skin, 'face'), ('hair', hair, 'hair'), ('outfit', outfit, 'gear'), ('cape', cloak, 'cape'), ('bow', held(gear.bow()), 'gear'), ('bowstring', held(gear.bowstring()), 'gear'), ('quiver', gear.quiver(), 'gear')]
    objects = []
    for name, shape, mat in parts:
        o = shape.to_object(name, mats[mat])
        o.parent = rig
        o.modifiers.new('rig', 'ARMATURE').object = rig
        objects.append(o)
        print('PART', name, shape.triangles())
    for name, shape, m in (('arrow', gear.arrow(), np.eye(4)), ('shield', gear.shield(), gear.SHIELD_AT)):
        o = shape.to_object(name, mats['gear'])
        o.matrix_world = Matrix(m.tolist())
        objects.append(o)
        print('PART', name, shape.triangles())

    joints = dict(arm=body.ARM, leg=body.LEG, bow=bow_frame[:3, :3], hand_l=gear.hand_frame()[:3, :3])
    h = np.diag([-1.0, 1, 1]) @ gear.hand_frame()[:3, :3]
    # the right hand is the mirror of the left: turn its breadth so that the frame stays right-handed
    joints['hand_r'] = np.stack([-h[:, 0], h[:, 1], h[:, 2]], 1)
    rider = moves.Body({n: b[0] for n, b in bones.items() if not n.startswith('spring_')}, {n: b[2] for n, b in bones.items() if not n.startswith('spring_')}, joints)
    moves.bake(rig, rider)
    return rig, objects


def export(rig, objects):
    bpy.ops.object.select_all(action='DESELECT')
    for o in [rig, *objects]:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(CACHE, 'maiden.glb'), export_format='GLB', use_selection=True, export_image_format='WEBP', export_image_quality=90,
        export_yup=True, export_apply=False, export_animations=True, export_animation_mode='ACTIONS', export_force_sampling=False,
        export_rest_position_armature=False, export_skins=True, export_influence_nb=4, export_vertex_color='ACTIVE', export_all_vertex_colors=False,
        export_morph=False, export_def_bones=False, export_optimize_animation_size=False,
    )


rig, objects = build()
export(rig, objects)
print('MAIDEN', os.path.getsize(os.path.join(CACHE, 'maiden.glb')))
