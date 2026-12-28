"""What stands on the lake bed: the stranded barge whose deck is a ramp, out of raw/barge.glb, and the hunter drone, out of
raw/drone.glb, with the two pieces of its legs, which the page sets from hip to knee to foot.

    blender -b --factory-startup --python blender_world.py -- <directory>
"""

import math
import os
import sys

from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit  # noqa: E402

# both raw models look along -x; ahead is -y in Blender, which the export turns into +z
TURN = Matrix(((0, -1, 0, 0), (1, 0, 0, 0), (0, 0, 1, 0), (0, 0, 0, 1)))
LILAC = (0.36, 0.31, 0.42)
DARK = (0.09, 0.08, 0.12)
CORAL = (1.0, 0.27, 0.25)

BARGE = {'length': 15.0, 'width': 1.22}
DRONE = 1.55
# the joints of the raw drone, right side of who looks along its nose
HIPS = {'front': (-0.6, 0.46, 0.05), 'rear': (0.083, 0.575, 0.05)}


def barge():
    (hull,) = [o for o in kit.load('barge') if o.type == 'MESH']
    picture = kit.picture_of(hull)
    # the railing and the bollard on the bow would stand in the way of whoever takes off there
    deck = lambda x: -0.272 - (x - 0.949) * 0.237
    kit.cut(hull, lambda at: at.z > deck(at.x) + 0.022 and (at.x < -0.7 or abs(at.y) < 0.2))
    s = BARGE['length'] / 1.9
    kit.bake(hull, Matrix.Diagonal((s * BARGE['width'], s, s, 1)) @ TURN @ Matrix.Translation((0, 0, 0.272)))
    kit.thin(hull, 9000)
    hull.name = hull.data.name = 'barge'
    hull.data.materials.clear()
    hull.data.materials.append(kit.material('painted', picture, 1024))


def drone():
    (body,) = [o for o in kit.load('drone') if o.type == 'MESH']
    picture = kit.picture_of(body)
    kit.bake(body, Matrix.Scale(DRONE, 4) @ TURN)
    kit.thin(body, 8000)
    body.name = body.data.name = 'drone'
    body.data.materials.clear()
    body.data.materials.append(kit.material('painted', picture, 1024))
    for name, (x, y, z) in HIPS.items():
        for side, sign in (('right', -1), ('left', 1)):
            kit.empty(f'hip_{name}_{side}', Vector((sign * y, x, z)) * DRONE)


def blade(name, rings, stripe):
    """A piece of a leg, one unit long along the +z of the glTF, folded out of flat plates: rings of (way, half width, half
    height, lift)."""
    shape = kit.Shape()
    corners = lambda t, w, h, up: [Vector((x * w, -t, up + z * h)) for x, z in ((-1, -0.25), (-0.45, -1), (0.45, -1), (1, -0.25), (0.6, 1), (-0.6, 1))]
    tones = (DARK, DARK, DARK, LILAC, tuple(c * 1.25 for c in LILAC), LILAC)
    for k, (a, b) in enumerate(zip(rings, rings[1:])):
        one, two = corners(*a), corners(*b)
        for i in range(6):
            j = (i + 1) % 6
            tone = CORAL if k == stripe and i == 4 else tones[i]
            shape.face([one[i], one[j], two[j], two[i]], tone)
    shape.face(list(reversed(corners(*rings[0]))), DARK)
    shape.face(corners(*rings[-1]), DARK)
    shape.object(name, kit.material('plain'))


def build():
    kit.fresh()
    barge()
    drone()
    blade('leg_upper', [(-0.08, 0.05, 0.06, 0), (0.05, 0.1, 0.11, 0.01), (0.3, 0.115, 0.13, 0.04), (0.36, 0.105, 0.12, 0.035), (0.42, 0.1, 0.11, 0.03), (0.85, 0.055, 0.07, 0), (1.04, 0.07, 0.08, 0)], 2)
    blade('leg_lower', [(-0.06, 0.05, 0.06, 0), (0.08, 0.075, 0.085, 0.01), (0.34, 0.06, 0.09, 0.02), (0.39, 0.055, 0.08, 0.018), (0.75, 0.03, 0.045, 0), (1.0, 0.007, 0.01, 0)], 2)


if __name__ == '__main__' and '--' in sys.argv:
    build()
    kit.export(os.path.join(sys.argv[sys.argv.index('--') + 1], 'world.glb'))
