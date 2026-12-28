import {
  bakeImpostor,
  FieldSquares,
  GroundShadowMap,
  ImpostorField,
  type ImpostorShade,
  type ImpostorSheet,
  impostorLight,
  Map2D,
  Map2DTileRenderer,
  type PlantingBudget,
  RectangularVisibilityArea,
} from '@spearwolf/twopoint5d';
import {positionWorld} from 'three/tsl';
import {type Material, Mesh, type Object3D, type PerspectiveCamera, type WebGPURenderer} from 'three/webgpu';
import {type Daylight, type N, SUN} from './daylight';
import type {Land} from './lands';
import {painted} from './paint';
import {type Planting, SPECIES, type Species, SQUARE} from './plantings';

/** the side of the square of ground around the glider that is planted, in metres */
const VIEW = 2300;

/** The impostor sheets, baked once in the page and shared by every land. */
export class Sheets {
  readonly #sheets = new Map<Species, ImpostorSheet>();

  static async bake(renderer: WebGPURenderer, things: Object3D): Promise<Sheets> {
    const sheets = new Sheets();
    try {
      for (const name of SPECIES)
        sheets.#sheets.set(name, await bakeImpostor(renderer, things.getObjectByName(name)!, {cellSize: 128}));
    } catch (error) {
      sheets.dispose();
      throw error;
    }
    return sheets;
  }

  of(name: Species): ImpostorSheet {
    return this.#sheets.get(name)!;
  }

  dispose(): void {
    for (const sheet of this.#sheets.values()) sheet.dispose();
  }
}

/** The trees, mirrors and wrecks of a land: one `ImpostorField` that `FieldSquares` plants around the glider. */
export class Growth {
  readonly field: ImpostorField;
  readonly shadows: GroundShadowMap;
  readonly #squares: FieldSquares<ImpostorField>;
  readonly #tiles: Map2DTileRenderer;
  readonly #map = new Map2D();
  readonly #materials: Material[] = [];

  constructor(
    things: Object3D,
    sheets: Sheets,
    planting: Planting,
    land: Land,
    day: Daylight,
    budget: PlantingBudget,
    sunAt: (position: N) => N,
  ) {
    const shade: ImpostorShade = (albedo, normal) => day.paint(albedo, normal, positionWorld, sunAt(positionWorld));
    this.field = new ImpostorField({chunkSize: SQUARE, nearLimit: 140, texelZoom: 1.4, spriteFeatures: [impostorLight({shade})]});
    this.field.setUniform('impostorSun', SUN.x, SUN.y, SUN.z, 0);
    for (const name of SPECIES) {
      const model = things.getObjectByName(name)!;
      const materials: Material[] = [];
      model.traverse((part) => {
        if (part instanceof Mesh) materials.push(painted(day, part, sunAt));
      });
      this.#materials.push(...materials);
      this.field.addSpecies(name, {sheet: sheets.of(name), parts: model, materials});
    }
    this.shadows = new GroundShadowMap({nearHalf: 60, middleHalf: 260, farHalf: 1100, endless: true, heightAt: land.heightAt});
    this.shadows.setSun(SUN);
    this.shadows.add(this.field);

    this.#squares = new FieldSquares(this.field, planting, {budget});
    this.#tiles = new Map2DTileRenderer(this.#squares);
    this.#map.tileWidth = this.#map.tileHeight = SQUARE;
    this.#map.visibilitor = new RectangularVisibilityArea(VIEW, VIEW);
    this.#map.addTileRenderer(this.#tiles);
  }

  follow(x: number, z: number): void {
    this.#map.centerX = x;
    this.#map.centerY = z;
    this.#map.update();
  }

  /** How deep a place lies in the shadow of what stands around it, 0 to 1. */
  shadeAt = (position: N): N => this.shadows.shadeAtPoint(position) as N;

  update(camera: PerspectiveCamera, renderer: WebGPURenderer): void {
    this.field.update(camera, renderer);
    this.shadows.update(camera, renderer);
  }

  dispose(): void {
    this.#squares.dispose();
    this.#tiles.dispose();
    this.#map.dispose();
    this.shadows.dispose();
    this.field.removeFromParent();
    this.field.dispose();
    for (const material of this.#materials) material.dispose();
  }
}
