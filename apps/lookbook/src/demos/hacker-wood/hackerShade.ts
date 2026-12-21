import type {ImpostorShade} from '@spearwolf/twopoint5d';
import {add, dot, mix, mul, normalWorld, rangeFogFactor, smoothstep, vec3, vec4, vertexColor} from 'three/tsl';
import {Color, MathUtils, MeshBasicNodeMaterial, type Node, Vector3} from 'three/webgpu';

const MOON_ELEVATION = MathUtils.degToRad(50);
const MOON_AZIMUTH = MathUtils.degToRad(135);

/** the direction towards the moon, elevation 50°, azimuth 135° from +x towards +z */
export const MOON = new Vector3(
  Math.cos(MOON_AZIMUTH) * Math.cos(MOON_ELEVATION),
  Math.sin(MOON_ELEVATION),
  Math.sin(MOON_AZIMUTH) * Math.cos(MOON_ELEVATION),
);

/** {@link MOON} as a node, the `towardsMoon` the materials of the page hand {@link hackerShade} */
export const MOON_NODE = vec3(MOON.x, MOON.y, MOON.z);

/** the violet haze: the clear colour, and the fog the wood fades into */
export const HAZE = new Color('#1b1233');

/** how far the haze hides a fragment: from 35 m of depth on, all of it at 200 m */
export const HAZE_FACTOR = rangeFogFactor(35, 200);

/** the light in the shade, a deep violet, linear */
const SHADE_LIGHT = vec3(0.16, 0.11, 0.3);
/** the cold moonlight, linear */
const MOON_LIGHT = vec3(0.72, 0.8, 1.15);
/** the cyan of the glowing grid, lighting from below what faces down, linear */
const GRID_LIGHT = vec3(0.05, 0.55, 0.65);

/**
 * The one light of the wood: three steps from a deep violet shade to a cold moonlight by how far the surface
 * faces the moon, and a cyan under-light on what faces down, the grid glowing beneath. The impostors are lit
 * by it through `impostorLight({shade: hackerShade})`, the models through {@link litMaterial}, so a tree
 * looks the same in both forms.
 */
export const hackerShade: ImpostorShade = (albedo, normal, towardsMoon) => {
  const facing = dot(normal, towardsMoon);
  const steps = mul(add(smoothstep(-0.3, -0.2, facing), smoothstep(0.3, 0.4, facing)), 0.5);
  const under = mul(GRID_LIGHT, smoothstep(0.2, 0.6, normal.y.negate()));
  return mul(albedo, add(mix(SHADE_LIGHT, MOON_LIGHT, steps), under)) as unknown as Node<'vec3'>;
};

/**
 * The material of a model lit by {@link hackerShade}: its vertex colour as the albedo. `vertexColors` stays
 * off, the colour node reads the vertex colour itself — on, three would multiply it in once more.
 */
export function litMaterial(): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial();
  const albedo = vertexColor().rgb as unknown as Node<'vec3'>;
  material.colorNode = vec4(hackerShade(albedo, normalWorld as unknown as Node<'vec3'>, MOON_NODE), 1);
  return material;
}
