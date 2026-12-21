"""Runs inside Blender: builds the wood of hacker-wood and the figure and exports them as one `.glb`.

    blender -b --factory-startup --python blender_scene.py -- <dir>

Writes `<dir>/hacker-wood.glb`: the four species of `trees.py`, each planted as an empty at the origin whose
children are linked duplicates of its mesh — with GPU Instances on, the exporter makes the empty itself the
holder of the mesh and of `EXT_mesh_gpu_instancing`; and the figure of `figure.py`, an empty whose six parts are
plain meshes, each placed at its pivot. No texture: vertex colours (`COLOR_0`), the materials `ink` (the trees),
`figure` and `screen`, and one uv set, the screen's.
"""

import os
import sys

# `trees.py` and `figure.py` are imported from beside this file; no `__pycache__` is left there
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
import figure  # noqa: E402
import trees  # noqa: E402

OUT = sys.argv[sys.argv.index('--') + 1]


def main():
    print('Blender', bpy.app.version_string)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    meshes = trees.build_species(trees.vertex_material('ink'))
    trees.plant(meshes)
    figure.build(trees.vertex_material('figure'))
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT, 'hacker-wood.glb'),
        export_format='GLB',
        export_gpu_instances=True,
        export_vertex_color='ACTIVE',
        export_normals=True,
        export_texcoords=True,
        export_tangents=False,
        export_yup=True,
        export_image_format='NONE',
        export_animations=False,
        export_cameras=False,
        export_lights=False,
        export_extras=False,
    )


main()
