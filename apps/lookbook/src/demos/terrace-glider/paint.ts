import {texture, vec4, vertexColor, normalWorld, positionWorld} from 'three/tsl';
import {DoubleSide, FrontSide, type Material, type Mesh, MeshBasicNodeMaterial, type MeshStandardMaterial} from 'three/webgpu';
import type {Daylight, N} from './daylight';

/** The colour a part of a model brings along: its picture, or the colours of its corners. */
export const ownColor = (part: Mesh): N => {
  const {map} = part.material as MeshStandardMaterial;
  return map ? texture(map).rgb : vertexColor().rgb;
};

/** The material of what stands on the land: its own colour under the light of the day. */
export function painted(day: Daylight, part: Mesh, sunAt?: (position: N) => N, twoSided = false): Material {
  const material = new MeshBasicNodeMaterial({fog: false, side: twoSided ? DoubleSide : FrontSide});
  const position: N = positionWorld;
  material.colorNode = vec4(day.paint(ownColor(part), normalWorld, position, sunAt?.(position)), 1);
  return material;
}
