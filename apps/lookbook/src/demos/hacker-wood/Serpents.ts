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
import {type NightLight, SERPENT_LIGHTS} from './nightLight';
import {
  BODY_GLYPHS,
  bodyGlyph,
  GLYPHS,
  type GlyphState,
  HEAD,
  type HeadPart,
  layOut,
  newGlyphState,
  SERPENT,
  type Serpent,
  serpentSeed,
  spineOf,
} from './serpent';

/** a glyph of a serpent: a billboard out of the font's page, tinted, faded and glowing under the bloom */
const GlyphSprite = defineSprite({
  base: QuadBase,
  features: [InstancePosition, BillboardPlacement, QuadSize, AtlasFrame, TextureColor, Tint, Fade, Emissive],
});
type Glyph = SpriteOf<typeof GlyphSprite>;

/** room for two calls at once */
const CALLS = 2;
/** picked in sRGB; `Color` holds them linear, as `Tint` multiplies: the back at the neck and at the tail, the head by its parts */
const NECK = new Color('#8dffb8');
const TAIL = new Color('#0fae7c');
const HEAD_TINT: Readonly<Record<HeadPart, Color>> = {
  skull: new Color('#b6ffd0'),
  jaw: new Color('#5dffa0'),
  eye: new Color('#ff3b6b'),
  fang: new Color('#ffffff'),
  tongue: new Color('#ff4fa8'),
};
/** the characters of the parts that keep to theirs; every other glyph shows any, and changes it again and again */
const HEAD_CHARS: Readonly<Partial<Record<HeadPart, string>>> = {eye: '@', fang: 'V', tongue: 'Y'};
/** the glow at a distance, as a multiple of the glyph's own colour */
const EMISSION = 2.2;
/** the printable ASCII of the font, `## hacker-wood` in `assets-src/README.md` */
const FIRST_CHAR = 33;
const LAST_CHAR = 126;
/** a glyph swaps its character after this many seconds, again and again */
const SWAP = [0.12, 0.5] as const;
/** the light of a serpent sits at this point of its spine */
const LIGHT_AT = 5;

/** The font of the glyphs and its page, as {@link Serpents.loadFont} answers them. */
export interface GlyphFont {
  font: BitmapFont;
  atlas: TextureAtlas<BitmapFontChar>;
  page: Texture;
}

/** A call in flight, or a slot free for one: its serpents, their glyphs, characters and when each swaps its own. */
interface Call {
  active: boolean;
  start: number;
  readonly origin: Vector3;
  serpents: Serpent[];
  readonly glyphs: Glyph[];
  readonly chars: Uint8Array;
  readonly swapAt: Float64Array;
}

/**
 * The serpents of glowing green characters the hacker lets out of the dark of its hood: {@link SERPENT}`.count` a call,
 * their bodies made of glyphs that keep changing, their heads with jaws, fangs, red eyes and a tongue. They weave
 * through the clearing, rear up and strike past the camera; each gives its light to the wood around it. At most two
 * calls fly at once. The glyphs emit under the stage's `createEmissiveBloom()`. Owns its sprites and the font's page.
 */
export class Serpents {
  readonly #sprites: FeatureSpritesOf<typeof GlyphSprite>;
  readonly #page: Texture;
  readonly #night: NightLight;
  readonly #frames: PreparedSpriteFrame[] = [];
  /** the size of each character's box, as a fraction of the font's size */
  readonly #widths: Float32Array;
  readonly #heights: Float32Array;
  readonly #calls: Call[];
  readonly #random = new SeededRandom(20261222);
  readonly #state: GlyphState = newGlyphState();
  readonly #eye = new Vector3();
  readonly #tint = new Color();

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

  constructor(scene: Object3D, {font, atlas, page}: GlyphFont, night: NightLight) {
    this.#page = page;
    this.#night = night;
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
    const glyphs = SERPENT.count * GLYPHS;
    this.#calls = Array.from({length: CALLS}, () => ({
      active: false,
      start: 0,
      origin: new Vector3(),
      serpents: [],
      glyphs: [],
      chars: new Uint8Array(glyphs),
      swapAt: new Float64Array(glyphs),
    }));
    this.#sprites = new FeatureSprites(GlyphSprite, {
      capacity: CALLS * glyphs,
      transparent: true,
      depthWrite: false,
      // the size changes every frame; the frame changes now and then and is touched then
      attributeUsage: {dynamic: ['quadSize']},
      textures: {colorMap: page},
    });
    this.#sprites.name = 'hacker-wood serpents';
    scene.add(this.#sprites);
  }

  /**
   * Lets the serpents of a call out of `origin` at `now` (seconds, the clock of {@link update}); `origin` is copied.
   * Answers `false`, letting none out, while two calls fly.
   */
  fire(origin: Vector3, now: number): boolean {
    const call = this.#calls.find(({active}) => !active);
    if (call === undefined) return false;
    call.active = true;
    call.start = now;
    call.origin.copy(origin);
    call.serpents = Array.from({length: SERPENT.count}, (_, k) => ({seed: serpentSeed(this.#random, k), ...spineOf()}));
    for (let i = 0; i < SERPENT.count * GLYPHS; i++) {
      // the pool holds every glyph of every call
      const glyph = this.#sprites.createSprite()!;
      call.glyphs[i] = glyph;
      glyph.fade = 0;
      const k = i % GLYPHS;
      const part = k < BODY_GLYPHS ? undefined : HEAD[k - BODY_GLYPHS]!.part;
      const down = Math.floor(k / SERPENT.around) / SERPENT.segments;
      glyph.setColor(part === undefined ? this.#tint.lerpColors(NECK, TAIL, Math.min(1, down * 1.6)) : HEAD_TINT[part]);
      const char = part && HEAD_CHARS[part];
      this.#show(call, i, char === undefined ? this.#anyChar() : char.charCodeAt(0) - FIRST_CHAR);
      call.swapAt[i] = char === undefined ? now + this.#random.range(...SWAP) : Number.POSITIVE_INFINITY;
    }
    return true;
  }

  /** Moves every serpent in flight, and its light, to where it is at `now` for `camera`, and frees the calls that are over; once a frame. */
  update(now: number, camera: Camera): void {
    const eye = camera.getWorldPosition(this.#eye);
    const state = this.#state;
    let changed = false;
    let newest: Call | undefined;
    for (const call of this.#calls) {
      if (!call.active) continue;
      changed = true;
      const t = now - call.start;
      if (t >= SERPENT.flight + call.serpents.at(-1)!.seed.delay) {
        this.#free(call);
        continue;
      }
      if (newest === undefined || call.start > newest.start) newest = call;
      call.serpents.forEach((serpent, s) => {
        layOut(serpent, t, call.origin, eye);
        for (let k = 0; k < GLYPHS; k++) {
          const i = s * GLYPHS + k;
          const glyph = call.glyphs[i]!;
          bodyGlyph(serpent, k, t, eye, state);
          glyph.fade = state.fade;
          if (state.fade === 0) continue;
          if (now >= call.swapAt[i]!) {
            this.#show(call, i, this.#anyChar());
            call.swapAt[i] = now + this.#random.range(...SWAP);
          }
          const char = call.chars[i]!;
          glyph.setPosition(state.x, state.y, state.z);
          glyph.setSize(this.#widths[char]! * state.size, this.#heights[char]! * state.size);
          glyph.setEmission(1, 1, 1, EMISSION * state.glow);
        }
      });
    }
    if (!changed) return;
    this.#sprites.update();
    this.#shine(newest, now, eye);
  }

  /** Frees every serpent in flight at once, its light with it: the visitor asked for less motion. */
  clear(): void {
    const flying = this.#calls.filter(({active}) => active);
    if (flying.length === 0) return;
    for (const call of flying) this.#free(call);
    this.#sprites.update();
    this.#shine(undefined, 0, this.#eye);
  }

  /** Releases the sprites and the font's page. */
  dispose(): void {
    this.#sprites.removeFromParent();
    this.#sprites.dispose();
    this.#page.dispose();
  }

  /** The light of the serpents of `call`, the newest in flight: behind the head, gone with it past the camera; none without a call. */
  #shine(call: Call | undefined, now: number, eye: Vector3): void {
    for (let i = 0; i < SERPENT_LIGHTS; i++) {
      const serpent = call?.serpents[i];
      if (call === undefined || serpent === undefined || serpent.out <= LIGHT_AT) {
        this.#night.setSerpent(i, 0, 0, 0, 0);
        continue;
      }
      const [x, y, z] = [serpent.spine[3 * LIGHT_AT]!, serpent.spine[3 * LIGHT_AT + 1]!, serpent.spine[3 * LIGHT_AT + 2]!];
      const left = SERPENT.flight + serpent.seed.delay - (now - call.start);
      const past = Math.min(1, Math.max(0, (1.3 - serpent.along[LIGHT_AT]!) / 0.3));
      // beside the camera it would blind the ground at the visitor's feet
      const near = Math.min(1, Math.hypot(x - eye.x, y - eye.y, z - eye.z) / 4);
      this.#night.setSerpent(i, x, y, z, Math.min(1, serpent.out / 20) * past * near * Math.min(1, Math.max(0, left)));
    }
  }

  #anyChar(): number {
    return Math.floor(this.#random.next() * this.#frames.length);
  }

  /** Gives glyph `i` of `call` the character `char`. */
  #show(call: Call, i: number, char: number): void {
    call.chars[i] = char;
    const glyph = call.glyphs[i]!;
    glyph.setPreparedFrame(this.#frames[char]!);
    // the frame is static: say that it changed
    this.#sprites.spritePool?.touchVO(glyph, 'texCoords');
  }

  /** Frees the glyphs of `call`, the last first, as `freeSprite()` fills a gap with the last sprite of the pool. */
  #free(call: Call): void {
    for (let i = call.glyphs.length - 1; i >= 0; i--) this.#sprites.freeSprite(call.glyphs[i]!);
    call.glyphs.length = 0;
    call.active = false;
  }
}
