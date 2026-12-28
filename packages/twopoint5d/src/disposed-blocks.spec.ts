import {MeshBasicNodeMaterial, PerspectiveCamera} from 'three/webgpu';
import {describe, expect, test} from 'vitest';
import {GrassField, GroundShadowMap, GroundTracks, ObjectSquares, Terrain, TerrainMesh, Water, Wind} from './index.js';

const bad = null as never;
const camera = new PerspectiveCamera();
const call = () => {};
const renderer = {
  copyTextureToTexture: call,
  getRenderTarget: call,
  setRenderTarget: call,
  getClearColor: call,
  getClearAlpha: call,
  setClearColor: call,
  clear: call,
  render: call,
} as never;
const heightAt = () => 0;

/** Each block of an open world with calls it cannot use and with calls it can. */
const blocks: Record<
  string,
  () => {block: {isDisposed: boolean; dispose(): void}; refused: (() => void)[]; taken: (() => void)[]}
> = {
  Terrain() {
    const block = new Terrain({heightAt});
    return {
      block,
      refused: [() => block.update(bad), () => block.follow(Number.NaN, 0)],
      taken: [() => block.update(renderer), () => block.follow(1, 2)],
    };
  },
  TerrainMesh() {
    const block = new TerrainMesh(new Terrain({heightAt}), new MeshBasicNodeMaterial());
    return {block, refused: [() => block.update(bad)], taken: [() => block.update(camera)]};
  },
  ObjectSquares() {
    const block = new ObjectSquares(call);
    return {block, refused: [() => block.setFocus(Number.NaN, 0)], taken: [() => block.setFocus(1, 2)]};
  },
  Water() {
    const block = new Water({level: 0});
    return {
      block,
      refused: [() => block.update(bad, 0), () => block.update(camera, -1), () => block.stir(Number.NaN, 0, 1)],
      taken: [() => block.update(camera, 1), () => block.stir(0, 0, 1)],
    };
  },
  GroundShadowMap() {
    const block = new GroundShadowMap({nearHalf: 1, middleHalf: 2, farHalf: 3});
    return {
      block,
      refused: [() => block.update(bad, renderer), () => block.update(camera, bad)],
      taken: [() => block.update(camera, renderer)],
    };
  },
  Wind() {
    const block = new Wind();
    return {block, refused: [() => block.update(-1)], taken: [() => block.update(1)]};
  },
  GroundTracks() {
    const block = new GroundTracks({size: 10});
    return {
      block,
      refused: [() => block.update(-1, renderer), () => block.update(1, bad), () => block.follow(Number.NaN, 0)],
      taken: [() => block.update(1, renderer), () => block.follow(1, 2)],
    };
  },
  GrassField() {
    const block = new GrassField({density: 4});
    return {block, refused: [() => block.update(bad)], taken: [() => block.update(camera)]};
  },
};

describe('the blocks of an open world once disposed', () => {
  test.each(Object.entries(blocks))('%s says so, still refuses what it cannot use, and passes the rest over', (_, make) => {
    const {block, refused, taken} = make();
    expect(block.isDisposed).toBe(false);
    for (const refuse of refused) expect(refuse).toThrow();
    block.dispose();
    block.dispose();
    expect(block.isDisposed).toBe(true);
    for (const refuse of refused) expect(refuse).toThrow();
    for (const take of taken) expect(take).not.toThrow();
  });
});
