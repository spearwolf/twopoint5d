import type {GroundPress, GroundTracks} from '@spearwolf/twopoint5d';
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {Euler, Group, type InstancedMesh, Matrix4, Mesh, Quaternion, Vector3} from 'three/webgpu';
import type {FloorAt} from './Bike';
import type {GroundName, PrintName} from './grounds';
import {type Foot, Hunter, type Obstacle, type Prey} from './Hunter';
import type {Paint} from './paint';

/** the length of the two pieces of a leg, in metres */
const [UPPER, LOWER] = [1.45, 1.85];
const HIPS = ['hip_front_left', 'hip_front_right', 'hip_rear_left', 'hip_rear_right'] as const;

const UP = new Vector3(0, 1, 0);

/** The hunters: each stands on four presses, and every foot that comes down leaves a claw of its own in the ground. */
export class Pack {
  readonly figure = new Group();
  readonly hunters: readonly Hunter[];
  /** how many went down so far */
  downed = 0;
  onThrown: ((hunter: Hunter) => void) | undefined;
  onStep: ((x: number, z: number) => void) | undefined;
  readonly #tracks: GroundTracks<PrintName>;
  readonly #presses = new Map<Foot, GroundPress>();
  readonly #hips: readonly Vector3[];
  readonly #meshes: Record<'body' | 'upper' | 'lower', {body: InstancedMesh; ink: InstancedMesh}>;

  readonly #matrix = new Matrix4();
  readonly #turn = new Quaternion();
  readonly #euler = new Euler(0, 0, 0, 'YXZ');
  readonly #at = new Vector3();
  readonly #hip = new Vector3();
  readonly #knee = new Vector3();
  readonly #foot = new Vector3();
  readonly #out = new Vector3();
  readonly #size = new Vector3(1, 1, 1);
  readonly #x = new Vector3();
  readonly #y = new Vector3();
  readonly #z = new Vector3();

  constructor(count: number, world: GLTF, paint: Paint, tracks: GroundTracks<PrintName>) {
    this.#tracks = tracks;
    this.hunters = Array.from({length: count}, (_, i) => new Hunter(i, (i % 2 === 0 ? 1 : -1) * (5 + 2 * i), 16 + 4 * i));
    for (const {feet} of this.hunters) {
      for (const foot of feet) this.#presses.set(foot, tracks.press({radius: 0.42, push: 0.9, crush: 0.6}));
    }
    const part = (name: string, copies: number) => {
      const mesh = world.scene.getObjectByName(name);
      if (!(mesh instanceof Mesh)) throw new Error(`ash-drift: world.glb has no mesh named ${JSON.stringify(name)}`);
      const many = paint.dressMany(mesh, copies);
      this.figure.add(many.body, many.ink);
      return many;
    };
    this.#meshes = {body: part('drone', count), upper: part('leg_upper', count * 4), lower: part('leg_lower', count * 4)};
    this.#hips = HIPS.map((name) => {
      const hip = world.scene.getObjectByName(name);
      if (hip === undefined) throw new Error(`ash-drift: world.glb has no joint named ${JSON.stringify(name)}`);
      return hip.position.clone();
    });
  }

  /** `eye` is where the camera stands: no hunter walks through it. */
  update(seconds: number, prey: Prey, eye: Obstacle, ground: GroundName, floorAt: FloorAt): void {
    const others = [...this.hunters, eye];
    this.hunters.forEach((hunter, i) => {
      hunter.update(
        seconds,
        prey,
        others,
        (foot) => this.#stepped(hunter, foot, ground, floorAt),
        () => {
          this.downed++;
          this.onThrown?.(hunter);
        },
      );
      this.#pose(hunter, i, floorAt);
    });
    for (const {body} of Object.values(this.#meshes)) body.instanceMatrix.needsUpdate = true;
  }

  #stepped(hunter: Hunter, {x, z, ahead}: Foot, ground: GroundName, floorAt: FloorAt): void {
    if (floorAt(x, z) > 0) return;
    this.#tracks.leave(`${ground}-claw`, {x, z, yaw: hunter.yaw, scale: ahead > 0 ? 1 : 0.85});
    this.onStep?.(x, z);
  }

  #pose(hunter: Hunter, i: number, floorAt: FloorAt): void {
    const {x, y, z, yaw, roll, vx, vz, feet, running} = hunter;
    const ahead = vx * Math.sin(yaw) + vz * Math.cos(yaw);
    this.#euler.set(running ? 0.05 + ahead * 0.006 : 0, yaw, roll);
    this.#turn.setFromEuler(this.#euler);
    this.#at.set(x, y + floorAt(x, z), z);
    this.#matrix.compose(this.#at, this.#turn, this.#size);
    this.#meshes.body.body.setMatrixAt(i, this.#matrix);

    feet.forEach((foot, k) => {
      // a foot in the air presses on nothing
      const press = this.#presses.get(foot)!;
      const stands = foot.swing === 1;
      press.x = foot.x;
      press.z = foot.z;
      press.push = stands ? 0.9 : 0;
      press.crush = stands ? 0.6 : 0;

      const hip = this.#hip.copy(this.#hips[k]!).applyQuaternion(this.#turn).add(this.#at);
      const end = this.#foot.set(foot.x, foot.y + floorAt(foot.x, foot.z), foot.z);
      this.#bend(hip, end);
      this.#set(this.#meshes.upper.body, i * 4 + k, hip, this.#knee, UPPER);
      this.#set(this.#meshes.lower.body, i * 4 + k, this.#knee, end, LOWER);
    });
  }

  /** The knee of a leg from `hip` to `end`: it stands up and out, as the legs of a spider do. */
  #bend(hip: Vector3, end: Vector3): void {
    const way = this.#z.subVectors(end, hip);
    const long = Math.max(way.length(), 1e-3);
    const reach = Math.min(long, (UPPER + LOWER) * 0.998);
    way.divideScalar(long);
    const share = (UPPER * UPPER + reach * reach - LOWER * LOWER) / (2 * UPPER * reach);
    const cos = Math.min(1, Math.max(-1, share));
    const out = this.#out
      .set(end.x - this.#at.x, 0, end.z - this.#at.z)
      .normalize()
      .multiplyScalar(0.55)
      .add(UP);
    out.addScaledVector(way, -out.dot(way)).normalize();
    this.#knee
      .copy(hip)
      .addScaledVector(way, UPPER * cos)
      .addScaledVector(out, UPPER * Math.sqrt(1 - cos * cos));
  }

  /** Lays a piece, one unit long along its +z, from `from` to `to`; where a leg is overstretched the piece grows with it. */
  #set(mesh: InstancedMesh, i: number, from: Vector3, to: Vector3, thick: number): void {
    const z = this.#z.subVectors(to, from);
    const long = Math.max(z.length(), 1e-3);
    z.divideScalar(long);
    const x = this.#x.crossVectors(UP, z).normalize();
    const y = this.#y.crossVectors(z, x);
    this.#matrix.makeBasis(x.multiplyScalar(thick), y.multiplyScalar(thick), z.multiplyScalar(long)).setPosition(from);
    mesh.setMatrixAt(i, this.#matrix);
  }

  dispose(): void {
    for (const press of this.#presses.values()) this.#tracks.freePress(press);
    for (const {body, ink} of Object.values(this.#meshes)) {
      body.dispose();
      ink.dispose();
    }
    this.figure.removeFromParent();
  }
}
