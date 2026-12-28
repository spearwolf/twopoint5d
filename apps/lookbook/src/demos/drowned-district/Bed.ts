import {float, mix, mx_noise_float, normalWorld, positionWorld, sin, smoothstep, texture, vec3, vec4} from 'three/tsl';
import {Mesh, MeshBasicNodeMaterial, PlaneGeometry, type Scene, type Texture} from 'three/webgpu';
import type {CityLight} from './CityLight';
import {BED, bedAt, GROUND} from './plan';
import {type N, TimeSweep} from './TimeSweep';

/** The twin of `bedAt()` in nodes, which tells the water how deep it is and where its shore runs. */
export function bedNode(xz: N): N {
  const {bank, ends, silt} = GROUND;
  const wide = smoothstep(ends[0], ends[1], xz.y).mul(float(1).sub(smoothstep(ends[2], ends[3], xz.y)));
  const dunes = sin(xz.x.mul(0.31).add(xz.y.mul(0.17))).mul(sin(xz.y.mul(0.23).sub(xz.x.mul(0.11))));
  return smoothstep(bank[0], bank[1], xz.x).mul(wide).mul(bank[2]).add(dunes.mul(silt)).add(BED);
}

/** The drowned street and the square: asphalt under drifts of sand, and a beach where the square rises. */
export class Bed {
  readonly mesh: Mesh<PlaneGeometry, MeshBasicNodeMaterial>;

  constructor(scene: Scene, art: {bed: Texture; sand: Texture}, sweep: TimeSweep, light: CityLight) {
    const geometry = new PlaneGeometry(164, 270, 164, 270).rotateX(-Math.PI / 2).translate(-3, 0, -45);
    const places = geometry.getAttribute('position');
    for (let i = 0; i < places.count; i++) places.setY(i, bedAt(places.getX(i), places.getZ(i)));
    geometry.computeVertexNormals();

    const material = new MeshBasicNodeMaterial();
    const at: N = positionWorld;
    const ages: N = sweep.weights(at).toVar();
    const street: N = (texture(art.bed, at.xz.div(7)) as N).rgb;
    const beach: N = (texture(art.sand, at.xz.div(6)) as N).rgb;
    const sand = smoothstep(BED + 0.5, BED + 1.7, at.y.add(mx_noise_float(at.xz.mul(0.4)).mul(0.5)));
    const paint: N = mix(street, beach, sand);
    // white sand under the lagoon: yellow sand under blue water would be green
    const drowned = smoothstep(0, 0.5, (light.level as N).sub(at.y));
    const pale = mix(paint, beach, 0.4).mul(mix(vec3(1.2), vec3(1, 1.2, 2.5), drowned));
    const grey: N = paint.dot(TimeSweep.byAge(ages, [0.3, 0.3, 0.3], [0.33, 0.33, 0.33], [0.33, 0.33, 0.33]));
    // silt in the first age, a crust of slime in the second, clean sand in the last
    const tinted = TimeSweep.byAge(ages, [0.3, 0.3, 0.5], [0.42, 0.44, 0.2], [0, 0, 0]).mul(grey).add(pale.mul(ages.z));
    material.colorNode = vec4(light.shade({albedo: tinted.mul(light.tide(ages)), normal: normalWorld, ages}), 1);
    (material as {emissiveNode?: N}).emissiveNode = light.seam();
    this.mesh = new Mesh(geometry, material);
    this.mesh.matrixAutoUpdate = false;
    scene.add(this.mesh);
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
