import {capacityOf, type ParticleDef, ParticleEmitter, type TextureAtlas} from '@spearwolf/twopoint5d';
import {AdditiveBlending, type Camera, Group, Object3D, type Texture} from 'three/webgpu';
import {type Bike, HUB} from './Bike';
import {GROUND, type GroundName, GROUNDS} from './grounds';

/** What a sliding wheel throws up, as long as it slides. */
const plume = (tint: string, frames: readonly string[]): ParticleDef => ({
  rate: 30,
  life: [0.4, 0.95],
  size: [0.45, 0.95],
  grow: 2,
  area: [0.25, 0.05, 0.25],
  velocity: [0, 1.1, 0],
  spread: [1.5, 0.8, 1.5],
  opacity: 0.9,
  fade: [0.06, 0.55],
  frames,
  tint,
});

const clods = (tint: string, frame: string, rate: number): ParticleDef => ({
  rate,
  life: [0.35, 0.8],
  size: [0.06, 0.24],
  area: [0.2, 0.05, 0.2],
  velocity: [0, 4.2, 0],
  spread: [3.2, 2.2, 3.2],
  gravity: -15,
  spin: 11,
  fade: [0, 0.3],
  frame,
  tint,
});

/** The wall of dust a landing throws up around itself. */
const burst = (tint: string): ParticleDef => ({
  burst: {count: 34, seconds: 0.05},
  life: [0.35, 0.85],
  size: [0.6, 1.35],
  grow: 1.6,
  area: [1.1, 0.1, 1.1],
  velocity: [0, 1.8, 0],
  spread: [7, 1.6, 7],
  opacity: 0.88,
  fade: [0.03, 0.55],
  frames: ['dust-6', 'dust-4', 'dust-1'],
  tint,
});

const SPARKS: ParticleDef = {
  burst: {count: 26, seconds: 0.08},
  life: [0.25, 0.7],
  size: [0.1, 0.36],
  grow: 0.2,
  area: [0.3, 0.1, 0.3],
  velocity: [0, 4, 0],
  spread: [7, 4, 7],
  gravity: -14,
  spin: 5,
  fade: [0, 0.4],
  frame: 'spark',
  tint: '#ffd0a0',
  emission: [
    [0, '#ffb070', 5],
    [1, '#ff4030', 1],
  ],
};

interface Cloud {
  readonly plumes: readonly ParticleEmitter[];
  readonly clods: ParticleEmitter;
  readonly burst: ParticleEmitter;
}

type Clouds = Record<GroundName, Cloud>;

/** Dust, clods and sparks, each ground with its own. */
export class Dust {
  readonly figure = new Group();
  readonly #wheel = new Object3D();
  readonly #blow = new Object3D();
  readonly #steps = new Object3D();
  readonly #clouds: Clouds;
  readonly #sparks;
  readonly #all: ParticleEmitter[] = [];

  constructor(texture: Texture, atlas: TextureAtlas) {
    const emitter = (def: ParticleDef, origin: Object3D, name: string, more = 1, glow = false) => {
      const made = new ParticleEmitter(def, {
        texture,
        atlas,
        origin,
        name,
        capacity: capacityOf(def) * more,
        material: glow ? {blending: AdditiveBlending} : {},
      });
      this.#all.push(made);
      this.figure.add(made);
      return made;
    };
    this.#clouds = Object.fromEntries(
      GROUNDS.map((ground): [GroundName, Cloud] => {
        const {dust, look} = GROUND[ground];
        return [
          ground,
          {
            plumes: [
              ['dust-5', 'dust-3', 'dust-7'],
              ['dust-0', 'dust-1', 'dust-1'],
            ].map((frames, i) => emitter(plume(dust, frames), this.#wheel, `${ground}-plume-${i}`)),
            clods: emitter(
              look.wet > 0 ? clods('#4a2840', 'drop', 130) : clods(dust, 'clod', 45),
              this.#wheel,
              `${ground}-clods`,
            ),
            burst: emitter(burst(dust), this.#blow, `${ground}-burst`, 3),
          },
        ];
      }),
    ) as Clouds;
    this.#sparks = emitter(SPARKS, this.#steps, 'sparks', 4, true);
  }

  /** Less of everything, for whoever asks for less motion. */
  set share(share: number) {
    for (const emitter of this.#all) emitter.share = share;
  }

  /** Throws up a wall of dust. */
  land(x: number, y: number, z: number, ground: GroundName): void {
    this.#blow.position.set(x, y + 0.2, z);
    this.#blow.updateMatrixWorld();
    this.#clouds[ground].burst.fire();
  }

  spark(x: number, y: number, z: number): void {
    this.#steps.position.set(x, y, z);
    this.#steps.updateMatrixWorld();
    this.#sparks.fire();
  }

  update({x, y, z, yaw, slip, speed, boost, airborne}: Bike, ground: GroundName, seconds: number, camera: Camera): void {
    this.#wheel.position.set(x - Math.sin(yaw) * (HUB + 0.35), y + 0.12, z - Math.cos(yaw) * (HUB + 0.35));
    this.#wheel.updateMatrixWorld();
    const wild = Math.max(slip, boost * 0.75);
    for (const name of GROUNDS) {
      const {plumes, clods: stones} = this.#clouds[name];
      const here = name === ground && !airborne && speed > 4;
      const wet = GROUND[name].look.wet;
      plumes[0]!.hold(here && wild > 0.12 && wet === 0);
      plumes[1]!.hold(here && wild > 0.4 && wet === 0);
      stones.hold(here && wild > 0.3);
    }
    for (const emitter of this.#all) emitter.step(seconds, camera);
  }

  dispose(): void {
    for (const emitter of this.#all) emitter.dispose();
    this.figure.removeFromParent();
  }
}
