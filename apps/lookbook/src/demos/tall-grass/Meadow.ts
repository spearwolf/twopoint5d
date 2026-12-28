import {GrassField, type GroundShadowMap, type GroundTracks, type Terrain, type Wind} from '@spearwolf/twopoint5d';
import {float, mix, smoothstep, uniform, vec3} from 'three/tsl';
import {Color, type Node, type PerspectiveCamera, Vector2} from 'three/webgpu';
import type {Lawn} from './Lawn';
import {type Light, type N, SUN} from './light';
import {type Land, lookBetween} from './looks';

/** how high it stands: to the shoulders of a grown-up */
const BLADE = 1.4;
/** the metres a second a new land runs over the old one, and the seconds its light takes */
const [SPREAD, DAWN] = [46, 2.6];
/** half the width of the ring where the old land has sunk and the new one is still coming up */
const RING = 9;

const {min, max} = Math;

export interface MeadowParts {
  readonly terrain: Terrain;
  readonly wind: Wind;
  readonly tracks: GroundTracks<string>;
  readonly shadows: GroundShadowMap;
  readonly lawn: Lawn;
  readonly light: Light;
}

/** What a blade is made of, as uniforms: at its foot, at its tip, and the share of the blades with a seed head. */
const colours = () => ({foot: uniform(new Color()), tip: uniform(new Color()), ears: uniform(0)});
type Colours = ReturnType<typeof colours>;

/**
 * The lawns: one `GrassField` that stands on the terrain, bends in the wind and around whoever walks in it, grows as high as the
 * picture of the lawn says, and lies in the shadows of the houses. Another land is another set of colours in its uniforms and
 * another `setLook()`; the field itself is built once.
 */
export class Meadow {
  readonly grass: GrassField;
  readonly #light: Light;
  readonly #wind: Wind;
  // the land that is there, and the one that spreads over it from a point
  readonly #old = colours();
  readonly #new = colours();
  readonly #from = uniform(new Vector2());
  readonly #reach = uniform(1e5);
  #land: Land;
  #before: Land;
  #age = Number.POSITIVE_INFINITY;

  constructor({terrain, wind, tracks, shadows, lawn, light}: MeadowParts, land: Land) {
    this.#light = light;
    this.#wind = wind;
    this.#land = this.#before = land;

    /** 0 where the old land still stands, 1 where the new one has come */
    const arrived = (xz: Node<'vec2'>): N => smoothstep(this.#reach, this.#reach.sub(1), (xz as N).distance(this.#from));
    /** what stands at the front of the change has sunk into the ground */
    const standing = (xz: Node<'vec2'>): N => smoothstep(0, RING, (xz as N).distance(this.#from).sub(this.#reach).abs());

    this.grass = new GrassField({
      ground: terrain,
      wind,
      tracks,
      bladeHeight: BLADE,
      bladeWidth: 0.0135,
      density: 400,
      lean: 0.42,
      bend: [0.35, 1.35],
      height: (xz) => (lawn.growthNode(xz) as N).mul(standing(xz)),
      color: (xz, up) => {
        const here: N = arrived(xz).toVar();
        const foot: N = mix(this.#old.foot, this.#new.foot, here);
        const tip: N = mix(this.#old.tip, this.#new.tip, here);
        // where it grows sparse it is paler, and the tips take the colour late: dark stalks below, light above
        const sparse: N = smoothstep(1, 0.55, lawn.growthNode(xz) as N);
        const grown: N = mix(foot, mix(tip, tip.mul(vec3(1.05, 1.12, 1.3)), sparse), (up as N).pow(1.4));
        // a lane is seen from three gardens off: what lies down shows its dark side
        return grown.mul((tracks.at(xz) as N).z.mul(0.62).oneMinus()) as N;
      },
      ears: (xz) => mix(this.#old.ears, this.#new.ears, arrived(xz)) as unknown as Node<'float'>,
      // the shadows on the land lie on the blades as well
      sunAt: (xz) => (shadows.shadeAtPoint(vec3(xz.x, terrain.heightNode(xz), xz.y)) as N).mul(0.94).oneMinus(),
      finish: (tone, position) => light.finish(tone, position),
    });
    this.grass.setSun(SUN);
    this.#set(this.#old, land);
    this.#set(this.#new, land);
    this.#shine(1);
  }

  get land(): Land {
    return this.#land;
  }

  #set(to: Colours, {foot, tip, ears}: Land): void {
    to.foot.value.copy(foot);
    to.tip.value.copy(tip);
    to.ears.value = ears;
  }

  /** Lets another land spread from a place; at once with `seconds` of 0. */
  spread(land: Land, x: number, z: number, atOnce = false): void {
    if (land === this.#land) return;
    this.#before = this.#land;
    this.#land = land;
    this.#set(this.#old, this.#before);
    this.#set(this.#new, land);
    this.#from.value.set(x, z);
    this.#age = atOnce ? 1e3 : 0;
    this.update(0);
  }

  /** The light of the day between the two lands: the field takes it through `setLook()`, everything else through its uniforms. */
  #shine(t: number): void {
    const [from, to] = [this.#before, this.#land];
    const look = lookBetween(from.look, to.look, t);
    this.grass.setLook(look);
    this.#light.sunColor.value.set(look.sunColor);
    this.#light.shade.value.set(look.shade);
    this.#light.morning.value = from.morning + (to.morning - from.morning) * t;
    this.#light.sim.value = from.sim + (to.sim - from.sim) * t;
    this.#wind.strength = from.wind + (to.wind - from.wind) * t;
  }

  /** Once per frame, before `draw()`. */
  update(seconds: number): void {
    if (this.#age === Number.POSITIVE_INFINITY) return;
    this.#age += seconds;
    this.#reach.value = this.#age * SPREAD;
    const t = min(1, max(0, this.#age / DAWN));
    this.#shine(t * t * (3 - 2 * t));
    // once it is past the haze it has arrived everywhere
    if (this.#reach.value > 900) {
      this.#age = Number.POSITIVE_INFINITY;
      this.#reach.value = 1e5;
      this.#set(this.#old, this.#land);
    }
  }

  /** Lays the blades out around the camera; after it has moved, before the draw. */
  draw(camera: PerspectiveCamera): void {
    this.grass.update(camera);
  }

  /** How much of the ground is bare, for whatever lies under the grass. */
  static bare = (growth: N): N => float(1).sub(smoothstep(0.03, 0.4, growth));

  dispose(): void {
    this.grass.dispose();
  }
}
