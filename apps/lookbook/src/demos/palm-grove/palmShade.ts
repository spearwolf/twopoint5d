import type {ImpostorShade} from '@spearwolf/twopoint5d';
import {add, dot, mix, mul, smoothstep, vec3} from 'three/tsl';
import type {Node} from 'three/webgpu';

/** the light in the shade, a violet, linear */
export const SHADE_LIGHT = vec3(0.35, 0.28, 0.5);

/** the light of the low sun, a warm white, linear */
export const SUN_LIGHT = vec3(1.25, 1.05, 0.75);

/**
 * The one light of the grove: three soft steps from violet shade over a middle to the warm sun, by how far
 * the surface faces the sun. `impostorLight({shade: palmShade})` lights the sprites with it, and the
 * materials of the mesh palms, the dish and the sand call it the same way, so that a palm looks the same
 * as a mesh and as an impostor.
 */
export const palmShade: ImpostorShade = (albedo, normal, towardsSun) => {
  const facing = dot(normal, towardsSun);
  const light = mul(add(smoothstep(-0.3, -0.2, facing), smoothstep(0.3, 0.4, facing)), 0.5);
  return mul(albedo, mix(SHADE_LIGHT, SUN_LIGHT, light)) as unknown as Node<'vec3'>;
};

/** The colour of a surface in a cast shadow: the lowest step, whichever way it faces. */
export const inShadow = (albedo: Node<'vec3'>): Node<'vec3'> => mul(albedo, SHADE_LIGHT) as unknown as Node<'vec3'>;
