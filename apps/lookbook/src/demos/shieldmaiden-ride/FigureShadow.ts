import {dot, float, max, positionWorld, smoothstep, texture, uniform, vec2, vec4} from 'three/tsl';
import {
  Color,
  DoubleSide,
  HalfFloatType,
  NearestFilter,
  NodeMaterial,
  type Object3D,
  OrthographicCamera,
  RenderTarget,
  type Scene,
  Vector3,
  type WebGPURenderer,
} from 'three/webgpu';
import {type N, SUN} from './atmosphere';
import {INK} from './figures';

/** half the side of the square around the rider that is seen from the sun, in metres */
const HALF = 5;
const TEXELS = 2048;
/** what the figures that throw a shadow are on, beside the layer every camera sees */
const LAYER = 5;
/** below every height along the sun a figure can have */
const NOTHING = -100;

/**
 * The shadow of the rider and her mount: the two seen from the sun, each texel holding how far up along the light
 * the first surface lies. Grass, ground and the figures themselves ask it, so that the hair shades the shoulder
 * and the neck of the unicorn its breast.
 */
export class FigureShadow {
  readonly #target = new RenderTarget(TEXELS, TEXELS, {type: HalfFloatType, minFilter: NearestFilter, magFilter: NearestFilter});
  readonly #camera = new OrthographicCamera(-HALF, HALF, HALF, -HALF, 1, 60);
  readonly #material = new NodeMaterial();
  readonly #center = uniform(new Vector3());
  readonly #right = uniform(new Vector3());
  readonly #up = uniform(new Vector3());
  readonly #clear = new Color();

  constructor() {
    this.#camera.layers.set(LAYER);
    this.#material.side = DoubleSide;
    this.#material.fragmentNode = vec4(dot(positionWorld.sub(this.#center), uniform(SUN)), 0, 0, 1);
    this.#right.value.crossVectors(new Vector3(0, 1, 0), SUN).normalize();
    this.#up.value.crossVectors(SUN, this.#right.value).normalize();
  }

  /** Has every mesh of `figure` throw a shadow. */
  add(figure: Object3D): void {
    // the ink hulls lie around the figure and would only widen its shadow
    figure.traverse((object) => {
      if (!object.name.startsWith(INK)) object.layers.enable(LAYER);
    });
  }

  /** How much shadow lies on a point of the world, 0 to 1. */
  at = (position: N): N => {
    const from = position.sub(this.#center);
    const own = dot(from, uniform(SUN));
    const uv = vec2(dot(from, this.#right), dot(from, this.#up).negate())
      .div(HALF * 2)
      .add(0.5);
    const map = this.#target.texture;
    const tap = (x: number, y: number): N => {
      const over = texture(map, uv.add(vec2(x, y).div(TEXELS)))
        .level(float(0))
        .r.sub(own);
      return smoothstep(0.03, 0.07, over);
    };
    const soft = tap(-1.4, -0.5).add(tap(0.5, -1.4)).add(tap(1.4, 0.5)).add(tap(-0.5, 1.4)).mul(0.25);
    const inside = smoothstep(0.5, 0.47, max(uv.x.sub(0.5).abs(), uv.y.sub(0.5).abs()));
    return soft.mul(inside);
  };

  /** Draws the figures of `scene` as the sun sees them around `at`. Called before every frame, once they are posed. */
  render(renderer: WebGPURenderer, scene: Scene, at: Vector3): void {
    this.#center.value.copy(at);
    this.#camera.position.copy(at).addScaledVector(SUN, 30);
    this.#camera.up.set(0, 1, 0);
    this.#camera.lookAt(at);
    this.#camera.updateMatrixWorld();
    const target = renderer.getRenderTarget();
    const alpha = renderer.getClearAlpha();
    renderer.getClearColor(this.#clear as never);
    const {overrideMaterial, background} = scene;
    scene.overrideMaterial = this.#material;
    scene.background = null;
    renderer.setRenderTarget(this.#target);
    renderer.setClearColor(new Color(NOTHING, 0, 0), 1);
    renderer.clear();
    renderer.render(scene, this.#camera);
    scene.overrideMaterial = overrideMaterial;
    scene.background = background;
    renderer.setRenderTarget(target);
    renderer.setClearColor(this.#clear, alpha);
  }

  dispose(): void {
    this.#target.dispose();
    this.#material.dispose();
  }
}
