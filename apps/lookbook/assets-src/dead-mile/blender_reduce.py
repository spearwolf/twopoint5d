"""Runs inside Blender, once per model out of Higgsfield: welds it, turns it to face -y (glTF's +z) with its foot at the
origin, scales it to metres, thins it out and keeps its colour alone, small enough to be committed under `raw/`.

    blender -b --factory-startup --python blender_reduce.py -- <job.glb> <raw/name.glb> <the axis it faces> <metres> <along> <triangles>

`<along>` says what the metres measure: `length` or `height`. The calls that made the files are in `raw/source.json`.
"""

import math
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

SOURCE, OUT, FACES, METRES, ALONG, TRIANGLES = sys.argv[sys.argv.index('--') + 1 :][:6]
TURN = {'+x': -90, '-x': 90, '-y': 0, '+y': 180}[FACES]

for data in (bpy.data.objects, bpy.data.meshes, bpy.data.materials, bpy.data.images):
    for block in list(data):
        data.remove(block)
bpy.ops.import_scene.gltf(filepath=SOURCE)
obj = next(o for o in bpy.context.scene.objects if o.type == 'MESH')
world = obj.matrix_world.copy()
obj.parent = None
mesh = obj.data
mesh.transform(Matrix.Rotation(math.radians(TURN), 4, 'Z') @ world)
obj.matrix_world = Matrix()
for other in list(bpy.context.scene.objects):
    if other is not obj:
        bpy.data.objects.remove(other)

lo, hi = (Vector([f(v.co[i] for v in mesh.vertices) for i in range(3)]) for f in (min, max))
size = hi - lo
scale = float(METRES) / (size.y if ALONG == 'length' else size.z)
foot = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
mesh.transform(Matrix.Scale(scale, 4) @ Matrix.Translation(-foot))

old = mesh.materials[0]
shader = next(n for n in old.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
picture = shader.inputs['Base Color'].links[0].from_node
while picture.type != 'TEX_IMAGE':
    picture = next(s for s in picture.inputs if s.is_linked).links[0].from_node
image = picture.image
name = OUT.rsplit('/', 1)[-1].removesuffix('.glb')
paint = bpy.data.materials.new(name)
paint.use_nodes = True
tex = paint.node_tree.nodes.new('ShaderNodeTexImage')

bm = bmesh.new()
bm.from_mesh(mesh)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0004)  # the seams of the picture, or it would tear along them
thinned = bpy.data.meshes.new(name)
bm.to_mesh(thinned)
bm.free()
low = bpy.data.objects.new(name, thinned)
bpy.context.scene.collection.objects.link(low)
bpy.context.view_layer.objects.active = low
before = len(thinned.polygons)
thin = low.modifiers.new('thin', 'DECIMATE')
thin.ratio = min(1, int(TRIANGLES) / before)
bpy.ops.object.modifier_apply(modifier='thin')
thinned.validate()

if before > 5 * int(TRIANGLES):
    # so little is left that the picture no longer lies where it lay: it is laid out anew and painted over from the model
    bpy.ops.object.select_all(action='DESELECT')
    low.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.002)
    bpy.ops.object.mode_set(mode='OBJECT')
    image = bpy.data.images.new('color', 2048, 2048)
    glow = old.node_tree.nodes.new('ShaderNodeEmission')
    old.node_tree.links.new(picture.outputs['Color'], glow.inputs['Color'])
    output = next(n for n in old.node_tree.nodes if n.type == 'OUTPUT_MATERIAL')
    old.node_tree.links.new(glow.outputs['Emission'], output.inputs['Surface'])
    tex.image = image
    paint.node_tree.nodes.active = tex
    thinned.materials.clear()
    thinned.materials.append(paint)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 1
    obj.select_set(True)
    reach = 0.012 * max(low.dimensions)
    bpy.ops.object.bake(type='EMIT', use_selected_to_active=True, cage_extrusion=reach, max_ray_distance=reach * 2.5, margin=6)
else:
    image.scale(2048, 2048)
    image.name = 'color'
    tex.image = image
    thinned.materials.clear()
    thinned.materials.append(paint)
skin = paint.node_tree.nodes['Principled BSDF']
skin.inputs['Roughness'].default_value = 1
paint.node_tree.links.new(tex.outputs['Color'], skin.inputs['Base Color'])
bpy.data.objects.remove(obj)
image.pack()
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_image_format='WEBP', export_image_quality=92, export_animations=False)
print(f'{name}: {len(thinned.polygons)} triangles, {tuple(round(v * scale, 2) for v in size)}')
