import {add, clamp, div, floor, length, max, min, mod, mul, sub, vec3} from 'three/tsl';
import type {Node} from 'three/webgpu';
import {cameraRightLocal} from '../cameraNodes.js';
import {defineFeature, MeshOrder, type SpriteFrameContext} from '../SpriteFeature.js';
import {cellHash} from './valueNoise.js';

export interface GlitchApi {
  /**
   * How broken the render of the sprite or model is: 0, what a new one starts with, whole, 1 gone.
   * Values beyond the ends act as the ends, so an easing that overshoots glitches as at its end.
   *
   * `glitch` is a dynamic attribute: every `update()` uploads it.
   */
  glitch: number;
}

// the floor of a length and a height the stages divide by: a right pointing straight up shifts nothing,
// a glitchHeight of 0 puts everything above the foot into the top band, and neither makes a NaN
const EPSILON = 1e-6;

// a thousandth of a band: a vertex on a band border lies in the band above on a sprite and on a model
// alike, whatever the float error of the quad or the geometry
const BAND_BIAS = 0.001;

// the step wraps, so the inputs of the hash stay small after a day of time
const STEP_WRAP = 4096;

// spreads a hash in [0, 1) over a range the next hash tells apart
const SEED_SPREAD = 1024;

/**
 * The right of the camera in the local space of the mesh, flattened onto the ground: a shift along it
 * never changes the height of a vertex, and with it its band. A right pointing straight up gives the
 * zero vector.
 * @internal
 */
export function glitchRight(): Node<'vec3'> {
  const right = cameraRightLocal();
  const flat = vec3(right.x, 0, right.z);
  return div(flat, max(length(flat), EPSILON)) as Node<'vec3'>;
}

/**
 * The band of a vertex, its position in band units and the seed of the step, the same in the mesh and
 * the colour stage. `height` is the y of the placed vertex in the local space of the mesh; the foot,
 * `instancePosition.y`, is taken off here.
 *
 * ```text
 * B        = max(floor(glitchBands), 1)
 * u        = clamp((height − foot) / max(glitchHeight, 1e-6), 0, 1) · B
 * band     = min(floor(u + 0.001), B − 1)
 * stepSeed = cellHash(mod(floor(time · glitchRate), 4096), cellHash(instancePosition) · 1024, 0) · 1024
 * ```
 * @internal
 */
export function glitchCell(
  height: Node<'float'>,
  {attribute, uniform}: SpriteFrameContext,
): {readonly band: Node<'float'>; readonly u: Node<'float'>; readonly stepSeed: Node<'float'>} {
  const instance = attribute<'vec3'>('instancePosition');
  const bands = max(floor(uniform<'float'>('glitchBands')), 1);
  const above = sub(height, instance.y);
  const u = mul(clamp(div(above, max(uniform<'float'>('glitchHeight'), EPSILON)), 0, 1), bands) as Node<'float'>;
  const band = min(floor(add(u, BAND_BIAS)), sub(bands, 1)) as Node<'float'>;
  const step = mod(floor(mul(uniform<'float'>('time'), uniform<'float'>('glitchRate'))), STEP_WRAP);
  const seed = cellHash(instance);
  const stepSeed = mul(cellHash(vec3(step, mul(seed, SEED_SPREAD), 0) as Node<'vec3'>), SEED_SPREAD) as Node<'float'>;
  return {band, u, stepSeed};
}

/**
 * Breaks the sprite or model up like a broken render: it is cut into `glitchBands` bands of height
 * above its foot, `instancePosition.y`, up to `glitchHeight`, and each band slips sideways along the
 * right of the camera, flattened onto the ground, by its own draw of up to `glitchShift · glitch`,
 * drawn anew `glitchRate` times a second — a mesh stage at `MeshOrder.Offset + 50`, after `wave()` and
 * before a shadow or a mirror projects, so those slip with their object. It reads neither frame nor
 * uv, so it runs on a sprite kind and a mesh kind alike.
 *
 * `glitchBands` counts whole bands, at least one; `glitchHeight` is in units of the mesh and starts at
 * 1 — at 0 or below, everything above the foot lies in the top band; `glitchShift` is in units of the
 * mesh and starts at 0.25; `glitchRate` is in steps per second and starts at 12. `glitchColorA` and
 * `glitchColorB` are the two fringe colours, cyan and magenta. The uniforms belong to the kind; `time`
 * is declared shared, so next to `wave()` and `AnimatedFrames` one `setUniform('time', t)` drives all.
 */
export const Glitch = defineFeature<GlitchApi>({
  name: 'glitch',
  requires: ['instancePosition'],
  attributes: {glitch: {size: 1, usage: 'dynamic'}},
  uniforms: {
    glitchBands: 8,
    glitchHeight: 1,
    glitchShift: 0.25,
    glitchRate: 12,
    glitchColorA: [0, 1, 1],
    glitchColorB: [1, 0, 1],
    // shared: the time of wave(), AnimatedFrames or another feature of the kind is the glitch's
    time: {value: 0, shared: true},
  },
  initialize() {
    this.glitch = 0;
  },
  mesh: {
    order: MeshOrder.Offset + 50,
    transform: (position, ctx) => {
      // the context is handed on whole: destructuring frame or uv would read them, and on a mesh kind that throws
      const {band, stepSeed} = glitchCell(position.y, ctx);
      const amount = clamp(ctx.attribute<'float'>('glitch'), 0, 1);
      const draw = sub(mul(2, cellHash(vec3(band, stepSeed, 0) as Node<'vec3'>)), 1);
      const shift = mul(mul(ctx.uniform<'float'>('glitchShift'), amount), draw);
      return add(position, mul(glitchRight(), shift));
    },
  },
});
