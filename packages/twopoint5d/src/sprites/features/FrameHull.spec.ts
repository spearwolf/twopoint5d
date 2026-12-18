import {float, vec2, vec3, vec4} from 'three/tsl';
import {type DataTexture, FloatType, type Node, RGBAFormat, Texture} from 'three/webgpu';
import {afterEach, describe, expect, test, vi} from 'vitest';

import {FakeCanvas} from '../../testing/fakeCanvas.js';
import {areaOf, FLOATS, outside, readCut} from '../../testing/hullFixtures.js';
import {evaluateNode, samplesTexture, stubShaderContext, textureBasesOf} from '../../testing/spriteGraph.js';
import {FrameTable} from '../../texture/FrameTable.js';
import {TextureCoords} from '../../texture/TextureCoords.js';
import {HULL_BANDS, HULL_TEXELS} from '../cutHull.js';
import {defineSprite} from '../defineSprite.js';
import {FeatureSpritesMaterial} from '../FeatureSprites/FeatureSpritesMaterial.js';
import {gridBase} from '../GridBase.js';
import {QuadBase, type SpriteBase} from '../SpriteBase.js';
import {LocalOrder, type SpriteFeature, type SpriteFrameNodes, UvOrder} from '../SpriteFeature.js';
import {AtlasFrame} from './AtlasFrame.js';
import {FlatPlacement} from './FlatPlacement.js';
import {bakeFrameHulls, FrameHull} from './FrameHull.js';
import {InstancePosition} from './InstancePosition.js';
import {QuadSize} from './QuadSize.js';
import {TableFrame, tableFrame} from './TableFrame.js';
import {TextureColor} from './TextureColor.js';
import {Yaw} from './Yaw.js';

const STRIP = gridBase({columns: 1, rows: HULL_BANDS});
const FEATURES = [InstancePosition, FlatPlacement, QuadSize, TableFrame, FrameHull, TextureColor];

type Pixels = {data: Uint8ClampedArray; width: number; height: number};

/** An image of `width × height` clear pixels; `fill` sets the alpha of those it answers above 0 for. */
const imageOf = (width: number, height: number, fill: (x: number, y: number) => number = () => 0): Pixels => {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) data[(y * width + x) * 4 + 3] = fill(x, y);
  }
  return {data, width, height};
};

// a sheet of 64 × 32: at (0, 0) a frame of 32 × 32 whose lower left half is set, ◣, and an empty one beside it
const sheet = imageOf(64, 32, (x, y) => (x < 32 && x <= y ? 255 : 0));
const root = new TextureCoords(0, 0, 64, 32);
const TRIANGLE = new TextureCoords(root, 0, 0, 32, 32);
const EMPTY = new TextureCoords(root, 32, 0, 32, 32);

const cutsOf = (texture: DataTexture) => texture.image.data as Float32Array;

/** How far the middle of the pixel `(x, y)` of a frame `width × height` lies outside the cut of `entry`. */
const outsideOf = (cuts: Float32Array, entry: number, x: number, y: number, width: number, height: number) =>
  outside(cuts, entry * FLOATS, ((x + 0.5) / width) * 2 - 1, 1 - ((y + 0.5) / height) * 2);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('bakeFrameHulls()', () => {
  test('bakes the cuts of the entries one after the other, in floats, read texel for texel', () => {
    const texture = bakeFrameHulls(new FrameTable([TRIANGLE, EMPTY, TRIANGLE]), sheet);

    expect([texture.image.width, texture.image.height]).toEqual([3 * HULL_TEXELS, 1]);
    expect([texture.format, texture.type]).toEqual([RGBAFormat, FloatType]);
    expect(texture.name).toBe('twopoint5d.FrameHulls');
    expect(texture.version).toBeGreaterThan(0);
    expect(cutsOf(texture).subarray(2 * FLOATS)).toEqual(cutsOf(texture).subarray(0, FLOATS));
  });

  test('lays 204 cuts in a row, so that 2048 rows, which every device takes, hold 417 792 entries', () => {
    const texture = bakeFrameHulls(new FrameTable([...new Array<TextureCoords>(204).fill(EMPTY), TRIANGLE]), sheet);

    expect([texture.image.width, texture.image.height]).toEqual([2040, 2]);
    // the last entry starts the second row, and the rest of it stays empty
    expect(cutsOf(texture).subarray(204 * FLOATS, 205 * FLOATS)).toEqual(
      cutsOf(bakeFrameHulls(new FrameTable([TRIANGLE]), sheet)),
    );
    expect(
      cutsOf(texture)
        .subarray(205 * FLOATS)
        .every((value) => value === 0),
    ).toBe(true);
  });

  test('cuts a frame whose content is a triangle to a strip around it', () => {
    const cuts = cutsOf(bakeFrameHulls(new FrameTable([TRIANGLE]), sheet));

    for (let y = 0; y < 32; y++) {
      for (let x = 0; x <= y; x++) expect(outsideOf(cuts, 0, x, y, 32, 32), `pixel ${x}, ${y}`).toBe(0);
    }
    // a little more than half the square is set, and the strip leaves out most of the rest
    const area = areaOf(readCut(cuts));
    expect(area).toBeGreaterThan(528 / 1024);
    expect(area).toBeLessThan(0.65);
  });

  test('gives a frame without content a strip without area', () => {
    const cut = readCut(cutsOf(bakeFrameHulls(new FrameTable([EMPTY]), sheet)));
    expect(areaOf(cut)).toBe(0);
  });

  test('gives a frame without measures a strip without area', () => {
    const cut = readCut(cutsOf(bakeFrameHulls(new FrameTable([new TextureCoords(root, 2, 2, 0, 0)]), sheet)));
    expect(areaOf(cut)).toBe(0);
  });

  test('cuts a turned frame as the upright one: by the picture it draws', () => {
    // the frame of 12 × 8 upright at (0, 0), and turned by 90° clockwise at (12, 0), as TexturePacker lays it in
    const width = 12;
    const height = 8;
    const set = (x: number, y: number) => (x >= y && x < width - y / 2 ? 255 : 0);
    const image = imageOf(width + height, width, (x, y) => {
      if (x < width) return y < height ? set(x, y) : 0;
      // the pixel (px, py) of the upright frame lies at (width + height − 1 − py, px)
      return set(y, width + height - 1 - x);
    });
    const sheetRoot = new TextureCoords(0, 0, width + height, width);
    const upright = new TextureCoords(sheetRoot, 0, 0, width, height);
    const turned = new TextureCoords(sheetRoot, width, 0, height, width);
    turned.flip = TextureCoords.FLIP_DIAGONAL | TextureCoords.FLIP_VERTICAL;

    const cuts = cutsOf(bakeFrameHulls(new FrameTable([upright, turned]), image));

    expect(areaOf(readCut(cuts))).toBeLessThan(0.9);
    for (let k = 0; k < FLOATS; k++) expect(cuts[FLOATS + k], `float ${k}`).toBeCloseTo(cuts[k]!, 6);
  });

  describe('a trimmed frame', () => {
    // the sprite of 8 × 8 of the triangle, trimmed by the packer to the rows 2 to 6 and the columns 1 to 5 of it:
    // the margins [1/8, 2/8, 2/8, 1/8], four of them different
    const trimmedSheet = imageOf(5, 5, (x, y) => (x <= y + 1 ? 255 : 0));
    const trimmed = {
      coords: new TextureCoords(new TextureCoords(0, 0, 5, 5), 0, 0, 5, 5),
      data: {spriteSourceSize: {x: 1, y: 2, w: 5, h: 5}, sourceSize: {w: 8, h: 8}},
    };
    const cuts = cutsOf(bakeFrameHulls(new FrameTable([trimmed]), trimmedSheet));

    test('is cut on the untrimmed sprite, around its content', () => {
      for (let y = 0; y < 5; y++) {
        for (let x = 0; x <= Math.min(y + 1, 4); x++) {
          expect(outsideOf(cuts, 0, x + 1, y + 2, 8, 8), `pixel ${x}, ${y} of the frame`).toBe(0);
        }
      }
    });

    test('within the part of the sprite the frame covers', () => {
      const {lines, rectangle} = readCut(cuts);
      for (const {y, left, right} of lines) {
        expect(y).toBeLessThanOrEqual(1 - 2 * (2 / 8) + 1e-6);
        expect(y).toBeGreaterThanOrEqual(-1 + 2 * (1 / 8) - 1e-6);
        expect(left).toBeGreaterThanOrEqual(-1 + 2 * (1 / 8) - 1e-6);
        expect(right).toBeLessThanOrEqual(1 - 2 * (2 / 8) + 1e-6);
      }
      expect(rectangle.top).toBeCloseTo(1 - 2 * (2 / 8), 6);
      expect(rectangle.bottom).toBeCloseTo(-1 + 2 * (1 / 8), 6);
    });
  });

  test('counts a pixel below the alpha test as empty, by default every pixel whose alpha is above 0', () => {
    const faint = imageOf(4, 4, (x) => (x === 1 ? 1 : x === 2 ? 100 : 0));
    const frame = new TextureCoords(new TextureCoords(0, 0, 4, 4), 0, 0, 4, 4);
    const widthOf = (alphaTest?: number) => {
      const {lines} = readCut(cutsOf(bakeFrameHulls(new FrameTable([frame]), faint, alphaTest === undefined ? {} : {alphaTest})));
      return lines[0]!.right - lines[0]!.left;
    };
    // a column is half a unit of the quad wide, and the cut is grown by half of that on either side
    expect(widthOf()).toBeCloseTo(1.5, 6);
    expect(widthOf(0.2)).toBeCloseTo(1, 6);
    expect(widthOf(0.5)).toBe(0);
    expect(widthOf(0)).toBeCloseTo(2, 6);
  });

  test('grows the content of a narrow frame by half a texel at least, as far as a linear filter reaches', () => {
    // 4 × 64: 64 cells across 4 texels, 16 to a texel; the content is the column 1
    const narrow = imageOf(4, 64, (x) => (x === 1 ? 255 : 0));
    const frame = new TextureCoords(new TextureCoords(0, 0, 4, 64), 0, 0, 4, 64);
    const {lines} = readCut(cutsOf(bakeFrameHulls(new FrameTable([frame]), narrow)));
    // the column lies from -0.5 to 0 of the quad, half a texel is 0.25
    expect(lines[4]!.left).toBeCloseTo(-0.75, 6);
    expect(lines[4]!.right).toBeCloseTo(0.25, 6);
  });

  describe('reads an image other than its pixels in a canvas', () => {
    const stubCanvas = (context2d = true) => {
      const canvases: FakeCanvas[] = [];
      const getImageData = vi.fn(() => ({data: sheet.data}));
      vi.stubGlobal(
        'OffscreenCanvas',
        class extends FakeCanvas {
          constructor(width: number, height: number) {
            super(width, height);
            canvases.push(this);
            Object.assign(this.context, {getImageData});
            if (!context2d) this.context2d = null;
          }
        },
      );
      return {canvases, getImageData};
    };
    const pixelCuts = cutsOf(bakeFrameHulls(new FrameTable([TRIANGLE]), sheet));

    test.each([
      ['an image element', {naturalWidth: 64, naturalHeight: 32, width: 1, height: 1}],
      ['a video', {videoWidth: 64, videoHeight: 32, width: 1, height: 1}],
      ['a video frame', {displayWidth: 64, displayHeight: 32}],
      ['a bitmap', {width: 64, height: 32}],
    ])('%s, at its own measures', (_, image) => {
      const {canvases, getImageData} = stubCanvas();

      const cuts = cutsOf(bakeFrameHulls(new FrameTable([TRIANGLE]), image as unknown as CanvasImageSource));

      expect(cuts).toEqual(pixelCuts);
      expect(canvases[0]!.context.callsOf('drawImage')[0]!.args).toEqual([image, 0, 0]);
      expect(getImageData).toHaveBeenCalledExactlyOnceWith(0, 0, 64, 32);
      // the canvas lets go of its pixels at once
      expect([canvases[0]!.width, canvases[0]!.height]).toEqual([0, 0]);
    });

    test('and says so where the canvas gives no 2D context', () => {
      const {canvases} = stubCanvas(false);
      expect(() => bakeFrameHulls(new FrameTable([TRIANGLE]), {width: 64, height: 32} as unknown as CanvasImageSource)).toThrow(
        new Error('bakeFrameHulls: an OffscreenCanvas gave no 2D context to read the pixels of the image in'),
      );
      expect([canvases[0]!.width, canvases[0]!.height]).toEqual([0, 0]);
    });

    test('refuses an image without measures yet', () => {
      expect(() =>
        bakeFrameHulls(new FrameTable([TRIANGLE]), {naturalWidth: 0, naturalHeight: 0} as unknown as CanvasImageSource),
      ).toThrow(new Error('bakeFrameHulls: the image has no measures, 0 × 0 — wait until it has loaded: await image.decode()'));
    });
  });

  describe('refuses', () => {
    test.each([
      [{}, '{}'],
      [null, 'null'],
      ['table', '"table"'],
    ])('a table of %o, which is no FrameTable', (table, shown) => {
      expect(() => bakeFrameHulls(table as never, sheet)).toThrow(
        new TypeError(
          `bakeFrameHulls: table must be a FrameTable, got ${shown} — FrameTable.fromAtlas(atlas) or new FrameTable(frames)`,
        ),
      );
    });

    test.each([
      [{data: new Uint8ClampedArray(12), width: 2, height: 2}],
      [{data: new Uint8Array(16), width: 2, height: 2}],
      [{data: new Uint8ClampedArray(16), width: 2.5, height: 2}],
      [{data: new Uint8ClampedArray(0), width: 0, height: 0}],
      [null],
      [7],
    ])('pixels that are not four bytes a pixel of their measures: %o', (image) => {
      expect(() => bakeFrameHulls(new FrameTable([TRIANGLE]), image as never)).toThrow(
        /^bakeFrameHulls: the pixels must be \{data, width, height\}: a Uint8ClampedArray of four bytes a pixel, row by row from the top, as getImageData\(\) answers them — got /,
      );
    });

    test('an image smaller than the atlas its frames come from', () => {
      expect(() => bakeFrameHulls(new FrameTable([EMPTY, TRIANGLE]), imageOf(32, 32))).toThrow(
        new RangeError(
          'bakeFrameHulls: the image is 32 × 32 pixels, and entry 0 of the table lies in one of 64 × 32 — hand in the image the frames were cut from',
        ),
      );
    });

    test('a table of more entries than 2048 rows hold', () => {
      expect(() => bakeFrameHulls(new FrameTable(new Array<TextureCoords>(417_793).fill(EMPTY)), sheet)).toThrow(
        new RangeError(
          'bakeFrameHulls: a table of 417793 entries — the cuts of at most 417792 fit into 2048 rows, which every device takes; split the table',
        ),
      );
    });

    test('takes an image larger than its atlas: the frames lie where their tex coords say', () => {
      const twice = imageOf(128, 64, (x, y) => (x < 64 && x <= y ? 255 : 0));
      expect(() => bakeFrameHulls(new FrameTable([TRIANGLE]), twice)).not.toThrow();
    });

    test.each([
      ['options of 5', 5, new TypeError('bakeFrameHulls: the options must be an object, {alphaTest?}, got 5')],
      ['options that are a list', [], new TypeError('bakeFrameHulls: the options must be an object, {alphaTest?}, got []')],
      [
        'an alphaTest above 1',
        {alphaTest: 1.5},
        new RangeError('bakeFrameHulls: alphaTest must be a number from 0 to 1, got 1.5'),
      ],
      [
        'an alphaTest below 0',
        {alphaTest: -0.1},
        new RangeError('bakeFrameHulls: alphaTest must be a number from 0 to 1, got -0.1'),
      ],
      [
        'an alphaTest of NaN',
        {alphaTest: Number.NaN},
        new RangeError('bakeFrameHulls: alphaTest must be a number from 0 to 1, got NaN'),
      ],
      [
        'an alphaTest that is a string',
        {alphaTest: '0.5'},
        new RangeError('bakeFrameHulls: alphaTest must be a number from 0 to 1, got "0.5"'),
      ],
    ])('%s', (_, options, error) => {
      expect(() => bakeFrameHulls(new FrameTable([TRIANGLE]), sheet, options as never)).toThrow(error);
    });
  });
});

describe('FrameHull', () => {
  const hulls = bakeFrameHulls(new FrameTable([EMPTY, TRIANGLE]), sheet);
  const cut = readCut(cutsOf(hulls), FLOATS);

  interface Vertex {
    line: number;
    side: 0 | 1;
  }

  /** The context of a stage for one vertex of the strip, of a frame of entry 1. */
  const contextOf = ({line, side}: Vertex, frame: Partial<SpriteFrameNodes> = {}) =>
    stubShaderContext(
      {texCoords: vec4(0, 0, 1, 1) as unknown as Node<'vec4'>, entry: float(1) as unknown as Node<'float'>, ...frame},
      {uv: [side, line / HULL_BANDS]},
      {frameHulls: hulls},
    );

  /** Where the cut puts a vertex on the untrimmed sprite, as a uv: x to the right, y down. */
  const pointOf = ({line, side}: Vertex) => {
    const {y, left, right} = cut.lines[line]!;
    return [((side === 0 ? left : right) + 1) / 2, (1 - y) / 2] as const;
  };

  const VERTICES = Array.from({length: HULL_BANDS + 1}, (_, line) => [
    {line, side: 0 as const},
    {line, side: 1 as const},
  ]).flat();

  const expectNear = (actual: number[], expected: readonly number[], what: string) => {
    expect(actual.length, what).toBe(expected.length);
    actual.forEach((value, k) => expect(value, `${what}: ${k}`).toBeCloseTo(expected[k]!, 6));
  };

  test('moves the lines of the strip in the local quad and in the uv, and needs the texture of the cuts', () => {
    expect(FrameHull.name).toBe('frameHull');
    expect(FrameHull.textures).toEqual({frameHulls: {needsImage: true}});
    expect(FrameHull.local!.order).toBe(LocalOrder.Slice);
    expect(FrameHull.uv!.order).toBe(UvOrder.Slice);
  });

  test('moves each vertex of the strip onto its line of the cut, from wherever it stands', () => {
    for (const vertex of VERTICES) {
      // the vertex as the base lays it out, moved further by an anchor or the baseArgs
      const [u, v] = [vertex.side, vertex.line / HULL_BANDS];
      const position = [u - 0.5 + 0.3, 0.5 - v - 0.2, 0.25];
      const moved = FrameHull.local!.transform(vec3(...position) as unknown as Node<'vec3'>, contextOf(vertex));
      const [x, y] = pointOf(vertex);
      expectNear(
        evaluateNode(moved) as number[],
        [x - 0.5 + 0.3, 0.5 - y - 0.2, 0.25],
        `line ${vertex.line}, side ${vertex.side}`,
      );
    }
  });

  test('moves the uv along, by as much', () => {
    for (const vertex of VERTICES) {
      const [u, v] = [vertex.side, vertex.line / HULL_BANDS];
      // the uv of an earlier stage, shifted
      const uv = FrameHull.uv!.transform(vec2(u + 0.1, v) as unknown as Node<'vec2'>, contextOf(vertex));
      const [x, y] = pointOf(vertex);
      expectNear(evaluateNode(uv) as number[], [x + 0.1, y], `line ${vertex.line}, side ${vertex.side}`);
    }
  });

  test('on a trimmed frame it starts from where the trim shift put the vertex, and takes the margins out of the uv', () => {
    const trim = [0.125, 0.25, 0.25, 0.125] as const;
    const frame = {trim: vec4(...trim) as unknown as Node<'vec4'>};
    const vertex = {line: 3, side: 1 as const};
    const [u, v] = [1, 3 / HULL_BANDS];
    const placed = [trim[0] + u * (1 - trim[0] - trim[2]), trim[1] + v * (1 - trim[1] - trim[3])];
    const [x, y] = pointOf(vertex);

    const position = FrameHull.local!.transform(
      vec3(placed[0]! - 0.5, 0.5 - placed[1]!, 0) as unknown as Node<'vec3'>,
      contextOf(vertex, frame),
    );
    const uv = FrameHull.uv!.transform(vec2(u, v) as unknown as Node<'vec2'>, contextOf(vertex, frame));

    expectNear(evaluateNode(position) as number[], [x - 0.5, 0.5 - y, 0], 'the position');
    expectNear(
      evaluateNode(uv) as number[],
      [(x - trim[0]) / (1 - trim[0] - trim[2]), (y - trim[1]) / (1 - trim[1] - trim[3])],
      'the uv',
    );
  });

  test('mirrors the cut with the image', () => {
    const mirrorOf = (x: number, y: number) => ({mirror: vec2(x, y) as unknown as Node<'vec2'>});
    const placedAt = ({line, side}: Vertex, frame: Partial<SpriteFrameNodes>) => {
      const position = vec3(side - 0.5, 0.5 - line / HULL_BANDS, 0) as unknown as Node<'vec3'>;
      return (evaluateNode(FrameHull.local!.transform(position, contextOf({line, side}, frame))) as number[]).slice(0, 2);
    };

    for (const vertex of VERTICES) {
      const [x, y] = pointOf({line: vertex.line, side: vertex.side === 0 ? 1 : 0});
      expectNear(placedAt(vertex, mirrorOf(1, 0)), [0.5 - x, 0.5 - y], `left for right, line ${vertex.line}`);
      const [across, below] = pointOf({line: HULL_BANDS - vertex.line, side: vertex.side});
      expectNear(placedAt(vertex, mirrorOf(0, 1)), [across - 0.5, below - 0.5], `top for bottom, line ${vertex.line}`);
    }
  });

  test('hands the uv on as a varying: worked out per vertex, a color source that reads it per fragment reads it right', () => {
    const uv = FrameHull.uv!.transform(vec2(0, 0) as unknown as Node<'vec2'>, contextOf({line: 2, side: 1}));
    expect((uv as unknown as {isVaryingNode?: boolean}).isVaryingNode).toBe(true);
  });

  test('leaves a frame that comes from no table as it is', () => {
    const ctx = stubShaderContext(undefined, {uv: [1, 0.5]}, {frameHulls: hulls});
    const position = vec3(0.5, 0, 0) as unknown as Node<'vec3'>;
    const uv = vec2(1, 0.5) as unknown as Node<'vec2'>;
    expect(FrameHull.local!.transform(position, ctx)).toBe(position);
    expect(FrameHull.uv!.transform(uv, ctx)).toBe(uv);
    expect(ctx.sampled).toEqual([]);
  });

  describe('in a material', () => {
    const kind = defineSprite({base: STRIP, features: FEATURES});
    const textures = () => ({colorMap: new Texture(), frameTable: new FrameTable([EMPTY, TRIANGLE]).bakeDataTexture()});

    test('reads the cut for the position and for the uv of the color', () => {
      const material = new FeatureSpritesMaterial(kind, {textures: {...textures(), frameHulls: hulls}});
      expect(samplesTexture(material.positionNode!, hulls)).toBe(true);
      expect(samplesTexture(material.colorNode!, hulls)).toBe(true);
      material.dispose();
    });

    test('drops out without the texture: the full quad', () => {
      const without = defineSprite({base: STRIP, features: FEATURES.filter((feature) => feature !== FrameHull)});
      const material = new FeatureSpritesMaterial(kind, {textures: textures()});
      const quad = new FeatureSpritesMaterial(without, {textures: textures()});

      expect(textureBasesOf(material.positionNode!).size).toBe(textureBasesOf(quad.positionNode!).size);
      material.setTexture('frameHulls', hulls);
      expect(samplesTexture(material.positionNode!, hulls)).toBe(true);
      material.dispose();
      quad.dispose();
    });
  });

  describe('checkKind', () => {
    const define = (base: SpriteBase, features: readonly SpriteFeature[]) => defineSprite({base, features});

    test('takes the strip with TableFrame, and with a form of tableFrame() with views', () => {
      expect(() => define(STRIP, FEATURES)).not.toThrow();
      expect(() =>
        define(STRIP, [InstancePosition, FlatPlacement, QuadSize, Yaw, tableFrame({views: 8}), FrameHull, TextureColor]),
      ).not.toThrow();
    });

    test.each([QuadBase, gridBase({columns: 3, rows: 3}), gridBase({columns: 1, rows: 4})])(
      'refuses the base $name and names the one it needs',
      (base) => {
        expect(() => define(base, FEATURES)).toThrow(
          new Error(
            `defineSprite: feature "frameHull": needs the base gridBase({columns: 1, rows: 8}), not "${base.name}" — build the kind on it: defineSprite({base: gridBase({columns: 1, rows: 8}), features})`,
          ),
        );
      },
    );

    test('refuses a kind whose frame comes from no table', () => {
      expect(() => define(STRIP, [InstancePosition, FlatPlacement, QuadSize, AtlasFrame, FrameHull, TextureColor])).toThrow(
        new Error(
          'defineSprite: feature "frameHull": cuts the frames of a frame table, and the kind holds no TableFrame — add TableFrame, or tableFrame({views}) for frames with views',
        ),
      );
    });
  });
});
