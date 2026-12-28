import {capacityOf, type ParticleDef, ParticleEmitter} from '@spearwolf/twopoint5d';
import {type Camera, Group, Object3D} from 'three/webgpu';
import type {Atlas} from './assets';
import {ORDER} from './order';

const STAR: ParticleDef = {burst: {count: 1}, life: 0.17, size: 0.8, grow: 1.35, spin: 0.6, frame: 'star'};
const GALE_STAR: ParticleDef = {...STAR, life: 0.2, size: 1.15, grow: 1.45};
const SPARKS: ParticleDef = {
  burst: {count: 7, seconds: 0.02},
  life: [0.16, 0.36],
  size: [0.12, 0.34],
  grow: 0.3,
  velocity: [0, 1.4, 0],
  spread: [6, 4.2, 0.5],
  gravity: -12,
  spin: 5,
  frame: 'spark',
};
const INK: ParticleDef = {
  burst: {count: 3, seconds: 0.03},
  life: [0.2, 0.4],
  size: [0.25, 0.5],
  grow: 1.4,
  area: [0.15, 0.15, 0],
  spread: [2.6, 1.8, 0],
  spin: 3,
  opacity: 0.9,
  fade: [0, 0.4],
  frame: 'blot',
};
const PUFF: ParticleDef = {
  burst: {count: 2},
  life: [0.22, 0.36],
  size: [0.3, 0.45],
  grow: 1.7,
  area: [0.25, 0, 0.1],
  velocity: [0, 0.25, 0],
  spread: [1.1, 0.1, 0],
  fade: [0, 0.5],
  frame: 'puff',
};
const SPLASH: ParticleDef = {burst: {count: 1}, life: 0.3, size: 0.5, grow: 1.7, fade: [0, 0.5], frame: 'splash'};

const BURSTS = {star: STAR, galeStar: GALE_STAR, sparks: SPARKS, ink: INK, puff: PUFF, splash: SPLASH} as const;
export type Burst = keyof typeof BURSTS;

/** What a blow, a landing, a fall leave in the air: one emitter each. */
export class Blows extends Group {
  readonly #emitters: Record<Burst, {emitter: ParticleEmitter; origin: Object3D}>;

  constructor({texture, frames: atlas}: Atlas) {
    super();
    const build = (name: Burst) => {
      const origin = new Object3D();
      const emitter = new ParticleEmitter(BURSTS[name], {
        texture,
        atlas: atlas as never,
        origin,
        name,
        capacity: 4 * capacityOf(BURSTS[name]),
      });
      emitter.mesh.renderOrder = ORDER.blows + (name === 'ink' ? 0 : 1);
      this.add(origin, emitter);
      return {emitter, origin};
    };
    this.#emitters = {
      star: build('star'),
      galeStar: build('galeStar'),
      sparks: build('sparks'),
      ink: build('ink'),
      puff: build('puff'),
      splash: build('splash'),
    };
  }

  fire(burst: Burst, x: number, y: number, z = 0.25): void {
    const {emitter, origin} = this.#emitters[burst];
    origin.position.set(x, y, z);
    emitter.fire();
  }

  step(seconds: number, camera: Camera): void {
    for (const {emitter} of Object.values(this.#emitters)) emitter.step(seconds, camera);
  }

  set share(share: number) {
    for (const {emitter} of Object.values(this.#emitters)) emitter.share = share;
  }

  override dispose(): void {
    for (const {emitter} of Object.values(this.#emitters)) emitter.dispose();
    this.removeFromParent();
  }
}
