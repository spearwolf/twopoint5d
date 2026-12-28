import {
  Anchor,
  AtlasFrame,
  bendByWind,
  defineFeature,
  defineSprite,
  FeatureSprites,
  FlatPlacement,
  gridBase,
  InstancePosition,
  MeshOrder,
  QuadSize,
  Scatter,
  SpriteField,
  TextureColor,
  Tint,
  type Wind,
} from '@spearwolf/twopoint5d';
import {add, mul, sin, vec3} from 'three/tsl';
import {Color, CatmullRomCurve3, DoubleSide, Group, Mesh, MeshBasicMaterial, TubeGeometry, Vector3} from 'three/webgpu';
import {SeededRandom} from '../utils/seededRandom';
import type {Atlas} from './assets';
import {type Line, LINES, MASTS, NEIGHBOURS, pointOnLine, ROOFS} from './plan';
import type {N} from './print';

const WASHING = ['sheet', 'top', 'trousers', 'towel', 'hoodie', 'shirt', 'sheet', 'tarp'] as const;
const BANNERS = ['banner-red', 'banner-petrol', 'banner-red', 'banner-red'] as const;
/** the height of each piece of washing, in metres */
const LENGTH = {sheet: 1.35, top: 0.8, trousers: 1.15, towel: 1.1, hoodie: 0.95, shirt: 0.85, tarp: 1} as const;

/** What the wind takes along, for one `Wind`: washing and banners, masts, weeds. */
export class Soft extends Group {
  readonly #sprites: FeatureSprites<any>[] = [];
  readonly #weeds: SpriteField<any>;

  constructor(wind: Wind, {frames, texture: colorMap}: Atlas) {
    super();
    const material = {textures: {colorMap}, alphaTest: 0.5, side: DoubleSide} as const;
    const random = new SeededRandom(7);
    const frameOf = (name: string) => {
      const frame = frames.frame(name);
      if (frame == null) throw new Error(`Soft: the atlas has no "${name}"`);
      return frame;
    };

    // --- washing and banners: held where they hang, their lower end swings. A breeze of 0 in `bend` lets them
    // hang straight in the lull in which the storm turns
    const hanging = (bend: number, windHeight: number, capacity: number) =>
      new FeatureSprites(
        defineSprite({
          base: gridBase({columns: 2, rows: 8}),
          features: [
            InstancePosition,
            FlatPlacement,
            QuadSize,
            Anchor,
            AtlasFrame,
            TextureColor,
            Tint,
            bendByWind(wind, {weight: 'hang', bend: [0, bend]}),
            flutter(wind),
          ],
        }),
        {...material, capacity, uniforms: {windHeight}},
      );
    const pieces = (of: (line: Line) => boolean) => LINES.filter(of).reduce((sum, line) => sum + line.pieces, 0);
    const washing = hanging(
      1.5,
      1.2,
      pieces(({banners}) => !banners),
    );
    const banners = hanging(
      2.6,
      2.4,
      pieces(({banners: long}) => long === true),
    );

    for (const line of LINES) {
      for (let i = 0; i < line.pieces; i++) {
        const [x, y, z] = pointOnLine(line, (i + 0.5 + random.range(-0.22, 0.22)) / line.pieces);
        const sprite = (line.banners ? banners : washing).createSprite();
        if (sprite == null) throw new Error('Soft: no room for another piece on the line');
        const what = line.banners ? pick(BANNERS, random) : pick(WASHING, random);
        const frame = frameOf(what);
        const length = line.banners ? random.range(1.9, 2.6) : LENGTH[what as keyof typeof LENGTH] * random.range(0.92, 1.1);
        sprite.setFrame(frame);
        sprite.setAnchor(0.5, 0);
        sprite.setSize((length * frame.coords.width) / frame.coords.height, length);
        sprite.setPosition(x, y + 0.03, z);
        sprite.setColor(farther(z), 1);
      }
    }

    // --- masts: held at the foot, stiff, their tops nod
    const masts = new FeatureSprites(
      defineSprite({
        base: gridBase({columns: 1, rows: 8}),
        features: [
          InstancePosition,
          FlatPlacement,
          QuadSize,
          Anchor,
          AtlasFrame,
          TextureColor,
          Tint,
          bendByWind(wind, {weight: 'height', bend: [0, 0.95], sway: 0.08}),
        ],
      }),
      {...material, capacity: MASTS.length, uniforms: {windHeight: 4}},
    );
    for (const {x, z, height, kind} of MASTS) {
      const sprite = masts.createSprite();
      const frame = frameOf(`mast-${kind}`);
      sprite?.setFrame(frame);
      sprite?.setAnchor(0.5, 1);
      sprite?.setSize((height * frame.coords.width) / frame.coords.height, height);
      sprite?.setPosition(x, topAt(x, z), z);
      sprite?.setColor(farther(z), 1);
    }

    // --- weeds in the gutters and along the edges
    const weeds = defineSprite({
      base: gridBase({columns: 1, rows: 5}),
      features: [
        InstancePosition,
        FlatPlacement,
        QuadSize,
        Anchor,
        AtlasFrame,
        TextureColor,
        Tint,
        bendByWind(wind, {weight: 'height', bend: [0, 0.85]}),
      ],
    });
    this.#weeds = new SpriteField(weeds, {...material, chunkSize: 24, extent: 2, uniforms: {windHeight: 0.75}});
    const scatter = new Scatter({
      seed: 11,
      species: {weed: 1},
      density: {scale: 5, octaves: 2, clearings: 0.42},
      spacing: [0.22, 1.4],
      scale: {range: [0.6, 1.25]},
    });
    for (const [i, {left, right, back, front, top}] of [...ROOFS, ...NEIGHBOURS].entries()) {
      // on the roofs of the fight they keep to the ledge at the back and to the very edge
      const strips =
        i < 2
          ? [
              [back + 0.02, back + 0.4],
              [front - 0.07, front - 0.02],
            ]
          : [
              [front - 1.4, front - 0.05],
              [back + 2, front - 2.4],
            ];
      for (const [from = 0, to = 0] of strips) {
        const places = scatter.placesWithin(left + 0.2, from, right - 0.2, to).map((place) => ({...place, y: top}));
        this.#weeds.plant(places, (weed, place) => {
          const {scale, z} = place as (typeof places)[number];
          const frame = frameOf(`weed-${Math.floor(random.next() * 5)}`);
          const height = (scale ?? 1) * (i < 2 ? 0.55 : 0.85) * (frame.coords.height / 420);
          weed.setFrame(frame);
          weed.setAnchor(0.5, 1);
          weed.setSize((height * frame.coords.width) / frame.coords.height, height);
          weed.setColor(farther(z), 1);
        });
      }
    }

    this.#sprites.push(washing, banners, masts);
    this.add(this.#weeds, ...this.#sprites);
  }

  /** @param flutterTime grows faster in a storm: added up, so that a change of the strength makes nothing jump */
  update(flutterTime: number): void {
    if (!this.visible) return;
    const [washing, banners] = this.#sprites;
    washing?.setUniform('flutterTime', flutterTime);
    banners?.setUniform('flutterTime', flutterTime);
    for (const sprites of this.#sprites) sprites.update();
    this.#weeds.update();
  }

  override dispose(): void {
    for (const sprites of this.#sprites) sprites.dispose();
    this.#weeds.dispose();
    this.removeFromParent();
  }
}

/** The lines themselves: they hold still, one set for both winds. */
export class Lines extends Group {
  readonly #material = new MeshBasicMaterial({color: '#0a0d16'});
  readonly #tubes: TubeGeometry[];

  constructor() {
    super();
    this.#tubes = LINES.map((line) => {
      const points = Array.from({length: 13}, (_, i) => new Vector3(...pointOnLine(line, i / 12)));
      return new TubeGeometry(new CatmullRomCurve3(points), 24, 0.016, 4);
    });
    for (const tube of this.#tubes) this.add(new Mesh(tube, this.#material));
  }

  override dispose(): void {
    for (const tube of this.#tubes) tube.dispose();
    this.#material.dispose();
    this.removeFromParent();
  }
}

/**
 * A feature of the page beside `bendByWind()`: a ripple that runs down the cloth, across the wind and stronger in a
 * gust. It reads the same gust at the same place, so the cloth flaps while it is up and hangs quiet after it.
 */
const flutter = (wind: Wind) =>
  defineFeature({
    name: 'flutter',
    requires: ['instancePosition'],
    uniforms: {flutterTime: 0},
    mesh: {
      order: MeshOrder.Offset + 1,
      transform: (position, {attribute, uniform}) => {
        const foot: N = attribute<'vec3'>('instancePosition');
        const down: N = attribute<'vec2'>('uv').y;
        const gust: N = wind.gustNode(foot.xz);
        const phase: N = down.mul(7).sub(uniform<'float'>('flutterTime')).add(foot.x.mul(2.7));
        const way: N = mul(sin(phase), down.mul(down), gust.mul(wind.strengthNode).mul(0.2));
        return add(position, vec3(way, 0, way.mul(-0.8))) as never;
      },
    },
  });

/** The farther away, the more of the night lies before it. */
const farther = (z: number): Color => new Color().setScalar(Math.max(0.42, Math.min(0.92, 1.02 + z * 0.03)));

const topAt = (x: number, z: number): number =>
  [...ROOFS, ...NEIGHBOURS].find((r) => x >= r.left - 0.8 && x <= r.right + 0.8 && z <= r.front + 0.4 && z >= r.back - 0.4)
    ?.top ?? -1;

const pick = <T>(from: readonly T[], random: SeededRandom): T => from[Math.floor(random.next() * from.length)] as T;
