import {
  abs,
  color,
  dot,
  float,
  fract,
  max,
  mix,
  normalize,
  normalWorld,
  positionLocal,
  positionWorld,
  cameraPosition,
  sin,
  smoothstep,
  uniform,
  uv,
  vec3,
  vec4,
} from 'three/tsl';
import {
  AnimationMixer,
  type AnimationAction,
  type BufferGeometry,
  DoubleSide,
  Group,
  LoopRepeat,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  type Scene,
  Vector3,
} from 'three/webgpu';
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {type Daylight, MAGENTA, type N} from './daylight';
import type {Flight} from './Flight';
import {painted} from './paint';
import type {Walk} from './Walk';

export type Pose = 'fly' | 'idle' | 'run' | 'fall' | 'land';

/** the wingtips, and where the feet of the pilot lie under the wing: the head points ahead */
const TIPS = [new Vector3(4.72, -0.1, -1.05), new Vector3(-4.72, -0.1, -1.05)];
const HARNESS = new Vector3(0, -0.98, -1.42);
/** half the span and the shape of the wing from above, as `blender_things.py` cuts it: the shadow is made of it */
const HALF = 4.7;

/** The glider and its pilot: the wing over the pilot in the air, the pilot alone on foot. */
export class Craft {
  readonly root = new Group();
  readonly tips = [new Vector3(), new Vector3()];
  readonly #wing = new Group();
  readonly #pilot: Group;
  readonly #mixer: AnimationMixer;
  readonly #actions: Record<Pose, AnimationAction>;
  readonly #materials: Material[] = [];
  readonly #geometries: BufferGeometry[] = [];
  readonly #day: Daylight;
  /** from the world into the wing, for its shadow */
  readonly #intoWing = uniform(new Matrix4());
  readonly #spread = uniform(1);
  readonly #feet = uniform(new Vector3());
  readonly #onFoot = uniform(0);
  #pose: Pose = 'fly';

  constructor(scene: Scene, day: Daylight, glider: GLTF, pilot: GLTF) {
    this.#day = day;
    this.root.name = 'craft';
    this.root.rotation.order = 'YXZ';
    glider.scene.updateMatrixWorld(true);
    for (const name of ['frame', 'cloth']) {
      const part = glider.scene.getObjectByName(name) as Mesh;
      const material = name === 'cloth' ? this.#cloth() : painted(day, part);
      const mesh = new Mesh(part.geometry, material);
      this.#geometries.push(part.geometry);
      this.#materials.push(material);
      this.#wing.add(mesh);
    }
    this.root.add(this.#wing);

    this.#pilot = pilot.scene;
    this.#pilot.traverse((part) => {
      if (!(part instanceof Mesh)) return;
      const material = painted(day, part);
      this.#materials.push(material);
      this.#geometries.push(part.geometry);
      part.material = material;
      part.frustumCulled = false;
    });
    this.#mixer = new AnimationMixer(this.#pilot);
    this.#actions = Object.fromEntries(
      pilot.animations.map((clip) => [clip.name, this.#mixer.clipAction(clip).setLoop(LoopRepeat, Number.POSITIVE_INFINITY)]),
    ) as Record<Pose, AnimationAction>;
    this.#actions.fly.play();
    scene.add(this.root, this.#pilot);
  }

  /** Solar cloth: fine cells, and it glows where the sun stands behind it. */
  #cloth(): Material {
    const material = new MeshBasicNodeMaterial({side: DoubleSide, fog: false});
    const at: N = uv();
    const cell: N = abs(fract(at.div(0.21)).sub(0.5));
    const seam: N = abs(fract(at.div(0.84)).sub(0.5));
    const wires = smoothstep(0.455, 0.475, max(cell.x, cell.y));
    const bars = smoothstep(0.484, 0.492, max(seam.x, seam.y));
    // the normal of a two-sided face looks at the eye: with the sun behind it the light comes through
    const front = dot(normalWorld as N, this.#day.sun);
    const view = normalize((positionWorld as N).sub(cameraPosition));
    const sheen = max(dot(view.reflect(normalWorld as N), this.#day.sun), 0).pow(24);
    const through = vec3(1.7, 0.1, 0.52);
    const over = (color(MAGENTA) as N).mul(1.02);
    const cloth = mix(through, over, smoothstep(-0.12, 0.12, front));
    const woven = mix(cloth, cloth.mul(0.52), wires).add(bars.mul(vec3(0.42, 0.2, 0.3)));
    material.colorNode = vec4(this.#day.haze(woven.add(sheen.mul(0.55)), positionWorld), 1);
    const flap = sin(at.x.mul(5).sub(this.#day.time.mul(26))).mul(at.y.mul(0.012)) as N;
    material.positionNode = (positionLocal as N).add(vec3(0, flap, 0));
    return material;
  }

  /** The pilot changes into another pose. */
  pose(name: Pose, seconds = 0.2): void {
    if (this.#pose === name) return;
    const next = this.#actions[name];
    next.reset().play();
    next.crossFadeFrom(this.#actions[this.#pose], seconds, false);
    this.#pose = name;
  }

  /** The glider in the air. */
  fly(seconds: number, flight: Flight): void {
    const {root} = this;
    root.position.set(flight.x, flight.y, flight.z);
    root.rotation.set(-flight.pitch, flight.yaw, flight.bank);
    this.#spread.value = Math.min(1, this.#spread.value + seconds * 5);
    this.#wing.scale.setScalar(Math.max(0.01, this.#spread.value));
    this.#wing.visible = true;
    root.updateMatrixWorld();
    if (flight.crashed < 0) this.pose('fly', 0.15);
    else this.pose('fall', 0.1);
    this.#pilot.position.copy(HARNESS).applyMatrix4(root.matrixWorld);
    this.#pilot.quaternion.copy(root.quaternion);
    this.#pilot.rotateX(Math.PI / 2);
    this.#onFoot.value = 0;
    this.#mixer.update(seconds);
    this.tips.forEach((tip, i) => tip.copy(TIPS[i]!).applyMatrix4(root.matrixWorld));
    this.#intoWing.value.copy(root.matrixWorld).invert();
  }

  /** The pilot on foot; the wing folds into the pack. */
  walk(seconds: number, walk: Walk): void {
    this.#spread.value = Math.max(0, this.#spread.value - seconds * 5);
    this.#wing.scale.setScalar(Math.max(0.01, this.#spread.value));
    this.#wing.visible = this.#spread.value > 0;
    this.root.position.set(walk.x, walk.y + 1.4, walk.z);
    this.root.updateMatrixWorld();
    this.#intoWing.value.copy(this.root.matrixWorld).invert();
    this.#pilot.position.set(walk.x, walk.y, walk.z);
    this.#pilot.rotation.set(0, walk.yaw, 0);
    this.#feet.value.set(walk.x, walk.y, walk.z);
    this.#onFoot.value = 1;
    // the strides keep pace with the ground
    this.#actions.run.setEffectiveTimeScale(Math.max(0.5, walk.speed / 5.4));
    this.#mixer.update(seconds);
  }

  /** How dark the glider makes a place: its wing laid down along the sun, 0 to 1. */
  shadeAt(position: N): N {
    const into = this.#intoWing;
    const from: N = into.mul(vec4(position, 1)).xyz;
    const ray: N = into.mul(vec4(this.#day.sun, 0)).xyz;
    // where the ray to the sun goes through the plane of the wing
    const way = from.y.negate().div(ray.y);
    const hit: N = from.add(ray.mul(way));
    const s: N = abs(hit.x).div(HALF).min(1);
    const lead = float(0.9).sub(s.pow(1.2).mul(1.95));
    const bay = abs(sin(s.mul(Math.PI * 5)));
    const deep = float(1)
      .sub(s)
      .pow(0.75)
      .mul(2.5)
      .add(0.42)
      .mul(float(1).sub(bay.mul(0.17)));
    const wing = smoothstep(0.06, -0.06, hit.z.sub(lead))
      .mul(smoothstep(-0.06, 0.06, hit.z.sub(lead.sub(deep))))
      .mul(smoothstep(HALF + 0.05, HALF - 0.05, abs(hit.x)));
    const legs = smoothstep(0.05, -0.05, abs(hit.x).sub(0.2))
      .mul(smoothstep(-1.6, -1.5, hit.z))
      .mul(smoothstep(0.3, 0.2, hit.z));
    const flown = max(wing, legs)
      .mul(smoothstep(-0.2, 0.2, way))
      .mul(smoothstep(0.7, 1, this.#spread));
    // on foot a soft-edged figure along the sun is enough
    const below: N = position.sub(this.#feet);
    const lie: N = below.sub(this.#day.sun.mul(below.y.div(this.#day.sun.y)));
    const down: N = normalize(vec3(this.#day.sun.x.negate(), 0, this.#day.sun.z.negate()));
    const along = dot(lie, down);
    const beside = lie.sub(down.mul(along)).length();
    const figure = smoothstep(0.34, 0.26, beside)
      .mul(smoothstep(-0.25, -0.1, along))
      .mul(smoothstep(1.75, 1.6, along));
    return max(flown, figure.mul(this.#onFoot)) as N;
  }

  dispose(): void {
    this.#mixer.stopAllAction();
    this.root.removeFromParent();
    this.#pilot.removeFromParent();
    for (const geometry of this.#geometries) geometry.dispose();
    for (const material of this.#materials) material.dispose();
  }
}
