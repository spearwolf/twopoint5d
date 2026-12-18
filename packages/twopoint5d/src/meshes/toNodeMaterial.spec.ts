import {Color, MeshStandardMaterial, MeshStandardNodeMaterial, ShaderMaterial, Texture} from 'three/webgpu';
import {describe, expect, test} from 'vitest';

import {toNodeMaterial} from './toNodeMaterial.js';

describe('toNodeMaterial()', () => {
  test('clones a node material', () => {
    const source = new MeshStandardNodeMaterial({color: new Color(0.2, 0.4, 0.6), roughness: 0.3});
    const material = toNodeMaterial(source, 'probe');

    expect(material).not.toBe(source);
    expect(material).toBeInstanceOf(MeshStandardNodeMaterial);
    expect((material as MeshStandardNodeMaterial).color.equals(source.color)).toBe(true);
    expect((material as MeshStandardNodeMaterial).roughness).toBe(0.3);
    expect(material.uuid).not.toBe(source.uuid);
  });

  test('converts a MeshStandardMaterial with its map, color, roughness and vertexColors', () => {
    const map = new Texture();
    const source = new MeshStandardMaterial({map, color: new Color(0.5, 0.25, 1), roughness: 0.7, vertexColors: true});
    const material = toNodeMaterial(source, 'probe') as MeshStandardNodeMaterial;

    expect(material).toBeInstanceOf(MeshStandardNodeMaterial);
    expect(material.map).toBe(source.map);
    expect(material.color.equals(source.color)).toBe(true);
    expect(material.roughness).toBe(0.7);
    expect(material.vertexColors).toBe(true);
    expect(material.uuid).not.toBe(source.uuid);
  });

  test('shares no dispose listeners with the source', () => {
    const source = new MeshStandardMaterial();
    const disposed: string[] = [];
    // a renderer that has drawn the source listens for its dispose
    source.addEventListener('dispose', () => disposed.push('source'));
    const material = toNodeMaterial(source, 'probe');
    material.addEventListener('dispose', () => disposed.push('material'));

    material.dispose();
    expect(disposed).toEqual(['material']);
  });

  test('refuses a ShaderMaterial naming the materials it takes', () => {
    expect(() => toNodeMaterial(new ShaderMaterial(), 'probe')).toThrow(
      new TypeError(
        'probe: cannot draw a ShaderMaterial with features — a node material or one of MeshBasic, MeshLambert, MeshPhong, MeshStandard, MeshPhysical, MeshToon',
      ),
    );
  });
});
