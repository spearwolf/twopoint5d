import {capacityOf, type ParticleDef, ParticleEmitter, type TextureAtlas} from '@spearwolf/twopoint5d';
import {AdditiveBlending, type Camera, Group, Object3D, type Texture} from 'three/webgpu';

/** The star of a blow that lands: four painted frames, played once over its life. */
const IMPACT: ParticleDef = {
  burst: {count: 1},
  life: 0.2,
  size: 190,
  grow: 1.25,
  frames: ['impact-0', 'impact-1', 'impact-2', 'impact-3'],
};

const SPARKS: ParticleDef = {
  burst: {count: 16, seconds: 0.03},
  life: [0.18, 0.42],
  size: [7, 15],
  grow: 0.2,
  velocity: [0, 170, 0],
  spread: [520, 380, 0],
  gravity: -1300,
  fade: [0, 0.5],
  frame: 'spark',
  tint: '#ffd9a0',
};

const DUST: ParticleDef = {
  burst: {count: 10, seconds: 0.05},
  life: [0.3, 0.65],
  size: [26, 54],
  grow: 1.9,
  area: [36, 4, 0],
  velocity: [0, 34, 0],
  spread: [150, 26, 0],
  spin: 1.4,
  opacity: 0.5,
  fade: [0.1, 0.7],
  frame: 'puff',
  tint: '#d9b79c',
};

const SPLINTERS: ParticleDef = {
  burst: {count: 22, seconds: 0.04},
  life: [0.5, 0.95],
  size: [12, 34],
  area: [36, 40, 0],
  velocity: [0, 380, 0],
  spread: [430, 300, 0],
  gravity: -1700,
  spin: 13,
  fade: [0, 0.25],
  frame: 'splinter',
};

/** The sea under the holes takes who falls in. */
const SPLASH: ParticleDef = {
  burst: {count: 26, seconds: 0.12},
  life: [0.5, 0.9],
  size: [10, 30],
  area: [26, 4, 0],
  velocity: [0, 520, 0],
  spread: [170, 240, 0],
  gravity: -1500,
  fade: [0, 0.4],
  frame: 'drop',
  tint: '#9fd8e6',
};

const CONFETTI: ParticleDef = {
  rate: 60,
  life: [2, 3.4],
  size: [9, 17],
  area: [560, 10, 0],
  velocity: [0, -170, 0],
  spread: [60, 60, 0],
  spin: 6,
  fade: [0.05, 0.2],
  frames: ['paper-0', 'paper-1', 'paper-2', 'paper-3'],
  fps: 9,
};

const BURSTS = {impact: IMPACT, sparks: SPARKS, dust: DUST, splinters: SPLINTERS, splash: SPLASH} as const;
export type Burst = keyof typeof BURSTS;

/** so many bursts of one kind may be alive at once */
const OVERLAP = 5;
/** the burst is drawn over the figures around it */
const IN_FRONT = 7;

/** Everything that flies: one emitter per kind, each with an origin that goes where the next burst is. */
export class Particles extends Group {
  readonly #bursts: Map<Burst, {emitter: ParticleEmitter; origin: Object3D}>;
  readonly #confetti: ParticleEmitter;
  readonly #confettiOrigin = new Object3D();
  readonly #waiting: {burst: Burst; x: number; y: number}[] = [];

  constructor(texture: Texture, atlas: TextureAtlas) {
    super();
    this.#bursts = new Map(
      (Object.keys(BURSTS) as Burst[]).map((name) => {
        const origin = new Object3D();
        const emitter = new ParticleEmitter(BURSTS[name], {
          texture,
          atlas,
          origin,
          name,
          capacity: OVERLAP * capacityOf(BURSTS[name]),
          material: name === 'impact' || name === 'sparks' ? {blending: AdditiveBlending} : {},
        });
        emitter.mesh.renderOrder = 60;
        this.add(origin, emitter);
        return [name, {emitter, origin}];
      }),
    );
    this.#confetti = new ParticleEmitter(CONFETTI, {texture, atlas, origin: this.#confettiOrigin, name: 'confetti'});
    this.#confetti.mesh.renderOrder = 61;
    this.#confetti.hold(false);
    this.add(this.#confettiOrigin, this.#confetti);
  }

  /** Less of everything, for whoever asks for less motion. */
  set share(share: number) {
    for (const {emitter} of this.#bursts.values()) emitter.share = share;
    this.#confetti.share = share;
  }

  fire(burst: Burst, x: number, y: number): void {
    this.#waiting.push({burst, x, y});
  }

  celebrate(on: boolean, x = 0, y = 0): void {
    this.#confettiOrigin.position.set(x, y, IN_FRONT);
    this.#confetti.hold(on);
  }

  step(seconds: number, camera: Camera): void {
    // a particle is born where the origin stands in the step after fire(): one burst of a kind per step,
    // a second one in the same frame waits for the next
    const fired = new Set<Burst>();
    for (let i = 0; i < this.#waiting.length; ) {
      const next = this.#waiting[i];
      const target = next && this.#bursts.get(next.burst);
      if (next == null || target == null || fired.has(next.burst)) {
        i += 1;
        continue;
      }
      fired.add(next.burst);
      target.origin.position.set(next.x, next.y, IN_FRONT);
      target.emitter.fire();
      this.#waiting.splice(i, 1);
    }
    for (const {emitter} of this.#bursts.values()) emitter.step(seconds, camera);
    this.#confetti.step(seconds, camera);
  }

  clearAll(): void {
    this.#waiting.length = 0;
    for (const {emitter} of this.#bursts.values()) emitter.clearParticles();
    this.#confetti.hold(false);
    this.#confetti.clearParticles();
  }

  override dispose(): void {
    for (const {emitter} of this.#bursts.values()) emitter.dispose();
    this.#confetti.dispose();
    this.removeFromParent();
  }
}
