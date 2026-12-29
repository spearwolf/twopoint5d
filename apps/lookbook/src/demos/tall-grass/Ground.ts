import {type GroundShadowMap, type GroundTracks, type Terrain, TerrainMesh} from '@spearwolf/twopoint5d';
import {color, float, fwidth, max, mix, positionWorld, smoothstep, texture} from 'three/tsl';
import {MeshBasicNodeMaterial, type PerspectiveCamera, type Texture} from 'three/webgpu';
import type {Lawn} from './Lawn';
import type {Light, N} from './light';
import {Meadow} from './Meadow';

export interface GroundParts {
  readonly terrain: Terrain;
  readonly meadow: Meadow;
  readonly lawn: Lawn;
  readonly shadows: GroundShadowMap;
  readonly tracks: GroundTracks<string>;
  readonly light: Light;
  readonly asphalt: Texture;
  readonly burnt: Texture;
}

/** The ground: `turfNode()` of the meadow, which carries the lawns to the horizon, and where none grows the street and the ash. */
export class Ground {
  readonly mesh: TerrainMesh;
  readonly #material = new MeshBasicNodeMaterial();

  constructor({terrain, meadow, lawn, shadows, tracks, light, asphalt, burnt}: GroundParts) {
    const at: N = positionWorld;
    const xz: N = at.xz;
    const soil: N = lawn.soilNode(xz);
    const bare: N = Meadow.bare(lawn.growthNode(xz) as N);
    const sun: N = (shadows.shadeAtPoint(at) as N).max(light.walkerShade(at)).oneMinus();
    const street: N = texture(asphalt, xz.div(4.2)).rgb;
    const ash: N = texture(burnt, xz.div(3.4)).rgb.mul(1.5);
    // soles press into the ash, and dust the street
    const print: N = (tracks.at(xz) as N).w;
    const dust: N = mix(street, color('#a08a68'), print.mul(0.4));
    const strewn: N = mix(ash, color('#05060a'), print.mul(0.75));
    const ground: N = light.ground(mix(dust, strewn, soil.y), sun);
    // where the mower went lies cut straw
    const straw: N = light.ground(mix(color('#8a6a3a'), color('#c2a05c'), street.g.mul(2.2)), sun);
    const lawnTone: N = meadow.grass.turfNode(at, mix(straw, ground, max(soil.x, soil.y)) as N);
    const real: N = mix(lawnTone, ground, bare.mul(max(soil.x, soil.y)));
    // the simulation is drawn on a grid
    const cell: N = xz.div(3).fract().sub(0.5).abs().sub(0.5).abs();
    const line: N = smoothstep(fwidth(xz.div(3)).mul(1.4), float(0), cell);
    const grid: N = max(line.x, line.y).mul(bare.mul(0.7).add(0.3));
    const drawn: N = mix(lawnTone, color('#07021f'), bare.mul(0.8)).add(color('#8a2bff').mul(grid));
    this.#material.colorNode = light.finish(mix(real, drawn, light.sim), at);
    this.mesh = new TerrainMesh(terrain, this.#material);
  }

  update(camera: PerspectiveCamera): void {
    this.mesh.update(camera);
  }

  dispose(): void {
    this.mesh.dispose();
    this.#material.dispose();
  }
}
