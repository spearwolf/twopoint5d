import {add, cos, mul, sin, vec2} from 'three/tsl';
import type {Node} from 'three/webgpu';
import {turnedAboutY} from '../sprites/impostor/impostorNodes.js';
import type {SpriteFeature} from '../sprites/SpriteFeature.js';

/** An attribute of the kind by the name of its feature, as the context of a stage reads it. */
type AttributeReader = <T extends string>(name: string) => Node<T>;

const lists = (features: readonly SpriteFeature[], name: string): boolean => features.some((feature) => feature.name === name);

const turnedByYaw = (v: Node<'vec3'>, attribute: AttributeReader): Node<'vec3'> => {
  const yaw = attribute<'float'>('yaw');
  return turnedAboutY(v, vec2(cos(yaw), sin(yaw)));
};

/**
 * The built-in placement of a mesh kind: scales the vertex of the model by `scale` where the kind
 * lists `InstanceScale`, turns it about +Y by `yaw` in the sense of `Object3D.rotation.y` where it
 * lists `Yaw`, and moves it by `instancePosition` — the order of `ImpostorPlacement`, so a model and
 * its impostor stand alike. @internal
 */
export function placeModelVertex(
  local: Node<'vec3'>,
  features: readonly SpriteFeature[],
  attribute: AttributeReader,
): Node<'vec3'> {
  let vertex = local;
  if (lists(features, 'instanceScale')) vertex = mul(vertex, attribute<'float'>('scale'));
  if (lists(features, 'yaw')) vertex = turnedByYaw(vertex, attribute);
  return add(vertex, attribute<'vec3'>('instancePosition'));
}

/**
 * The normal of the model turned by the `yaw` of {@link placeModelVertex}, where the kind lists `Yaw`;
 * a uniform scale leaves its direction as it is. @internal
 */
export function turnModelNormal(
  normal: Node<'vec3'>,
  features: readonly SpriteFeature[],
  attribute: AttributeReader,
): Node<'vec3'> {
  return lists(features, 'yaw') ? turnedByYaw(normal, attribute) : normal;
}
