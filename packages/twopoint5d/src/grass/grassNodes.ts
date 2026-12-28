import {
  attribute,
  cameraPosition,
  cameraProjectionMatrix,
  clamp,
  cross,
  distance,
  dot,
  Fn,
  float,
  length,
  max,
  min,
  mix,
  modelWorldMatrix,
  normalize,
  positionGeometry,
  pow,
  screenSize,
  select,
  smoothstep,
  sqrt,
  step,
  texture,
  uniform,
  varyingProperty,
  vec2,
  vec3,
} from 'three/tsl';
import {Color, type DataTexture, Vector3, type Vector4} from 'three/webgpu';
import type {GroundTracks} from '../ground-tracks/GroundTracks.js';
import {cellHash} from '../sprites/features/valueNoise.js';
import type {WindRange} from '../sprites/features/windAt.js';
import {type Wind, WindInternals} from '../wind/Wind.js';
import {CELL, FALL, POWER} from './grassRings.js';

/** The types of three's nodes are lost at every swizzle; the graph below names its nodes plainly. */
// biome-ignore lint/suspicious/noExplicitAny: see above
export type N = any;

/** What the graph of a field reads and `GrassField` writes. */
export const grassUniforms = () => ({
  /** `quality`, and what a long lens adds to it. */
  quality: uniform(1),
  /** The distances shrink by it under a long lens, which shows far grass as large as near grass. */
  lens: uniform(1),
  /** Towards the sun. */
  sun: uniform(new Vector3(-0.4, 1, -0.3).normalize()),
  sunColor: uniform(new Color()),
  shade: uniform(new Color()),
  earColor: uniform(new Color()),
  shine: uniform(1),
});

export type GrassUniforms = ReturnType<typeof grassUniforms>;

/** The parts of a field that are fixed as it is built. */
export interface GrassGraph {
  readonly uniforms: GrassUniforms;
  readonly noise: DataTexture;
  readonly bladeHeight: number;
  /** In blade heights, like `reach`. */
  readonly bladeWidth: number;
  readonly reach: number;
  readonly lean: number;
  readonly bend: WindRange;
  /** Least x and z, greatest x and z. */
  readonly area: Vector4 | undefined;
  readonly groundHeight: (xz: N) => N;
  readonly groundNormal: ((xz: N) => N) | undefined;
  readonly height: ((xz: N) => N) | undefined;
  readonly color: (xz: N, up: N) => N;
  readonly ears: ((xz: N) => N) | undefined;
  readonly wind: Wind | undefined;
  readonly tracks: GroundTracks | undefined;
  readonly sunAt: ((xz: N) => N) | undefined;
  readonly light: ((color: N, sunlit: N, position: N) => N) | undefined;
  readonly finish: ((color: N, position: N) => N) | undefined;
}

/** How dark the foot of a blade is, between its neighbours. */
const FOOT = vec3(0.38, 0.46, 0.42);

/** The thickness of the grass at a distance in blade heights, 1 at the feet of the viewer. */
const thickAt = ({uniforms}: GrassGraph, away: N): N =>
  (away as N).mul(uniforms.lens).div(FALL).add(1).pow(-POWER).mul(uniforms.quality);

/** Two slow noises by place, x for the tone of a tuft and y for its height, about 0.5. Two sizes that share no multiple hide the tile. */
const tuftsAt = ({bladeHeight}: GrassGraph, xz: N, read: (uv: N) => N): N => {
  const p: N = xz.div(bladeHeight);
  const near = read(p.div(37)).xy;
  const wide = read(vec2(p.x.mul(0.8).sub(p.y.mul(0.6)), p.x.mul(0.6).add(p.y.mul(0.8))).div(211)).yx;
  return near.mul(0.6).add(wide.mul(0.4));
};

const lightOf =
  ({uniforms: u, light}: GrassGraph, position: N) =>
  (albedo: N, lit: N): N =>
    light?.(albedo, lit, position) ?? albedo.mul(mix(u.shade as N, u.sunColor as N, lit));

/** How much sun a surface takes that faces along `normal`. */
const facingSun = ({uniforms}: GrassGraph, normal: N): N => smoothstep(0.02, 0.62, dot(normal, uniforms.sun as N));

const normalAt = ({groundNormal, groundHeight, bladeHeight}: GrassGraph, xz: N, height: N): N => {
  if (groundNormal !== undefined) return groundNormal(xz);
  const beside = bladeHeight * 0.5;
  return normalize(
    vec3(height.sub(groundHeight(xz.add(vec2(beside, 0)))), beside, height.sub(groundHeight(xz.add(vec2(0, beside))))),
  );
};

/** The bent blades turn their pale flanks to the sky in a gust; the root of a colour is paler and keeps its hue. */
const paleOf = (albedo: N): N => sqrt(max(albedo, 0));
const inGust = (lit: N): N => lit.mul(0.75).add(0.12);

/** How much light comes through a blade that is seen against the sun. */
const throughAt = ({uniforms}: GrassGraph, view: N): N => {
  const sun = uniforms.sun as N;
  return pow(max(dot(view, sun), 0), 5).mul(smoothstep(0, 0.1, sun.y));
};

/** Where a vertex of a blade goes, in the space of its patch, and the colour it has there, in the varying `tone`. */
export function grassBlade(graph: GrassGraph): {position: N; tone: N} {
  const {uniforms, bladeHeight: H, wind, tracks} = graph;
  const u = uniforms as N;
  const place: N = attribute('bladePlace', 'vec3');
  const look: N = attribute('bladeLook', 'vec4');
  const across: N = positionGeometry.x;
  const tone: N = varyingProperty('vec3', 'grassTone');

  const position: N = Fn(() => {
    const origin: N = (modelWorldMatrix as N)[3].xyz;
    // every cell mirrors and turns the same blades its own way
    const cell: N = place.xy.div(CELL).round().toVar();
    const inside: N = place.xy.sub(cell.mul(CELL)).toVar();
    const dice: N = cellHash(
      vec3(
        origin.xz
          .div(CELL * H)
          .add(cell)
          .floor(),
        0,
      ) as N,
    ).toVar();
    const mirrored = inside.mul(
      vec2(step(0.5, dice), step(0.5, dice.mul(2).fract()))
        .mul(2)
        .sub(1),
    );
    // from the middle of the patch: the place in the world would lose the width of a blade far from the origin
    const foot: N = cell
      .mul(CELL)
      .add(select(dice.mul(4).fract().greaterThan(0.5), mirrored.yx, mirrored))
      .mul(H)
      .toVar();
    const root: N = origin.xz.add(foot).toVar();
    const ground: N = float(graph.groundHeight(root)).toVar();
    const eye: N = (cameraPosition as N)
      .sub(vec3(root.x, ground, root.y))
      .div(H)
      .toVar();
    const away: N = length(eye).toVar();

    // the thinning: a blade shrinks into the ground before the thickness has come down to its rank
    const thick: N = thickAt(graph, away).toVar();
    const stands: N = smoothstep(0, 0.2, float(1).sub(place.z.div(thick)));
    const full: N = clamp(graph.height?.(root) ?? 1, 0, 1).toVar();
    if (graph.area !== undefined) {
      const area = uniform(graph.area) as N;
      full.mulAssign(select(root.greaterThanEqual(area.xy).all().and(root.lessThanEqual(area.zw).all()), 1, 0));
    }
    const tufts: N = tuftsAt(graph, root, (uv) => (texture(graph.noise, uv) as N).level(0)).toVar();
    const eared: N = graph.ears === undefined ? float(0) : (step(look.x, (graph.ears(root) as N).sub(1 / 512)) as N).toVar();
    const t: N = mix(positionGeometry.y, positionGeometry.z, eared).toVar();
    const tread: N = tracks?.at(root).toVar();
    const crush: N = tread === undefined ? float(0) : tread.z;
    const upright: N = full
      .mul(mix(0.72, 1.16, look.y))
      .mul(mix(0.74, 1.2, tufts.y))
      .mul(mix(1, 1.3, eared))
      .mul(float(1).sub(crush.mul(0.3)))
      .toVar();
    // none grows out to the horizon, and none stands right before the eye
    const before = length(vec3(eye.x, max(eye.y.sub(upright), 0), eye.z));
    const grown: N = stands
      .mul(smoothstep(graph.reach, graph.reach * 0.7, away))
      .mul(smoothstep(0.12, 0.6, before))
      .toVar();
    const tall: N = upright.mul(grown).mul(H).toVar();

    // how far it goes over, in radians along x and z: its own lean, the wind and what treads on it
    const phase: N = look.z.mul(2 * Math.PI).toVar();
    const bend: N = vec2(phase.cos(), phase.sin()).mul(look.y.mul(1.2).add(0.4)).mul(crush.mul(1.8).add(graph.lean)).toVar();
    const gust: N = float(0).toVar();
    if (wind !== undefined) {
      gust.assign(wind.gustNode(root));
      const angle: N = WindInternals.swayNode(wind);
      const sway = angle
        .sub(dot(root, wind.directionNode as N).mul(0.35 / H))
        .add(phase.mul(0.35))
        .sin();
      // whole multiples of the sway, whose angle starts anew after a turn
      const flutter = angle
        .mul(5)
        .add(phase)
        .sin()
        .add(angle.mul(8).add(look.w.mul(6.28)).sin())
        .mul(0.5);
      const push = sway
        .mul(0.08)
        .add(flutter.mul(gust.mul(0.09).add(0.02)))
        .add(gust.mul(0.7))
        .add(0.3)
        .mul(mix(graph.bend[0], graph.bend[1], wind.strengthNode as N))
        .mul(float(1).sub(crush.mul(0.6)));
      bend.addAssign((wind.directionNode as N).mul(push));
    }
    if (tread !== undefined) bend.addAssign(tread.xy.mul(1.75));
    const far: N = length(bend).toVar();
    const angle: N = clamp(far, 0.02, 1.75).toVar();
    const lean: N = bend.div(max(far, 0.001)).toVar();

    // an arc of the length of the blade: the farther it goes over the lower its tip, and it never stretches
    const turn: N = angle.mul(t).toVar();
    const out = float(1).sub(turn.cos()).div(angle).mul(tall);
    // what was trodden on lies on the ground, however it bends
    const up = turn
      .sin()
      .div(angle)
      .mul(tall)
      .mul(float(1).sub(crush.mul(0.75)));

    // half its own way, half towards the camera: none is seen on its edge
    const toEye = normalize(eye.xz.add(1e-4));
    const facing: N = vec2(toEye.y.negate(), toEye.x).toVar();
    const own: N = vec2(phase.mul(1.7).cos(), phase.mul(1.7).sin()).toVar();
    const side: N = normalize(mix(own.mul(select((dot(own, facing) as N).lessThan(0), -1, 1)), facing, 0.62) as N).toVar();
    // the fewer the wider, and never thinner than a pixel, which would flicker
    const pixel = away.mul(H).div((cameraProjectionMatrix as N)[1].y.abs().mul((screenSize as N).y));
    const wide = max(thick.pow(-0.42).mul((graph.bladeWidth * H) / 2), pixel.mul(1.35)).mul(mix(0.75, 1.25, look.w));
    const leaf = float(1).sub(t.pow(1.8));
    const ear = mix(0.2, 0.62, smoothstep(0.62, 0.76, t)).mul(smoothstep(1, 0.86, t));
    const half: N = wide
      .mul(mix(leaf, ear, eared))
      .mul(stands)
      .mul(smoothstep(0, 0.2, full))
      .mul(across);

    const from: N = vec3(
      foot.x.add(lean.x.mul(out)).add(side.x.mul(half)),
      // a little into the ground, whose drawn surface may lie lower than its height
      ground
        .sub(origin.y)
        .add(up)
        .sub(0.02 * H),
      foot.y.add(lean.y.mul(out)).add(side.y.mul(half)),
    ).toVar();
    const at: N = from.add(origin).toVar();

    // the colour, worked out here as well: a blade is too thin to need more
    const light = lightOf(graph, at);
    const normal = normalAt(graph, root, ground);
    const flank = cross(vec3(side.x, 0, side.y), vec3(lean.x.mul(turn.sin()), turn.cos(), lean.y.mul(turn.sin())));
    const rounded = normalize(mix(normal, normalize(flank).mul(select(flank.y.lessThan(0), -1, 1)), 0.22));
    const sunlit: N = float(graph.sunAt?.(root) ?? 1).toVar();
    const lit: N = sunlit.mul(facingSun(graph, rounded)).toVar();
    const albedo: N = vec3(graph.color(root, t))
      .mul(mix(0.76, 1.24, tufts.x))
      .mul(mix(0.85, 1.15, look.z))
      .toVar();
    const pale: N = paleOf(albedo).toVar();
    // far off the feet are hidden behind the next blades
    const rise = smoothstep(0.08, 1, t.add(smoothstep(20, 150, away).mul(0.45)));
    tone.assign(mix(light(albedo.mul(FOOT), lit.mul(0.6)), light(albedo, lit).mul(1.1), rise));
    if (wind !== undefined) {
      tone.addAssign(light(pale, inGust(lit)).mul(gust.mul(t.mul(t)).mul(u.shine).mul(0.8)));
    }
    // against the sun the tips glow through
    const view = normalize(at.sub(cameraPosition));
    tone.addAssign(light(pale, sunlit).mul(throughAt(graph, view)).mul(sunlit).mul(t.mul(0.5)));
    if (graph.ears !== undefined) {
      const head = u.earColor.mul(mix(0.55, 1.1, smoothstep(0.6, 0.95, t)).mul(mix(0.8, 1.1, look.z)));
      tone.assign(mix(tone, light(head, lit), smoothstep(0.55, 0.72, t).mul(eared).mul(0.9)));
    }
    // trodden grass lies in its own shade
    tone.mulAssign(float(1).sub(crush.mul(0.25)));
    if (graph.finish !== undefined) tone.assign(graph.finish(tone, at));
    return from;
  })();
  return {position, tone};
}

/** The colour of the ground under the grass and beyond the last blade. */
export function turfColor(graph: GrassGraph, position: N): N {
  const {uniforms, wind} = graph;
  const u = uniforms as N;
  return Fn(() => {
    const at: N = vec3(position).toVar();
    const xz: N = at.xz;
    const away: N = distance(cameraPosition, at).div(graph.bladeHeight).toVar();
    const light = lightOf(graph, at);
    const tufts: N = tuftsAt(graph, xz, (uv) => texture(graph.noise, uv)).toVar();
    const sunlit: N = float(graph.sunAt?.(xz) ?? 1).toVar();
    const normal: N = vec3(normalAt(graph, xz, float(graph.groundHeight(xz)))).toVar();
    const lit: N = sunlit.mul(facingSun(graph, normal)).toVar();
    const view: N = normalize(at.sub(cameraPosition)).toVar();
    // at a flat glance the blades show their tips, from above their feet as well
    const flat: N = smoothstep(0.22, 0, dot(view, normal).abs()).toVar();
    const albedo: N = vec3(graph.color(xz, mix(0.56, 0.74, flat)))
      .mul(mix(0.76, 1.24, tufts.x))
      .toVar();
    // near by the blades hide the soil and leave it dark between them; where they thin out it is the grass itself
    const covered: N = smoothstep(0.35, 0.02, thickAt(graph, away)).toVar();
    const full = clamp(graph.height?.(xz) ?? 1, 0, 1);
    const open: N = max(covered, float(1).sub(full)).toVar();
    const tone: N = mix(light(albedo.mul(FOOT), lit.mul(0.6)), light(albedo, lit).mul(mix(0.93, 1.03, flat)), open).toVar();
    if (graph.ears !== undefined) {
      const eared: N = clamp(graph.ears(xz), 0, 1).toVar();
      // they stand above the rest: at a flat glance a few are all one sees
      const seen = mix(eared.mul(0.4), float(1).sub(eared).pow(2).oneMinus().mul(0.8), flat).mul(covered);
      tone.assign(
        mix(
          tone.mul(
            eared
              .mul(covered)
              .mul(mix(-0.25, 0, flat))
              .add(1),
          ),
          light(u.earColor.mul(mix(0.8, 1, flat)), lit),
          seen,
        ),
      );
    }
    // the gusts run on beyond the last blade
    if (wind !== undefined) {
      tone.addAssign(
        light(paleOf(albedo), inGust(lit)).mul(
          (wind.gustNode(xz) as N)
            .mul(covered)
            .mul(full)
            .mul(u.shine)
            .mul(mix(0.4, 0.6, flat)),
        ),
      );
    }
    // against the sun it glows as the tips do
    tone.addAssign(light(paleOf(albedo), sunlit).mul(throughAt(graph, view)).mul(sunlit).mul(covered.mul(full).mul(0.25)));
    return tone;
  })();
}

/** The colour split at white: what is brighter is the emission, which a bloom of what the materials emit picks up. */
export const splitAtWhite = (tone: N): {color: N; emissive: N} => ({
  color: min(tone, 1),
  emissive: max((tone as N).sub(1), 0),
});
