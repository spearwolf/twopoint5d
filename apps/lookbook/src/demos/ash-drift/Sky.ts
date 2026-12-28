import {dot, max, normalize, positionWorld, cameraPosition, sin, smoothstep, vec3, vec4} from 'three/tsl';
import {BackSide, Mesh, MeshBasicNodeMaterial, type Node, SphereGeometry, type Vector3} from 'three/webgpu';
import type {Light, N} from './light';

/** The painted sky around the viewer. Its neon glows, and flickers a little. */
export class Sky {
  readonly mesh;

  constructor(light: Light) {
    const material = new MeshBasicNodeMaterial({side: BackSide, depthWrite: false}) as MeshBasicNodeMaterial & {
      emissiveNode: Node | null;
    };
    const ray: N = normalize(positionWorld.sub(cameraPosition));
    const paint: N = light.skyAt(ray).toVar();
    material.colorNode = vec4(paint, 1);
    const bright: N = max(paint.r, max(paint.g, paint.b));
    const dull: N = dot(paint, vec3(1 / 3));
    const neon: N = smoothstep(0.42, 0.9, bright).mul(smoothstep(0.05, 0.3, bright.sub(dull)).mul(0.8).add(0.2));
    const flicker: N = sin(light.time.mul(1.7).add(ray.x.mul(90)))
      .mul(0.12)
      .add(0.88);
    material.emissiveNode = paint.mul(neon).mul(flicker).mul(0.55);
    this.mesh = new Mesh(new SphereGeometry(3000, 64, 32), material);
    this.mesh.renderOrder = -10;
    this.mesh.frustumCulled = false;
  }

  update(eye: Readonly<Vector3>): void {
    this.mesh.position.copy(eye);
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
