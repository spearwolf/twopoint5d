import {
  AxisBillboardPlacement,
  ColorOrder,
  defineFeature,
  defineSprite,
  FeatureSprites,
  type FeatureSpritesOf,
  gridBase,
  InstancePosition,
  QuadSize,
  type SpriteOf,
  TextureColor,
} from '@spearwolf/twopoint5d';
import {add, float, length, mul, oneMinus, positionLocal, smoothstep, sub, vec2, vec3, vec4} from 'three/tsl';
import {type Camera, type Node, type Object3D, type Texture, Vector3} from 'three/webgpu';
import {LIFT, liftAt} from './hackerPose';
import type {NightLight} from './nightLight';
import {screenGlow} from './screenGlow';

/** `hacker.webp` in pixels, the line the hacker sits on its bottom edge, and the place of the face in it */
const PICTURE = {width: 1352, height: 616, face: [660, 213], eyes: 24} as const;
/** the width of the picture in the wood, in metres: larger than life, the clearing is the hacker's */
const WIDTH = 6.4;
const HEIGHT = (WIDTH * PICTURE.height) / PICTURE.width;
/** the height of the face over the ground, and how far before the picture the serpents leave it, in metres */
const FACE = HEIGHT * (1 - PICTURE.face[1] / PICTURE.height);
const BEFORE = 0.2;
/** the picture breathes: its height swells by this share, once in so many seconds */
const BREATH = {share: 0.007, seconds: 3.6} as const;

/** The eyes that open in the dark of the hood while the hacker calls: two green slits, `hackerEyes` from 0 to 1. */
const Eyes = defineFeature({
  name: 'hackerEyes',
  uniforms: {hackerEyes: 0},
  color: {
    order: ColorOrder.Light + 20,
    transform: (color, ctx) => vec4(add(color.rgb, eyes(ctx)), color.a) as unknown as Node<'vec4'>,
  },
  emission: {order: 500, transform: (emission, ctx) => add(emission, mul(eyes(ctx), 1.6)) as unknown as Node<'vec3'>},
});

function eyes({uv, uniform}: {uv: Node<'vec2'>; uniform: <T extends string>(name: string) => Node<T>}): Node<'vec3'> {
  const open = uniform<'float'>('hackerEyes');
  const pixel = mul(uv, vec2(PICTURE.width, PICTURE.height));
  const eye = (side: number) => {
    const off = sub(pixel, vec2(PICTURE.face[0] + side * PICTURE.eyes, PICTURE.face[1]));
    // slanted down towards the nose, narrow
    const slit = vec2(off.x.div(11), sub(off.y, mul(off.x, -0.35 * side)).div(add(1, mul(open, 5))));
    return oneMinus(smoothstep(0.55, 1, length(slit)));
  };
  return mul(vec3(0.3, 2.6, 1), mul(add(eye(-1), eye(1)), open)) as unknown as Node<'vec3'>;
}

/** a single sprite, its foot the middle of its bottom edge */
const hackerKind = (night: NightLight) =>
  defineSprite({
    base: gridBase({columns: 1, rows: 1}),
    features: [
      InstancePosition,
      AxisBillboardPlacement,
      QuadSize,
      TextureColor,
      // the painted light stays readable: the hacker sits in the light of its own screens
      screenGlow(
        'hackerLight',
        (paint) => {
          const lit = night.flat(paint, positionLocal as unknown as Node<'vec3'>, float(0.55) as unknown as Node<'float'>, 0.004);
          return add(mul(paint, vec3(0.34, 0.3, 0.42)), mul(lit, 0.16)) as unknown as Node<'vec3'>;
        },
        {rows: 17, bloom: 0.5},
      ),
      Eyes,
    ],
  });

/**
 * The hacker in the clearing: one painted sprite that always faces the camera, hooded, on its laptop between stacks of
 * old monitors. The screens flicker with rows of code and glow; the picture breathes. A call opens two green eyes in
 * the dark of the hood and lets the serpents out of it at {@link LIFT}`.fireAt`.
 */
export class Hacker {
  readonly #sprites: FeatureSpritesOf<ReturnType<typeof hackerKind>>;
  readonly #sprite: SpriteOf<ReturnType<typeof hackerKind>>;
  readonly #night: NightLight;
  readonly #origin = new Vector3();
  #callStart = Number.NaN;
  #fired = false;

  /** `picture` is `hacker.webp`; it stays the caller's. */
  constructor(scene: Object3D, {picture, night}: {picture: Texture; night: NightLight}) {
    this.#night = night;
    this.#sprites = new FeatureSprites(hackerKind(night), {
      capacity: 1,
      alphaTest: 0.5,
      textures: {colorMap: picture},
      baseArgs: [0.5, 0.5, 0, 0.5],
      attributeUsage: {dynamic: ['quadSize']},
    });
    this.#sprites.name = 'hacker-wood hacker';
    const sprite = this.#sprites.createSprite();
    if (sprite === undefined) throw new Error('Hacker: no room for the sprite');
    sprite.setPosition(0, 0, 0);
    this.#sprite = sprite;
    scene.add(this.#sprites);
  }

  /** whether a call runs */
  get lifting(): boolean {
    return !Number.isNaN(this.#callStart);
  }

  /** Starts a call at `now` (seconds, the clock of {@link update}) and answers `true`; `false` while one runs. */
  call(now: number): boolean {
    if (this.lifting) return false;
    this.#callStart = now;
    this.#fired = false;
    return true;
  }

  /**
   * Poses the hacker at `now`; before every frame. Calls `onFire` once per call, at {@link LIFT}`.fireAt` — or in the
   * first frame past it — with the place of the face the serpents leave from, a vector of the hacker's: copy it to
   * keep it. With `still` the picture does not breathe.
   */
  update(now: number, camera: Camera, still: boolean, onFire: (origin: Vector3, now: number) => void): void {
    const seconds = now - this.#callStart;
    const lift = this.lifting ? liftAt(seconds) : 0;
    const breath = still ? 0 : BREATH.share * Math.sin((2 * Math.PI * now) / BREATH.seconds);
    this.#sprite.setSize(WIDTH, HEIGHT * (1 + breath + 0.02 * lift));
    this.#sprites.setUniform('hackerEyes', lift);
    // reduced motion holds the rows of code and the flicker of the screens
    this.#sprites.setUniform('time', still ? 0 : now);
    this.#night.lamp = (still ? 1 : 0.95 + 0.05 * Math.sin(now * 23)) * (1 + 0.5 * lift);
    this.#sprites.update();

    if (!this.lifting) return;
    if (!this.#fired && seconds >= LIFT.fireAt) {
      this.#fired = true;
      const {x, z} = camera.position;
      const away = Math.hypot(x, z) || 1;
      onFire(this.#origin.set((x / away) * BEFORE, FACE, (z / away) * BEFORE), now);
    }
    if (seconds >= LIFT.downAt + LIFT.down) this.#callStart = Number.NaN;
  }

  /** Takes the hacker out of the scene and releases the sprite; the picture stays the caller's. */
  dispose(): void {
    this.#sprites.removeFromParent();
    this.#sprites.dispose();
  }
}
