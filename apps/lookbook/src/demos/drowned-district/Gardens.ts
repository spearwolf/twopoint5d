import type {Wind} from '@spearwolf/twopoint5d';
import {
  attribute,
  mix,
  mx_noise_float,
  normalWorld,
  positionLocal,
  positionWorld,
  sin,
  smoothstep,
  texture,
  uniform,
  uv,
  vec3,
  vec4,
} from 'three/tsl';
import {DoubleSide, Mesh, MeshBasicNodeMaterial, type Scene, type Texture, Vector3} from 'three/webgpu';
import {SeededRandom} from '../utils/seededRandom';
import type {CityLight} from './CityLight';
import {type InAges, Kit, type Patch} from './Kit';
import {BED, BRIDGES, bedAt, FLOOR, TOWERS} from './plan';
import type {N, TimeSweep} from './TimeSweep';

const SOLAR: InAges = [0, 0, 1];
/** dry roots of the same plants hang there while the city is dead */
const LATER: InAges = [0, 0.55, 1];

const HANGING = [0, 1, 2, 3];
const STANDING = [4, 5, 6, 7];
/** one plant of the sheet, four in a row, two rows */
const plant = (index: number): Patch => [(index % 4) / 4 + 0.003, index < 4 ? 0.503 : 0.008, 0.244, index < 4 ? 0.49 : 0.485];

const at = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** The sails of solar glass: three corners each, high between the towers. */
const SAILS: readonly (readonly [Vector3, Vector3, Vector3])[] = [
  [at(-9, 17, -2), at(8.5, 13, -12), at(-9, 27, -20)],
  [at(9, 20, -24), at(-8, 15, -34), at(9, 29, -8)],
  [at(-9, 15, -52), at(7, 19, -66), at(-9, 25, -70)],
  [at(9, 16, -92), at(-8, 21, -84), at(9, 27, -108)],
  [at(-9, 19, 34), at(6, 23, 22), at(-9, 30, 14)],
  [at(48, 13, -38), at(28, 10, -46), at(48, 23, -58)],
  [at(30, 12, -74), at(46, 9, -64), at(34, 21, -82)],
  [at(-54, 14, -20), at(-41, 18, -32), at(-54, 24, -40)],
  [at(-36, 14, -70), at(-52, 19, -78), at(-36, 25, -90)],
  [at(-54, 15, 12), at(-41, 12, 2), at(-54, 24, -6)],
];

/** What the last age has made of the ruins: hanging gardens on every ledge, and sails of solar glass between them. */
export class Gardens {
  readonly plants: Mesh;
  readonly sails: Mesh;
  readonly #flutter = uniform(0);

  constructor(scene: Scene, art: {plants: Texture; sail: Texture}, sweep: TimeSweep, light: CityLight, wind: Wind) {
    const random = new SeededRandom(2740);
    const none = {neonAt() {}, goneAt: () => -1};
    const green = new Kit(none);
    this.#dress(green, random);
    const glass = new Kit(none);
    // the painting is a triangle in the lower left half of its square
    for (const [a, b, c] of SAILS) {
      const middle = at(0, 0, 0).add(a).add(b).add(c).divideScalar(3);
      // a taut sail curves in a little between its corners: cut into rows that sag to the middle
      const rows = 6;
      const on = (u: number, v: number) => {
        const p = a
          .clone()
          .multiplyScalar(1 - u - v)
          .addScaledVector(b, u)
          .addScaledVector(c, v);
        return p.addScaledVector(at(0, -1, 0), 27 * u * v * (1 - u - v) * 1.4);
      };
      glass.piece(middle, SOLAR, true);
      for (let i = 0; i < rows; i++) {
        for (let j = 0; j < rows - i; j++) {
          const [u, v, s] = [i / rows, j / rows, 1 / rows];
          const last = i + j === rows - 1;
          // the row ends in a triangle: a quad with two corners in one
          glass.quad(on(u, v), on(u + s, v), last ? on(u, v + s) : on(u + s, v + s), on(u, v + s), [u, v, s, s]);
        }
      }
    }

    const centre: N = attribute('centre', 'vec3');
    const there: N = sweep.presence((attribute('ages', 'vec4') as N).xyz, centre);

    const leaves = new MeshBasicNodeMaterial({side: DoubleSide});
    // a plant is held where it grows, in the middle of its piece, and the wind has the more of it the farther it hangs from there
    const free: N = (positionLocal as N).y.sub(centre.y).abs().div(6).min(1.4);
    const gust = wind.gustNode(centre.xz as never) as N;
    const own = sin((this.#flutter as N).add(centre.dot(vec3(1.7, 0.9, 2.3)))).mul(0.18);
    const swing = free.mul(gust.mul(0.9).add(own)).mul(0.8);
    leaves.positionNode = centre
      .add((positionLocal as N).sub(centre).mul(there))
      .add(vec3((wind.directionNode as N).x.mul(swing), 0, (wind.directionNode as N).y.mul(swing)));
    const picture: N = texture(art.plants, uv());
    const ages: N = sweep.weights(positionWorld).toVar();
    const dry = mix(vec3(0.16, 0.14, 0.07), vec3(0.42, 0.38, 0.2), picture.g as N);
    const paint: N = mix(picture.rgb, dry, ages.y.add(ages.x));
    // the painted plants end in a straight cut at the top: it is torn, so that they grow out of the wall
    const up: N = (uv() as N).y;
    const cut = smoothstep(0.86, 0.995, up).mul(
      mx_noise_float((positionWorld as N).mul(2.6))
        .mul(0.5)
        .add(0.62),
    );
    leaves.maskNode = picture.a.sub(cut).greaterThan(0.5);
    // a leaf lets the sun through: it is lit from both sides, and more softly than a wall
    const normal: N = (normalWorld as N)
      .mul(0.35)
      .add(vec3(0, 0.8, -0.35))
      .normalize();
    leaves.colorNode = vec4(light.shade({albedo: paint.mul(1.3), normal, ages, wet: false, rim: false}), 1);
    (leaves as {emissiveNode?: N}).emissiveNode = light.seam();
    this.plants = new Mesh(green.build(), leaves);

    const panes = new MeshBasicNodeMaterial({side: DoubleSide, transparent: true, depthWrite: false});
    const stained: N = (texture(art.sail, uv()) as N).rgb.toVar();
    const lead = smoothstep(0.1, 0.28, stained.r.max(stained.g));
    const billow: N = sin((this.#flutter as N).mul(0.7).add((positionLocal as N).x.mul(0.5)))
      .mul(0.12)
      .mul(gust.add(0.4));
    panes.positionNode = centre.add((positionLocal as N).sub(centre).mul(there)).add(vec3(0, billow, 0));
    // the sun stands behind most of them: glass that glows
    const through = stained.mul(mix(0.35, 1.55, lead));
    panes.colorNode = vec4(through, lead.mul(-0.14).add(1));
    (panes as {emissiveNode?: N}).emissiveNode = stained.mul(lead).mul(0.22);
    this.sails = new Mesh(glass.build(), panes);
    this.sails.renderOrder = 60;

    for (const mesh of [this.plants, this.sails]) {
      mesh.frustumCulled = false;
      scene.add(mesh);
    }
  }

  update(sweep: TimeSweep, seconds: number): void {
    this.#flutter.value = seconds * 1.6;
    this.plants.visible = sweep.is !== 0 || sweep.travels;
    this.sails.visible = sweep.is === 2 || (sweep.was === 2 && sweep.travels);
  }

  dispose(): void {
    for (const mesh of [this.plants, this.sails]) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      (mesh.material as MeshBasicNodeMaterial).dispose();
    }
  }

  #dress(kit: Kit, random: SeededRandom): void {
    const hang = (x: number, y: number, z: number, side: Vector3, out: Vector3, ages: InAges, scale = 1) => {
      const [width, height] = [random.range(2.6, 4.6) * scale, Math.min(random.range(3.4, 8.5) * scale, y + 0.2)];
      const top = at(x, y, z).addScaledVector(out, random.range(0.55, 0.85));
      // turned a little out of the wall, so that none lies flat on it
      const along = side
        .clone()
        .applyAxisAngle(at(0, 1, 0), random.range(-0.35, 0.35))
        .multiplyScalar(width / 2);
      kit.piece(top, ages, true).open(1);
      const foot = top.clone().setY(y - height);
      kit.quad(
        foot.clone().sub(along),
        foot.clone().add(along),
        top.clone().add(along),
        top.clone().sub(along),
        plant(HANGING[Math.floor(random.next() * 4)]!),
        random.next() < 0.5,
      );
    };
    const stand = (x: number, y: number, z: number, height: number, art = STANDING[Math.floor(random.next() * 4)]!) => {
      kit.piece(at(x, y, z), SOLAR, true).open(1);
      const turn = random.range(0, Math.PI);
      // two pictures that cross
      for (const angle of [turn, turn + Math.PI / 2]) {
        const along = at(Math.cos(angle), 0, Math.sin(angle)).multiplyScalar(height * 0.36);
        const foot = at(x, y - 0.1, z);
        kit.quad(
          foot.clone().sub(along),
          foot.clone().add(along),
          foot
            .clone()
            .add(along)
            .setY(y + height),
          foot
            .clone()
            .sub(along)
            .setY(y + height),
          plant(art),
        );
      }
    };

    for (const {x0, x1, z0, z1, floors, left, setback} of TOWERS) {
      const height = floors * FLOOR * left;
      const walls = [
        {from: at(x0, 0, z1), side: at(1, 0, 0), out: at(0, 0, 1), long: x1 - x0},
        {from: at(x1, 0, z1), side: at(0, 0, -1), out: at(1, 0, 0), long: z1 - z0},
        {from: at(x1, 0, z0), side: at(-1, 0, 0), out: at(0, 0, -1), long: x1 - x0},
        {from: at(x0, 0, z0), side: at(0, 0, 1), out: at(-1, 0, 0), long: z1 - z0},
      ];
      for (const {from, side, out, long} of walls) {
        const count = Math.round((long * height) / 62);
        for (let i = 0; i < count; i++) {
          const foot = from.clone().addScaledVector(side, random.range(1.5, long - 1.5));
          const storey = 2 + Math.floor(random.next() * Math.max(1, height / FLOOR - 2));
          const inset = setback !== undefined && storey >= setback.floor ? setback.inset : 0;
          foot.addScaledVector(out, -inset);
          hang(foot.x, BED + storey * FLOOR + 0.6, foot.z, side, out, random.next() < 0.45 ? LATER : SOLAR);
        }
      }
      // the terrace where the tower stands back
      if (setback !== undefined && setback.floor < floors * left) {
        const y = BED + setback.floor * FLOOR + 0.3;
        for (let x = x0 + 1; x < x1; x += random.range(1.8, 3.2)) {
          stand(x, y, z1 - 1.2, random.range(2.4, 4.6));
          stand(x, y, z0 + 1.2, random.range(2.4, 4.6));
        }
        for (let z = z0 + 1; z < z1; z += random.range(1.8, 3.2)) {
          stand(x1 - 1.2, y, z, random.range(2.4, 4.6));
          stand(x0 + 1.2, y, z, random.range(2.4, 4.6));
        }
      }
    }
    for (const {x0, x1, y, z} of BRIDGES) {
      for (let x = x0 + 1; x < x1; x += random.range(1.6, 3)) {
        hang(x, y + 0.2, z, at(1, 0, 0), at(0, 0, random.next() < 0.5 ? 0.9 : -0.9).multiplyScalar(2), SOLAR, 0.7);
        if (random.next() < 0.6) stand(x, y, z, random.range(1.4, 2.6));
      }
    }
    // the beach: palms and shrubs where the square is highest, reeds along its shore
    for (let i = 0; i < 70; i++) {
      const [x, z] = [random.range(33, 47.5), random.range(-70, -36)];
      const y = bedAt(x, z);
      if (y < 0.25) continue;
      stand(
        x,
        y,
        z,
        y > 0.8 ? random.range(2.6, 5.2) : random.range(1.7, 3),
        y > 0.8 ? STANDING[Math.floor(random.next() * 3)]! : 7,
      );
    }
  }
}
