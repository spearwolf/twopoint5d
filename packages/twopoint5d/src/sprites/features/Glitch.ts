import {
  abs,
  add,
  clamp,
  div,
  dot,
  floor,
  fract,
  length,
  max,
  min,
  mix,
  mod,
  mul,
  positionLocal,
  step,
  sub,
  vec3,
  vec4,
} from 'three/tsl';
import type {Node} from 'three/webgpu';
import {cameraRightLocal} from '../cameraNodes.js';
import {ColorOrder, defineFeature, MeshOrder, type SpriteFrameContext} from '../SpriteFeature.js';
import {cellHash, positionHash} from './valueNoise.js';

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
const SEED_SPREAD = 65536;

// the look of the colour stage, each term scaled by the glitch: the flicker scales the colour by up to
// ±0.3 at glitch 1; 4 scanlines a band, the upper quarter of each darkened by up to 0.4; the band tinted
// up to 0.35 towards its fringe colour; the bottom 0.15 of a band a line of pure fringe colour
const FLICKER = 0.6;
const SCANLINES = 4;
const SCANLINE_DARK_FROM = 0.75;
const SCANLINE_DARK = 0.4;
const TINT = 0.35;
const FRINGE_LINE = 0.15;

// the band the flicker draws with, below every band of the object, and the salt of the block draw
const FLICKER_BAND = -1;
const BLOCK_SALT = 7;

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
 * The band of a vertex, its position in band units, the count of bands and the seed of the step, the
 * same in the mesh and the colour stage. `height` is the y of the placed vertex in the local space of
 * the mesh; the foot, `instancePosition.y`, is taken off here.
 *
 * ```text
 * B        = max(floor(glitchBands), 1)
 * u        = clamp((height − foot) / max(glitchHeight, 1e-6), 0, 1) · B
 * band     = min(floor(u + 0.001), B − 1)
 * stepSeed = cellHash(mod(floor(time · glitchRate), 4096), positionHash(instancePosition) · 65536, 0) · 65536
 * ```
 * @internal
 */
export function glitchCell(
  height: Node<'float'>,
  {attribute, uniform}: SpriteFrameContext,
): {
  readonly band: Node<'float'>;
  readonly u: Node<'float'>;
  readonly bands: Node<'float'>;
  readonly stepSeed: Node<'float'>;
} {
  const instance = attribute<'vec3'>('instancePosition');
  const bands = max(floor(uniform<'float'>('glitchBands')), 1) as Node<'float'>;
  const above = sub(height, instance.y);
  const u = mul(clamp(div(above, max(uniform<'float'>('glitchHeight'), EPSILON)), 0, 1), bands) as Node<'float'>;
  const band = min(floor(add(u, BAND_BIAS)), sub(bands, 1)) as Node<'float'>;
  const step = mod(floor(mul(uniform<'float'>('time'), uniform<'float'>('glitchRate'))), STEP_WRAP);
  const seed = positionHash(instance);
  const stepSeed = mul(cellHash(vec3(step, mul(seed, SEED_SPREAD), 0) as Node<'vec3'>), SEED_SPREAD) as Node<'float'>;
  return {band, u, bands, stepSeed};
}

/**
 * Breaks the sprite or model up like a broken render: it is cut into `glitchBands` bands of height
 * above its foot, `instancePosition.y`, up to `glitchHeight`, and each band slips sideways along the
 * right of the camera, flattened onto the ground, by its own draw of up to `glitchShift · glitch`,
 * drawn anew `glitchRate` times a second — a mesh stage at `MeshOrder.Offset + 50`, after `wave()` and
 * before a shadow or a mirror projects, so those slip with their object. A colour stage at
 * `ColorOrder.Dissolve + 50`, after `Dissolve` and before the passes, breaks up what a dissolve left,
 * its glowing edge included — both only lower the alpha, so the cut is the same in either order: the
 * colour flickers once per step, scanlines darken each band, the band takes a tint of its fringe colour,
 * a line of pure fringe colour runs along its bottom, and blocks a band high and as wide, counted along
 * the flat right from the foot, drop out — none at glitch 0, which leaves the colour as it is, all at 1.
 * The colour stage reads the height of the fragment through `positionLocal`, the vertex as the mesh
 * stages left it, and takes it absolute, so a reflection at the foot glitches as its object does; at the
 * foot itself, where a sprite lying flat on the ground sits whole, it draws no fringe line. It reads neither
 * frame nor uv, so it runs on a sprite kind and a mesh kind alike.
 *
 * A pass that projects, as `ShadowPass` does, draws the mesh stage before its projection, so the shadow
 * slips band by band with its object, and runs the colour stage before `ShadowMask`, so the blocks drop
 * the shadow's coverage and all of it goes at 1. The shadow's colour stage reads the projected height,
 * near the foot, so its blocks are not the object's block for block: it breaks up and goes with its
 * object, not pixel for pixel.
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
  color: {
    order: ColorOrder.Dissolve + 50,
    transform: (color, ctx) => {
      // the height above the foot, taken absolute: a reflection mirrored at the foot carries the bands of
      // its object; glitchCell() takes the foot off the placed height it is handed
      const foot = ctx.attribute<'vec3'>('instancePosition').y;
      const above = abs(sub(positionLocal.y, foot));
      const {band, u, bands, stepSeed} = glitchCell(add(foot, above) as Node<'float'>, ctx);
      const amount = clamp(ctx.attribute<'float'>('glitch'), 0, 1);
      const on = step(EPSILON, amount);

      const flicker = cellHash(vec3(FLICKER_BAND, stepSeed, 0) as Node<'vec3'>);
      const flickered = mul(color.rgb, add(1, mul(mul(FLICKER, amount), sub(flicker, 0.5))));
      const dark = step(SCANLINE_DARK_FROM, fract(mul(u, SCANLINES)));
      const scanned = mul(flickered, sub(1, mul(mul(SCANLINE_DARK, amount), dark)));
      const colorDraw = cellHash(vec3(band, stepSeed, 1) as Node<'vec3'>);
      const fringe = mix(ctx.uniform<'vec3'>('glitchColorA'), ctx.uniform<'vec3'>('glitchColorB'), step(0.5, colorDraw));
      const tinted = mix(scanned, fringe, mul(TINT, amount));
      // 1 in the bottom of the band; u − band dips to −0.001 at the border the bias counts to the band above
      const inLine = sub(1, step(FRINGE_LINE, sub(u, band)));
      // no line at the foot itself: a sprite lying flat on the ground sits there whole
      const rgb = mix(tinted, fringe, mul(mul(on, inLine), step(EPSILON, above)));

      const blockWidth = div(max(ctx.uniform<'float'>('glitchHeight'), EPSILON), bands);
      const along = dot(sub(positionLocal, ctx.attribute<'vec3'>('instancePosition')), glitchRight());
      const column = floor(div(along, blockWidth));
      const kept = step(amount, cellHash(vec3(column, band, add(stepSeed, BLOCK_SALT)) as Node<'vec3'>));
      return vec4(rgb, mul(color.a, kept));
    },
  },
});
