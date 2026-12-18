import {ColorOrder, defineFeature, type StagePostProcess} from '@spearwolf/twopoint5d';
import {
  add,
  clamp,
  color,
  div,
  float,
  fract,
  fwidth,
  luminance,
  max,
  min,
  mix,
  mul,
  select,
  smoothstep,
  sub,
  vec4,
} from 'three/tsl';
import {Color, type Node, type TextureNode} from 'three/webgpu';

/** The inks of the three pictures a sprite is blended from, in the weights view and on the sheet view. */
export const PICTURE_INKS = ['#35b8c4', '#d8559a', '#f0c24b'] as const;

/** The ink of the lines of the cut. */
export const LINE_INK = '#2a1f33';

/** The overdraw ramp: no sprite, then from ink over violet to pale yellow at {@link OVERDRAW_FULL} sprites. */
export const OVERDRAW_INKS = ['#1d1626', '#6d3f9c', '#f6efb4'] as const;

/** how many sprites shaded over each other reach the end of the ramp */
export const OVERDRAW_FULL = 12;

/** where on the ramp violet lies, as a share of it */
export const OVERDRAW_VIOLET_AT = 0.3;

/** What a material of the overdraw view writes for each fragment it shades, added up: a count of one. */
export const COUNT_ONE = vec4(1, 1, 1, 1);

/** `palmInk`: the lines of the cut over the picture */
export const INK_LINES = 1;

/** `palmInk`: the three pictures in three inks */
export const INK_WEIGHTS = 2;

const NOTHING = 1e-4;

/**
 * Two diagnostic views of an impostor, after its light, by the uniform `palmInk`: the eight bands of its
 * strip as thin ink lines — the lines between the bands and the two sides, drawn where the strip has no
 * content as well —, or the three pictures it is blended from in three inks, each where its picture covers
 * the point the pixel shows, by its weight. The texture `palmInkSheet` is the colour of the sheet.
 */
export const PalmInk = defineFeature({
  name: 'palmInk',
  requires: ['impostorSurface'],
  uniforms: {palmInk: INK_LINES},
  textures: {palmInkSheet: {}},
  color: {
    order: ColorOrder.Flash + 100,
    transform: (lit, ctx) => {
      const impostor = ctx.frame.impostor!;

      // the base uv runs from 0 to 1 across each band and down the strip, a band every 1/8. The sprite is
      // cut out by the alpha test, so a line is drawn or not: about a pixel to each side of it
      const uv = ctx.attribute<'vec2'>('uv');
      const band = mul(uv.y, 8);
      const across = div(min(fract(band), sub(1, fract(band))), max(fwidth(band), NOTHING));
      const side = div(min(uv.x, sub(1, uv.x)), max(fwidth(uv.x), NOTHING));
      const onLine = min(across, side).lessThan(1);
      const lines = select(onLine, vec4(color(LINE_INK), 1), lit);

      // how much each picture covers where it is read, times its weight
      const {weights} = impostor;
      const cover = (k: 0 | 1 | 2): Node<'float'> => {
        const sheet = (ctx.sample('palmInkSheet', impostor.at![k]!) as unknown as TextureNode).level(impostor.level);
        return mul(sheet.a, [weights.x, weights.y, weights.z][k]!) as unknown as Node<'float'>;
      };
      const covers = [cover(0), cover(1), cover(2)] as const;
      const inked = (k: 0 | 1 | 2) =>
        mul(color(PICTURE_INKS[k]) as unknown as Node<'vec3'>, covers[k]) as unknown as Node<'vec3'>;
      const inks = div(add(inked(0), inked(1), inked(2)), max(add(covers[0], covers[1], covers[2]), NOTHING));
      // the light of the picture keeps the form readable under the inks
      const form = mix(float(0.35), float(1.25), clamp(mul(luminance(lit.rgb), 2.5), 0, 1));
      const blended = vec4(mul(inks, form), lit.a);

      return select(ctx.uniform<'float'>('palmInk').greaterThan(1.5), blended, lines) as unknown as Node<'vec4'>;
    },
  },
});

const smoothstep01 = (from: number, to: number, x: number): number => {
  const t = Math.min(Math.max((x - from) / (to - from), 0), 1);
  return t * t * (3 - 2 * t);
};

/**
 * The overdraw view as a post-process of the stage: the counts the materials of the view added up, as a
 * ramp from ink over violet to pale yellow, blended in linear colour; {@link overdrawGradient} is its legend.
 */
export const overdrawRamp: StagePostProcess = {
  build: ({pass}) => {
    const share = clamp(div(pass.r, OVERDRAW_FULL), 0, 1);
    const [ink, violet, pale] = OVERDRAW_INKS.map((hex) => color(hex));
    const ramp = mix(
      mix(ink!, violet!, smoothstep(0, OVERDRAW_VIOLET_AT, share)),
      pale!,
      smoothstep(OVERDRAW_VIOLET_AT, 1, share),
    );
    return vec4(ramp, 1);
  },
};

/** The legend of {@link overdrawRamp} as a CSS gradient: the same ramp, worked out at 25 stops. */
export function overdrawGradient(): string {
  const [ink, violet, pale] = OVERDRAW_INKS.map((hex) => new Color(hex));
  const stops = Array.from({length: 25}, (_, i) => {
    const share = i / 24;
    const at = ink!
      .clone()
      .lerp(violet!, smoothstep01(0, OVERDRAW_VIOLET_AT, share))
      .lerp(pale!, smoothstep01(OVERDRAW_VIOLET_AT, 1, share));
    return `#${at.getHexString()} ${(share * 100).toFixed(1)}%`;
  });
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}
