import {atan, clamp, float, mix, normalize, positionLocal, smoothstep, texture, vec2, vec3, vec4} from 'three/tsl';
import {BackSide, Mesh, MeshBasicNodeMaterial, SphereGeometry, type Texture, type Vector3} from 'three/webgpu';
import type {Daylight, N} from './daylight';

/** The painted sky on a dome that travels with the eye; it runs into the haze the land runs into. */
export class Sky extends Mesh<SphereGeometry, MeshBasicNodeMaterial> {
  constructor(picture: Texture, day: Daylight) {
    const material = new MeshBasicNodeMaterial({side: BackSide, depthWrite: false, depthTest: false, fog: false});
    const view: N = normalize(positionLocal);
    const around = atan(view.x, view.z).div(2 * Math.PI);
    // the picture twice around, from the horizon to 41 degrees up. Its mip level must not see the jump of the angle
    const painted: N = (
      texture(picture, vec2(around.mul(2), clamp(float(1).sub(view.y.asin().div(0.72)), 0.004, 0.996))) as N
    ).level(0).rgb;
    const sky = mix(day.sky(painted), day.airAt(view), smoothstep(0.17, -0.01, view.y).mul(0.95));
    const disc = smoothstep(0.9987, 0.9991, view.dot(day.sun));
    material.colorNode = vec4(mix(sky, vec3(1.5, 1.42, 1.2), disc), 1);
    super(new SphereGeometry(1, 64, 32), material);
    this.renderOrder = -10;
    this.frustumCulled = false;
    this.scale.setScalar(50);
  }

  update(eye: Vector3): void {
    this.position.copy(eye);
    this.updateMatrixWorld();
  }

  override dispose(): void {
    this.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
