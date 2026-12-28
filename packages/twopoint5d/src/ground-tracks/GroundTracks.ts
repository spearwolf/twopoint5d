import {
  abs,
  attribute,
  clamp,
  div,
  float,
  length as lengthOf,
  max,
  mul,
  smoothstep,
  sub,
  texture,
  uniform,
  vec2,
  vec4,
} from 'three/tsl';
import {
  type BufferGeometry,
  Color,
  HalfFloatType,
  LinearFilter,
  Mesh,
  type Node,
  type NodeMaterial,
  OrthographicCamera,
  PlaneGeometry,
  RenderTarget,
  Scene,
  Vector2,
  type WebGPURenderer,
} from 'three/webgpu';
import {assertFinite} from '../utils/assertFinite.js';
import {assertFiniteAtLeast} from '../utils/assertFiniteAtLeast.js';
import {assertPositiveFinite} from '../utils/assertPositiveFinite.js';
import {assertWholeNumber} from '../utils/assertWholeNumber.js';
import {describeThreeValue} from '../utils/describeThreeValue.js';
import {describeValue} from '../utils/describeValue.js';
import {isPowerOf2} from '../utils/isPowerOf2.js';
import {isRecord} from '../utils/isRecord.js';
import {InstancedVertexObjectGeometry} from '../vertex-objects/InstancedVertexObjectGeometry.js';
import type {VO} from '../vertex-objects/types.js';
import {markMaterial, type MarkNodes, softDisc} from './markMaterial.js';
import {type GroundPress, Press, type PressVO} from './Press.js';
import {HOLD, PrintRing, type PrintVO} from './PrintRing.js';

const NEW = 'new GroundTracks()';
const LEAVE = 'GroundTracks#leave()';
const PRESS = 'GroundTracks#press()';
const FOLLOW = 'GroundTracks#follow()';
const UPDATE = 'GroundTracks#update()';
const AT = 'GroundTracks#at()';

const MIN_MAP_SIZE = 256;
const MAX_MAP_SIZE = 8192;

/** The presses the pool starts with room for; it doubles from there. */
const PRESSES = 16;

/** The calls `update()` makes on its renderer. */
const RENDERER_CALLS = [
  'getRenderTarget',
  'setRenderTarget',
  'getClearColor',
  'getClearAlpha',
  'setClearColor',
  'clear',
  'render',
] as const;

/** What `GroundTracks#update()` calls on its renderer: a `WebGPURenderer` has it all. */
export type GroundTracksRenderer = Pick<
  WebGPURenderer,
  'getRenderTarget' | 'setRenderTarget' | 'getClearColor' | 'getClearAlpha' | 'setClearColor' | 'clear' | 'render'
>;

/**
 * The outline of a print, in TSL: answers its depth, 0 to 1, at `p`, which runs from −1 to 1 on both axes
 * — `p.y` ahead along the yaw, `p.x` to the left of whoever looks that way. Nothing is drawn outside that
 * square. Between the ends of a print drawn out by `length`, `p.y` is 0. It may read a texture.
 */
export type GroundPrintShape = (p: Node<'vec2'>) => Node<'float'>;

/** What the prints of one kind have in common. */
export interface GroundPrintKind {
  /** The seconds a print lasts: at full strength for the first 35 %, then fading. */
  readonly life: number;
  /**
   * How many prints of the kind there are at a time; the oldest makes room for the next. `life` times the prints
   * all who leave them make a second: 200 walkers at two steps a second fill the default in 1.3 seconds. 512 by
   * default.
   */
  readonly capacity?: number;
  /** Half the width of a print, in world units; 0.25 by default. Its push reaches three times as far. */
  readonly radius?: number;
  /** How far things around are pushed away from it, 0 or more; readers see at most 1. 0 by default. */
  readonly push?: number;
  /** How flat it treads what grows there, 0 to 1; 1 by default. */
  readonly crush?: number;
  /** How deep it goes into the ground, 0 to 1; 0 by default. */
  readonly depth?: number;
  /** The outline of the depth; a disc with a soft rim by default. */
  readonly shape?: GroundPrintShape;
}

/** One print, as {@link GroundTracks.leave} takes it. */
export interface GroundPrint {
  /** The place, in world units. */
  readonly x: number;
  readonly z: number;
  /** The way it points, in radians, as `Object3D.rotation.y` of a figure that faces +z: `Math.atan2(dx, dz)`. 0 by default. */
  readonly yaw?: number;
  /**
   * How far the print is drawn out behind its place, against its yaw, in world units, for a wheel or anything
   * dragged: the way since its last print, with the `yaw` the direction of that same way, `Math.atan2(dx, dz)`, not
   * the heading of the car. Prints left like this join into one even track at any speed. Leave none before there is
   * a way — half a unit, say —, since one of length 0 is a round print, and a wheel at rest would fill the ring with
   * them; after a jump or a respawn start anew from the new place, or a line is drawn across. 0, a print of its own,
   * by default.
   */
  readonly length?: number;
  /** Multiplies the radius of the kind; 1 by default. */
  readonly scale?: number;
  /** Multiplies push, crush and depth of the kind, 0 to 1; 1 by default. */
  readonly strength?: number;
  /** Flips the shape left to right: the other foot of a pair. `false` by default. */
  readonly mirrored?: boolean;
}

/** What {@link GroundTracks.press} takes: the values the press starts with. */
export interface GroundPressOptions {
  /** 0 by default, like `z`. */
  readonly x?: number;
  readonly z?: number;
  /** 0.25 by default. */
  readonly radius?: number;
  /** 0 by default. */
  readonly push?: number;
  /** 1 by default. */
  readonly crush?: number;
}

export interface GroundTracksOptions<Kind extends string = string> {
  /** The side of the square around the viewer whose tracks are seen, in world units. */
  readonly size: number;
  /**
   * Texels along each side of the map: a power of two from 256 to 8192; 2048 by default. `size / mapSize` at most a
   * third of the smallest radius: a print about as thin as a texel shows faintly or not at all.
   */
  readonly mapSize?: number;
  /** The kinds of prints, by name; none for tracks of presses alone. */
  readonly prints?: Readonly<Record<Kind, GroundPrintKind>>;
}

const PRINT_SLOT = {
  attributes: {
    printPlace: {components: ['x', 'z', 'yaw', 'radius']},
    printState: {components: ['born', 'drawnOut', 'strength', 'side']},
  },
};
const PRESS_SLOT = {
  attributes: {pressPlace: {components: ['x', 'z', 'radius']}, pressEffect: {components: ['push', 'crush']}},
};

/** The prints of one kind: their slots, the mesh that draws them and what a print takes over from the kind. */
interface Prints {
  readonly ring: PrintRing;
  readonly geometry: InstancedVertexObjectGeometry<PrintVO, VO>;
  readonly material: NodeMaterial;
  readonly mesh: Mesh;
  readonly radius: number;
}

/**
 * The tracks on the ground: footsteps, wheels and landings mark it, grass bends out of the way, prints stay
 * and fade. It draws them from straight above into one map around the viewer, which everything reads through
 * {@link at}: the ground, sprites and models of a kind with `bendByTracks()`, a shader of your own.
 *
 * A **print** is left behind and fades: a boot, a tyre, an impact. A **press** is what stands there now — a
 * leg, a wheel, the wave of a blast — and lasts until it is freed. The map works on world x and z alone, on a
 * plane as on hills, holds as many prints as their kinds have room for, and is drawn only when something in
 * it changed: a still frame draws nothing, and nothing is ever read back from the gpu.
 *
 * ```ts
 * const tracks = new GroundTracks({
 *   size: 80,
 *   prints: {
 *     boot: {life: 60, radius: 0.16, depth: 1, push: 0.3},
 *     tyre: {life: 40, radius: 0.12, depth: 0.8},
 *   },
 * });
 * ground.colorNode = mix(snow, slush, tracks.at(positionWorld.xz).w);
 *
 * tracks.leave('boot', {x, z, yaw}); // as a foot lands
 * if (way > 0.5) tracks.leave('tyre', {x, z, yaw: Math.atan2(dx, dz), length: way}); // since the wheel's last print
 *
 * // once per frame, before the scene is drawn
 * tracks.follow(camera.position.x, camera.position.z);
 * tracks.update(deltaSeconds, renderer);
 * ```
 *
 * It owns its map, geometries and materials, which {@link dispose} releases; the renderer stays the caller's.
 */
export class GroundTracks<Kind extends string = string> {
  /** The side of the square around the viewer whose tracks are seen, in world units. */
  readonly size: number;
  /** Texels along each side of the map. */
  readonly mapSize: number;
  readonly #target: RenderTarget;
  readonly #scene = new Scene();
  // the marks are placed by their own vertexNode; three asks for a camera all the same
  readonly #camera = new OrthographicCamera();
  // the middle of the map as it was last drawn: what reads the map goes by it as well
  readonly #center = uniform(new Vector2());
  // the middle of the next draw
  #followedX = 0;
  #followedZ = 0;
  readonly #time = uniform(0);
  readonly #prints = new Map<string, Prints>();
  // the same, side by side: update() walks an array, not the map
  readonly #kinds: Prints[] = [];
  readonly #pressMaterial: NodeMaterial;
  #pressGeometry: InstancedVertexObjectGeometry<PressVO, VO>;
  readonly #pressMesh: Mesh;
  readonly #presses = new Set<Press>();
  readonly #clearColor = new Color();
  /** The seconds handed to update() so far. */
  #now = 0;
  #drawnAt = 0;
  #dirty = true;
  #disposed = false;

  /**
   * @throws a `TypeError` for options that are no object, for `prints` or a kind of it that is none, and for a
   *   `shape` that is no function; a `RangeError` for a `size`, `life` or `radius` that is no finite number above
   *   0, a `mapSize` that is no power of two from 256 to 8192, a `capacity` that is no whole number of 1 or more,
   *   a `push` that is no finite number of 0 or more, and a `crush` or `depth` outside 0 to 1
   */
  constructor(options: GroundTracksOptions<Kind>) {
    if (!isRecord(options as unknown)) {
      throw new TypeError(`${NEW}: the options must be an object {size, prints}, got ${describeValue(options)}`);
    }
    const {size, mapSize = 2048, prints = {}} = options;
    assertPositiveFinite(size, NEW, 'size');
    if (typeof mapSize !== 'number' || !isPowerOf2(mapSize) || mapSize < MIN_MAP_SIZE || mapSize > MAX_MAP_SIZE) {
      throw new RangeError(
        `${NEW}: mapSize must be a power of two from ${MIN_MAP_SIZE} to ${MAX_MAP_SIZE}, got ${describeValue(mapSize)}`,
      );
    }
    if (!isRecord(prints)) {
      throw new TypeError(`${NEW}: prints must be an object {name: {life, …}}, got ${describeValue(prints)}`);
    }
    const kinds = Object.entries(prints).map(([name, kind]) => [name, checkedKind(name, kind)] as const);

    this.size = size;
    this.mapSize = mapSize;
    this.#target = new RenderTarget(mapSize, mapSize, {
      // a push to the west is negative, and prints over each other add up beyond 1
      type: HalfFloatType,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      depthBuffer: false,
    });
    this.#target.texture.name = 'twopoint5d.GroundTracks';

    const quad = new PlaneGeometry(2, 2);
    for (const [name, kind] of kinds) this.#addKind(name, kind, quad);
    this.#pressMaterial = this.#materialOf({
      place: attribute<'vec3'>('pressPlace', 'vec3').xy,
      yaw: float(0),
      radius: attribute<'vec3'>('pressPlace', 'vec3').z,
      length: float(0),
      push: attribute<'vec2'>('pressEffect', 'vec2').x,
      crush: attribute<'vec2'>('pressEffect', 'vec2').y,
      depth: float(0),
      lasting: float(1),
      shape: softDisc,
      pushes: true,
    });
    this.#pressGeometry = new InstancedVertexObjectGeometry<PressVO, VO>(PRESS_SLOT, PRESSES, quad);
    this.#pressMesh = this.#meshOf(this.#pressGeometry, this.#pressMaterial);
  }

  /** `true` once {@link dispose} has run. */
  get isDisposed(): boolean {
    return this.#disposed;
  }

  /**
   * Leaves a print of a kind on the ground, where it lasts for the `life` of the kind. When the kind is at its
   * `capacity`, its oldest print makes room; the other kinds keep theirs. A print outside the map is kept and
   * seen once the map gets there. Uploads the one print, with the next {@link update}. Once disposed it still
   * refuses what it cannot use, and does nothing else.
   *
   * @throws an `Error` for a kind the tracks were not built with, naming those there are; a `TypeError` for a
   *   print that is no object and a `mirrored` that is no boolean; a `RangeError` for an `x`, `z` or `yaw` that
   *   is not finite, a `length` that is no finite number of 0 or more, a `scale` that is no finite number above 0
   *   and a `strength` outside 0 to 1
   */
  leave(kind: Kind, print: GroundPrint): void {
    const prints = this.#prints.get(kind);
    if (prints === undefined) {
      const known = [...this.#prints.keys()].map(describeValue).join(', ');
      throw new Error(
        `${LEAVE}: there is no kind ${describeValue(kind)} — ${known ? `the kinds are: ${known}` : 'there are none'}`,
      );
    }
    if (!isRecord(print as unknown))
      throw new TypeError(`${LEAVE}: the print must be an object {x, z}, got ${describeValue(print)}`);
    const {x, z, yaw = 0, length = 0, scale = 1, strength = 1, mirrored = false} = print;
    assertFinite(x, LEAVE, 'x');
    assertFinite(z, LEAVE, 'z');
    assertFinite(yaw, LEAVE, 'yaw');
    assertFiniteAtLeast(length, LEAVE, 'length', 0);
    assertPositiveFinite(scale, LEAVE, 'scale');
    assertShare(strength, LEAVE, 'strength');
    if (typeof mirrored !== 'boolean') {
      throw new TypeError(`${LEAVE}: mirrored must be true or false, got ${describeValue(mirrored)}`);
    }
    if (this.#disposed) return;
    const vo = prints.ring.take(this.#now);
    vo.setPrintPlace(x, z, yaw, prints.radius * scale);
    vo.setPrintState(this.#now, length, strength, mirrored ? -1 : 1);
    this.#dirty = true;
  }

  /**
   * Puts something down that presses on the ground until {@link freePress}: a leg, a wheel, the wave of a
   * blast. Write the values of the handle at any time — one lifted off the ground takes `push` and `crush`
   * of 0. A press is round and leaves no depth; there is no limit to their number.
   *
   * @throws a `TypeError` for options that are no object; a `RangeError` for an `x` or `z` that is not finite, a
   *   `radius` that is no finite number above 0, a `push` that is no finite number of 0 or more and a `crush`
   *   outside 0 to 1; an `Error` once disposed
   */
  press(options: GroundPressOptions = {}): GroundPress {
    if (!isRecord(options as unknown)) {
      throw new TypeError(`${PRESS}: the options must be an object {radius, push, crush}, got ${describeValue(options)}`);
    }
    const {x = 0, z = 0} = options;
    assertFinite(x, PRESS, 'x');
    assertFinite(z, PRESS, 'z');
    const effect = checkedEffect(options, PRESS, '');
    if (this.#disposed) throw new Error(`${PRESS}: the tracks are disposed`);
    const press = new Press(this.#pressSlot(), {x, z, ...effect}, this.#pressChanged);
    this.#presses.add(press);
    return press;
  }

  /** Takes a press off the ground; its `alive` is `false` from then on. Does nothing for one freed before, and for one of other tracks. */
  freePress(press: GroundPress): void {
    if (!this.#presses.delete(press as Press)) return;
    const {vo} = press as Press;
    this.#pressGeometry.instancedPool.freeVO(vo!);
    (press as Press).vo = undefined;
    this.#dirty = true;
  }

  /**
   * Moves the map: its middle goes to the texel at `(x, z)`, so tracks lie still while it travels. Hand it the
   * place of what the camera looks at, or of the camera; the next {@link update} draws the map there, and until
   * then nothing moves. Two viewers take turns: `follow()` and `update(0, renderer)` before the scene of each. Once
   * disposed it does nothing.
   *
   * @throws a `RangeError` for an `x` or a `z` that is not finite; the map stays
   */
  follow(x: number, z: number): void {
    assertFinite(x, FOLLOW, 'x');
    assertFinite(z, FOLLOW, 'z');
    if (this.#disposed) return;
    const texel = this.size / this.mapSize;
    this.#followedX = Math.round(x / texel) * texel;
    this.#followedZ = Math.round(z / texel) * texel;
  }

  /**
   * Ages the prints by `seconds` and draws the map if anything in it changed: a print left, a press put down,
   * written or freed, a step of {@link follow}, or a print that fades, in 64 steps over its fade. Else it draws
   * nothing. One draw call per kind with a print that shows, and one for the presses. Call it once per frame,
   * before the scene is drawn. The renderer is handed back with the target and the clear colour and alpha it
   * had. Once disposed it does nothing.
   *
   * @throws a `RangeError` for `seconds` that are no finite number of 0 or more; a `TypeError` for a renderer that
   *   lacks a call of {@link GroundTracksRenderer}
   */
  update(seconds: number, renderer: GroundTracksRenderer): void {
    if (this.#disposed) return;
    assertFiniteAtLeast(seconds, UPDATE, 'seconds', 0);
    if (!isGroundTracksRenderer(renderer)) {
      throw new TypeError(`${UPDATE}: the renderer must be a three.js WebGPURenderer, got ${describeValue(renderer)}`);
    }
    this.#now += seconds;
    const {x, y: z} = this.#center.value;
    if (this.#dirty || x !== this.#followedX || z !== this.#followedZ || this.#fades()) this.#draw(renderer);
  }

  /** Takes every print of every kind away; the presses stay. Once disposed it does nothing. */
  clear(): void {
    if (this.#disposed) return;
    for (const {ring} of this.#kinds) ring.clear();
    this.#dirty = true;
  }

  /**
   * What the tracks do at `xz`, a world position on the ground, as a `vec4` for the vertex and the fragment
   * stage:
   *
   * - `xy` — the push along world x and z, at most 1 long
   * - `z` — the crush, 0 upright to 1 flat
   * - `w` — the depth of a print, 0 to 1
   *
   * All of it fades to 0 over the outer 3 % of the map. It reads the map once; keep the node in a `toVar()`
   * to use it more than once.
   *
   * @throws a `TypeError` for an `xz` that is no TSL node; an `Error` once disposed
   */
  at(xz: Node<'vec2'>): Node<'vec4'> {
    if (this.#disposed) throw new Error(`${AT}: the tracks are disposed`);
    if ((xz as {isNode?: unknown} | null | undefined)?.isNode !== true) {
      throw new TypeError(`${AT}: xz must be a TSL node, got ${describeThreeValue(xz, 'isNode')}`);
    }
    const off = div(sub(xz, this.#center), this.size).toVar();
    // the level is given: the vertex stage works out none
    const read = texture(this.#target.texture, off.add(0.5)).level(float(0)).toVar();
    const inside = sub(1, smoothstep(0.47, 0.5, max(abs(off.x), abs(off.y))));
    const push = div(read.xy, max(lengthOf(read.xy), 1));
    return mul(vec4(push, clamp(read.zw, 0, 1)), inside) as unknown as Node<'vec4'>;
  }

  /** Releases the map, the geometries and the materials; every press is freed. A second call does nothing. */
  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    for (const press of this.#presses) press.vo = undefined;
    this.#presses.clear();
    this.#target.dispose();
    for (const {geometry, material} of this.#kinds) {
      geometry.dispose();
      material.dispose();
    }
    this.#pressGeometry.dispose();
    this.#pressMaterial.dispose();
    this.#scene.clear();
  }

  readonly #pressChanged = (vo: PressVO): void => {
    this.#pressGeometry.instancedPool.touchVO(vo);
    this.#dirty = true;
  };

  /** A slot for a press, in a pool of twice the size where there is none left. */
  #pressSlot(): PressVO {
    const full = this.#pressGeometry;
    const vo = full.instancedPool.createVO();
    if (vo !== undefined) return vo;
    const larger = new InstancedVertexObjectGeometry<PressVO, VO>(
      full.instancedPool.descriptor,
      full.instancedPool.capacity * 2,
      new PlaneGeometry(2, 2),
    );
    larger.instancedPool.adoptVOs(full.instancedPool);
    this.#pressGeometry = larger;
    this.#pressMesh.geometry = larger;
    full.dispose();
    return larger.instancedPool.createVO()!;
  }

  #addKind(name: string, kind: Required<GroundPrintKind>, quad: PlaneGeometry): void {
    const {life, capacity, radius, push, crush, depth, shape} = kind;
    const place = attribute<'vec4'>('printPlace', 'vec4');
    // born, drawn out by, strength, side
    const state = attribute<'vec4'>('printState', 'vec4');
    const side = state.w.toVarying();
    const material = this.#materialOf({
      place: place.xy,
      yaw: place.z,
      radius: place.w,
      length: state.y,
      push: float(push),
      crush: float(crush),
      depth: float(depth),
      lasting: mul(state.z, sub(1, smoothstep(HOLD * life, life, sub(this.#time, state.x)))) as unknown as Node<'float'>,
      shape: (p) => shape(vec2(mul(p.x, side), p.y)),
      pushes: push > 0,
    });
    const geometry = new InstancedVertexObjectGeometry<PrintVO, VO>(PRINT_SLOT, capacity, quad);
    const ring = new PrintRing(geometry.instancedPool, life);
    const prints: Prints = {ring, geometry, material, mesh: this.#meshOf(geometry, material), radius};
    this.#prints.set(name, prints);
    this.#kinds.push(prints);
  }

  #materialOf(marks: MarkNodes): NodeMaterial {
    return markMaterial(marks, this.#center, this.size / 2);
  }

  #meshOf(geometry: BufferGeometry, material: NodeMaterial): Mesh {
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    this.#scene.add(mesh);
    return mesh;
  }

  /** Whether a print of any kind has faded by a step since the last draw. */
  #fades(): boolean {
    const kinds = this.#kinds;
    for (let i = 0; i < kinds.length; i++) if (kinds[i]!.ring.fades(this.#now, this.#drawnAt)) return true;
    return false;
  }

  #draw(renderer: GroundTracksRenderer): void {
    // until the map is drawn: a renderer that throws leaves it to the next update()
    this.#dirty = true;
    this.#drawnAt = this.#now;
    this.#time.value = this.#now;
    this.#center.value.set(this.#followedX, this.#followedZ);
    const kinds = this.#kinds;
    for (let i = 0; i < kinds.length; i++) {
      const {ring, geometry, mesh} = kinds[i]!;
      ring.expire(this.#now);
      geometry.update();
      mesh.visible = ring.showing > 0;
    }
    this.#pressGeometry.update();
    this.#pressMesh.visible = this.#presses.size > 0;

    const target = renderer.getRenderTarget();
    renderer.getClearColor(this.#clearColor);
    const clearAlpha = renderer.getClearAlpha();
    try {
      renderer.setRenderTarget(this.#target);
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      renderer.render(this.#scene, this.#camera);
      this.#dirty = false;
    } finally {
      // three throws before its init() is through, and a page that goes on would draw its scene into the map
      renderer.setRenderTarget(target);
      renderer.setClearColor(this.#clearColor, clearAlpha);
    }
  }
}

function assertShare(value: unknown, subject: string, name: string): number {
  if (typeof value !== 'number' || !(value >= 0 && value <= 1)) {
    throw new RangeError(`${subject}: ${name} must be a number from 0 to 1, got ${describeValue(value)}`);
  }
  return value;
}

/** What a kind and a press have in common, checked, with the defaults; `of` names the kind in a message. */
function checkedEffect({radius = 0.25, push = 0, crush = 1}: GroundPressOptions | GroundPrintKind, subject: string, of: string) {
  return {
    radius: assertPositiveFinite(radius, subject, `${of}radius`),
    push: assertFiniteAtLeast(push, subject, `${of}push`, 0),
    crush: assertShare(crush, subject, `${of}crush`),
  };
}

function checkedKind(name: string, kind: unknown): Required<GroundPrintKind> {
  const of = `prints[${describeValue(name)}]`;
  if (!isRecord(kind)) throw new TypeError(`${NEW}: ${of} must be an object {life, …}, got ${describeValue(kind)}`);
  const {life, capacity = 512, depth = 0, shape = softDisc} = kind as unknown as GroundPrintKind;
  if (typeof shape !== 'function') throw new TypeError(`${NEW}: ${of}.shape must be a function, got ${describeValue(shape)}`);
  return {
    life: assertPositiveFinite(life, NEW, `${of}.life`),
    capacity: assertWholeNumber(capacity, NEW, `${of}.capacity`, 1),
    ...checkedEffect(kind as unknown as GroundPrintKind, NEW, `${of}.`),
    depth: assertShare(depth, NEW, `${of}.depth`),
    shape,
  };
}

// a loop, not every(): a still frame allocates no closure
function isGroundTracksRenderer(renderer: unknown): renderer is GroundTracksRenderer {
  if (!isRecord(renderer)) return false;
  for (let i = 0; i < RENDERER_CALLS.length; i++) {
    if (typeof renderer[RENDERER_CALLS[i]!] !== 'function') return false;
  }
  return true;
}
