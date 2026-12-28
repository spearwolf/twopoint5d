import {GroundTracks} from '@spearwolf/twopoint5d';
import {
  abs,
  cameraPosition,
  color,
  float,
  fract,
  max,
  min,
  mix,
  positionWorld,
  smoothstep,
  step,
  texture,
  vec2,
  vec3,
} from 'three/tsl';
import {Mesh, PlaneGeometry, type MeshToonNodeMaterial, type Texture, type WebGPURenderer} from 'three/webgpu';
import type {Drive} from './Drive';
import {ASPHALT, CROSSROAD_EVERY, CROSSROAD_ROW, HIGHWAY_EVERY, SQUARE} from './highways';
import type {Look, N} from './look';

const SIDE = 2400;
/** metres around the car its tyres leave marks in */
const TRACKS = 120;

/** The distance to the middle line of the nearest of roads `apart` metres from each other, the first at `first`. */
const lineAway = (at: N, first: number, apart: number): N => abs(fract(at.sub(first).div(apart).add(0.5)).sub(0.5)).mul(apart);

/** The dirt, the highways and crossroads in it, and what the tyres wrote on both. It travels with the car; the pictures stay. */
export class Ground {
  readonly mesh: Mesh<PlaneGeometry, MeshToonNodeMaterial>;
  readonly tracks = new GroundTracks({
    size: TRACKS,
    prints: {tyre: {life: 26, capacity: 5000, radius: 0.19, crush: 0, depth: 1}},
  });
  readonly #wheels = [-1.42, 1.42].flatMap((along) => [-0.95, 0.95].map((aside) => ({along, aside, x: 0, z: 0, down: false})));

  constructor(look: Look, dirt: Texture, asphalt: Texture) {
    const place: N = (positionWorld as N).xz;
    const material = look.toon({});

    // the picture of the dirt says where, a scale of three paints says what: ink in the cracks, ochre, bone. A second look
    // at it, turned and eight times as large, keeps the eye from finding the tiles
    const near: N = texture(dirt, place.div(9)).g;
    const wide: N = texture(dirt, vec2(place.x.mul(0.8).sub(place.y.mul(0.6)), place.x.mul(0.6).add(place.y.mul(0.8))).div(74)).g;
    const far = smoothstep(25, 160, (positionWorld as N).sub(cameraPosition).length());
    const grain = mix(near, 0.075, far.mul(0.8)).add(wide.sub(0.08).mul(0.9));
    const dust = mix(
      mix(color('#5a2a17'), color('#c9824a'), smoothstep(0.0, 0.075, grain)),
      color('#efc58c'),
      smoothstep(0.085, 0.2, grain).mul(0.75),
    );

    // how far from the middle of the nearest highway and of the nearest crossroad, the edges bitten off by the dirt
    const bite = texture(dirt, place.div(23)).g.sub(0.08).mul(16);
    const highway = lineAway(place.x, SQUARE / 2, HIGHWAY_EVERY * SQUARE);
    const crossroad = lineAway(place.y, (CROSSROAD_ROW + 0.5) * SQUARE, CROSSROAD_EVERY * SQUARE);
    const nearest = min(highway, crossroad);
    const paved = smoothstep(ASPHALT + 0.5, ASPHALT + 0.25, nearest.add(bite));

    const tar: N = texture(asphalt, place.div(7.5)).rgb;
    const blown = smoothstep(0.07, 0.12, texture(dirt, place.div(vec2(7, 47))).g)
      .mul(smoothstep(1, 6.5, nearest))
      .mul(0.65);
    const street = mix(vec3(tar.r.mul(0.62), tar.r.mul(0.5), tar.r.mul(0.46)).mul(0.9), dust.mul(0.8), blown);

    // the paint: a broken line in the middle, a whole one at each edge, both worn through where the tar shows
    const worn = smoothstep(0.03, 0.09, tar.r).mul(smoothstep(0.05, 0.075, texture(dirt, place.div(3.1)).g));
    const crossing = step(ASPHALT + 1, max(highway, crossroad)); // no line runs through a junction
    const dashes = (away: N, along: N): N => step(abs(away), 0.13).mul(step(fract(along.div(9)), 0.45));
    const edges = step(abs(nearest.sub(ASPHALT - 1.2)), 0.09);
    const line = max(max(dashes(highway, place.y), dashes(crossroad, place.x)), edges)
      .mul(crossing)
      .mul(worn);

    const track = this.tracks.at(place as never) as N;
    const rubber = smoothstep(0.45, 0.8, track.w); // rolling leaves nothing on the road, sliding does
    const groove = smoothstep(0.12, 0.4, track.w);
    const road = mix(mix(street, color('#e8d2ac').mul(0.9), line), vec3(0.018, 0.012, 0.01), rubber.mul(0.86));
    material.colorNode = mix(dust.mul(mix(float(1), float(0.42), groove)), road, paved);
    material.emissiveNode = null;

    this.mesh = new Mesh(new PlaneGeometry(SIDE, SIDE).rotateX(-Math.PI / 2), material);
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
  }

  /** Writes the way of the four wheels since the last frame into the ground, and moves it along. */
  update(renderer: WebGPURenderer, drive: Drive, delta: number, slip: number): void {
    const [sin_, cos_] = [Math.sin(drive.yaw), Math.cos(drive.yaw)];
    for (const wheel of this.#wheels) {
      const x = drive.x + wheel.along * sin_ - wheel.aside * cos_;
      const z = drive.z + wheel.along * cos_ + wheel.aside * sin_;
      const [dx, dz] = [x - wheel.x, z - wheel.z];
      const way = Math.hypot(dx, dz);
      if (wheel.down && way < 0.5) continue;
      // a jump, the start of a drive or a new world, draws no line across the land
      if (wheel.down && way < 6)
        this.tracks.leave('tyre', {x, z, yaw: Math.atan2(dx, dz), length: way, strength: 0.42 + 0.58 * slip});
      wheel.x = x;
      wheel.z = z;
      wheel.down = true;
    }
    this.mesh.position.set(Math.round(drive.x / 50) * 50, 0, Math.round(drive.z / 50) * 50);
    this.tracks.follow(drive.x, drive.z);
    this.tracks.update(delta, renderer);
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.tracks.dispose();
  }
}
