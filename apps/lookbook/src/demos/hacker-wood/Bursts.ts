import {
  AtlasFrame,
  BillboardPlacement,
  BitmapFont,
  type BitmapFontChar,
  defineSprite,
  Emissive,
  Fade,
  FeatureSprites,
  type FeatureSpritesOf,
  InstancePosition,
  type PreparedSpriteFrame,
  prepareSpriteFrame,
  QuadBase,
  QuadSize,
  type SpriteOf,
  type TextureAtlas,
  TextureColor,
  TextureFactory,
  Tint,
} from '@spearwolf/twopoint5d';
import {type Camera, Color, type Object3D, type Texture, Vector3, type WebGPURenderer} from 'three/webgpu';
import assetsUrl from '../utils/assetsUrl';
import {fetchText} from '../utils/fetchAsset';
import {SeededRandom} from '../utils/seededRandom';
import {BURST, type GlyphSeed, type GlyphState, glyphAt, glyphSeed} from './burst';

/** a glyph of a burst: a billboard out of the font's page, tinted green, faded and glowing under the bloom */
const GlyphSprite = defineSprite({
  base: QuadBase,
  features: [InstancePosition, BillboardPlacement, QuadSize, AtlasFrame, TextureColor, Tint, Fade, Emissive],
});
type Glyph = SpriteOf<typeof GlyphSprite>;

/** room for two bursts at once */
const CAPACITY = 512;
const IN_FLIGHT = 2;
/** the green of the characters, picked in sRGB; `Color` holds it linear, as `Tint` multiplies */
const TINT = new Color('#4dff9a');
/** the glow at a distance: the glyph's own colour, three times as strong; near the camera `glyphAt()`'s `glow` scales it down */
const EMISSION = 3;
/** the printable ASCII of the font, `## hacker-wood` in `assets-src/README.md` */
const FIRST_CHAR = 33;
const LAST_CHAR = 126;
/** a glyph swaps its character after this many seconds, again and again */
const SWAP = [0.12, 0.4] as const;

/** The font of the glyphs and its page, as {@link Bursts.loadFont} answers them. */
export interface GlyphFont {
  font: BitmapFont;
  atlas: TextureAtlas<BitmapFontChar>;
  page: Texture;
}

/** A burst in flight, or a slot free for one: its glyphs, their seeds, characters and the size and fade last written. */
interface Burst {
  active: boolean;
  start: number;
  count: number;
  readonly origin: Vector3;
  readonly glyphs: Glyph[];
  readonly seeds: GlyphSeed[];
  readonly chars: Uint8Array;
  readonly swapAt: Float64Array;
  readonly size: Float32Array;
  readonly fade: Float32Array;
}

/**
 * The bursts of glowing green characters the figure fires: {@link BURST}`.glyphs` billboards a burst, each
 * running its swirl of `glyphAt()` from the dark of the hood towards the camera and through it, swapping
 * its character now and then; at most two bursts fly at once. The glyphs emit under the stage's
 * `createEmissiveBloom()`. Owns its sprites and the font's page.
 */
export class Bursts {
  readonly #sprites: FeatureSpritesOf<typeof GlyphSprite>;
  readonly #page: Texture;
  readonly #frames: PreparedSpriteFrame[] = [];
  /** the size of each character's box, as a fraction of the font's size */
  readonly #widths: Float32Array;
  readonly #heights: Float32Array;
  readonly #bursts: Burst[] = [];
  readonly #random = new SeededRandom(20261221);
  readonly #state: GlyphState = {x: 0, y: 0, z: 0, size: 0, fade: 0, glow: 0, s: 0};
  readonly #eye = new Vector3();

  /**
   * Loads the glyphs' font, `glyphs.json` and its page, as sRGB with mipmaps.
   *
   * @throws (rejects with) an `Error` that names the file that could not be loaded or read
   */
  static async loadFont(renderer: WebGPURenderer): Promise<GlyphFont> {
    const url = assetsUrl('hacker-wood/glyphs.json');
    const [font, atlas] = BitmapFont.parse(await fetchText('hacker-wood', url));
    // no default classes: three's linear filters with mipmaps stay, upright as every atlas
    const page = await new TextureFactory(renderer, [])
      .loadAsync(assetsUrl(`hacker-wood/${font.page}`), ['srgb', 'mipmaps'])
      .catch((error: unknown) => {
        throw new Error(`could not load ${font.page}`, {cause: error});
      });
    return {font, atlas, page};
  }

  constructor(scene: Object3D, {font, atlas, page}: GlyphFont) {
    this.#page = page;
    const count = LAST_CHAR - FIRST_CHAR + 1;
    this.#widths = new Float32Array(count);
    this.#heights = new Float32Array(count);
    for (let k = 0; k < count; k++) {
      const char = String.fromCharCode(FIRST_CHAR + k);
      const glyph = font.glyph(char);
      const frame = atlas.frame(char);
      if (glyph === undefined || frame === undefined) throw new Error(`glyphs.json has no glyph for ${char}`);
      this.#frames.push(prepareSpriteFrame(frame));
      this.#widths[k] = glyph.width / font.size;
      this.#heights[k] = glyph.height / font.size;
    }
    for (let k = 0; k < IN_FLIGHT; k++) {
      this.#bursts.push({
        active: false,
        start: 0,
        count: 0,
        origin: new Vector3(),
        glyphs: [],
        seeds: [],
        chars: new Uint8Array(BURST.glyphs),
        swapAt: new Float64Array(BURST.glyphs),
        size: new Float32Array(BURST.glyphs),
        fade: new Float32Array(BURST.glyphs),
      });
    }
    this.#sprites = new FeatureSprites(GlyphSprite, {
      capacity: CAPACITY,
      transparent: true,
      depthWrite: false,
      // the size grows every frame; the frame changes now and then and is touched then
      attributeUsage: {dynamic: ['quadSize']},
      textures: {colorMap: page},
    });
    this.#sprites.name = 'hacker-wood bursts';
    scene.add(this.#sprites);
  }

  /**
   * Fires a burst from `origin` at `now` (seconds, the clock of {@link update}); `origin` is copied.
   * Answers `false`, firing nothing, while two bursts fly.
   */
  fire(origin: Vector3, now: number): boolean {
    const burst = this.#bursts.find(({active}) => !active);
    if (burst === undefined) return false;
    burst.active = true;
    burst.start = now;
    burst.origin.copy(origin);
    burst.count = 0;
    for (let i = 0; i < BURST.glyphs; i++) {
      const glyph = this.#sprites.createSprite();
      if (glyph === undefined) break;
      glyph.setColor(TINT);
      glyph.setEmission(1, 1, 1, EMISSION);
      glyph.fade = 0;
      burst.fade[i] = 0;
      burst.glyphs[i] = glyph;
      burst.seeds[i] = glyphSeed(this.#random);
      this.#swap(burst, i, now);
      burst.count++;
    }
    return true;
  }

  /** Moves every glyph in flight to where it is at `now` for `camera`, and frees the bursts that are through; once a frame. */
  update(now: number, camera: Camera): void {
    const eye = camera.getWorldPosition(this.#eye);
    const state = this.#state;
    let changed = false;
    for (let b = 0; b < IN_FLIGHT; b++) {
      const burst = this.#bursts[b]!;
      if (!burst.active) continue;
      changed = true;
      const t = now - burst.start;
      if (t >= BURST.flight) {
        this.#free(burst);
        continue;
      }
      for (let i = 0; i < burst.count; i++) {
        glyphAt(burst.seeds[i]!, t, burst.origin, eye, state);
        if (now >= burst.swapAt[i]!) this.#swap(burst, i, now);
        const glyph = burst.glyphs[i]!;
        const char = burst.chars[i]!;
        glyph.setPosition(state.x, state.y, state.z);
        glyph.setSize(this.#widths[char]! * state.size, this.#heights[char]! * state.size);
        glyph.fade = state.fade;
        glyph.setEmission(1, 1, 1, EMISSION * state.glow);
        burst.size[i] = state.size;
        burst.fade[i] = state.fade;
      }
    }
    if (changed) this.#sprites.update();
  }

  /** Frees every glyph in flight at once: the visitor asked for less motion. */
  clear(): void {
    let changed = false;
    for (let b = 0; b < IN_FLIGHT; b++) {
      const burst = this.#bursts[b]!;
      if (!burst.active) continue;
      this.#free(burst);
      changed = true;
    }
    if (changed) this.#sprites.update();
  }

  /**
   * The least distance from `camera` less half the size over the glyphs that show (fade above 0) as the
   * last {@link update} left them; `Infinity` without one. Above the camera's near, no glyph is cut.
   */
  closestShown(camera: Camera): number {
    const eye = camera.getWorldPosition(this.#eye);
    let closest = Number.POSITIVE_INFINITY;
    for (let b = 0; b < IN_FLIGHT; b++) {
      const burst = this.#bursts[b]!;
      if (!burst.active) continue;
      for (let i = 0; i < burst.count; i++) {
        if (!(burst.fade[i]! > 0)) continue;
        const glyph = burst.glyphs[i]!;
        const d = Math.hypot(glyph.x - eye.x, glyph.y - eye.y, glyph.z - eye.z) - burst.size[i]! / 2;
        if (d < closest) closest = d;
      }
    }
    return closest;
  }

  /** Releases the sprites and the font's page. */
  dispose(): void {
    this.#sprites.dispose();
    this.#page.dispose();
  }

  /** Gives glyph `i` of `burst` a new character, until a moment 0.12–0.4 s after `now`. */
  #swap(burst: Burst, i: number, now: number): void {
    const char = Math.floor(this.#random.next() * this.#frames.length);
    burst.chars[i] = char;
    burst.swapAt[i] = now + this.#random.range(SWAP[0], SWAP[1]);
    const glyph = burst.glyphs[i]!;
    glyph.setPreparedFrame(this.#frames[char]!);
    // the frame is static: say that it changed
    this.#sprites.spritePool?.touchVO(glyph, 'texCoords');
  }

  /** Frees the glyphs of `burst`, the last first, as `freeSprite()` fills a gap with the last sprite of the pool. */
  #free(burst: Burst): void {
    for (let i = burst.count - 1; i >= 0; i--) this.#sprites.freeSprite(burst.glyphs[i]!);
    burst.count = 0;
    burst.active = false;
  }
}
