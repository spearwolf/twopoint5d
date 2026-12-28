import type {GroundShadowMap} from '@spearwolf/twopoint5d';
import {
  cameraPosition,
  distance,
  normalize,
  normalLocal,
  normalWorld,
  positionLocal,
  positionWorld,
  texture,
  uniform,
  uv,
  color,
} from 'three/tsl';
import {BackSide, type BufferGeometry, Mesh, MeshBasicNodeMaterial, type Texture, type Vector3} from 'three/webgpu';
import {type Ink, type N, PALETTE} from './ink';
import {heightAt} from './land';
import {poseAfter} from './poses';

/** A gait: its poses and the metres one turn of it carries. */
export interface Gait {
  readonly poses: readonly BufferGeometry[];
  readonly stride: number;
}

export interface Gaits {
  readonly stand: Gait;
  readonly walk: Gait;
  readonly run: Gait;
}

const TAU = Math.PI * 2;
/** metres a second: without a slip of the soles, which the strides of the gaits decide by themselves */
const [WALK, RUN] = [1.5, 4.4];

/**
 * The one who is still alive. `GroundShadowMap#addMesh()` takes no `SkinnedMesh`: a shadow is laid flat from the geometry
 * as it is, and bones bend it only in the shader. So the bones are asked once, before the start, and a pose is a
 * geometry; the mesh is given the next one, and the map follows by itself.
 */
export class Survivor {
  readonly mesh: Mesh<BufferGeometry, MeshBasicNodeMaterial>;
  readonly position: Vector3;
  yaw = 0;
  speed = 0;
  /** how deep in the shadow of something, 0 to 1 */
  readonly cover = uniform(0);
  readonly #hull: Mesh<BufferGeometry, MeshBasicNodeMaterial>;
  readonly #gaits: Gaits;
  #way = 0;
  #breath = 0;

  constructor(ink: Ink, shadows: GroundShadowMap, gaits: Gaits, map: Texture) {
    this.#gaits = gaits;
    const material = new MeshBasicNodeMaterial({fog: false});
    const streaks: N = ink.streaks((uv() as N).mul(2.5));
    material.colorNode = ink.drawn(texture(map, uv()).rgb, normalWorld, {streaks, cover: this.cover}) as never;
    this.mesh = new Mesh(gaits.stand.poses[0]!, material);
    this.position = this.mesh.position;

    // the line around the figure: its hull turned inside out, as wide on the screen near and far
    const line = new MeshBasicNodeMaterial({side: BackSide, fog: false});
    const width = distance(cameraPosition, positionWorld).mul(0.0014).clamp(0.003, 0.03);
    line.positionNode = (positionLocal as N).add(normalize(normalLocal as N).mul(width));
    line.colorNode = color(PALETTE.ink) as never;
    this.#hull = new Mesh(this.mesh.geometry, line);
    this.mesh.add(this.#hull);
    shadows.addMesh(this.mesh);
  }

  place(x: number, z: number, yaw = this.yaw): void {
    this.position.set(x, heightAt(x, z), z);
    this.yaw = yaw;
    this.mesh.rotation.y = yaw;
  }

  /** Walks along `heading`, a turn about the up axis, or stands where there is none. */
  update(
    seconds: number,
    heading: number | undefined,
    runs: boolean,
    pushOut: (at: {x: number; z: number}, girth: number) => void,
  ): void {
    const wanted = heading === undefined ? 0 : runs ? RUN : WALK;
    this.speed += (wanted - this.speed) * (1 - Math.exp(-seconds * 9));
    if (heading !== undefined) {
      const turn = ((((heading - this.yaw) % TAU) + TAU * 1.5) % TAU) - Math.PI;
      this.yaw += turn * (1 - Math.exp(-seconds * 9));
    }
    const step = this.speed * seconds;
    this.position.x += Math.sin(this.yaw) * step;
    this.position.z += Math.cos(this.yaw) * step;
    pushOut(this.position, 0.35);
    this.position.y = heightAt(this.position.x, this.position.z);
    this.mesh.rotation.y = this.yaw;

    const {stand, walk, run} = this.#gaits;
    const gait = this.speed > (WALK + RUN) / 2 ? run : walk;
    this.#breath += seconds;
    this.#way += step;
    const pose =
      this.speed < 0.25
        ? stand.poses[poseAfter(this.#breath, 7, stand.poses.length)]!
        : gait.poses[poseAfter(this.#way, gait.stride, gait.poses.length)]!;
    this.mesh.geometry = this.#hull.geometry = pose;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.material.dispose();
    this.#hull.material.dispose();
  }
}
