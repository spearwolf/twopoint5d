"""Runs inside Blender: models the glider and what stands on the land, brings the generated models of `raw/` to size,
and exports two `.glb`.

    blender -b --factory-startup --python blender_things.py -- <out> <raw>

`<out>/glider.glb` holds `frame`, `cloth` and `fan`; `<out>/things.glb` holds `turbine`, `rotor`, `mirror`, `pylon`,
`husk` (modelled here, coloured by vertex) and `tower`, `farm`, `pine`, `cypress`, `cabin` (from `<raw>/*.glb`, each
with a picture of its own). Units are metres, a foot stands at the origin, and what faces -y here faces +z there: the
nose of the glider.
"""

import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

REQUIRED = (5, 3)
if bpy.app.version[:2] != REQUIRED:
    sys.exit(f'Blender {REQUIRED} expected, this is {bpy.app.version_string}')

OUT, RAW = sys.argv[sys.argv.index('--') + 1:][:2]

CARBON = (0.012, 0.014, 0.018)
SHELL = (0.86, 0.82, 0.72)
SHADE = (0.52, 0.5, 0.45)
ORANGE = (0.78, 0.17, 0.02)
STEEL = (0.1, 0.11, 0.12)
MIRROR = (0.3, 0.56, 0.68)
RUST = (0.2, 0.06, 0.025)
MAGENTA = (1.0, 0.014, 0.2)


class Kit:
    """A mesh put together of tubes and blocks, each with one colour."""

    def __init__(self):
        self.bm = bmesh.new()
        self.paint = self.bm.loops.layers.float_color.new('Col')

    def _colour(self, faces, colour):
        for face in faces:
            face.smooth = False
            for loop in face.loops:
                loop[self.paint] = (*colour, 1)

    def tube(self, points, radii, colour, sides=6, flat=1.0):
        """A tube through `points`, as thick as `radii` says there, pressed to `flat` of its height."""
        points = [Vector(p) for p in points]
        if not hasattr(radii, '__len__'):
            radii = [radii] * len(points)
        rings = []
        for i, point in enumerate(points):
            along = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
            side = along.cross(Vector((0, 0, 1)))
            if side.length < 1e-3:
                side = Vector((1, 0, 0))
            side.normalize()
            up = side.cross(along)
            ring = []
            for k in range(sides):
                turn = 2 * math.pi * (k + 0.5) / sides
                ring.append(self.bm.verts.new(point + (side * math.cos(turn) + up * math.sin(turn) * flat) * radii[i]))
            rings.append(ring)
        faces = []
        for a, b in zip(rings, rings[1:]):
            for k in range(sides):
                faces.append(self.bm.faces.new((a[k], a[(k + 1) % sides], b[(k + 1) % sides], b[k])))
        faces.append(self.bm.faces.new(rings[0][::-1]))
        faces.append(self.bm.faces.new(rings[-1]))
        self._colour(faces, colour)

    def block(self, corners, colour, tops=None):
        """A solid between a bottom and a top of the same number of corners; `tops` is the colour of the top."""
        low, high = corners
        a = [self.bm.verts.new(p) for p in low]
        b = [self.bm.verts.new(p) for p in high]
        n = len(a)
        sides = [self.bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k])) for k in range(n)]
        top = self.bm.faces.new(b)
        self._colour([*sides, self.bm.faces.new(a[::-1])], colour)
        self._colour([top], tops or colour)

    def box(self, middle, size, colour, taper=1.0, tops=None):
        x, y, z = middle
        w, d, h = (s / 2 for s in size)
        low = [(x - w, y - d, z - h), (x + w, y - d, z - h), (x + w, y + d, z - h), (x - w, y + d, z - h)]
        high = [(x + (px - x) * taper, y + (py - y) * taper, z + h) for px, py, _ in low]
        self.block((low, high), colour, tops)

    def done(self, name, material):
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        mesh = bpy.data.meshes.new(name)
        self.bm.to_mesh(mesh)
        self.bm.free()
        # the exporter takes the colour that is rendered and the active one: both are this one
        mesh.color_attributes.active_color_index = mesh.color_attributes.render_color_index = 0
        mesh.materials.append(material)
        thing = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(thing)
        return thing


# ── the glider ───────────────────────────────────────────────────────────────────────────────────────────────────

HALF = 4.7
BATTENS = 5


def edge(s):
    """The leading edge, `s` from the keel to the tip: swept back, arched, the tip hanging."""
    return Vector((HALF * s, 1.95 * s ** 1.2 - 0.9, 0.42 * math.sin(s * 2.1) - 0.5 * s ** 3))


def chord(s):
    """How deep the wing is: torn in between the battens like the wing of a bat."""
    bay = abs(math.sin(math.pi * s * BATTENS))
    return (2.5 * (1 - s) ** 0.75 + 0.42) * (1 - 0.17 * bay)


def cloth_at(s, t):
    """A place on the cloth, `t` from the leading edge to the trailing one; the air bellies it out between the battens."""
    p = edge(s)
    bay = abs(math.sin(math.pi * s * BATTENS))
    belly = math.sin(math.pi * min(1, t) ** 0.7) * (0.16 + 0.1 * bay) * (1 - 0.55 * s)
    return p + Vector((0.12 * s * t, chord(s) * t, belly - 0.2 * t * t * (1 - s)))


def glider(paint, cloth_paint):
    cloth = bmesh.new()
    uv = cloth.loops.layers.uv.new('UVMap')
    across, along = 40, 8
    for side in (-1, 1):
        grid = [[cloth.verts.new(cloth_at(i / across, k / along) * Vector((side, 1, 1))) for k in range(along + 1)] for i in range(across + 1)]
        for i in range(across):
            for k in range(along):
                corners = [(i, k), (i + 1, k), (i + 1, k + 1), (i, k + 1)]
                face = cloth.faces.new([grid[a][b] for a, b in corners])
                face.smooth = True
                for loop, (a, b) in zip(face.loops, corners):
                    s, t = a / across, b / along
                    loop[uv].uv = (HALF * s, chord(s) * t)  # in metres: the cells of the cloth are square
    bmesh.ops.remove_doubles(cloth, verts=cloth.verts, dist=1e-4)
    bmesh.ops.recalc_face_normals(cloth, faces=cloth.faces)
    mesh = bpy.data.meshes.new('cloth')
    cloth.to_mesh(mesh)
    cloth.free()
    mesh.materials.append(cloth_paint)
    bpy.context.collection.objects.link(bpy.data.objects.new('cloth', mesh))

    kit = Kit()
    apex = Vector((0, 0.1, 0.02))
    for side in (-1, 1):
        flip = Vector((side, 1, 1))
        kit.tube([edge(k / 10) * flip for k in range(11)], [0.075 - 0.004 * k for k in range(11)], CARBON, 6)
        for b in range(BATTENS + 1):
            s = b / BATTENS
            if s == 0:
                continue
            kit.tube([(cloth_at(s, t / 5) + Vector((0, 0, -0.02))) * flip for t in range(6)] , [0.045, 0.042, 0.038, 0.032, 0.026, 0.016], CARBON, 5)
        # the cross spar, and the wires that hold the wing
        kit.tube([apex, edge(0.56) * flip + Vector((0, 0.05, -0.04))], [0.05, 0.035], CARBON, 6)
        bar = Vector((0.5 * side, -0.52, -1.26))
        kit.tube([apex, bar], [0.04, 0.032], CARBON, 6, 0.7)
        for s in (0.56, 0.9):
            kit.tube([bar, edge(s) * flip], 0.009, STEEL, 3)
            kit.tube([(0, 0.05, 0.95), edge(s) * flip], 0.009, STEEL, 3)
        # a joint in the signature colour where the spars meet, and the light at the tip
        joint = edge(0.56) * flip
        kit.box(joint, (0.26, 0.24, 0.16), SHELL, 0.7)
        tip = edge(1) * flip
        kit.box(tip + Vector((0.02 * side, 0.2, 0.02)), (0.1, 0.62, 0.16), MAGENTA, 0.5)
        # the motors: a dark body with a white band, an orange mouth
        pod = Vector((0.86 * side, 0.86, 0.02))
        rings = [(-0.6, 0.13), (-0.52, 0.2), (-0.3, 0.23), (-0.14, 0.23), (0.2, 0.2), (0.74, 0.07)]
        for (y0, r0), (y1, r1), tone in zip(rings, rings[1:], [ORANGE, CARBON, SHELL, CARBON, CARBON]):
            kit.tube([pod + Vector((0, y0, 0)), pod + Vector((0, y1, 0))], [r0, r1], tone, 8)
        kit.tube([pod, pod + Vector((0, 0, 0.26))], 0.05, CARBON, 5)
    kit.tube([(0, -1.0, -0.02), (0, 0.4, 0.03), (0, 2.1, -0.12)], [0.05, 0.06, 0.035], CARBON, 6)
    kit.tube([(0, 0.05, 0), (0, 0.05, 0.95)], [0.035, 0.02], CARBON, 5)
    kit.tube([(-0.5, -0.52, -1.26), (0.5, -0.52, -1.26)], 0.03, CARBON, 6)
    kit.tube([(0, 0.05, 0.95), (0, 2.1, -0.12)], 0.009, STEEL, 3)
    kit.tube([(0, 0.05, 0.95), (0, -1.0, -0.02)], 0.009, STEEL, 3)
    kit.box((0, -0.98, 0.0), (0.2, 0.36, 0.16), SHELL, 0.6)
    # a fin at the end of the keel
    kit.block(([(-0.02, 1.55, -0.05), (0.02, 1.55, -0.05), (0.02, 2.2, -0.1), (-0.02, 2.2, -0.1)],
               [(-0.01, 2.0, 0.62), (0.01, 2.0, 0.62), (0.01, 2.42, 0.6), (-0.01, 2.42, 0.6)]), SHELL)
    kit.done('frame', paint)


# ── what stands on the land ──────────────────────────────────────────────────────────────────────────────────────


def turbine(paint):
    kit = Kit()
    kit.box((0, 0, 0.2), (6, 6, 2.4), SHADE, 0.8)
    kit.tube([(0, 0, 1), (0, 0, 26), (0, 0, 47)], [1.5, 1.05, 0.7], SHELL, 8)
    kit.tube([(0, 0, 30), (0, 0, 31.2)], [1.04, 1.02], ORANGE, 8)
    kit.box((0, 0.9, 47.4), (1.9, 5.4, 2.0), SHELL, 0.8)
    kit.box((0, 3.2, 48.9), (0.2, 1.4, 1.6), ORANGE, 0.5)
    kit.done('turbine', paint)
    kit = Kit()
    kit.tube([(0, -0.7, 0), (0, -0.2, 0), (0, 0.4, 0)], [0.3, 0.8, 0.8], SHADE, 8)
    for blade in range(3):
        turn = Matrix.Rotation(blade * 2 * math.pi / 3, 3, 'Y')
        shape = [(0.5, 0.42, 0), (3.2, 1.25, 0.12), (9, 0.95, 0.05), (16, 0.6, 0), (19.2, 0.4, 0), (22.5, 0.06, -0.05)]
        for (r0, w0, o0), (r1, w1, o1) in zip(shape, shape[1:]):
            low = [turn @ Vector(p) for p in ((-w0 * 0.35, -0.14, r0), (w0 * 0.65, 0.02 + o0, r0), (0, 0.16, r0))]
            high = [turn @ Vector(p) for p in ((-w1 * 0.35, -0.1, r1), (w1 * 0.65, 0.02 + o1, r1), (0, 0.1, r1))]
            kit.block((low, high), ORANGE if r0 == 16 else SHELL)
    kit.done('rotor', paint)


def mirror(paint):
    """A heliostat, four panes turned to the sun of the demo."""
    kit = Kit()
    kit.tube([(0, 0, -1), (0, 0, 3.1)], [0.34, 0.24], SHADE, 6)
    tilt = Matrix.Rotation(math.radians(-34), 3, 'X')
    for i in (-1, 1):
        for k in (-1, 1):
            middle = Vector((i * 1.75, 0, k * 1.2))
            flat = [Vector((sx * 1.68, 0, sz * 1.13)) + middle for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            back = [tilt @ (p + Vector((0, 0.16, 0))) + Vector((0, 0, 3.3)) for p in flat]
            front = [tilt @ (p + Vector((0, -0.04, 0))) + Vector((0, 0, 3.3)) for p in flat]
            kit.block((back, front), STEEL, MIRROR)
    kit.done('mirror', paint)


def pylon(paint):
    """What carries the cables: two legs that meet, an arm across; the cables lie at 30 metres, 3.4 to each side."""
    kit = Kit()
    for side in (-1, 1):
        kit.block(([(side * 4.6 - 0.9, -1.4, -3), (side * 4.6 + 0.9, -1.4, -3), (side * 4.6 + 0.9, 1.4, -3), (side * 4.6 - 0.9, 1.4, -3)],
                   [(side * 1.0 - 0.6, -0.8, 27), (side * 1.0 + 0.6, -0.8, 27), (side * 1.0 + 0.6, 0.8, 27), (side * 1.0 - 0.6, 0.8, 27)]), SHELL)
    kit.box((0, 0, 11.5), (6.2, 1.2, 1.2), SHADE)
    kit.box((0, 0, 28), (9, 1.8, 2.2), SHELL, 0.86)
    kit.box((0, 0, 29.6), (3.2, 2.4, 1.4), ORANGE, 0.7)
    for side in (-1, 1):
        kit.box((side * 3.4, 0, 29.5), (0.7, 3.4, 0.9), STEEL, 0.8)
    kit.done('pylon', paint)


def husk(paint):
    """What is left of a turbine in the badland: the mast snapped, one blade hanging."""
    kit = Kit()
    kit.tube([(0, 0, -3), (0.4, 0, 12), (0.2, 0.1, 21)], [1.5, 1.2, 1.1], RUST, 7)
    kit.tube([(0.2, 0.1, 20.6), (4.5, 1, 24.5), (13, 3.4, 15), (18, 4.6, 5)], [1.05, 0.95, 0.75, 0.7], RUST, 7)
    kit.block(([(17, 3.6, 5), (18.6, 3.8, 5), (18.2, 5.4, 5.4), (16.8, 5.2, 5.4)], [(23, 2, -2), (24, 2.2, -2), (23.4, 2.8, -1), (22.8, 2.6, -1)]), SHADE)
    kit.block(([(0.2, -1.2, 19), (1.2, -1.2, 19), (1.2, -0.8, 19), (0.2, -0.8, 19)], [(-5.4, -3.4, -2), (-4.6, -3.4, -2), (-4.6, -3.2, -2), (-5.4, -3.2, -2)]), SHADE)
    kit.done('husk', paint)


# name: height in metres, triangles left, the side of its picture, how much of it stands below the ground
GENERATED = {
    'tower': (64, 5000, 1024, 0),
    'farm': (15, 5000, 1024, 0.6),
    'pine': (12, 2200, 512, 0.2),
    'cypress': (15, 900, 512, 0.2),
    'cabin': (6.4, 2600, 512, 0),
}


# what pulls the greens of the trees together with those of the fields
TINTS = {'pine': (0.62, 0.82, 0.72), 'cypress': (0.8, 0.92, 0.85)}


def generated(name, height, triangles, side, sunk):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(RAW, f'{name}.glb'))
    new = [thing for thing in bpy.data.objects if thing not in before]
    meshes = [thing for thing in new if thing.type == 'MESH']
    bpy.ops.object.select_all(action='DESELECT')
    for thing in meshes:
        world = thing.matrix_world.copy()
        thing.parent = None
        thing.data.transform(world)
        thing.matrix_world = Matrix()
        thing.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    thing = bpy.context.view_layer.objects.active
    for other in new:
        if other.name in bpy.data.objects and other != thing and other.type != 'MESH':
            bpy.data.objects.remove(other)
    corners = [v.co for v in thing.data.vertices]
    low = Vector(min(c[i] for c in corners) for i in range(3))
    high = Vector(max(c[i] for c in corners) for i in range(3))
    size = height / (high.z - low.z)
    # a tree stands where its trunk does, a house in the middle of its walls
    foot = [c for c in corners if c.z < low.z + 0.06 * (high.z - low.z)]
    middle = sum(foot, Vector()) / len(foot) if name in ('pine', 'cypress') else (low + high) / 2
    thing.data.transform(Matrix.Translation((0, 0, -sunk)) @ Matrix.Scale(size, 4) @ Matrix.Translation((-middle.x, -middle.y, -low.z)))
    count = sum(len(p.vertices) - 2 for p in thing.data.polygons)
    if count > triangles:
        thin = thing.modifiers.new('thin', 'DECIMATE')
        thin.ratio = triangles / count
        bpy.ops.object.modifier_apply(modifier='thin')
    thing.name = thing.data.name = name
    material = thing.data.materials[0]
    material.name = name
    shader = next(node for node in material.node_tree.nodes if node.type == 'BSDF_PRINCIPLED')
    # the picture comes as light the thing gives off, with the ink and the shade in it: here it is its colour
    picture = next(node for node in material.node_tree.nodes if node.type == 'TEX_IMAGE' and node.image)
    for link in list(material.node_tree.links):
        if link.to_node == shader:
            material.node_tree.links.remove(link)
    shader.inputs['Emission Color'].default_value = (0, 0, 0, 1)
    material.node_tree.links.new(picture.outputs['Color'], shader.inputs['Base Color'])
    image = picture.image
    image.scale(side, side)
    if name in TINTS:
        pixels = np.empty(side * side * 4, np.float32)
        image.pixels.foreach_get(pixels)
        image.pixels.foreach_set((pixels.reshape(-1, 4) * np.array((*TINTS[name], 1), np.float32)).ravel())
    image.name = name
    image.pack()
    return thing


def export(names, file):
    bpy.ops.object.select_all(action='DESELECT')
    for name in names:
        bpy.data.objects[name].select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT, file), export_format='GLB', use_selection=True, export_vertex_color='ACTIVE',
        export_all_vertex_colors=False,
        export_normals=True, export_texcoords=True, export_tangents=False, export_yup=True, export_image_format='WEBP',
        export_image_quality=82, export_animations=False, export_cameras=False, export_lights=False, export_extras=False)


def main():
    bpy.ops.wm.read_homefile(use_empty=True, use_factory_startup=True)
    paint = bpy.data.materials.new('painted')
    cloth = bpy.data.materials.new('cloth')
    cloth.use_backface_culling = paint.use_backface_culling = False
    glider(paint, cloth)
    turbine(paint)
    mirror(paint)
    pylon(paint)
    husk(paint)
    for name, how in GENERATED.items():
        if os.path.exists(os.path.join(RAW, f'{name}.glb')):
            generated(name, *how)
    export(['frame', 'cloth'], 'glider.glb')
    export([o.name for o in bpy.data.objects if o.type == 'MESH' and o.name not in ('frame', 'cloth')], 'things.glb')
    for thing in bpy.data.objects:
        if thing.type == 'MESH':
            print(thing.name, sum(len(p.vertices) - 2 for p in thing.data.polygons), [round(v, 1) for v in thing.dimensions])


main()
