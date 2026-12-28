import {acos, clamp, color, dot, float, mix, normalize, positionLocal, smoothstep, texture, uniform, vec2} from 'three/tsl';
import {BackSide, Mesh, MeshBasicNodeMaterial, SphereGeometry, type Texture, type Vector3} from 'three/webgpu';
import {type Ink, type N, PALETTE} from './ink';

/** The sky: paper, a few torn clouds, and the sun as one flat disc of the only colour there is. */
export class Sky {
  readonly mesh: Mesh<SphereGeometry, MeshBasicNodeMaterial>;
  /** the drift of the clouds, in turns around the horizon */
  readonly #drift = uniform(0);

  constructor(ink: Ink, clouds: Texture) {
    const material = new MeshBasicNodeMaterial({side: BackSide, depthWrite: false, fog: false});
    const way: N = normalize(positionLocal);
    // where the angle jumps from one end of the turn to the other a mipmap would be read far too small: a seam in the sky
    const streaks = ink.streaks(vec2(way.y.mul(0.6), ink.around(way).mul(9)).yx, 0);
    const torn: N = texture(clouds, vec2(ink.around(way).add(this.#drift).mul(2), clamp(way.y.sub(0.02).div(0.74), 0, 1))).level(
      float(0),
    ).r;
    const cloud = smoothstep(0.12, 0.8, float(1).sub(torn))
      .mul(smoothstep(0.0, 0.12, way.y))
      .mul(smoothstep(0.8, 0.5, way.y));
    const paper = mix(ink.sky(way), mix(ink.ash, color(PALETTE.dark), ink.dusk.mul(0.45)), cloud.mul(0.75));
    // the disc: large where it is low, its lower part worn by the brush as the haze takes it
    const away = acos(clamp(dot(way, ink.sun), -1, 1));
    const radius = mix(0.05, 0.135, ink.dusk);
    const worn = smoothstep(0.35, -0.75, way.y.sub(ink.sun.y).div(radius)).mul(ink.dusk).mul(streaks).mul(0.75);
    const disc = smoothstep(radius.add(0.0012), radius.sub(0.0012), away.add(streaks.sub(0.5).mul(0.0016)));
    material.colorNode = mix(paper, mix(color(PALETTE.accent), ink.sky(way), worn), disc);
    this.mesh = new Mesh(new SphereGeometry(1200, 48, 32), material);
    this.mesh.renderOrder = -1;
    this.mesh.frustumCulled = false;
  }

  update(eye: Vector3, seconds: number): void {
    this.mesh.position.copy(eye);
    this.#drift.value += seconds * 0.0004;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
