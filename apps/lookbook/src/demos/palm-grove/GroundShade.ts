import {
  FeatureSprites,
  type ImpostorSheet,
  ImpostorShadowPass,
  ImpostorSpriteKind,
  type SpriteKindApiOf,
} from '@spearwolf/twopoint5d';
import {abs, max, mix, mul, smoothstep, sub, texture, uniform} from 'three/tsl';
import {
  type BufferGeometry,
  Color,
  CustomBlending,
  DoubleSide,
  LinearFilter,
  LinearMipmapLinearFilter,
  type Material,
  Matrix4,
  MaxEquation,
  Mesh,
  MeshBasicNodeMaterial,
  type Node,
  OneFactor,
  OrthographicCamera,
  RedFormat,
  RenderTarget,
  Scene,
  UnsignedByteType,
  Vector2,
  Vector3,
  type WebGPURenderer,
} from 'three/webgpu';
import {NEAR_HALF, nearMapHalf} from './nearPalms';
import type {PalmPlace} from './scatter';

/** Blends by the larger value, so that two shadows over each other are no darker than one. */
const blendByMax = <M extends Material>(material: M): M =>
  Object.assign(material, {
    transparent: true,
    blending: CustomBlending,
    blendEquation: MaxEquation,
    blendEquationAlpha: MaxEquation,
    // WebGPU takes no other factors with max
    blendSrc: OneFactor,
    blendDst: OneFactor,
    blendSrcAlpha: OneFactor,
    blendDstAlpha: OneFactor,
  });

/** texels along each side of every map */
const MAP_SIZE = 2048;

/** half the side of the middle map, in metres: 19 cm a texel */
const MIDDLE_HALF = 192;

/** how far the camera moves before the middle map follows it and is drawn again, in metres */
const MIDDLE_REDRAW = 16;

/**
 * One map of the shadows: a square of ground seen from straight above, 1 in shadow and 0 in the sun, that
 * may follow the camera and change its size.
 */
class ShadeMap {
  readonly target: RenderTarget;
  readonly camera: OrthographicCamera;
  /** the middle of the square on the ground, for the shader */
  readonly center = uniform(new Vector2());
  /** half its side, for the shader */
  readonly halfSide = uniform(1);
  dirty = true;
  #at: Vector2 | undefined;

  constructor(half: number, samples: number) {
    this.target = new RenderTarget(MAP_SIZE, MAP_SIZE, {
      format: RedFormat,
      type: UnsignedByteType,
      depthBuffer: false,
      samples,
      // a multisampled target gets no mipmaps: WebGL 2 leaves them empty after the resolve. The near map
      // that takes the samples is seen magnified, and hands over to the middle map before it shrinks much
      generateMipmaps: samples === 0,
      minFilter: samples === 0 ? LinearMipmapLinearFilter : LinearFilter,
    });
    // straight down, +x to the right and -z up: the texture is the ground as a map
    this.camera = new OrthographicCamera(-1, 1, 1, -1, 0, 200);
    this.camera.up.set(0, 0, -1);
    this.#resize(half);
    this.#placeAt(0, 0);
  }

  get half(): number {
    return this.halfSide.value;
  }

  /**
   * Moves the map to `x`, `z` on its texel grid, so that it does not swim, once the camera has gone `redraw`
   * metres from where it was drawn; at once for another `half`.
   */
  follow(x: number, z: number, half: number, redraw: number): void {
    if (half !== this.half) {
      this.#resize(half);
      this.#at = undefined;
    }
    const texel = (2 * half) / MAP_SIZE;
    const at = new Vector2(Math.round(x / texel) * texel, Math.round(z / texel) * texel);
    if (this.#at !== undefined && at.distanceTo(this.#at) < redraw) return;
    this.#at = at;
    this.#placeAt(at.x, at.y);
  }

  /** the map at `xz`, a world position on the ground; v of the texture runs along +z, as the camera's down */
  read(xz: Node<'vec2'>): Node<'float'> {
    const uv = sub(xz, this.center).div(mul(this.halfSide, 2)).add(0.5);
    return texture(this.target.texture, uv).r as unknown as Node<'float'>;
  }

  /** 1 inside the map, falling to 0 over the outer quarter of its half, from 0.7 to 0.95 of it */
  weight(xz: Node<'vec2'>): Node<'float'> {
    const off = abs(sub(xz, this.center));
    return sub(1, smoothstep(mul(this.halfSide, 0.7), mul(this.halfSide, 0.95), max(off.x, off.y))) as unknown as Node<'float'>;
  }

  #resize(half: number): void {
    this.halfSide.value = half;
    Object.assign(this.camera, {left: -half, right: half, top: half, bottom: -half});
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  #placeAt(x: number, z: number): void {
    this.center.value.set(x, z);
    this.camera.position.set(x, 100, z);
    this.camera.lookAt(x, 0, z);
    this.camera.updateMatrixWorld();
    this.dirty = true;
  }
}

type ShadowSprites = FeatureSprites<SpriteKindApiOf<typeof ImpostorSpriteKind>>;

/**
 * Where the shadows of the grove lie on the sand, in three maps seen from straight above, each 2048²:
 *
 * - the far map over the whole grove, with mipmaps, drawn when the sun moves;
 * - the middle map of 384 m around the camera, 19 cm a texel, with mipmaps, drawn again each time the camera
 *   has moved 16 m;
 * - the near map around the camera with four samples a pixel, 64 m wide on the ground and as wide as the
 *   next power of two above the height of the camera, so that a camera high up sees it sharp as well;
 *   drawn again each time the camera has moved an eighth of its half, and when it changes its size.
 *
 * The near and the middle map follow the camera on their texel grid, so that they do not swim. The sand
 * reads the near map, fading into the middle map, fading into the far map. `ImpostorShadowPass` draws every
 * palm into all three, whether the palm is drawn as a mesh or as a sprite, so its shadow never changes at
 * the hand-over; the dish adds its mesh, flattened onto the ground along the sun. Shadows that overlap blend
 * by the larger value and do not darken each other. The maps stay when the palms are planted anew.
 */
export class GroundShade {
  readonly #scene = new Scene();
  readonly #far = new ShadeMap(NEAR_HALF, 0);
  readonly #middle = new ShadeMap(MIDDLE_HALF, 0);
  readonly #near = new ShadeMap(NEAR_HALF, 4);
  /** 1 while the middle map is wider than the near map, 0 once the near map covers it */
  readonly #middleInUse = uniform(1);
  readonly #towardsSun = new Vector3(0, 1, 0);
  #extent = NEAR_HALF;
  #shadows: ShadowSprites[] = [];
  readonly #dish: Mesh<BufferGeometry, MeshBasicNodeMaterial>;

  /** `dish` is the dish, unturned at the origin, whose shadow falls into the same maps. */
  constructor(dish: BufferGeometry) {
    const dishShadow = blendByMax(new MeshBasicNodeMaterial({color: 0xffffff, side: DoubleSide}));
    this.#dish = new Mesh(dish, dishShadow);
    this.#dish.matrixAutoUpdate = false;
    this.#scene.add(this.#dish);
  }

  /**
   * Throws the shadows of the palms at `places`, one mesh per growth over the whole grove, in place of
   * those before; `extent` is half the width of the square around the origin that the far map covers.
   */
  plant(sheets: readonly ImpostorSheet[], places: readonly PalmPlace[], extent: number): void {
    this.uproot();
    this.#extent = extent;
    this.#far.follow(0, 0, extent, 0);
    // its sprites are hidden, only their shadow is drawn
    for (const [growth, sheet] of sheets.entries()) {
      const own = places.filter((place) => place.growth === growth);
      const shadows = new FeatureSprites(ImpostorSpriteKind, {
        capacity: Math.max(own.length, 1),
        ...sheet.options,
        attributeUsage: {static: ['position']},
        passes: [ImpostorShadowPass],
      });
      this.#shadows.push(shadows);
      shadows.material!.visible = false;
      blendByMax(shadows.passes['shadow']!.material);
      shadows.setUniform('shadowColor', 1, 1, 1, 1);
      for (const {x, z, yaw, scale} of own) {
        const palm = shadows.createSprite()!;
        palm.setPosition(x, 0, z);
        palm.yaw = yaw;
        palm.scale = scale;
      }
      this.#scene.add(shadows);
    }
    this.setSun(this.#towardsSun);
  }

  /** Takes the shadows of the palms away; the dish keeps its own. */
  uproot(): void {
    for (const shadows of this.#shadows) {
      shadows.removeFromParent();
      shadows.dispose();
    }
    this.#shadows = [];
    this.#dirty();
  }

  /**
   * How deep in shadow the ground is at `xz`, a world position on the ground: 0 in the sun, 1 in shadow. Each
   * map fades into the next one out inside its own square, so that every rim lies on the outer map alone.
   */
  shadeAt(xz: Node<'vec2'>): Node<'float'> {
    const middle = mix(this.#far.read(xz), this.#middle.read(xz), mul(this.#middle.weight(xz), this.#middleInUse));
    return mix(middle, this.#near.read(xz), this.#near.weight(xz)) as unknown as Node<'float'>;
  }

  /** Points the shadows away from `towardsSun`, a unit vector to the sun; every map is drawn again. */
  setSun(towardsSun: Vector3): void {
    this.#towardsSun.copy(towardsSun);
    for (const shadows of this.#shadows) {
      shadows.setUniform('shadowLight', towardsSun.x, towardsSun.y, towardsSun.z, 0);
      shadows.update();
    }
    // the dish laid flat onto the ground, along the light
    this.#dish.matrix.copy(
      new Matrix4().set(1, -towardsSun.x / towardsSun.y, 0, 0, 0, 0, 0, 0.01, 0, -towardsSun.z / towardsSun.y, 1, 0, 0, 0, 0, 1),
    );
    this.#dish.matrixWorldNeedsUpdate = true;
    this.#dirty();
  }

  #dirty(): void {
    this.#far.dirty = true;
    this.#middle.dirty = true;
    this.#near.dirty = true;
  }

  /** Moves the near and the middle map along with the camera, and sizes the near map by its height. */
  follow(camera: Vector3): void {
    const half = nearMapHalf(camera.y, this.#near.half, this.#extent);
    this.#near.follow(camera.x, camera.z, half, half / 8);
    this.#middle.follow(camera.x, camera.z, MIDDLE_HALF, MIDDLE_REDRAW);
    this.#middleInUse.value = half < MIDDLE_HALF ? 1 : 0;
  }

  /** Draws the maps whose sun or place changed since they were drawn last. */
  render(renderer: WebGPURenderer): void {
    // a middle map the near map covers is not read, and drawn only once it is read again
    const maps = this.#middleInUse.value === 1 ? [this.#far, this.#middle, this.#near] : [this.#far, this.#near];
    if (!maps.some((map) => map.dirty)) return;
    const target = renderer.getRenderTarget();
    const clearColor = renderer.getClearColor(new Color());
    const clearAlpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 0);
    for (const map of maps) {
      if (!map.dirty) continue;
      map.dirty = false;
      renderer.setRenderTarget(map.target);
      renderer.clear();
      renderer.render(this.#scene, map.camera);
    }
    renderer.setRenderTarget(target);
    renderer.setClearColor(clearColor, clearAlpha);
  }

  dispose(): void {
    this.uproot();
    this.#dish.material.dispose();
    for (const map of [this.#far, this.#middle, this.#near]) map.target.dispose();
  }
}
