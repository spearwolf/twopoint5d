import type {GroundTracks, GroundPress} from '@spearwolf/twopoint5d';
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {type AnimationAction, AnimationMixer, Group, LoopOnce, Mesh, type Object3D, SkinnedMesh, Vector3} from 'three/webgpu';
import {Lane} from './Lane';
import type {Feet, Paint} from './paint';
import {heightAt} from './plan';
import type {PrintName} from './prints';
import {turnBetween, type Walker} from './Walker';

/** the seconds from one clip into the next, and the part of the throw at which the bottle leaves the hand */
const FADE = 0.2;
const RELEASE = 0.56;

interface Clip {
  readonly action: AnimationAction;
  /** the metres of two steps, 0 for a clip on the spot */
  readonly metres: number;
  readonly seconds: number;
}

/** The figure of the scavenger with the mower: poses it as the `Walker` goes, and treads the lane into the grass. */
export class Scavenger {
  readonly figure = new Group();
  readonly lane = new Lane();
  /** called as the bottle leaves the hand, with its place */
  onRelease: ((from: Vector3) => void) | undefined;
  readonly #body = new Group();
  readonly #mower = new Group();
  readonly #feet: Feet = {x: 0, y: 0, z: 0};
  readonly #tyres: Feet = {x: 0, y: 0, z: 0};
  readonly #mixer: AnimationMixer;
  readonly #clips = new Map<string, Clip>();
  readonly #hand: Object3D;
  readonly #tracks: GroundTracks<PrintName>;
  readonly #legs: GroundPress;
  readonly #wheels: GroundPress;
  #clip = '';
  #way = 0;
  #left = false;
  #throwing = -1;
  #yaw = Math.PI;

  constructor(gltf: GLTF, suburb: GLTF, paint: Paint, tracks: GroundTracks<PrintName>) {
    this.#tracks = tracks;
    this.#body.add(gltf.scene);
    const meshes: Mesh[] = [];
    gltf.scene.traverse((object) => {
      if (object instanceof SkinnedMesh) meshes.push(object);
    });
    for (const mesh of meshes) {
      paint.dress(mesh);
      mesh.userData = this.#feet;
      mesh.parent?.add(paint.inked(mesh));
    }
    const mower = suburb.scene.getObjectByName('mower');
    if (!(mower instanceof Mesh)) throw new Error('tall-grass: suburb.glb has no mesh named "mower"');
    paint.dress(mower);
    mower.userData = this.#tyres;
    this.#mower.add(mower, paint.inked(mower));
    this.figure.add(this.#body, this.#mower);

    const hand = gltf.scene.getObjectByName('RightHand');
    if (!hand) throw new Error('tall-grass: scavenger.glb has no bone named "RightHand"');
    this.#hand = hand;
    this.#mixer = new AnimationMixer(gltf.scene);
    for (const clip of gltf.animations) {
      const [name = '', metres] = clip.name.split('@');
      const action = this.#mixer.clipAction(clip);
      if (name === 'throw' || name === 'down') {
        action.setLoop(LoopOnce, 1);
        action.clampWhenFinished = true;
      }
      this.#clips.set(name, {action, metres: Number(metres), seconds: clip.duration});
    }
    this.#legs = tracks.press({radius: 0.42, push: 0.9, crush: 0.35});
    this.#wheels = tracks.press({radius: 0.4, push: 0, crush: 0});
  }

  /** Starts a throw, unless one is under way. */
  throw(): boolean {
    if (this.#throwing >= 0) return false;
    this.#throwing = 0;
    return true;
  }

  #play(name: string, speed: number): void {
    const clip = this.#clips.get(name)!;
    if (name !== this.#clip) {
      const before = this.#clips.get(this.#clip);
      clip.action.reset().setEffectiveWeight(1).play();
      if (before) before.action.crossFadeTo(clip.action, FADE, false);
      this.#clip = name;
    }
    clip.action.timeScale = clip.metres > 0 ? (speed / clip.metres) * clip.seconds : 1;
  }

  update(walker: Walker, time: number, seconds: number): void {
    const {x, z, speed, mower} = walker;
    this.#yaw += turnBetween(this.#yaw, walker.yaw) * (1 - Math.exp(-14 * seconds));
    this.#body.position.set(x, heightAt(x, z), z);
    this.#body.rotation.y = this.#yaw;
    Object.assign(this.#feet, {x, y: this.#body.position.y, z});
    this.#mower.position.set(mower.x, heightAt(mower.x, mower.z) + (mower.held ? 0.006 * Math.sin(time * 61) : 0), mower.z);
    this.#mower.rotation.y = mower.yaw;
    Object.assign(this.#tyres, {x: mower.x, y: this.#mower.position.y, z: mower.z});

    if (this.#throwing >= 0) {
      const before = this.#throwing;
      this.#throwing += seconds;
      const {seconds: long} = this.#clips.get('throw')!;
      if (before < long * RELEASE && this.#throwing >= long * RELEASE) {
        this.#hand.updateWorldMatrix(true, false);
        this.onRelease?.(new Vector3().setFromMatrixPosition(this.#hand.matrixWorld));
      }
      if (this.#throwing > long) this.#throwing = -1;
    }
    this.#play(walker.isDown ? 'down' : this.#throwing >= 0 ? 'throw' : walker.stance, speed);
    this.#mixer.update(seconds);

    // the legs part the grass where they are, and what they trod stays down behind them
    this.#legs.x = x;
    this.#legs.z = z;
    this.#legs.radius = walker.crouched ? 0.5 : 0.42;
    this.#wheels.x = mower.x;
    this.#wheels.z = mower.z;
    this.#wheels.push = mower.held ? 0 : 0.6;
    this.#wheels.crush = mower.held ? 0 : 0.8;
    this.#way += speed * seconds;
    if (this.#way < (walker.stance === 'run' ? 0.9 : 0.62)) return;
    this.#left = !this.#left;
    const yaw = Math.atan2(walker.vx, walker.vz);
    const side = this.#left ? 0.11 : -0.11;
    this.#tracks.leave('lane', {x, z, yaw, length: this.#way, strength: walker.crouched ? 0.8 : 1});
    this.#tracks.leave('boot', {x: x + Math.cos(yaw) * side, z: z - Math.sin(yaw) * side, yaw, mirrored: this.#left});
    this.lane.tread(x, z, time);
    this.#way = 0;
  }

  dispose(): void {
    this.#mixer.stopAllAction();
  }
}
