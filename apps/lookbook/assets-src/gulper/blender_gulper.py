"""The 3D half of the gulper: its two tentacles on one skeleton, with the clips `idle` and `boo`.

Run headless by generate.mjs: blender -b --factory-startup --python blender_gulper.py -- <cache>

Built with the kit of the beast, ../beast/flesh.py, which describes the space, and with the same painted skin,
dyed cyan. It writes <cache>/gulper.glb.
"""
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'beast'))
import flesh as kit  # noqa: E402
from flesh import Y, Builder, Clip, Stand, Vector, at, body_at, lerp, smooth, tentacle, turn  # noqa: E402

# the same numbers are in src/landing/gulper.ts
Stand.middle, Stand.ground, Stand.eye, Stand.hips = 899, 2240, 10.62, 9.0
# how far the mouth stands out of the painting, and its middle there (face.mjs, FACE)
MOUTH = (990, 870, 2.4)

CYAN = [(0, '#0a0a12'), (0.27, '#0a0a12'), (0.34, '#0a4f9e'), (0.41, '#19e3ff'), (0.72, '#19e3ff'), (1, '#e0fbff')]

# what an entry holds: flesh.py, tentacle()
TENTACLES = {
    'left': {'side': 1, 'ink': [(-1, 0.05), (0.73, 2)], 'suckers': (15, 1.25, 30), 'rings': 72, 'bones': 18, 'line': [
        (830, 1290, 60, 0.0), (760, 1290, 88, 0.6), (670, 1305, 88, 1.2), (570, 1295, 82, 1.7), (460, 1245, 80, 2.2), (340, 1200, 74, 2.7),
        (225, 1195, 70, 3.1), (165, 1270, 62, 3.3), (205, 1375, 62, 3.3), (310, 1425, 62, 3.2), (405, 1480, 60, 3.1),
        (452, 1565, 55, 3.1), (440, 1655, 49, 3.2), (385, 1725, 41, 3.4), (300, 1756, 33, 3.6), (215, 1735, 26, 3.8),
        (158, 1675, 21, 3.9), (145, 1605, 16, 4.0), (172, 1572, 11, 4.0), (198, 1585, 7, 4.0), (196, 1610, 3, 4.0)]},
    'right': {'side': -1, 'ink': [(-1, 0.05), (0.7, 2)], 'suckers': (15, 1.25, 30), 'rings': 72, 'bones': 18, 'line': [
        (985, 1270, 60, 0.0), (1025, 1360, 76, 0.7), (1080, 1455, 82, 1.3), (1170, 1490, 78, 1.8), (1270, 1450, 70, 2.2), (1370, 1392, 62, 2.6),
        (1480, 1375, 60, 2.9), (1585, 1415, 62, 3.1), (1645, 1505, 60, 3.2), (1640, 1610, 55, 3.2), (1575, 1695, 47, 3.2),
        (1490, 1722, 38, 3.3), (1410, 1690, 30, 3.4), (1345, 1630, 25, 3.6), (1280, 1604, 21, 3.7), (1222, 1630, 17, 3.8),
        (1222, 1690, 12, 3.8), (1250, 1713, 7, 3.8), (1270, 1700, 3, 3.8)]},
}


def swing(share):
    """How free a place of a tentacle is: held at the root, the more the farther out."""
    return smooth(0.02, 0.75, share) ** 1.2


def idle(rig, lines):
    clip = Clip(rig, lines, 'idle', 6, 3)
    wave = lambda t, times, phase=0.0: math.sin(2 * math.pi * (t * times + phase))
    for frame in range(0, clip.frames + 1, clip.step):
        t = frame / clip.frames
        # a heavy head on thin legs: it nods aside and catches itself
        lift = 0.26 * wave(t + 0.03 * wave(t, 2), 2)
        lean = 0.32 * wave(t, 1, 0.1)
        roll = 2.6 * wave(t, 1, 0.2) + 0.5 * wave(t, 3)
        clip.turned(frame, 'body', turn(Y, roll), Vector((lean, 0, lift)))
        clip.turned(frame, 'face', turn(Y, 0), Vector((0, 0, 0)))
        body = body_at((lean, 0, lift), roll)
        for name, phase in (('left', 0.0), ('right', 0.41)):

            def sway(share, phase=phase):
                free = swing(share)
                x = free * (0.55 * wave(t, 1, phase - share * 0.6) + 0.18 * wave(t, 2, phase - share * 1.3))
                y = free * (0.8 * wave(t, 1, phase + 0.3 - share * 0.7))
                z = free * (0.75 * wave(t, 1, phase + 0.2 - share * 0.5) + 0.25 * wave(t, 2, phase - share * 1.4))
                return (x, y, z, 50 * wave(t, 1, phase + 0.35) + 16 * wave(t, 2, phase))

            clip.tentacle(frame, name, body, sway, is_planted=False)
    return clip.write()


def boo(rig, lines):
    """It gulps: ducks with its mouth shut, shoots up with both tentacles flung to the viewer, and snaps."""
    clip = Clip(rig, lines, 'boo', 2.4, 2)

    def way(t, keys):
        for (a, x), (c, y) in zip(keys, keys[1:]):
            if t <= c:
                return lerp(x, y, smooth(a, c, t))
        return keys[-1][1]

    for frame in range(0, clip.frames + 1, clip.step):
        t = frame / clip.frames
        duck = way(t, [(0, 0), (0.13, 1), (0.23, -0.3), (0.33, 0), (1, 0)])
        lunge = way(t, [(0, 0), (0.12, -0.3), (0.25, 1.15), (0.33, 1), (0.7, 1), (0.95, 0), (1, 0)])
        # it nods with every bite: gulperMood.ts snaps at the same moments
        snap = sum(max(0, 1 - abs(t * 2.4 - at_) / 0.09) for at_ in (0.95, 1.2, 1.45))
        lift = -1.3 * duck + 0.5 * lunge - 0.35 * snap
        roll = 3.5 * lunge * math.sin(t * 2 * math.pi * 3)
        size = 1 + 0.13 * lunge - 0.07 * duck
        clip.turned(frame, 'body', turn(Y, roll), Vector((0, 0, lift)), Vector((size, size, size)))
        clip.turned(frame, 'face', turn(Y, 0), Vector((0, 0, 0)))
        body = body_at((0, 0, lift), roll, size)
        for name, out in (('left', -1), ('right', 1)):

            def sway(share, out=out):
                free = swing(share)
                wriggle = 0.35 * lunge * math.sin(t * 2 * math.pi * 5 - share * 5)
                return (
                    free * (out * 0.7 * lunge - out * 1.1 * duck),
                    free * (4.6 * lunge - 0.6 * duck),
                    free * (3.0 * lunge - 0.9 * duck + wriggle),
                    -70 * lunge + 60 * duck,
                )

            clip.tentacle(frame, name, body, sway, is_planted=False)
    return clip.write()


def main():
    atlas = kit.open_scene('gulper')
    b = Builder()
    lines = {name: tentacle(b, name, spec) for name, spec in TENTACLES.items()}
    kit.paint_skin(atlas, CYAN, rim='#2d12a0', cup='#0a0a12')
    body = kit.flesh_of('gulper', b, atlas)
    rig = kit.skeleton('gulper', lines, at(*MOUTH))
    kit.bind(b, body, rig)
    idle(rig, lines)
    boo(rig, lines)
    kit.export('gulper', 6)


if __name__ == '__main__':
    main()
