import {
  float,
  length,
  normalView,
  positionLocal,
  positionViewDirection,
  positionWorld,
  smoothstep,
  uv,
  vec3,
  vec4,
} from 'three/tsl';
import {
  AdditiveBlending,
  BackSide,
  ConeGeometry,
  CircleGeometry,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  type Scene,
  Vector3,
} from 'three/webgpu';
import {type CityLight, SPOT} from './CityLight';
import {ModelMaterial, type Painted} from './models';
import type {N, TimeSweep} from './TimeSweep';

/** the model is 1.9 units long, the ship 24 m */
const SCALE = 24 / 1.9;
const DOWN = new Vector3(0, -1, 0);

/** The airship of the patrol. It drifts over the avenue and looks for the boat with a searchlight. */
export class Patrol {
  readonly #ship = new Group();
  readonly #hull: ModelMaterial;
  readonly #cone: Mesh<ConeGeometry, MeshBasicNodeMaterial>;
  readonly #lens: Mesh<CircleGeometry, MeshBasicNodeMaterial>;
  readonly #light: CityLight;
  readonly #goal = new Vector3();
  readonly #axis = new Vector3();
  #away = 0;

  constructor(scene: Scene, ship: Painted, sweep: TimeSweep, light: CityLight) {
    this.#light = light;
    this.#hull = new ModelMaterial(ship.map, sweep, light, (paint) =>
      paint.mul(
        smoothstep(0.35, 0.6, paint.r.sub(paint.g))
          .mul(1.6)
          .add(smoothstep(0.62, 0.8, paint.g).mul(1.8)),
      ),
    );
    this.#hull.neon.value.setRGB(0.5, 0.35, 1.1);
    const hull = new Mesh(ship.geometry, this.#hull.material);
    hull.scale.setScalar(SCALE);
    hull.rotation.y = -Math.PI / 2; // its bow lies at −x
    this.#ship.add(hull);

    const beam = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: BackSide,
      fog: false,
    });
    const down: N = (uv() as N).y.oneMinus();
    // brighter towards the lamp, and soft where one looks past its axis
    const away = length((positionLocal as N).xz).div(down.mul(SPOT).max(0.05));
    const fade = float(1).sub(down).mul(0.6).add(0.07);
    // and soft at its rim, where one looks along its side
    const rim = smoothstep(0, 0.75, (normalView as N).dot(positionViewDirection).abs());
    beam.colorNode = vec4(
      vec3(0.62, 0.72, 1)
        .mul(fade)
        .mul(away.min(1))
        .mul(rim)
        .mul(smoothstep(1, 0.75, down).mul(0.8).add(0.2))
        .mul(0.5)
        .mul(light.lampStrength)
        .mul(sweep.weights(positionWorld).x),
      1,
    );
    this.#cone = new Mesh(new ConeGeometry(SPOT, 1, 40, 1, true).translate(0, -0.5, 0), beam);
    const glare = new MeshBasicNodeMaterial({transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false});
    const off = length((uv() as N).sub(0.5)).mul(2);
    const shine: N = vec3(0.8, 0.88, 1)
      .mul(smoothstep(1, 0, off).pow(3))
      .mul(light.lampStrength)
      .mul(sweep.weights(positionWorld).x);
    glare.colorNode = vec4(shine, 1);
    (glare as {emissiveNode?: N}).emissiveNode = shine.mul(1.5);
    this.#lens = new Mesh(new CircleGeometry(2.6, 24), glare);
    for (const mesh of [this.#cone, this.#lens]) {
      mesh.frustumCulled = false;
      mesh.renderOrder = 72;
    }
    scene.add(this.#ship, this.#cone, this.#lens);
  }

  /** `prey` is the boat, `level` the water it drives on. */
  update(sweep: TimeSweep, prey: {x: number; z: number}, level: number, eye: Vector3, seconds: number, now: number): void {
    const flies = sweep.is === 0 ? sweep.progress : sweep.was === 0 ? 1 - sweep.progress * 2 : 0;
    this.#away += (Math.max(0, flies) - this.#away) * Math.min(1, seconds * 2);
    const shown = this.#away > 0.01;
    this.#ship.visible = this.#cone.visible = this.#lens.visible = shown;
    this.#light.lampStrength.value = this.#away;
    if (!shown) return;
    // it hangs ahead of the boat, and the light sweeps from wall to wall and comes back to it
    const ahead = Math.max(-112, prey.z - 46);
    const ship = this.#ship.position;
    this.#goal.set(Math.sin(now * 0.11) * 3.5, 27 + Math.sin(now * 0.23) * 1.5 + (1 - this.#away) * 60, ahead);
    ship.lerp(this.#goal, now < 0.5 ? 1 : Math.min(1, seconds * 0.35));
    this.#ship.rotation.set(0, Math.PI + 0.75 + Math.sin(now * 0.09) * 0.4, Math.sin(now * 0.2) * 0.04);
    const {value: lamp} = this.#light.lamp;
    lamp
      .set(-4.6, -3.6, 0)
      .applyAxisAngle(this.#axis.set(0, 1, 0), this.#ship.rotation.y - Math.PI / 2)
      .add(ship);
    const {value: spot} = this.#light.spot;
    spot.set(Math.sin(now * 0.37) * 6, level, ship.z + 17 + Math.sin(now * 0.21) * 11);
    this.#axis.subVectors(spot, lamp);
    this.#cone.position.copy(lamp);
    this.#cone.scale.set(1, this.#axis.length(), 1);
    this.#cone.quaternion.setFromUnitVectors(DOWN, this.#axis.normalize());
    this.#lens.position.copy(lamp);
    this.#lens.lookAt(eye);
  }

  dispose(): void {
    for (const part of [this.#ship, this.#cone, this.#lens]) part.removeFromParent();
    for (const {geometry, material} of [this.#cone, this.#lens]) {
      geometry.dispose();
      material.dispose();
    }
    this.#hull.material.dispose();
  }
}
