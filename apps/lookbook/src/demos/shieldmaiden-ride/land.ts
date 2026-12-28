import {type PlantingBudget, Terrain} from '@spearwolf/twopoint5d';
import {heightAt, MEADOW} from './landscape';

/** how far around the rider the land is held fine, and how far it reaches at all, the sides of the squares in metres */
export const [NEAR_VIEW, FAR_VIEW] = [1120, 3300];

/**
 * The land without an end: a height every 1.25 m around the rider and one every 16 m out to where the mountains stand,
 * with what grows where beside them. Ground, grass, water and motes read it in their shaders, hooves, arrows and the
 * camera through its `height()`.
 */
export const createLand = (budget: PlantingBudget): Terrain =>
  new Terrain({
    heightAt,
    budget,
    levels: [
      {tileSize: 80, view: NEAR_VIEW, texels: 64},
      {tileSize: 320, view: FAR_VIEW, texels: 20},
    ],
    layers: {
      soil: {texels: 32, fill: MEADOW.soil},
      growth: {texels: 32, fill: MEADOW.growth},
    },
  });
