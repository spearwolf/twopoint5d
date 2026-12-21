import {
  abs,
  add,
  cameraPosition,
  color,
  div,
  float,
  fract,
  fwidth,
  length,
  max,
  min,
  mix,
  mul,
  normalize,
  oneMinus,
  pow,
  positionWorld,
  smoothstep,
  sub,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import {Mesh, MeshBasicNodeMaterial, type Node, type Object3D, PlaneGeometry, type Vector3} from 'three/webgpu';
import {HAZE, HAZE_FACTOR, hackerShade, MOON} from './hackerShade';
import {NeonWash} from './NeonWash';

/** the floor reaches 600 m from the clearing every way, beyond the haze */
const SIZE = 1200;
/** the colour of the floor, lit by the moon from above */
const BASE = color('#0b0714');
/** the width of a line of the grid, in metres */
const LINE_WIDTH = 0.035;
/** the fine grid: a cyan line every 2 m */
const FINE = {spacing: 2, color: vec3(0.1, 1, 1)} as const;
/** the coarse grid: a magenta line every 8 m, over the cyan one where both run */
const COARSE = {spacing: 8, color: vec3(1, 0.1, 0.8)} as const;
/** a grid fades out where its cells are drawn between 6 and 3 pixels wide, so the far floor does not shimmer */
const FADE_PIXELS = [3, 6] as const;
/**
 * the glow of the grid under the bloom, as a multiple of its colour: the 2 m grid fills much of the picture,
 * and more than this washes the floor between its lines in a teal haze of bloom
 */
const GLOW = 0.3;
/** the pool of magenta light on the floor around the screen: its strength and the distance at which it is half */
const POOL = {strength: 0.25, radius: 1.5} as const;
/** the sheen of the haze on the floor, strongest towards the horizon */
const SHEEN = 0.35;

/**
 * How much of a line of the grid of `spacing` metres covers the fragment at `p`, anti-aliased by the
 * metres a pixel spans (`perPixel`): a line thinner than a pixel is drawn a pixel wide and as faint as it
 * covers it, and the grid fades out where its cells shrink to a few pixels.
 */
function gridLines(p: Node<'vec2'>, perPixel: Node<'vec2'>, spacing: number): Node<'float'> {
  // the distance from each line, in metres, along both axes
  const off = mul(abs(sub(fract(add(div(p, spacing), 0.5)), 0.5)), spacing);
  const drawn = max(perPixel, vec2(LINE_WIDTH));
  const cover = mul(
    oneMinus(smoothstep(mul(sub(drawn, perPixel), 0.5), mul(add(drawn, perPixel), 0.5), off)),
    div(LINE_WIDTH, drawn),
  );
  const cellPixels = div(spacing, max(perPixel.x, perPixel.y));
  return mul(max(cover.x, cover.y), smoothstep(FADE_PIXELS[0], FADE_PIXELS[1], cellPixels)) as unknown as Node<'float'>;
}

/**
 * The floor of the wood, made in the shader, no asset: a near-black violet lit by `hackerShade` from above,
 * a pool of the laptop's magenta around the screen (`lamp`, read every frame), a grid of cyan and magenta lines that glows under the
 * stage's bloom and fades into the haze with it, and a sheen of the haze towards the horizon.
 */
export class Floor {
  readonly #mesh: Mesh<PlaneGeometry, MeshBasicNodeMaterial>;

  constructor(scene: Object3D, {lamp}: {lamp: Vector3}) {
    const [r, g, b] = NeonWash.uniforms!['neonColor'] as readonly number[];
    const neon = vec3(r!, g!, b!);
    // three reads the emissiveNode of every node material; @types/three declares it on the lit ones only.
    // An unlit material: the scene has no lights, the floor is lit by the shade alone
    const material = new MeshBasicNodeMaterial() as MeshBasicNodeMaterial & {emissiveNode: Node | null};

    const ground = positionWorld.xz as unknown as Node<'vec2'>;
    const perPixel = fwidth(ground) as unknown as Node<'vec2'>;
    const fine = gridLines(ground, perPixel, FINE.spacing);
    const coarse = gridLines(ground, perPixel, COARSE.spacing);
    const lines = max(fine, coarse);
    const grid = mul(mix(FINE.color, COARSE.color, div(coarse, max(lines, 1e-4))), lines);

    const lit = hackerShade(
      BASE as unknown as Node<'vec3'>,
      vec3(0, 1, 0) as unknown as Node<'vec3'>,
      vec3(MOON.x, MOON.y, MOON.z),
    );
    // the pool follows the screen as the figure turns
    const d = div(length(sub(ground, uniform(lamp).xz)), POOL.radius);
    const pool = mul(neon, div(POOL.strength, add(1, mul(d, d))));
    const view = normalize(sub(positionWorld, cameraPosition));
    const sheen = vec3(HAZE.r, HAZE.g, HAZE.b).mul(pow(oneMinus(min(abs(view.y), float(1))), 4).mul(SHEEN));

    material.colorNode = vec4(add(add(lit, pool), add(grid, sheen)), 1);
    // the haze swallows the glow as it swallows the line
    material.emissiveNode = mul(grid, mul(GLOW, oneMinus(HAZE_FACTOR)));

    this.#mesh = new Mesh(new PlaneGeometry(SIZE, SIZE).rotateX(-Math.PI / 2), material);
    scene.add(this.#mesh);
  }

  dispose(): void {
    this.#mesh.removeFromParent();
    this.#mesh.geometry.dispose();
    this.#mesh.material.dispose();
  }
}
