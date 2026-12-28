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
  fwidth,
  length,
  max,
  mix,
  modelWorldMatrix,
  nodeObject,
  normalize,
  positionGeometry,
  pow,
  select,
  smoothstep,
  sqrt,
  step,
  texture,
  uniform,
  vec2,
  vec3,
  vec4,
  viewportSize,
} from 'three/tsl';
import {
  Color,
  type DataTexture,
  InterpolationSamplingMode,
  InterpolationSamplingType,
  type NodeBuilder,
  PropertyNode,
  type Vector4,
} from 'three/webgpu';
import type {GroundTracks} from '../ground-tracks/GroundTracks.js';
import {cellHash} from '../sprites/features/valueNoise.js';
import type {WindRange} from '../sprites/features/windAt.js';
import {SUMMER_SUN} from '../utils/summerDay.js';
import {type Wind, WindInternals} from '../wind/Wind.js';
import {EAR_LENGTH} from './grassBlades.js';
import {CELL, FALL, POWER} from './grassRings.js';

/** The types of three's nodes are lost at every swizzle; the graph below names its nodes plainly. */
// biome-ignore lint/suspicious/noExplicitAny: see above
export type N = any;

/**
 * three's `varyingProperty()`, read within the triangle. Under multisampling a pixel is shaded whose middle lies beside the
 * blade that covers a corner of it; read at the middle, the colour would run on beyond root and tip, into sparks as bright
 * as can be where the blades are flat.
 */
class CentroidVarying extends PropertyNode<'vec3'> {
  override generate(builder: NodeBuilder): string {
    const {PERSPECTIVE} = InterpolationSamplingType;
    const from = builder as N;
    const varying = from.getVaryingFromNode(this, this.name, 'vec3', PERSPECTIVE, InterpolationSamplingMode.CENTROID);
    varying.needsInterpolation = true;
    return from.getPropertyName(varying);
  }
}

/** What the graph of a field reads and `GrassField` writes. */
export const grassUniforms = () => ({
  /** `quality`, and what a long lens adds to it. */
  quality: uniform(1),
  /** The distances shrink by it under a long lens, which shows far grass as large as near grass. */
  lens: uniform(1),
  /** Towards the sun. */
  sun: uniform(SUMMER_SUN.clone()),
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
  readonly growth: ((xz: N) => N) | undefined;
  readonly color: (xz: N, up: N) => N;
  readonly ears: ((xz: N) => N) | undefined;
  /** The share of its stalk a seed head takes. */
  readonly earLength: number;
  readonly wind: Wind | undefined;
  readonly tracks: GroundTracks | undefined;
  readonly sunAt: ((position: N) => N) | undefined;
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

/** How flat a glance falls on the ground, 0 from above to 1: then the blades show their tips, from above their feet as well. */
const flatAt = (view: N, normal: N): N => smoothstep(0.22, 0, dot(view, normal).abs());

/**
 * The meadow as one surface, seen from so far that no blade stands out: what the colour of a blade comes to at the end of
 * the reach, and that of the ground beyond it. So the two meet in every gust, light and colour.
 */
const asOne = (flat: N) => ({
  /** The height on the blades whose colour is seen. */
  up: mix(0.56, 0.74, flat) as N,
  /** How bright they are against a flat ground of their colour. */
  gain: mix(0.98, 1.12, flat) as N,
  /** What of the light of a gust and of a low sun is seen. */
  shine: 0.24,
  through: 0.25,
});

/**
 * The share of the picture the seed heads cover from far: they stand above the rest, so at a flat glance a few are all one
 * sees. A longer head is slimmer, and covers more all the same.
 */
const headsSeen = ({earLength}: GrassGraph, ears: N, flat: N): N => {
  const share: N = ears.mul(Math.sqrt(earLength / EAR_LENGTH)).min(1);
  return mix(share.mul(0.4), share.oneMinus().pow(2).oneMinus().mul(0.8), flat);
};

/** The grains of a seed head, in two rows that lean to its tip: how bright they are. Where they are finer than a pixel their mean is left. */
const grainsAt = (onHead: N): N => {
  const rows: N = onHead.y.mul(60).toVar();
  const aside: N = onHead.x.abs().toVar();
  const grain = mix(0.62, 1.12, smoothstep(0, 0.55, rows.sub(aside.mul(0.9)).fract())).mul(
    mix(0.78, 1, smoothstep(0.02, 0.2, aside)),
  );
  return mix(1, mix(0.95, grain, smoothstep(0.55, 0.2, fwidth(rows))), smoothstep(0.4, 0.8, onHead.z));
};

/** Where a vertex of a blade goes, in the space of its patch, and the colour it has there, in the varying `tone`. */
export function grassBlade(graph: GrassGraph): {position: N; tone: N} {
  const {uniforms, bladeHeight: H, wind, tracks} = graph;
  const u = uniforms as N;
  const place: N = attribute('bladePlace', 'vec3');
  const look: N = attribute('bladeLook', 'vec4');
  const across: N = positionGeometry.x;
  const head: N = attribute('bladeHead', 'vec3');
  const tone: N = nodeObject(new CentroidVarying('vec3', 'grassTone', true));
  // across the blade, up it, and whether it is head
  const onHead: N = nodeObject(new CentroidVarying('vec3', 'grassHead', true));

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
    const full: N = fullAt(graph, root).toVar();
    const tufts: N = tuftsAt(graph, root, (uv) => (texture(graph.noise, uv) as N).level(0)).toVar();
    const ears: N = clamp(graph.ears?.(root) ?? 0, 0, 1).toVar();
    const eared: N = graph.ears === undefined ? float(0) : (step(look.x, ears.sub(1 / 512)) as N).toVar();
    const t: N = mix(positionGeometry.y, head.x, eared).toVar();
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
    const over: N = length(bend).toVar();
    const angle: N = clamp(over, 0.02, 1.75).toVar();
    const lean: N = bend.div(max(over, 0.001)).toVar();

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
    const pixel = away.mul(H).div((cameraProjectionMatrix as N)[1].y.abs().mul((viewportSize as N).y));
    const wide = max(thick.pow(-0.42).mul((graph.bladeWidth * H) / 2), pixel.mul(1.35)).mul(mix(0.75, 1.25, look.w));
    const leaf = float(1).sub(t.pow(1.8));
    const half: N = wide
      .mul(mix(leaf, head.y, eared))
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

    // the colour, worked out here as well: a blade is too thin to need more. Towards the end of the reach it becomes that
    // of the ground beyond
    const light = lightOf(graph, at);
    const normal: N = vec3(normalAt(graph, root, ground)).toVar();
    const view: N = normalize(at.sub(cameraPosition)).toVar();
    const flat: N = flatAt(normalize(eye.negate()), normal).toVar();
    const far: N = smoothstep(graph.reach * 0.2, graph.reach * 0.6, away).toVar();
    const one = asOne(flat);
    const flank = cross(vec3(side.x, 0, side.y), vec3(lean.x.mul(turn.sin()), turn.cos(), lean.y.mul(turn.sin())));
    const rounded = normalize(mix(normal, normalize(flank).mul(select(flank.y.lessThan(0), -1, 1)), far.oneMinus().mul(0.22)));
    const sunlit: N = float(graph.sunAt?.(vec3(root.x, ground, root.y)) ?? 1).toVar();
    const lit: N = sunlit.mul(facingSun(graph, rounded)).toVar();
    const albedo: N = vec3(graph.color(root, mix(t, one.up, far)))
      .mul(mix(0.76, 1.24, tufts.x))
      .toVar();
    if (graph.ears !== undefined) {
      const isHead: N = head.z.mul(eared).toVar();
      const ripe = u.earColor.mul(
        mix(mix(0.6, 1.05, smoothstep(1 - graph.earLength, 1 - graph.earLength / 4, t)), mix(0.8, 1, flat), far),
      );
      albedo.assign(mix(albedo, ripe, mix(isHead, headsSeen(graph, ears, flat), far)));
      onHead.assign(vec3(across, t, isHead.mul(far.oneMinus())));
    }
    albedo.mulAssign(mix(0.85, 1.15, look.z));
    const pale: N = paleOf(albedo).toVar();
    // far off the feet are hidden behind the next blades
    const rise = mix(smoothstep(0.08, 1, t.add(smoothstep(20, 150, away).mul(0.45))), 1, far);
    tone.assign(mix(light(albedo.mul(FOOT), lit.mul(0.6)), light(albedo, lit).mul(mix(1.1, one.gain, far)), rise));
    if (wind !== undefined) {
      tone.addAssign(light(pale, inGust(lit)).mul(gust.mul(u.shine).mul(mix(t.mul(t).mul(0.8), one.shine, far))));
    }
    // against the sun the tips glow through
    tone.addAssign(
      light(pale, sunlit)
        .mul(throughAt(graph, view))
        .mul(sunlit)
        .mul(mix(t.mul(0.5), one.through, far)),
    );
    // trodden grass lies in its own shade
    tone.mulAssign(float(1).sub(crush.mul(0.25)));
    if (graph.finish !== undefined) tone.assign(graph.finish(tone, at));
    return from;
  })();
  return {position, tone: graph.ears === undefined ? tone : tone.mul(grainsAt(onHead))};
}

/** How much grass stands at a place, 0 to 1: the page's `growth`, and nothing beyond the area. */
const fullAt = ({growth, area}: GrassGraph, xz: N): N => {
  const full: N = clamp(growth?.(xz) ?? 1, 0, 1);
  if (area === undefined) return full;
  const {xy: least, zw: most} = uniform(area) as N;
  return select(xz.greaterThanEqual(least).all().and(xz.lessThanEqual(most).all()), full, 0);
};

/** The colour of the ground under the grass and beyond the last blade, and in w how much of the ground is grass. */
function turfAt(graph: GrassGraph, at: N): N {
  const {uniforms, wind} = graph;
  const u = uniforms as N;
  const xz: N = at.xz;
  const away: N = distance(cameraPosition, at).div(graph.bladeHeight).toVar();
  const light = lightOf(graph, at);
  const tufts: N = tuftsAt(graph, xz, (uv) => texture(graph.noise, uv)).toVar();
  const sunlit: N = float(graph.sunAt?.(at) ?? 1).toVar();
  const normal: N = vec3(normalAt(graph, xz, float(graph.groundHeight(xz)))).toVar();
  const lit: N = sunlit.mul(facingSun(graph, normal)).toVar();
  const view: N = normalize(at.sub(cameraPosition)).toVar();
  const flat: N = flatAt(view, normal).toVar();
  const one = asOne(flat);
  const full: N = fullAt(graph, xz).toVar();
  // near by the blades hide the soil and leave it dark between them; where they thin out it is the grass itself
  const covered: N = smoothstep(0.35, 0.02, thickAt(graph, away)).toVar();
  const open: N = max(covered, full.oneMinus()).toVar();
  const albedo: N = vec3(graph.color(xz, one.up.mul(open)))
    .mul(mix(0.76, 1.24, tufts.x))
    .toVar();
  if (graph.ears !== undefined) {
    const seen = headsSeen(graph, clamp(graph.ears(xz), 0, 1), flat).mul(covered);
    albedo.assign(mix(albedo, u.earColor.mul(mix(0.8, 1, flat)), seen));
  }
  const tone: N = mix(light(albedo.mul(FOOT), lit.mul(0.6)), light(albedo, lit).mul(one.gain), open).toVar();
  const pale: N = paleOf(albedo).toVar();
  const grass: N = covered.mul(full).toVar();
  // the gusts run on beyond the last blade
  if (wind !== undefined) {
    const gust: N = wind.gustNode(xz);
    tone.addAssign(light(pale, inGust(lit)).mul(gust.mul(grass).mul(u.shine).mul(one.shine)));
  }
  // against the sun it glows as the tips do
  tone.addAssign(light(pale, sunlit).mul(throughAt(graph, view)).mul(sunlit).mul(grass.mul(one.through)));
  return vec4(tone, full);
}

/** The turf at a point of the ground: its colour, and in w how much grass grows there. */
export const turf = (graph: GrassGraph, position: N): N => Fn(() => turfAt(graph, vec3(position).toVar()))().toVar();

/** What of a colour is brighter than white: it is emission, which a bloom of what the materials emit picks up. */
export const glowOf = (tone: N): N => max((tone as N).sub(1), 0);
