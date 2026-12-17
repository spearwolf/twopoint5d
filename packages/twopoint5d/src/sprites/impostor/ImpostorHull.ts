import {add, mix, mul, round, select, vec2, vec3} from 'three/tsl';
import {describeValue} from '../../utils/describeValue.js';
import {gridBase} from '../GridBase.js';
import {texCoordsFromIndex} from '../node-utils.js';
import {defineFeature, FrameOrder, LocalOrder} from '../SpriteFeature.js';
import {HULL_BANDS, HULL_TEXELS} from './cutHull.js';
import {impostorIn} from './impostorNodes.js';

// Below this height of the uncut square on the screen, in device pixels, the strip is one rectangle. A GPU
// shades in blocks of 2 × 2 pixels, and the slivers of a small strip fill few of them
const LEAST_STRIP_HEIGHT = 32;

// the texel behind those of the lines
const RECTANGLE = HULL_BANDS + 1;

// What a kind with this feature cannot hold, by name — an import would carry the features into every bundle
// that draws an impostor —, with what each does and what to do instead. The cut and the pictures belong to
// the square as ImpostorView lays it out
const REFUSED: ReadonlyMap<string, string> = new Map([
  ['quadSize', 'stretches the quad away from its pictures — leave it out, and size the sprite with its scale'],
  ['shear', 'slants the quad away from its pictures — leave it out, and slant the object before it is baked'],
  ['rotation', 'turns the quad away from its pictures — leave it out, and turn the sprite with its yaw'],
  ['anchor', 'shifts the quad away from its pictures — leave it out, and move the sprite with its position'],
  ['flip', 'mirrors a single picture, and this sprite blends three — leave it out, and turn the sprite with its yaw'],
  ['nineSlice', 'moves the same lines of the base — leave it out, and draw the panel with a kind of its own'],
]);

/**
 * Cuts the square of an impostor to its content: the nine lines of the base `gridBase({columns: 1, rows:
 * 8})` move to the cut the sheet holds for the three pictures in view, as the texture `impostorHull`. The
 * strip of eight bands between them covers all the object shows and little else. Where the uncut square is
 * less than 32 device pixels high on the screen, all lines but the last lie on the first, and the tight
 * rectangle around the content is left. Without the texture the sprite is the full square.
 *
 * Its `checkKind` refuses a kind on another base, and one with a feature that would pull the quad away
 * from its pictures: `QuadSize`, `Shear`, `Rotation`, `Anchor`, `Flip` and `NineSlice`.
 */
export const ImpostorHull = defineFeature({
  name: 'impostorHull',
  requires: ['impostorView'],
  textures: {impostorHull: {needsImage: true}},
  checkKind: ({base, features}) => {
    if (base !== gridBase({columns: 1, rows: HULL_BANDS})) {
      throw new Error(
        `needs the base gridBase({columns: 1, rows: ${HULL_BANDS}}), not ${describeValue(base.name)} — build the kind on it: defineSprite({base: gridBase({columns: 1, rows: ${HULL_BANDS}}), features})`,
      );
    }
    for (const {name} of features) {
      const reason = REFUSED.get(name);
      if (reason !== undefined) throw new Error(`cannot stand beside feature ${describeValue(name)}, which ${reason}`);
    }
  },
  // The rays of the fragments start where the quad of the frame says, so the cut is made in the frame, and
  // the local stage takes the vertex from there: both move by one and the same node
  frameStage: {
    order: FrameOrder.Hull,
    transform: (frame, {attribute, sample, textureSize}) => {
      const impostor = impostorIn(frame, 'ImpostorHull');
      const uv = attribute<'vec2'>('uv');
      const line = round(mul(uv.y, HULL_BANDS));
      const far = impostor.height.lessThan(LEAST_STRIP_HEIGHT);
      // a row of the texture per record
      const index = add(mul(impostor.record, HULL_TEXELS), select(far, RECTANGLE, line)).toInt();
      // (y, left, right, 0) of a line, or (top, left, right, bottom) of the rectangle
      const cut = sample('impostorHull', texCoordsFromIndex(textureSize('impostorHull'), index));
      const y = select(far.and(line.equal(HULL_BANDS)), cut.w, cut.x);
      return {...frame, impostor: {...impostor, quad: vec2(mix(cut.y, cut.z, uv.x), y)}};
    },
  },
  local: {
    order: LocalOrder.Slice,
    transform: (position, {frame}) => vec3(mul(impostorIn(frame, 'ImpostorHull').quad, 0.5), position.z),
  },
});
