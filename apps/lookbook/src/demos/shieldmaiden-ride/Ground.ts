import {
  type IMap2DTileCoords,
  type IMapTileFactory,
  Map2D,
  Map2DTileRenderer,
  RectangularVisibilityArea,
} from '@spearwolf/twopoint5d';
import {
  attribute,
  cameraPosition,
  color,
  distance,
  dot,
  exp,
  float,
  Fn,
  max,
  mix,
  modelWorldMatrix,
  normalize,
  normalWorld,
  positionGeometry,
  positionLocal,
  positionWorld,
  smoothstep,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import {
  BufferAttribute,
  BufferGeometry,
  Frustum,
  Group,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  type Object3D,
  type PerspectiveCamera,
  Sphere,
  Vector2,
  Vector3,
} from 'three/webgpu';
import {type Atmosphere, type N, PALETTE} from './atmosphere';
import {GRASS_REACH} from './Grass';
import {LAND_TILE, LAND_VIEW, type Land, type LandTile} from './Land';
import {heightAt, PATH_EDGE, warmthAt, WATER_LEVEL, woodedAt} from './landscape';
import {fbm, smoothstep as step01} from './noise';
import type {Trail} from './Trail';
import {causticsAt, UNDER_WATER, Water} from './Water';

const sight = new Frustum();
const seen = new Matrix4();
const ball = new Sphere();

const FINE = 64;
const COARSE = 16;
/** tiles nearer than this are drawn fine */
const FINE_WITHIN = 200;
/** how far the skirt of a tile hangs down */
const SKIRT = 1.5;

/** One tile of the grid all tiles near by share: its heights come out of the map of the land, in the vertex stage. */
function gridGeometry(cells: number): BufferGeometry {
  // the rim of the grid is there twice, the second time hanging down as a skirt that closes the cracks to a coarser neighbour
  const side = cells + 3;
  const position = new Float32Array(side * side * 3);
  const index = new Uint32Array((side - 1) * (side - 1) * 6);
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) {
      const rim = i === 0 || j === 0 || i === side - 1 || j === side - 1;
      const u = Math.min(cells, Math.max(0, i - 1)) / cells;
      const v = Math.min(cells, Math.max(0, j - 1)) / cells;
      position.set([u * LAND_TILE, rim ? -SKIRT : 0, v * LAND_TILE], (j * side + i) * 3);
    }
  }
  let k = 0;
  for (let j = 0; j < side - 1; j++) {
    for (let i = 0; i < side - 1; i++) {
      const a = j * side + i;
      index.set([a, a + side, a + 1, a + 1, a + side, a + side + 1], k);
      k += 6;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setIndex(new BufferAttribute(index, 1));
  // no tile rises farther than this over its middle
  geometry.boundingSphere = new Sphere(new Vector3(LAND_TILE / 2, 0, LAND_TILE / 2), LAND_TILE * 0.75 + 12);
  return geometry;
}

/** The side of a tile of the far country, in metres, and its quads along a side. */
const FAR_TILE = 320;
const FAR_CELLS = 20;
/** the far country is laid out over this square around the rider; behind it the mountains stand */
const FAR_VIEW = 3300;

/** One tile of the far country: coarse, its heights and its colour worked out once, a little under the land near by. */
function farGeometry(col: number, row: number): BufferGeometry {
  const side = FAR_CELLS + 1;
  const step = FAR_TILE / FAR_CELLS;
  const position = new Float32Array(side * side * 3);
  const normal = new Float32Array(side * side * 3);
  const country = new Float32Array(side * side * 2);
  const index: number[] = [];
  const height = new Float32Array((side + 2) ** 2);
  for (let j = 0; j < side + 2; j++) {
    for (let i = 0; i < side + 2; i++)
      height[j * (side + 2) + i] = heightAt(col * FAR_TILE + (i - 1) * step, row * FAR_TILE + (j - 1) * step);
  }
  const up = new Vector3();
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) {
      const c = (j + 1) * (side + 2) + i + 1;
      const k = j * side + i;
      const x = col * FAR_TILE + i * step;
      const z = row * FAR_TILE + j * step;
      position.set([i * step, height[c]! - 0.7, j * step], k * 3);
      up.set(
        (height[c - 1]! - height[c + 1]!) / (2 * step),
        1,
        (height[c - side - 2]! - height[c + side + 2]!) / (2 * step),
      ).normalize();
      normal.set([up.x, up.y, up.z], k * 3);
      country.set([warmthAt(x, z), woodedAt(x, z)], k * 2);
      if (i < FAR_CELLS && j < FAR_CELLS) index.push(k, k + side, k + 1, k + 1, k + side, k + side + 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('normal', new BufferAttribute(normal, 3));
  geometry.setAttribute('country', new BufferAttribute(country, 2));
  geometry.setIndex(index);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

/** The far country as the tiles of a `Map2D`, a few worked out in every frame. */
class FarCountry implements IMapTileFactory<Mesh> {
  readonly #material: MeshBasicNodeMaterial;
  readonly #pending = new Map<Mesh, {col: number; row: number}>();
  /** holds the tiles where they are; the node of the renderer moves with the center of the map */
  readonly root = new Group();

  constructor(material: MeshBasicNodeMaterial) {
    this.#material = material;
  }

  addToNode(_node: Object3D): void {}
  removeFromNode(_node: Object3D): void {}
  updateTile(): void {}
  update(): void {}

  createTile({view}: IMap2DTileCoords): Mesh {
    const tile = new Mesh(undefined, this.#material);
    tile.position.set(view.left, 0, view.top);
    tile.renderOrder = UNDER_WATER;
    this.#pending.set(tile, {col: Math.round(view.left / FAR_TILE), row: Math.round(view.top / FAR_TILE)});
    return tile;
  }

  destroyTile(tile: Mesh): void {
    this.#pending.delete(tile);
    tile.removeFromParent();
    tile.geometry.dispose();
  }

  work(ms: number): void {
    const until = performance.now() + ms;
    for (const [tile, {col, row}] of this.#pending) {
      this.#pending.delete(tile);
      tile.geometry = farGeometry(col, row);
      this.root.add(tile);
      if (performance.now() >= until) return;
    }
  }

  get settled(): boolean {
    return this.#pending.size === 0;
  }
}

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

/** The meshes of a tile near by, one of which is drawn. */
interface NearTile {
  readonly x: number;
  readonly z: number;
  readonly wet: boolean;
  readonly fine: Mesh;
  readonly coarse: Mesh;
}

/**
 * The ground under the grass, the far country, the lakes and the mountains, all lit by the {@link Atmosphere}. Near by it
 * draws the tiles of the {@link Land}; the far country is a `Map2D` of its own with larger tiles; water and mountains
 * travel with the rider.
 */
export class Ground extends Group {
  readonly #land: Land;
  readonly #tiles = new Map<LandTile, NearTile>();
  readonly #grids: Record<'fine' | 'coarse', BufferGeometry>;
  readonly #ground: MeshBasicNodeMaterial;
  readonly #materials: MeshBasicNodeMaterial[] = [];
  readonly #geometries: BufferGeometry[] = [];
  readonly #farMap = new Map2D();
  readonly #far: FarCountry;
  readonly #farTiles: Map2DTileRenderer;
  readonly #mountains: Mesh;
  readonly water: Water;
  /** the square the tiles near by cover, as its middle, which the far country leaves out */
  readonly #middle = uniform(new Vector2());

  constructor(land: Land, air: Atmosphere, trail: Trail) {
    super();
    this.#land = land;
    this.#ground = this.#own(groundMaterial(air, trail));
    this.#grids = {fine: this.#shape(gridGeometry(FINE)), coarse: this.#shape(gridGeometry(COARSE))};
    land.onReady = (tile) => this.#lay(tile);
    land.onGone = (tile) => this.#lift(tile);

    this.#far = new FarCountry(this.#own(farMaterial(air, this.#middle)));
    this.#farTiles = new Map2DTileRenderer(this.#far);
    this.#farMap.tileWidth = this.#farMap.tileHeight = FAR_TILE;
    this.#farMap.visibilitor = new RectangularVisibilityArea(FAR_VIEW, FAR_VIEW);
    this.#farMap.addTileRenderer(this.#farTiles);
    this.add(this.#far.root);

    this.#mountains = new Mesh(this.#shape(mountainGeometry()), this.#own(mountainMaterial(air)));
    this.#mountains.renderOrder = UNDER_WATER;
    this.#mountains.frustumCulled = false;
    this.water = new Water(air, HORIZON / 2, (xz) => nearBy(xz, this.#middle));
    this.water.mirrored.push(this);
    this.add(this.#mountains, this.water);
  }

  #own(material: MeshBasicNodeMaterial): MeshBasicNodeMaterial {
    this.#materials.push(material);
    return material;
  }

  #shape<T extends BufferGeometry>(geometry: T): T {
    this.#geometries.push(geometry);
    return geometry;
  }

  #lay(tile: LandTile): void {
    const x = tile.col * LAND_TILE;
    const z = tile.row * LAND_TILE;
    const y = this.#land.height(x + LAND_TILE / 2, z + LAND_TILE / 2);
    const [fine, coarse] = [this.#grids.fine, this.#grids.coarse].map((grid) => {
      const mesh = new Mesh(grid, this.#ground);
      mesh.position.set(x, y, z);
      mesh.renderOrder = UNDER_WATER;
      mesh.visible = false;
      this.add(mesh);
      return mesh;
    });
    this.#tiles.set(tile, {x: x + LAND_TILE / 2, z: z + LAND_TILE / 2, wet: tile.wet, fine: fine!, coarse: coarse!});
  }

  #lift(tile: LandTile): void {
    const near = this.#tiles.get(tile);
    this.#tiles.delete(tile);
    near?.fine.removeFromParent();
    near?.coarse.removeFromParent();
  }

  /** whether the far country stands as far as the eye reaches */
  get settled(): boolean {
    return this.#far.settled;
  }

  /** Draws the tiles near `eye` fine and the others coarse, lays the far country out and moves the horizon along. Called before every frame. */
  update(eye: Vector3, ms: number): void {
    for (const {x, z, fine, coarse} of this.#tiles.values()) {
      const near = Math.hypot(x - eye.x, z - eye.z) < FINE_WITHIN;
      fine.visible = near;
      coarse.visible = !near;
    }
    this.#farMap.centerX = eye.x;
    this.#farMap.centerY = eye.z;
    this.#farMap.update();
    this.#far.work(ms);
    this.#middle.value.set(eye.x, eye.z);
    this.#mountains.position.set(eye.x, 0, eye.z);
  }

  /** Draws the lakes, their mirror and what shimmers through them, if one of them is in the picture. Called before every frame, after {@link update}. */
  flood(camera: PerspectiveCamera, rider: Vector3, wading: number): void {
    sight.setFromProjectionMatrix(
      seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      camera.coordinateSystem,
    );
    const shows = (tile: Mesh): boolean =>
      sight.intersectsSphere(ball.copy(tile.geometry.boundingSphere!).translate(tile.position));
    this.water.visible =
      [...this.#tiles.values()].some(({wet, fine}) => wet && shows(fine)) ||
      (this.#far.root.children as Mesh[]).some((tile) => tile.geometry.boundingBox!.min.y < WATER_LEVEL - 1 && shows(tile));
    if (this.water.visible) this.water.follow(camera, rider, wading);
  }

  override dispose(): void {
    this.#land.onReady = this.#land.onGone = undefined;
    this.water.dispose();
    this.#farTiles.dispose();
    this.#farMap.dispose();
    for (const geometry of this.#geometries) geometry.dispose();
    for (const material of this.#materials) material.dispose();
    this.removeFromParent();
  }
}

/** Whether a place lies within the land near by, whose tiles are held in the maps: 1 inside, falling to 0 over its outermost metres. */
const nearBy = (xz: N, middle: N): N => {
  const off: N = xz.sub(middle).abs();
  return smoothstep(LAND_VIEW / 2 - 6, LAND_VIEW / 2 - 30, max(off.x, off.y));
};

/** The far country: meadow and wood by their colours alone. Where the land near by lies it is not drawn. */
function farMaterial(air: Atmosphere, middle: N): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({fog: false, alphaTest: 0.5});
  const country: N = attribute('country', 'vec2');
  material.opacityNode = float(1).sub(nearBy((positionWorld as N).xz, middle));
  material.colorNode = Fn(() => {
    const at: N = positionWorld;
    const strokes: N = air.noiseAt(at.xz.div(150));
    const meadow = air
      .meadowColor(vec2(country.x, 0))
      .mul(mix(0.9, 1.1, strokes.r))
      .mul(1.06);
    const wood = mix(color('#2f7a52'), color('#4c9350'), strokes.b);
    const albedo = mix(meadow, wood, smoothstep(0.25, 0.7, country.y.add(strokes.g.sub(0.5).mul(0.5))));
    const shore = smoothstep(WATER_LEVEL + 2.4, WATER_LEVEL + 0.8, at.y);
    const lit = float(1)
      .sub(air.cloudShadeAt(at.xz).mul(0.8))
      .mul(smoothstep(0.02, 0.62, dot(normalize(normalWorld), air.sun)));
    return air.haze(air.light(mix(albedo, color(PALETTE.path), shore), lit), at);
  })() as never;
  return material;
}

function groundMaterial(air: Atmosphere, trail: Trail): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({fog: false});
  // the grid takes its heights from the land; a tile stands at the height of its middle, for the culling
  const place: N = (modelWorldMatrix as N).mul(vec4(positionGeometry, 1));
  const middle: N = (modelWorldMatrix as N).mul(vec4(0, 0, 0, 1));
  material.positionNode = vec3(
    positionGeometry.x,
    air.landAt(place.xz).x.sub(middle.y).add(positionGeometry.y),
    positionGeometry.z,
  );
  material.colorNode = Fn(() => {
    const at: N = positionWorld;
    const xz: N = at.xz;
    const land: N = air.landAt(xz).toVar();
    const meadow: N = air.meadowAt(xz).toVar();
    const tread: N = trail.at(xz).toVar();
    const away: N = distance(cameraPosition, at).toVar();
    const grain: N = air.noiseAt(xz.div(7)).toVar();
    const strokes: N = air.noiseAt(xz.div(23)).a;

    // the path: packed sand with darker patches, pebbles and a worn rim where the grass begins
    const fray = grain.b.sub(0.5).mul(0.09);
    const path = smoothstep(PATH_EDGE - 0.02, PATH_EDGE + 0.015, meadow.b.add(fray));
    const sand = mix(
      color(PALETTE.pathDark),
      color(PALETTE.path),
      smoothstep(0.2, 0.62, grain.g.mul(0.6).add(grain.b.mul(0.45))),
    );
    const pebbles = smoothstep(0.8, 0.86, air.noiseAt(xz.div(3.1)).b);
    const packed = mix(sand, vec3(0.62, 0.57, 0.5), pebbles.mul(0.55));

    const albedo: N = air.meadowColor(meadow).toVar();
    // near the eye the blades cover the soil and leave the ground dark between them; far off the ground is the grass
    const covered = smoothstep(GRASS_REACH * 0.16, GRASS_REACH * 0.8, away);
    const under = albedo.mul(vec3(0.42, 0.54, 0.46));
    const top = albedo.mul(mix(0.9, 1.1, strokes)).mul(1.06);
    const green: N = mix(under, top, covered).toVar();
    const base: N = mix(green, packed, path).toVar();
    // the prints of the hooves: soil laid bare, its rim in the light
    const print = smoothstep(0.12, 0.6, tread.w);
    base.assign(mix(base, mix(color(PALETTE.soil), packed.mul(0.62), path), print.mul(0.85)));

    // the bed of the lakes: pale sand in ripples with dark weed on it, and the strip the water has just left
    const depth: N = float(WATER_LEVEL).sub(land.x).toVar();
    const drowned = smoothstep(-0.1, 0.25, depth);
    const combed = air.noiseAt(vec2(xz.x.add(xz.y.mul(0.4)).div(6), xz.y.div(9)).add(grain.r.mul(0.12))).a;
    const weed = smoothstep(0.56, 0.7, air.noiseAt(xz.div(37)).g.mul(0.7).add(grain.b.mul(0.3))).mul(smoothstep(0.7, 2.2, depth));
    const silt = mix(mix(color('#e6cf9c'), color('#c9a873'), combed), vec3(0.6, 0.58, 0.52), pebbles.mul(0.7));
    base.assign(mix(base, mix(silt, color('#2f7455'), weed.mul(0.75)), drowned));
    base.mulAssign(mix(1, 0.72, smoothstep(-0.42, -0.2, depth).mul(smoothstep(0.3, 0, depth))));
    const normal = air.normalOf(land);
    const lit = air
      .sunAt(xz)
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
    const wave = air.gustAt(xz).mul(covered).mul(float(1).sub(path)).mul(lit.mul(0.75).add(0.12));
    tone.addAssign(vec3(0.34, 0.4, 0.16).mul(wave).mul(0.62));
    // seed heads read as a pale bloom from afar
    tone.assign(mix(tone, air.light(color(PALETTE.seed), lit), meadow.g.mul(covered).mul(0.16)));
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
