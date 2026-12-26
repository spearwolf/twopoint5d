import {
  cameraPosition,
  cameraProjectionMatrix,
  cameraViewMatrix,
  color,
  distance,
  dot,
  exp,
  float,
  Fn,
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
  reflector,
  screenUV,
  select,
  smoothstep,
  sqrt,
  uniform,
  vec2,
  vec3,
  vec4,
  viewportTexture,
} from 'three/tsl';
import {
  BufferAttribute,
  BufferGeometry,
  FramebufferTexture,
  LinearFilter,
  Mesh,
  MeshBasicNodeMaterial,
  type Object3D,
  type PerspectiveCamera,
  Vector3,
} from 'three/webgpu';
import type {Atmosphere, N} from './atmosphere';
import {WATER_LEVEL} from './landscape';

/** What lies under the water or behind it is drawn before it, the water next, and all the rest over it: so it never bends what stands before it. */
export const [UNDER_WATER, WATER] = [-3, -2];

/** what the lakes mirror is on, beside the layer every camera sees */
const MIRRORED = 6;
/** the cells of the surface near the eye, in metres; behind {@link EVEN} each is a little wider than the one before */
const CELL = 0.6;
const EVEN = 40;

/** The swell: the angle to the wind, the length and the height of each wave, in metres. */
const SWELL = [
  [0.15, 17, 0.075],
  [-0.55, 10.5, 0.05],
  [0.8, 6.4, 0.028],
  [-1.2, 3.9, 0.014],
] as const;

/** A square sheet, fine around its middle and ever coarser towards its rim, `reach` metres away. */
function sheet(reach: number): BufferGeometry {
  const half = [0];
  for (let step = CELL; half.at(-1)! < reach; ) {
    half.push(half.at(-1)! + step);
    if (half.at(-1)! > EVEN) step *= 1.15;
  }
  const at = [
    ...half
      .slice(1)
      .reverse()
      .map((x) => -x),
    ...half,
  ];
  const side = at.length;
  const position = new Float32Array(side * side * 3);
  const index: number[] = [];
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) {
      const k = j * side + i;
      position.set([at[i]!, 0, at[j]!], k * 3);
      if (i < side - 1 && j < side - 1) index.push(k, k + side, k + 1, k + 1, k + side, k + side + 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setIndex(index);
  return geometry;
}

/** The light the moving surface gathers on the bed of a lake, 0 to 1: two nets of light, bright where both have a thread. */
export const causticsAt = (air: Atmosphere, xz: N): N => {
  const sway: N = air
    .noiseAt(xz.div(17).add(air.time.mul(0.015)))
    .rg.sub(0.5)
    .mul(0.9);
  const one = air.ripplesAt(
    xz
      .add(sway)
      .div(8.5)
      .add(vec2(air.time.mul(0.021), air.time.mul(0.013))),
  ).b;
  const two = air.ripplesAt(
    xz
      .sub(sway)
      .div(6.7)
      .sub(vec2(air.time.mul(0.017), air.time.mul(0.024)))
      .add(0.37),
  ).b;
  return pow(min(one, two), 3);
};

/**
 * The lakes, one sheet at {@link WATER_LEVEL} that travels with the eye. Its swell moves the vertices; ripples bend what
 * is seen through it and what it mirrors. The water takes the light away by the way it goes through it, the red first,
 * so that the bed shows clear at the shore and sinks into blue. Foam runs up the shore in lines and falls to lace.
 */
export class Water extends Mesh<BufferGeometry, MeshBasicNodeMaterial> {
  /** what the lakes mirror, with all that is hung into it */
  readonly mirrored: Object3D[] = [];
  readonly #mirror: N;
  readonly #behind = new FramebufferTexture(1, 1);
  /** who wades: x, z and how strongly it stirs the water, 0 to 1 */
  readonly #wader = uniform(new Vector3());

  /** `insideAt` says where the heights of the land are held in its maps, 0 to 1; behind them every lake counts as deep. */
  constructor(air: Atmosphere, reach: number, insideAt: (xz: N) => N) {
    super(sheet(reach), new MeshBasicNodeMaterial({fog: false}));
    this.renderOrder = WATER;
    this.frustumCulled = false;
    this.#behind.minFilter = this.#behind.magFilter = LinearFilter;
    this.#mirror = reflector({resolutionScale: 0.5, bounces: false});
    // a mirror looks along its z
    this.#mirror.target.rotation.x = -Math.PI / 2;
    this.add(this.#mirror.target);

    /** the swell at a place: its height and its slope along x and z */
    const swellAt = (xz: N): N => {
      let sum: N = vec3(0);
      for (const [turn, long, high] of SWELL) {
        const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
        const way: N = vec2(
          air.windDirection.x.mul(cos).sub(air.windDirection.y.mul(sin)),
          air.windDirection.x.mul(sin).add(air.windDirection.y.mul(cos)),
        );
        const k = (Math.PI * 2) / long;
        const phase = dot(xz, way)
          .mul(k)
          .sub(air.time.mul(Math.sqrt(9.81 * k) * 0.55));
        const slope = phase.cos().mul(high * k);
        sum = sum.add(vec3(phase.sin().mul(high), way.x.mul(slope), way.y.mul(slope)));
      }
      return sum;
    };

    const place: N = (modelWorldMatrix as N).mul(vec4(positionGeometry, 1)).xz;
    const near = smoothstep(150, 40, distance(cameraPosition.xz, place));
    const open = smoothstep(0, 3, float(WATER_LEVEL).sub(air.landAt(place).x));
    // at the shore the swell dies down, and the whole edge creeps up the sand and back
    const swash = air.time
      .mul(0.85)
      .add(air.noiseAt(place.div(90)).level(0).r.mul(14))
      .sin()
      .mul(0.05);
    this.material.positionNode = (positionGeometry as N).add(vec3(0, swellAt(place).x.mul(open).add(swash).mul(near), 0));

    this.material.colorNode = Fn(() => {
      const at: N = positionWorld;
      const xz: N = at.xz;
      const {time} = air;
      const away: N = distance(cameraPosition, at).toVar();
      const view: N = normalize(at.sub(cameraPosition)).toVar();
      const inside: N = insideAt(xz).toVar();
      const floor: N = air.landAt(xz).toVar();
      const depth: N = mix(float(9), at.y.sub(floor.x).max(0), inside).toVar();
      const sun: N = air.sunAt(xz).toVar();

      // the surface: the swell, two sheets of ripples that cross, and the rings around a wader
      const swell: N = swellAt(xz).toVar();
      const drift: N = air.windDirection.mul(time);
      const ripples: N = air
        .ripplesAt(xz.sub(drift.mul(0.55)).div(13))
        .rg.add(air.ripplesAt(xz.yx.add(drift.mul(0.4)).div(5.3)).gr)
        .sub(1)
        .toVar();
      const fine: N = air
        .ripplesAt(xz.sub(drift.mul(0.7)).div(2.3))
        .rg.sub(0.5)
        .toVar();
      const calm = float(1).div(away.mul(0.014).add(1));
      const from: N = xz.sub(this.#wader.xy);
      const off = length(from).add(0.01);
      const rings: N = from
        .div(off)
        .mul(off.mul(7).sub(time.mul(9)).sin())
        .mul(exp(off.mul(-0.75)))
        .mul(this.#wader.z.mul(0.5));
      const slope: N = swell.yz.add(ripples.mul(0.2)).add(fine.mul(0.1)).mul(calm).add(rings).toVar();
      const normal: N = normalize(vec3(slope.x.negate(), 1, slope.y.negate())).toVar();

      // what lies behind the surface, moved as far as the bent ray strikes the bed aside; never onto dry land
      const right: N = vec2((cameraViewMatrix as N)[0].x, (cameraViewMatrix as N)[2].x);
      const tilt: N = vec2(normal.x.mul(right.x).add(normal.z.mul(right.y)), normal.z.mul(right.x).sub(normal.x.mul(right.y)));
      const aside = min(depth, 2.6).mul(1.1);
      const bent = air.landAt(xz.add(normal.xz.mul(aside))).x;
      const shift = tilt
        .mul(aside)
        .div(away)
        .mul(vec2((cameraProjectionMatrix as N)[0].x, (cameraProjectionMatrix as N)[1].y))
        .mul(0.5);
      const through: N = screenUV.add(select(bent.lessThan(at.y.sub(0.02)), shift, vec2(0))).clamp(0.001, 0.999);
      const bed: N = (viewportTexture as N)(through, null, this.#behind).rgb;

      // the light on its way down and up again loses its red first
      const steep = sqrt(float(1).sub(float(1).sub(view.y.mul(view.y)).div(1.77)));
      const way = depth.div(steep).add(depth.mul(0.5));
      const left: N = exp(way.mul(vec3(-0.5, -0.115, -0.085)));
      const veil = air.light(mix(color('#1fc3b6'), color('#1668ad'), smoothstep(0.8, 7.5, depth)), sun.mul(0.75).add(0.15));
      const body: N = mix(veil, bed, left).toVar();
      // a crest is thin: the sun shines through it
      body.addAssign(
        vec3(0.05, 0.3, 0.24)
          .mul(smoothstep(0.04, 0.17, swell.x.add(ripples.x.mul(0.06))))
          .mul(sun)
          .mul(calm),
      );

      // the mirror: little of it from above, all of it at a flat glance
      const facing = max(dot(view.negate(), normal), 0);
      const glance: N = pow(float(1).sub(facing), 5).mul(0.94).add(0.03).mul(0.88);
      const mirror = this.#mirror;
      mirror.uvNode = mirror.uvNode.add(vec2(tilt.x.negate(), tilt.y.abs()).mul(0.22));
      const tone: N = mix(body, mirror.rgb, glance).toVar();

      // the sun on it: a few hard sparks, each a facet that happens to face right
      const facet: N = normalize(vec3(slope.x.add(fine.x.mul(0.5)).negate(), 1, slope.y.add(fine.y.mul(0.5)).negate()));
      const spark = smoothstep(0.9965, 0.9985, dot(reflect(view, facet), air.sun));
      tone.addAssign(vec3(1.5, 1.4, 1.1).mul(spark).mul(sun));

      // foam: how far the shore is over the slope of the bed, and lines that run towards it
      const lean = length(floor.yz).div(sqrt(max(float(1).sub(dot(floor.yz, floor.yz)), 0.05)));
      const run: N = mix(float(60), depth.div(max(lean, 0.1)), inside).toVar();
      const warp: N = air.noiseAt(xz.div(21).add(time.mul(0.01))).toVar();
      const lace: N = air
        .ripplesAt(xz.add(warp.rg.mul(1.6)).div(4.6).add(drift.mul(0.012)))
        .b.mul(0.62)
        .add(air.ripplesAt(xz.sub(warp.gr.mul(1.2)).div(2.1)).b.mul(0.38))
        .toVar();
      const beat: N = run.div(4.2).add(time.mul(0.17)).add(warp.r.mul(1.5)).fract().toVar();
      const line = smoothstep(0, 0.04, beat).mul(smoothstep(0.62, 0.02, beat));
      const surf = line.mul(smoothstep(8.5, 1.2, run)).mul(smoothstep(0.25, 0.6, warp.b.add(smoothstep(4, 0, run).mul(0.4))));
      const rim = smoothstep(1.1, 0, run).mul(warp.a.mul(0.5).add(0.45));
      // far out a thin net of old foam drifts in patches
      const old = smoothstep(0.55, 0.8, warp.g).mul(0.2).mul(calm);
      const thick: N = max(max(surf.mul(0.5), rim.mul(0.95)), max(old, exp(off.mul(-2.2)).mul(this.#wader.z).mul(0.6)));
      const foam = smoothstep(float(1).sub(thick), float(1.16).sub(thick), lace);
      tone.assign(mix(tone, air.light(vec3(0.78, 0.86, 0.98), sun.mul(0.8).add(0.2)), foam.mul(0.92)));

      // the last film of water has no edge
      tone.assign(mix(bed, tone, smoothstep(0, 0.07, depth)));
      return air.haze(tone, at);
    })() as never;
  }

  /** Moves the sheet along with the eye. `wading` is how strongly the one at `rider` stirs the water. Called before every frame a lake is in sight. */
  follow(camera: PerspectiveCamera, rider: Vector3, wading: number): void {
    // on the grid of its cells, or the swell would jitter
    this.position.set(Math.round(camera.position.x / CELL) * CELL, WATER_LEVEL, Math.round(camera.position.z / CELL) * CELL);
    this.updateMatrixWorld();
    this.#wader.value.set(rider.x, rider.z, wading);
    // fields hang new meshes into themselves as they grow
    for (const root of this.mirrored) root.traverse((part) => part.layers.enable(MIRRORED));
    this.#mirror.reflector.getVirtualCamera(camera).layers.set(MIRRORED);
  }

  override dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.#mirror.dispose();
    this.#behind.dispose();
    this.removeFromParent();
  }
}
