import type {Wind} from '@spearwolf/twopoint5d';
import {attribute, cameraPosition, float, mix, positionGeometry, positionWorld, sin, uniform, vec3} from 'three/tsl';
import {
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  MeshBasicNodeMaterial,
  PlaneGeometry,
  Vector3,
} from 'three/webgpu';
import {SeededRandom} from '../utils/seededRandom';
import type {Light, N} from './light';

/** the box around the camera the straws fly in, in metres */
const BOX = [34, 7, 34] as const;

/** Straw in the wind, up to the eaves: it flies as fast as the gusts travel, and a box of it goes along with the camera. */
export class Chaff {
  readonly mesh: Mesh<InstancedBufferGeometry, MeshBasicNodeMaterial>;
  /** how far the air has come, turned into a place by the box */
  readonly #drift = uniform(new Vector3());

  constructor(count: number, light: Light) {
    const dice = new SeededRandom(23);
    const straw = new PlaneGeometry(1, 1);
    const geometry = new InstancedBufferGeometry();
    geometry.index = straw.index;
    geometry.setAttribute('position', straw.getAttribute('position'));
    geometry.instanceCount = count;
    geometry.setAttribute(
      'seed',
      new InstancedBufferAttribute(
        Float32Array.from({length: count * 4}, () => dice.next()),
        4,
      ),
    );
    const material = new MeshBasicNodeMaterial({side: DoubleSide});
    const seed: N = attribute('seed', 'vec4');
    const box: N = vec3(...BOX);
    const eye: N = cameraPosition;
    const middle: N = vec3(eye.x, eye.y.add(1.6), eye.z);
    const at: N = seed.xyz.add(this.#drift.div(box)).sub(middle.div(box)).fract().sub(0.5).mul(box).add(middle);
    const turn: N = light.time.mul(seed.w.mul(5).add(2)).add(seed.x.mul(40));
    const [long, thin]: [N, N] = [seed.w.mul(0.09).add(0.045), float(0.006)];
    const p: N = positionGeometry;
    const along: N = vec3(turn.cos(), sin(turn.mul(0.7)).mul(0.6), turn.sin());
    const across: N = vec3(turn.sin().negate(), sin(turn.mul(1.3)), turn.cos());
    material.positionNode = at
      .add(along.mul(p.x).mul(long))
      .add(across.mul(p.y).mul(thin))
      .add(vec3(0, sin(turn).mul(0.12), 0));
    const straws: N = mix(light.shade, light.sunColor, seed.y.mul(0.6).add(0.25)).mul(vec3(0.78, 0.6, 0.3));
    material.colorNode = light.haze(mix(straws, vec3(0.1, 0.9, 1), light.sim), positionWorld);
    this.mesh = new Mesh(geometry, material);
    this.mesh.frustumCulled = false;
  }

  /** `gust` is the wind where the camera is. */
  update(wind: Wind, gust: number, seconds: number): void {
    const pace = (1.4 + 3.6 * wind.strength + 4.5 * gust) * seconds;
    const drift = this.#drift.value;
    drift.x = (drift.x + wind.x * pace) % BOX[0];
    drift.z = (drift.z + wind.z * pace) % BOX[2];
    drift.y = (drift.y + (0.35 * gust - 0.12) * seconds + BOX[1]) % BOX[1];
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
