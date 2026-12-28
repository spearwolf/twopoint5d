import {Group, Mesh, type Scene} from 'three/webgpu';
import type {CityLight} from './CityLight';
import {ModelMaterial, type Painted} from './models';
import {bedAt} from './plan';
import type {TimeSweep} from './TimeSweep';

/** x, z, the way it points and how it lies: over to its side, and on its nose. */
const CARS = [
  [3.5, -8, 0.5, 0.06, 0.04],
  [-4.2, -20, 2.3, -0.1, 0.05],
  [5, -45, 1.2, 0.05, -0.08],
  [14, -52, 0.3, 0.1, 0.02],
  [21, -45, 2.1, -0.06, 0.1],
  [25, -58, 4.1, 0.12, -0.05],
  [29, -48, 5.4, 0.2, 0.08],
  [-3.6, -64, 0.2, 0.02, 0.03],
  [3.9, -83, 3.4, -0.08, 0.06],
  [-4.4, -98, 1.1, 0.35, 0.02],
  [2, -123, 1.7, 0.03, 0.02],
  [-24, -127, 0.1, 0.08, 0.02],
  [-49, -92, 0.6, 0.03, -0.06],
  [-46, -50, 3.6, -0.12, 0.04],
  [-50, -24, 0.4, 0.05, 0.05],
  [-46, 20, 2.8, 0.02, 0.06],
  [-20, 55, 1.4, -0.05, 0.03],
] as const;

/** the model is 1.9 units long, the car 4.7 m */
const SCALE = 4.7 / 1.9;

/** The cars on the bed of the street, which nobody sees until the water is clear. */
export class Wrecks {
  readonly group = new Group();
  readonly #material: ModelMaterial;

  constructor(scene: Scene, car: Painted, sweep: TimeSweep, light: CityLight) {
    this.#material = new ModelMaterial(car.map, sweep, light, undefined, true);
    for (const [x, z, yaw, roll, pitch] of CARS) {
      const mesh = new Mesh(car.geometry, this.#material.material);
      mesh.position.set(x, bedAt(x, z) + 0.6, z);
      mesh.rotation.set(roll, yaw, pitch, 'YXZ');
      mesh.scale.setScalar(SCALE);
      this.group.add(mesh);
    }
    scene.add(this.group);
  }

  dispose(): void {
    this.group.removeFromParent();
    this.#material.material.dispose();
  }
}
