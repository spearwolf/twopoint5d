import {capacityOf, type ParticleDef, ParticleEmitter} from '@spearwolf/twopoint5d';
import {AdditiveBlending, type Camera, DataTexture, Group, Object3D, type Vector3} from 'three/webgpu';
import type {Picture} from './assets';

const PUFFS = Array.from({length: 8}, (_, i) => `dust-${i + 1}`);
const [LOW, HIGH] = [PUFFS.filter((_, i) => [0, 2, 4, 6].includes(i)), PUFFS.filter((_, i) => [1, 3, 5, 7].includes(i))];

/** what the wheels throw up, all the time they turn in dirt or slide */
const TRAIL: ParticleDef = {
  rate: 90,
  life: [0.7, 1.5],
  size: [0.7, 1.35],
  grow: 2.7,
  area: [0.95, 0.12, 0.3],
  velocity: [0, 0.9, 0],
  spread: [0.9, 0.5, 0.9],
  gravity: 0.35,
  opacity: 0.86,
  fade: [0.06, 0.55],
  tint: '#e09a62',
  frames: LOW,
};

/** a crash, somebody who falls to dust */
const CLOUD: ParticleDef = {
  burst: {count: 14, seconds: 0.12},
  life: [0.6, 1.5],
  size: [0.9, 2.1],
  grow: 2,
  area: [0.8, 0.5, 0.8],
  velocity: [0, 1.6, 0],
  spread: [3, 1.4, 3],
  gravity: -0.6,
  opacity: 0.95,
  fade: [0.02, 0.5],
  tint: '#eab07a',
  frames: HIGH,
};

const SPARKS: ParticleDef = {
  burst: {count: 34, seconds: 0.08},
  life: [0.25, 0.8],
  size: [0.04, 0.1],
  grow: 0.2,
  area: [0.5, 0.3, 0.5],
  velocity: [0, 4, 0],
  spread: [7, 4, 7],
  gravity: -15,
  fade: [0, 0.4],
  tint: '#ffb45a',
};

/** what is in a crate */
const SCRAP: ParticleDef = {
  ...SPARKS,
  burst: {count: 26, seconds: 0.05},
  life: [0.5, 1.1],
  size: [0.05, 0.13],
  spin: 8,
  tint: '#b4ff0a',
};

/** at so many places at once a burst of each kind may still be in the air */
const AT_ONCE = 10;

/** Everything that flies: dust behind the wheels, clouds, sparks and scrap. */
export class Dust {
  readonly root = new Group();
  readonly #trail: ParticleEmitter;
  readonly #bursts: Record<'cloud' | 'sparks' | 'scrap', ParticleEmitter>;
  readonly #place = new Object3D();
  readonly #white = new DataTexture(new Uint8Array(4 * 4 * 4).fill(255), 4, 4);

  constructor({atlas, texture}: Picture, tail: Object3D) {
    this.#white.needsUpdate = true;
    this.#trail = new ParticleEmitter(TRAIL, {texture, atlas, origin: tail, name: 'trail'});
    const bright = {texture: this.#white, origin: this.#place, material: {blending: AdditiveBlending}};
    this.#bursts = {
      cloud: new ParticleEmitter(CLOUD, {
        texture,
        atlas,
        origin: this.#place,
        capacity: AT_ONCE * capacityOf(CLOUD),
        name: 'cloud',
      }),
      sparks: new ParticleEmitter(SPARKS, {...bright, capacity: AT_ONCE * capacityOf(SPARKS), name: 'sparks'}),
      scrap: new ParticleEmitter(SCRAP, {...bright, capacity: AT_ONCE * capacityOf(SCRAP), name: 'scrap'}),
    };
    this.root.add(this.#trail, ...Object.values(this.#bursts), this.#place);
  }

  burst(kind: 'cloud' | 'sparks' | 'scrap', place: Readonly<Vector3>): void {
    this.#place.position.copy(place);
    this.#place.updateMatrixWorld();
    this.#bursts[kind].fire();
  }

  /** `amount` from 0, no dust at all, to 1. */
  update(delta: number, camera: Camera, amount: number): void {
    this.#trail.hold(amount > 0.05);
    this.#trail.share = Math.max(0.05, Math.min(1, amount));
    this.#trail.step(delta, camera);
    for (const burst of Object.values(this.#bursts)) burst.step(delta, camera);
  }

  dispose(): void {
    this.root.removeFromParent();
    this.#trail.dispose();
    for (const burst of Object.values(this.#bursts)) burst.dispose();
    this.#white.dispose();
  }
}
