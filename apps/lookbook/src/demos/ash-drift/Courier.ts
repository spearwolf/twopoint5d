import type {GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {type AnimationAction, AnimationMixer, Group, MathUtils, Mesh, type Object3D, Vector3} from 'three/webgpu';
import type {Bike} from './Bike';
import type {Paint} from './paint';

const WHEEL = 0.438;
const POSES = ['ride', 'left', 'right', 'tuck', 'air'] as const;

type Poses = Record<(typeof POSES)[number], AnimationAction>;

const partOf = (model: GLTF, name: string): Object3D => {
  const part = model.scene.getObjectByName(name);
  if (part === undefined) throw new Error(`ash-drift: the model has no part named ${JSON.stringify(name)}`);
  return part;
};

/** The courier on the bike: both lean into the curve, the rider a little further, and the wheels turn as far as they roll. */
export class Courier {
  readonly figure = new Group();
  /** both ends of the tail lamp, in the world */
  readonly lamps = [new Vector3(), new Vector3()] as const;
  readonly #tilt = new Group();
  readonly #wheels;
  readonly #mixer;
  readonly #poses: Poses;
  readonly #paint: Paint;
  #squat = 0;

  constructor(bike: GLTF, rider: GLTF, paint: Paint) {
    this.#paint = paint;
    this.#tilt.add(bike.scene, rider.scene);
    this.figure.add(this.#tilt);
    const meshes: Mesh[] = [];
    this.#tilt.traverse((object) => {
      if (object instanceof Mesh) meshes.push(object);
    });
    for (const mesh of meshes) paint.dress(mesh);
    this.#wheels = {front: partOf(bike, 'wheel_front'), rear: partOf(bike, 'wheel_rear')};
    // steered first, then rolled
    for (const wheel of [this.#wheels.front, this.#wheels.rear]) wheel.rotation.order = 'YXZ';
    this.#mixer = new AnimationMixer(rider.scene);
    this.#poses = Object.fromEntries(
      POSES.map((name) => {
        const clip = rider.animations.find((candidate) => candidate.name === name);
        if (clip === undefined) throw new Error(`ash-drift: the rider has no pose named ${JSON.stringify(name)}`);
        return [name, this.#mixer.clipAction(clip).play()];
      }),
    ) as Poses;
  }

  update({x, y, z, yaw, lean, pitch, speed, slip, boost, airborne, landed}: Bike, steer: number, seconds: number): void {
    // the springs give under a landing and come back
    this.#squat = MathUtils.damp(Math.max(this.#squat, Math.min(landed / 11, 1)), 0, 6, seconds);
    this.figure.position.set(x, y - this.#squat * 0.12, z);
    this.figure.rotation.y = yaw;
    this.#tilt.rotation.set(-pitch + this.#squat * 0.06, 0, -lean);

    const turn = (speed / WHEEL) * seconds;
    this.#wheels.front.rotation.x += turn;
    // the rear wheel spins faster than the bike goes while it slides
    this.#wheels.rear.rotation.x += turn * (1 + slip * 0.8);
    this.#wheels.front.rotation.y = MathUtils.damp(
      this.#wheels.front.rotation.y,
      -steer * 0.12 + Math.sign(lean) * slip * -0.2,
      10,
      seconds,
    );

    const side = MathUtils.clamp(lean / 0.75, -1, 1);
    const weights = {left: Math.max(side, 0), right: Math.max(-side, 0), tuck: 0, air: 0, ride: 0};
    const rest = 1 - Math.abs(side);
    weights.air = rest * (airborne ? 1 : this.#squat);
    weights.tuck = (rest - weights.air) * boost;
    weights.ride = rest - weights.air - weights.tuck;
    for (const name of POSES) {
      const action = this.#poses[name];
      action.setEffectiveWeight(MathUtils.damp(action.getEffectiveWeight(), weights[name], 11, seconds));
    }
    this.#mixer.update(seconds);
    this.#paint.rush.value = MathUtils.damp(this.#paint.rush.value, Math.min(speed / 24, 1.3), 4, seconds);

    this.figure.updateMatrixWorld();
    this.lamps.forEach((lamp, i) => {
      lamp.set(i === 0 ? 0.27 : -0.27, 1.04, -1.31);
      this.#tilt.localToWorld(lamp);
    });
  }

  dispose(): void {
    this.#mixer.stopAllAction();
    this.figure.removeFromParent();
  }
}
