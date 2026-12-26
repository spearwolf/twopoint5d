"""Builds unicorn.glb of shieldmaiden-ride: blender -b --factory-startup --python blender_unicorn.py -- <cache>

<cache> holds the pictures unicorn.mjs drew (eye.png, hair.png, tack.png) and takes unicorn.glb and unicorn.json.
"""
import json
import os
import sys

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.dont_write_bytecode = True
sys.path.insert(0, HERE)

from mathutils.bvhtree import BVHTree  # noqa: E402

import blender_unicorn_body as body  # noqa: E402
import blender_unicorn_gaits as gaits  # noqa: E402
import blender_unicorn_hair as hair  # noqa: E402
import blender_unicorn_paint as paint  # noqa: E402
import blender_unicorn_parts as parts  # noqa: E402
import blender_unicorn_rig as rig  # noqa: E402
import blender_unicorn_tack as tack  # noqa: E402

CACHE = sys.argv[sys.argv.index('--') + 1]
TRIANGLES = 20000
SEED = 20261226


def picture(name, pixels=None):
    """A picture of the cache, or one out of pixels, rows from below."""
    path = os.path.join(CACHE, f'{name}.png')
    if pixels is not None:
        size = pixels.shape[0]
        image = bpy.data.images.new(name, size, size)
        image.pixels.foreach_set(np.dstack([pixels, np.ones((size, size), np.float32)]).astype(np.float32).ravel())
        image.filepath_raw, image.file_format = path, 'PNG'
        image.save()
        return image
    image = bpy.data.images.load(path)
    image.name = name
    return image


def material(name, image):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    tree = m.node_tree
    bsdf = tree.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value, bsdf.inputs['Metallic'].default_value = 0.7, 0
    node = tree.nodes.new('ShaderNodeTexImage')
    node.image = image
    tree.links.new(node.outputs['Color'], bsdf.inputs['Base Color'])
    m.use_backface_culling = True
    return m


def joined(target, extra):
    """Makes `extra` a part of `target`, which keeps its name."""
    bpy.ops.object.select_all(action='DESELECT')
    extra.select_set(True)
    target.select_set(True)
    bpy.context.view_layer.objects.active = target
    bpy.ops.object.join()


def body_weights(obj, skeleton):
    """The heat of the bones, kept off what is stiff: the skull and the hooves."""
    names, w = rig.heat(obj, skeleton, {b for b in skeleton.data.bones.keys() if b in rig.POINTS or b.startswith('spring_')})
    co = body.coords(obj.data)
    left, ahead, up = co[:, 0], -co[:, 1], co[:, 2]
    w = rig.relax(obj.data, w, 5, 0.5)
    neck = body.smooth(0.52, 0.70, ahead + 0.25 * (up - 1.36)) * body.smooth(0.88, 1.12, up)
    neck = neck * (1 - body.smooth(0.12, 0.27, np.abs(left)) * (1 - body.smooth(1.38, 1.60, up)))
    w = w * (1 - neck[:, None]) + rig.along_neck(ahead, up, names) * neck[:, None]
    # behind the elbow and in the groin the bones share the skin further
    elbow = body.smooth(0.34, 0.46, ahead) * (1 - body.smooth(0.66, 0.78, ahead)) * body.smooth(0.74, 0.86, up) * (1 - body.smooth(1.05, 1.2, up))
    groin = body.smooth(-0.62, -0.5, ahead) * (1 - body.smooth(-0.3, -0.18, ahead)) * body.smooth(0.78, 0.88, up) * (1 - body.smooth(1.0, 1.12, up))
    w = rig.relax(obj.data, w, 25, (0.4 * np.maximum(elbow, groin))[:, None])
    # four bones a vertex are all there is: settle on them without steps from one vertex to the next
    for _ in range(4):
        w = rig.relax(obj.data, rig.four(w), 3, 0.5)
    index = {n: i for i, n in enumerate(names)}

    def give(mask, shares):
        """Moves a share of the weight, `mask` from 0 to 1, to the bones of `shares`."""
        w[:] = w * (1 - mask[:, None])
        for name, share in shares.items():
            w[:, index[name]] += mask * share

    # the skull in front of the throat; the jaw, softly, below the mouth
    skull = body.smooth(1.03, 1.14, ahead + 0.30 * (up - 1.9)) * body.smooth(1.5, 1.6, up)
    give(skull, {'head': 1})
    mouth = 1.655 + (1.36 - ahead) * 0.62
    jaw = body.smooth(-0.012, 0.03, mouth - up) * body.smooth(1.12, 1.26, ahead) * skull * (up > 1.5)
    give(jaw * 0.85, {'jaw': 1})
    for side, sign in (('l', 1), ('r', -1)):
        ear = body.smooth(2.075, 2.115, up) * body.smooth(0.028, 0.045, left * sign) * (ahead > 1.05)
        give(ear, {f'ear_{side}': 1})
        for end, behind in (('f', 0.2), ('b', -1.2)):
            leg = (left * sign > 0) & (ahead > behind) & (ahead < behind + 1.0 + (0.4 if end == 'f' else 0))
            under = paint.hoof_share(ahead, up)
            give(leg * (up < 0.2) * body.smooth(-0.022, 0.004, under), {f'foot_{end}{side}': 1})
    rig.write_groups(obj, names, w)


def build():
    print('Blender', bpy.app.version_string)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = gaits.FPS
    rng = np.random.default_rng(SEED)

    high, _ = body.body(os.path.join(HERE, 'raw', 'unicorn.glb'))
    body.sealed(high)
    obj = body.low_body(high, TRIANGLES)
    mesh = obj.data
    tree = BVHTree.FromPolygons(body.coords(mesh).tolist(), [p.vertices[:] for p in mesh.polygons])
    skin = hair.Skin(tree)

    kits = {name: parts.Kit() for name in ('eyes', 'mane', 'tail', 'horn', 'feathers', 'tack')}
    middle, _, over, _ = parts.eyes(kits['eyes'], tree)
    parts.horn(kits['horn'])
    chains = hair.mane_chains(skin)
    hair.mane(kits['mane'], skin, chains, rng)
    front = hair.forelock_chain(skin)
    hair.forelock(kits['mane'], skin, front, rng)
    braids, rings = hair.braids(kits['mane'], skin)
    chains += [front, *braids]
    tails = hair.tail_chains()
    hair.tail(kits['tail'], tails, rng)
    hair.feathers(kits['feathers'], skin, rng)

    spec = rig.bones()
    for side, sign in (('l', 1), ('r', -1)):
        flip = lambda p: type(p)((p.x * sign, p.y, p.z))
        # the bones of the eyes run up their height, so a blink is a scale of y
        for bone in ('eye', 'lid'):
            spec[f'{bone}_{side}'] = ('head', flip(middle), flip(middle + over * 0.05))
    spec['reins'] = ('spine3', tack.REINS, tack.REINS + rig.at(0, 0, 0.08))
    for chain in chains + tails:
        spec.update(chain.bones())
    skeleton = rig.armature(spec)

    colors, regions = paint.coat(mesh, (abs(middle.x), -middle.y, middle.z))
    parts.paint(mesh, regions)
    coat = material('coat', picture('coat', paint.swatches(colors)))
    hairs = material('hair', picture('hair'))
    mesh.materials.clear()
    mesh.materials.append(coat)
    body_weights(obj, skeleton)
    tack.tack(kits['tack'], tack.Wearer(tree, body.coords(mesh), *rig.groups_of(obj)), rings)
    soft = paint.soft_normals(mesh)
    joined(obj, kits['feathers'].object('feathers', coat, skeleton))
    all_normals = paint.normals(mesh)
    all_normals[: len(soft)] = soft
    mesh.normals_split_custom_set_from_vertices(all_normals)
    kits['horn'].object('horn', coat, skeleton)
    kits['eyes'].object('eyes', material('eyes', picture('eye')), skeleton)
    kits['mane'].object('mane', hairs, skeleton)
    kits['tail'].object('tail', hairs, skeleton)

    kits['tack'].object('tack', material('tack', picture('tack')), skeleton)

    clips = {}
    for gait in (gaits.WALK, gaits.TROT, gaits.GALLOP):
        gaits.write(skeleton, gait.name, gait.frames, gait.pose)
        clips[gait.name] = gait.record()
    for act in (gaits.IDLE, gaits.REAR, gaits.GRAZE):
        gaits.write(skeleton, act.name, act.frames, act.pose, act.blink)
        clips[act.name] = act.record()
    with open(os.path.join(CACHE, 'unicorn.json'), 'w') as file:
        json.dump({'clips': clips}, file, indent=2)
    for o in scene.objects:
        if o.type == 'MESH':
            print(o.name, sum(len(p.vertices) - 2 for p in o.data.polygons), 'triangles')
    if '--keep' in sys.argv:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(CACHE, 'unicorn.blend'))
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(CACHE, 'unicorn.glb'), export_format='GLB', export_animation_mode='NLA_TRACKS', export_def_bones=False,
        export_optimize_animation_size=True, export_optimize_animation_keep_anim_armature=False, export_image_format='WEBP', export_image_quality=92, export_vertex_color='ACTIVE',
        export_influence_nb=4, export_all_influences=False, export_yup=True,
    )


if __name__ == '__main__':
    build()
