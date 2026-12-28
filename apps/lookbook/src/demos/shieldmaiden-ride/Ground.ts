import {TerrainMesh} from '@spearwolf/twopoint5d';
import {
  cameraPosition,
  color,
  distance,
  dot,
  exp,
  float,
  Fn,
  max,
  mix,
  normalize,
  normalWorld,
  positionLocal,
  positionWorld,
  smoothstep,
  vec2,
  vec3,
} from 'three/tsl';
import {
  type Box3,
  BufferAttribute,
  BufferGeometry,
  Frustum,
  Group,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  type PerspectiveCamera,
  type Vector3,
} from 'three/webgpu';
import {type Atmosphere, type N, PALETTE} from './atmosphere';
import {GRASS_REACH} from './Grass';
import {NEAR_VIEW} from './land';
import {PATH_EDGE, WATER_LEVEL} from './landscape';
import {fbm, smoothstep as step01} from './noise';
import type {Tracks} from './tracks';
import {causticsAt, UNDER_WATER, Water} from './Water';
import {TREE_VIEW} from './Woods';

const sight = new Frustum();
const seen = new Matrix4();

/** A crest where a noise passes its middle, 0 to 1, rounded at its very top so that no ring of the fan cuts a spike out of it. */
const crest = (noise: number): number => 1 - Math.sqrt((noise * 2 - 1) ** 2 + 0.006);

/** where the mountains rise out of the haze, and where they end */
const [FOOT, HORIZON] = [840, 4300];

/** The mountains on the horizon: a fan of rings around the rider that travels with them, as far things do. */
function mountainGeometry(): BufferGeometry {
  const around = 1080;
  const rings = 90;
  const position = new Float32Array((around + 1) * rings * 3);
  const index: number[] = [];
  for (let j = 0; j < rings; j++) {
    const r = FOOT + (HORIZON - FOOT) * (j / (rings - 1)) ** 1.4;
    for (let i = 0; i <= around; i++) {
      const angle = ((i % around) / around) * Math.PI * 2;
      const x = Math.sin(angle) * r;
      const z = Math.cos(angle) * r;
      // the crests wander: the noise is read at places pushed aside by another one
      const push = (fbm(x / 540 - 9, z / 540, 2, 613) - 0.5) * 420;
      const ridge = crest(fbm((x + push) / 980 + 3, (z - push) / 980 - 8, 2, 811));
      const crag = crest(fbm((x - push) / 330 + 13, z / 330, 2, 911));
      // valleys open between the massifs, and the plain runs out through them
      const massif = step01(0.3, 0.62, fbm(Math.sin(angle) * 2.3 + 7, Math.cos(angle) * 2.3, 2, 57));
      const rise = step01(FOOT, 3100, r) * (0.42 + 0.58 * massif);
      const peak = rise * (760 * ridge ** 1.7 + 170 * crag * ridge) * (0.55 + 0.75 * fbm(x / 1500, z / 1500 + 5, 2, 77));
      position.set([x, peak - 16, z], (j * (around + 1) + i) * 3);
      if (i < around && j < rings - 1) {
        const a = j * (around + 1) + i;
        const b = a + around + 1;
        index.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * The ground under the grass, the lakes and the mountains, all lit by the {@link Atmosphere}: a `TerrainMesh` paints the
 * land from the hooves to the horizon with one material; water and mountains travel with the rider.
 */
export class Ground extends Group {
  readonly water: Water;
  readonly #air: Atmosphere;
  readonly #land: TerrainMesh;
  readonly #mountains: Mesh<BufferGeometry, MeshBasicNodeMaterial>;
  /** the tiles of the land with a lake in them */
  readonly #wet = new Set<Box3>();

  constructor(air: Atmosphere, tracks: Tracks) {
    super();
    this.#air = air;
    this.#land = new TerrainMesh(air.land, groundMaterial(air, tracks));
    this.#land.renderOrder = UNDER_WATER;
    air.land.onTile = (box, arrived) => {
      if (arrived && box.min.y < WATER_LEVEL) this.#wet.add(box);
      else this.#wet.delete(box);
    };

    this.#mountains = new Mesh(mountainGeometry(), mountainMaterial(air));
    this.#mountains.renderOrder = UNDER_WATER;
    this.#mountains.frustumCulled = false;
    this.water = new Water(air, HORIZON / 2);
    this.water.mirrored.push(this);
    this.add(this.#land, this.#mountains, this.water);
  }

  /** Lays the land out for the eye and moves the horizon along. Called before every frame, once the land is worked out. */
  update(camera: PerspectiveCamera): void {
    this.#land.update(camera);
    this.#mountains.position.set(camera.position.x, 0, camera.position.z);
  }

  /** Draws the lakes, their mirror and what shimmers through them, if one of them is in the picture. Called before every frame, after {@link update}. */
  flood(camera: PerspectiveCamera, rider: Vector3, wading: number): void {
    sight.setFromProjectionMatrix(
      seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      camera.coordinateSystem,
    );
    this.water.visible = [...this.#wet].some((box) => sight.intersectsBox(box));
    if (this.water.visible) this.water.follow(camera, rider, wading);
  }

  override dispose(): void {
    this.#air.land.onTile = undefined;
    this.water.dispose();
    this.#land.dispose();
    this.#land.material.dispose();
    this.#mountains.geometry.dispose();
    this.#mountains.material.dispose();
    this.removeFromParent();
  }
}

/** The land in one material: near by it lies dark under the blades, farther out it is the grass, the paths and the woods itself. */
function groundMaterial(air: Atmosphere, tracks: Tracks): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({fog: false});
  material.colorNode = Fn(() => {
    const at: N = positionWorld;
    const xz: N = at.xz;
    const height: N = air.land.heightNode(xz).toVar();
    const soil: N = air.land.layerNode('soil', xz).toVar();
    const hoofed: N = tracks.at(xz).w;
    const away: N = distance(cameraPosition, at).toVar();
    const grain: N = air.noiseAt(xz.div(7)).toVar();
    const strokes: N = air.noiseAt(xz.div(23)).a;

    // the path: packed sand with darker patches, pebbles and a worn rim where the grass begins
    const fray = grain.b.sub(0.5).mul(0.09);
    // the shore is as bare; where the land is held coarsely a path would break up into blots
    const worn = soil.b.mul(smoothstep(NEAR_VIEW * 0.46, NEAR_VIEW * 0.38, away));
    const bare = max(worn, smoothstep(WATER_LEVEL + 3, WATER_LEVEL + 0.4, height));
    const path = smoothstep(PATH_EDGE - 0.02, PATH_EDGE + 0.015, bare.add(fray));
    const sand = mix(
      color(PALETTE.pathDark),
      color(PALETTE.path),
      smoothstep(0.2, 0.62, grain.g.mul(0.6).add(grain.b.mul(0.45))),
    );
    const pebbles = smoothstep(0.8, 0.86, air.noiseAt(xz.div(3.1)).b);
    const packed = mix(sand, vec3(0.62, 0.57, 0.5), pebbles.mul(0.55));

    const albedo: N = air.meadowColor(soil).toVar();
    // near the eye the blades cover the soil and leave the ground dark between them; far off the ground is the grass
    const covered = smoothstep(GRASS_REACH * 0.16, GRASS_REACH * 0.8, away);
    const under = albedo.mul(vec3(0.42, 0.54, 0.46));
    const top = albedo.mul(mix(0.9, 1.1, strokes)).mul(1.06);
    // behind the last trees that stand the woods are a colour of the land
    const crowns = air.noiseAt(xz.div(150)).toVar();
    const wooded = smoothstep(0.25, 0.7, air.land.layerNode('growth', xz).b.add(crowns.g.sub(0.5).mul(0.5)));
    const woods = mix(color('#2f7a52'), color('#4c9350'), crowns.b);
    const green: N = mix(
      mix(under, top, covered),
      woods,
      wooded.mul(smoothstep(TREE_VIEW * 0.36, TREE_VIEW * 0.48, away)),
    ).toVar();
    const base: N = mix(green, packed, path).toVar();
    // the prints of the hooves: soil laid bare, its rim in the light
    const print = smoothstep(0.12, 0.6, hoofed);
    base.assign(mix(base, mix(color(PALETTE.soil), packed.mul(0.62), path), print.mul(0.85)));

    // the bed of the lakes: pale sand in ripples with dark weed on it, and the strip the water has just left
    const depth: N = float(WATER_LEVEL).sub(height).toVar();
    const drowned = smoothstep(-0.1, 0.25, depth);
    const combed = air.noiseAt(vec2(xz.x.add(xz.y.mul(0.4)).div(6), xz.y.div(9)).add(grain.r.mul(0.12))).a;
    const weed = smoothstep(0.56, 0.7, air.noiseAt(xz.div(37)).g.mul(0.7).add(grain.b.mul(0.3))).mul(smoothstep(0.7, 2.2, depth));
    const silt = mix(mix(color('#e6cf9c'), color('#c9a873'), combed), vec3(0.6, 0.58, 0.52), pebbles.mul(0.7));
    base.assign(mix(base, mix(silt, color('#2f7455'), weed.mul(0.75)), drowned));
    base.mulAssign(mix(1, 0.72, smoothstep(-0.42, -0.2, depth).mul(smoothstep(0.3, 0, depth))));
    const normal = air.land.normalNode(xz);
    const lit = air
      .sunAt(at)
      .mul(float(1).sub(air.riderShadeAt(at)))
      .mul(smoothstep(0.02, 0.62, dot(normal, air.sun)))
      .toVar();
    const tone: N = air.light(base, lit).toVar();
    // the net of light under the waves, strongest in the shallows
    const net = causticsAt(air, xz)
      .mul(smoothstep(0.05, 0.6, depth))
      .mul(exp(depth.max(0).mul(-0.22)));
    tone.addAssign(vec3(0.62, 0.64, 0.5).mul(net).mul(lit.mul(0.85).add(0.1)));
    // the gusts run on beyond the last blade
    const wave = air.wind.gustNode(xz).mul(covered).mul(float(1).sub(path)).mul(lit.mul(0.75).add(0.12));
    tone.addAssign(vec3(0.34, 0.4, 0.16).mul(wave).mul(0.62));
    // seed heads read as a pale bloom from afar
    tone.assign(mix(tone, air.light(color(PALETTE.seed), lit), soil.g.mul(covered).mul(0.16)));
    return air.haze(tone, at);
  })() as never;
  return material;
}

function mountainMaterial(air: Atmosphere): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({fog: false});
  material.colorNode = Fn(() => {
    const at: N = positionWorld;
    const normal: N = normalize(normalWorld);
    // the mountains travel with the rider: their paint lies in their own space, or it would swim over them
    const own: N = positionLocal;
    const rough: N = air.noiseAt(own.xz.div(260)).toVar();
    // brushed down the slopes: the strokes of the noise run along its u
    const strokes: N = air.noiseAt(vec2(own.y.div(900), own.x.sub(own.z).div(1500))).a;
    const height = at.y.add(rough.r.sub(0.5).mul(120)).add(strokes.sub(0.5).mul(70));
    const steep = float(1).sub(normal.y);
    const meadow = mix(color(PALETTE.coolGrass), color(PALETTE.lushGrass), rough.g);
    const forest = mix(color('#2c7a5a'), color('#3f9560'), strokes);
    const rock = mix(color('#6f86a8'), color('#93a4bd'), strokes);
    const low = mix(meadow, forest, smoothstep(24, 60, height));
    const bare = mix(low, rock, smoothstep(120, 190, height.add(steep.mul(110))));
    const snow = smoothstep(300, 318, height.sub(steep.mul(210)));
    const albedo = mix(bare, vec3(0.94, 0.97, 1), snow);
    const facing: N = dot(normal, air.sun);
    // two steps, so that the ridges read as painted planes
    const lit = smoothstep(0.18, 0.26, facing)
      .mul(0.62)
      .add(smoothstep(0.5, 0.58, facing).mul(0.38));
    const shade = air.light(albedo, lit.mul(float(1).sub(air.cloudShadeAt(at.xz.div(2)).mul(0.5))));
    return air.haze(shade, at);
  })() as never;
  return material;
}
