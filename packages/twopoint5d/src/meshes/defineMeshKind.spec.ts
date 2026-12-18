import {add} from 'three/tsl';
import {describe, expect, expectTypeOf, test} from 'vitest';

import {Fade} from '../sprites/features/Fade.js';
import {Flash} from '../sprites/features/Flash.js';
import {InstancePosition} from '../sprites/features/InstancePosition.js';
import {Orientation} from '../sprites/features/Orientation.js';
import {SegmentEnd} from '../sprites/features/SegmentEnd.js';
import {Tint} from '../sprites/features/Tint.js';
import {Visible} from '../sprites/features/Visible.js';
import {Yaw, type YawApi} from '../sprites/features/Yaw.js';
import {defineFeature, type SpriteKindShape} from '../sprites/SpriteFeature.js';
import type {VO} from '../vertex-objects/types.js';
import {checkMeshKind, defineMeshKind, type MeshInstanceOf, type MeshKind, type MeshKindApiOf} from './defineMeshKind.js';

const identity = (value: never) => value;

describe('defineMeshKind()', () => {
  test('merges InstancePosition, Yaw, Visible, Tint, Fade and Flash into one description', () => {
    const kind = defineMeshKind({features: [InstancePosition, Yaw, Visible, Tint, Fade, Flash]});
    expect(Object.keys(kind.description.attributes)).toEqual(['instancePosition', 'yaw', 'visible', 'color', 'fade', 'flash']);
    expect(kind.pipeline.mesh.map(({name}) => name)).toEqual(['visible']);
    expect(kind.pipeline.color.map(({name}) => name)).toEqual(['tint', 'fade', 'flash']);
    expectTypeOf<MeshKindApiOf<typeof kind>>().toMatchTypeOf<YawApi>();
    expectTypeOf<MeshInstanceOf<typeof kind>>().toMatchTypeOf<VO>();
    expectTypeOf(kind).toMatchTypeOf<MeshKind>();
  });

  test('refuses a kind without InstancePosition', () => {
    expect(() => defineMeshKind({features: [Yaw]})).toThrow(/defineMeshKind: a mesh kind needs InstancePosition/);
  });

  test('refuses options that are no object and features that are no list', () => {
    expect(() => defineMeshKind(undefined as never)).toThrow(/defineMeshKind: takes \{features\}, got undefined/);
    expect(() => defineMeshKind({features: 5 as never})).toThrow(/defineMeshKind: features is a list of features, got 5/);
  });

  const quadReason =
    /— a mesh has no frame, no quad space and no colour source; leave the feature out of the mesh kind, or draw it with defineSprite\(\)$/;
  const refused: [string, ReturnType<typeof defineFeature>, RegExp][] = [
    [
      'frame',
      defineFeature({name: 'probe', frame: ({attribute}) => ({texCoords: attribute<'vec4'>('instancePosition')})}),
      quadReason,
    ],
    ['frameStage', defineFeature({name: 'probe', frameStage: {order: 1, transform: identity}}), quadReason],
    ['local', defineFeature({name: 'probe', local: {order: 1, transform: identity}}), quadReason],
    ['uv', defineFeature({name: 'probe', uv: {order: 1, transform: identity}}), quadReason],
    ['colorSource', defineFeature({name: 'probe', colorSource: (frame) => frame.texCoords}), quadReason],
    [
      'placement',
      defineFeature({name: 'probe', placement: (local) => add(local, local)}),
      /its placement is built in: the position of an instance moves the whole model; leave the feature out — InstancePosition, Yaw and InstanceScale place a model$/,
    ],
    [
      'emissionSource',
      defineFeature({name: 'probe', emissionSource: (_frame, {color}) => color.rgb}),
      /a mesh kind has no emission yet; leave the feature out of the mesh kind$/,
    ],
    [
      'emission',
      defineFeature({name: 'probe', emission: {order: 1, transform: identity}}),
      /a mesh kind has no emission yet; leave the feature out of the mesh kind$/,
    ],
  ];
  test.each(refused)('refuses a feature in the %s slot', (slot, probe, reason) => {
    expect(() => defineMeshKind({features: [InstancePosition, probe]})).toThrow(
      new RegExp(`feature "probe" fills the ${slot} slot, which a mesh kind does not take`),
    );
    expect(() => defineMeshKind({features: [InstancePosition, probe]})).toThrow(reason);
  });

  test('refuses Orientation, naming Yaw, and SegmentEnd: data no placement of a mesh kind reads', () => {
    expect(() => defineMeshKind({features: [InstancePosition, Orientation]})).toThrow(
      new Error(
        'defineMeshKind: feature "orientation" is data the built-in placement of a mesh kind does not read — take Yaw, which turns a model about +Y',
      ),
    );
    expect(() => defineMeshKind({features: [InstancePosition, SegmentEnd]})).toThrow(
      new Error(
        'defineMeshKind: feature "segmentEnd" is data the built-in placement of a mesh kind does not read — a model has no segment; leave the feature out of the mesh kind',
      ),
    );
  });

  test('says mesh kind and instance where the merge refuses', () => {
    const needy = defineFeature({name: 'needy', requires: ['tint']});
    expect(() => defineMeshKind({features: [InstancePosition, needy]})).toThrow(
      new Error('defineMeshKind: feature "needy" requires feature "tint", which this mesh kind does not hold'),
    );
    const twin = defineFeature({name: 'twin', attributes: {position2: {components: ['x', 'y', 'z']}}});
    expect(() => defineMeshKind({features: [InstancePosition, twin]})).toThrow(
      /features "instancePosition" and "twin" both give the instance the property "x"/,
    );
  });

  test('shows checkKind a kind without a base', () => {
    const seen: SpriteKindShape[] = [];
    const probe = defineFeature({name: 'probe', checkKind: (kind) => void seen.push(kind)});
    defineMeshKind({features: [InstancePosition, probe]});
    expect(seen).toHaveLength(1);
    expect(seen[0]!.base).toBeUndefined();
    expect(seen[0]!.features).toEqual([InstancePosition, probe]);
  });

  test('refuses a kind that is not from defineMeshKind()', () => {
    expect(() => checkMeshKind({features: []}, 'probe')).toThrow(/the kind must be a mesh kind from defineMeshKind\(\)/);
    expect(() => checkMeshKind(defineMeshKind({features: [InstancePosition]}), 'probe')).not.toThrow();
  });

  test('freezes the kind and its description', () => {
    const kind = defineMeshKind({features: [InstancePosition]});
    expect(Object.isFrozen(kind)).toBe(true);
    expect(Object.isFrozen(kind.description.attributes)).toBe(true);
  });
});
