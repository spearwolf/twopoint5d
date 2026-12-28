"""What the Blender scripts of ash-drift share: an empty scene, the import of a raw model, small shapes, the export."""

import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, 'raw')

# colours as they are seen, sRGB 0 to 1
GRAPHITE = (0.11, 0.105, 0.13)
RUBBER = (0.06, 0.058, 0.072)
STEEL = (0.3, 0.29, 0.34)
VOLT = (0.8, 1.0, 0.03)


def fresh():
    """Empties the file."""
    if bpy.app.version[:2] != (5, 3):
        print(f'ash-drift was made with Blender 5.3, this is {bpy.app.version_string}', file=sys.stderr)
    for collection in (bpy.data.objects, bpy.data.meshes, bpy.data.materials, bpy.data.images, bpy.data.armatures, bpy.data.actions):
        for block in list(collection):
            collection.remove(block)


def load(name):
    """The objects of `raw/<name>.glb`."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(RAW, f'{name}.glb'))
    return [o for o in bpy.data.objects if o not in before]


def bake(obj, matrix):
    """Writes `matrix` and the object's own place into its vertices."""
    obj.data.transform(matrix @ obj.matrix_world)
    obj.matrix_world = Matrix.Identity(4)
    obj.data.update()


def points(obj):
    """The vertices of a mesh as an array."""
    out = np.empty(len(obj.data.vertices) * 3)
    obj.data.vertices.foreach_get('co', out)
    return out.reshape(-1, 3)


def cut(obj, doomed):
    """Deletes the faces for which `doomed(centre)` holds."""
    mesh = bmesh.new()
    mesh.from_mesh(obj.data)
    faces = [f for f in mesh.faces if doomed(f.calc_center_median())]
    bmesh.ops.delete(mesh, geom=faces, context='FACES')
    mesh.to_mesh(obj.data)
    mesh.free()


def thin(obj, triangles):
    """Reduces a mesh to about `triangles` faces."""
    count = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    if count <= triangles:
        return
    modifier = obj.modifiers.new('thin', 'DECIMATE')
    modifier.ratio = triangles / count
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=modifier.name)


def material(name, texture=None, size=None):
    """A plain material the page puts its own in place of; its name tells the page which."""
    made = bpy.data.materials.new(name)
    made.use_nodes = True
    if texture is not None:
        nodes = made.node_tree.nodes
        picture = nodes.new('ShaderNodeTexImage')
        picture.image = texture
        if size:
            texture.scale(size, size)
        made.node_tree.links.new(picture.outputs['Color'], nodes['Principled BSDF'].inputs['Base Color'])
    return made


def picture_of(obj):
    """The base colour picture of an imported model."""
    for node in obj.data.materials[0].node_tree.nodes:
        if node.type == 'TEX_IMAGE':
            return node.image
    raise RuntimeError(f'{obj.name} has no picture')


def linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


class Shape:
    """A mesh put together from coloured faces; the colour goes into the vertex colours."""

    def __init__(self):
        self.vertices, self.faces, self.colours = [], [], []

    def face(self, corners, colour):
        at = len(self.vertices)
        self.vertices += [Vector(c) for c in corners]
        self.faces.append(tuple(range(at, at + len(corners))))
        self.colours.append(colour)

    def box(self, middle, half, colour, turn=None):
        """A box; `turn` a matrix about its middle."""
        turn = turn or Matrix.Identity(3)
        corner = lambda x, y, z: Vector(middle) + turn @ Vector((x * half[0], y * half[1], z * half[2]))
        for a, b, c, d in (
            ((-1, -1, -1), (-1, 1, -1), (1, 1, -1), (1, -1, -1)),
            ((-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)),
            ((-1, -1, -1), (1, -1, -1), (1, -1, 1), (-1, -1, 1)),
            ((-1, 1, -1), (-1, 1, 1), (1, 1, 1), (1, 1, -1)),
            ((-1, -1, -1), (-1, -1, 1), (-1, 1, 1), (-1, 1, -1)),
            ((1, -1, -1), (1, 1, -1), (1, 1, 1), (1, -1, 1)),
        ):
            self.face([corner(*a), corner(*b), corner(*c), corner(*d)], colour)

    def lathe(self, profile, segments, colour):
        """Turns `profile`, pairs of (radius, x), about the x axis. `colour` may be a function of the profile's index."""
        ring = lambda i, k: (
            profile[i][1],
            math.cos(k / segments * math.tau) * profile[i][0],
            math.sin(k / segments * math.tau) * profile[i][0],
        )
        for i in range(len(profile) - 1):
            tone = colour(i) if callable(colour) else colour
            for k in range(segments):
                self.face([ring(i, k), ring(i, k + 1), ring(i + 1, k + 1), ring(i + 1, k)], tone)

    def object(self, name, made, smooth=None):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.vertices, [], self.faces)
        paint = mesh.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER')
        k = 0
        for face, colour in zip(self.faces, self.colours):
            for _ in face:
                paint.data[k].color = (*[linear(c) for c in colour], 1)
                k += 1
        mesh.materials.append(made)
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        # the corners of neighbouring faces become one, so that a smooth surface can be
        work = bmesh.new()
        work.from_mesh(mesh)
        bmesh.ops.remove_doubles(work, verts=work.verts, dist=1e-5)
        bmesh.ops.recalc_face_normals(work, faces=work.faces)
        work.to_mesh(mesh)
        work.free()
        if smooth is not None:
            mesh.shade_smooth()
            mesh.set_sharp_from_angle(angle=smooth)
        return obj


def empty(name, at):
    obj = bpy.data.objects.new(name, None)
    obj.location = at
    bpy.context.scene.collection.objects.link(obj)
    return obj


def export(path, animations=False):
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        export_yup=True,
        export_image_format='WEBP',
        export_image_quality=86,
        export_animations=animations,
        export_animation_mode='ACTIONS',
        export_vertex_color='ACTIVE',
        export_all_vertex_colors=False,
        export_tangents=False,
    )
