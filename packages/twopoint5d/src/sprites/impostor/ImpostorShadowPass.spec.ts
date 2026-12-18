import {vec3} from 'three/tsl';
import {DataTexture, type Node, Texture} from 'three/webgpu';
import {describe, expect, test} from 'vitest';

import {impostorFixture} from '../../testing/impostorFixtures.js';
import {evaluateNode, graphSignature, nodesOf, stubShaderContext} from '../../testing/spriteGraph.js';
import {defineSprite} from '../defineSprite.js';
import {FeatureSprites} from '../FeatureSprites/FeatureSprites.js';
import {BillboardPlacement} from '../features/BillboardPlacement.js';
import {InstancePosition} from '../features/InstancePosition.js';
import {Tint} from '../features/Tint.js';
import {Yaw} from '../features/Yaw.js';
import {gridBase} from '../GridBase.js';
import {definePass} from '../passes/definePass.js';
import {
  BillboardReflectionPass,
  ReflectionPass,
  SegmentShadowPass,
  ShadowPass,
  shadowFallsOnPlane,
} from '../passes/passPresets.js';
import {PlanarShadow} from '../passes/PlanarShadow.js';
import {ShadowMask} from '../passes/ShadowMask.js';
import {QuadBase} from '../SpriteBase.js';
import {defineFeature, FrameOrder} from '../SpriteFeature.js';
import {ImpostorColor} from './ImpostorColor.js';
import {ImpostorHull} from './ImpostorHull.js';
import {ImpostorSpriteKind} from './impostorKind.js';
import {ImpostorPlacement} from './ImpostorPlacement.js';
import {ImpostorScale} from './ImpostorScale.js';
import {ImpostorLightView, ImpostorShadowPass} from './ImpostorShadowPass.js';
import {ImpostorSurface} from './ImpostorSurface.js';
import {ImpostorView} from './ImpostorView.js';

const SHEET = {impostorSheet: [12, 128, 2, 0], impostorCenter: [0, 1, 0]} as const;

const textures = () => ({impostorColor: new Texture(), impostorSurface: new Texture(), impostorHulls: new DataTexture()});

// a kind of one's own: tinted, without a light
const TintedKind = defineSprite({
  base: gridBase({columns: 1, rows: 8}),
  features: [
    InstancePosition,
    Yaw,
    ImpostorScale,
    ImpostorView,
    ImpostorHull,
    ImpostorSurface,
    ImpostorPlacement,
    ImpostorColor,
    Tint,
  ],
});

/** The frame of ImpostorLightView for a sprite at `position` turned by `yaw`, under the light `shadowLight`. */
const frameUnder = (shadowLight: readonly number[], {position = [0, 0, 0], yaw = 0} = {}) =>
  ImpostorLightView.frame!(
    stubShaderContext(undefined, {instancePosition: position, yaw, scale: 1, uv: [0, 0], shadowLight, ...SHEET}),
  ).impostor!;

const expectNear = (actual: number[], expected: number[]) => {
  expect(actual).toHaveLength(expected.length);
  expected.forEach((value, i) => expect(actual[i], `component ${i} of ${actual}`).toBeCloseTo(value, 5));
};

describe('ImpostorLightView', () => {
  test('is a frame slot that reads the light of PlanarShadow and the sheet', () => {
    expect(ImpostorLightView.name).toBe('impostorLightView');
    expect(ImpostorLightView.requires).toEqual(['instancePosition', 'yaw', 'impostorScale', 'planarShadow']);
    expect(ImpostorLightView.uniforms).toEqual(ImpostorView.uniforms);
  });

  test('its eye is a light that is a direction, in radii from the centre', () => {
    // the centre stands 1 above the origin, the radius is 2
    expectNear(evaluateNode(frameUnder([0, 1, 0.5, 0]).eye) as number[], [0, 0.5, 0.25, 0]);
  });

  test('its eye is a light that is a point, in radii from the centre', () => {
    expectNear(evaluateNode(frameUnder([3, 5, 4, 1], {position: [1, 0, 0]}).eye) as number[], [1, 2, 2, 1]);
  });

  test('the light is turned into the space of the object by the yaw, as the eye of the camera is', () => {
    expectNear(evaluateNode(frameUnder([1, 1, 0, 0], {yaw: Math.PI / 2}).eye) as number[], [0, 0.5, 0.5, 0]);
  });

  test('the height on the screen and the level are those the camera sees', () => {
    const ctx = stubShaderContext(undefined, {instancePosition: [0, 0, 0], yaw: 0, scale: 1, uv: [0, 0], ...SHEET});
    const fromLight = ImpostorLightView.frame!(ctx).impostor!;
    const fromCamera = ImpostorView.frame!(ctx).impostor!;

    expect(graphSignature(fromLight.height)).toBe(graphSignature(fromCamera.height));
    expect(graphSignature(fromLight.level)).toBe(graphSignature(fromCamera.level));
    expect(graphSignature(fromLight.eye)).not.toBe(graphSignature(fromCamera.eye));
  });

  test('takes the normal out of the frame, after the surface has worked it out', () => {
    const {impostor, ...rest} = impostorFixture();
    const frame = {...rest, impostor: {...impostor, normal: vec3(0, 1, 0) as unknown as Node<'vec3'>}};

    const after = ImpostorLightView.frameStage!.transform(frame, stubShaderContext(frame));

    expect(ImpostorLightView.frameStage!.order).toBeGreaterThan(FrameOrder.Surface);
    expect(after).toEqual({...rest, impostor});
    expect('normal' in after.impostor!).toBe(false);
  });
});

describe('ImpostorShadowPass', () => {
  test('is ShadowPass with the view of the light in place of that of the camera, and the alpha test of the sheet', () => {
    expect(ImpostorShadowPass.name).toBe('shadow');
    expect(ImpostorShadowPass.features).toEqual([ImpostorLightView, PlanarShadow, ShadowMask]);
    expect(ImpostorShadowPass.without).toEqual(['impostorView']);
    expect(ImpostorShadowPass.renderOrder).toBe(ShadowPass.renderOrder);
    expect(ImpostorShadowPass.visible).toBe(shadowFallsOnPlane);
    const {alphaTest, alphaTestNode, ...material} = ImpostorShadowPass.material!;
    expect(material).toEqual(ShadowPass.material);
    expect(alphaTest).toBe(0.5);
    expect(evaluateNode(alphaTestNode as Node)).toBe(0.001);
  });

  test.each([
    ['ImpostorSpriteKind', ImpostorSpriteKind],
    ['a tinted kind without a light', TintedKind],
  ])('folds over %s: the frame of the light, the placement of the impostor', (_, kind) => {
    const sprites = new FeatureSprites(kind, {capacity: 1, textures: textures(), passes: [ImpostorShadowPass]});
    const {material} = sprites.passes['shadow']!;

    expect(material.placement).toBe(ImpostorPlacement);
    expect(nodesOf(material.positionNode!).has(material.uniforms['shadowLight']!)).toBe(true);
    // the colour stage reads the cut of the light's view: the frame is that of the light
    expect(nodesOf(material.colorNode!).has(material.uniforms['shadowLight']!)).toBe(true);
    expect(nodesOf(sprites.material!.colorNode!).has(material.uniforms['shadowLight']!)).toBe(false);
    // the coverage is tested against the alpha test of the sheet, the shadow against that of a pass
    expect([material.alphaTest, evaluateNode(material.alphaTestNode as Node)]).toEqual([0.5, 0.001]);
    sprites.dispose();
  });

  test('asks nothing of the light of the impostor', () => {
    const sprites = new FeatureSprites(ImpostorSpriteKind, {capacity: 1, textures: textures(), passes: [ImpostorShadowPass]});
    const sun = sprites.material!.uniforms['impostorSun']!;

    expect(nodesOf(sprites.material!.colorNode!).has(sun)).toBe(true);
    expect(nodesOf(sprites.passes['shadow']!.material.colorNode!).has(sun)).toBe(false);
    sprites.dispose();
  });

  test('a renamed copy looks from the renamed light', () => {
    const MoonShadowPass = definePass({
      ...ImpostorShadowPass,
      name: 'moonShadow',
      uniformNames: {shadowLight: 'moonLight', groundPlane: 'moonGround', shadowColor: 'moonShadowColor'},
    });
    const sprites = new FeatureSprites(ImpostorSpriteKind, {capacity: 1, textures: textures(), passes: [MoonShadowPass]});
    const {material} = sprites.passes['moonShadow']!;

    expect(nodesOf(material.colorNode!).has(material.uniforms['moonLight']!)).toBe(true);
    expect(material.uniforms['shadowLight']).toBeUndefined();
    sprites.dispose();
  });

  test('refuses a kind without ImpostorView', () => {
    const kind = defineSprite({base: QuadBase, features: [InstancePosition, BillboardPlacement]});
    expect(() => new FeatureSprites(kind, {capacity: 1, passes: [ImpostorShadowPass]})).toThrow(
      'FeatureSprites: pass "shadow" leaves out feature "impostorView", which the sprite kind does not hold',
    );
  });
});

describe('the other passes over an impostor', () => {
  test('ShadowPass refuses it and names ImpostorShadowPass', () => {
    expect(() => new FeatureSprites(ImpostorSpriteKind, {capacity: 1, passes: [ShadowPass]})).toThrow(
      new Error(
        'FeatureSprites: feature "lightFacingPlacement" of pass "shadow": it turns each sprite to the light about its instance position, and of an impostor it would throw the pictures the camera sees, around the origin of the object — take ImpostorShadowPass, which throws the object as the light sees it',
      ),
    );
  });

  test('SegmentShadowPass refuses it and names ImpostorShadowPass', () => {
    expect(() => new FeatureSprites(ImpostorSpriteKind, {capacity: 1, passes: [SegmentShadowPass]})).toThrow(
      new Error(
        'FeatureSprites: feature "planarShadow" of pass "shadow": it projects the sprite as it stands, and of an impostor it would throw the pictures the camera sees — take ImpostorShadowPass, which throws the object as the light sees it',
      ),
    );
  });

  test('BillboardReflectionPass refuses it, and names no pass in its place', () => {
    expect(() => new FeatureSprites(ImpostorSpriteKind, {capacity: 1, passes: [BillboardReflectionPass]})).toThrow(
      new Error(
        'FeatureSprites: feature "mirroredBillboardPlacement" of pass "reflection": it places each sprite as a billboard about its instance position, and of an impostor it would lay the middle of the mirror image where the origin of the object is mirrored — no ready-made pass mirrors an impostor yet',
      ),
    );
  });

  test('ReflectionPass refuses it, and names no pass in its place', () => {
    expect(() => new FeatureSprites(ImpostorSpriteKind, {capacity: 1, passes: [ReflectionPass]})).toThrow(
      new Error(
        'FeatureSprites: feature "mirrorAtPlane" of pass "reflection": it mirrors the sprite as it stands, and of an impostor it would mirror the pictures the camera sees, too large and without the alpha test of the sheet — no ready-made pass mirrors an impostor yet',
      ),
    );
  });

  test("a mirror pass of one's own that leaves out ImpostorView is not refused", () => {
    // the frame of the camera under another name: what a pass that mirrors an impostor would bring in its place
    const MirroredView = defineFeature({
      name: 'mirroredImpostorView',
      requires: ImpostorView.requires,
      uniforms: ImpostorView.uniforms,
      frame: ImpostorView.frame,
    });
    const ImpostorReflectionPass = definePass({
      ...ReflectionPass,
      features: [MirroredView, ...ReflectionPass.features],
      without: ['impostorView'],
    });

    const sprites = new FeatureSprites(ImpostorSpriteKind, {capacity: 1, textures: textures(), passes: [ImpostorReflectionPass]});

    expect(Object.keys(sprites.passes)).toEqual(['reflection']);
    sprites.dispose();
  });
});
