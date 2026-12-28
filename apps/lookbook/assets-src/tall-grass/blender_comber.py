"""The comber, out of its drawing raw/comber.webp: a creature as narrow as a knife is one drawing in relief. The quills fan out to the
left and right, and the legs stand apart. What the page moves is written into the mesh:

    vertex colours  red  the stride of a leg, 0 at the hip to 1 at the foot      green  its beat in the gait, 0 to 1
                    blue how far up its quill a place lies, 0 to 1
    second uv       the hip a leg swings about, in metres: ahead and up

    blender -b --factory-startup --python blender_comber.py -- <directory>
"""

import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import stage  # noqa: E402,F401
import kit  # noqa: E402
from relief import blurred, depth_of, drawing, relief  # noqa: E402

LENGTH = 3.5  # metres from the wedge of the head to the tip of the tail
WIDTH = 1024  # the drawing is read at this width
MIDDLE = 0.42  # where the body turns, and where it stands on the ground, in widths of the drawing
SOLE = 1212 / 2048
TRIANGLES = 9000
# the legs in the drawing: its left and right end, the height it starts at, the hip, all in pixels of 2048; its side and its beat
LEGS = (
    ((0, 455), 830, (420, 800), 1, 0.0),
    ((470, 790), 800, (545, 790), -1, 0.3),
    ((790, 1190), 745, (985, 730), -1, 0.55),
    ((1140, 2048), 745, (1165, 725), 1, 0.85),
)


def spine(inside):
    """The row of the back in each column: the highest row of what is thicker than a quill, smoothed along the body."""
    columns = np.arange(inside.shape[1])
    thick = depth_of(inside) > 7
    known = thick.any(axis=0)
    rows = np.interp(columns, columns[known], np.argmax(thick, axis=0)[known] - 6.0)
    return np.convolve(np.pad(rows, 12, 'edge'), np.ones(25) / 25, 'valid')


def build():
    rgb, paint = drawing('comber', WIDTH)
    back = spine(blurred(paint) > 0.5)
    metre, pixel = LENGTH / WIDTH, WIDTH / 2048

    def place(x, y, depth):
        thick = 0.024 * np.sqrt(np.maximum(depth - 0.6, 0))
        # none on the bare end of the tail
        above = np.maximum(back[np.clip(np.round(x).astype(int), 0, WIDTH - 1)] - y, 0) * np.clip((0.8 * WIDTH - x) / 20, 0, 1)
        # tufts of a few quills lean to the same side: a faster change would twist the single quill
        side = above * metre * (0.3 * np.sin(x * 0.052) + 0.12 * np.sin(x * 0.021 + 2)) * np.clip(above / 30, 0, 1)
        moved, hip = np.zeros((len(x), 3)), np.zeros((len(x), 2))
        moved[:, 2] = np.clip(above / 200, 0, 1)
        for (first, last), top, (hip_x, hip_y), hand, beat in LEGS:
            of = (x >= first * pixel) & (x < last * pixel) & (y > top * pixel)
            far = np.clip((y - top * pixel) / (300 * pixel), 0, 1)
            side = np.where(of, side + hand * 0.11 * np.clip(far * 3, 0, 1), side)
            moved[of, 0], moved[of, 1] = far[of], beat
            hip[of] = ((MIDDLE * WIDTH - hip_x * pixel) * metre, (SOLE * WIDTH - hip_y * pixel) * metre)
        return side, thick, (x - MIDDLE * WIDTH) * metre, (SOLE * WIDTH - y) * metre, moved, hip

    return relief('comber', rgb, paint, place, TRIANGLES)


if __name__ == '__main__' and '--' in sys.argv:
    kit.fresh()
    build()
    kit.export(os.path.join(sys.argv[sys.argv.index('--') + 1], 'comber.glb'))
