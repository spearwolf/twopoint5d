import {normalWorld, positionWorld, sin, texture, uniform, uv, vec3, vec4} from 'three/tsl';
import {
  BoxGeometry,
  type BufferGeometry,
  CylinderGeometry,
  InstancedMesh,
  Matrix4,
  MeshBasicNodeMaterial,
  Quaternion,
  type Scene,
  type Texture,
  Vector3,
} from 'three/webgpu';
import {SeededRandom} from '../utils/seededRandom';
import type {CityLight} from './CityLight';
import {CANALS, inside, keepOffWalls, LIFT} from './plan';
import type {N, TimeSweep} from './TimeSweep';

interface Thing {
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  spin: number;
  /** Lies on its side, as a barrel that is half full. */
  readonly tipped: number;
  readonly size: number;
}

/** What drifts in one age: how many, how it is built and painted, how deep it lies. */
interface Sort {
  readonly age: number;
  readonly count: number;
  readonly geometry: BufferGeometry;
  readonly art: Texture;
  /** How far it is pushed under, in metres. */
  readonly sunk: number;
  readonly tipped: boolean;
  readonly radius: number;
}

const AXIS = new Vector3(0, 1, 0);

/**
 * Barrels, crates and buoys on the water. Each asks `Water#height()` at three places for the plane it lies in: the same
 * waves that are drawn carry it, and nothing here knows how they are made.
 */
export class Flotsam {
  /** The place of each thing that lies in the water, for the rings around it. */
  readonly things: Thing[] = [];
  readonly #sorts: {readonly sort: Sort; readonly mesh: InstancedMesh; readonly things: Thing[]}[] = [];
  readonly #seconds = uniform(0);
  readonly #matrix = new Matrix4();
  readonly #turn = new Quaternion();
  readonly #lean = new Quaternion();
  readonly #up = new Vector3();
  readonly #place = new Vector3();
  readonly #size = new Vector3();

  constructor(scene: Scene, art: {barrel: Texture; walls: readonly Texture[]}, sweep: TimeSweep, light: CityLight) {
    const random = new SeededRandom(77);
    const crate = onCell(new BoxGeometry(1.1, 0.8, 0.9), 2, 3);
    const planter = onCell(new BoxGeometry(2.6, 0.35, 2.6), 2, 2);
    const sorts: Sort[] = [
      {age: 0, count: 34, geometry: crate, art: art.walls[0]!, sunk: 0.1, tipped: true, radius: 0.8},
      {
        age: 1,
        count: 84,
        geometry: new CylinderGeometry(0.42, 0.42, 1.2, 14, 1),
        art: art.barrel,
        sunk: 0.12,
        tipped: true,
        radius: 0.7,
      },
      {age: 2, count: 12, geometry: planter, art: art.walls[2]!, sunk: 0.02, tipped: false, radius: 1.8},
    ];
    for (const sort of sorts) {
      const things = Array.from({length: sort.count}, () => {
        let [x, z] = [0, 0];
        do {
          const canal = CANALS[Math.floor(random.next() * CANALS.length)]!;
          [x, z] = keepOffWalls(random.range(canal.x0, canal.x1), random.range(canal.z0, canal.z1), sort.radius);
        } while (inside(LIFT, x, z, -2) || x > 22);
        return {
          x,
          z,
          vx: 0,
          vz: 0,
          yaw: random.range(0, 6),
          spin: random.range(-0.1, 0.1),
          tipped: sort.tipped ? random.range(0.5, 1.7) : 0,
          size: random.range(0.85, 1.15),
        };
      });
      const material = new MeshBasicNodeMaterial();
      const ages: N = sweep.weights(positionWorld).toVar();
      const paint: N = (texture(sort.art, uv()) as N).rgb;
      material.colorNode = vec4(light.shade({albedo: paint, normal: normalWorld, neon: vec3(0.25, 0.2, 0.5), ages}), 1);
      // the slime on a barrel glows
      const slime = paint.g.sub(paint.r.max(paint.b)).max(0);
      const pulse = sin((this.#seconds as N).mul(1.4))
        .mul(0.2)
        .add(0.8);
      (material as {emissiveNode?: N}).emissiveNode = paint
        .mul(slime.mul(2).min(1))
        .mul(sort.age === 1 ? 0.7 : 0)
        .mul(pulse)
        .add(light.seam());
      const mesh = new InstancedMesh(sort.geometry, material, sort.count);
      mesh.frustumCulled = false;
      scene.add(mesh);
      this.#sorts.push({sort, mesh, things});
    }
  }

  /** Pushes what lies in the way of a hull. */
  shove(x: number, z: number, vx: number, vz: number): void {
    for (const {things, sort} of this.#sorts) {
      for (const thing of things) {
        const [dx, dz] = [thing.x - x, thing.z - z];
        const room = sort.radius + 1.7;
        const away = Math.hypot(dx, dz);
        if (away >= room || away < 0.01) continue;
        thing.x += (dx / away) * (room - away);
        thing.z += (dz / away) * (room - away);
        thing.vx = vx * 0.55 + (dx / away) * 1.6;
        thing.vz = vz * 0.55 + (dz / away) * 1.6;
        thing.spin = (vx * dz - vz * dx) * 0.12;
      }
    }
  }

  update(sweep: TimeSweep, heightAt: (x: number, z: number) => number, seconds: number, now: number): void {
    this.#seconds.value = now;
    this.things.length = 0;
    for (const {sort, mesh, things} of this.#sorts) {
      const share = sweep.is === sort.age ? sweep.progress * 3 : sweep.was === sort.age ? 1 - sweep.progress * 3 : 0;
      const there = Math.min(1, Math.max(0, share));
      mesh.visible = there > 0;
      if (!mesh.visible) continue;
      things.forEach((thing, i) => {
        const drag = Math.exp(-0.8 * seconds);
        thing.vx *= drag;
        thing.vz *= drag;
        thing.spin *= drag;
        [thing.x, thing.z] = keepOffWalls(thing.x + thing.vx * seconds, thing.z + thing.vz * seconds, sort.radius);
        thing.yaw += (thing.spin + 0.03) * seconds;
        const {x, z} = thing;
        const reach = 0.7;
        const y = heightAt(x, z);
        this.#up.set((y - heightAt(x + reach, z)) / reach, 1, (y - heightAt(x, z + reach)) / reach).normalize();
        this.#lean.setFromUnitVectors(AXIS, this.#up);
        this.#turn.setFromAxisAngle(AXIS, thing.yaw);
        this.#lean.multiply(this.#turn);
        if (thing.tipped > 0)
          this.#lean.multiply(this.#turn.setFromAxisAngle(this.#up.set(0, 0, 1), thing.tipped + Math.sin(now * 0.9 + i) * 0.12));
        this.#place.set(x, y - sort.sunk, z);
        mesh.setMatrixAt(i, this.#matrix.compose(this.#place, this.#lean, this.#size.setScalar(thing.size * there)));
        this.things.push(thing);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const {mesh, sort} of this.#sorts) {
      mesh.removeFromParent();
      mesh.dispose();
      sort.geometry.dispose();
      (mesh.material as MeshBasicNodeMaterial).dispose();
    }
  }
}

/** Lays one cell of the painted sheets onto every face of a box. */
function onCell(geometry: BufferGeometry, column: number, row: number): BufferGeometry {
  const uvs = geometry.getAttribute('uv');
  for (let i = 0; i < uvs.count; i++)
    uvs.setXY(i, (column + 0.02 + uvs.getX(i) * 0.96) / 4, (3 - row + 0.02 + uvs.getY(i) * 0.96) / 4);
  return geometry;
}
