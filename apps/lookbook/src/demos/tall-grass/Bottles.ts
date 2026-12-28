import type {GroundTracks} from '@spearwolf/twopoint5d';
import {float, positionWorld, vec3} from 'three/tsl';
import {Group, LatheGeometry, Mesh, MeshBasicNodeMaterial, Vector2, Vector3} from 'three/webgpu';
import type {Noise} from './Comber';
import type {Light} from './light';
import {heightAt} from './plan';
import type {PrintName} from './prints';

const GRAVITY = -11;
/** the seconds a bottle flies, and those a noise is listened to */
const [FLIGHT, HEARD] = [0.95, 1];
const FAR = 24;

interface Bottle {
  readonly mesh: Mesh;
  readonly velocity: Vector3;
  flying: boolean;
}

/** Bottles: they fly in an arc, and where one breaks the grass jumps aside and every comber around turns its head. */
export class Bottles {
  readonly figure = new Group();
  /** what broke in the last second */
  readonly noises: Noise[] = [];
  readonly #geometry = new LatheGeometry(
    [
      [0, -0.13],
      [0.045, -0.13],
      [0.048, 0.03],
      [0.017, 0.085],
      [0.016, 0.15],
      [0, 0.15],
    ].map(([r, y]) => new Vector2(r, y)),
    9,
  );
  readonly #material = new MeshBasicNodeMaterial();
  readonly #bottles: readonly Bottle[];
  readonly #tracks: GroundTracks<PrintName>;
  #aim = new Vector3();

  constructor(tracks: GroundTracks<PrintName>, light: Light) {
    this.#tracks = tracks;
    this.#material.colorNode = light.shaded(vec3(0.2, 0.42, 0.3), positionWorld.normalize(), float(0.2));
    this.#bottles = Array.from({length: 4}, () => {
      const mesh = new Mesh(this.#geometry, this.#material);
      mesh.visible = false;
      this.figure.add(mesh);
      return {mesh, velocity: new Vector3(), flying: false};
    });
  }

  /** Where the next one is to come down, no farther than an arm throws. */
  aim(fromX: number, fromZ: number, x: number, z: number): void {
    const away = Math.hypot(x - fromX, z - fromZ);
    const share = Math.min(1, FAR / (away || 1));
    const [toX, toZ] = [fromX + (x - fromX) * share, fromZ + (z - fromZ) * share];
    this.#aim.set(toX, heightAt(toX, toZ), toZ);
  }

  /** Lets one go from a place, so that it comes down where it was aimed. */
  release(from: Vector3): void {
    const bottle = this.#bottles.find(({flying}) => !flying);
    if (!bottle) return;
    bottle.flying = bottle.mesh.visible = true;
    bottle.mesh.position.copy(from);
    bottle.velocity.subVectors(this.#aim, from).divideScalar(FLIGHT);
    bottle.velocity.y -= (GRAVITY * FLIGHT) / 2;
  }

  update(seconds: number): void {
    for (const noise of this.noises) noise.age += seconds;
    while (this.noises[0] && this.noises[0].age > HEARD) this.noises.shift();
    for (const bottle of this.#bottles) {
      if (!bottle.flying) continue;
      const {mesh, velocity} = bottle;
      velocity.y += GRAVITY * seconds;
      mesh.position.addScaledVector(velocity, seconds);
      mesh.rotation.x += 13 * seconds;
      mesh.rotation.z += 4 * seconds;
      const {x, y, z} = mesh.position;
      if (y > heightAt(x, z)) continue;
      bottle.flying = mesh.visible = false;
      this.#tracks.leave('splash', {x, z});
      this.noises.push({x, z, age: 0});
    }
  }

  dispose(): void {
    this.#geometry.dispose();
    this.#material.dispose();
  }
}
