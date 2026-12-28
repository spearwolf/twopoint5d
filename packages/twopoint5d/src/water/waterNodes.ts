import {
  cameraPosition,
  cameraProjectionMatrix,
  cameraViewMatrix,
  distance,
  dot,
  exp,
  Fn,
  float,
  fwidth,
  Loop,
  length,
  max,
  min,
  mix,
  modelWorldMatrix,
  normalize,
  positionGeometry,
  positionWorld,
  pow,
  reflect,
  screenSize,
  screenUV,
  select,
  smoothstep,
  sqrt,
  texture,
  uniform,
  uniformArray,
  vec2,
  vec3,
  vec4,
  viewportSize,
  viewportUV,
} from 'three/tsl';
import {Color, Vector2, Vector3, Vector4} from 'three/webgpu';
import {SUMMER_SUN} from '../utils/summerDay.js';
import {FADES, WAVE_COUNT} from './swell.js';
import type {WaterTextures} from './waterTextures.js';

/** The types of three's nodes are lost at every swizzle; the graph below names its nodes plainly. */
// biome-ignore lint/suspicious/noExplicitAny: see above
export type N = any;

/** How far down the colour of the depth begins and where it is reached, as the light lost by then. */
const [SHALLOW, DEEP] = [0.19, 1.75];

/** What the graph of a water reads and `Water` writes. */
export const waterUniforms = (stirrers: number) => ({
  level: uniform(0),
  seconds: uniform(0),
  /** 1 while the water is there, 0 once it is disposed: the net of light it gathers lives in the materials of the page. */
  lit: uniform(1),
  /** The way the ripples have drifted with the wind, in metres. */
  drift: uniform(new Vector2()),
  waves: Array.from({length: WAVE_COUNT}, () => uniform(new Vector4())),
  /** How high the waves of the swell may add up, in units. */
  reach: uniform(1),
  ripples: uniform(1),
  /** Towards the sun. */
  sun: uniform(SUMMER_SUN.clone()),
  /** The area as its least x and z and its greatest. */
  area: uniform(new Vector4()),
  shallow: uniform(new Color()),
  deep: uniform(new Color()),
  sky: uniform(new Color()),
  foamColor: uniform(new Color()),
  sunColor: uniform(new Color()),
  shade: uniform(new Color()),
  absorption: uniform(new Vector3()),
  reflectivity: uniform(0),
  foam: uniform(0),
  /** x, z and strength of each that stirs the water, and how many there are. */
  stirs: stirrers > 0 ? uniformArray(Array.from({length: stirrers}, () => new Vector3())) : undefined,
  stirred: uniform(0, 'int'),
});

export type WaterUniforms = ReturnType<typeof waterUniforms>;

/** The parts of a water that are fixed as it is built. */
export interface WaterGraph {
  readonly uniforms: WaterUniforms;
  readonly textures: WaterTextures;
  /** The units of the scene to a metre. */
  readonly metre: number;
  readonly hasArea: boolean;
  /** The depth of a water that knows no ground, in units. */
  readonly depth: number;
  readonly groundHeight: ((xz: N) => N) | undefined;
  readonly sunAt: ((position: N) => N) | undefined;
  readonly light: ((color: N, sunlit: N, position: N) => N) | undefined;
  readonly finish: ((color: N, position: N) => N) | undefined;
  /** The picture drawn so far, at a place of the screen. */
  readonly behind: (uv: N) => N;
  /** The mirror, at a place of its picture; without one the `sky`. */
  readonly mirror: ((uv: N) => N) | undefined;
}

/** The swell at a place in units: its height in units, and its slope along x and z. `left` is the share of a wave that is left. */
const swellAt = (waves: N[], xz: N, left: (wave: number) => N): N =>
  waves.reduce((sum: N, wave, i) => {
    const phase: N = dot(xz, wave.xy).sub(wave.z);
    const slope = phase.cos().mul(wave.w);
    return sum.add(vec3(phase.sin().mul(wave.w), wave.x.mul(slope), wave.y.mul(slope)).mul(left(i)));
  }, vec3(0));

/** A place turned by an angle, so that two tiles of the same texture do not run side by side. */
const turned = (at: N, angle: number): N =>
  vec2(at.x.mul(Math.cos(angle)).sub(at.y.mul(Math.sin(angle))), at.x.mul(Math.sin(angle)).add(at.y.mul(Math.cos(angle))));

/** The light the moving surface gathers at a place in metres, 0 to 1: two nets of light, bright where both have a thread. */
const netAt = ({noise, ripples}: WaterTextures, seconds: N, at: N): N => {
  const sway: N = (texture(noise, at.div(17).add(seconds.mul(0.015))) as N).rg.sub(0.5).mul(0.9);
  const one = (
    texture(
      ripples,
      at
        .add(sway)
        .div(8.5)
        .add(vec2(seconds.mul(0.021), seconds.mul(0.013))),
    ) as N
  ).b;
  const two = (
    texture(
      ripples,
      at
        .sub(sway)
        .div(6.7)
        .sub(vec2(seconds.mul(0.017), seconds.mul(0.024)))
        .add(0.37),
    ) as N
  ).b;
  return pow(min(one, two), 3);
};

export function causticsAt({uniforms, textures, metre, hasArea}: WaterGraph, position: N): N {
  const depth: N = (uniforms.level as N).sub(position.y).div(metre);
  const net = netAt(textures, uniforms.seconds, position.xz.div(metre))
    .mul(smoothstep(0.05, 0.6, depth))
    .mul(exp(depth.max(0).mul(-0.22)))
    .mul(uniforms.lit);
  if (!hasArea) return net;
  const {area} = uniforms as N;
  const inside = position.xz.greaterThanEqual(area.xy).all().and(position.xz.lessThanEqual(area.zw).all());
  return select(inside, net, 0);
}

/** Where a vertex of the sheet goes: into the area, and up and down with the swell, which dies down at the shore. */
export function waterPosition({uniforms, textures, metre, hasArea, groundHeight}: WaterGraph): N {
  const origin: N = (modelWorldMatrix as N)[3];
  const {area, seconds, level} = uniforms as N;
  let place: N = (positionGeometry as N).xz.add(origin.xz);
  if (hasArea) place = place.clamp(area.xy, area.zw);
  const away = distance(cameraPosition, vec3(place.x, origin.y, place.y)).div(metre);
  let lift: N = swellAt(uniforms.waves, place, (i) => smoothstep(FADES[i]![0], FADES[i]![1], away)).x;
  if (groundHeight !== undefined) {
    const open = smoothstep(0, 3, level.sub(groundHeight(place)).div(metre));
    // the edge of the water creeps up the shore and back, out of step from place to place
    const beat: N = (texture(textures.noise, place.div(90 * metre)) as N).level(0).r.mul(14);
    const swash = seconds
      .mul(0.85)
      .add(beat)
      .sin()
      .mul(0.05 * metre);
    lift = lift.mul(open).add(swash.mul(open.oneMinus()).mul(smoothstep(150, 40, away)));
  }
  return vec3(place.x.sub(origin.x), lift, place.y.sub(origin.z));
}

/** The colour of the water at a pixel, brighter than white where it glows. */
export function waterColor(graph: WaterGraph): N {
  const {uniforms, textures, metre, groundHeight, mirror} = graph;
  const u = uniforms as N;
  const rippleAt = (uv: N): N => texture(textures.ripples, uv);
  const noiseAt = (uv: N): N => texture(textures.noise, uv);

  return Fn(() => {
    const at: N = positionWorld;
    const xz: N = at.xz;
    // the pattern of the water is laid out in metres
    const p: N = xz.div(metre).toVar();
    const away: N = distance(cameraPosition, at).toVar();
    const metres: N = away.div(metre).toVar();
    const view: N = normalize(at.sub(cameraPosition)).toVar();
    const sunlit: N = (graph.sunAt?.(at) ?? float(1)).toVar();
    const light = (albedo: N, lit: N): N => graph.light?.(albedo, lit, at) ?? albedo.mul(mix(u.shade, u.sunColor, lit));

    // the ground below, straight down, and how steep it is
    const floor: N = groundHeight?.(xz).toVar();
    const depth: N = (floor === undefined ? float(graph.depth) : at.y.sub(floor).max(0)).div(metre).toVar();

    // the surface: the swell, two sheets of ripples that cross, finer ones, and the rings of those who stir it
    const calm: N = float(1).div(metres.mul(0.014).add(1)).toVar();
    const swell: N = swellAt(uniforms.waves, xz, () => 1).toVar();
    const broad: N = rippleAt(p.sub(u.drift.mul(0.55)).div(13)).toVar();
    const coarse: N = broad.rg
      .add(rippleAt(p.yx.add(u.drift.mul(0.4)).div(5.3)).gr)
      .sub(1)
      .toVar();
    const fine: N = rippleAt(p.sub(u.drift.mul(0.7)).div(2.3))
      .rg.sub(0.5)
      .toVar();
    // from afar the tiles of the textures would stand in rows: two broad reads, turned against each other, take over
    const near: N = smoothstep(130, 30, metres).toVar();
    const far: N = noiseAt(turned(p, 0.65).div(170).add(u.seconds.mul(0.001)))
      .add(noiseAt(turned(p, -0.4).div(470)))
      .mul(0.5)
      .toVar();
    // slow clouds of silt, which also carry the foam about
    const silt: N = noiseAt(p.div(21).add(u.seconds.mul(0.01))).toVar();
    const warp: N = mix(far, silt, near).toVar();
    const cloud: N = mix(far.r.sub(0.5).mul(0.2), warp.r.add(broad.a.mul(0.5)).sub(0.75).mul(0.28), near);
    const rough: N = swell.yz
      // far out four sines read as the regular pattern they are: they run in groups, and die down
      .mul(mix(smoothstep(0.35, 0.65, far.g), 1, near))
      .mul(smoothstep(400, 60, metres))
      .add(coarse.mul(0.2).add(fine.mul(0.1)).mul(u.ripples))
      .toVar();
    // and larger ripples take the place of those too fine to be seen from there
    const wide: N = rippleAt(turned(p.sub(u.drift.mul(0.4)), 0.65).div(61))
      .rg.add(rippleAt(turned(p.sub(u.drift.mul(0.6)), -0.4).div(97)).gr)
      .sub(1)
      .mul(u.ripples.mul(near.oneMinus()).mul(0.12))
      .toVar();
    const slope: N = rough.mul(calm).add(wide).toVar();
    const churned: N = float(0).toVar();
    if (uniforms.stirs !== undefined) {
      Loop(u.stirred, ({i}: N) => {
        const stir: N = (uniforms.stirs as N).element(i);
        const from: N = xz.sub(stir.xy).div(metre);
        const off: N = length(from).add(0.01).toVar();
        const ring = off
          .mul(7)
          .sub(u.seconds.mul(9))
          .sin()
          .mul(exp(off.mul(-0.75)))
          .mul(stir.z);
        slope.addAssign(from.div(off).mul(ring.mul(0.5)));
        churned.assign(max(churned, exp(off.mul(-2.2)).mul(stir.z)));
      });
    }
    const normal: N = normalize(vec3(slope.x.negate(), 1, slope.y.negate())).toVar();

    // what lies behind the surface, moved as far as the bent ray strikes the bed aside
    const view4 = cameraViewMatrix as N;
    const right: N = vec2(view4[0].x, view4[2].x);
    const tilt: N = vec2(dot(normal.xz, right), normal.z.mul(right.x).sub(normal.x.mul(right.y))).toVar();
    const aside: N = min(depth, 2.6)
      .mul(1.1 * metre)
      .toVar();
    const lens = vec2((cameraProjectionMatrix as N)[0].x, (cameraProjectionMatrix as N)[1].y);
    let shift: N = tilt.mul(aside).div(away).mul(lens).mul(0.5);
    // never onto dry land
    if (groundHeight !== undefined) {
      shift = select(groundHeight(xz.add(normal.xz.mul(aside))).lessThan(at.y.sub(0.02 * metre)), shift, vec2(0));
    }
    // in a split screen the picture of this view is a part of the copy, and the bent ray stays within it
    const place: N = viewportUV;
    const bent: N = place
      .add(shift)
      .clamp(0.001, 0.999)
      .sub(place)
      .mul((viewportSize as N).div(screenSize));
    const bed: N = graph.behind((screenUV as N).add(bent)).rgb.toVar();

    // the light on its way down and up again is lost, and the colour of the water takes its place
    const steep = sqrt(float(1).sub(float(1).sub(view.y.mul(view.y)).div(1.77)));
    const left: N = exp(depth.div(steep).add(depth.mul(0.5)).mul(u.absorption).negate());
    const lost = depth.mul(dot(u.absorption, vec3(1 / 3)));
    const veil: N = mix(u.shallow, u.deep, smoothstep(SHALLOW, DEEP, lost).add(cloud).clamp());
    // the side of a wave that leans to the sun is the brighter one: what one sees of the waves from straight above
    const lean = float(1).sub(dot(slope, u.sun.xz).mul(sunlit).mul(3)).clamp(0.6, 1.4);
    const body: N = mix(light(veil, sunlit.mul(0.75).add(0.15)).mul(lean), bed, left).toVar();
    // a crest is thin: the sun shines through it
    const crest = smoothstep(0.25, 1.1, swell.x.div(u.reach).add(coarse.x.mul(0.25)));
    body.addAssign(u.shallow.mul(u.sunColor).mul(crest.mul(sunlit).mul(calm).mul(near).mul(0.3)).mul(left.oneMinus()));

    // the mirror: little of it from above, all of it at a flat glance
    const facing = max(dot(view.negate(), normal), 0);
    const glance: N = mix(u.reflectivity, 1, pow(facing.oneMinus(), 5)).mul(0.92);
    let mirrored: N = u.sky;
    if (mirror !== undefined) {
      // the mirror shows the whole view the other way round
      const image: N = vec2(place.x.oneMinus(), place.y).add(vec2(tilt.x.negate(), tilt.y.abs()).mul(0.22)).toVar();
      // the ripples too fine to be drawn stretch the image towards the eye, as that of a lamp in a wet street
      const smear: N = u.ripples.mul(fine.x.add(1).mul(0.04)).toVar();
      mirrored = [0, 0.3, 0.65, 1]
        .reduce((sum: N, share) => sum.add(mirror(image.add(vec2(0, smear.mul(share))))), vec3(0))
        .div(4);
    }
    const tone: N = mix(body, mirrored, glance).toVar();

    // the sun on it: a few hard sparks, each a facet that happens to face right; a facet is as steep far off as it is near
    const steepness: N = slope.add(rough.mul(calm.oneMinus())).add(fine.mul(0.5));
    const facet: N = normalize(vec3(steepness.x.negate(), 1, steepness.y.negate()));
    const spark = smoothstep(0.9965, 0.9985, dot(reflect(view, facet), u.sun)).mul(smoothstep(0, 0.05, u.sun.y));
    tone.addAssign(u.sunColor.mul(spark.mul(sunlit).mul(1.6)));

    // foam: lines that run towards the shore, a rim of it at the edge, and around those who stir the water; no shore is
    // straight enough to show the rows of the tiles, so what breaks its foam up is the same from afar
    const lace: N = rippleAt(p.add(silt.rg.mul(1.6)).div(4.6).add(u.drift.mul(0.012)))
      .b.mul(0.62)
      .add(rippleAt(p.sub(silt.gr.mul(1.2)).div(2.1)).b.mul(0.38))
      .toVar();
    const thick: N = churned.mul(0.6).toVar();
    if (floor !== undefined && groundHeight !== undefined) {
      const beside = 0.5 * metre;
      const grade: N = vec2(groundHeight(xz.add(vec2(beside, 0))), groundHeight(xz.add(vec2(0, beside)))).sub(floor);
      // the depth over the slope of the bed is the way to dry land
      const run: N = depth.div(max(length(grade).div(beside), 0.1)).toVar();
      const beat: N = run.div(4.2).add(u.seconds.mul(0.17)).add(silt.r.mul(1.5)).fract().toVar();
      const line = smoothstep(0, 0.04, beat).mul(smoothstep(0.62, 0.02, beat));
      const surf = line.mul(smoothstep(8.5, 1.2, run)).mul(smoothstep(0.25, 0.6, silt.b.add(smoothstep(4, 0, run).mul(0.4))));
      const rim = smoothstep(1.1, 0, run).mul(silt.a.mul(0.7).add(0.2));
      // away from the shore old foam drifts in patches: a few threads, and a scum where there is much of it
      const old = smoothstep(0.55, 0.8, warp.g).mul(u.foam.mul(0.08)).mul(calm);
      thick.assign(max(thick, max(max(surf.mul(0.5), rim.mul(0.95)), old).mul(u.foam)));
    }
    // where a pixel is wider than a thread they run into one another, and what is left is the share of the water they cover
    const threads = smoothstep(0.35, 0.12, fwidth(p).length());
    const foam = mix(smoothstep(0.06, 0.66, thick), smoothstep(thick.oneMinus(), float(1.16).sub(thick), lace), threads);
    tone.assign(mix(tone, light(u.foamColor, sunlit.mul(0.8).add(0.2)), foam.mul(0.92)));

    // the last film of water has no edge
    if (floor !== undefined) tone.assign(mix(bed, tone, smoothstep(0, 0.07, depth)));
    return graph.finish?.(tone, at) ?? tone;
  })();
}

/** The colour split at white: what is brighter is the emission, which a bloom of what the materials emit picks up. */
export const splitAtWhite = (tone: N): {color: N; emissive: N} => {
  const whole: N = tone.toVar();
  return {color: vec4(whole.min(1), 1), emissive: whole.sub(1).max(0)};
};
