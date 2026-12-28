import {
  atan,
  cameraPosition,
  float,
  max,
  mix,
  normalize,
  positionWorld,
  pow,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import {BackSide, Mesh, MeshBasicNodeMaterial, type Scene, SphereGeometry, type Texture, Vector3} from 'three/webgpu';
import {SUN} from './ages';
import {LOW} from './CityLight';
import {type N, TimeSweep} from './TimeSweep';

/** how often the painted skyline runs around the horizon, and how high it reaches, as the tangent of the angle */
const ROUNDS = 3;
const HEIGHT = 0.8;

/** The skyline and the clouds, painted once for each age and laid around the horizon. */
export class Sky {
  readonly #mesh: Mesh<SphereGeometry, MeshBasicNodeMaterial>;
  readonly #from = uniform(new Vector3());
  readonly #to = uniform(new Vector3());
  readonly #passed = uniform(1);

  constructor(scene: Scene, skies: readonly Texture[]) {
    const towards: N = normalize((positionWorld as N).sub(cameraPosition)).toVar();
    // the middle of the picture lies ahead, down the avenue
    const around = atan(towards.x, towards.z.negate())
      .div(Math.PI * 2)
      .mul(ROUNDS)
      .add(0.5);
    const up: N = towards.y.div(max(towards.xz.length(), 0.001)).toVar();
    // the seam of the angle lies behind; the coarser picture the GPU would choose there is asked away
    const at = vec2(around, up.div(HEIGHT).clamp(0.002, 0.998));
    const ages: N = mix(this.#from as N, this.#to as N, this.#passed);
    const [neon, dead, solar] = skies.map((sky) => (texture(sky, at) as N).level(0).rgb) as [N, N, N];
    const painted: N = neon.mul(ages.x.mul(1.1)).add(dead.mul(ages.y)).add(solar.mul(ages.z).mul(1.12));
    // the skyline stands in the haze that fills the streets
    const haze = TimeSweep.byAge(ages, ...LOW);
    const veiled = mix(painted, haze, smoothstep(0.34, -0.02, up).mul(0.8));
    // above the picture its last row runs up into one colour
    const zenith = vec3(0.006, 0.006, 0.03)
      .mul(ages.x)
      .add(vec3(0.05, 0.06, 0.012).mul(ages.y))
      .add(vec3(0.02, 0.26, 0.42).mul(ages.z));
    const near = towards.dot(vec3(SUN.x, SUN.y, SUN.z)).max(0);
    const sun = vec3(1, 0.78, 0.42)
      .mul(pow(near, 260).mul(1.6).add(pow(near, 14).mul(0.35)))
      .mul(ages.z);
    const material = new MeshBasicNodeMaterial({side: BackSide, fog: false, depthWrite: false});
    material.colorNode = vec4(mix(veiled, zenith, smoothstep(0.62, 1.15, up)).add(sun), float(1));
    this.#mesh = new Mesh(new SphereGeometry(900, 48, 24), material);
    this.#mesh.renderOrder = -10;
    this.#mesh.frustumCulled = false;
    scene.add(this.#mesh);
  }

  update(eye: Vector3, sweep: TimeSweep): void {
    this.#mesh.position.copy(eye);
    this.#from.value.set(0, 0, 0).setComponent(sweep.was, 1);
    this.#to.value.set(0, 0, 0).setComponent(sweep.is, 1);
    // the sky turns as the front has left the streets
    const t = Math.min(1, Math.max(0, (sweep.progress - 0.35) / 0.55));
    this.#passed.value = t * t * (3 - 2 * t);
  }

  dispose(): void {
    this.#mesh.removeFromParent();
    this.#mesh.geometry.dispose();
    this.#mesh.material.dispose();
  }
}
