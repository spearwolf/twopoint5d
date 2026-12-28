"""A drawing in relief: its outline as a mesh, thicker the farther a place lies from the rim, painted with the drawing from both
sides."""

import os

import bmesh
import bpy
import numpy as np

import stage  # noqa: F401
import kit


def drawing(name, width):
    """`raw/<name>.webp` as rgb, scaled to `width` columns and its first row on top, and where there is paint, 0 to 1."""
    picture = bpy.data.images.load(os.path.join(kit.RAW, f'{name}.webp'))
    height = round(width * picture.size[1] / picture.size[0])
    picture.scale(width, height)
    rgba = np.empty(width * height * 4, dtype=np.float32)
    picture.pixels.foreach_get(rgba)
    bpy.data.images.remove(picture)
    rgba = rgba.reshape(height, width, 4)[::-1]
    rgb = rgba[..., :3]
    if rgba[..., 3].min() < 0.5:
        return rgb, rgba[..., 3]
    paper = np.median(rgb[:20].reshape(-1, 3), axis=0)
    return rgb, np.clip((np.abs(rgb - paper).max(axis=2) - 0.08) / 0.16, 0, 1)


def blurred(a, rounds=1):
    for _ in range(rounds):
        for axis in (0, 1):
            a = (np.roll(a, 1, axis) + 2 * a + np.roll(a, -1, axis)) / 4
    return a


def depth_of(inside):
    """How many pixels each place lies inside the outline."""
    left = inside.copy()
    depth = np.zeros(inside.shape)
    while left.any():
        depth += left
        smaller = left.copy()
        for axis in (0, 1):
            smaller &= np.roll(left, 1, axis) & np.roll(left, -1, axis)
        left = smaller
    return depth


def largest_patch(work):
    """Deletes everything but the patch with the most vertices: the rest are specks of the drawing."""
    seen, largest = set(), []
    for start in work.verts:
        if start in seen:
            continue
        patch, queue = [], [start]
        seen.add(start)
        while queue:
            at = queue.pop()
            patch.append(at)
            for edge in at.link_edges:
                other = edge.other_vert(at)
                if other not in seen:
                    seen.add(other)
                    queue.append(other)
        if len(patch) > len(largest):
            largest = patch
    kept = set(largest)
    bmesh.ops.delete(work, geom=[v for v in work.verts if v not in kept], context='VERTS')


def relief(name, rgb, paint, place, triangles, ink=(0.05, 0.045, 0.05)):
    """The mesh. `place(x, y, depth)` answers for the pixels of the drawing, all as arrays: how far to the side and how thick, along
    the body and up, in metres, and, if the page moves it, a colour of three channels and a second uv."""
    height, width = paint.shape
    soft = blurred(paint)
    inside = soft > 0.5
    depth = blurred(depth_of(inside), 2)
    grow_y, grow_x = np.gradient(soft)
    keep = inside.copy()
    for axis in (0, 1):
        keep |= np.roll(keep, 1, axis) | np.roll(keep, -1, axis)
    index = -np.ones(paint.shape, dtype=int)
    rows, columns = np.nonzero(keep)
    index[rows, columns] = np.arange(len(rows))
    x, y = columns.astype(float), rows.astype(float)
    # a corner outside the outline moves onto it, up the slope of the paint
    slope = np.maximum(np.hypot(grow_x[rows, columns], grow_y[rows, columns]), 1e-4)
    way = np.minimum(np.clip(0.5 - soft[rows, columns], 0, None) / np.maximum(slope, 0.05), 1.2) / slope
    x += grow_x[rows, columns] * way
    y += grow_y[rows, columns] * way

    side, thick, along, up, moved, second = place(x, y, np.where(inside[rows, columns], depth[rows, columns], 0))
    n = len(x)
    # ahead is -y in Blender, which the export makes +z
    corners = np.concatenate([np.stack([side + thick, along, up], axis=1), np.stack([side - thick, along, up], axis=1)])
    a, b, c, d = index[:-1, :-1], index[:-1, 1:], index[1:, 1:], index[1:, :-1]
    touched = inside[:-1, :-1] | inside[:-1, 1:] | inside[1:, 1:] | inside[1:, :-1]
    whole = (a >= 0) & (b >= 0) & (c >= 0) & (d >= 0) & touched
    quads = np.stack([a[whole], b[whole], c[whole], d[whole]], axis=1)

    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(corners.tolist(), [], np.concatenate([quads[:, ::-1], quads + n]).tolist())
    corner = np.empty(len(mesh.loops), dtype=int)
    mesh.loops.foreach_get('vertex_index', corner)
    of = corner % n
    first = mesh.uv_layers.new(name='paint')
    first.data.foreach_set('uv', np.stack([(x[of] + 0.5) / width, 1 - (y[of] + 0.5) / height], axis=1).ravel())
    if second is not None:
        # the export turns the second coordinate of a uv over
        extra = mesh.uv_layers.new(name='second')
        extra.data.foreach_set('uv', np.stack([second[of, 0], 1 - second[of, 1]], axis=1).ravel())
    if moved is not None:
        colour = mesh.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
        colour.data.foreach_set('color', np.tile(np.column_stack([moved, np.ones(n)]), (2, 1)).ravel())
        mesh.color_attributes.active_color = colour

    made = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(made)
    work = bmesh.new()
    work.from_mesh(mesh)
    bmesh.ops.remove_doubles(work, verts=work.verts, dist=1e-6)
    largest_patch(work)
    work.to_mesh(mesh)
    work.free()
    kit.thin(made, triangles)
    mesh.shade_smooth()

    # the paper around the outline takes the ink, or a pale rim would be filtered into it
    inked = bpy.data.images.new(name, width, height)
    filled = np.where(inside[..., None], rgb, np.array(ink))
    inked.pixels.foreach_set(np.concatenate([filled, np.ones((height, width, 1))], axis=2)[::-1].astype(np.float32).ravel())
    inked.pack()
    mesh.materials.append(kit.material(name, inked))
    return made
