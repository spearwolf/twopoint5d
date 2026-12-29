import {
  attribute,
  cameraPosition,
  color,
  distance,
  float,
  min,
  modelWorldMatrix,
  mx_noise_float,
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
  vec4,
} from 'three/tsl';
import {
  BackSide,
  type BufferGeometry,
  DoubleSide,
  type Material,
  Mesh,
  MeshBasicNodeMaterial,
  type MeshStandardMaterial,
  type Node,
  type Object3D,
  SkinnedMesh,
  type Texture,
} from 'three/webgpu';
import type {Light, N} from './light';
import {SQUARE, VIEW} from './plan';

type Glowing = MeshBasicNodeMaterial & {emissiveNode: Node | null};

/** What a comber writes into the `userData` of its mesh, for its shader. */
export interface Gait extends Feet {
  /** the beat of its legs, in turns */
  beat: number;
  /** how far they reach, 0 standing to 1 at a run */
  stretch: number;
}

/** What everything that moves writes into the `userData` of its mesh: where its feet are, whose shadow lies on all of it. */
export interface Feet {
  x: number;
  y: number;
  z: number;
}

/** the metres from the camera over which what stands in the land comes up out of the ground: the last ones before its square goes */
const RISES = [VIEW / 2 - 3 * SQUARE - 25, VIEW / 2 - SQUARE - 25] as const;

/** A number out of the `userData` of the mesh that is drawn. */
const own = (name: keyof Gait): N =>
  (uniform(0) as N).onObjectUpdate(({object}: {object: Object3D}) => (object.userData as Partial<Gait>)[name] ?? 0);

/** The materials of the models, one per name the Blender scripts gave, each with a line of ink around it. */
export class Paint {
  readonly #light: Light;
  readonly #shadeAt: (at: Node<'vec3'>) => Node<'float'>;
  readonly #painted = new Map<string, Material>();
  readonly #ink = new Map<string, Material>();
  readonly #pictures = new Set<Texture>();
  readonly #geometries = new Set<BufferGeometry>();

  /** `shadeAt` answers the shadow on a place of the ground. */
  constructor(light: Light, shadeAt: (at: Node<'vec3'>) => Node<'float'>) {
    this.#light = light;
    this.#shadeAt = shadeAt;
  }

  /** The paint for a mesh out of a file, in place of the material it came with. */
  dress(mesh: Mesh): Mesh {
    const source = mesh.material as MeshStandardMaterial;
    this.#geometries.add(mesh.geometry);
    let paint = this.#painted.get(source.name);
    if (!paint) {
      if (source.map) this.#pictures.add(source.map);
      paint = this.#paint(source.name, source.map);
      this.#painted.set(source.name, paint);
    }
    if (paint !== (source as Material)) source.dispose();
    mesh.material = paint;
    // a skinned mesh leaves the sphere of its rest pose, and a comber bends in its shader
    if (source.name === 'scavenger' || source.name === 'comber') mesh.frustumCulled = false;
    return mesh;
  }

  /** The line of ink around a dressed mesh: a hull of it, a little larger and seen from inside. Add it beside the mesh. */
  inked(mesh: Mesh): Mesh {
    const {name} = mesh.material as Material;
    let ink = this.#ink.get(name);
    if (!ink) {
      ink = this.#outline(name);
      this.#ink.set(name, ink);
    }
    let hull: Mesh;
    if (mesh instanceof SkinnedMesh) {
      const skin = new SkinnedMesh(mesh.geometry, ink);
      skin.bindMode = mesh.bindMode;
      skin.bind(mesh.skeleton, mesh.bindMatrix);
      hull = skin;
    } else hull = new Mesh(mesh.geometry, ink);
    hull.position.copy(mesh.position);
    hull.quaternion.copy(mesh.quaternion);
    hull.scale.copy(mesh.scale);
    hull.frustumCulled = mesh.frustumCulled;
    hull.userData = mesh.userData;
    return hull;
  }

  #paint(name: string, map: Texture | null): MeshBasicNodeMaterial {
    // rafters, pickets and quills are thin: their back is seen as well
    const material = new MeshBasicNodeMaterial({side: DoubleSide, name}) as Glowing;
    const paint: N = map ? (texture(map, uv()) as N).rgb : this.#weathered((attribute('color', 'vec4') as N).rgb);
    const moves = name === 'scavenger' || name === 'comber' || name === 'mower';
    const feet: N = vec3(own('x'), own('y'), own('z'));
    const dark: N = moves ? this.#shadeAt(feet) : float(0);
    // a comber is ink: the sun finds hardly anything on it
    const sunless: N = name === 'comber' ? dark.max(0.72) : dark;
    const tone: N = this.#light.shaded(paint, normalize(normalWorld), sunless);
    material.colorNode = this.#light.finish(tone, positionWorld);
    if (name === 'comber') {
      material.positionNode = this.#running(positionLocal);
      // the slit in the wedge of its head is the only pale thing about it
      const slit: N = smoothstep(0.42, 0.6, min(paint.r, paint.b));
      material.emissiveNode = color('#ffeeb0')
        .mul(slit)
        .mul(1.7)
        .add(color('#ff2fa0').mul(this.#light.sim).mul(paint.r).mul(0.8));
    } else {
      material.emissiveNode = vec3(0, 0, 0);
      if (!moves) {
        // the squares of the land come and go out there in the haze: a roof grows over the grass, and none of them pops up
        const at: N = modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz;
        const sunk: N = smoothstep(RISES[0], RISES[1], at.xz.distance(cameraPosition.xz));
        material.positionNode = (positionLocal as N).sub(vec3(0, sunk.mul(12), 0));
      }
    }
    return material;
  }

  /** Boards and tubes have no picture: streaks of dirt down along them, in two steps, give them the hand of the rest. */
  #weathered(paint: N): N {
    const dirt: N = mx_noise_float((positionWorld as N).mul(vec3(23, 1.7, 23)));
    return paint.mul(smoothstep(0.12, 0.2, dirt).mul(-0.32).add(1)).mul(smoothstep(-0.3, -0.38, dirt).mul(-0.3).add(1));
  }

  /** The run of a comber: its legs swing about their hips, its body winds like a snake, and its quills lie back. */
  #running(at: N): N {
    const beat: N = own('beat');
    const stretch: N = own('stretch');
    const moved: N = attribute('color', 'vec4');
    const hip: N = uv(1);
    const angle: N = sin(beat.add(moved.g).mul(2 * Math.PI))
      .mul(0.62)
      .mul(stretch)
      .mul(min(moved.r.mul(5), 1))
      .toVar();
    const from: N = vec3(at.x, at.y.sub(hip.y), at.z.sub(hip.x)).toVar();
    const swung: N = vec3(
      at.x,
      hip.y.add(from.y.mul(angle.cos())).sub(from.z.mul(angle.sin())),
      hip.x.add(from.y.mul(angle.sin())).add(from.z.mul(angle.cos())),
    );
    const leg: N = min(moved.r.mul(30), 1);
    const placed: N = at.mul(leg.oneMinus()).add(swung.mul(leg)).toVar();
    const wind: N = sin(placed.z.mul(1.75).add(beat.mul(2 * Math.PI)));
    const tail: N = smoothstep(1.2, -2, placed.z).mul(0.2).add(0.06);
    const back: N = moved.b.mul(moved.b);
    return placed.add(
      vec3(
        wind
          .mul(tail)
          .mul(stretch.mul(0.8).add(0.2))
          .add(
            sin(this.#light.time.mul(9).add(placed.z.mul(8)))
              .mul(0.03)
              .mul(moved.b),
          ),
        back.mul(-0.12).mul(stretch),
        back.mul(-0.4).mul(stretch),
      ),
    );
  }

  #outline(name: string): MeshBasicNodeMaterial {
    const material = new MeshBasicNodeMaterial({side: BackSide, name}) as Glowing;
    const width: N = distance(cameraPosition, positionWorld).mul(0.0012).clamp(0.004, 0.06);
    const at: N = name === 'comber' ? this.#running(positionLocal) : positionLocal;
    material.positionNode = at.add(normalize(normalLocal).mul(width));
    const sim: N = this.#light.sim;
    const line: N = name === 'comber' || name === 'scavenger' ? color('#ff2fa0') : color('#18c8ff');
    material.colorNode = this.#light.haze(color('#0b0a10').mul(sim.oneMinus()).add(line.mul(sim)));
    material.emissiveNode = line.mul(sim).mul(0.9);
    return material;
  }

  dispose(): void {
    for (const part of [...this.#painted.values(), ...this.#ink.values(), ...this.#pictures, ...this.#geometries]) part.dispose();
  }
}
