import {
  float,
  mx_noise_float,
  positionLocal,
  positionWorld,
  sin,
  smoothstep,
  step,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import {AdditiveBlending, DoubleSide, Mesh, MeshBasicNodeMaterial, PlaneGeometry, type Scene, type Texture} from 'three/webgpu';
import type {N, TimeSweep} from './TimeSweep';

/** how far the fish swims along the avenue and back, and how long that takes, in seconds */
const SWIM = {from: -118, to: -4, seconds: 46};

/** The advertisements of the first age: a diver eight storeys high in the middle of the avenue, and a fish that swims over it. */
export class Holograms {
  readonly #diver: Mesh<PlaneGeometry, MeshBasicNodeMaterial>;
  readonly #fish: Mesh<PlaneGeometry, MeshBasicNodeMaterial>;
  readonly #seconds = uniform(0);
  readonly #jitter = uniform(1);

  constructor(scene: Scene, art: {diver: Texture; oarfish: Texture}, sweep: TimeSweep) {
    this.#diver = new Mesh(new PlaneGeometry(18.5, 24.8), this.#beam(art.diver, sweep, 1.05));
    this.#diver.position.set(-0.5, 15.5, -73);

    const swims = this.#beam(art.oarfish, sweep, 1.15);
    // a wave runs through the body, from the head to the tail
    const along: N = (uv() as N).x;
    const wave = sin(along.mul(7).add((this.#seconds as N).mul(1.7)));
    swims.positionNode = (positionLocal as N).add(vec3(0, wave.mul(float(1.3).sub(along)).mul(0.9), wave.mul(1.2)));
    this.#fish = new Mesh(new PlaneGeometry(15, 15, 32, 4), swims);
    for (const mesh of [this.#diver, this.#fish]) {
      mesh.renderOrder = 70; // light on what is drawn already, the water included
      scene.add(mesh);
    }
  }

  update(sweep: TimeSweep, seconds: number, calm: boolean): void {
    this.#seconds.value = calm ? 0 : seconds;
    this.#jitter.value = calm ? 0 : 1;
    const lit = sweep.is === 0 || (sweep.was === 0 && sweep.travels);
    this.#diver.visible = this.#fish.visible = lit;
    // up the avenue and down again, turning at both ends
    const lap = (seconds / SWIM.seconds) % 1;
    const north = lap < 0.5;
    const t = north ? lap * 2 : 2 - lap * 2;
    const [x, z] = [Math.sin(seconds * 0.23) * 2.4, SWIM.to + (SWIM.from - SWIM.to) * t];
    this.#fish.position.set(x, 13 + Math.sin(seconds * 0.31) * 2, z);
    this.#fish.rotation.y = (north ? 1 : -1) * 1.15;
  }

  dispose(): void {
    for (const mesh of [this.#diver, this.#fish]) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }

  /** Light without a body: lines that run up through it, and now and then a tear. */
  #beam(picture: Texture, sweep: TimeSweep, strength: number): MeshBasicNodeMaterial {
    const material = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      fog: false,
    });
    const at: N = uv();
    const seconds: N = this.#seconds;
    const band = at.y.mul(26).add(seconds.mul(0.7)).floor();
    const torn = step(0.93, sin(band.mul(91.7).add(seconds.mul(2.1).floor().mul(17.3)))).mul(this.#jitter);
    const slip = torn.mul(0.03).mul(sin(band.mul(13)));
    const light: N = (texture(picture, at.add(vec2(slip, 0))) as N).rgb;
    const lines = sin(at.y.mul(520).sub(seconds.mul(6)))
      .mul(0.16)
      .add(0.84);
    const breath = mx_noise_float(vec2(seconds.mul(1.3), 0.5))
      .mul(0.12)
      .mul(this.#jitter)
      .add(0.92);
    // the black of the picture is not quite black, and would lie over the sky as a pane
    const clean = light.mul(smoothstep(0.02, 0.09, light.r.max(light.g).max(light.b)));
    const shown = clean.mul(lines).mul(breath).mul(sweep.weights(positionWorld).x).mul(strength);
    material.colorNode = vec4(shown, 1);
    (material as {emissiveNode?: N}).emissiveNode = shown.mul(0.16);
    return material;
  }
}
