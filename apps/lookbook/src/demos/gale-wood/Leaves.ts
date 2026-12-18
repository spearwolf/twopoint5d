import {capacityOf, ParticleEmitter, type ParticleDef, type TextureAtlas} from '@spearwolf/twopoint5d';
import {Object3D, type Camera, type Scene, type Texture, type Vector3} from 'three/webgpu';
import {WIND_DIRECTION} from './Forest';
import {windAt, type Wind} from './wind';

/** the frames of `leaves.json`: nine leaves, then three blossoms */
export const FRAMES: readonly string[] = Array.from({length: 12}, (_, i) => `leaf-${i}`);
const LEAVES = 9;

/** the box the leaves fly in, around the camera and upwind of it, in metres */
const BOX = {width: 40, height: 20, depth: 40};
/** the height of a leaf and of a blossom, in metres; a frame of the atlas is as high as its picture */
const LEAF_SIZE: readonly [number, number] = [0.35, 0.55];
const BLOSSOM_SIZE: readonly [number, number] = [0.14, 0.22];
/** how far a leaf may drift up or down over its life, in metres: it stays above the ground and under the box */
const DRIFT = 4;
/** the leaves of a wind are made anew when its speed has changed by this factor */
const REBUILD_FACTOR = 1.25;
/** a long frame is cut here, in seconds, so that a hidden tab cannot birth more leaves than the capacity holds */
const MAX_STEP = 0.1;

/**
 * The particles of one frame of `leaves.json` in `wind`: the leaves of the wind share their rate between
 * the frames, and live as long as they need to cross the box at the speed of the wind.
 */
export function leafDef(wind: Wind, frame: string): ParticleDef {
  const [dx, dz] = WIND_DIRECTION;
  const speed = wind.leafSpeed;
  const life = BOX.width / speed;
  return {
    rate: wind.leafRate / FRAMES.length,
    life: [life * 0.8, life * 1.2],
    size: FRAMES.indexOf(frame) < LEAVES ? LEAF_SIZE : BLOSSOM_SIZE,
    area: [BOX.width / 2, BOX.height / 4, BOX.depth / 2],
    velocity: [dx * speed, 0, dz * speed],
    // gusts: a leaf is a little faster or slower than the wind, and wanders up and down
    spread: [0.2 * speed, DRIFT / life, 0.2 * speed],
    spin: 2.5,
    fade: [0.08, 0.12],
    frame,
  };
}

export interface LeavesOptions {
  atlas: TextureAtlas<unknown>;
  texture: Texture;
}

/**
 * Leaves and blossoms that tear off and fly with the wind: twelve emitters, one per picture, in a box
 * around the camera. An emitter's def is fixed, so a wind that has changed much is a new set of
 * emitters; the old set stops emitting and flies out.
 */
export class Leaves {
  readonly #scene: Scene;
  readonly #options: LeavesOptions;
  readonly #origin = new Object3D();
  #live: ParticleEmitter[] = [];
  #retired: ParticleEmitter[] = [];
  #builtSpeed = 0;

  constructor(scene: Scene, options: LeavesOptions) {
    this.#scene = scene;
    this.#options = options;
  }

  /** The leaves alive at the moment. */
  get alive(): number {
    return [...this.#live, ...this.#retired].reduce((sum, emitter) => sum + emitter.alive, 0);
  }

  update(cameraPosition: Vector3, wind: Wind, deltaSeconds: number, camera: Camera): void {
    const speed = wind.leafSpeed;
    if (Math.max(speed, this.#builtSpeed) / Math.min(speed, this.#builtSpeed) > REBUILD_FACTOR || this.#live.length === 0) {
      this.#retire();
      this.#build(wind);
    }
    // the births are upwind of the camera, so that the box ahead of the leaves is the one around the camera
    const [dx, dz] = WIND_DIRECTION;
    this.#origin.position.set(cameraPosition.x - dx * BOX.width * 0.5, BOX.height / 2, cameraPosition.z - dz * BOX.depth * 0.5);
    const dt = Math.min(deltaSeconds, MAX_STEP);
    for (const emitter of this.#live) emitter.step(dt, camera);
    this.#retired = this.#retired.filter((emitter) => {
      emitter.step(dt, camera);
      if (emitter.alive > 0) return true;
      emitter.removeFromParent();
      emitter.dispose();
      return false;
    });
  }

  #build(wind: Wind): void {
    this.#builtSpeed = wind.leafSpeed;
    // the storm sets the capacity: a rising wind never needs more
    this.#live = FRAMES.map((frame) => {
      const emitter = new ParticleEmitter(leafDef(wind, frame), {
        ...this.#options,
        name: frame,
        origin: this.#origin,
        capacity: capacityOf(leafDef(windAt(1), frame)),
      });
      emitter.hold(true);
      this.#scene.add(emitter);
      return emitter;
    });
  }

  #retire(): void {
    for (const emitter of this.#live) emitter.hold(false);
    this.#retired.push(...this.#live);
    this.#live = [];
  }

  dispose(): void {
    for (const emitter of [...this.#live, ...this.#retired]) {
      emitter.removeFromParent();
      emitter.dispose();
    }
    this.#live = this.#retired = [];
  }
}
