import {vec3} from 'three/tsl';
import {describe, expect, it} from 'vitest';
import {defineMeshKind} from '../meshes/defineMeshKind.js';
import {defineSprite} from '../sprites/defineSprite.js';
import {FlatPlacement} from '../sprites/features/FlatPlacement.js';
import {InstancePosition} from '../sprites/features/InstancePosition.js';
import {QuadSize} from '../sprites/features/QuadSize.js';
import {TextureColor} from '../sprites/features/TextureColor.js';
import {wave} from '../sprites/features/Wave.js';
import {QuadBase} from '../sprites/SpriteBase.js';
import {attributeNamesOf, stubShaderContext, textureNodesOf} from '../testing/spriteGraph.js';
import {bendByWind} from '../wind/bendByWind.js';
import {Wind} from '../wind/Wind.js';
import {bendByTracks} from './bendByTracks.js';
import {GroundTracks} from './GroundTracks.js';

const make = () => new GroundTracks({size: 32, mapSize: 256});

describe('bendByTracks', () => {
  it('answers one feature per tracks', () => {
    const tracks = make();
    const other = make();
    const feature = bendByTracks(tracks);
    expect(bendByTracks(tracks)).toBe(feature);
    expect(bendByTracks(other)).not.toBe(feature);
    expect(feature.name).toBe('bendByTracks');
    expect(feature.requires).toEqual(['instancePosition']);
    expect(feature.uniforms).toEqual({tracksStrength: 1});
  });

  it('takes tracks of named kinds', () => {
    const tracks = new GroundTracks({size: 32, mapSize: 256, prints: {boot: {life: 1}}});
    expect(bendByTracks(tracks).name).toBe('bendByTracks');
  });

  it('runs before the wave, on a sprite kind and a mesh kind, wherever it is listed', () => {
    const feature = bendByTracks(make());
    const sway = wave({weight: 'height'});
    const sprite = defineSprite({
      base: QuadBase,
      features: [InstancePosition, FlatPlacement, QuadSize, TextureColor, sway, feature],
    });
    const mesh = defineMeshKind({features: [InstancePosition, sway, feature]});
    for (const kind of [sprite, mesh]) expect(kind.pipeline.mesh.map(({name}) => name)).toEqual(['bendByTracks', 'wave']);
  });

  it('stands beside bendByWind() with the weight height, and runs before it', () => {
    const kind = defineMeshKind({features: [InstancePosition, bendByWind(new Wind(), {weight: 'height'}), bendByTracks(make())]});
    expect(kind.pipeline.mesh.map(({name}) => name)).toEqual(['bendByTracks', 'bendByWind']);
  });

  it('the stage reads the map at the foot', () => {
    const tracks = make();
    const out = bendByTracks(tracks).mesh!.transform(vec3(0, 1, 0) as never, stubShaderContext());
    expect(attributeNamesOf(out)).toContain('instancePosition');
    expect(new Set(textureNodesOf(out).map(({value}) => value.name))).toEqual(new Set(['twopoint5d.GroundTracks']));
  });

  it('refuses what are no tracks, and disposed ones, whose feature was built before as well', () => {
    expect(() => bendByTracks({} as GroundTracks)).toThrow(
      new TypeError('bendByTracks: the tracks must be a GroundTracks, got {}'),
    );
    const tracks = make();
    bendByTracks(tracks);
    tracks.dispose();
    expect(() => bendByTracks(tracks)).toThrow(new Error('bendByTracks: the tracks are disposed'));
  });
});
