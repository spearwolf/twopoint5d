import {dFdx, dFdy, positionWorld, texture, uv} from 'three/tsl';
import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Mesh,
  MeshBasicNodeMaterial,
  type Texture,
} from 'three/webgpu';
import {Cloth, type ClothOptions} from './Cloth';
import type {Light} from './Light';
import {type N, upright} from './print';
import type {Storm} from './Storm';

/**
 * A piece of cloth on a body, drawn: scarf, coat, the big banner. The air at each of its rows is
 * `gustAt()` — the very gust that bends the washing behind it.
 */
export class Wear extends Mesh<BufferGeometry, MeshBasicNodeMaterial> {
  readonly cloth: Cloth;
  readonly #storm: Storm;
  readonly #lift: number;
  readonly #whirl: number;
  #time = 0;

  /**
   * @param lift how much of the wind turns upwards under it: what is light rises over the shoulder
   * @param whirl how much the air behind the body throws it about
   */
  constructor(options: ClothOptions, map: Texture, storm: Storm, light: Light, {lift = 0.12, whirl = 1} = {}) {
    const cloth = new Cloth(options);
    // a cloth of one column is a ribbon: laid across the rope, its picture running along it
    const isRibbon = cloth.columns === 1;
    const {rows} = cloth;
    const columns = isRibbon ? 2 : cloth.columns;
    const drawn = isRibbon ? new Float32Array(rows * 2 * 3) : cloth.points;
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(drawn, 3).setUsage(DynamicDrawUsage));
    const places: number[] = [];
    const corners: number[] = [];
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const across = column / (columns - 1);
        const down = row / (rows - 1);
        places.push(...(isRibbon ? [down, 1 - across] : [across, 1 - down]));
        if (row === rows - 1 || column === columns - 1) continue;
        const at = row * columns + column;
        corners.push(at, at + columns, at + 1, at + 1, at + columns, at + columns + 1);
      }
    }
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array(places), 2));
    geometry.setIndex(corners);

    const material = new MeshBasicNodeMaterial({transparent: true, side: DoubleSide});
    const painted: N = texture(map, upright(uv().x, uv().y));
    // a fold that turns away from the eye falls into shade, in one hard step as with ink
    const slope: N = dFdx(positionWorld).cross(dFdy(positionWorld)).normalize().z.abs();
    material.colorNode = light.lit(painted.rgb.mul(slope.smoothstep(0.5, 0.56).mul(0.5).add(0.5)));
    material.opacityNode = painted.a;
    material.alphaTest = 0.3;
    super(geometry, material);
    this.frustumCulled = false;
    this.cloth = cloth;
    this.#storm = storm;
    this.#lift = lift;
    this.#whirl = whirl;
  }

  update(seconds: number): void {
    const {strength, wind} = this.#storm;
    this.#time += seconds * (3 + 9 * strength);
    const time = this.#time;
    this.cloth.update(seconds, (x, z, air) => {
      const speed = strength * (3.2 + 15 * this.#storm.gustAt(x, z));
      // the air behind a body whirls: up and down, to and fro, faster than the gust itself
      const whirl = this.#whirl * (Math.sin(time * 1.7 - x * 3.1) + 0.6 * Math.sin(time * 2.9 + x * 5.3));
      air.x = wind.x * speed * (1 + 0.12 * whirl);
      air.y = speed * (this.#lift + 0.34 * whirl) + 0.2 * whirl;
      air.z = wind.z * speed * 0.12 + 0.35 * Math.cos(time * 2.1 - x * 4);
    });
    const position = this.geometry.getAttribute('position');
    if (this.cloth.columns === 1) this.#lay(position.array as Float32Array);
    position.needsUpdate = true;
  }

  /** Lays the ribbon across its rope, its face to the camera, narrower where it turns. */
  #lay(drawn: Float32Array): void {
    const {points, rows, width} = this.cloth;
    for (let row = 0; row < rows; row++) {
      const at = row * 3;
      const from = Math.max(0, row - 1) * 3;
      const to = Math.min(rows - 1, row + 1) * 3;
      const x = (points[to] ?? 0) - (points[from] ?? 0);
      const y = (points[to + 1] ?? 0) - (points[from + 1] ?? 0);
      const length = Math.hypot(x, y) || 1;
      const t = row / (rows - 1);
      const turned = 0.8 + 0.2 * Math.cos(this.#time * 1.3 - row * 0.7);
      const half = ((width[0] + (width[1] - width[0]) * Math.min(1, t * 3)) * turned) / 2;
      for (const side of [0, 1]) {
        const out = (row * 2 + side) * 3;
        const way = side === 0 ? half : -half;
        drawn[out] = (points[at] ?? 0) - (y / length) * way;
        drawn[out + 1] = (points[at + 1] ?? 0) + (x / length) * way;
        drawn[out + 2] = points[at + 2] ?? 0;
      }
    }
  }

  override dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.removeFromParent();
  }
}
