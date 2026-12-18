import {describe, expect, test} from 'vitest';

import {InstancePosition} from '../sprites/features/InstancePosition.js';
import {Tint} from '../sprites/features/Tint.js';
import {Visible} from '../sprites/features/Visible.js';
import {defineFeature} from '../sprites/SpriteFeature.js';
import {vertexObjectPropertyNames} from '../vertex-objects/vertexObjectPropertyNames.js';
import {VertexObjectDescriptor} from '../vertex-objects/VertexObjectDescriptor.js';
import {defineMeshKind} from './defineMeshKind.js';
import {instanceAttributeNames} from './instanceAttributeNames.js';

const propertyNamesOf = (description: ConstructorParameters<typeof VertexObjectDescriptor>[0]) => {
  const descriptor = new VertexObjectDescriptor(description);
  return vertexObjectPropertyNames(descriptor.attributes.values(), descriptor.vertexCount, descriptor.methods).map(
    ({name}) => name,
  );
};

describe('instanceAttributeNames()', () => {
  const Kind = defineMeshKind({features: [InstancePosition, Visible, Tint]});

  test('resolves a colliding name to instance_<name>', () => {
    const {description, resolve} = instanceAttributeNames(
      Kind.description,
      Kind.features,
      new Set(['position', 'normal', 'color']),
      'FeatureMeshes',
    );

    expect(Object.keys(description.attributes)).toEqual(['instancePosition', 'visible', 'instance_color']);
    expect(resolve('color')).toBe('instance_color');
    expect(resolve('normal')).toBe('normal');
    // the handle keeps the properties the feature gives it
    expect(propertyNamesOf(description)).toEqual(propertyNamesOf(Kind.description));
  });

  test('leaves a free name as it is', () => {
    const {description, resolve} = instanceAttributeNames(
      Kind.description,
      Kind.features,
      new Set(['position', 'normal', 'uv']),
      'FeatureMeshes',
    );

    expect(description).toBe(Kind.description);
    expect(resolve('color')).toBe('color');
    expect(resolve('instancePosition')).toBe('instancePosition');
    expect(resolve('uv')).toBe('uv');
    expect(resolve('scale')).toBeUndefined();
  });

  test('refuses a rename that changes the property names', () => {
    const Probe = defineFeature({name: 'probe', attributes: {color: {size: 4}}});
    const ProbeKind = defineMeshKind({features: [InstancePosition, Probe]});

    expect(() =>
      instanceAttributeNames(ProbeKind.description, ProbeKind.features, new Set(['position', 'color']), 'FeatureMeshes'),
    ).toThrow(
      'FeatureMeshes: feature "probe" names its attribute "color" as the base geometry names one, and renaming it would change the properties of the instance — rename the attribute of the feature',
    );
  });

  test('refuses a new name a base attribute holds already', () => {
    expect(() =>
      instanceAttributeNames(Kind.description, Kind.features, new Set(['position', 'color', 'instance_color']), 'FeatureMeshes'),
    ).toThrow(
      'FeatureMeshes: feature "tint" names its attribute "color" as the base geometry names one, and the base geometry names one "instance_color" as well, the name it would be stored under — rename the attribute of the feature',
    );
  });

  test('refuses a new name an attribute of the kind holds already', () => {
    const Probe = defineFeature({name: 'probe', attributes: {instance_color: {size: 1}}});
    const ProbeKind = defineMeshKind({features: [InstancePosition, Tint, Probe]});

    expect(() =>
      instanceAttributeNames(ProbeKind.description, ProbeKind.features, new Set(['position', 'color']), 'FeatureMeshes'),
    ).toThrow(
      'FeatureMeshes: feature "tint" names its attribute "color" as the base geometry names one, and feature "probe" names one "instance_color", the name it would be stored under — rename one of the two',
    );
  });

  test('answers the geometry name of every renamed attribute by its feature name', () => {
    const {renamed} = instanceAttributeNames(Kind.description, Kind.features, new Set(['position', 'color']), 'FeatureMeshes');

    expect([...renamed]).toEqual([['color', 'instance_color']]);
  });
});
