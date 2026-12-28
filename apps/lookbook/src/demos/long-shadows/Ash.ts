import {
  BillboardPlacement,
  ColorOrder,
  defineFeature,
  defineSprite,
  FeatureSprites,
  InstancePosition,
  MeshOrder,
  QuadBase,
  QuadSize,
  type Wind,
} from '@spearwolf/twopoint5d';
import {cameraPosition, color, mix, sin, smoothstep, uniform, varying, vec3, vec4} from 'three/tsl';
import {heightAt} from './land';
import {type Ink, type N, PALETTE} from './ink';

/** the box around the eye the flakes fill, in metres, and how many there are */
const [BOX, FLAKES] = [36, 420];

/**
 * Ash in the wind. The flakes are placed once and never written again: each drifts through a box that goes with the eye
 * and comes back in at the other side, all of it in the vertex stage.
 */
export class Ash {
  readonly sprites;
  readonly #blown = uniform(0);
  readonly #ground = uniform(0);

  constructor(ink: Ink, wind: Wind) {
    const from: N = (vec3 as N)(cameraPosition.x, this.#ground.add(BOX * 0.2), cameraPosition.z);
    /** Where a flake is in its box by now, from the middle of the box. */
    const inBox = (seed: N): N => {
      const way: N = this.#blown.mul(seed.y.mul(0.012).add(0.8));
      const flutter: N = vec3(sin(way.mul(1.3).add(seed.x)), sin(way.mul(1.7).add(seed.z)), sin(way.mul(1.1).add(seed.y)));
      const blown: N = (vec3 as N)(wind.directionNode.x.mul(way), way.mul(-0.12), wind.directionNode.y.mul(way));
      return seed
        .add(blown)
        .add(flutter.mul(0.4))
        .sub(from)
        .div(BOX)
        .fract()
        .sub(0.5)
        .mul(vec3(BOX, BOX * 0.4, BOX));
    };
    const Drift = defineFeature({
      name: 'ashDrift',
      requires: ['instancePosition'],
      mesh: {
        order: MeshOrder.Offset,
        transform: (position: N, {attribute}: N) => {
          const seed: N = attribute('instancePosition');
          return position.sub(seed).add(from).add(inBox(seed));
        },
      },
    } as never);
    const Fleck = defineFeature({
      name: 'ashFleck',
      requires: ['instancePosition'],
      color: {
        order: ColorOrder.Light,
        transform: (_paint: N, {attribute}: N) => {
          const seed: N = attribute('instancePosition');
          const away: N = varying(inBox(seed).length());
          const pale = smoothstep(0.35, 0.4, seed.x.div(BOX).add(0.5));
          const seen = smoothstep(1.2, 4, away).mul(smoothstep(BOX * 0.5, BOX * 0.3, away));
          return vec4(mix(color(PALETTE.ink), ink.bone, pale) as N, seen.mul(0.85));
        },
      },
    } as never);
    const Flake = defineSprite({base: QuadBase, features: [InstancePosition, BillboardPlacement, QuadSize, Drift, Fleck]});
    this.sprites = new FeatureSprites(Flake, {capacity: FLAKES, transparent: true, depthWrite: false});
    this.sprites.frustumCulled = false; // they are where the eye is, whatever their places say
    for (let i = 0; i < FLAKES; i++) {
      const flake = this.sprites.createSprite()!;
      const [x, y, z] = [Math.random(), Math.random(), Math.random()].map((at) => (at - 0.5) * BOX) as [number, number, number];
      flake.setPosition(x, y, z);
      flake.setSize(0.015 + Math.random() * 0.035, 0.008 + Math.random() * 0.014);
    }
  }

  update({x, z}: {x: number; z: number}, seconds: number): void {
    this.#blown.value += seconds * 3.2;
    this.#ground.value = heightAt(x, z);
    this.sprites.update();
  }

  dispose(): void {
    this.sprites.dispose();
  }
}
