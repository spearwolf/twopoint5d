import {smoothstep, texture, uniform, uv, vec3} from 'three/tsl';
import {
  Group,
  MathUtils,
  type Mesh,
  type MeshStandardMaterial,
  type MeshToonNodeMaterial,
  Object3D,
  SpotLight,
} from 'three/webgpu';
import {type Drive, TOP_SPEED} from './Drive';
import {type Look, type N, poisonOf} from './look';

/** the radius of the tyres in front and behind */
const RADIUS = {f: 0.49, r: 0.54};

/** the nodes of `car.glb` */
export type CarParts = Record<'body' | `wheel_${'f' | 'r'}${'l' | 'r'}`, Object3D>;

/** The car as one sees it: the body leans into what {@link Drive} does, the wheels turn and steer, the lamps burn. */
export class Car {
  readonly root = new Group();
  /** where the dust rises: behind the rear wheels */
  readonly tail = new Object3D();
  readonly beam = new SpotLight('#ffe2b0', 9, 85, 0.42, 0.75, 0.6);

  readonly #body = new Group();
  readonly #material: MeshToonNodeMaterial;
  readonly #wheels: {pivot: Group; wheel: Object3D; radius: number; steers: boolean}[] = [];
  readonly #brake = uniform(0.6);
  readonly #lean = {pitch: 0, roll: 0, lift: 0, lifting: 0};

  constructor({body: hull, ...parts}: CarParts, look: Look) {
    const body = hull as Mesh;
    const map = (body.material as MeshStandardMaterial).map!;
    const texel: N = texture(map, uv());
    // the tail lamps are the only red without orange in it, the stripe the only green
    const red = smoothstep(0.22, 0.42, texel.r.sub(texel.g)).mul(smoothstep(-0.06, 0.0, texel.b.sub(texel.g)));
    const glow = vec3(3.2, 0.16, 0.05)
      .mul(red)
      .mul(this.#brake)
      .add(texel.rgb.mul(poisonOf(texel)).mul(0.42));
    this.#material = look.toon({map, glow});
    this.#body.add(this.#dress(body));
    this.root.add(this.#body, this.tail);
    for (const name of ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'] as const) {
      const wheel = this.#dress(parts[name] as Mesh);
      const front = name[6] === 'f';
      const radius = front ? RADIUS.f : RADIUS.r;
      const pivot = new Group();
      pivot.position.set(wheel.position.x, radius, wheel.position.z);
      wheel.position.set(0, 0, 0);
      wheel.rotation.order = 'YXZ';
      pivot.add(wheel);
      this.root.add(pivot);
      this.#wheels.push({pivot, wheel, radius, steers: front});
    }
    this.tail.position.set(0, 0.5, -1.9);
    this.beam.position.set(0, 0.95, 2.2);
    this.beam.target.position.set(0, -0.9, 30);
    this.root.add(this.beam, this.beam.target);
  }

  #dress(part: Mesh): Mesh {
    const mesh = part.clone();
    mesh.material = this.#material;
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }

  update(drive: Drive, delta: number, time: number, braking: boolean, rough: number): void {
    const {root} = this;
    root.position.set(drive.x, 0, drive.z);
    root.rotation.y = drive.yaw;

    // the weight goes back as it pulls, forward as it brakes and out of every bend
    const lean = this.#lean;
    lean.pitch = MathUtils.damp(lean.pitch, -drive.push * 0.0021, 7, delta);
    lean.roll = MathUtils.damp(lean.roll, MathUtils.clamp(drive.spin * drive.speed * -0.0022, -0.085, 0.085), 6, delta);
    // springs: the engine shakes it at a standstill, the dirt at speed
    const fast = Math.min(1, Math.abs(drive.speed) / TOP_SPEED);
    const bump = rough * fast * (Math.sin(time * 31) * 0.5 + Math.sin(time * 47 + 1) * 0.5) * 0.06;
    lean.lifting += (-lean.lift * 190 - lean.lifting * 13) * Math.min(delta, 1 / 30) + bump;
    lean.lift += lean.lifting * Math.min(delta, 1 / 30);
    const idle = (1 - fast) * Math.sin(time * 74) * 0.0016;
    this.#body.position.y = lean.lift + idle;
    this.#body.rotation.set(lean.pitch + bump * 0.12, 0, lean.roll + idle * 0.8);

    for (const {wheel, radius, steers} of this.#wheels) {
      wheel.rotation.x += (drive.speed / radius) * delta;
      if (steers) wheel.rotation.y = -drive.wheels * 1.15;
    }
    this.#brake.value = MathUtils.damp(this.#brake.value, braking ? 1.7 : 0.55, 18, delta);
  }

  /** Something hit it hard enough to throw the body on its springs. */
  jolt(strength: number): void {
    this.#lean.lifting += Math.min(2.4, strength * 0.11);
  }

  dispose(): void {
    this.root.removeFromParent();
    this.#material.dispose();
    this.beam.dispose();
  }
}
