import {
  attribute,
  cameraPosition,
  color,
  distance,
  float,
  max,
  normalize,
  normalLocal,
  normalWorld,
  positionLocal,
  positionWorld,
  sin,
  smoothstep,
  texture,
  uniform,
  uv,
  vec3,
} from 'three/tsl';
import {
  BackSide,
  type BufferGeometry,
  InstancedMesh,
  type Material,
  Mesh,
  MeshBasicNodeMaterial,
  type MeshStandardMaterial,
  type Node,
  SkinnedMesh,
  type Texture,
} from 'three/webgpu';
import {CORAL, type Light, type N, VOLT} from './light';

type Glowing = MeshBasicNodeMaterial & {emissiveNode: Node | null};

/**
 * The materials of the models, one per name the Blender scripts gave: `painted` and `courier` wear their picture, `plain` the
 * colours of its vertices, `glow_…` shines.
 */
export class Paint {
  /** how hard the hair streams back, 0 still to 1 */
  readonly rush = uniform(0);
  readonly #light: Light;
  readonly #shadowAt: (at: N) => N;
  readonly #made: Material[] = [];
  readonly #pictures = new Set<Texture>();
  readonly #geometries = new Set<BufferGeometry>();

  constructor(light: Light, shadowAt: (at: N) => N) {
    this.#light = light;
    this.#shadowAt = shadowAt;
  }

  /** Puts the material of its name on a loaded mesh, and an ink line around it. */
  dress(mesh: Mesh, ink = true): void {
    const source = mesh.material as MeshStandardMaterial;
    this.#geometries.add(mesh.geometry);
    if (source.map) this.#pictures.add(source.map);
    source.dispose();
    const hair = source.name === 'courier';
    mesh.material = this.#keep(
      source.name.startsWith('glow') ? this.#lamp(source.name === 'glow_volt') : this.#painted(source.map, hair),
    );
    // a skinned mesh leaves the sphere of its rest pose
    mesh.frustumCulled = false;
    if (ink && !source.name.startsWith('glow')) mesh.parent?.add(this.#hull(mesh, this.#keep(this.#ink(hair))));
  }

  /** `count` copies of a loaded mesh in one draw call, with their ink; both read one list of places. */
  dressMany(mesh: Mesh, count: number): {body: InstancedMesh; ink: InstancedMesh} {
    const source = mesh.material as MeshStandardMaterial;
    this.#geometries.add(mesh.geometry);
    if (source.map) this.#pictures.add(source.map);
    source.dispose();
    const body = new InstancedMesh(mesh.geometry, this.#keep(this.#painted(source.map, false)), count);
    const ink = new InstancedMesh(mesh.geometry, this.#keep(this.#ink(false)), count);
    ink.instanceMatrix = body.instanceMatrix;
    body.frustumCulled = ink.frustumCulled = false;
    return {body, ink};
  }

  dispose(): void {
    for (const part of [...this.#made, ...this.#pictures, ...this.#geometries]) part.dispose();
  }

  #keep<T extends Material>(material: T): T {
    this.#made.push(material);
    return material;
  }

  #painted(map: Texture | null, hair: boolean): MeshBasicNodeMaterial {
    const material = new MeshBasicNodeMaterial() as Glowing;
    const paint: N = map ? (texture(map, uv()) as N).rgb : (attribute('color', 'vec4') as N).rgb;
    const normal: N = normalize(normalWorld);
    const shadow = this.#shadowAt(positionWorld.add(normal.mul(0.05)));
    material.colorNode = this.#light.haze(this.#light.shaded(paint, normal, shadow));
    // the eye of a hunter and its marks are the only pure red there is, and they burn
    const red: N = smoothstep(0.25, 0.5, paint.r.sub(max(paint.g, paint.b).mul(2.1)));
    material.emissiveNode = color(CORAL).mul(red).mul(2.2);
    if (hair) material.positionNode = this.#streaming(positionLocal);
    return material;
  }

  /** Hair in the wind of the ride: the red of the vertex colours says how loose a strand is. */
  #streaming(at: N): N {
    const loose: N = (attribute('color', 'vec4') as N).r;
    const {time} = this.#light;
    const beat: N = sin(time.mul(17).add(at.y.mul(31)).add(at.x.mul(23)));
    const swing: N = sin(time.mul(7.3).add(at.x.mul(19)));
    return at.add(
      vec3(swing.mul(0.05), beat.mul(0.035).add(0.02), beat.mul(0.03).sub(0.24)).mul(loose).mul(this.rush.mul(0.9).add(0.1)),
    );
  }

  #lamp(volt: boolean): MeshBasicNodeMaterial {
    const material = new MeshBasicNodeMaterial() as Glowing;
    const glow: N = volt ? color(VOLT) : vec3(0.9, 0.97, 1);
    material.colorNode = glow;
    material.emissiveNode = glow.mul(volt ? 2.2 : 2.6);
    return material;
  }

  #ink(hair: boolean): MeshBasicNodeMaterial {
    const material = new MeshBasicNodeMaterial({side: BackSide});
    const width: N = distance(cameraPosition, positionWorld).mul(0.0011).clamp(0.003, 0.03);
    material.positionNode = (hair ? this.#streaming(positionLocal) : (positionLocal as N)).add(normalize(normalLocal).mul(width));
    material.colorNode = this.#light.haze(color('#0a0610').mul(float(1)));
    return material;
  }

  #hull(mesh: Mesh, ink: Material): Mesh {
    let hull: Mesh;
    if (mesh instanceof SkinnedMesh) {
      const skin = new SkinnedMesh(mesh.geometry, ink);
      skin.bindMode = mesh.bindMode;
      skin.bind(mesh.skeleton, mesh.bindMatrix);
      hull = skin;
    } else {
      hull = new Mesh(mesh.geometry, ink);
    }
    hull.position.copy(mesh.position);
    hull.quaternion.copy(mesh.quaternion);
    hull.scale.copy(mesh.scale);
    hull.frustumCulled = false;
    return hull;
  }
}
