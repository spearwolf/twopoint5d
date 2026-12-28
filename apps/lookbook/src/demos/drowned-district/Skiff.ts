import {max, positionLocal, sin, smoothstep, uniform, vec3} from 'three/tsl';
import {Color, Group, Mesh, type Scene} from 'three/webgpu';
import type {CityLight} from './CityLight';
import {type Course, headway, TOP_SPEED} from './drive';
import {ModelMaterial, type Painted} from './models';
import {neonAround} from './neon';
import type {N, TimeSweep} from './TimeSweep';

/** the models are 1.9 units long and high; the hull is 6.6 m, its pilot 1.8 m */
const HULL = 6.6 / 1.9;
const PILOT = 1.74 / 1.9;
/** how deep the hull lies in the water, and where the pilot stands behind the bar */
const DRAUGHT = 0.3;
const DECK = {y: 0.6, z: 1.36};
/** half the length and half the beam, where the hull feels the water */
const FEEL = {long: 2.6, wide: 1.2};

/** The smuggler's skiff and its pilot. It rides on the water it is told of and leans into its turns. */
export class Skiff {
  readonly group = new Group();
  /** The height of the water under the middle of the hull, smoothed as its weight smooths it. */
  y = 0;
  /** The light of the signs around it. */
  readonly neon = new Color();
  readonly #hull: ModelMaterial;
  readonly #pilot: ModelMaterial;
  readonly #body = new Group();
  readonly #rider = new Group();
  readonly #flow = uniform(0);
  readonly #seconds = uniform(0);
  #pitch = 0;
  #roll = 0;
  #settled = false;

  constructor(scene: Scene, {hull, pilot}: {hull: Painted; pilot: Painted}, sweep: TimeSweep, light: CityLight) {
    // the fans and the light bar are the magenta of the paint; they burn in the first age and idle on after it
    const magenta = (paint: N, ages: N): N => {
      const pure = smoothstep(0.32, 0.6, paint.r.sub(max(paint.g, paint.b.mul(0.35))));
      return paint.mul(pure).mul(ages.x.mul(1.1).add(0.12));
    };
    this.#hull = new ModelMaterial(hull.map, sweep, light, magenta, true);
    this.#pilot = new ModelMaterial(pilot.map, sweep, light);
    // the cape: what hangs behind the shoulders flies the more the faster the boat goes
    const p: N = positionLocal;
    const loose = smoothstep(-0.14, -0.32, p.z).mul(smoothstep(0.62, -0.5, p.y));
    const beat = sin((this.#seconds as N).mul(11).add(p.y.mul(7)).add(p.x.mul(3)));
    this.#pilot.material.positionNode = p.add(
      vec3(beat.mul(0.05), (this.#flow as N).mul(0.42).add(beat.mul(0.04)), (this.#flow as N).mul(-0.42).add(beat.mul(0.05))).mul(
        loose,
      ),
    );

    const boat = new Mesh(hull.geometry, this.#hull.material);
    boat.rotation.y = -Math.PI / 2; // its bow lies at −x
    boat.scale.setScalar(HULL);
    boat.position.y = 0.26 * HULL - DRAUGHT;
    const smuggler = new Mesh(pilot.geometry, this.#pilot.material);
    smuggler.rotation.y = Math.PI + 0.37; // so that both hands lie on the bar
    smuggler.scale.setScalar(PILOT);
    smuggler.position.y = 0.95 * PILOT;
    this.#rider.position.set(0, DECK.y - DRAUGHT, DECK.z);
    this.#rider.add(smuggler);
    this.#body.add(boat, this.#rider);
    this.group.add(this.#body);
    scene.add(this.group);
  }

  /** `heightAt` answers the water under the hull: that of the street, or of the lift. */
  update(course: Course, heightAt: (x: number, z: number) => number, seconds: number, now: number): void {
    const {x, z, yaw, spin} = course;
    const [sin_, cos] = [Math.sin(yaw), Math.cos(yaw)];
    const {long, wide} = FEEL;
    const bow = heightAt(x - sin_ * long, z - cos * long);
    const stern = heightAt(x + sin_ * long, z + cos * long);
    const port = heightAt(x - cos * wide, z + sin_ * wide);
    const starboard = heightAt(x + cos * wide, z - sin_ * wide);
    const speed = Math.max(0, headway(course)) / TOP_SPEED;
    const wantY = (bow + stern + port + starboard) / 4 + speed * 0.1;
    const wantPitch = Math.atan2(bow - stern, long * 2) + speed * 0.075;
    const wantRoll = Math.atan2(starboard - port, wide * 2) + spin * speed * 0.3;
    const ease = this.#settled ? 1 - Math.exp(-9 * seconds) : 1;
    this.#settled = true;
    this.y += (wantY - this.y) * ease;
    this.#pitch += (wantPitch - this.#pitch) * ease;
    this.#roll += (wantRoll - this.#roll) * ease;
    this.group.position.set(x, this.y, z);
    this.group.rotation.y = yaw;
    this.#body.rotation.set(this.#pitch, 0, this.#roll);
    // the pilot stands on bent knees and leaves some of it to the boat
    this.#rider.rotation.set(-this.#pitch * 0.6 - speed * 0.12, 0, -this.#roll * 0.3 + spin * 0.05);
    this.#flow.value += (speed - this.#flow.value) * (1 - Math.exp(-2.5 * seconds));
    this.#seconds.value = now;
    neonAround(x, this.y + 1.6, z, this.neon);
    this.#hull.neon.value.copy(this.neon).multiplyScalar(1.5);
    this.#pilot.neon.value.copy(this.#hull.neon.value);
  }

  dispose(): void {
    this.group.removeFromParent();
    this.#hull.material.dispose();
    this.#pilot.material.dispose();
  }
}
