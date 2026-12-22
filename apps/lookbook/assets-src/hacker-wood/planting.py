"""Where the trees of hacker-wood stand: a black thicket around the clearing and the lane of the camera.

The clearing in the middle is the hacker's; the lane runs around it. The camera looks inwards, over the clearing at the
wall of trees behind it, so the wood is thickest there, right from the lane's outer edge; between the lane and the
clearing only a few thin trees stand, which pass before the picture as black bars. The lane's figures are those of
`cameraPath.ts` and of README.md.
"""

import math
import random

import bpy
import numpy as np
from mathutils import Quaternion, Vector

SEED = 20261222
UP = Vector((0, 0, 1))

LANE_RADIUS, LANE_SWING, LANE_LOBES, LANE_SAMPLES = 13, 3, 3, 720
CLEARING_RADIUS = 7
WOOD_RADIUS = 95
RIM = 20  # the density falls off over the last 20 m of the disc
GROVE = 18  # the cell of the grove noise, metres
SCALE = (0.85, 1.2)
INSIDE = 0.035  # the share of the darts inside the lane that may stand there, thin species only
THIN = ('clawtree', 'skullstalks')

# the trees with a face that stand in the front row: species, θ on the lane, metres outside it
FACES = (
    ('mawtree', 0.05, 5.0), ('hollowtree', 0.42, 3.4), ('mawtree', 1.25, 4.6), ('mawtree', 2.35, 5.0),
    ('hollowtree', 2.95, 3.0), ('mawtree', 4.17, 4.6), ('hollowtree', 4.55, 3.2), ('mawtree', 5.25, 5.0), ('hollowtree', 6.06, 3.2),
)

# species: straight copies, the tilted ones' angles in degrees, the least gap, the clearance off the lane, metres
SPECIES = {
    'mawtree': (118, (10, 13), 6, 3.8),
    'hollowtree': (419, (12,), 3, 2.2),
    'skullstalks': (398, (12, 16), 2, 1.6),
    'clawtree': (2300, (), 1.5, 1.5),
}


def lerp(a, b, t):
    return a + (b - a) * t


def smoothstep(a, b, x):
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def wall(r):
    """How dense the wood is `r` metres from the middle, 0 to 1: a wall around the clearing, half as dense behind it, where
    the mist hides it, thinning out over the rim."""
    return lerp(1, 0.4, smoothstep(30, 48, r)) * smoothstep(WOOD_RADIUS, WOOD_RADIUS - RIM, r)


def lane_points():
    """The lane as a closed polyline of `LANE_SAMPLES` points, (x, z)."""
    out = []
    for k in range(LANE_SAMPLES):
        theta = 2 * math.pi * k / LANE_SAMPLES
        r = LANE_RADIUS + LANE_SWING * math.sin(LANE_LOBES * theta)
        out.append((r * math.cos(theta), r * math.sin(theta)))
    return np.array(out)


LANE = lane_points()
LANE_NEXT = np.roll(LANE, -1, axis=0)
LANE_SPAN = LANE_NEXT - LANE
LANE_SPAN_SQ = (LANE_SPAN**2).sum(axis=1)


def lane_distance(x, z):
    """The ground distance from (x, z) to the lane, the nearest of its segments."""
    d = np.array((x, z)) - LANE
    t = np.clip((d * LANE_SPAN).sum(axis=1) / LANE_SPAN_SQ, 0, 1)
    return float(np.sqrt(((d - LANE_SPAN * t[:, None]) ** 2).sum(axis=1)).min())


def lane_at(theta):
    """The point of the lane at θ and its outward normal, (x, z)."""
    r = LANE_RADIUS + LANE_SWING * math.sin(LANE_LOBES * theta)
    dr = LANE_SWING * LANE_LOBES * math.cos(LANE_LOBES * theta)
    p = Vector((r * math.cos(theta), r * math.sin(theta)))
    tangent = Vector((dr * math.cos(theta) - r * math.sin(theta), dr * math.sin(theta) + r * math.cos(theta))).normalized()
    normal = Vector((tangent.y, -tangent.x))
    return p, normal if normal.dot(p) > 0 else -normal


class Grove:
    """Value noise with a cell of `GROVE` metres, 0 to 1, its lattice drawn from the planting's random."""

    def __init__(self, rng):
        n = int(WOOD_RADIUS / GROVE) + 2
        self.n = n
        self.values = [[rng.random() for _ in range(2 * n + 1)] for _ in range(2 * n + 1)]

    def __call__(self, x, z):
        fx, fz = x / GROVE + self.n, z / GROVE + self.n
        i, j = int(math.floor(fx)), int(math.floor(fz))
        u, v = smoothstep(0, 1, fx - i), smoothstep(0, 1, fz - j)
        row = self.values
        return lerp(lerp(row[i][j], row[i + 1][j], u), lerp(row[i][j + 1], row[i + 1][j + 1], u), v)


class Stand:
    """The trees set out so far, by a grid of cells for the gap test."""

    CELL = 7.0

    def __init__(self):
        self.cells = {}
        self.trees = []

    def free(self, x, z, gap):
        cx, cz = int(math.floor(x / self.CELL)), int(math.floor(z / self.CELL))
        for i in range(cx - 1, cx + 2):
            for j in range(cz - 1, cz + 2):
                for ox, oz, other in self.cells.get((i, j), ()):
                    if math.hypot(x - ox, z - oz) < (gap + other) / 2:
                        return False
        return True

    def add(self, tree, gap):
        x, z = tree['x'], tree['z']
        self.cells.setdefault((int(math.floor(x / self.CELL)), int(math.floor(z / self.CELL))), []).append((x, z, gap))
        self.trees.append(tree)


def set_out():
    """The places of every copy: the tilted copies, the faces of the front row and the ones that brush the lane first, set where the camera
    passes them, then the rest by darts — inside the disc, its rim thinning, out of the clearing
    and the lane, each species where its grove noise is high, every two trees at least the mean of their gaps
    apart. A tree is a dict of `species`, `x`, `z` (three.js's ground plane), `yaw`, `scale` and, tilted, `tilt`
    (degrees) and `lean` (the ground direction its top leans towards, as an angle)."""
    rng = random.Random(SEED)
    stand = Stand()

    def put(species, x, z, **extra):
        _, _, gap, clearance = SPECIES[species]
        r = math.hypot(x, z)
        assert CLEARING_RADIUS <= r <= WOOD_RADIUS, f'{species} at ({x:.1f}, {z:.1f}) out of the wood'
        assert lane_distance(x, z) >= clearance, f'{species} at ({x:.1f}, {z:.1f}) on the lane'
        if not stand.free(x, z, gap):
            return False
        stand.add({'species': species, 'x': x, 'z': z, 'yaw': rng.uniform(-math.pi, math.pi), 'scale': rng.uniform(*SCALE), **extra}, gap)
        return True

    # the tilted copies, 4 to 10 m outside the lane: (species, θ, off, turn: which way along the lane the top leans)
    tilted = (
        ('mawtree', 0.7, 6.0, 1),
        ('mawtree', 3.5, 6.5, -1),
        ('hollowtree', 4.9, 5.0, 1),
        ('skullstalks', 1.9, 4.6, -1),
        ('skullstalks', 5.8, 4.8, 1),
    )
    tilts = {name: list(SPECIES[name][1]) for name in SPECIES}
    for species, theta, off, turn in tilted:
        p, normal = lane_at(theta)
        q = p + normal * off
        # the top leans across the line of sight from the lane, a little towards it
        to_lane = -normal
        direction = (to_lane * 0.4 + Vector((-to_lane.y, to_lane.x)) * turn).normalized()
        tilt = tilts[species].pop(0)
        assert 4 <= lane_distance(q.x, q.y) <= 10, f'tilted {species} {lane_distance(q.x, q.y):.2f} m off the lane'
        if not put(species, q.x, q.y, tilt=tilt, lean=math.atan2(direction.y, direction.x)):
            raise AssertionError(f'no place for the tilted {species} at θ {theta}')

    # the copies the flight brushes past, between their clearance and clearance + 1 m off the lane
    brushing = (('clawtree', 0.15, 1), ('skullstalks', 0.95, 1), ('clawtree', 2.0, 1), ('skullstalks', 2.75, 1),
                ('clawtree', 3.1, 1), ('skullstalks', 3.85, 1), ('clawtree', 4.4, 1), ('skullstalks', 5.4, 1))
    # the faces of the wood look at the clearing: mawtrees and hollowtrees right behind the lane, turned to the middle
    for species, theta, off in FACES:
        p, normal = lane_at(theta)
        q = p + normal * off
        assert put(species, q.x, q.y, yaw=math.atan2(-q.x, -q.y)), f'no place for the {species} at θ {theta}'
    for species, theta, side in brushing:
        clearance = SPECIES[species][3]
        p, normal = lane_at(theta)
        for off in (0.5, 0.35, 0.65, 0.25, 0.8):
            q = p + normal * (side * (clearance + off))
            if clearance + 0.1 <= lane_distance(q.x, q.y) <= clearance + 0.9 and put(species, q.x, q.y):
                break
        else:
            raise AssertionError(f'no place for the {species} that brushes the lane at θ {theta}')

    # the rest, by darts
    for species, (straight, angles, gap, clearance) in SPECIES.items():
        grove = Grove(rng)
        want = straight + len(angles)
        have = sum(1 for t in stand.trees if t['species'] == species)
        tries = 0
        while have < want:
            tries += 1
            assert tries < 80_000, f'{species}: only {have} of {want} placed'
            r = WOOD_RADIUS * math.sqrt(rng.random())
            a = rng.uniform(0, 2 * math.pi)
            x, z = r * math.cos(a), r * math.sin(a)
            if r < CLEARING_RADIUS or rng.random() > wall(r):
                continue
            if r > 34 and rng.random() > 0.3 + 0.7 * smoothstep(0.25, 0.7, grove(x, z)):
                continue
            inside = r < LANE_RADIUS + LANE_SWING * math.sin(LANE_LOBES * a)
            if inside and (species not in THIN or rng.random() > INSIDE):
                continue
            # the lane lies 10 to 16 m from the middle; farther off no point needs the exact distance
            if r - 16 < clearance and lane_distance(x, z) < clearance:
                continue
            if put(species, x, z):
                have += 1
        print(f'{species}: {have} copies after {tries} darts')
    return stand.trees


def plant(meshes):
    """An empty per species at the origin, its copies linked duplicates of the species' mesh as its children, named
    `<species>.<nnnn>` so they sort in the order they were set out."""
    trees = set_out()
    for name in SPECIES:
        holder = bpy.data.objects.new(name, None)
        bpy.context.scene.collection.objects.link(holder)
        copies = [t for t in trees if t['species'] == name]
        for i, tree in enumerate(copies):
            obj = bpy.data.objects.new(f'{name}.{i:04d}', meshes[name])
            bpy.context.scene.collection.objects.link(obj)
            obj.parent = holder
            obj.location = (tree['x'], -tree['z'], 0)
            obj.scale = (tree['scale'],) * 3
            obj.rotation_mode = 'QUATERNION'
            turn = Quaternion(UP, tree['yaw'])
            if 'tilt' in tree:
                lean = Vector((math.cos(tree['lean']), -math.sin(tree['lean']), 0))
                turn = Quaternion(UP.cross(lean), math.radians(tree['tilt'])) @ turn
            obj.rotation_quaternion = turn
    return trees
