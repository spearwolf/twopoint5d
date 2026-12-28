import {type ParticleDef, ParticleEmitter, type TextureAtlas, type Water} from '@spearwolf/twopoint5d';
import {
  AdditiveBlending,
  DataTexture,
  LinearFilter,
  Object3D,
  type PerspectiveCamera,
  type Scene,
  SRGBColorSpace,
  type Texture,
  Vector3,
} from 'three/webgpu';
import {SeededRandom} from '../utils/seededRandom';
import type {TimeSweep} from './TimeSweep';

const RAIN: ParticleDef = {
  rate: 760,
  life: [0.75, 1],
  size: [0.35, 0.8],
  area: [17, 1.5, 17],
  velocity: [0.7, -17, 0],
  spread: [0.4, 2, 0.4],
  opacity: 0.34,
  fade: [0.1, 0.1],
  tint: '#aab4ff',
};
/** flakes of ash that sink through the smog */
const ASH: ParticleDef = {
  rate: 26,
  life: [5, 7],
  size: [0.03, 0.08],
  area: [14, 4, 14],
  velocity: [0.35, -0.35, 0.1],
  spread: [0.3, 0.2, 0.3],
  spin: 1.4,
  opacity: 0.75,
  fade: [0.2, 0.3],
  tint: '#c9cc9a',
  frame: 'flake',
};
/** seeds and dust that glow in the low sun */
const POLLEN: ParticleDef = {
  rate: 34,
  life: [5, 8],
  size: [0.03, 0.09],
  area: [14, 4, 14],
  velocity: [0.3, 0.06, 0.12],
  spread: [0.35, 0.18, 0.35],
  opacity: 0.8,
  fade: [0.3, 0.4],
  tint: '#ffd98a',
  emission: [[0, '#ffcf70', 0.6]],
  frame: 'puff',
};
const SPRAY: ParticleDef = {
  rate: 260,
  life: [0.35, 0.8],
  size: [0.02, 0.09],
  area: [0.9, 0.05, 0.35],
  velocity: [0, 2.3, 0],
  spread: [1.5, 1.3, 1.5],
  gravity: -8,
  spin: 2,
  opacity: 0.85,
  fade: [0, 0.5],
  frame: 'droplet',
};
const SPRAY_TINTS = ['#a9a4ff', '#c6e85a', '#fffaf0'];

/** the drops whose rings are drawn at once, and how long one spreads, in seconds */
const RINGS = 14;
const RING_LIFE = 0.95;

/** What falls and drifts in each age, the spray of the boat, and the rings of the rain. */
export class Weather {
  readonly #falling: readonly {readonly emitter: ParticleEmitter; readonly above: number}[];
  /** one spray for each age: the tint of a def is fixed */
  readonly #spray: readonly ParticleEmitter[];
  readonly #streak: Texture;
  /** where the spray flies up: the stern of the boat */
  readonly stern = new Object3D();
  readonly #rings = Array.from({length: RINGS}, () => ({x: 0, z: 0, age: RING_LIFE}));
  readonly #random = new SeededRandom(4);
  readonly #ahead = new Vector3();

  constructor(scene: Scene, art: {atlas: TextureAtlas; texture: Texture}, calm: boolean) {
    this.#streak = streak();
    const drops = {texture: art.texture, atlas: art.atlas};
    const light = {blending: AdditiveBlending};
    this.#falling = [
      {emitter: new ParticleEmitter(RAIN, {texture: this.#streak, material: light, origin: new Object3D()}), above: 11},
      {emitter: new ParticleEmitter(ASH, {...drops, origin: new Object3D()}), above: 2},
      {emitter: new ParticleEmitter(POLLEN, {...drops, material: light, origin: new Object3D()}), above: 2},
    ];
    this.#spray = SPRAY_TINTS.map((tint) => new ParticleEmitter({...SPRAY, tint}, {...drops, origin: this.stern}));
    for (const emitter of this.emitters) {
      if (calm) emitter.share = 0.4;
      emitter.mesh.renderOrder = 80; // after the water, which would else be drawn over it
      scene.add(emitter);
    }
  }

  get emitters(): ParticleEmitter[] {
    return [...this.#falling.map(({emitter}) => emitter), ...this.#spray];
  }

  /**
   * `churn` is how hard the boat whips up the water, 0 to 1. The rings are told to the water anew in every frame, as
   * `Water#stir()` asks: a drop is a stir whose strength fades.
   */
  update(sweep: TimeSweep, camera: PerspectiveCamera, water: Water, churn: number, seconds: number): void {
    // the new weather comes in as the front has passed the boat
    const age = sweep.progress > 0.12 ? sweep.is : sweep.was;
    const {x, y, z} = camera.position;
    this.#falling.forEach(({emitter, above}, i) => {
      const from = emitter.origin!;
      from.position.set(x, y + above, z).add(camera.getWorldDirection(this.#ahead).multiplyScalar(9));
      from.updateMatrixWorld();
      emitter.hold(i === age);
      emitter.step(seconds, camera);
    });
    this.#spray.forEach((spray, i) => {
      spray.hold(i === age && churn > 0.12);
      spray.step(seconds, camera);
    });
    camera.getWorldDirection(this.#ahead).setY(0).normalize();
    const falls = age === 0;
    for (const ring of this.#rings) {
      ring.age += seconds;
      if (ring.age >= RING_LIFE) {
        if (!falls) continue;
        // where they are seen: in a fan before the camera, most of them close by
        const away = 2.5 + 13 * this.#random.next() ** 1.6;
        const aside = this.#random.range(-0.75, 0.75) * away;
        ring.x = x + this.#ahead.x * away - this.#ahead.z * aside;
        ring.z = z + this.#ahead.z * away + this.#ahead.x * aside;
        ring.age = this.#random.range(-0.25, 0);
      }
      if (ring.age > 0) water.stir(ring.x, ring.z, 0.3 * (1 - ring.age / RING_LIFE) ** 1.5);
    }
  }

  dispose(): void {
    for (const emitter of this.emitters) emitter.dispose();
    this.#streak.dispose();
  }
}

/** A drop as the eye sees it fall: a line that is brightest at its lower end. */
function streak(): Texture {
  const [width, height] = [8, 128];
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const across = Math.max(0, 1 - Math.abs((x + 0.5) / width - 0.5) * 2.6);
      const along = (y / height) ** 1.6 * Math.min(1, (height - y) / 6);
      data.set([255, 255, 255, Math.round(255 * across * along)], (y * width + x) * 4);
    }
  }
  const texture = new DataTexture(data, width, height);
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
