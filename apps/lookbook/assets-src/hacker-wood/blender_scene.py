"""Runs inside Blender: builds the wood of hacker-wood and exports it as one `.glb`.

    blender -b --factory-startup --python blender_scene.py -- <dir>

Writes `<dir>/hacker-wood.glb`: the four species of `trees.py`, each planted as an empty at the origin whose
children are linked duplicates of its mesh — with GPU Instances on, the exporter makes the empty itself the
holder of the mesh and of `EXT_mesh_gpu_instancing`. No uv, no texture: vertex colours (`COLOR_0`) and the one
material `ink`.
"""

import os
import sys

# `trees.py` is imported from beside this file; no `__pycache__` is left there
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
import trees  # noqa: E402

OUT = sys.argv[sys.argv.index('--') + 1]


def main():
    print('Blender', bpy.app.version_string)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    meshes = trees.build_species(trees.ink_material())
    trees.plant(meshes)
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT, 'hacker-wood.glb'),
        export_format='GLB',
        export_gpu_instances=True,
        export_vertex_color='ACTIVE',
        export_normals=True,
        export_texcoords=False,
        export_tangents=False,
        export_yup=True,
        export_image_format='NONE',
        export_animations=False,
        export_cameras=False,
        export_lights=False,
        export_extras=False,
    )


main()
