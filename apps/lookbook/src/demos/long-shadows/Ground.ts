import {type GroundShadowMap, type PlantingBudget, Terrain, TerrainMesh, type Wind} from '@spearwolf/twopoint5d';
import {
  abs,
  cameraPosition,
  color,
  dot,
  float,
  Fn,
  mix,
  normalize,
  positionWorld,
  smoothstep,
  texture,
  vec2,
  vec3,
} from 'three/tsl';
import {type Camera, MeshBasicNodeMaterial, type Texture, type Vector3, type WebGPURenderer} from 'three/webgpu';
import {type Ink, type N, PALETTE} from './ink';
import {fromRoad, heightAt} from './land';

/** The plain underfoot: a `Terrain` drawn in ink, which reads the shadows of all that stands on it. */
export class Ground {
  readonly terrain: Terrain;
  readonly mesh: TerrainMesh;
  readonly #material = new MeshBasicNodeMaterial({fog: false});

  constructor(
    ink: Ink,
    shadows: GroundShadowMap,
    {budget, wind, grass, asphalt}: {budget: PlantingBudget; wind: Wind; grass: Texture; asphalt: Texture},
  ) {
    this.terrain = new Terrain({
      heightAt,
      budget,
      levels: [
        {tileSize: 64, view: 512, texels: 64},
        {tileSize: 256, view: 1792, texels: 32},
      ],
      // the road as a distance: 1 in its middle to 0 at 12 m, its edge drawn by the shader
      layers: {road: {fill: (x, z, _height, out) => void (out[0] = 1 - fromRoad(x, z) / 12)}},
    });
    this.#material.colorNode = Fn(() => {
      const at: N = positionWorld;
      const normal: N = this.terrain.normalNode(at.xz).toVar();
      const streaks: N = ink.streaksOnGround(at.xz).toVar();
      const facing: N = dot(normal, ink.sun).toVar();

      const straw: N = texture(grass, at.xz.mul(1 / 5.2)).r;
      const wide: N = texture(grass, at.xz.mul(1 / 37)).r;
      const tone: N = mix(straw, wide, 0.4).toVar();
      const road: N = this.terrain.layerNode('road', at.xz).r;
      const onRoad = smoothstep(0.66, 0.72, road.add(streaks.sub(0.5).mul(0.12)));
      // what the wind blew over it lies in drifts
      const dust = smoothstep(
        0.5,
        0.75,
        texture(grass, at.xz.mul(vec2(1 / 41, 1 / 23)))
          .r.mul(0.6)
          .add(streaks.mul(0.5)),
      );
      tone.assign(mix(tone, mix(texture(asphalt, at.xz.mul(1 / 6)).r.mul(0.6), tone, dust.mul(0.85)), onRoad));

      // a slope that meets the sun is paper, level ground is washed, one that turns away sinks into the dark
      const level = ink.sun.y;
      const light: N = smoothstep(level.sub(0.2), level.add(0.17), facing.add(streaks.sub(0.5).mul(0.09)));
      const washed = mix(ink.ash, ink.bone, smoothstep(0.3, 0.95, tone.mul(0.5).add(light.mul(0.62))));
      const dark = mix(color(PALETTE.ink), color(PALETTE.dark), smoothstep(0.1, 0.8, tone));
      const awake = smoothstep(-0.03, 0.09, facing.add(tone.sub(0.5).mul(0.05)).add(streaks.sub(0.5).mul(0.08)));
      const paint: N = mix(dark, washed, awake).toVar();
      // blades and cracks stay ink wherever they are
      paint.mulAssign(mix(0.42, 1, smoothstep(0.1, 0.45, tone)));
      // a gust lays the grass over and the light runs along with it
      paint.assign(mix(paint, ink.bone, wind.gustNode(at.xz).mul(light).mul(0.2).mul(float(1).sub(onRoad))));

      // the shadows. `grounded` at 1 is `shadows.shadeAtPoint(positionWorld)`, all a page needs; at 0 the height is
      // left out, and they lie where a flat map has them
      const shade: N = shadows.shadeAtPoint(vec3(at.x, at.y.mul(ink.grounded), at.z));
      paint.assign(mix(paint, color(PALETTE.ink), ink.frayed(shade, streaks).mul(0.99)));

      // where the land bends out of sight a line is drawn
      const view = normalize(cameraPosition.sub(at));
      const crest = smoothstep(0.075, 0.015, abs(dot(normal, view))).mul(smoothstep(12, 40, cameraPosition.sub(at).length()));
      paint.assign(mix(paint, color(PALETTE.ink), crest.mul(streaks.mul(0.7).add(0.15))));
      return ink.haze(paint, at);
    })() as never;
    this.mesh = new TerrainMesh(this.terrain, this.#material);
  }

  /** Which land is wanted; before the update of the budget. */
  follow({x, z}: Readonly<Vector3>): void {
    this.terrain.follow(x, z);
  }

  update(renderer: WebGPURenderer): void {
    this.terrain.update(renderer);
  }

  draw(camera: Camera): void {
    this.mesh.update(camera);
  }

  dispose(): void {
    this.mesh.dispose();
    this.terrain.dispose();
    this.#material.dispose();
  }
}
