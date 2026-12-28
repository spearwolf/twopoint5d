import {attribute, color, float, smoothstep, vec4} from 'three/tsl';
import {BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Mesh, MeshBasicNodeMaterial, Vector3} from 'three/webgpu';
import {MAGENTA} from './daylight';

const POINTS = 90;
const SIDES = 2;

/** The two ribbons the wingtips draw into the air, turned to the eye. */
export class Trails extends Mesh<BufferGeometry, MeshBasicNodeMaterial> {
  readonly #way = Array.from({length: SIDES}, () => Array.from({length: POINTS}, () => new Vector3()));
  readonly #corners = new BufferAttribute(new Float32Array(POINTS * SIDES * 2 * 3), 3).setUsage(DynamicDrawUsage);
  readonly #along = new Vector3();
  readonly #side = new Vector3();
  #since = 0;

  constructor() {
    const geometry = new BufferGeometry();
    const age = new Float32Array(POINTS * SIDES * 2);
    const index: number[] = [];
    for (let s = 0; s < SIDES; s++) {
      for (let i = 0; i < POINTS; i++) {
        const at = (s * POINTS + i) * 2;
        age[at] = age[at + 1] = i / (POINTS - 1);
        if (i > 0) index.push(at - 2, at - 1, at, at - 1, at + 1, at);
      }
    }
    const material = new MeshBasicNodeMaterial({transparent: true, depthWrite: false, side: DoubleSide, fog: false});
    const old = float(attribute('age', 'float') as never);
    material.colorNode = vec4(color(MAGENTA).mul(1.25), smoothstep(1, 0.15, old).mul(0.9)) as never;
    super(geometry, material);
    geometry.setAttribute('position', this.#corners);
    geometry.setAttribute('age', new BufferAttribute(age, 1));
    geometry.setIndex(index);
    this.frustumCulled = false;
  }

  /** Lets both ribbons begin at the tips anew. */
  begin(tips: readonly Vector3[]): void {
    this.#way.forEach((way, s) => {
      for (const point of way) point.copy(tips[s]!);
    });
  }

  update(seconds: number, tips: readonly Vector3[], eye: Vector3): void {
    this.#since += seconds;
    // a point every 60th of a second whatever the screen shows, so the ribbon is as long at 144 frames
    const next = this.#since >= 1 / 60;
    if (next) this.#since %= 1 / 60;
    this.#way.forEach((way, s) => {
      if (next) way.unshift(way.pop()!);
      way[0]!.copy(tips[s]!);
      for (let i = 0; i < POINTS; i++) {
        const point = way[i]!;
        this.#along.subVectors(way[Math.max(0, i - 1)]!, way[Math.min(POINTS - 1, i + 1)]!);
        this.#side.subVectors(eye, point).cross(this.#along).normalize();
        const half = 0.04 * (1 - i / POINTS) + 0.01;
        const at = (s * POINTS + i) * 2;
        this.#corners.setXYZ(at, point.x + this.#side.x * half, point.y + this.#side.y * half, point.z + this.#side.z * half);
        this.#corners.setXYZ(at + 1, point.x - this.#side.x * half, point.y - this.#side.y * half, point.z - this.#side.z * half);
      }
    });
    this.#corners.needsUpdate = true;
  }

  override dispose(): void {
    this.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
