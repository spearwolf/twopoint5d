import {
  FeatureSprites,
  type ImpostorSheet,
  ImpostorShadowPass,
  ImpostorSpriteKind,
  type SpriteKindApiOf,
} from '@spearwolf/twopoint5d';
import {abs, max, mix, smoothstep, sub, texture, uniform} from 'three/tsl';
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
  type Vector3,
  type WebGPURenderer,
} from 'three/webgpu';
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

/** texels along each side of either map */
const MAP_SIZE = 2048;

/** half the side of the near map, in metres: 3 cm a texel */
const NEAR_HALF = 32;

/** how far the camera moves before the near map follows it and is drawn again, in metres */
const NEAR_REDRAW = 4;

/** One map of the shadows: a square of ground seen from straight above, 1 in shadow and 0 in the sun. */
class ShadeMap {
  readonly target: RenderTarget;
  readonly camera: OrthographicCamera;
  /** the middle of the square on the ground, for the shader */
  readonly center = uniform(new Vector2());
  readonly half: number;
  dirty = true;

  constructor(half: number, samples: number) {
    this.half = half;
    this.target = new RenderTarget(MAP_SIZE, MAP_SIZE, {
      format: RedFormat,
      type: UnsignedByteType,
      depthBuffer: false,
      samples,
      // a multisampled target gets no mipmaps: WebGL 2 leaves them empty after the resolve. The near map
      // that takes the samples is seen magnified, and hands over to the far map before it shrinks much
      generateMipmaps: samples === 0,
      minFilter: samples === 0 ? LinearMipmapLinearFilter : LinearFilter,
    });
    // straight down, +x to the right and -z up: the texture is the ground as a map
    this.camera = new OrthographicCamera(-half, half, half, -half, 0, 200);
    this.camera.up.set(0, 0, -1);
    this.placeAt(0, 0);
  }

  placeAt(x: number, z: number): void {
    this.center.value.set(x, z);
    this.camera.position.set(x, 100, z);
    this.camera.lookAt(x, 0, z);
    this.camera.updateMatrixWorld();
    this.dirty = true;
  }

  /** the map at `xz`, a world position on the ground; v of the texture runs along +z, as the camera's down */
  read(xz: Node<'vec2'>): Node<'float'> {
    const uv = sub(xz, this.center)
      .div(2 * this.half)
      .add(0.5);
    return texture(this.target.texture, uv).r as unknown as Node<'float'>;
  }
}

export interface GroundShadeOptions {
  sheets: readonly ImpostorSheet[];
  places: readonly PalmPlace[];
  /** the dish, unturned at the origin, whose shadow falls into the same maps */
  dish: BufferGeometry;
  /** half the width of the square around the origin that the far map covers */
  extent: number;
}

/**
 * Where the shadows of the grove lie on the sand, in two maps seen from straight above: a far one over the
 * whole grove, drawn when the sun moves, and a near one of 64 m around the camera, 3 cm a texel with four
 * samples a pixel, which follows the camera on its texel grid, so that it does not swim, and is drawn again
 * each time the camera has moved 4 m. `ImpostorShadowPass` draws every palm into both, whether the palm is
 * drawn as a mesh or as a sprite, so its shadow never changes at the hand-over; the dish adds its mesh,
 * flattened onto the ground along the sun. Shadows that overlap blend by the larger value and do not darken
 * each other.
 */
export class GroundShade {
  readonly #scene = new Scene();
  readonly #far: ShadeMap;
  readonly #near = new ShadeMap(NEAR_HALF, 4);
  readonly #shadows: FeatureSprites<SpriteKindApiOf<typeof ImpostorSpriteKind>>[];
  readonly #dish: Mesh<BufferGeometry, MeshBasicNodeMaterial>;
  #nearAt: Vector2 | undefined;

  constructor({sheets, places, dish, extent}: GroundShadeOptions) {
    this.#far = new ShadeMap(extent, 0);

    // one mesh per growth over the whole grove; its sprites are hidden, only their shadow is drawn
    this.#shadows = sheets.map((sheet, growth) => {
      const own = places.filter((place) => place.growth === growth);
      const shadows = new FeatureSprites(ImpostorSpriteKind, {
        capacity: Math.max(own.length, 1),
        ...sheet.options,
        attributeUsage: {static: ['position']},
        passes: [ImpostorShadowPass],
      });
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
      return shadows;
    });

    const dishShadow = blendByMax(new MeshBasicNodeMaterial({color: 0xffffff, side: DoubleSide}));
    this.#dish = new Mesh(dish, dishShadow);
    this.#dish.matrixAutoUpdate = false;
    this.#scene.add(this.#dish);
  }

  /**
   * How deep in shadow the ground is at `xz`, a world position on the ground: 0 in the sun, 1 in shadow. The
   * near map where it covers, fading into the far map over the outer quarter of its half.
   */
  shadeAt(xz: Node<'vec2'>): Node<'float'> {
    const off = abs(sub(xz, this.#near.center));
    const near = sub(1, smoothstep(NEAR_HALF * 0.7, NEAR_HALF * 0.95, max(off.x, off.y)));
    return mix(this.#far.read(xz), this.#near.read(xz), near) as unknown as Node<'float'>;
  }

  /** Points the shadows away from `towardsSun`, a unit vector to the sun; both maps are drawn again. */
  setSun(towardsSun: Vector3): void {
    for (const shadows of this.#shadows) {
      shadows.setUniform('shadowLight', towardsSun.x, towardsSun.y, towardsSun.z, 0);
      shadows.update();
    }
    // the dish laid flat onto the ground, along the light
    this.#dish.matrix.copy(
      new Matrix4().set(1, -towardsSun.x / towardsSun.y, 0, 0, 0, 0, 0, 0.01, 0, -towardsSun.z / towardsSun.y, 1, 0, 0, 0, 0, 1),
    );
    this.#dish.matrixWorldNeedsUpdate = true;
    this.#far.dirty = true;
    this.#near.dirty = true;
  }

  /** Moves the near map to the camera, on its texel grid, once the camera has gone 4 m from where it was drawn. */
  follow(camera: Vector3): void {
    const texel = (2 * NEAR_HALF) / MAP_SIZE;
    const at = new Vector2(Math.round(camera.x / texel) * texel, Math.round(camera.z / texel) * texel);
    if (this.#nearAt !== undefined && at.distanceTo(this.#nearAt) < NEAR_REDRAW) return;
    this.#nearAt = at;
    this.#near.placeAt(at.x, at.y);
  }

  /** Draws the maps whose sun or place changed since they were drawn last. */
  render(renderer: WebGPURenderer): void {
    if (!this.#far.dirty && !this.#near.dirty) return;
    const target = renderer.getRenderTarget();
    const clearColor = renderer.getClearColor(new Color());
    const clearAlpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 0);
    for (const map of [this.#far, this.#near]) {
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
    for (const shadows of this.#shadows) shadows.dispose();
    this.#dish.material.dispose();
    this.#far.target.dispose();
    this.#near.target.dispose();
  }
}
