import {
  FeatureSprites,
  type ImpostorSheet,
  ImpostorShadowPass,
  ImpostorSpriteKind,
  type SpriteKindApiOf,
} from '@spearwolf/twopoint5d';
import {texture, vec2} from 'three/tsl';
import {
  type BufferGeometry,
  Color,
  CustomBlending,
  DoubleSide,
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

export interface GroundShadeOptions {
  sheets: readonly ImpostorSheet[];
  places: readonly PalmPlace[];
  /** the dish, unturned at the origin, whose shadow falls into the same texture */
  dish: BufferGeometry;
  /** half the width of the square of ground the texture covers, around the origin */
  extent: number;
  /** texels along each side */
  size: number;
}

/**
 * Where the shadows of the grove lie on the sand: a texture seen from straight above, 1 in shadow and 0
 * in the sun. `ImpostorShadowPass` draws every palm into it, whether the palm is drawn as a mesh or as a
 * sprite, so its shadow never changes at the hand-over; the dish adds its mesh, flattened onto the ground
 * along the sun. Shadows that overlap blend by the larger value and do not darken each other. Drawn
 * again only after `setSun()`: a sun that stands costs no shadow work per frame.
 */
export class GroundShade {
  readonly #target: RenderTarget;
  readonly #scene = new Scene();
  readonly #camera: OrthographicCamera;
  readonly #shadows: FeatureSprites<SpriteKindApiOf<typeof ImpostorSpriteKind>>[];
  readonly #dish: Mesh<BufferGeometry, MeshBasicNodeMaterial>;
  readonly #extent: number;
  #dirty = true;

  constructor({sheets, places, dish, extent, size}: GroundShadeOptions) {
    this.#extent = extent;
    this.#target = new RenderTarget(size, size, {
      format: RedFormat,
      type: UnsignedByteType,
      depthBuffer: false,
      generateMipmaps: true,
    });

    // straight down, +x to the right and -z up: the texture is the ground as a map
    this.#camera = new OrthographicCamera(-extent, extent, extent, -extent, 0, 200);
    this.#camera.up.set(0, 0, -1);
    this.#camera.position.set(0, 100, 0);
    this.#camera.lookAt(0, 0, 0);
    this.#camera.updateMatrixWorld();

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

  /** How deep in shadow the ground is at `xz`, a world position on the ground: 0 in the sun, 1 in shadow. */
  shadeAt(xz: Node<'vec2'>): Node<'float'> {
    const across = 2 * this.#extent;
    // the bottom row of the texture is the +z edge of the square
    const uv = vec2(xz.x.div(across).add(0.5), xz.y.div(across).negate().add(0.5));
    return texture(this.#target.texture, uv).r as unknown as Node<'float'>;
  }

  /** Points the shadows away from `towardsSun`, a unit vector to the sun; they are drawn again at the next `render()`. */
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
    this.#dirty = true;
  }

  /** Draws the shadows into the texture, if the sun moved since they were drawn last. */
  render(renderer: WebGPURenderer): void {
    if (!this.#dirty) return;
    this.#dirty = false;
    const target = renderer.getRenderTarget();
    const clearColor = renderer.getClearColor(new Color());
    const clearAlpha = renderer.getClearAlpha();
    renderer.setRenderTarget(this.#target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(this.#scene, this.#camera);
    renderer.setRenderTarget(target);
    renderer.setClearColor(clearColor, clearAlpha);
  }

  dispose(): void {
    for (const shadows of this.#shadows) shadows.dispose();
    this.#dish.material.dispose();
    this.#target.dispose();
  }
}
