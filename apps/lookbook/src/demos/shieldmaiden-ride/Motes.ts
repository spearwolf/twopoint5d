import {capacityOf, type ParticleDef, ParticleEmitter} from '@spearwolf/twopoint5d';
import {
  attribute,
  cameraPosition,
  cameraProjectionMatrix,
  cameraViewMatrix,
  dot,
  float,
  Fn,
  mix,
  normalize,
  positionGeometry,
  pow,
  sin,
  smoothstep,
  varyingProperty,
  vec3,
  vec4,
} from 'three/tsl';
import {
  AdditiveBlending,
  type Camera,
  CanvasTexture,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  MeshBasicNodeMaterial,
  Object3D,
  PlaneGeometry,
  SRGBColorSpace,
  type Texture,
  type Vector3,
} from 'three/webgpu';
import {SeededRandom} from '../utils/seededRandom';
import type {Atmosphere, N} from './atmosphere';

/** the box around the eye the drifting seeds fill, in metres */
const BOX = 44;
const SEEDS = 900;

/**
 * Pollen and the down of thistles in the air. They are born nowhere and end nowhere: each drifts with the wind through
 * a box that goes with the eye, wrapped round at its walls, all of it in the vertex stage.
 */
function driftingSeeds(air: Atmosphere): Mesh<InstancedBufferGeometry, MeshBasicNodeMaterial> {
  const quad = new PlaneGeometry(2, 2);
  const geometry = new InstancedBufferGeometry();
  geometry.index = quad.index;
  geometry.setAttribute('position', quad.getAttribute('position'));
  const random = new SeededRandom(31);
  const seeds = Float32Array.from({length: SEEDS * 4}, () => random.next());
  geometry.setAttribute('seed', new InstancedBufferAttribute(seeds, 4));
  geometry.instanceCount = SEEDS;

  const material = new MeshBasicNodeMaterial({transparent: true, depthWrite: false, fog: false, blending: AdditiveBlending});
  const seed: N = attribute('seed', 'vec4');
  const shine: N = varyingProperty('float', 'moteShine');
  material.vertexNode = Fn(() => {
    const {directionNode, strengthNode}: {directionNode: N; strengthNode: N} = air.wind;
    const drift = vec3(directionNode.x, 0, directionNode.y).mul(
      air.time.mul(strengthNode.mul(5).add(1.4)).mul(seed.w.mul(0.6).add(0.7)),
    );
    const bob = vec3(
      sin(air.time.mul(0.9).add(seed.x.mul(40))),
      sin(air.time.mul(0.7).add(seed.y.mul(50))).mul(1.4),
      sin(air.time.mul(1.1).add(seed.z.mul(60))),
    ).mul(0.45);
    const home: N = seed.xyz.mul(BOX).add(drift).add(bob);
    const local: N = home.sub(cameraPosition).div(BOX).fract().sub(0.5).mul(BOX).toVar();
    const at: N = cameraPosition.add(local).toVar();
    const ground = air.land.heightNode(at.xz);
    // the box is as high as it is wide, the seeds stay in its lowest metres above the grass
    at.y.assign(ground.add(seed.y.mul(seed.y).mul(6.5)).add(0.5).add(bob.y));
    const away = local.length();
    const near = smoothstep(0.7, 3, away).mul(smoothstep(BOX * 0.5, BOX * 0.34, away));
    const against = pow(
      (dot as N)(normalize(at.sub(cameraPosition)), air.sun)
        .mul(0.5)
        .add(0.5),
      5,
    );
    shine.assign(
      near.mul(mix(0.16, 1, against)).mul(
        sin(air.time.mul(2.3).add(seed.w.mul(90)))
          .mul(0.3)
          .add(0.7),
      ),
    );
    const view: N = cameraViewMatrix.mul(vec4(at, 1));
    const size: N = seed.w.mul(0.014).add(0.009);
    return cameraProjectionMatrix.mul(view.add(vec4((positionGeometry as N).xy.mul(size), 0, 0)));
  })();
  const dot2 = positionGeometry.xy.toVarying().length() as N;
  material.colorNode = vec4(
    vec3(1, 0.94, 0.72)
      .mul(smoothstep(1, 0.1, dot2))
      .mul(shine),
    float(1),
  );
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return mesh;
}

/** A small picture drawn by code: a torn blade of grass, a soft puff, a petal, a spark. */
function picture(draw: (pen: CanvasRenderingContext2D) => void): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  draw(canvas.getContext('2d')!);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

const blade = () =>
  picture((pen) => {
    pen.fillStyle = '#ffffff';
    pen.beginPath();
    pen.moveTo(29, 62);
    pen.quadraticCurveTo(24, 30, 40, 2);
    pen.quadraticCurveTo(38, 34, 36, 62);
    pen.fill();
  });

const puff = () =>
  picture((pen) => {
    const glow = pen.createRadialGradient(32, 32, 2, 32, 32, 31);
    glow.addColorStop(0, 'rgba(255,255,255,0.85)');
    glow.addColorStop(0.55, 'rgba(255,255,255,0.45)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    pen.fillStyle = glow;
    pen.fillRect(0, 0, 64, 64);
  });

const spark = () =>
  picture((pen) => {
    pen.fillStyle = '#ffffff';
    pen.beginPath();
    for (let i = 0; i < 8; i++) {
      const reach = i % 2 === 0 ? 31 : 6;
      const angle = (i / 8) * Math.PI * 2;
      pen.lineTo(32 + Math.sin(angle) * reach, 32 - Math.cos(angle) * reach);
    }
    pen.fill();
  });

/** the bursts of each kind that may be alive at once */
const BURSTS = {turf: 10, dust: 10, sparks: 4, splash: 12} as const;

const DEFS: Readonly<Record<keyof typeof BURSTS, ParticleDef>> = {
  // the grass a hoof tears out
  turf: {
    burst: {count: 7},
    life: [0.45, 0.9],
    size: [0.09, 0.2],
    area: [0.12, 0.05, 0.12],
    velocity: [0, 2.6, 0],
    spread: [1.7, 1.1, 1.7],
    gravity: -9,
    spin: 9,
    fade: [0, 0.3],
    tint: '#86a83c',
  },
  dust: {
    burst: {count: 3},
    life: [0.5, 1],
    size: [0.3, 0.6],
    grow: 2.2,
    area: [0.15, 0.05, 0.15],
    velocity: [0, 0.6, 0],
    spread: [0.5, 0.3, 0.5],
    opacity: 0.3,
    fade: [0.1, 0.7],
    tint: '#e6d6a8',
  },
  // the drops a hoof or an arrow throws out of the water
  splash: {
    burst: {count: 16},
    life: [0.35, 0.8],
    size: [0.05, 0.17],
    area: [0.16, 0.02, 0.16],
    velocity: [0, 2.7, 0],
    spread: [1.5, 1.3, 1.5],
    gravity: -9.8,
    fade: [0, 0.5],
    opacity: 0.85,
    tint: '#e4fbff',
  },
  // what flies off a target or a stone an arrow meets
  sparks: {
    burst: {count: 26},
    life: [0.4, 1.1],
    size: [0.1, 0.34],
    grow: 0.2,
    velocity: [0, 1.6, 0],
    spread: [3.4, 3, 3.4],
    gravity: -3,
    spin: 6,
    fade: [0, 0.4],
    tint: '#ffe38a',
  },
};

/** The small things in the air: seeds that always drift, and bursts of turf, dust and sparks where something strikes. */
export class Motes extends Group {
  readonly #seeds;
  readonly #emitters: Record<keyof typeof BURSTS, {emitter: ParticleEmitter; origin: Object3D; texture: Texture}>;

  constructor(air: Atmosphere) {
    super();
    this.#seeds = driftingSeeds(air);
    this.add(this.#seeds);
    const emitter = (name: keyof typeof BURSTS, texture: Texture) => {
      const origin = new Object3D();
      const made = new ParticleEmitter(DEFS[name], {texture, origin, name, capacity: capacityOf(DEFS[name]) * BURSTS[name]});
      this.add(made);
      return {emitter: made, origin, texture};
    };
    this.#emitters = {
      turf: emitter('turf', blade()),
      dust: emitter('dust', puff()),
      sparks: emitter('sparks', spark()),
      splash: emitter('splash', puff()),
    };
  }

  burst(name: keyof typeof BURSTS, at: Vector3): void {
    const {emitter, origin} = this.#emitters[name];
    origin.position.copy(at);
    origin.updateMatrixWorld();
    emitter.fire();
    // born where it struck, before the next burst moves the origin on
    emitter.step(0.0001);
  }

  update(delta: number, camera: Camera): void {
    for (const {emitter} of Object.values(this.#emitters)) emitter.step(Math.min(delta, 0.1), camera);
  }

  override dispose(): void {
    this.#seeds.geometry.dispose();
    this.#seeds.material.dispose();
    for (const {emitter, texture} of Object.values(this.#emitters)) {
      emitter.dispose();
      texture.dispose();
    }
    this.removeFromParent();
  }
}
