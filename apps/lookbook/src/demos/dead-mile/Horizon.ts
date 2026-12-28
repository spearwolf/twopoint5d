import {
  AtlasFrame,
  AxisBillboardPlacement,
  ColorOrder,
  defineFeature,
  defineSprite,
  FeatureSprites,
  InstancePosition,
  QuadBase,
  QuadSize,
  TextureColor,
} from '@spearwolf/twopoint5d';
import {
  cameraPosition,
  color,
  dot,
  Fn,
  mix,
  normalize,
  positionLocal,
  positionWorld,
  pow,
  smoothstep,
  vec3,
  vec4,
} from 'three/tsl';
import {BackSide, Group, Mesh, MeshBasicNodeMaterial, SphereGeometry, type Vector3} from 'three/webgpu';
import {atlasFrame} from '../utils/atlasFrame';
import {SeededRandom} from '../utils/seededRandom';
import type {Picture} from './assets';
import {type Look, type N, PALETTE, SUN_SEEN} from './look';

/** metres to the clouds and to the rocks: nobody ever gets there, they travel with the eye */
const [CLOUDS_AWAY, ROCKS_AWAY] = [1500, 1300];

/** The end of the world: a burning sky, the sun half gone, torn clouds, and flat-topped rocks that stand against it. */
export class Horizon {
  readonly root = new Group();
  readonly #dome: Mesh<SphereGeometry, MeshBasicNodeMaterial>;
  readonly #cutouts;

  constructor(look: Look, {atlas, texture}: Picture) {
    const material = new MeshBasicNodeMaterial({side: BackSide, depthWrite: false, fog: false});
    material.colorNode = Fn(() => {
      const way: N = normalize(positionLocal).toVar();
      const up: N = way.y.max(0);
      const toSun: N = dot(way, vec3(SUN_SEEN)).max(0).toVar();
      // flat bands, as the sky of a print has them, each edge as rough as a brush
      const rough = way.x.mul(37).sin().mul(way.z.mul(29).sin()).mul(0.006);
      const height = up.add(rough);
      const band = (edge: number): N => smoothstep(edge, edge + 0.008, height);
      const tone: N = look.airAt(way).toVar();
      tone.assign(mix(tone, mix(color('#a83a1c'), color('#f4701c'), smoothstep(0.35, 0.95, toSun)), band(0.075).mul(0.8)));
      tone.assign(mix(tone, mix(color('#7d2a1c'), color('#e2541a'), smoothstep(0.45, 0.98, toSun)), band(0.17).mul(0.85)));
      tone.assign(mix(tone, mix(color('#54201d'), color('#b93c18'), smoothstep(0.5, 1, toSun)), band(0.31).mul(0.9)));
      tone.assign(mix(tone, color('#2c1216'), smoothstep(0.42, 0.95, height).mul(0.85)));
      tone.addAssign(color(PALETTE.blaze).mul(pow(toSun, 24).mul(0.55)));
      const disc = smoothstep(0.9946, 0.9949, toSun);
      const sun = mix(color('#ffb43c'), color('#fff0b4'), smoothstep(-0.03, 0.2, way.y)).mul(1.25);
      return mix(tone, sun, disc);
    })() as never;
    this.#dome = new Mesh(new SphereGeometry(1900, 48, 32), material);
    this.#dome.renderOrder = -10;
    this.#dome.frustumCulled = false;

    // the rocks sink into the same air as everything else, clouds do not
    const Air = defineFeature({
      name: 'horizonAir',
      color: {
        order: ColorOrder.Light,
        transform: (paint: N) => {
          const way: N = normalize((positionWorld as N).sub(cameraPosition));
          const low = smoothstep(0.13, -0.01, way.y);
          return vec4(mix(paint.rgb, look.airAt(way), low.mul(0.62).add(0.16)), paint.a);
        },
      },
    } as never);
    const Cutout = defineSprite({
      base: QuadBase,
      features: [InstancePosition, AxisBillboardPlacement, QuadSize, AtlasFrame, TextureColor, Air],
    });

    const random = new SeededRandom(66);
    const wanted: {name: string; angle: number; away: number; foot: number; width: number}[] = [];
    const clouds = ['dark-1', 'dark-2', 'pale-1', 'dark-3', 'dark-4', 'pale-2', 'dark-5', 'pale-3'];
    for (let i = 0; i < 30; i++) {
      const high = i % 3;
      wanted.push({
        name: clouds[(i * 5) % clouds.length]!,
        angle: ((i + random.range(-0.35, 0.35)) / 30) * 2 * Math.PI,
        away: CLOUDS_AWAY + i,
        foot: [150, 290, 470][high]! + random.range(-50, 60),
        width: random.range(520, 980),
      });
    }
    const rocks = ['mesa', 'buttes', 'table', 'needle', 'steps', 'mesa', 'table', 'arch', 'buttes', 'steps', 'needle'];
    const sunAngle = Math.atan2(SUN_SEEN.x, SUN_SEEN.z);
    rocks.forEach((name, i) => {
      // none before the sun
      const angle = sunAngle + 0.27 + ((i + random.range(-0.25, 0.25)) / rocks.length) * (2 * Math.PI - 0.5);
      const width = {needle: 110, table: 620, arch: 230}[name] ?? random.range(300, 430);
      wanted.push({name, angle, away: ROCKS_AWAY - i, foot: -4, width});
    });

    const sprites = new FeatureSprites(Cutout, {
      capacity: wanted.length,
      baseArgs: [0.5, 0.5, 0, 0.5],
      textures: {colorMap: texture},
      transparent: true,
      depthWrite: false,
      fog: false,
    });
    for (const {name, angle, away, foot, width} of wanted) {
      const frame = atlasFrame(atlas, 'Horizon', name);
      const sprite = sprites.createSprite()!;
      sprite.setFrame(frame);
      sprite.setSize(width, (width * frame.coords.height) / frame.coords.width);
      sprite.setPosition(Math.sin(angle) * away, foot, Math.cos(angle) * away);
    }
    sprites.renderOrder = -5;
    sprites.frustumCulled = false;
    sprites.update();
    this.#cutouts = sprites;
    this.root.add(this.#dome, sprites);
  }

  follow(eye: Vector3): void {
    this.root.position.set(eye.x, 0, eye.z);
  }

  dispose(): void {
    this.root.removeFromParent();
    this.#dome.geometry.dispose();
    this.#dome.material.dispose();
    this.#cutouts.dispose();
  }
}
