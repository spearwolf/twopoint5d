// The horde and the comic critter of the landing page
// (docs/superpowers/specs/2026-12-01-landing-page-design.md, §3.3): 50 critters out of one sprite
// sheet, five colours by palette swap, hopping on four tracks across the page, each with a shadow on
// its ground line; and one critter at twice the size in the comic panel, wobbling and blinking.
//
// One canvas over the whole page draws them all, click-through. It is not `position: fixed`: it
// sits absolutely in the page, the height of the view and a margin above and below, so the browser
// scrolls it with the content — a fling on a phone scrolls off the main thread, and a fixed canvas
// whose camera followed `scrollY` would trail it. When the view nears an edge of the canvas, the
// canvas jumps to the scroll position (canvasWindow()), and the frame that moves it draws the
// scene for its new place. An orthographic view maps one unit to one CSS pixel: the sprites live
// in page coordinates, `y` negated, and a group shifts them into the window of the canvas.
import {
  AtlasFrame,
  animationFrameAt,
  defineSprite,
  Display,
  FeatureSprites,
  FlatPlacement,
  Flip,
  FramePacer,
  InstancePosition,
  OrthographicProjection,
  paletteSwap,
  QuadBase,
  QuadSize,
  type SpriteOf,
  Stage2D,
  StageRenderer,
  type TextureAtlasFrame,
  TextureColor,
  TextureStore,
  Tint,
} from '@spearwolf/twopoint5d';
import {Color, DataTexture, Group, NearestFilter, RGBAFormat, SRGBColorSpace, UnsignedByteType} from 'three/webgpu';
import assetsUrl from '~demos/utils/assetsUrl';
import {DemoParts} from '~demos/utils/demoParts';
import {SeededRandom} from '~demos/utils/seededRandom';
import {critterTimeline} from './critterTimeline.js';
import {
  type CritterPlace,
  canvasWindow,
  critterAt,
  DESKTOP_MIN_WIDTH,
  hopFrame,
  hopSeconds,
  runPhase,
  type ShadowLook,
  shadowOf,
  TRACK_ANCHORS,
  type Track,
  tracksFromAnchors,
} from './hordeTracks.js';
import type {SceneEnv, SceneHandle} from './sceneHost.js';
import {openSceneShell} from './sceneShell.js';

const SUBJECT = 'horde';
const BASE_URL = assetsUrl('landing/');

// the critter's canvas, 32 × 32 pixels of the art: the horde at zoom 1, the comic critter at zoom 2
const CRITTER = 32;
const COMIC_ZOOM = 2;
// the five colours, critter-palette.png rows 0 … 4; the comic critter is the green of row 0
const COLORS = 5;
// the comic critter's feet stand this far above the bottom of its box: the top of the panel's
// ground (landing.css, .comic-box)
const COMIC_FEET = 6;

// the shadow: a dark ellipse 24 × 6 pixels of the art on the ground, under the feet a pixel down
const SHADOW = {width: 24, height: 6, below: 1} as const;

// the critters standing under reduced motion blink in this many groups, this many seconds apart
const BLINK_GROUPS = 6;
const BLINK_STEP = 0.45;

// How far beyond its anchors a track's critters may be on screen. A critter rises above its ground
// line by its hop and its own height, up to 150 + 32 pixels above the top of an anchor still below
// the view; a shadow reaches a few pixels below the bottom of an anchor already above it. The root
// of the observer reaches that far beyond the view
const ROOM = {above: 32, below: 200} as const;

// critters and shadows are pixels opaque or clear, drawn in order without depth: the shadows first.
// The shadows blend by their opacity
const CUT_OUT = {transparent: true, depthTest: false, depthWrite: false, alphaTest: 0.5} as const;
const BLENDED = {transparent: true, depthTest: false, depthWrite: false, alphaTest: 0.01} as const;

const CritterKind = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, AtlasFrame, TextureColor, Flip, paletteSwap({colors: 10})],
});

const ShadowKind = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, TextureColor, Tint],
});

type Critter = SpriteOf<typeof CritterKind>;
type Shadow = SpriteOf<typeof ShadowKind>;

/** The shadow's ellipse, black, opaque inside and clear outside, one texel per pixel of the art. */
function shadowTexture(): DataTexture {
  const {width, height} = SHADOW;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = (x + 0.5 - width / 2) / (width / 2);
      const dy = (y + 0.5 - height / 2) / (height / 2);
      data[(y * width + x) * 4 + 3] = dx * dx + dy * dy <= 1 ? 0xff : 0;
    }
  }
  const texture = new DataTexture(data, width, height, RGBAFormat, UnsignedByteType);
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

/** An even number of whole pixels near `size`: a sprite centred on a whole pixel keeps its edges on the grid. */
const evenPixels = (size: number): number => 2 * Math.max(1, Math.round(size / 2));

/**
 * The width the tracks are laid out for. The page switches to its desktop layout by a media query,
 * which counts the scrollbar; the width of the page does not. So the width follows the query
 * across the edge, which a classic scrollbar would otherwise blur by its 15 pixels.
 */
function trackWidth(desktop: MediaQueryList): number {
  const width = document.documentElement.clientWidth;
  return desktop.matches ? Math.max(width, DESKTOP_MIN_WIDTH) : Math.min(width, DESKTOP_MIN_WIDTH - 1);
}

/**
 * Mounts the horde over `body` (the contract of `sceneHost.ts`, which hands the key `horde` the
 * body and restores no still for it): a layer over the whole page with the canvas in it. The still
 * of the comic panel is this scene's: hidden once the first frame is drawn, shown again as the
 * scene goes. Rejects — having taken down what it built — when the display cannot start, an asset
 * does not load or an anchor of the tracks is missing.
 */
export async function mount(body: HTMLElement, env: SceneEnv): Promise<SceneHandle> {
  const comicBox = document.querySelector<HTMLElement>('[data-scene="comic"]');
  const layer = document.createElement('div');
  layer.className = 'horde-layer';
  layer.setAttribute('aria-hidden', 'true');

  let frames: FramePacer | undefined;
  const shell = openSceneShell({
    subject: SUBJECT,
    env,
    box: body,
    container: layer,
    className: 'horde-canvas',
    still: comicBox?.querySelector('img') ?? null,
    describedBy: comicBox ?? undefined,
    onMotionChange: () => frames?.invalidate(),
  });
  const {canvas, signal, dispose} = shell;

  // what the observers of this scene watch; they go before the display, with the listeners
  const observers: {disconnect(): void}[] = [];
  signal.addEventListener('abort', () => {
    for (const observer of observers) observer.disconnect();
  });

  try {
    const anchors = new Map<string, HTMLElement>();
    for (const name of TRACK_ANCHORS) {
      const element = document.querySelector<HTMLElement>(`[data-track-anchor="${name}"]`);
      if (element === null) throw new Error(`${SUBJECT}: the page has no track anchor ${JSON.stringify(name)}`);
      anchors.set(name, element);
    }

    // --- the window of the canvas ------------------------------------------------------------------

    // The canvas is two views tall: the view and half a view above and below. A phone's URL bar that
    // comes and goes changes the height of the view by a few dozen pixels; the canvas keeps its size
    // through that — a new size clears it and costs a new buffer — and the margin is what the view
    // leaves of it, so canvasWindow() stays exact. Only a new width, or a view that leaves less than
    // a quarter view of margin or more than a whole one, sizes the canvas anew.
    let width = 0;
    let height = 0;
    let viewH = 0;
    let margin = 0;
    // the top of the canvas in the page: where it stands, and where the next frame moves it
    let top: number | undefined;
    let nextTop = 0;

    const place = () => {
      viewH = window.innerHeight;
      const pageWidth = layer.clientWidth;
      if (pageWidth !== width || height < 1.5 * viewH || height > 3 * viewH) {
        width = pageWidth;
        height = 2 * viewH;
      }
      margin = (height - viewH) / 2;
      nextTop = Math.round(canvasWindow(window.scrollY, viewH, margin, top));
    };
    place();
    window.addEventListener('scroll', place, {passive: true, signal});
    window.addEventListener('resize', place, {passive: true, signal});

    // The display measures the canvas by the size worked out above. No pauseOutsideViewport: the
    // canvas follows the view, so whether it intersects the viewport says nothing of the critters —
    // and a canvas left behind by a fast fling would pause the very display that has to move it.
    // The pause hangs on the anchors instead, see below. One buffer pixel per CSS pixel: the art is
    // drawn at whole zooms of CSS pixels, and the browser scales the buffer up, pixelated
    const display = shell.adopt(new Display(canvas, {maxPixelRatio: 1, resizeTo: () => [width, height]}));
    display.styleImageRendering = 'pixelated';
    const renderer = display.renderer!;

    // what is built from here goes with the display, the last kept first
    const parts = new DemoParts(display);

    const stage = parts.keep(new Stage2D(new OrthographicProjection('xy|bottom-left', {pixelZoom: 1})));
    // a transparent clear: the page shows everywhere but on the critters and their shadows
    const sr = parts.keep(new StageRenderer().setClearColor(new Color(0x000000), 0).add(stage));
    // the page in the view of the stage: x from the left edge of the canvas, y up from its top
    const world = new Group();
    stage.scene.add(world);

    const store = parts.keep(new TextureStore(renderer));
    store.parse(
      {
        defaultTextureClasses: ['nearest', 'srgb'],
        items: {critter: {atlasUrl: 'critter.json', atlasAdapter: 'aseprite'}, palette: {imageUrl: 'critter-palette.png'}},
      },
      {baseUrl: BASE_URL},
    );
    const shadowMap = shadowTexture();
    parts.onDispose(() => shadowMap.dispose());

    const [[sheet, animations], palette] = await Promise.all([
      store.getAsync('critter', ['texture', 'frameBasedAnimations']),
      store.getAsync('palette', 'texture'),
      display.start(),
    ]);
    if (shell.isDisposed) return {dispose};

    const hop = animations.animation('hop').frames;
    const blink = animations.animation('blink');
    const comicFrameAt = critterTimeline(animations.animation('wobble'), blink, (tag) => tag.frames);

    // --- the tracks ------------------------------------------------------------------------------

    const desktop = window.matchMedia(`(min-width: ${DESKTOP_MIN_WIDTH}px)`);
    const rects: Record<string, DOMRectReadOnly> = {};
    let tracks: Track[] = [];
    // seconds per hop of each track
    let hopTime: number[] = [];
    // the comic critter's feet in the page
    const comic = {x: 0, y: 0};

    const readLayout = () => {
      for (const [name, element] of anchors) rects[name] = element.getBoundingClientRect();
      tracks = tracksFromAnchors(rects, window.scrollY, trackWidth(desktop));
      hopTime = tracks.map(hopSeconds);
      if (comicBox) {
        // the middle of the box stays where it is as the panel turns; its own size is the unturned one
        const box = comicBox.getBoundingClientRect();
        comic.x = Math.round(box.left + box.width / 2);
        comic.y = Math.round(box.top + window.scrollY + box.height / 2 + comicBox.offsetHeight / 2 - COMIC_FEET);
      }
      frames?.invalidate();
    };
    readLayout();

    // --- the critters ------------------------------------------------------------------------------

    const total = tracks.reduce((sum, {count}) => sum + count, 0) + 1;
    const shadows = parts.keep(
      new FeatureSprites(ShadowKind, {
        capacity: total,
        attributeUsage: {dynamic: ['size', 'color']},
        textures: {colorMap: shadowMap},
        ...BLENDED,
      }),
    );
    shadows.name = 'shadows';
    shadows.renderOrder = 0;
    world.add(shadows);

    const critters = parts.keep(
      new FeatureSprites(CritterKind, {
        capacity: total,
        attributeUsage: {dynamic: ['texCoords', 'flip']},
        // the position is the middle of the bottom edge: the pivot of the sheet, where the feet stand
        baseArgs: [0.5, 0.5, 0, 0.5],
        textures: {colorMap: sheet, palette},
        ...CUT_OUT,
      }),
    );
    critters.name = 'critters';
    critters.renderOrder = 1;
    world.add(critters);

    // the horde: per critter its track, where it starts on it as a share of the track, and when it
    // blinks. A share, so that a switch between the phone's and the desktop's tracks, which have
    // different numbers of hops, keeps the critters spread along the whole track. Seeded,
    // so the horde lays out the same on every visit, and the five colours mixed along every track.
    // The critters blink in a few groups rather than each on its own: standing, the scene draws only
    // when a blink changes a frame, and 50 blinks of their own would change one in nearly every frame
    const random = new SeededRandom(7);
    const horde: {
      track: number;
      start: number;
      blinkAt: number;
      sprite: Critter;
      shadow: Shadow;
      frame?: TextureAtlasFrame<unknown>;
    }[] = [];
    tracks.forEach(({count}, track) => {
      for (let k = 0; k < count; k++) {
        const sprite = critters.createSprite()!;
        sprite.setSize(CRITTER, CRITTER);
        sprite.paletteRow = horde.length % COLORS;
        const shadow = shadows.createSprite()!;
        horde.push({
          track,
          start: (k + random.range(0.15, 0.85)) / count,
          blinkAt: BLINK_STEP * Math.floor(random.range(0, BLINK_GROUPS)),
          sprite,
          shadow,
        });
      }
    });

    const comicSprite = comicBox ? critters.createSprite()! : undefined;
    const comicShadow = comicBox ? shadows.createSprite()! : undefined;
    let comicFrame: TextureAtlasFrame<unknown> | undefined;
    if (comicSprite && comicShadow) {
      comicSprite.setSize(CRITTER * COMIC_ZOOM, CRITTER * COMIC_ZOOM);
      comicShadow.setSize(SHADOW.width * COMIC_ZOOM, SHADOW.height * COMIC_ZOOM);
      comicShadow.a = shadowOf(0).opacity;
    }

    const at: CritterPlace = {x: 0, y: 0, air: 0, facingLeft: false};
    const look: ShadowLook = {scale: 0, opacity: 0};

    /** Puts every critter where it is `now`: hopping with motion, standing and blinking without. */
    const pose = (now: number, motion: boolean): boolean => {
      let changed = false;
      for (const critter of horde) {
        const track = tracks[critter.track]!;
        const start = critter.start * (track.points.length - 1);
        const run = motion ? now / hopTime[critter.track]! + start : start;
        critterAt(track, runPhase(track, run), at);
        // without motion the critter stands on the ground line under where its run would lift it
        const ground = at.y + track.height * at.air;
        const air = motion ? at.air : 0;
        const feet = motion ? at.y : ground;
        const frame = motion ? hop[hopFrame(run)]! : blink.frames[animationFrameAt(blink, now + critter.blinkAt)]!;
        const {sprite, shadow} = critter;
        sprite.setPosition(Math.round(at.x), -Math.round(feet), 0);
        if (frame !== critter.frame) {
          critter.frame = frame;
          sprite.setFrame(frame);
          changed = true;
        }
        sprite.flipX = at.facingLeft ? 1 : 0;
        shadowOf(air, look);
        shadow.setSize(evenPixels(SHADOW.width * look.scale), evenPixels(SHADOW.height * look.scale));
        shadow.setPosition(Math.round(at.x), -(Math.round(ground) + SHADOW.below), 0);
        shadow.a = look.opacity;
      }
      if (comicSprite && comicShadow) {
        const frame = comicFrameAt(now, motion);
        if (frame !== comicFrame) {
          comicFrame = frame;
          comicSprite.setFrame(frame);
          changed = true;
        }
        comicSprite.setPosition(comic.x, -comic.y, 0);
        comicShadow.setPosition(comic.x, -(comic.y + SHADOW.below * COMIC_ZOOM), 0);
      }
      return changed;
    };

    // --- the frame loop ----------------------------------------------------------------------------

    frames = parts.keep(new FramePacer(display));
    frames.onFrame(({now}) => {
      const motion = shell.motion;
      const changed = pose(now, motion);
      // the hops run on and on; standing, a critter changes only as it blinks
      return motion ? 'steady' : changed;
    });

    display.onRenderFrame((frame) => {
      // the canvas moves in the frame that draws the scene for its new place: both reach the screen together
      const moved = nextTop !== top;
      if (moved) {
        top = nextTop;
        canvas.style.top = `${top}px`;
      }
      sr.resize(frame.width, frame.height, frame.pixelRatio);
      sr.updateFrame(frame.now, frame.deltaTime, frame.frameNo);
      world.position.set(-stage.width / 2, top! + stage.height / 2, 0);
      if (frames!.shouldDraw(frame, moved)) {
        critters.update();
        shadows.update();
        sr.renderTo(frame.renderer);
        // the first frame is on the canvas: the still of the comic panel goes in the same frame
        shell.shown();
      }
    });

    // --- the layout and the pause ------------------------------------------------------------------

    // a reflow — a font swapped in, a turned phone, a resized window — moves the anchors
    const resizes = new ResizeObserver(() => readLayout());
    resizes.observe(document.body);
    observers.push(resizes);
    void document.fonts.ready.then(() => {
      if (!shell.isDisposed) readLayout();
    });

    // nothing to draw while neither an anchor of a track, with the room of its hops, nor the comic
    // panel is in view
    const inView = new Set<Element>();
    const views = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) inView.add(entry.target);
          else inView.delete(entry.target);
        }
        display.pause = inView.size === 0;
      },
      {rootMargin: `${ROOM.above}px 0px ${ROOM.below}px 0px`},
    );
    for (const element of anchors.values()) views.observe(element);
    if (comicBox) views.observe(comicBox);
    observers.push(views);

    frames.invalidate();
    return {dispose};
  } catch (error) {
    dispose();
    throw error;
  }
}
