import {normalize, positionLocal} from 'three/tsl';
import {BackSide, Mesh, MeshBasicNodeMaterial, SphereGeometry, type Vector3} from 'three/webgpu';
import type {Light} from './light';

/** The painted sky, all the way round. */
export class Sky {
  readonly mesh: Mesh<SphereGeometry, MeshBasicNodeMaterial>;

  constructor(light: Light) {
    const material = new MeshBasicNodeMaterial({side: BackSide, depthWrite: false, fog: false});
    material.colorNode = light.skyAt(normalize(positionLocal));
    this.mesh = new Mesh(new SphereGeometry(3000, 64, 32), material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1; // behind all that is drawn before it, so that no pixel of it is painted twice
  }

  update(eye: Vector3): void {
    this.mesh.position.copy(eye);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
