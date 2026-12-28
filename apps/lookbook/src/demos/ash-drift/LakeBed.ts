import type {GroundTracks} from '@spearwolf/twopoint5d';
import {
  cameraPosition,
  clamp,
  color,
  dot,
  float,
  Fn,
  max,
  mix,
  normalize,
  positionWorld,
  pow,
  reflect,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec3,
} from 'three/tsl';
import {
  Mesh,
  MeshBasicNodeMaterial,
  type Node,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
  Vector2,
  Vector3,
} from 'three/webgpu';
import {GROUND, type GroundName, GROUNDS} from './grounds';
import {GLOW, type Light, type N, VOLT} from './light';

/** how fast another ground spreads out from the bike, in units a second */
const SPREAD = 70;
/** metres a picture of the ground covers */
const TILE = 9;
/** how far the edge of a print is shaken, in metres at the strongest grain */
const CRUMBLE = 0.22;

/**
 * The lake bed: one plane that travels with the viewer, and one material that reads the tracks. `tracks.at(xz)` answers how deep a
 * print is and how far it is trodden down around it; out of these two the material makes a rut with a floor, a wall in the light, a
 * wall in the dark and a rim thrown up beside it. No vertex moves.
 */
export class LakeBed {
  readonly mesh;
  readonly #pictures: readonly Texture[];
  /** which ground lies where the last wave came from, and which one it brings: one weight per ground */
  readonly #before = uniform(new Vector3(1, 0, 0));
  readonly #after = uniform(new Vector3(1, 0, 0));
  readonly #from = uniform(new Vector2());
  readonly #front = uniform(1e4);
  #ground: GroundName = 'ash';

  /** `pictures` in the order of {@link GROUNDS}; the bed releases them with itself. */
  constructor(tracks: GroundTracks, light: Light, shadowAt: (at: N) => N, pictures: readonly Texture[]) {
    this.#pictures = pictures;
    for (const picture of pictures) {
      picture.wrapS = picture.wrapT = RepeatWrapping;
      picture.colorSpace = SRGBColorSpace;
      picture.anisotropy = 8;
    }
    const material = new MeshBasicNodeMaterial() as MeshBasicNodeMaterial & {emissiveNode: Node | null};
    const looks = GROUNDS.map((name) => GROUND[name].look);

    const xz: N = positionWorld.xz;
    const weights = this.weightsAt(xz).toVar();
    /** a value of the look, of the ground that lies here */
    const of = (pick: (look: (typeof looks)[number]) => N): N =>
      pick(looks[0]!).mul(weights.x).add(pick(looks[1]!).mul(weights.y)).add(pick(looks[2]!).mul(weights.z));
    const tone = (name: 'tint' | 'floor' | 'shade' | 'lit'): N => of((look) => color(look[name]));
    const share = (name: 'mean' | 'relief' | 'rim' | 'wet' | 'glint'): N => of((look) => float(look[name]));

    const surface = Fn(() => {
      const view: N = normalize(cameraPosition.sub(positionWorld)).toVar();
      const away: N = cameraPosition.sub(positionWorld).length().toVar();

      // the picture twice, large and small, so that its repeat is not seen
      const paint = (uv: N): N =>
        texture(pictures[0]!, uv)
          .rgb.mul(weights.x)
          .add(texture(pictures[1]!, uv).rgb.mul(weights.y))
          .add(texture(pictures[2]!, uv).rgb.mul(weights.z));
      const near: N = paint(xz.div(TILE)).toVar();
      const wide: N = paint(xz.yx.div(TILE * 6.3).add(0.37)).toVar();
      // light and dark of the picture against its own average, the same for a black ground and a white one
      const mean = share('mean');
      const fine: N = near.g.div(mean).sub(1).toVar();
      const broad: N = wide.g.div(mean).sub(1).toVar();

      // the edge of a print crumbles: the place the tracks are read at is shaken by the grain of the ground
      const crumble: N = vec2(paint(xz.mul(0.31)).g, paint(xz.yx.mul(0.27).add(0.4)).g)
        .div(mean)
        .sub(1);
      const at: N = xz.add(crumble.mul(CRUMBLE)).toVar();

      // --- what the tracks say, here and one step aside ----------------------------------------------
      const rim = share('rim');
      /** the height of the ground: below 0 in a print, above it where the print has thrown it up */
      const heightOf = (track: N): N => track.z.mul(track.w.oneMinus()).mul(rim).sub(track.w);
      const here: N = tracks.at(at).toVar();
      const height: N = heightOf(here).toVar();
      const depth: N = here.w;
      // a step as wide as a pixel of the screen, so that far tracks do not shimmer
      const step: N = max(float((tracks.size / tracks.mapSize) * 1.8), away.mul(0.0016)).toVar();
      const slope: N = vec2(
        heightOf(tracks.at(at.add(vec2(step, 0)))).sub(heightOf(tracks.at(at.sub(vec2(step, 0))))),
        heightOf(tracks.at(at.add(vec2(0, step)))).sub(heightOf(tracks.at(at.sub(vec2(0, step))))),
      ).toVar();
      const normal: N = normalize(
        vec3(slope.x.negate(), 1.35, slope.y.negate()).mul(vec3(share('relief'), 1, share('relief'))),
      ).toVar();

      // --- the light ---------------------------------------------------------------------------------
      const city = normalize(vec2(GLOW.x, GLOW.z));
      const facing: N = dot(normal.xz, city).toVar();
      const lit: N = smoothstep(0.1, 0.26, facing).toVar();
      const dark: N = smoothstep(0.08, 0.3, facing.negate()).toVar();
      // the wall towards the city throws its shadow onto the floor
      const wall: N = max(heightOf(tracks.at(at.add(city.mul(0.16)))), heightOf(tracks.at(at.add(city.mul(0.3)))).sub(0.2));
      const cast: N = smoothstep(0.25, 0.6, wall.sub(height)).mul(lit.oneMinus());

      const ground: N = near
        .mul(tone('tint'))
        .mul(fine.mul(1.4).add(1).max(0.2))
        .mul(broad.mul(2.6).add(0.92).clamp(0.45, 1.5))
        .toVar();
      const lampLight: N = light
        .lampOn(xz)
        .mul(dot(normal, normalize(vec3(light.lampTo.x.negate(), 0.55, light.lampTo.y.negate()))).max(0));
      const sum: N = mix(ground, tone('floor').mul(fine.mul(2).add(1).max(0.3)), smoothstep(0.12, 0.75, depth)).toVar();
      sum.assign(mix(sum, tone('shade'), max(dark.mul(0.85), cast.mul(0.7))));
      sum.assign(mix(sum, tone('lit'), lit.mul(0.88)));
      sum.mulAssign(shadowAt(positionWorld).mul(0.62).oneMinus());
      sum.addAssign(ground.add(tone('lit').mul(0.12)).mul(lampLight).mul(1.5));

      // --- wet: water stands in what is pressed down, and mirrors the sky ------------------------------
      const puddle: N = smoothstep(-0.12, -0.42, fine).mul(0.9);
      const water: N = share('wet')
        .mul(clamp(max(puddle, smoothstep(0.2, 0.7, depth)), 0.13, 1))
        .toVar();
      const still: N = normalize(
        mix(normal, vec3(0, 1, 0), smoothstep(0.55, 0.95, depth).mul(0.85)).add(vec3(fine.mul(0.12), 0, broad.mul(-0.1))),
      );
      const ray: N = reflect(view.negate(), still).toVar();
      const mirror: N = light.skyAt(normalize(vec3(ray.x, max(ray.y, 0.012), ray.z)));
      const glance: N = pow(float(1).sub(max(dot(still, view), 0)), 2.2)
        .mul(0.85)
        .add(0.15);
      sum.assign(mix(sum, mirror.mul(1.25), water.mul(glance).clamp(0, 0.95)));

      // snow: a grain now and then turns its face to the city
      const cell: N = xz.mul(23);
      const spark: N = (cell.floor().dot(vec2(12.9898, 78.233)) as N).sin().mul(43758.5453).fract();
      const flash: N = smoothstep(0.9965, 1, spark)
        .mul(smoothstep(0.45, 0.1, cell.fract().sub(0.5).length()))
        .mul(smoothstep(24, 5, away))
        .mul(share('glint'))
        .mul(depth.oneMinus());
      sum.addAssign(vec3(1, 0.85, 0.9).mul(flash));

      // --- the drawing, seen from above: the ground steps back, the tracks light up -------------------
      const ink: N = smoothstep(0.44, 0.56, depth).mul(light.reveal);
      sum.assign(mix(sum, sum.mul(0.36), light.reveal));
      sum.addAssign(color(VOLT).mul(ink).mul(0.62));
      return light.haze(sum);
    });
    material.colorNode = surface() as N;

    // the edge of a new ground on its way out glows
    const front: N = xz.sub(this.#from).length().sub(this.#front);
    const line: N = smoothstep(1.4, 0, front.abs()).mul(smoothstep(230, 120, this.#front));
    material.emissiveNode = color(VOLT)
      .mul(line.mul(1.6))
      .add(
        color(VOLT)
          .mul(smoothstep(0.44, 0.56, tracks.at(xz).w))
          .mul(light.reveal)
          .mul(0.35),
      ) as N;

    this.mesh = new Mesh(new PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), material);
    this.mesh.frustumCulled = false;
  }

  /** How much of each ground lies at a place of the world, in the order of {@link GROUNDS}. */
  weightsAt = (xz: N): N => mix(this.#before, this.#after, smoothstep(0.6, -0.6, xz.sub(this.#from).length().sub(this.#front)));

  get ground(): GroundName {
    return this.#ground;
  }

  /** Lets another ground spread out from `(x, z)`; the tracks stay, each for as long as its own kind lasts. */
  spread(ground: GroundName, x: number, z: number): void {
    if (ground === this.#ground) return;
    this.#before.value.copy(this.#after.value);
    this.#after.value.fromArray(GROUNDS.map((name) => (name === ground ? 1 : 0)));
    this.#from.value.set(x, z);
    this.#front.value = 0;
    this.#ground = ground;
  }

  update(seconds: number, x: number, z: number): void {
    this.#front.value = Math.min(this.#front.value + SPREAD * seconds, 1e4);
    this.mesh.position.set(x, 0, z);
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    for (const picture of this.#pictures) picture.dispose();
  }
}
