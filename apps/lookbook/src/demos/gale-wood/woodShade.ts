import type {ImpostorShade} from '@spearwolf/twopoint5d';
import {add, dot, mix, mul, smoothstep, vec3} from 'three/tsl';
import type {Node} from 'three/webgpu';

/** the light in the shade, a soft violet, linear */
export const SHADE_LIGHT = vec3(0.4, 0.3, 0.58);

/** the light of the golden-hour sun, a golden warm white, linear */
export const SUN_LIGHT = vec3(1.3, 1.02, 0.62);

/**
 * The one light of the wood: three soft steps from violet shade over a middle to the golden sun, by how far
 * the surface faces the sun. `impostorLight({shade: woodShade})` lights the sprites with it and the
 * materials of the mesh trees call it the same way, so that a tree looks the same as a model and as an
 * impostor. The warm rim is left out: `ImpostorShade` is not told the view direction, and a rim from the
 * camera position would differ between a sprite and a mesh material.
 */
export const woodShade: ImpostorShade = (albedo, normal, towardsSun) => {
  const facing = dot(normal, towardsSun);
  const light = mul(add(smoothstep(-0.3, -0.2, facing), smoothstep(0.3, 0.4, facing)), 0.5);
  return mul(albedo, mix(SHADE_LIGHT, SUN_LIGHT, light)) as unknown as Node<'vec3'>;
};
