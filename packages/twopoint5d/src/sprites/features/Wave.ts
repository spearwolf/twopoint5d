import {add, clamp, div, length, max, mix, mul, sin, sub, vec3} from 'three/tsl';
import {describeValue} from '../../utils/describeValue.js';
import {defineFeature, MeshOrder, type SpriteFeature} from '../SpriteFeature.js';

export interface WaveOptions {
  /**
   * `'top'` sways the sprite — grass, flags, seaweed: the top moves by the full amount, the foot
   * stays, weighted by `(1 − uv.y)²` of the base uv, so a sprite on `gridBase()` bends where one on
   * the quad shears. It is the top of the image: under `flipY` the bottom of the quad sways.
   * `'uniform'` moves the whole sprite — the glyphs of a sine scroller.
   * `'height'` weighs by the height of the placed vertex above its instance position,
   * `clamp(height / waveHeight, 0, 1)²`: it reads neither frame nor uv, so it sways a model of a
   * mesh kind and an impostor sprite alike, where `'top'` is the top of an image.
   */
  readonly weight: 'top' | 'uniform' | 'height';
  /**
   * The axis of the mesh the vertices move along: `'x'` for `'top'` and `'height'`, `'y'` for
   * `'uniform'` by default. `'wind'` moves along `(windDirection.x, 0, windDirection.y)`, the
   * uniform `windDirection` normalized, on the ground.
   */
  readonly axis?: 'x' | 'y' | 'z' | 'wind';
}

const WEIGHTS: readonly string[] = ['top', 'uniform', 'height'];

// the floor of a length and a height the stage divides by: a zero wind direction stays calm, a waveHeight
// of 0 sways all of the model above its foot, and neither turns a vertex into NaN
const EPSILON = 1e-6;
const AXES: readonly string[] = ['x', 'y', 'z', 'wind'];

// one feature per set of options, as flatPlacement() keeps its placements
const waves = new Map<string, SpriteFeature>();
const weights = new WeakMap<SpriteFeature, WaveOptions['weight']>();

/** The weight `feature` was built with by {@link wave}; `undefined` for any other feature. @internal */
export const waveWeightOf = (feature: SpriteFeature): WaveOptions['weight'] | undefined => weights.get(feature);

/**
 * Moves the placed vertex along an axis of the mesh by a sine of time and of the instance position,
 * a mesh stage at `MeshOrder.Offset`:
 *
 * ```text
 * phase  = 2π · (waveFrequency · (x + z of instancePosition) − waveSpeed · time)
 * vertex = vertex + axis · waveAmplitude · weight · sin(phase)
 * ```
 *
 * The weight `'height'` is `clamp((vertex.y − instancePosition.y) / waveHeight, 0, 1)²`, `waveHeight`
 * a uniform that starts at 1 — at 0 or below, everything above the foot sways by the full amount; the
 * axis `'wind'` is the uniform `windDirection` (`vec2`, starts at `[1, 0]`, shared), normalized, along
 * `(x, 0, y)` — a zero direction is calm.
 *
 * `waveAmplitude` is in units of the mesh, `waveFrequency` in waves per unit, `waveSpeed` in waves
 * per second; the wave runs towards +x. The uniforms belong to the kind and start at 1; `time` is
 * declared shared, so next to `AnimatedFrames` one `setUniform('time', t)` drives both.
 *
 * Returns one frozen feature per set of options, every one named `wave` — a kind takes one wave, and
 * `defineSprite()` refuses a second, naming the fix.
 *
 * @throws a `TypeError` for options without a weight, and for a weight or an axis it does not know
 * @throws from `defineSprite()` and `defineMeshKind()` for `'top'` on a mesh kind, where it means nothing
 */
export function wave(options: WaveOptions): SpriteFeature {
  if (options == null || typeof options !== 'object' || options.weight === undefined) {
    throw new TypeError(
      "wave: takes {weight: 'top' | 'uniform' | 'height'} — wave({weight: 'top'}) sways grass, wave({weight: 'uniform'}) moves the glyphs of a scroller, wave({weight: 'height'}) sways models",
    );
  }
  const {weight} = options;
  if (!WEIGHTS.includes(weight)) {
    throw new TypeError(`wave: the weight ${describeValue(weight)} is none of 'top', 'uniform' or 'height'`);
  }
  const axis = options.axis ?? (weight === 'uniform' ? 'y' : 'x');
  if (!AXES.includes(axis)) {
    throw new TypeError(`wave: the axis ${describeValue(axis)} is none of 'x', 'y', 'z' or 'wind'`);
  }

  const key = `${weight}+${axis}`;
  let feature = waves.get(key);
  if (feature == null) {
    feature = defineFeature({
      name: 'wave',
      requires: ['instancePosition'],
      // asked by defineSprite() when a second feature named wave is listed, before the plain refusal
      checkKind: ({base, features}) => {
        if (weight === 'top' && base == null) {
          throw new Error("on a mesh kind the top of the image means nothing — take wave({weight: 'height'})");
        }
        if (features.filter(({name}) => name === 'wave').length > 1) {
          throw new Error(
            'a kind takes one wave — pick one weight and one axis, or write a mesh stage of your own for a second motion',
          );
        }
      },
      // shared: the time of AnimatedFrames, a bob or another feature of the kind is the wave's
      uniforms: {
        waveAmplitude: 1,
        waveFrequency: 1,
        waveSpeed: 1,
        time: {value: 0, shared: true},
        ...(weight === 'height' && {waveHeight: 1}),
        ...(axis === 'wind' && {windDirection: {value: [1, 0] as const, shared: true}}),
      },
      mesh: {
        order: MeshOrder.Offset,
        transform: (position, ctx) => {
          // frame stays unread unless the weight is 'top': on a mesh kind it throws
          const {attribute, uniform} = ctx;
          const instance = attribute<'vec3'>('instancePosition');
          const along = add(instance.x, instance.z);
          const phase = mul(
            2 * Math.PI,
            sub(mul(uniform<'float'>('waveFrequency'), along), mul(uniform<'float'>('waveSpeed'), uniform<'float'>('time'))),
          );
          let amount = mul(uniform<'float'>('waveAmplitude'), sin(phase));
          if (weight === 'top') {
            // the square of the height on the image: a linear weight would shear a grid as it shears
            // the quad. Upside down — Flip — the top of the image lies at the bottom of the quad, and
            // that end sways: a vine hanging from a ceiling
            const down = attribute<'vec2'>('uv').y;
            const height = sub(1, ctx.frame.mirror != null ? mix(down, sub(1, down), ctx.frame.mirror.y) : down);
            amount = mul(amount, mul(height, height));
          }
          if (weight === 'height') {
            // above the foot, as placed: a model and an impostor stand on their instance position alike
            const height = clamp(div(sub(position.y, instance.y), max(uniform<'float'>('waveHeight'), EPSILON)), 0, 1);
            amount = mul(amount, mul(height, height));
          }
          if (axis === 'wind') {
            const direction = uniform<'vec2'>('windDirection');
            const wind = div(direction, max(length(direction), EPSILON));
            return add(position, vec3(mul(amount, wind.x), 0, mul(amount, wind.y)));
          }
          const offset = axis === 'x' ? vec3(amount, 0, 0) : axis === 'y' ? vec3(0, amount, 0) : vec3(0, 0, amount);
          return add(position, offset);
        },
      },
    });
    waves.set(key, feature);
    weights.set(feature, weight);
  }
  return feature;
}
