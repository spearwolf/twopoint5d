import {capacityOf, ParticleEmitter, windAt, type ParticleDef, type TextureAtlas, type WindValues} from '@spearwolf/twopoint5d';
import {Object3D, type Camera, type Scene, type Texture, type Vector3} from 'three/webgpu';

/** the frames of `leaves.json`: nine leaves, then three blossoms */
export const FRAMES: readonly string[] = Array.from({length: 12}, (_, i) => `leaf-${i}`);
const LEAVES = 9;

/**
 * Where the leaves are born, around the point `UPWIND` metres upwind of the camera: half the extents of
 * the box in metres. Born near the camera they fly past it, so the air within 15 m of the eye is the densest.
 */
const AREA = [12, 3, 12] as const;
const UPWIND = 14;
/** the flying leaves per second the page lets go of, `[breeze, storm]`, along `WindValues#eased` */
export const LEAF_RATE = [0.15, 70] as const;
/** the speed of a flying leaf along the wind in metres per second, `[breeze, storm]`, along `WindValues#strength` */
export const LEAF_SPEED = [0.5, 5] as const;
/** how far a leaf flies over its life, in metres */
const TRAVEL = 30;
/** the height of a leaf and of a blossom, in metres; a frame of the atlas is as high as its picture; the biggest pass close */
const LEAF_SIZE: readonly [number, number] = [0.3, 0.8];
const BLOSSOM_SIZE: readonly [number, number] = [0.12, 0.3];
/** how far a leaf may wander up or down over its life, in metres: it stays above the ground */
const DRIFT = 3;
/** the leaves of a wind are made anew when its speed has changed by this factor */
const REBUILD_FACTOR = 1.25;
/** the sets of leaves that may fly out at a time, beside the live one */
const MAX_RETIRED = 2;

function free(set: readonly ParticleEmitter[]): void {
  for (const emitter of set) {
    emitter.removeFromParent();
    emitter.dispose();
  }
}

/** a long frame is cut here, in seconds, so that a hidden tab cannot birth more leaves than the capacity holds */
const MAX_STEP = 0.1;

function leafSpeed(wind: WindValues): number {
  return LEAF_SPEED[0] + (LEAF_SPEED[1] - LEAF_SPEED[0]) * wind.strength;
}

/**
 * The particles of one frame of `leaves.json` in `wind`, flying along `direction` (`x, z`): the leaves of the wind share their rate between
 * the frames, and live as long as they need to cross the box at the speed of the wind.
 */
export function leafDef(wind: WindValues, frame: string, direction: readonly [number, number]): ParticleDef {
  const [dx, dz] = direction;
  const speed = leafSpeed(wind);
  const life = TRAVEL / speed;
  return {
    rate: (LEAF_RATE[0] + (LEAF_RATE[1] - LEAF_RATE[0]) * wind.eased) / FRAMES.length,
    life: [life * 0.8, life * 1.2],
    size: FRAMES.indexOf(frame) < LEAVES ? LEAF_SIZE : BLOSSOM_SIZE,
    area: AREA,
    // a leaf sinks two metres on its way
    velocity: [dx * speed, -2 / life, dz * speed],
    // gusts: a leaf is a little faster or slower than the wind, and wanders up and down
    spread: [0.2 * speed, DRIFT / life, 0.2 * speed],
    spin: 4,
    fade: [0.08, 0.12],
    frame,
  };
}

export interface LeavesOptions {
  /** the direction the wind blows on the ground, `(x, z)` */
  windDirection: readonly [number, number];
  atlas: TextureAtlas<unknown>;
  texture: Texture;
}

/**
 * Leaves and blossoms that tear off and fly with the wind: twelve emitters, one per picture, in a box
 * upwind of the camera. An emitter's def is fixed, so a wind that has changed much is a new set of
 * emitters; the old set stops emitting and flies out.
 */
export class Leaves {
  readonly #scene: Scene;
  readonly #options: LeavesOptions;
  readonly #origin = new Object3D();
  #live: ParticleEmitter[] = [];
  // the sets that have stopped emitting and fly out, the oldest first
  #retired: ParticleEmitter[][] = [];
  #builtSpeed = 0;

  constructor(scene: Scene, options: LeavesOptions) {
    this.#scene = scene;
    this.#options = options;
  }

  /** The leaves alive at the moment. */
  get alive(): number {
    return [...this.#live, ...this.#retired.flat()].reduce((sum, emitter) => sum + emitter.alive, 0);
  }

  /** The sets of emitters alive: the live one and those flying out, at most `MAX_RETIRED + 1`. */
  get sets(): number {
    return (this.#live.length > 0 ? 1 : 0) + this.#retired.length;
  }

  update(cameraPosition: Vector3, wind: WindValues, deltaSeconds: number, camera: Camera): void {
    const speed = leafSpeed(wind);
    if (Math.max(speed, this.#builtSpeed) / Math.min(speed, this.#builtSpeed) > REBUILD_FACTOR || this.#live.length === 0) {
      this.#retire();
      this.#build(wind);
    }
    // the births are upwind of the camera, at the height of its eye as long as that is near the ground
    const [dx, dz] = this.#options.windDirection;
    this.#origin.position.set(
      cameraPosition.x - dx * UPWIND,
      Math.min(cameraPosition.y, 10) + AREA[1] + 0.5,
      cameraPosition.z - dz * UPWIND,
    );
    const dt = Math.min(deltaSeconds, MAX_STEP);
    for (const emitter of this.#live) emitter.step(dt, camera);
    this.#retired = this.#retired.filter((set) => {
      for (const emitter of set) emitter.step(dt, camera);
      if (set.some((emitter) => emitter.alive > 0)) return true;
      free(set);
      return false;
    });
  }

  #build(wind: WindValues): void {
    this.#builtSpeed = leafSpeed(wind);
    // the storm sets the capacity: a rising wind never needs more
    const {windDirection, ...emitterOptions} = this.#options;
    this.#live = FRAMES.map((frame) => {
      const emitter = new ParticleEmitter(leafDef(wind, frame, windDirection), {
        ...emitterOptions,
        name: frame,
        origin: this.#origin,
        capacity: capacityOf(leafDef(windAt(1), frame, windDirection)),
      });
      emitter.hold(true);
      this.#scene.add(emitter);
      return emitter;
    });
  }

  #retire(): void {
    for (const emitter of this.#live) emitter.hold(false);
    if (this.#live.length === 0) return;
    this.#retired.push(this.#live);
    this.#live = [];
    // sweeping the slider must not stack sets, 12 draws each: the oldest goes at once
    while (this.#retired.length > MAX_RETIRED) free(this.#retired.shift()!);
  }

  dispose(): void {
    free(this.#live);
    for (const set of this.#retired) free(set);
    this.#live = [];
    this.#retired = [];
  }
}
