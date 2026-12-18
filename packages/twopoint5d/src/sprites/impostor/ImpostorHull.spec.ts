import {float, vec3} from 'three/tsl';
import {DataTexture, FloatType, type Node, RGBAFormat, Texture} from 'three/webgpu';
import {describe, expect, test} from 'vitest';

import {impostorFixture} from '../../testing/impostorFixtures.js';
import {evaluateNode, samplesTexture, stubShaderContext, textureBasesOf} from '../../testing/spriteGraph.js';
import {defineSprite} from '../defineSprite.js';
import {Anchor} from '../features/Anchor.js';
import {Flip} from '../features/Flip.js';
import {InstancePosition} from '../features/InstancePosition.js';
import {NineSlice} from '../features/NineSlice.js';
import {QuadSize} from '../features/QuadSize.js';
import {Rotation} from '../features/Rotation.js';
import {Shear} from '../features/Shear.js';
import {TextureColor} from '../features/TextureColor.js';
import {Yaw} from '../features/Yaw.js';
import {FeatureSpritesMaterial} from '../FeatureSprites/FeatureSpritesMaterial.js';
import {gridBase} from '../GridBase.js';
import {QuadBase, type SpriteBase} from '../SpriteBase.js';
import {FrameOrder, LocalOrder, type SpriteFeature, type SpriteFrameNodes} from '../SpriteFeature.js';
import {HULL_BANDS, HULL_TEXELS} from '../cutHull.js';
import {ImpostorHull} from './ImpostorHull.js';
import {ImpostorSpriteKind} from './impostorKind.js';
import {ImpostorPlacement} from './ImpostorPlacement.js';
import {ImpostorScale} from './ImpostorScale.js';
import {ImpostorView} from './ImpostorView.js';

const STRIP = gridBase({columns: 1, rows: HULL_BANDS});
const IMPOSTOR = [InstancePosition, Yaw, ImpostorScale, ImpostorView, ImpostorHull, ImpostorPlacement];

// three cuts, no two values of them alike: line l is (y, left, right, 0), the last texel (top, left, right, bottom)
const RECORDS = 3;
const cutOf = (record: number) => ({
  lines: Array.from({length: HULL_BANDS + 1}, (_, l) => ({
    y: 0.9 - 0.2 * l - 0.01 * record,
    left: -0.5 - 0.03 * l - 0.001 * record,
    right: 0.4 + 0.05 * l + 0.002 * record,
  })),
  rectangle: {top: 0.95 - 0.01 * record, left: -0.8 - 0.01 * record, right: 0.85 + 0.01 * record, bottom: -0.75 + 0.01 * record},
});

const hull = new DataTexture(
  new Float32Array(
    Array.from({length: RECORDS}, (_, record) => {
      const {lines, rectangle} = cutOf(record);
      return [
        ...lines.flatMap(({y, left, right}) => [y, left, right, 0]),
        rectangle.top,
        rectangle.left,
        rectangle.right,
        rectangle.bottom,
      ];
    }).flat(),
  ),
  HULL_TEXELS,
  RECORDS,
  RGBAFormat,
  FloatType,
);

interface Vertex {
  line: number;
  side: 0 | 1;
  height: number;
  record?: number;
}

/** The frame after the stage, for one vertex of the base. */
const cutFrame = ({line, side, height, record = 1}: Vertex) => {
  const {impostor, ...rest} = impostorFixture();
  const before: SpriteFrameNodes = {
    ...rest,
    impostor: {
      ...impostor,
      height: float(height) as unknown as Node<'float'>,
      record: float(record) as unknown as Node<'float'>,
    },
  };
  const ctx = stubShaderContext(before, {uv: [side, line / HULL_BANDS]}, {impostorHulls: hull});
  return {before, after: ImpostorHull.frameStage!.transform(before, ctx), sampled: ctx.sampled};
};

const quadOf = (vertex: Vertex) => evaluateNode(cutFrame(vertex).after.impostor!.quad) as [number, number];

const VERTICES = Array.from({length: HULL_BANDS + 1}, (_, line) => [
  {line, side: 0 as const},
  {line, side: 1 as const},
]).flat();

const expectAt = ([x, y]: [number, number], expected: [number, number], what: string) => {
  expect(x, `${what}: x`).toBeCloseTo(expected[0], 6);
  expect(y, `${what}: y`).toBeCloseTo(expected[1], 6);
};

describe('ImpostorHull', () => {
  test('sits in the bands of the cut, and needs the view and the texture of the cuts', () => {
    expect(ImpostorHull.name).toBe('impostorHull');
    expect(ImpostorHull.requires).toEqual(['impostorView']);
    expect(Object.keys(ImpostorHull.textures!)).toEqual(['impostorHulls']);
    expect(ImpostorHull.frameStage!.order).toBe(FrameOrder.Hull);
    expect(ImpostorHull.local!.order).toBe(LocalOrder.Slice);
  });

  test.each([16, 400, Infinity])('%d pixels high, each line and side of the base lands on its line of the cut', (height) => {
    for (let record = 0; record < RECORDS; record++) {
      for (const {line, side} of VERTICES) {
        const {y, left, right} = cutOf(record).lines[line]!;
        expectAt(
          quadOf({line, side, height, record}),
          [side === 0 ? left : right, y],
          `cut ${record}, line ${line}, side ${side}`,
        );
      }
    }
  });

  test.each([15.9, 2, 0])('%d pixels high, the inner lines lie on the top of the rectangle', (height) => {
    for (let record = 0; record < RECORDS; record++) {
      const {top, left, right, bottom} = cutOf(record).rectangle;
      for (const {line, side} of VERTICES) {
        expectAt(
          quadOf({line, side, height, record}),
          [side === 0 ? left : right, line < HULL_BANDS ? top : bottom],
          `cut ${record}, line ${line}, side ${side}`,
        );
      }
    }
  });

  test('changes the quad alone, with one texture read', () => {
    const {before, after, sampled} = cutFrame({line: 3, side: 1, height: 100});

    expect({...after, impostor: {...after.impostor, quad: before.impostor!.quad}}).toEqual(before);
    expect(sampled).toEqual([{name: 'impostorHulls'}]);
  });

  test('moves the vertex to where the quad says, and keeps its z', () => {
    const {after} = cutFrame({line: 5, side: 0, height: 100});
    const local = ImpostorHull.local!.transform(vec3(0.5, 0.5, 0.25) as unknown as Node<'vec3'>, stubShaderContext(after));
    const [x, y] = evaluateNode(after.impostor!.quad) as [number, number];

    expect(evaluateNode(local)).toEqual([x / 2, y / 2, 0.25]);
  });

  test('refuses a frame without the pictures of an impostor', () => {
    const message = 'ImpostorHull: the frame holds no impostor — the kind or the pass needs ImpostorView';
    const ctx = stubShaderContext();
    expect(() => ImpostorHull.frameStage!.transform(ctx.frame, ctx)).toThrow(new Error(message));
    expect(() => ImpostorHull.local!.transform(vec3(0, 0, 0) as unknown as Node<'vec3'>, ctx)).toThrow(new Error(message));
  });

  describe('in a material', () => {
    test('reads the texture in the vertex graph alone, and one node serves the vertex and the fragments', () => {
      const textures = {impostorHulls: hull, impostorColor: new Texture(), impostorSurface: new Texture()};
      const material = new FeatureSpritesMaterial(ImpostorSpriteKind, {textures});
      const readsOf = (root: Node) => [...textureBasesOf(root)].filter(({value}) => value === hull);

      const [read, ...others] = readsOf(material.positionNode!);
      expect(read).toBeDefined();
      expect(others).toEqual([]);
      // the ray of a fragment starts at the moved vertex
      expect(readsOf(material.colorNode!)).toEqual([read]);
      material.dispose();
    });

    test('drops out without the texture: the vertices of the full square', () => {
      const kind = defineSprite({base: STRIP, features: IMPOSTOR});
      const without = defineSprite({base: STRIP, features: IMPOSTOR.filter((feature) => feature !== ImpostorHull)});
      const material = new FeatureSpritesMaterial(kind);
      const square = new FeatureSpritesMaterial(without);

      expect(samplesTexture(material.positionNode!, hull)).toBe(false);
      expect(textureBasesOf(material.positionNode!).size).toBe(0);
      material.setTexture('impostorHulls', hull);
      expect(samplesTexture(material.positionNode!, hull)).toBe(true);
      material.setTexture('impostorHulls', undefined);
      expect(textureBasesOf(material.positionNode!).size).toBe(textureBasesOf(square.positionNode!).size);
      material.dispose();
      square.dispose();
    });
  });

  describe('checkKind', () => {
    const define = (base: SpriteBase, features: readonly SpriteFeature[]) => defineSprite({base, features});

    test('takes the strip', () => {
      expect(() => define(STRIP, IMPOSTOR)).not.toThrow();
    });

    test.each([QuadBase, gridBase({columns: 8, rows: 1}), gridBase({columns: 1, rows: 4})])(
      'refuses the base $name and names the one it needs',
      (base) => {
        expect(() => define(base, IMPOSTOR)).toThrow(
          new Error(
            `defineSprite: feature "impostorHull": needs the base gridBase({columns: 1, rows: 8}), not "${base.name}" — build the kind on it: defineSprite({base: gridBase({columns: 1, rows: 8}), features})`,
          ),
        );
      },
    );

    test.each([
      [QuadSize, 'stretches the quad away from its pictures — leave it out, and size the sprite with its scale'],
      [Shear, 'slants the quad away from its pictures — leave it out, and slant the object before it is baked'],
      [Rotation, 'turns the quad away from its pictures — leave it out, and turn the sprite with its yaw'],
      [Anchor, 'shifts the quad away from its pictures — leave it out, and move the sprite with its position'],
      [Flip, 'mirrors a single picture, and this sprite blends three — leave it out, and turn the sprite with its yaw'],
    ])('refuses $name and says what to do instead', (feature, why) => {
      expect(() => define(STRIP, [...IMPOSTOR, feature])).toThrow(
        new Error(`defineSprite: feature "impostorHull": cannot stand beside feature "${feature.name}", which ${why}`),
      );
    });

    test('refuses NineSlice, which needs a base of its own', () => {
      // NineSlice requires QuadSize, which is refused as well: asked without it
      const features = [...IMPOSTOR, NineSlice, TextureColor];
      expect(() => ImpostorHull.checkKind!({base: STRIP, features})).toThrow(
        new Error(
          'cannot stand beside feature "nineSlice", which moves the same lines of the base — leave it out, and draw the panel with a kind of its own',
        ),
      );
    });
  });
});
