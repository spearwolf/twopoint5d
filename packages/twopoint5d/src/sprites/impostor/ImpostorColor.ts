import {add, div, dot, floor, fract, materialAlphaTest, max, mul, screenCoordinate, select, sub, vec2, vec4} from 'three/tsl';
import type {Node} from 'three/webgpu';
import {defineFeature} from '../SpriteFeature.js';
import {flat, IMPOSTOR_UNIFORMS, impostorIn, NOTHING} from './impostorNodes.js';
import {impostorPictures, perPicture, planeLookup, sampleSheet} from './impostorPictures.js';

// from 0.2 below the alpha test of the material to 0.2 above it
const THRESHOLD_SPREAD = 0.4;

// interleaved gradient noise: in [0, 1), and evenly spread over any few pixels side by side
const screenNoise = (): Node<'float'> =>
  fract(mul(fract(dot(floor(screenCoordinate), vec2(0.06711056, 0.00583715))), 52.9829189));

/**
 * The colour of an impostor: its three pictures of the sheet blended, read where the frame says the ray
 * meets the object, or without a surface texture where it meets the plane of each picture.
 *
 * The alpha is 0 or 1, for the alpha test of the material to tell apart. Where the blend changes from one
 * picture to the next its coverage crosses the threshold, so the threshold is spread over neighbouring
 * pixels: a frond then thins out pixel by pixel and does not pop.
 *
 * @internal
 */
export const ImpostorColor = defineFeature({
  name: 'impostorColor',
  uniforms: {impostorSheet: IMPOSTOR_UNIFORMS.impostorSheet},
  textures: {impostorColor: {}},
  colorSource: (frame, ctx) => {
    const impostor = impostorIn(frame, 'ImpostorColor');
    const at = impostor.at ?? impostorPictures(impostor, ctx.uniform<'vec4'>('impostorSheet').x).map(planeLookup);
    const {x, y, z} = flat(impostor.weights);
    const texels = perPicture((k) => mul(sampleSheet(ctx, 'impostorColor', at[k]!, impostor), [x, y, z][k]!));
    const color = add(texels[0], texels[1], texels[2]);

    const threshold = add(materialAlphaTest, mul(sub(screenNoise(), 0.5), THRESHOLD_SPREAD));
    // a low alpha test takes the threshold below 0, and an empty pixel still has no colour to draw
    const drawn = select(color.a.lessThan(max(threshold, NOTHING)), 0, 1);
    return vec4(div(color.rgb, max(color.a, NOTHING)), drawn);
  },
});
