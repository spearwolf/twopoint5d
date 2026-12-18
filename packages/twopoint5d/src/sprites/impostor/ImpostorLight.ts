import {add, div, dot, length, max, mix, mul, sub, vec4} from 'three/tsl';
import type {Node} from 'three/webgpu';
import {describeValue} from '../../utils/describeValue.js';
import {isRecord} from '../../utils/isRecord.js';
import {ColorOrder, defineFeature, type SpriteFeature, type SpriteShaderContext} from '../SpriteFeature.js';
import {flat, NOTHING} from './impostorNodes.js';

/**
 * Lights a colour: `albedo` as the materials of the object have it, the unit `normal` of the object and
 * the unit vector `towardsSun`, both in the local space of the mesh. Answers the lit colour.
 */
export type ImpostorShade = (albedo: Node<'vec3'>, normal: Node<'vec3'>, towardsSun: Node<'vec3'>) => Node<'vec3'>;

export interface ImpostorLightOptions {
  /** Lights the colour in place of the sun over a sky and ground ambient. */
  readonly shade?: ImpostorShade;
}

const lambert =
  ({uniform}: SpriteShaderContext): ImpostorShade =>
  (albedo, normal, towardsSun) => {
    const ambient = mix(
      uniform<'vec3'>('impostorGroundColor'),
      uniform<'vec3'>('impostorSkyColor'),
      add(mul(normal.y, 0.5), 0.5),
    );
    const sun = mul(uniform<'vec3'>('impostorSunColor'), max(dot(normal, towardsSun), 0));
    return mul(albedo, add(ambient, sun));
  };

const lightWith = (shadeOf: (ctx: SpriteShaderContext) => ImpostorShade): SpriteFeature =>
  defineFeature({
    name: 'impostorLight',
    requires: ['instancePosition'],
    uniforms: {
      impostorSun: [-0.4, 1, -0.3, 0],
      impostorSunColor: [0.75, 0.72, 0.65],
      impostorSkyColor: [0.35, 0.4, 0.5],
      impostorGroundColor: [0.25, 0.2, 0.15],
    },
    color: {
      order: ColorOrder.Light,
      transform: (color, ctx) => {
        const normal = ctx.frame.impostor?.normal;
        if (normal === undefined) return color;
        const sun = ctx.uniform<'vec4'>('impostorSun');
        // one direction for the whole sprite: a lamp is far away against the size of the object. A sun of no
        // direction, or a lamp on the sprite, gives none, and the ambient alone lights the colour
        const towards = sub(sun.xyz, mul(ctx.attribute<'vec3'>('instancePosition'), sun.w));
        const towardsSun = flat(div(towards, max(length(towards), NOTHING)));
        return vec4(shadeOf(ctx)(color.rgb, normal, towardsSun), color.a);
      },
    },
  });

/**
 * The light on an impostor, per pixel, from the normals of its sheet: a sun over an ambient that turns
 * from the colour of the sky above to that of the ground below. The uniform `impostorSun` is homogeneous:
 * `[x, y, z, 0]` is a direction towards the sun, `[x, y, z, 1]` the position of a lamp, both in the
 * local space of the mesh. `impostorSunColor`, `impostorSkyColor` and `impostorGroundColor` are linear
 * colours. Without a surface texture there are no normals, and the colour stays as it is.
 *
 * {@link ImpostorLight} for options without a `shade`.
 *
 * @throws a `TypeError` for options that are no object and for a `shade` that is no function
 */
export function impostorLight(options?: ImpostorLightOptions): SpriteFeature {
  if (options !== undefined && !isRecord(options as unknown)) {
    throw new TypeError(`impostorLight: the options must be an object, {shade?}, got ${describeValue(options)}`);
  }
  const shade = options?.shade;
  if (shade === undefined) return ImpostorLight;
  if (typeof shade !== 'function') {
    throw new TypeError(`impostorLight: shade must be a function, got ${describeValue(shade)}`);
  }
  return lightWith(() => shade);
}

/** {@link impostorLight} as it comes, a sun over a sky and ground ambient. */
export const ImpostorLight = lightWith(lambert);
