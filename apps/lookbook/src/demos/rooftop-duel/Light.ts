import {color, mix, uniform, vec2, vec3} from 'three/tsl';
import {Vector2} from 'three/webgpu';
import {dots, INK, type N} from './print';

/** What lights the page: lightning over everything, neon tubes on the wet roof, the shadows under the fighters. */
export class Light {
  /** 0 the night, 1 the flash of a bolt */
  readonly flash = uniform(0);
  /** 1 shows where the gusts are, printed on the roofs */
  readonly chart = uniform(0);
  /** the ground under each fighter: x, and how close the feet are to it */
  readonly feet = [uniform(new Vector2(-3, 1)), uniform(new Vector2(1, 1))] as const;

  /** The flash on a surface. */
  lit(ink: N): N {
    return ink.mul(this.flash.mul(1.1).add(1)).add(vec3(0.05, 0.09, 0.12).mul(this.flash));
  }

  /** The chart of the gusts: a dot screen on the ground, its dots as large as the gust is strong. */
  charted(ink: N, xz: N, gust: N, cell: number): N {
    const screen = dots(xz, cell, gust.mul(0.62), 0.6);
    const strong = gust.smoothstep(0.35, 0.9);
    const chart = mix(color('#101a2c'), mix(color(INK.petrol).mul(1.5), color(INK.signal).mul(1.3), strong), screen);
    return mix(ink, chart, this.chart.mul(0.92));
  }

  /** The two shadows on the roof, 0 to 1. */
  shadeAt(xz: N): N {
    const under = (foot: N): N => {
      const away: N = xz.sub(vec2(foot.x, 0.02)).div(vec2(0.62, 0.2)).length();
      return away.smoothstep(0.25, 1.25).oneMinus().mul(foot.y);
    };
    return under(this.feet[0]).max(under(this.feet[1]));
  }
}
