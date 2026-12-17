import {
  add,
  div,
  dot,
  floor,
  fract,
  materialAlphaTest,
  max,
  mul,
  screenCoordinate,
  select,
  sub,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type {Node} from 'three/webgpu';
import {defineFeature} from '../SpriteFeature.js';
import {flat, IMPOSTOR_UNIFORMS, impostorIn, NOTHING} from './impostorNodes.js';
import {impostorPictures, perPicture, planeLookup, sampleSheet} from './impostorPictures.js';

// from 0.1 below the alpha test of the material to 0.1 above it
const THRESHOLD_SPREAD = 0.2;

// interleaved gradient noise: in [0, 1), and evenly spread over any few pixels side by side
const screenNoise = (): Node<'float'> =>
  fract(mul(fract(dot(floor(screenCoordinate), vec2(0.06711056, 0.00583715))), 52.9829189));

/**
 * The colour of an impostor: its three pictures of the sheet blended, read where the frame says the ray
 * meets the object, or without a surface texture where it meets the plane of each picture.
 *
 * A picture the frame does not trust shows another part of the object there, so what it covers has no
 * say: it neither adds to the coverage nor lowers it. What a picture leaves open lowers it, all of a texel
 * that sees nothing and the open share of one partly covered, however little the picture is trusted.
 *
 * The alpha is 0 or 1, for the alpha test of the material to tell apart. Where the blend changes from one
 * picture to the next its coverage crosses the threshold, so the threshold is spread over neighbouring
 * pixels: a frond then thins out pixel by pixel and does not pop.
 */
export const ImpostorColor = defineFeature({
  name: 'impostorColor',
  uniforms: {impostorSheet: IMPOSTOR_UNIFORMS.impostorSheet},
  textures: {impostorColor: {}},
  colorSource: (frame, ctx) => {
    const impostor = impostorIn(frame, 'ImpostorColor');
    const at = impostor.at ?? impostorPictures(impostor, ctx.uniform<'vec4'>('impostorSheet').x).map(planeLookup);
    const weights = flat(impostor.weights);
    const level = flat(impostor.level);
    const texels = perPicture((k) => sampleSheet(ctx, 'impostorColor', at[k]!, level));
    const counted = impostor.trust === undefined ? weights : mul(weights, impostor.trust);
    const color = add(mul(texels[0], counted.x), mul(texels[1], counted.y), mul(texels[2], counted.z));
    const empty = dot(weights, sub(1, vec3(texels[0].a, texels[1].a, texels[2].a)));
    const coverage = div(color.a, max(add(color.a, empty), NOTHING));

    const threshold = add(materialAlphaTest, mul(sub(screenNoise(), 0.5), THRESHOLD_SPREAD));
    // a low alpha test takes the threshold below 0, and an empty pixel still has no colour to draw
    const drawn = select(coverage.lessThan(max(threshold, NOTHING)), 0, 1);
    return vec4(div(color.rgb, max(color.a, NOTHING)), drawn);
  },
});
