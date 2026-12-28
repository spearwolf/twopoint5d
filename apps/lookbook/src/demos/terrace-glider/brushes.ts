import {
  abs,
  atan,
  cameraPosition,
  color,
  distance,
  dot,
  exp2,
  float,
  floor,
  fract,
  fwidth,
  log2,
  max,
  min,
  mix,
  round,
  sin,
  smoothstep,
  step,
  texture,
  vec2,
  vec3,
} from 'three/tsl';
import type {Texture} from 'three/webgpu';
import {type N, ink} from './daylight';
import type {Brush, Spot} from './Ground';
import {BLOCK, FLOOR, LOT, STOREY, WALL} from './lands';

export interface Paints {
  rock: Texture;
  crop: Texture;
  wall: Texture;
  facade: Texture;
  roof: Texture;
}

/** the step aside, in metres, the slope of the terraces is read over */
const ASIDE = 1.5;

const dice = (at: N): N => fract(sin(dot(at, vec2(127.1, 311.7))).mul(43758.545));

/** a picture laid against a steep face, upright, whichever way the face looks */
const upright = (picture: Texture, {position, normal}: Spot, size: number): N => {
  const side = step(abs(normal.x), abs(normal.z));
  const uv: N = vec2(mix(position.z, position.x, side), position.y.negate()).div(size);
  // the jump from one side to the other must not reach the mip level
  return (texture(picture, uv) as N).grad(vec2(0, 0).add(positionStep(position, size).x), positionStep(position, size).y).rgb;
};

const positionStep = (position: N, size: number): {x: N; y: N} => {
  const wide: N = position.dFdx();
  const high: N = position.dFdy();
  return {x: vec2(max(abs(wide.x), abs(wide.z)), wide.y).div(size), y: vec2(max(abs(high.x), abs(high.z)), high.y).div(size)};
};

/** 1 where a line of the width `half * 2` runs along `value` 0, never thinner than a pixel, and paler then */
const line = (value: N, half: N, blur: N): N => {
  const wide: N = max(half, blur.mul(0.6));
  return smoothstep(wide.add(blur.mul(0.5)), wide.sub(blur.mul(0.5)), abs(value)).mul(half.div(wide));
};

const rockOf = (paints: Paints, spot: Spot, tones: readonly [string, string, string], inked = 0.55): N => {
  const {position, normal} = spot;
  const strata = sin(position.y.mul(0.21).add(sin(position.x.div(90)).mul(1.5)))
    .mul(0.5)
    .add(0.5);
  const drawn: N = mix(
    upright(paints.rock, spot, 26),
    texture(paints.rock, position.xz.div(34)).rgb,
    smoothstep(0.7, 0.85, normal.y),
  );
  const tone = mix(color(tones[0]), color(tones[1]), smoothstep(0.35, 0.65, strata));
  const grain = dot(drawn, vec3(0.45, 0.45, 0.1)).mul(2.6);
  return mix(drawn.mul(1.05), tone.mul(grain), inked).mul(
    mix(vec3(1), color(tones[2]), smoothstep(0.8, 0.95, normal.y).mul(0.6)),
  );
};

/** The farmed gorges: dry-stone walls, rows of crops that follow the slope, orange rock where it is too steep to plough. */
export const terracesBrush =
  (paints: Paints): Brush =>
  (spot) => {
    const {position, normal, face, faceAt} = spot;
    const away = distance(cameraPosition, position);
    const wheel: N = face.xy.sub(0.5);
    // where in its terrace a place lies: 0 its outer edge, then the field, then the wall of the next one
    const turn: N = fract(
      atan(wheel.y, wheel.x)
        .div(2 * Math.PI)
        .add(1),
    );
    const blur: N = fwidth(wheel).length().div(Math.PI).add(1e-4);
    // how many terraces a metre climbs, out of the layer a step aside: it turns the place in the terrace into metres, for
    // whatever is as wide as people build it
    const turned = (x: number, z: number): N => {
      const aside: N = faceAt(position.xz.add(vec2(x, z))).xy.sub(0.5);
      return atan(wheel.x.mul(aside.y).sub(wheel.y.mul(aside.x)), wheel.dot(aside)).div(2 * Math.PI * ASIDE);
    };
    const rise: N = vec2(turned(ASIDE, 0), turned(0, ASIDE))
      .length()
      .clamp(1 / 70, 1 / 5);
    const metres = turn.div(rise);
    const inWall = smoothstep(blur.negate(), blur, turn.sub(1 - WALL)).mul(smoothstep(0, blur, float(1).sub(turn)));
    const storey = floor(position.y.div(STOREY).add(0.4));

    // a field ends at a footpath; next to it grows something else
    const parcel: N = vec2(position.x.mul(0.8).add(position.z.mul(0.6)), position.x.mul(-0.6).add(position.z.mul(0.8))).div(58);
    const crop = dice(floor(parcel).add(storey.mul(vec2(7, 13))));
    const greens = mix(color('#2c8a2f'), color('#8fc01f'), step(0.3, crop));
    const others = mix(mix(greens, color('#17603f'), step(0.62, crop)), color('#ee7420'), step(0.86, crop));
    const leaves: N = texture(paints.crop, position.xz.div(6)).rgb;
    const leaf = dot(leaves, vec3(0.3, 0.6, 0.1)).mul(2.7);
    const nearby = smoothstep(380, 90, away);
    const grown = others.mul(mix(float(0.92), leaf, nearby.mul(0.85).add(0.15)));
    // rows two metres apart, a whole number of them in every field
    const count = exp2(
      round(
        log2(
          float(1 - WALL)
            .div(rise)
            .div(2.4),
        ),
      ).max(1),
    );
    const row = turn.div(1 - WALL).mul(count);
    const furrow = line(fract(row).sub(0.5), float(0.12), blur.mul(count).mul(1.3)).mul(smoothstep(0.9, 0.35, blur.mul(count)));
    const planted = mix(grown, color('#2a2413'), furrow.mul(0.85));
    const footpath = line(fract(parcel.x).sub(0.5), float(0.014), fwidth(parcel.x));
    const dust = color('#e0c692');
    // every fifth terrace carries a road along its edge
    const road = smoothstep(0.2, -0.2, abs(metres.sub(3.4)).sub(1.5)).mul(step(storey.mod(5), 0.5));
    const coping = smoothstep(0.15, -0.15, metres.sub(0.75))
      .mul(smoothstep(700, 300, away))
      .mul(smoothstep(1 / 8, 1 / 11, rise));
    const floorOf = mix(mix(planted, dust, max(footpath, road)), color('#c3b596'), coping);
    const stones: N = upright(paints.wall, spot, 6).mul(1.35);
    // ivy hangs over the walls, in curtains of its own length each
    const across = position.x.sub(position.z).mul(0.55);
    const curtain = mix(
      dice(vec2(floor(across), storey)),
      dice(vec2(floor(across).add(1), storey)),
      smoothstep(0, 1, fract(across)),
    );
    const ragged = dot((texture(paints.crop, position.xz.add(position.y).div(9)) as N).rgb, vec3(0.3)).mul(0.16);
    const ivy = smoothstep(0.02, -0.02, float(1).sub(turn).sub(curtain.sub(0.38).mul(0.3)).sub(ragged.sub(0.05)));
    const hung = mix(stones, color('#2f7d2f').mul(upright(paints.crop, spot, 5).g.mul(1.7).add(0.12)), ivy);
    const foot = line(turn.sub(1 - WALL), float(0.018), blur);
    const farm = mix(mix(floorOf, hung, inWall), ink, foot.mul(0.75));

    const rock = rockOf(paints, spot, ['#ee6a1c', '#b84318', '#d9b45c']);
    // on the level rock dry grass, in patches with an edge as cut out of paper
    const patches = dot((texture(paints.rock, position.xz.div(230)) as N).rgb, vec3(1, 0.6, 0)).add(
      (texture(paints.rock, position.xz.div(61)) as N).g,
    );
    const meadow = mix(color('#5f8f2e'), color('#c79a34'), smoothstep(0.86, 0.9, patches)).mul(leaf.mul(0.55).add(0.45));
    const scrub = mix(rock, meadow, smoothstep(0.84, 0.88, normal.y));
    const ploughed = smoothstep(0.42, 0.58, face.z);
    const land = mix(scrub, farm, ploughed);
    const shore = mix(color('#cdb88a'), land, smoothstep(2, 6, position.y));
    return shore;
  };

/** The badland: ash, rust and bone, and a net of cracks. */
export const badlandBrush =
  (paints: Paints): Brush =>
  (spot) => {
    const {position, normal, face} = spot;
    const rock = rockOf(paints, spot, ['#a5605a', '#5c3a4a', '#d8b48c'], 0.92);
    const ash = mix(color('#c79a72'), color('#7d5a5c'), smoothstep(0.42, 0.56, face.x));
    const dirt = mix(ash, color('#ecd3a2'), smoothstep(0.62, 0.66, face.y).mul(0.6));
    const crack = smoothstep(0.045, 0.012, face.z).mul(0.85);
    const flat = smoothstep(0.78, 0.88, normal.y);
    const grain: N = dot(texture(paints.rock, position.xz.div(18)).rgb, vec3(0.5, 0.4, 0.1))
      .mul(1.1)
      .add(0.55);
    return mix(rock, mix(dirt.mul(grain), ink, crack), flat);
  };

/** The stepped city: every house a step of the ground, its windows and its garden painted on. */
export const cityBrush =
  (paints: Paints): Brush =>
  (spot) => {
    const {position, normal, face} = spot;
    // a roof is level: whatever leans is the front of a house, drawn by a coarse level
    const wall = smoothstep(0.94, 0.88, normal.y);
    const front: N = upright(paints.facade, spot, FLOOR * 4);
    const top: N = texture(paints.roof, position.xz.div(LOT)).rgb;
    const tone = mix(color('#fff4e0'), color('#ecd3b4'), step(0.5, face.x));
    // the street runs along two sides of its block: kerbs, a dashed line in its middle, stripes to cross where two meet
    const inBlock: N = fract(position.xz.div(BLOCK)).mul(BLOCK);
    const [along, beside]: N[] = [max(inBlock.x, inBlock.y), min(inBlock.x, inBlock.y)];
    const lane = step(LOT, along);
    const fine = smoothstep(500, 200, distance(cameraPosition, position));
    const kerb = smoothstep(0.1, -0.1, min(beside, float(LOT).sub(beside)).sub(2.4));
    const dashes = step(abs(beside.sub(LOT / 2)), 0.14)
      .mul(step(0.45, fract(along.div(5))))
      .mul(lane);
    const stripes = step(abs(along.sub(LOT + 2.2)), 1.3)
      .mul(step(0.5, fract(beside.div(1.3))))
      .mul(lane);
    const asphalt = mix(color('#5a5f63'), color('#efe4cc'), max(dashes, stripes).mul(fine).mul(float(1).sub(kerb)));
    const paving = mix(color('#c9b795'), color('#a8c08a'), step(0.62, fract(along.div(9))).mul(lane));
    const inStreet = step(beside, LOT);
    const square = mix(color('#d6c39b'), top, 0.12);
    const street: N = mix(square, mix(asphalt, paving, kerb), inStreet);
    const roof = mix(street, top, smoothstep(0.4, 0.6, face.y));
    return mix(roof, front.mul(tone), wall);
  };
