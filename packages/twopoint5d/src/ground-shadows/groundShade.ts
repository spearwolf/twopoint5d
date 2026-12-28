import {modelWorldMatrix, mul, vec4} from 'three/tsl';
import {ColorOrder, defineFeature, type SpriteFeature} from '../sprites/SpriteFeature.js';
import {describeValue} from '../utils/describeValue.js';
import {GroundShadowMap, GroundShadowMapInternals} from './GroundShadowMap.js';

// one feature per map, as wave() keeps its features per set of options
const features = new WeakMap<GroundShadowMap, SpriteFeature>();

/**
 * Darkens what stands low — grass, flowers, folk — by the ground shadow at its foot, a colour stage at
 * `ColorOrder.Light + 10`, after the light:
 *
 * ```text
 * rgb = rgb · (1 − groundShadeDarkness · map.shadeAt(foot)),  foot = (modelWorldMatrix · instancePosition).xz
 * ```
 *
 * On a map with `heightAt` it is `map.shadeAtPoint(foot)` with the whole position of the foot, so what stands
 * on a hill takes the shadow that falls there.
 *
 * `groundShadeDarkness` is a uniform that starts at 0.4. The same stage serves a sprite kind and a mesh
 * kind, since it reads neither frame nor uv. A tree takes none: a shadow on its foot says nothing of its crown.
 *
 * Returns one feature per map.
 *
 * @throws a `TypeError` for what is no `GroundShadowMap`; an `Error` for a disposed one
 */
export function groundShade(map: GroundShadowMap): SpriteFeature {
  if (!(map instanceof GroundShadowMap)) {
    throw new TypeError(`groundShade: the map must be a GroundShadowMap, got ${describeValue(map)}`);
  }
  if (GroundShadowMapInternals.isDisposed(map)) throw new Error('groundShade: the map is disposed');
  const known = features.get(map);
  if (known !== undefined) return known;
  const feature = defineFeature({
    name: 'groundShade',
    requires: ['instancePosition'],
    uniforms: {groundShadeDarkness: 0.4},
    color: {
      order: ColorOrder.Light + 10,
      transform: (color, {attribute, uniform}) => {
        const foot = mul(modelWorldMatrix, vec4(attribute<'vec3'>('instancePosition'), 1));
        const shade = GroundShadowMapInternals.onHills(map) ? map.shadeAtPoint(foot.xyz) : map.shadeAt(foot.xz);
        const keep = shade.mul(uniform<'float'>('groundShadeDarkness')).oneMinus();
        return vec4(mul(color.rgb, keep), color.a);
      },
    },
  });
  features.set(map, feature);
  return feature;
}
