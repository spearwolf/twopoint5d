import {color, mix, positionWorld, smoothstep, texture, uniform, vec2} from 'three/tsl';
import {Group, Mesh, MeshBasicNodeMaterial, PlaneGeometry, type Texture} from 'three/webgpu';
import type {Light} from './Light';
import {ORDER} from './order';
import {dots, type N, upright} from './print';
import type {Storm} from './Storm';

/** The fronts, the farthest first: where they stand, how high a storm throws them, their lower edge. */
const FRONTS = [
  {z: -40, height: 7.5, foot: -1.5, width: 150},
  {z: -23.5, height: 5, foot: -1.6, width: 100},
  {z: -13.4, height: 3.6, foot: -1.8, width: 80},
  {z: -4.6, height: 2.3, foot: -1.5, width: 56},
] as const;

/** metres of the painted strip to a metre of its height */
const STRETCH = 5;

/**
 * The gust made visible before it is here: walls of spray between the rows of roofs. The painted crest runs with
 * the wind, and it rises where `gustNode()` rises — so the front seen behind the far houses is the one that lifts
 * the scarf a few seconds later.
 */
export class Mist extends Group {
  readonly #release: {dispose(): void}[] = [];

  constructor(map: Texture, storm: Storm, light: Light) {
    super();
    for (const [i, {z, height, foot, width}] of FRONTS.entries()) {
      const geometry = new PlaneGeometry(width, height * 1.3).translate(0, foot + height * 0.65, 0);
      const mesh = new Mesh(geometry, frontMaterial(map, storm, light, z, height, foot));
      mesh.position.z = z;
      mesh.renderOrder = z < -24 ? ORDER.skylineNear + 1 : ORDER.mist + i;
      this.add(mesh);
      this.#release.push(geometry, mesh.material);
    }
  }

  override dispose(): void {
    for (const part of this.#release) part.dispose();
    this.removeFromParent();
  }
}

function frontMaterial(map: Texture, storm: Storm, light: Light, z: number, height: number, foot: number) {
  const material = new MeshBasicNodeMaterial({transparent: true, depthWrite: false});
  const depth = uniform(z);
  const at: N = positionWorld;
  const strength: N = storm.strengthNode;
  const gust: N = storm.gustNode(vec2(at.x, depth) as never);
  // the crest: low between two gusts, thrown up where one passes
  const crest: N = gust.mul(strength.mul(0.75).add(0.25)).mul(0.86).add(0.14).mul(height);
  const up: N = at.y.sub(foot).div(crest.max(0.01));
  const along: N = at.x
    .sub(storm.drift)
    .mul(storm.signNode)
    .div(height * STRETCH);
  const spray: N = texture(map, upright(along, up.mul(0.86).clamp(0.02, 0.98)));
  const dense: N = smoothstep(0.02, 0.42, gust).mul(strength.mul(0.8).add(0.2));
  // it thins out downwards and between the gusts, dot by dot as a print does
  const cell = 0.012 * (10 - z);
  const thin: N = dots(at.xy, cell, dense.mul(smoothstep(0, 0.45, up)).mul(1.25));
  material.colorNode = light.lit(mix(color('#2c5468'), spray.rgb.mul(1.15), smoothstep(0.1, 0.7, dense)));
  // above the crest there is nothing
  const isBelow: N = smoothstep(1.04, 1.12, up).oneMinus();
  material.opacityNode = spray.a.mul(isBelow).mul(thin).mul(0.9).mul(light.chart.oneMinus().mul(0.75).add(0.25));
  return material;
}
