import {
  abs,
  cameraPosition,
  color,
  float,
  fract,
  hash,
  instanceIndex,
  mix,
  positionGeometry,
  step,
  uniform,
  vec2,
  vec3,
} from 'three/tsl';
import {DoubleSide, Mesh, MeshBasicNodeMaterial, PlaneGeometry} from 'three/webgpu';
import {ORDER} from './order';
import {INK, type N} from './print';
import type {Storm} from './Storm';

const DROPS = 7000;
/** the box around the camera it falls in */
const BOX = {width: 34, height: 11, near: 2.6, far: -24} as const;
const FALL = 13;

/**
 * Rain without a list of drops: the place of each comes out of its number and the time, in the vertex stage. The
 * gust at the foot of a drop slants it, lights it up and lets more of them through, so a gust comes as a curtain.
 */
export class Rain extends Mesh<PlaneGeometry, MeshBasicNodeMaterial> {
  readonly #share = uniform(1);

  constructor(storm: Storm) {
    const material = new MeshBasicNodeMaterial({transparent: true, depthWrite: false, side: DoubleSide});
    super(new PlaneGeometry(1, 1), material);
    this.count = DROPS;
    this.frustumCulled = false;
    this.renderOrder = ORDER.rain;

    const chance = (seed: number): N => hash((instanceIndex as N).add(seed * DROPS));
    const strength: N = storm.strengthNode;
    // a street of drops that wraps around the camera as it moves
    const x: N = fract(chance(1).sub((cameraPosition as N).x.div(BOX.width)))
      .sub(0.5)
      .mul(BOX.width)
      .add((cameraPosition as N).x);
    const z: N = mix(float(BOX.near), float(BOX.far), chance(2));
    const foot: N = vec2(x, z);
    const gust: N = storm.gustNode(foot);
    const fallen: N = fract(chance(3).add(storm.seconds.mul(chance(4).mul(0.35).add(0.85)).mul(FALL / BOX.height)));

    // where it falls to in a second: straight down in a breeze, swept along in a gust
    const swept: N = strength.mul(gust.mul(13).add(2.5));
    const wind: N = storm.winds.right.directionNode;
    const way: N = vec3(swept.mul(wind.x).mul(storm.signNode), -FALL, swept.mul(wind.y));
    const along: N = way.normalize();
    const length: N = chance(5).mul(0.5).add(0.35).mul(gust.mul(0.5).add(1));
    const broad: N = vec3(along.y.negate(), along.x, 0).normalize();
    const above: N = fallen.oneMinus().mul(BOX.height);
    const head: N = vec3(x, -2, z).sub(way.mul(above.div(FALL)));
    material.positionNode = head
      .add(along.mul((positionGeometry as N).y.mul(length)))
      .add(broad.mul((positionGeometry as N).x.mul(0.015)));

    // more of them in a storm, most of all in its gusts
    const most: N = strength.mul(gust.mul(0.62).add(0.22)).add(0.03);
    const falls: N = step(chance(6), most.mul(this.#share));
    material.colorNode = mix(color('#6f9db2'), color(INK.bone), gust.mul(0.7));
    material.opacityNode = falls.mul(gust.mul(0.36).add(0.3)).mul(
      abs((positionGeometry as N).y)
        .mul(1.6)
        .oneMinus(),
    );
  }

  /** Less of it, for whoever asks for less motion. */
  set share(share: number) {
    this.#share.value = share;
  }

  override dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.removeFromParent();
  }
}
