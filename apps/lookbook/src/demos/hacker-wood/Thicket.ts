import {
  AtlasFrame,
  AxisBillboardPlacement,
  defineFeature,
  defineSprite,
  Flip,
  type GroundShadowMap,
  gridBase,
  InstancePosition,
  MeshOrder,
  QuadSize,
  Scatter,
  type ScatterPlace,
  SpriteField,
  type SpriteFieldHandle,
  type SpriteKindApiOf,
  type TextureAtlas,
  type TextureAtlasFrame,
  TextureColor,
  wave,
} from '@spearwolf/twopoint5d';
import {add, mul, positionLocal, sin, vec3} from 'three/tsl';
import type {Node, Object3D, Texture} from 'three/webgpu';
import {atlasFrame} from '../utils/atlasFrame';
import {SeededRandom} from '../utils/seededRandom';
import {insideLane, laneDistance, PATH} from './cameraPath';
import type {Neighbour} from './freeSpot';
import type {NightLight} from './nightLight';
import {screenGlow} from './screenGlow';

/** the painted plants have soft edges; cut at half, so that the depth test sorts them and nothing must be sorted */
const ALPHA_TEST = 0.5;
/** a plant's foot is the middle of its bottom edge, a vine hangs from the middle of its top edge */
const ON_FOOT = [0.5, 0.5, 0, 0.5] as const;
const HANGING = [0.5, 0.5, 0, -0.5] as const;
/** the thicket stands this far out from the middle; the mist takes the rest */
const REACH = 46;
/** nothing grows within this many metres of the hacker, nor of the way of the camera */
const HACKER_ROOM = 3.4;
const LANE_ROOM = 0.7;
/** behind the lane the thicket is a wall that thins out over this many metres */
const WALL = 9;
/** the species vines hang from, both taller than any vine hangs high */
const HUNG = ['mawtree', 'clawtree'];
/** how much of the moonlight a shadow takes from a plant */
const DARKNESS = 0.93;

/** the scale a scatter gives a plant: the lowest of its kind at the first, the highest at the second */
const SCALE = [1, 2] as const;

/** The plants by the frames of `thicket.json`: how often each grows, and its height in metres from the lowest to the highest. */
const PLANTS = {
  grass: {weight: 34, height: [0.5, 1.1]},
  fern: {weight: 22, height: [0.7, 1.5]},
  thorns: {weight: 20, height: [0.6, 1.5]},
  agave: {weight: 12, height: [0.6, 1.3]},
  bramble: {weight: 11, height: [1.3, 3]},
} as const;
/** What stands out between them, far fewer. */
const ODDITIES = {
  'pale-0': {weight: 18, height: [0.8, 1.6]},
  'pale-1': {weight: 18, height: [0.8, 1.7]},
  skullcaps: {weight: 15, height: [0.7, 1.7]},
  bones: {weight: 9, height: [0.4, 0.75]},
  hand: {weight: 8, height: [0.8, 1.7]},
  eye: {weight: 9, height: [0.8, 1.6]},
  screen: {weight: 6, height: [0.6, 0.95]},
  screens: {weight: 5, height: [0.8, 1.3]},
  cables: {weight: 9, height: [0.7, 1.4]},
} as const;

type Looks = Readonly<Record<string, {readonly weight: number; readonly height: readonly [number, number]}>>;

/**
 * How tall a plant may grow at (`x`, `z`), as a share of its height: whole behind the lane, low between the lane and the
 * hacker, lower the nearer, so that nothing stands before the hacker.
 */
export function growthAt(x: number, z: number): number {
  if (!insideLane(x, z)) return 1;
  return 0.22 + 0.4 * Math.min(1, Math.max(0, (Math.hypot(x, z) - HACKER_ROOM) / (PATH.radius - HACKER_ROOM)));
}

/** How dense the thicket is at (`x`, `z`), from the noise `density`: none beside the hacker and on the lane, a wall behind it. */
export function thicketDensity(x: number, z: number, density: number): number {
  const r = Math.hypot(x, z);
  if (r < HACKER_ROOM || r > REACH) return 0;
  // the lane is a walk over 720 segments: out here, past the wall, it makes no difference
  const off = r > PATH.radius + PATH.swing + LANE_ROOM + WALL ? LANE_ROOM + WALL : laneDistance(x, z);
  if (off < LANE_ROOM) return 0;
  if (insideLane(x, z)) return density * 0.8;
  // the wall right behind the lane, thinning out into the mist
  return Math.min(1, density + 0.75 * Math.max(0, 1 - (off - LANE_ROOM) / WALL)) * (1 - 0.55 * (r / REACH));
}

/** four rows, so that a stem bends */
const BASE = gridBase({columns: 1, rows: 4});

/** A vine swings from where it hangs: its foot by `waveAmplitude` metres, its top not at all. */
const Swing = defineFeature({
  name: 'vineSwing',
  requires: ['instancePosition'],
  uniforms: {time: {value: 0, shared: true}, waveAmplitude: 1},
  mesh: {
    order: MeshOrder.Offset,
    transform: (position, {attribute, uniform}) => {
      const hung = attribute<'vec3'>('instancePosition');
      const down = hung.y.sub(position.y).div(4);
      const way = mul(sin(add(uniform<'float'>('time'), add(mul(hung.x, 0.7), hung.z))), uniform<'float'>('waveAmplitude'));
      return add(position, mul(vec3(0.8, 0, 0.6), mul(way, mul(down, down)))) as unknown as Node<'vec3'>;
    },
  },
});

/** the wind through what stands on the ground */
const Wind = wave({weight: 'top', axis: 'wind'});

const plantKind = (night: NightLight, shadows: GroundShadowMap, sway: typeof Wind) =>
  defineSprite({
    base: BASE,
    features: [
      InstancePosition,
      AxisBillboardPlacement,
      QuadSize,
      AtlasFrame,
      TextureColor,
      Flip,
      sway,
      screenGlow(
        'thicketLight',
        (paint, foot) => {
          const moon = mul(shadows.shadeAt(foot.xz as unknown as Node<'vec2'>), DARKNESS).oneMinus();
          return night.flat(paint, positionLocal as unknown as Node<'vec3'>, moon as unknown as Node<'float'>);
        },
        {rows: 26, bloom: 0.42},
      ),
    ],
  });

type PlantKind = ReturnType<typeof plantKind>;
type PlantField = SpriteField<SpriteKindApiOf<PlantKind>>;
type PlantHandle = SpriteFieldHandle<SpriteKindApiOf<PlantKind>>;

export interface ThicketOptions {
  /** `thicket.json` and `thicket.webp`; the texture stays the caller's */
  readonly atlas: TextureAtlas;
  readonly texture: Texture;
  readonly night: NightLight;
  /** the shadows of the trees, which darken a plant at its foot */
  readonly shadows: GroundShadowMap;
  /** the trees, vines hang from some of them */
  readonly trees: readonly Neighbour[];
}

/**
 * The thicket of the wood: thousands of painted plants that face the camera — dead grass, ferns, thorns, and between
 * them pale flowers, skulls on stalks, hands, eyes, bones and old monitors that still glow —, a wall behind the
 * camera's lane, and vines that hang from the trees. Bent by one wind, lit by the lamps beside them, cut at half their
 * alpha, so that nothing is sorted.
 */
export class Thicket {
  readonly #fields: readonly PlantField[];
  readonly #hanging: PlantField;
  /** the vines by the foot of the tree each hangs from */
  readonly #vines: {readonly x: number; readonly z: number; readonly vine: PlantHandle}[] = [];
  /** how many plants grew, the vines included */
  readonly count: number;

  constructor(scene: Object3D, {atlas, texture, night, shadows, trees}: ThicketOptions) {
    const random = new SeededRandom(20261222);
    const standing = plantKind(night, shadows, Wind);
    const field = this.#field(standing, texture, ON_FOOT);
    field.setUniform('waveFrequency', 0.5);
    field.setUniform('windDirection', 0.8, 0.6);
    const size = (plant: PlantHandle, frame: TextureAtlasFrame, height: number) => {
      // the quad stands for the untrimmed frame, so it takes the shape of sourceSize; half of them are mirrored
      const {w, h} = frame.data?.sourceSize ?? {w: frame.coords.width, h: frame.coords.height};
      plant.setFrame(frame);
      plant.flipX = random.next() < 0.5 ? 1 : 0;
      plant.setSize((height * w) / h, height);
    };
    let count = 0;
    const grow = (looks: Looks, scatter: Scatter) => {
      const frames = new Map(Object.keys(looks).map((name) => [name, atlasFrame(atlas, 'Thicket', name)]));
      for (const place of scatter.placesWithin(-REACH, -REACH, REACH, REACH) as readonly ScatterPlace[]) {
        const [low, high] = looks[place.species]!.height;
        size(
          field.createInstance(place.x, 0, place.z),
          frames.get(place.species)!,
          (low + (high - low) * (place.scale - SCALE[0])) * growthAt(place.x, place.z),
        );
        count++;
      }
    };
    const weights = (looks: Looks) => Object.fromEntries(Object.entries(looks).map(([name, {weight}]) => [name, weight]));
    grow(
      PLANTS,
      new Scatter({
        seed: 41,
        spacing: [0.34, 0.85],
        density: {scale: 5, fn: thicketDensity},
        groves: {size: 3.4, mix: 0.6, species: weights(PLANTS)},
        scale: {range: SCALE},
      }),
    );
    grow(
      ODDITIES,
      new Scatter({
        seed: 43,
        spacing: [1.4, 3],
        density: {scale: 9, fn: thicketDensity},
        species: weights(ODDITIES),
        scale: {range: SCALE},
      }),
    );

    // the vines hang among the branches, their ends over the visitor's head or down before the eyes
    const vines = this.#field(plantKind(night, shadows, Swing), texture, HANGING);
    const vine = atlasFrame(atlas, 'Thicket', 'vines');
    for (const {x, z, species} of trees) {
      if (!HUNG.includes(species ?? '') || laneDistance(x, z) > 20 || random.next() < 0.5) continue;
      const [away, angle] = [random.range(0.3, 1.5), random.range(0, 2 * Math.PI)];
      const at = [x + away * Math.cos(angle), z + away * Math.sin(angle)] as const;
      const hanging = vines.createInstance(at[0], random.range(6.5, 9), at[1]);
      size(hanging, vine, random.range(2.6, 4.6));
      this.#vines.push({x, z, vine: hanging});
      count++;
    }
    this.#hanging = vines;
    this.#fields = [field, vines];
    this.count = count;
    scene.add(...this.#fields);
  }

  #field(kind: PlantKind, texture: Texture, baseArgs: readonly [number, number, number, number]): PlantField {
    return new SpriteField(kind, {
      chunkSize: 12,
      extent: 5,
      textures: {colorMap: texture},
      alphaTest: ALPHA_TEST,
      baseArgs,
    });
  }

  /** Takes away the vine of the tree whose foot is at (`x`, `z`), if one hangs there: the tree goes elsewhere. */
  dropVine(x: number, z: number): void {
    const i = this.#vines.findIndex((hung) => Math.hypot(hung.x - x, hung.z - z) < 0.01);
    if (i >= 0) this.#hanging.freeInstance(this.#vines.splice(i, 1)[0]!.vine);
  }

  /** Sways the plants, held still while `still`; before every frame, `now` in seconds. */
  update(now: number, still: boolean): void {
    for (const field of this.#fields) {
      field.setUniform('time', still ? 0 : now);
      field.setUniform('waveAmplitude', still ? 0 : 0.07);
      field.update();
    }
  }

  /** Takes the thicket out of the scene and releases its fields; the texture stays the caller's. */
  dispose(): void {
    for (const field of this.#fields) {
      field.removeFromParent();
      field.dispose();
    }
  }
}
