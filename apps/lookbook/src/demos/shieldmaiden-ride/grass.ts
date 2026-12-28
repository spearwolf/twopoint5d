import {GrassField} from '@spearwolf/twopoint5d';
import {cameraPosition, distance, float, mix, smoothstep, vec3} from 'three/tsl';
import {type Atmosphere, type N, PALETTE, SUN} from './atmosphere';
import {PATH_EDGE, WATER_LEVEL} from './landscape';
import type {Tracks} from './tracks';

/**
 * The prairie, blade by blade: high in some places and low in others, none on a path nor on a beach, in the colour of
 * the land under it and in the light and the haze of the day.
 */
export function createGrass(air: Atmosphere, tracks: Tracks): GrassField {
  const {land, wind} = air;
  const grass = new GrassField({
    ground: land,
    wind,
    tracks,
    height: (xz) => {
      const meadow: N = land.layerNode('meadow', xz);
      const offPath = smoothstep(PATH_EDGE + 0.045, PATH_EDGE - 0.1, meadow.b);
      const ashore = smoothstep(WATER_LEVEL + 0.4, WATER_LEVEL + 3, land.heightNode(xz));
      // the camera rides low: what grows right beside it stays short, and no blade stands between it and her
      const beside = smoothstep(0.7, 2.4, distance(cameraPosition.xz, xz));
      return meadow.a
        .mul(offPath)
        .mul(ashore)
        .mul(mix(0.3, 1, beside));
    },
    color: (xz: N, up) => {
      // tufts of their own tone every few metres, as long as the eye tells them apart; the tips are the warmer part of a blade
      const tuft = mix(
        1,
        mix(0.76, 1.2, air.noiseAt(xz.div(38)).level(0).b),
        smoothstep(300, 90, distance(cameraPosition.xz, xz)),
      );
      const tone = mix(vec3(0.95, 0.95, 1), vec3(1.25, 1.12, 0.8), up).mul(tuft);
      return air.meadowColor(land.layerNode('meadow', xz)).mul(tone);
    },
    // dry panicles stand in drifts, pale strokes between the green
    ears: (xz) =>
      smoothstep(0.5, 0.72, air.noiseAt(xz.div(280)).level(0).r)
        .mul(0.045)
        .add(0.004),
    earLength: 0.6,
    earColor: PALETTE.seed,
    sunAt: (xz: N) => air.sunAt(vec3(xz.x, land.heightNode(xz), xz.y)),
    light: (tone, sunlit, position) => air.light(tone, float(1).sub(air.riderShadeAt(position)).mul(sunlit)),
    finish: air.haze,
  });
  grass.setSun(SUN);
  return grass;
}
