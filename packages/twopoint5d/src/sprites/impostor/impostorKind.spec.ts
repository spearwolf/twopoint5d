import {DataTexture, Texture} from 'three/webgpu';
import {describe, expect, test} from 'vitest';

import {lookupsOf} from '../../testing/impostorFixtures.js';
import {evaluateNode, nodesOf, samplesTexture} from '../../testing/spriteGraph.js';
import {FeatureSpritesMaterial} from '../FeatureSprites/FeatureSpritesMaterial.js';
import {gridBase} from '../GridBase.js';
import {ImpostorSpriteKind} from './impostorKind.js';

const texturesOf = (material: FeatureSpritesMaterial) => lookupsOf(material.colorNode!).map(({value}) => value);

describe('ImpostorSpriteKind', () => {
  test('is the strip of eight bands with the features of an impostor', () => {
    expect(ImpostorSpriteKind.base).toBe(gridBase({columns: 1, rows: 8}));
    expect(ImpostorSpriteKind.features.map(({name}) => name)).toEqual([
      'instancePosition',
      'yaw',
      'impostorScale',
      'impostorView',
      'impostorHull',
      'impostorSurface',
      'impostorPlacement',
      'impostorColor',
      'impostorLight',
    ]);
  });

  test('builds a graph with all textures: one texel of the cut, six of the surface and three of the colour, lit', () => {
    const impostorColor = new Texture();
    const impostorSurface = new Texture();
    const impostorHulls = new DataTexture();
    const material = new FeatureSpritesMaterial(ImpostorSpriteKind, {textures: {impostorColor, impostorSurface, impostorHulls}});

    const textures = texturesOf(material);
    expect(textures.filter((value) => value === impostorSurface)).toHaveLength(6);
    expect(textures.filter((value) => value === impostorColor)).toHaveLength(3);
    expect(nodesOf(material.colorNode!).has(material.uniforms['impostorSun']!)).toBe(true);
    expect(lookupsOf(material.positionNode!).map(({value}) => value)).toEqual([impostorHulls]);
    material.dispose();
  });

  test('builds a graph without the surface: the colour alone, unlit', () => {
    const impostorColor = new Texture();
    const material = new FeatureSpritesMaterial(ImpostorSpriteKind, {textures: {impostorColor}});

    expect(texturesOf(material).map((value) => value === impostorColor)).toEqual([true, true, true]);
    expect(nodesOf(material.colorNode!).has(material.uniforms['impostorSun']!)).toBe(false);
    material.dispose();
  });

  test('builds a graph with no texture: flat grey', () => {
    const material = new FeatureSpritesMaterial(ImpostorSpriteKind);

    expect(evaluateNode(material.colorNode!)).toEqual([0.5, 0.5, 0.5, 1]);
    material.dispose();
  });

  test('takes another sheet of the same kind without a rebuild', () => {
    const makeTextures = () => ({impostorColor: new Texture(), impostorSurface: new Texture(), impostorHulls: new DataTexture()});
    const before = makeTextures();
    const after = makeTextures();
    const material = new FeatureSpritesMaterial(ImpostorSpriteKind, {textures: before});
    const {colorNode, positionNode, version} = material;

    for (const [name, texture] of Object.entries(after)) material.setTexture(name, texture);

    expect([material.colorNode, material.positionNode, material.version]).toEqual([colorNode, positionNode, version]);
    for (const texture of Object.values(before)) expect(samplesTexture(material.colorNode!, texture)).toBe(false);
    for (const texture of Object.values(after)) expect(samplesTexture(material.colorNode!, texture)).toBe(true);
    material.dispose();
  });
});
