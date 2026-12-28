import {type PlantingBudget, Terrain} from '@spearwolf/twopoint5d';
import {fillMeadow, heightAt} from './landscape';

/** how far around the rider the land is held fine, and how far it reaches at all, the sides of the squares in metres */
export const [NEAR_VIEW, FAR_VIEW] = [1120, 3300];

/**
 * The land without an end: a height every 1.25 m around the rider and one every 16 m out to where the mountains stand,
 * with what grows where beside them. Ground, grass, water and motes read it in their shaders, hooves, arrows and the
 * camera through its `height()`.
 */
export const createLand = (budget: PlantingBudget): Terrain =>
  new Terrain({
    // not handed over as it is: the third argument of heightAt() is the way to the path, a terrain passes its spacing there
    heightAt: (x, z) => heightAt(x, z),
    budget,
    // large tiles: the material of the ground is a rich one, and WebGL 2 pays for every draw call of it
    levels: [
      {tileSize: 160, view: NEAR_VIEW, texels: 128},
      {tileSize: 320, view: FAR_VIEW, texels: 20},
    ],
    // one layer, since the ground reads much else: WebGPU takes 16 textures in a stage, and each layer is one on every level
    layers: {meadow: {texels: 64, fill: fillMeadow}},
  });
