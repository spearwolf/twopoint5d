"""The body of the unicorn: the raw model of Pixal3D stood upright, its neck and head turned straight, made
symmetric from its left half, without its horn, at 1.62 m to the withers.

In Blender the unicorn looks along -Y, its left is +X, up is +Z, the soles stand on z = 0. The file has it look
along +Z with y up.
"""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

WITHERS = 1.62


def smooth(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def coords(mesh):
    co = np.empty(len(mesh.vertices) * 3)
    mesh.vertices.foreach_get('co', co)
    return co.reshape(-1, 3)


def object_of(name, points, faces):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(p) for p in points], [], [tuple(f) for f in faces])
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def turned(axis, angle):
    return np.array(Matrix.Rotation(angle, 3, axis))


def mirror_plane(points, faces, mask, start):
    """The plane that maps the part `mask` of a surface best onto itself: a point of it and its normal, to the left."""
    surface = BVHTree.FromPolygons(points.tolist(), faces.tolist())
    middle = points[mask].mean(0)
    some = points[mask]
    some = some[np.random.default_rng(1).permutation(len(some))[:700]]

    def normal(p):
        return turned('Z', p[0]) @ turned('Y', p[1]) @ np.array([1.0, 0, 0])

    def cost(p):
        n = normal(p)
        mirrored = some - 2 * ((some - middle - n * p[2]) @ n)[:, None] * n
        return float(np.mean([min(0.05, surface.find_nearest(Vector(v))[3]) ** 2 for v in mirrored]))

    p, step = np.array(start, float), np.array([0.2, 0.1, 0.02])
    best = cost(p)
    while step[0] > 0.0015:
        better = False
        for i in range(3):
            for sign in (1, -1):
                q = p.copy()
                q[i] += sign * step[i]
                c = cost(q)
                if c < best:
                    best, p, better = c, q, True
        if not better:
            step /= 2
    n = normal(p)
    return middle + n * p[2], n


def stand_upright(points, faces):
    """The trunk's mirror plane becomes x = 0, the soles level and z = 0, the withers 1.62 m high."""
    y, z = points[:, 1], points[:, 2]
    at, left = mirror_plane(points, faces, (y > -0.15) & (y < 0.35) & (z > -0.12), (-0.2, 0, 0))
    # `left` points to the side of -x of the raw model when the fit says so
    ahead = np.cross(np.array([0, 0, 1.0]), left)
    ahead /= np.linalg.norm(ahead)
    up = np.cross(left, ahead)
    points = (points - at) @ np.stack([left, ahead, up], 1)

    def sole(front, side):
        y, x = points[:, 1], points[:, 0]
        leg = points[(points[:, 2] < points[:, 2].min() + 0.12) & ((y < 0.1) == front) & ((x > 0) == side)]
        return leg[leg[:, 2] < leg[:, 2].min() + 0.012].mean(0)

    front = (sole(True, True) + sole(True, False)) / 2
    back = (sole(False, True) + sole(False, False)) / 2
    points = points @ turned('X', -math.atan2(back[2] - front[2], back[1] - front[1])).T
    points[:, 2] -= points[:, 2].min()
    return points


def straighten_neck(points, faces):
    """
    Turns the neck and the head back into the plane of the trunk, more and more from the withers to the poll. The
    horn does not count: it stood askew on the head.
    """
    size = 0.86
    # the way up the neck: 0 at the withers, 1 at the poll
    a, b = np.array([-0.17, 0.60 * size]), np.array([-0.36, 0.86 * size])
    way = b - a
    share = ((points[:, 1:] - a) @ way) / (way @ way)
    neck = points[:, 1] < -0.02
    stops = [(0.0, None)]
    start = (0.1, 0, 0)
    for low, high in ((0.2, 0.55), (0.45, 0.8), (0.86, 9)):
        mask = neck & (share > low) & (share < high) & ~((points[:, 2] > 0.71) & (points[:, 1] < -0.385))
        at, normal = mirror_plane(points, faces, mask, start)
        start = (math.atan2(normal[1], normal[0]), -math.asin(normal[2]), 0)
        stops.append((float(np.median(share[mask])), (at, normal)))
    print('neck', [(round(s, 2), None if v is None else np.round(np.degrees([math.atan2(v[1][1], v[1][0]), math.asin(v[1][2])]), 1).tolist()) for s, v in stops])
    # for every stop the shift and the turns that bring its plane to x = 0
    xs, yaw, roll, shift, pivot = [], [], [], [], []
    for s, v in stops:
        xs.append(s)
        if v is None:
            yaw.append(0), roll.append(0), shift.append(0), pivot.append([0, 0, 0])
            continue
        at, n = v
        yaw.append(math.atan2(n[1], n[0]))
        roll.append(math.asin(n[2]))
        shift.append(at[0])
        pivot.append(at)
    pivot[0] = pivot[1]
    share = np.where(neck, np.clip(share, 0, 1), 0)
    share = smooth(0, 1, share) * 0.4 + share * 0.6
    look = lambda values: np.interp(share, xs, values)
    pivots = np.stack([look([p[k] for p in pivot]) for k in range(3)], 1)
    q = points - pivots
    c, s = np.cos(-look(yaw)), np.sin(-look(yaw))
    q = np.stack([q[:, 0] * c - q[:, 1] * s, q[:, 0] * s + q[:, 1] * c, q[:, 2]], 1)
    c, s = np.cos(look(roll)), np.sin(look(roll))
    q = np.stack([q[:, 0] * c + q[:, 2] * s, q[:, 1], -q[:, 0] * s + q[:, 2] * c], 1)
    pivots[:, 0] -= look(shift)
    return q + pivots


def left_half(points, faces):
    """The left half as a mesh to edit, without scraps the cut leaves of the right one."""
    bm = bmesh.new()
    verts = [bm.verts.new(p) for p in points]
    for f in faces:
        bm.faces.new([verts[i] for i in f])
    bmesh.ops.bisect_plane(
        bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0), plane_no=(1, 0, 0), clear_inner=True, dist=1e-5
    )
    islands, seen = [], set()
    for v in bm.verts:
        if v in seen:
            continue
        island, stack = [], [v]
        seen.add(v)
        while stack:
            w = stack.pop()
            island.append(w)
            for e in w.link_edges:
                u = e.other_vert(w)
                if u not in seen:
                    seen.add(u)
                    stack.append(u)
        islands.append(island)
    islands.sort(key=len)
    for island in islands[:-1]:
        bmesh.ops.delete(bm, geom=island, context='VERTS')
    for v in bm.verts:
        if abs(v.co.x) < 1e-4:
            v.co.x = 0
    return bm


def mirrored(bm):
    bmesh.ops.mirror(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], matrix=Matrix.Identity(4), merge_dist=1e-5, axis='X')
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)


def soften(bm, weight, times, factor=0.5):
    """Smooths every vertex by `weight(co)`, keeping what is at 0 where it is."""
    verts = [(v, w) for v, w in ((v, weight(v.co)) for v in bm.verts) if w > 0.001]
    for _ in range(times):
        moved = []
        for v, w in verts:
            around = Vector((0, 0, 0))
            for e in v.link_edges:
                around += e.other_vert(v).co
            moved.append(v.co.lerp(around / len(v.link_edges), factor * w))
        for (v, _), co in zip(verts, moved):
            v.co = co


def cut_horn(bm):
    """Takes the horn off and closes the forehead."""
    foot, out = Vector((0, -0.4045, 0.7175)), Vector((0, -0.886, 0.463))
    horn = [v for v in bm.verts if (v.co - foot).dot(out) > -0.0025 and (v.co - foot).length < 0.05]
    bmesh.ops.delete(bm, geom=horn, context='VERTS')
    filled = bmesh.ops.triangle_fill(bm, edges=[e for e in bm.edges if e.is_boundary], use_beauty=True)
    new = [g for g in filled['geom'] if isinstance(g, bmesh.types.BMEdge)]
    bmesh.ops.subdivide_edges(bm, edges=new, cuts=3, use_grid_fill=True)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    soften(bm, lambda co: 1 - float(smooth(0.024, 0.04, (co - foot).length)), 40)


# where the eye of the left sits, in units of the raw model, and which way it looks
EYE = Vector((0.0475, -0.3925, 0.6845))


def within(value, low, high, edge):
    return float(smooth(low - edge, low, value) * (1 - smooth(high, high + edge, value)))


def sculpt(bm):
    """The seam, the sockets of the eyes, a straighter back and level fore hooves."""
    soften(bm, lambda co: 1 - float(smooth(0.004, 0.013, abs(co.x))), 30)
    # the breastbone: the raw model had its cleft beside the middle
    soften(bm, lambda co: (1 - float(smooth(0.012, 0.03, abs(co.x)))) * within(co.y, -0.35, -0.1, 0.02) * within(co.z, 0.3, 0.52, 0.03), 60)

    def socket(co):
        d = Vector((0, (co.y - EYE.y) / 1.25, co.z - EYE.z)).length
        return (1 - float(smooth(0.014, 0.034, d))) if abs(co.x) > 0.022 else 0

    soften(bm, socket, 50)
    for v in bm.verts:
        y, z = v.co.y, v.co.z
        # the back sags less
        lift = within(y, 0.0, 0.1, 0.13) * float(smooth(0.3, 0.52, z)) * 0.012
        v.co.z += lift
    for front in (True, False):
        for side in (1, -1):
            hoof = [v for v in bm.verts if v.co.z < 0.09 and (v.co.y < 0.05) == front and v.co.x * side > 0]
            level(hoof)


def level(hoof):
    """Turns a hoof flat onto the ground, the fetlock above it stays."""
    sole = np.array([v.co for v in hoof if v.co.z < 0.03])
    toe, heel = sole[sole[:, 1].argmin()], sole[sole[:, 1].argmax()]

    def under(y):
        return min(v.co.z for v in hoof if abs(v.co.y - y) < 0.006)

    slope = math.atan2(under(heel[1] - 0.008) - under(toe[1] + 0.012), heel[1] - toe[1] - 0.02)
    about = Vector((0, (toe[1] + heel[1]) / 2, 0.045))
    for v in hoof:
        w = 1 - float(smooth(0.035, 0.07, v.co.z))
        v.co = about + Matrix.Rotation(-slope * w, 3, 'X') @ (v.co - about)
    low = min(v.co.z for v in hoof)
    for v in hoof:
        v.co.z -= low * (1 - float(smooth(0.03, 0.09, v.co.z)))
        # the sole is a plane
        if v.co.z < 0.004:
            v.co.z = 0


def in_metres(bm):
    """1.62 m to the withers, the origin under the middle of the trunk. Answers the matrix that does it."""
    top = max(v.co.z for v in bm.verts if abs(v.co.y + 0.13) < 0.01 and abs(v.co.x) < 0.02)
    scale = WITHERS / top
    matrix = Matrix.Scale(scale, 4) @ Matrix.Translation((0, -0.062, 0))
    bmesh.ops.transform(bm, matrix=matrix, verts=bm.verts)
    print('scale', scale)
    return matrix


def body(raw):
    """The high-resolution body out of the raw file, as a mesh to edit, and the matrix from its units to metres."""
    bpy.ops.import_scene.gltf(filepath=raw)
    obj = bpy.context.selected_objects[0]
    points = coords(obj.data) @ np.array(obj.matrix_world)[:3, :3].T
    faces = np.array([p.vertices[:] for p in obj.data.polygons])
    bpy.data.objects.remove(obj)
    # the raw unicorn looks along -X
    points = np.stack([-points[:, 1], points[:, 0], points[:, 2]], 1)
    points = stand_upright(points, faces)
    for _ in range(2):
        points = straighten_neck(points, faces)
    bm = left_half(points, faces)
    mirrored(bm)
    cut_horn(bm)
    sculpt(bm)
    return bm, in_metres(bm)


def sealed(bm):
    """Closes the pinholes the cut along the middle left."""
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-5)
    rim = [e for e in bm.edges if e.is_boundary]
    if rim:
        bmesh.ops.holes_fill(bm, edges=rim, sides=12)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])


HEAD_TEXELS = 1.75


def low_body(bm, triangles):
    """
    The body to draw: the left half decimated, unwrapped with a larger share for the head, and mirrored, so that both
    sides share their pixels. Its UVs leave the lowest eighth of the picture to the swatches.
    """
    half = bm.copy()
    gone = [f for f in half.faces if f.calc_center_median().x < 0]
    bmesh.ops.delete(half, geom=gone, context='FACES')
    mesh = bpy.data.meshes.new('body')
    half.to_mesh(mesh)
    half.free()
    obj = bpy.data.objects.new('body', mesh)
    bpy.context.scene.collection.objects.link(obj)
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    modifier = obj.modifiers.new('fewer', 'DECIMATE')
    modifier.ratio = triangles / 2 / len(mesh.polygons)
    bpy.ops.object.modifier_apply(modifier='fewer')

    edit = bmesh.new()
    edit.from_mesh(mesh)
    for v in edit.verts:
        if v.is_boundary:
            v.co.x = 0
    edit.to_mesh(mesh)
    edit.free()
    is_head = lambda c: -c.y > 1.02 and c.z > 1.55
    mesh.uv_layers.new(name='uv')
    bpy.ops.object.mode_set(mode='EDIT')
    for head in (True, False):
        edit = bmesh.from_edit_mesh(mesh)
        for f in edit.faces:
            f.select_set(is_head(f.calc_center_median()) == head)
        bmesh.update_edit_mesh(mesh)
        bpy.ops.uv.smart_project(angle_limit=math.radians(72), island_margin=0.0, area_weight=0.6)
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    edit = bmesh.from_edit_mesh(mesh)
    uv = edit.loops.layers.uv.active
    for f in edit.faces:
        if is_head(f.calc_center_median()):
            for loop in f.loops:
                loop[uv].uv *= HEAD_TEXELS
    bmesh.update_edit_mesh(mesh)
    bpy.ops.uv.pack_islands(rotate=True, margin_method='FRACTION', margin=0.004)
    bpy.ops.object.mode_set(mode='OBJECT')
    for loop in mesh.uv_layers[0].data:
        loop.uv = (loop.uv[0], 0.125 + loop.uv[1] * 0.875)
    modifier = obj.modifiers.new('both', 'MIRROR')
    modifier.merge_threshold = 1e-4
    bpy.ops.object.modifier_apply(modifier='both')
    for p in mesh.polygons:
        p.use_smooth = True
    return obj
