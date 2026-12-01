// The scroller band of the landing page (docs/superpowers/specs/2026-12-01-landing-page-design.md,
// §3.2): the classic sine scroller of the demo scene on the black band across the page — the words
// written once with writeText(), moved along by the CPU one pixel of the art per drawn frame, bent on
// a sine glyph by glyph by wave() in the shader — and the yellow critter sitting on the band's top
// edge. The lookbook's sine-scroller demo is the pattern, without its tunnel, bars and bloom.
//
// The canvas covers the band and the room of the critter above it; CSS tilts the band and paints it
// black, and the scene clears transparent. An orthographic stage shows it at pixel zoom 2, its units
// pixels of the art, `y` up. Its view is centred on the origin, so the meshes are placed against its
// edges anew whenever the canvas changes its size.
import {
  AtlasFrame,
  animationFrameAt,
  BitmapFont,
  defineSprite,
  Display,
  FeatureSprites,
  FlatPlacement,
  FramePacer,
  InstancePosition,
  OrthographicProjection,
  paletteSwap,
  QuadBase,
  QuadSize,
  rewriteText,
  type SpriteOf,
  Stage2D,
  StageRenderer,
  type TextureAtlasFrame,
  TextureColor,
  TextureStore,
  Tint,
  wave,
  writeText,
} from '@spearwolf/twopoint5d';
import {Color} from 'three/webgpu';
import assetsUrl from '~demos/utils/assetsUrl';
import {DemoParts} from '~demos/utils/demoParts';
import {fetchText} from '~demos/utils/fetchAsset';
import type {SceneEnv, SceneHandle} from './sceneHost.js';
import {critterInset, glyphColors, loopCopies, loopPeriod, SCROLLER_TEXT, waveAmplitude} from './scrollerText.js';

export {SCROLLER_TEXT} from './scrollerText.js';

const SUBJECT = 'scrollerBand';
const BASE_URL = assetsUrl('landing/');

// CSS pixels per pixel of the art
const ZOOM = 2;
// the room above the band for the critter, 32 pixels of the art tall: the canvas reaches this far
// above the top edge of the band (landing.css gives the band a clip of the same 64 CSS pixels)
const CRITTER_SIZE = 32;
const ROOM_ABOVE = CRITTER_SIZE * ZOOM;
// the critter-palette.png row of the yellow critter
const YELLOW = 2;

// the scroll, in pixels of the art per second: one pixel per frame the pacer draws at its steady 30
// a second, so every drawn frame moves the text by the same whole pixel. A copy of the text passes in
// 12 seconds, about the 14 of board D
const SCROLL_SPEED = 30;
// the wave as boards D and E run it: every glyph bobs once in 1.4 seconds, 20 glyphs to a wave. The
// phase of wave() follows x, and the glyphs carry it along as they scroll; the wave itself runs right
// so that a glyph bobs at the rate of the boards all the same
const WAVELENGTH = 160;
const BOB_PERIOD = 1.4;
const WAVE_SPEED = 1 / BOB_PERIOD - SCROLL_SPEED / WAVELENGTH;
// a glyph wraps from the left of the view to its right this far beyond the edge, where it is unseen
const WRAP_MARGIN = 16;
// where the text stands under reduced motion: this far right of the visible left edge of the band
const STAND_INSET = 8;
// the top of the line box above the middle of the band: the capitals, rows 0 … 6, centred on it
const LINE_TOP = 3.5;

// the glyphs of landing-8 are white with a black outline: a Tint per glyph colours the letters and
// leaves the outline black on the black band
const GlyphKind = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, AtlasFrame, TextureColor, Tint, wave({weight: 'uniform'})],
});

// the critter of one sheet in the colours of a palette row; critter-palette.png has 10 entries
const CritterKind = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, AtlasFrame, TextureColor, paletteSwap({colors: 10})],
});

// pixels opaque or clear: cut by the alpha test, nothing blended
const CUT_OUT = {transparent: true, depthWrite: false, alphaTest: 0.5} as const;

const mod = (a: number, n: number) => ((a % n) + n) % n;

/** How far the band reaches beyond either edge of the page, in pixels of the art: its negative margin. */
function bleedOf(box: HTMLElement): number {
  const margin = Number.parseFloat(getComputedStyle(box).marginLeft);
  return Number.isFinite(margin) && margin < 0 ? -margin / ZOOM : 0;
}

/**
 * Mounts the scroller band into `box` (the contract of `sceneHost.ts`): a canvas of its own over the
 * still, which it hides once the first frame is drawn. Rejects — having taken down what it built —
 * when the display cannot start or an asset does not load.
 */
export async function mount(box: HTMLElement, env: SceneEnv): Promise<SceneHandle> {
  const still = box.querySelector('img');
  const canvas = document.createElement('canvas');
  canvas.className = 'scroller-canvas';
  box.append(canvas);

  let display: Display | undefined;
  let disposed = false;

  const listeners = new AbortController();
  const {signal} = listeners;
  // read by the frame steps, which take a change up in their next frame
  let motion = env.motion;
  const offMotion = env.onMotionChange((allowed) => {
    motion = allowed;
  });
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    // first the listeners: the release of the renderer loses the WebGL context of the canvas on purpose
    listeners.abort();
    offMotion();
    try {
      display?.dispose();
    } finally {
      canvas.remove();
      if (still) still.hidden = false;
    }
  };
  const lost = (reason: unknown) => {
    if (!disposed) env.fail(reason);
  };

  try {
    display = new Display(canvas, {
      pauseOutsideViewport: true,
      // the band and the room above it. Measured by its layout, not by its box on the screen: the band
      // is turned, and the bounding box of a turned element is larger than the element
      resizeTo: () => [box.clientWidth, box.clientHeight + ROOM_ABOVE],
    });
    const renderer = display.renderer!;
    const deviceLost = renderer.onDeviceLost;
    renderer.onDeviceLost = (info) => {
      deviceLost.call(renderer, info);
      lost(new Error(`${SUBJECT}: the ${info.api} device was lost: ${info.message}`));
    };
    canvas.addEventListener('webglcontextlost', () => lost(new Error(`${SUBJECT}: the WebGL context was lost`)), {signal});

    // what is built from here goes with the display, the last kept first
    const parts = new DemoParts(display);

    const stage = parts.keep(new Stage2D(new OrthographicProjection('xy|bottom-left', {pixelZoom: ZOOM})));
    // a transparent clear: the band's own black shows behind the glyphs, the page above it around the critter
    const sr = parts.keep(new StageRenderer().setClearColor(new Color(0x000000), 0).add(stage));

    const store = parts.keep(new TextureStore(renderer));
    store.parse(
      {
        defaultTextureClasses: ['nearest', 'srgb'],
        items: {
          critter: {atlasUrl: 'critter.json', atlasAdapter: 'aseprite'},
          palette: {imageUrl: 'critter-palette.png'},
          font: {imageUrl: 'landing-8.png'},
        },
      },
      {baseUrl: BASE_URL},
    );

    const [[font], fontPage, [critterSheet, animations], palette] = await Promise.all([
      fetchText(SUBJECT, `${BASE_URL}landing-8.fnt`).then((fnt) => BitmapFont.parse(fnt)),
      store.getAsync('font', 'texture'),
      store.getAsync('critter', ['texture', 'frameBasedAnimations']),
      store.getAsync('palette', 'texture'),
      display.start(),
    ]);
    if (disposed) return {dispose};
    if (font === undefined) throw new Error(`${SUBJECT}: landing-8.fnt holds no font`);

    // --- the text ---------------------------------------------------------------------------------

    const period = loopPeriod(font, SCROLLER_TEXT);
    const glyphs = parts.keep(
      new FeatureSprites(GlyphKind, {
        capacity: 4 * SCROLLER_TEXT.length,
        grow: true,
        textures: {colorMap: fontPage},
        uniforms: {waveAmplitude: 0, waveFrequency: 1 / WAVELENGTH, waveSpeed: WAVE_SPEED},
        ...CUT_OUT,
      }),
    );
    glyphs.name = 'scroller text';
    stage.scene.add(glyphs);

    // the text is written once, as many copies of it in a row as the widest view so far needs: a
    // wider view writes more copies into the same glyphs, a narrower one keeps them
    let copies = 0;
    let written: SpriteOf<typeof GlyphKind>[] = [];
    // where writeText() put each glyph, from the left edge of the view: the scroll is an offset from there
    let home: number[] = [];
    let loop = 0;
    const write = (count: number) => {
      const text = SCROLLER_TEXT.repeat(count);
      if (copies === 0) {
        written = writeText(glyphs, font, text, {y: LINE_TOP});
      } else {
        // the glyphs of the copies so far are reused in place, the missing ones created
        rewriteText(glyphs, written, font, text, {y: LINE_TOP});
      }
      const colors = glyphColors(text);
      if (colors.length !== written.length) {
        throw new Error(`${SUBJECT}: the text drew ${written.length} glyphs for ${colors.length} colours`);
      }
      const color = new Color();
      written.forEach((glyph, i) => {
        // Color reads the hex as sRGB and holds it linear, as Tint multiplies it
        glyph.setColor(color.set(colors[i]!));
      });
      home = written.map((glyph) => glyph.x);
      copies = count;
      loop = count * period;
    };

    // --- the critter ------------------------------------------------------------------------------

    const critters = parts.keep(
      new FeatureSprites(CritterKind, {
        capacity: 1,
        // the position is the middle of the bottom edge: the pivot of the sheet, where its feet stand
        baseArgs: [0.5, 0.5, 0, 0.5],
        textures: {colorMap: critterSheet, palette},
        ...CUT_OUT,
      }),
    );
    critters.name = 'critter';
    stage.scene.add(critters);
    const critter = critters.createSprite()!;
    critter.setSize(CRITTER_SIZE, CRITTER_SIZE);
    critter.paletteRow = YELLOW;
    const wobble = animations.animation('wobble');
    const blink = animations.animation('blink');
    let critterFrame: TextureAtlasFrame<unknown> | undefined;

    // --- the layout -------------------------------------------------------------------------------

    let laidOut = {width: 0, height: 0};
    // the stand of the text under reduced motion, from the left edge of the view
    let standAt = 0;
    // pixels of the art scrolled since the text last stood, and the seconds the wave has run
    let scrolled = 0;
    let waveTime = 0;
    let placedScroll = Number.NaN;

    /** Every glyph at the scroll `scroll`, or standing at its home without one. */
    const place = (scroll: number | undefined) => {
      for (let i = 0; i < written.length; i++) {
        written[i]!.x =
          scroll === undefined ? standAt + home[i]! : mod(home[i]! + standAt + WRAP_MARGIN - scroll, loop) - WRAP_MARGIN;
      }
      placedScroll = scroll ?? Number.NaN;
    };

    const layout = (width: number, height: number) => {
      laidOut = {width, height};
      const band = height - CRITTER_SIZE;
      const bleed = bleedOf(box);
      const visible = width - 2 * bleed;
      standAt = bleed + STAND_INSET;

      const needed = loopCopies(width, period, WRAP_MARGIN);
      if (needed > copies) write(needed);
      scrolled = mod(scrolled, loop);

      // the left edge of the view and the middle of the band, on whole pixels of the art above the
      // bottom edge, so that the edges of every glyph lie on the pixel grid of the canvas
      glyphs.position.set(-width / 2, -height / 2 + Math.round(band / 2), 0);
      glyphs.setUniform('waveAmplitude', motion ? waveAmplitude(band) : 0);
      place(motion ? Math.round(scrolled) : undefined);
      glyphs.update();

      critters.position.set(-width / 2 + Math.round(width - bleed - critterInset(visible)), -height / 2 + band, 1);
    };

    // --- the frame loop ---------------------------------------------------------------------------

    const frames = parts.keep(new FramePacer(display));
    let movedLast = motion;
    frames.onFrame(({deltaTime}) => {
      if (copies === 0) return;
      if (!motion) {
        if (!movedLast) return;
        // the text stops and stands on its first words, unwaved
        movedLast = false;
        scrolled = 0;
        glyphs.setUniform('waveAmplitude', 0);
        place(undefined);
        glyphs.update();
        return true;
      }
      if (!movedLast) {
        movedLast = true;
        glyphs.setUniform('waveAmplitude', waveAmplitude(laidOut.height - CRITTER_SIZE));
      }
      scrolled = mod(scrolled + deltaTime * SCROLL_SPEED, loop);
      waveTime += deltaTime;
      const scroll = Math.round(scrolled);
      if (scroll !== placedScroll) {
        place(scroll);
        glyphs.update();
      }
      glyphs.setUniform('time', waveTime);
      return 'steady';
    });
    frames.onFrame(({now}) => {
      // with motion it wobbles on and on; without, it only blinks
      const tag = motion ? wobble : blink;
      const frame = tag.frames[animationFrameAt(tag, now)]!;
      if (frame === critterFrame) return;
      critterFrame = frame;
      critter.setFrame(frame);
      // the frame is a static attribute: a change after the first upload goes up once it is marked
      critters.spritePool?.touchVO(critter, 'texCoords');
      critters.update();
      return true;
    });

    let shown = false;
    display.onRenderFrame((frame) => {
      sr.resize(frame.width, frame.height, frame.pixelRatio);
      sr.updateFrame(frame.now, frame.deltaTime, frame.frameNo);
      if (stage.width !== laidOut.width || stage.height !== laidOut.height) {
        // the text and the critter placed anew: asked before shouldDraw(), this frame draws them
        layout(stage.width, stage.height);
        frames.invalidate();
      }
      if (frames.shouldDraw(frame)) {
        sr.renderTo(frame.renderer);
        if (!shown) {
          // the first frame is on the canvas: the still goes in the same frame
          shown = true;
          if (still) still.hidden = true;
        }
      }
    });

    frames.invalidate();
    return {dispose};
  } catch (error) {
    dispose();
    throw error;
  }
}
