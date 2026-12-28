import {cos, float, fract, fwidth, max, mix, sin, smoothstep, vec2} from 'three/tsl';

/** TSL chains lose their type at every swizzle; the shaders of this demo name their nodes plainly */
export type N = any;

/** The four inks of the page, in sRGB. */
export const INK = {night: '#0b0f1c', petrol: '#3c6a80', bone: '#efe2cc', signal: '#ff4326'} as const;

/** The place on a picture of the store, whose first row is the upper one: `u` to the right, `v` up. */
export const upright = (u: N, v: N): N => vec2(u, float(1).sub(v));

/**
 * A dot screen, as a press prints a grey: dots of ink on a grid `cell` wide, turned by `turn`, that grow with
 * `amount` until they run into each other. Answers the ink, 0 or 1 with a soft edge.
 */
export function dots(place: N, cell: number, amount: N, turn = 0.42): N {
  const grid: N = vec2(
    place.x.mul(cos(turn)).sub(place.y.mul(sin(turn))),
    place.x.mul(sin(turn)).add(place.y.mul(cos(turn))),
  ).div(cell);
  const away: N = fract(grid).sub(0.5).length();
  const edge: N = max(fwidth(grid.x).add(fwidth(grid.y)).mul(0.5), 0.03);
  const reach: N = amount.clamp(0, 1).sqrt().mul(0.74);
  const ink: N = float(1).sub(smoothstep(reach.sub(edge), reach.add(edge), away));
  // where the dots are smaller than a pixel the screen is the grey itself
  return mix(ink.mul(smoothstep(0, 0.02, amount)), amount.clamp(0, 1), smoothstep(0.5, 1.1, edge));
}
