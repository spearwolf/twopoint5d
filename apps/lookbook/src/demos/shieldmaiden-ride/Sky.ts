import {color, dot, float, Fn, max, mix, normalize, positionLocal, pow, smoothstep, vec2, vec3} from 'three/tsl';
import {BackSide, Mesh, MeshBasicNodeMaterial, SphereGeometry, type Vector3} from 'three/webgpu';
import {type Atmosphere, type N, PALETTE} from './atmosphere';

/** The dome: a deep blue zenith, a pale horizon, the glow of the sun and high streaks of cirrus combed by the wind. */
export class Sky extends Mesh<SphereGeometry, MeshBasicNodeMaterial> {
  constructor(air: Atmosphere) {
    const material = new MeshBasicNodeMaterial({side: BackSide, depthWrite: false, fog: false});
    material.colorNode = Fn(() => {
      const way: N = normalize(positionLocal).toVar();
      const up: N = max(way.y, 0).toVar();
      const tone: N = mix(color(PALETTE.horizon), color(PALETTE.sky), smoothstep(0, 0.22, up)).toVar();
      tone.assign(mix(tone, color(PALETTE.zenith), smoothstep(0.14, 0.8, up)));
      const towards: N = max(dot(way, air.sun), 0).toVar();
      // cirrus lies on a plane high above, so that it flattens towards the horizon
      const plane: N = way.xz.div(up.add(0.12)).toVar();
      const wind: N = air.wind.directionNode;
      const along = dot(plane, wind);
      const across = dot(plane, vec2(wind.y.negate(), wind.x));
      const comb = air.noiseAt(vec2(across.mul(0.12), along.mul(0.022).sub(air.time.mul(0.0006)))).a;
      const veil = air.noiseAt(plane.mul(0.07).sub(air.time.mul(0.0008))).r;
      const cirrus = smoothstep(0.5, 0.95, comb.mul(0.55).add(veil.mul(0.62))).mul(smoothstep(0.05, 0.3, up));
      tone.assign(mix(tone, vec3(1, 1, 1), cirrus.mul(0.62)));
      const glow = pow(towards, 9).mul(0.34).add(pow(towards, 90).mul(0.5));
      tone.assign(mix(tone, color(PALETTE.sunGlow), glow.clamp(0, 1)));
      const disc = smoothstep(0.9988, 0.9992, towards);
      tone.addAssign(vec3(1.6, 1.45, 1.1).mul(disc));
      return mix(color(PALETTE.haze), tone, smoothstep(-0.02, 0.03, way.y.add(float(0))));
    })() as never;
    super(new SphereGeometry(5000, 48, 24), material);
    this.renderOrder = -10;
    this.frustumCulled = false;
  }

  follow(eye: Vector3): void {
    this.position.copy(eye);
  }

  override dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.removeFromParent();
  }
}
