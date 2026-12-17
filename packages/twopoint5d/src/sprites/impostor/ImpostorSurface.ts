import {add, div, dot, length, max, mul, sqrt, sub} from 'three/tsl';
import type {Node} from 'three/webgpu';
import {defineFeature, FrameOrder} from '../SpriteFeature.js';
import {flat, IMPOSTOR_UNIFORMS, impostorIn, NOTHING, turnedAboutY} from './impostorNodes.js';
import {type ImpostorPicture, impostorPictures, perPicture, planeLookup, sampleSheet} from './impostorPictures.js';

// joins the coverage the shared distance is divided by, so that a picture which hardly counts does not
// decide the distance alone
const SOFTNESS = 0.1;

// Both read a texel of the surface texture, `vec4((n.xy · 0.5 + 0.5) · a, depth · a, a)`, and answer
// what it says times its coverage `a`: the sums below weigh by the coverage anyway, and so nothing is
// divided by one that may be 0

const coveredDistance = ({height, slope}: ImpostorPicture, texel: Node<'vec4'>): Node<'float'> =>
  div(sub(sub(mul(texel.b, 2), texel.a), mul(texel.a, height)), slope);

const coveredNormal = ({normal, right, up}: ImpostorPicture, texel: Node<'vec4'>): Node<'vec3'> => {
  const across = sub(mul(texel.rg, 2), texel.a);
  // it faces the picture, so its length of 1 gives the third component
  const towards = sqrt(max(sub(mul(texel.a, texel.a), dot(across, across)), 0));
  return add(mul(right, across.x), mul(up, across.y), mul(normal, towards));
};

/**
 * Finds where the ray of the fragment meets the object, from the depth the sheet carries: every picture
 * says at which distance along the ray it sees the object, and all three are read at the one distance
 * they come to together. So they agree about what reaches out of their planes — the fronds of a palm,
 * which a blend without depth draws at three places and loses. Answers these lookups as `at` and the
 * `normal` there, for the stages of the color.
 *
 * Its nodes are for the fragment stage.
 *
 * @internal
 */
export const ImpostorSurface = defineFeature({
  name: 'impostorSurface',
  uniforms: {impostorSheet: IMPOSTOR_UNIFORMS.impostorSheet},
  textures: {impostorSurface: {}},
  frameStage: {
    order: FrameOrder.Surface,
    transform: (frame, ctx) => {
      const impostor = impostorIn(frame, 'ImpostorSurface');
      const pictures = impostorPictures(impostor, ctx.uniform<'vec4'>('impostorSheet').x);
      const texelAt = (at: Node<'vec2'>) => sampleSheet(ctx, 'impostorSurface', at, impostor);

      const found = perPicture((k) => {
        const picture = pictures[k];
        const texel = texelAt(planeLookup(picture));
        return {coverage: mul(picture.weight, texel.a), distance: mul(picture.weight, coveredDistance(picture, texel))};
      });
      const coverage = add(found[0].coverage, found[1].coverage, found[2].coverage);
      const distance = div(add(found[0].distance, found[1].distance, found[2].distance), add(coverage, SOFTNESS));

      const at = perPicture((k) => pictures[k].lookup(distance));
      const normals = perPicture((k) => mul(coveredNormal(pictures[k], texelAt(at[k])), pictures[k].weight));
      const normal = add(normals[0], normals[1], normals[2]);

      return {
        ...frame,
        impostor: {
          ...impostor,
          at,
          normal: turnedAboutY(div(normal, max(length(normal), NOTHING)), flat(impostor.turn)),
        },
      };
    },
  },
});
