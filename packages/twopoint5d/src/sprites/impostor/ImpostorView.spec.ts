import {cameraPosition, modelViewMatrix} from 'three/tsl';
import {describe, expect, test} from 'vitest';

import {attributeNamesOf, evaluateNode, nodesOf, stubShaderContext} from '../../testing/spriteGraph.js';
import {defineSprite} from '../defineSprite.js';
import {InstancePosition} from '../features/InstancePosition.js';
import {Yaw} from '../features/Yaw.js';
import {FeatureSpritesMaterial} from '../FeatureSprites/FeatureSpritesMaterial.js';
import {QuadBase} from '../SpriteBase.js';
import {ImpostorPlacement} from './ImpostorPlacement.js';
import {ImpostorScale} from './ImpostorScale.js';
import {ImpostorView} from './ImpostorView.js';

describe('ImpostorView', () => {
  test('reads position, yaw and scale, and the features that hold them have to be in the kind', () => {
    expect(ImpostorView.name).toBe('impostorView');
    expect(ImpostorView.requires).toEqual(['instancePosition', 'yaw', 'impostorScale']);
    expect(() => defineSprite({base: QuadBase, features: [InstancePosition, Yaw, ImpostorView, ImpostorPlacement]})).toThrow(
      'defineSprite: feature "impostorView" requires feature "impostorScale", which this sprite kind does not hold',
    );
  });

  test('looks from the camera', () => {
    const frame = ImpostorView.frame!(stubShaderContext());
    const nodes = [...nodesOf(frame.impostor!.eye)];

    expect(evaluateNode(frame.texCoords)).toEqual([0, 0, 1, 1]);
    expect(attributeNamesOf(frame.impostor!.eye)).toEqual(expect.arrayContaining(['instancePosition', 'scale', 'yaw']));
    expect(nodes.some((node) => node === cameraPosition)).toBe(true);
    expect(nodes.some((node) => node === modelViewMatrix)).toBe(true);
  });

  test('a material folds the features of the vertex side, their uniforms shared', () => {
    const kind = defineSprite({
      base: QuadBase,
      features: [InstancePosition, Yaw, ImpostorScale, ImpostorView, ImpostorPlacement],
    });
    const material = new FeatureSpritesMaterial(kind);

    expect(Object.keys(material.uniforms).sort()).toEqual(['impostorCenter', 'impostorSheet']);
    expect(material.uniforms['impostorSheet']!.value).toMatchObject({x: 12, y: 128, z: 1, w: 0});
    expect(material.uniforms['impostorCenter']!.value).toMatchObject({x: 0, y: 0, z: 0});
    expect(new Set(attributeNamesOf(material.positionNode!))).toEqual(new Set(['instancePosition', 'position', 'scale', 'yaw']));
    material.dispose();
  });
});
