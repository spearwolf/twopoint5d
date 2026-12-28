import type {Terrain} from '@spearwolf/twopoint5d';
import {
  attribute,
  cameraPosition,
  clamp,
  color,
  cross,
  distance,
  dot,
  float,
  Fn,
  max,
  min,
  mix,
  modelWorldMatrix,
  normalize,
  positionGeometry,
  pow,
  select,
  smoothstep,
  step,
  varyingProperty,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import {
  BufferAttribute,
  type BufferGeometry,
  type Camera,
  DoubleSide,
  Frustum,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  Sphere,
  Vector3,
} from 'three/webgpu';
import {type Atmosphere, type N, PALETTE} from './atmosphere';
import {PATH_EDGE, WATER_LEVEL} from './landscape';
import type {Tracks} from './tracks';
import {SeededRandom} from '../utils/seededRandom';

/** One ring of grass: patches of one size and one blade, from `from` to `to` metres around the camera. */
interface Ring {
  /** the side of a patch, in metres */
  readonly patch: number;
  readonly from: number;
  readonly to: number;
  /** the blades of a patch where the grass stands thickest */
  readonly blades: number;
  /** the pieces a blade bends in */
  readonly segments: number;
}

/** blades to the square metre at the feet of the camera */
const DENSITY = 420;
/** the density falls to `(1 + d / FALL)^-POWER` of that at `d` metres */
const FALL = 13;
const POWER = 1.75;
/** the grass ends here, the ground carries its colour and its waves on */
export const GRASS_REACH = 300;

const densityAt = (d: number): number => (1 + d / FALL) ** -POWER;

const RINGS: readonly Ring[] = [
  {patch: 8, from: 0, to: 36, blades: Math.round(DENSITY * 64), segments: 5},
  {patch: 24, from: 36, to: 108, blades: Math.round(DENSITY * 576 * densityAt(19)), segments: 3},
  {patch: 72, from: 108, to: GRASS_REACH, blades: Math.round(DENSITY * 5184 * densityAt(72)), segments: 2},
];

/** The strip of one blade: x from -1 to 1 across it, y from 0 at the root to 1 at the tip. */
function bladeStrip(segments: number): {position: BufferAttribute; index: BufferAttribute} {
  const position: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < segments; i++) {
    position.push(-1, i / segments, 0, 1, i / segments, 0);
    const a = i * 2;
    if (i < segments - 1) index.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    else index.push(a, a + 1, a + 2);
  }
  position.push(0, 1, 0);
  return {position: new BufferAttribute(new Float32Array(position), 3), index: new BufferAttribute(new Uint16Array(index), 1)};
}

function patchGeometry({patch, blades, segments}: Ring, seed: number): InstancedBufferGeometry {
  const random = new SeededRandom(seed);
  const geometry = new InstancedBufferGeometry();
  const strip = bladeStrip(segments);
  geometry.setAttribute('position', strip.position);
  geometry.setIndex(strip.index);
  const place = new Float32Array(blades * 4);
  const look = new Float32Array(blades * 4);
  // a jittered grid, dealt out in random order: the first k blades of a patch cover it evenly for every k
  const side = Math.ceil(Math.sqrt(blades));
  const cells = Array.from({length: side * side}, (_, i) => i);
  for (let i = cells.length - 1; i > 0; i--) {
    const j = Math.floor(random.next() * (i + 1));
    [cells[i], cells[j]] = [cells[j]!, cells[i]!];
  }
  for (let i = 0; i < blades; i++) {
    const cell = cells[i]!;
    place[i * 4] = (((cell % side) + random.next()) / side - 0.5) * patch;
    place[i * 4 + 1] = ((Math.floor(cell / side) + random.next()) / side - 0.5) * patch;
    place[i * 4 + 2] = i / blades;
    place[i * 4 + 3] = random.next();
    for (let k = 0; k < 4; k++) look[i * 4 + k] = random.next();
  }
  geometry.setAttribute('bladePlace', new InstancedBufferAttribute(place, 4));
  geometry.setAttribute('bladeLook', new InstancedBufferAttribute(look, 4));
  geometry.instanceCount = blades;
  geometry.boundingSphere = new Sphere(new Vector3(), patch);
  return geometry;
}

/**
 * The prairie, blade by blade. Every blade takes colour, light and shadow of the ground at its root, so that
 * hundreds of thousands of them read as one soft surface; the gusts bend it and light it with the same number,
 * so that the wind is seen running over the land. The blades thin out with the distance and widen as they do,
 * each growing out of the ground and never popping up.
 *
 * Patches are laid out anew around the camera in every frame; their blades never leave the GPU.
 */
export class Grass extends Group {
  readonly #land: Terrain;
  readonly #patches: {ring: Ring; base: number; geometry: BufferGeometry; pool: Mesh[]}[] = [];
  readonly #materials: MeshBasicNodeMaterial[] = [];
  readonly #frustum = new Frustum();
  readonly #matrix = new Matrix4();
  readonly #sphere = new Sphere();
  /** scales the number of blades, 1 all of them */
  density = 1;
  /** the blades handed to the GPU for this frame */
  bladeCount = 0;

  constructor(atmosphere: Atmosphere, tracks: Tracks) {
    super();
    this.#land = atmosphere.land;
    RINGS.forEach((ring, i) => {
      const base = i === 0 ? 1 : ring.blades / (DENSITY * ring.patch * ring.patch);
      const material = grassMaterial(atmosphere, tracks, ring, base);
      this.#materials.push(material);
      this.#patches.push({ring, base, geometry: patchGeometry(ring, 4711 + i), pool: []});
    });
  }

  /** Lays the patches out around the camera. Called before every frame. */
  update(camera: Camera): void {
    camera.updateMatrixWorld();
    this.#frustum.setFromProjectionMatrix(this.#matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const {x: cx, y: cy, z: cz} = camera.position;
    this.bladeCount = 0;
    this.#patches.forEach(({ring, base, geometry, pool}, r) => {
      const {patch, from, to, blades} = ring;
      let used = 0;
      const reach = Math.ceil(to / patch);
      const mx = Math.floor(cx / patch);
      const mz = Math.floor(cz / patch);
      for (let j = mz - reach; j <= mz + reach; j++) {
        for (let i = mx - reach; i <= mx + reach; i++) {
          const x = (i + 0.5) * patch;
          const z = (j + 0.5) * patch;
          // the ring a patch belongs to is told by the patch of the coarsest grid it lies in, so rings meet without a gap
          const nearest = Math.hypot(Math.max(0, Math.abs(x - cx) - patch / 2), Math.max(0, Math.abs(z - cz) - patch / 2));
          if (!this.#belongs(r, x, z, cx, cz, from, to)) continue;
          const y = this.#land.height(x, z);
          if (y < WATER_LEVEL - 2) continue;
          this.#sphere.center.set(x, y, z);
          this.#sphere.radius = patch * 0.75 + 2;
          if (!this.#frustum.intersectsSphere(this.#sphere)) continue;
          let mesh = pool[used];
          if (mesh === undefined) {
            mesh = new Mesh(geometry, this.#materials[r]!);
            mesh.frustumCulled = false;
            mesh.matrixAutoUpdate = false;
            pool.push(mesh);
            this.add(mesh);
          }
          used++;
          mesh.visible = true;
          mesh.matrix.makeTranslation(x, y, z);
          mesh.matrixWorldNeedsUpdate = true;
          const thick = Math.min(1, densityAt(Math.max(0, Math.hypot(nearest, Math.max(0, cy - y - 3)))) / base);
          const count = Math.max(1, Math.ceil(blades * thick * this.density));
          (mesh as unknown as {count: number}).count = count;
          this.bladeCount += count;
        }
      }
      for (let i = used; i < pool.length; i++) pool[i]!.visible = false;
    });
  }

  /** Whether the patch of ring `r` around `(x, z)` is drawn by that ring: the coarse cell around it decides. */
  #belongs(r: number, x: number, z: number, cx: number, cz: number, from: number, to: number): boolean {
    const outer = (ring: number): boolean => {
      // is the cell of `ring + 1`'s grid around the place within reach of ring `ring`?
      const next = RINGS[ring + 1];
      const cell = next?.patch ?? RINGS[ring]!.patch;
      const mx = (Math.floor(x / cell) + 0.5) * cell;
      const mz = (Math.floor(z / cell) + 0.5) * cell;
      return Math.hypot(mx - cx, mz - cz) < RINGS[ring]!.to;
    };
    if (r === 0) return outer(0);
    if (r === 1) return !outer(0) && outer(1);
    return !outer(1) && Math.hypot(x - cx, z - cz) < to + from * 0;
  }

  override dispose(): void {
    for (const {geometry} of this.#patches) geometry.dispose();
    for (const material of this.#materials) material.dispose();
    this.removeFromParent();
  }
}

function grassMaterial(air: Atmosphere, tracks: Tracks, ring: Ring, base: number): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({side: DoubleSide, fog: false});

  const place: N = attribute('bladePlace', 'vec4');
  const look: N = attribute('bladeLook', 'vec4');
  const across: N = positionGeometry.x;
  const t: N = positionGeometry.y;

  // the vertex stage works the colour out along with the place; the fragment only reads it
  const bladeTone: N = varyingProperty('vec3', 'bladeTone');

  const built: N = Fn(() => {
    const origin: N = modelWorldMatrix.mul(vec4(0, 0, 0, 1)).xyz.toVar();
    // every patch mirrors the same blades its own way
    const cell = origin.xz.div(ring.patch).floor();
    const dice = cell.x.mul(12.9898).add(cell.y.mul(78.233)).sin().mul(43758.5453).fract().toVar();
    const mirrorX = step(0.5, dice).mul(2).sub(1);
    const mirrorZ = step(0.5, dice.mul(7.13).fract()).mul(2).sub(1);
    const swap = step(0.5, dice.mul(31.7).fract());
    const offset = place.xy.mul(vec2(mirrorX, mirrorZ));
    const root: N = origin.xz.add(mix(offset, offset.yx, swap)).toVar();

    const height: N = air.land.heightNode(root).toVar();
    const soil: N = air.land.layerNode('soil', root).toVar();
    const growth: N = air.land.layerNode('growth', root).toVar();
    const tread: N = tracks.at(root).toVar();
    const ground: N = vec3(root.x, height, root.y).toVar();
    const away: N = distance(cameraPosition, ground).toVar();

    // the thinning: a blade stands while its rank lies within the density of its distance
    const thick: N = min(float(1).add(away.div(FALL)).pow(-POWER).div(base), 1).toVar();
    const stands = smoothstep(0, 0.22, thick.sub(place.z).div(thick).add(0.02));
    // none grows out to the horizon, and none stands right before the eye
    const rim = smoothstep(GRASS_REACH, GRASS_REACH * 0.72, away).mul(smoothstep(0.7, 2.4, away));

    // clumps share a height, and one blade in some is the stalk of a seed head
    const seedy: N = step(look.x, soil.g.mul(0.045).add(0.003)).toVar();
    const crush: N = clamp(tread.z, 0, 1).toVar();
    const tall: N = growth.r
      .mul(smoothstep(PATH_EDGE + 0.045, PATH_EDGE - 0.1, soil.b))
      .mul(smoothstep(WATER_LEVEL + 0.4, WATER_LEVEL + 3, height))
      .mul(mix(0.62, 1.08, growth.g))
      .mul(mix(0.72, 1.18, look.y))
      .mul(mix(1, 1.5, seedy))
      .mul(stands.mul(rim))
      .mul(float(1).sub(crush.mul(0.84)))
      .add(0.001)
      .toVar();

    // the wind: a lean of rest, the gust, a sway in the calm between, the flutter of the tip
    const gust: N = air.wind.gustNode(root).toVar();
    const strength: N = air.wind.strengthNode;
    const phase = look.z.mul(6.28);
    const sway = air.time.mul(1.7).add(dot(root, air.wind.directionNode).mul(-0.35)).add(phase.mul(0.35)).sin();
    const flutter = air.time.mul(look.w.mul(5).add(9)).add(phase).sin();
    const push = strength
      .mul(0.35)
      .add(0.3)
      .add(gust.mul(strength.mul(0.75).add(0.55)))
      .add(sway.mul(0.09))
      .add(flutter.mul(gust.mul(0.1).add(0.025)));
    const own = vec2(phase.cos(), phase.sin()).mul(look.y.mul(0.42).add(0.12));
    const trodden = tread.xy.mul(1.75);
    const bend: N = (air.wind.directionNode as N)
      .mul(push)
      .mul(float(1).sub(crush.mul(0.6)))
      .add(own)
      .add(trodden)
      .toVar();
    const angle: N = clamp(bend.length(), 0.02, 1.75).toVar();
    const lean: N = bend.div(bend.length().max(0.001)).toVar();

    // an arc of the blade's length: the harder it bends the lower its tip, and it never stretches
    const turn = angle.mul(t);
    const out = float(1).sub(turn.cos()).div(angle).mul(tall);
    const up = turn.sin().div(angle).mul(tall);

    // half its own way, half towards the camera: no blade is seen on its edge
    const toCamera = normalize(cameraPosition.xz.sub(root));
    const facing = vec2(toCamera.y.negate(), toCamera.x);
    const side2: N = vec2(phase.mul(1.7).cos(), phase.mul(1.7).sin());
    const side: N = normalize(mix(side2.mul(dot(side2, facing).sign()), facing, 0.62));
    const width = max(float(0.0105).div(thick.mul(base).pow(0.42)), away.mul(0.00058)).mul(mix(0.75, 1.25, look.w));
    const leaf = float(1).sub(t.pow(1.8));
    const ear = max(
      smoothstep(0.62, 0.78, t)
        .mul(smoothstep(1.02, 0.86, t))
        .mul(0.72),
      0.2,
    );
    const half = width.mul(select(seedy.greaterThan(0.5), ear, leaf)).mul(stands);

    const at: N = vec3(
      root.x.add(lean.x.mul(out)).add(side.x.mul(across).mul(half)),
      height.add(up).sub(0.02),
      root.y.add(lean.y.mul(out)).add(side.y.mul(across).mul(half)),
    ).toVar();

    // --- the colour, worked out per vertex: a blade is too thin to need more ----------------------------
    const normal: N = air.land.normalNode(root).toVar();
    const blade = normalize(cross(vec3(side.x, 0, side.y), vec3(lean.x.mul(turn.sin()), turn.cos(), lean.y.mul(turn.sin()))));
    const rounded = normalize(mix(normal, blade.mul(blade.y.sign()), 0.22));
    const sunlit: N = air
      .sunAt(ground)
      .mul(float(1).sub(air.riderShadeAt(at)))
      .toVar();
    const facingSun = smoothstep(0.02, 0.62, dot(rounded, air.sun));
    const lit: N = sunlit.mul(facingSun).toVar();
    const albedo: N = air.meadowColor(soil).toVar();
    // tufts of their own tone every few metres, and every blade a little beside its tuft
    const tuft = air.noiseAt(root.div(38)).level(0).b;
    albedo.mulAssign(mix(0.74, 1.16, tuft).mul(mix(0.84, 1.14, look.z)));
    const shaded = air.light(albedo, lit);
    const foot = air.light(albedo.mul(vec3(0.36, 0.5, 0.44)), lit.mul(0.6));
    const tip: N = shaded
      .mul(1.06)
      .add(vec3(0.05, 0.045, 0).mul(lit))
      .toVar();
    // far off the roots are hidden behind the next blades
    const rise = smoothstep(0.08, 1, t.add(smoothstep(20, 150, away).mul(0.45)));
    const tone: N = mix(foot, tip, rise).toVar();
    // the wave of light the gust drags over the field: the bent blades show the sky their flanks
    tone.addAssign(vec3(0.34, 0.4, 0.16).mul(gust).mul(t.mul(t)).mul(lit.mul(0.75).add(0.12)).mul(0.95));
    // against the sun the tips glow through
    const view = normalize(at.sub(cameraPosition));
    const through = pow(max(dot(view, air.sun), 0), 5)
      .mul(t)
      .mul(sunlit);
    tone.addAssign(vec3(0.5, 0.56, 0.12).mul(through).mul(0.55));
    // the seed heads, pale and dry
    const dry = smoothstep(0.52, 0.7, t).mul(seedy);
    tone.assign(mix(tone, air.light(color(PALETTE.seed), lit.mul(0.8).add(0.2)), dry.mul(0.88)));
    // trodden grass lies in its own shade
    tone.mulAssign(float(1).sub(crush.mul(0.36)));

    bladeTone.assign(air.haze(tone, at));
    return at.sub(origin);
  })();

  material.positionNode = built;
  material.colorNode = bladeTone;
  return material;
}
