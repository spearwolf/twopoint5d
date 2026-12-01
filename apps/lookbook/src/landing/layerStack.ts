// The layer stack of the landing page (docs/superpowers/specs/2026-12-01-landing-page-design.md,
// §3.1): the four planes of one scene — sky, far city, near city and the critter on its pink ground —
// at their depths in real 3D, under a perspective camera that the visitor turns. A mouse turns it by
// where it hovers, a finger by a swipe across; left alone, the camera sways on its own. Each plane
// carries its label as bitmap text on a plate, so the labels turn with their planes.
//
// The world is in artwork pixels, `y` up. The plane of the projection is the critter's plane, z 70
// of the labels, so the critter's plane seen face-on shows at pixel zoom 2 exactly and every plane
// behind it smaller. The camera orbits the point z 0 of the labels, as the planes of board D turned
// about the plane of their CSS box.
import {
  AtlasFrame,
  animationFrameAt,
  BitmapFont,
  defineSprite,
  Display,
  type FrameBasedAnimationInfo,
  FeatureSprites,
  FlatPlacement,
  FramePacer,
  InstancePosition,
  isAsepriteFrameData,
  layoutText,
  ParallaxProjection,
  paletteSwap,
  QuadBase,
  QuadSize,
  Stage2D,
  StageArt,
  StageRenderer,
  TextureColor,
  TextureStore,
  untilSettled,
  writeText,
} from '@spearwolf/twopoint5d';
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  Euler,
  Mesh,
  MeshBasicMaterial,
  NearestFilter,
  PerspectiveCamera,
  Quaternion,
  RGBAFormat,
  SRGBColorSpace,
  UnsignedByteType,
  Vector3,
} from 'three/webgpu';
import assetsUrl from '~demos/utils/assetsUrl';
import {DemoParts} from '~demos/utils/demoParts';
import {fetchText} from '~demos/utils/fetchAsset';
import type {SceneEnv, SceneHandle} from './sceneHost.js';
import {LAYERS, poseFromPointer, type StackPose, swayAt, swipeTurns} from './stackPose.js';

const SUBJECT = 'layerStack';
const BASE_URL = assetsUrl('landing/');

// every layer is 160 × 108 artwork pixels (apps/lookbook/assets-src/README.md, landing)
const PLANE = {width: 160, height: 108};
// the critter's plane, the front one: the plane of the projection
const FRONT_Z = LAYERS[LAYERS.length - 1]!.z;
// art pixel per CSS pixel on the front plane seen face-on; everything behind it shows smaller
const ZOOM = 2;
// from the camera to the point it turns about, z 0 of the labels, in artwork pixels. 1000 keeps the
// size of the sky against the front plane, face-on, at 0.77 — board D's 900 px on 250-px planes made
// 0.75 —, and keeps the camera in front of the critter's plane at the far turn of 85° tilted by 28°
const CAMERA_DISTANCE = 1000;

// how fast the stack follows the pointer: it closes 1 − 1/e of the way in this many seconds, about
// 95 % of it in three times that
const FOLLOW = 0.12;
// the same for the sway, gentler: a sway that takes over from a hover pose glides into it, and the
// sway itself keeps 94 % of its swing
const SWAY_EASE = 0.5;
// the sway takes over this many seconds after the last pointer input
const IDLE = 2;
// a swipe across the whole box turns the stack this far, within the range of the hover
const SWIPE_TURN = 95;
const RY_RANGE = [poseFromPointer(0, 0).ry, poseFromPointer(1, 0).ry] as const;
const DEG = Math.PI / 180;

// the critter on the front plane: where its feet stand, in pixels of the plane, y down, on the top
// of the pink ground along the bottom of the plane (board D: a quarter of the plane's height)
const GROUND = {height: 16, color: '#ff3d8b'};
const CRITTER_FEET = [72, PLANE.height - GROUND.height] as const;
// wobble this many times, then blink once
const WOBBLES = 5;

// the labels: black text on a plate in the colour of its plane, at the top left corner above the
// plane. The font is drawn at half an artwork pixel per pixel of the font — zoom 1 on the front
// plane —, so the longest label stays within the width of a plane
const LABEL = {scale: 0.5, gap: 2, padX: 2, height: 6} as const;
const PLATES: Record<string, string> = {
  'sky.png': '#f5f5f0',
  'city-far.png': '#b6ff3b',
  'city-near.png': '#ff3d8b',
  'critter.aseprite': '#ffd400',
};

// the glyphs of landing-8 are white with a black outline. A palette swap draws the letters black and
// the outline in the colour of the plate, where it vanishes: row 0 the colours of the font, row i + 1
// those of the label of LAYERS[i]
const LabelKind = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, AtlasFrame, TextureColor, paletteSwap({colors: 2})],
});

// the sprites of the art: pixels opaque or clear, cut by the alpha test and written to the depth
// buffer, so the planes hide each other correctly at every turn
const CUT_OUT = {transparent: true, depthWrite: true, alphaTest: 0.5} as const;
// the plates and texts of the labels: drawn after everything else, in their renderOrder, over the art
const ON_TOP = {transparent: true, depthTest: false, depthWrite: false, alphaTest: 0.5} as const;

const labelText = (file: string, z: number): string => `${file} · z ${z < 0 ? `−${-z}` : z}`;

// the frames of the planes (board D: 2 px borders on planes of 250 px, the sky's solid, the others
// dashed in off-white at 55 % over the wall — here opaque, in the colour that makes over the wall)
const FRAME = {sky: '#f5f5f0', color: '#93938f', width: 1, dash: 3} as const;

/** A rectangle of one colour in the plane `z`, from its corner `x0, y0` to `x1, y1`, `y` up. */
interface Quad {
  color: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  z: number;
}

/** The frame of the plane at `z` just outside its edge: solid, or dashes and gaps of `dash` pixels. */
function planeFrame(quads: Quad[], z: number, color: string, dash: number): void {
  const w = FRAME.width;
  const [x0, x1] = [-PLANE.width / 2 - w, PLANE.width / 2 + w];
  const [y0, y1] = [-PLANE.height / 2 - w, PLANE.height / 2 + w];
  const run = (from: number, to: number, piece: (a: number, b: number) => Quad) => {
    if (dash === 0) {
      quads.push(piece(from, to));
      return;
    }
    for (let a = from; a < to; a += 2 * dash) quads.push(piece(a, Math.min(a + dash, to)));
  };
  run(x0, x1, (a, b) => ({color, x0: a, y0: y1 - w, x1: b, y1, z}));
  run(x0, x1, (a, b) => ({color, x0: a, y0, x1: b, y1: y0 + w, z}));
  run(y0 + w, y1 - w, (a, b) => ({color, x0, y0: a, x1: x0 + w, y1: b, z}));
  run(y0 + w, y1 - w, (a, b) => ({color, x0: x1 - w, y0: a, x1, y1: b, z}));
}

/** One geometry of all `quads`, coloured per vertex. */
function quadsGeometry(quads: readonly Quad[]): BufferGeometry {
  const positions = new Float32Array(quads.length * 12);
  const colors = new Float32Array(quads.length * 12);
  const index: number[] = [];
  const color = new Color();
  quads.forEach((quad, i) => {
    positions.set(
      [quad.x0, quad.y0, quad.z, quad.x1, quad.y0, quad.z, quad.x1, quad.y1, quad.z, quad.x0, quad.y1, quad.z],
      i * 12,
    );
    // Color reads the hex as sRGB and holds it linear, as the renderer wants a vertex colour
    color.set(quad.color);
    for (let v = 0; v < 4; v++) colors.set([color.r, color.g, color.b], i * 12 + v * 3);
    const at = i * 4;
    index.push(at, at + 1, at + 2, at, at + 2, at + 3);
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  geometry.setIndex(index);
  return geometry;
}

const turn = new Euler(0, 0, 0, 'XYZ');

/**
 * Places a camera for `pose`: it orbits the point z 0 of the labels at CAMERA_DISTANCE, by the inverse
 * of the turn the pose gives the stack, as CSS `rotateX(rx) rotateY(ry)` turned the planes of the board.
 */
function orbitCamera(pose: StackPose, position: Vector3, quaternion: Quaternion): void {
  turn.set(-pose.rx * DEG, pose.ry * DEG, 0);
  quaternion.setFromEuler(turn).invert();
  position.set(0, 0, CAMERA_DISTANCE).applyQuaternion(quaternion);
  position.z -= FRONT_Z;
}

const seenAt = new Vector3();
const seenFrom = new Quaternion();

/**
 * How far right of the middle of the canvas, in CSS pixels, `point` shows under `pose`: the same at
 * every size of the box, as the projection draws the front plane at a fixed zoom. Allocates nothing.
 */
function cssOffsetX(point: Vector3, pose: StackPose): number {
  orbitCamera(pose, seenAt, seenFrom);
  seenAt.subVectors(point, seenAt).applyQuaternion(seenFrom.invert());
  return (ZOOM * (CAMERA_DISTANCE - FRONT_Z) * seenAt.x) / -seenAt.z;
}

// The framing of a narrow box. The turned stack is wider than a phone: in the middle pose of the
// sway it spans about 530 CSS pixels, and with the picture centred on the point the camera turns
// about, the back planes bleed off the right edge, the moon with them. On a box too narrow for the
// middle pose to show the moon, the picture pans left by as much as brings the right edge of the
// moon's disc (column 129 of sky.png, its centre on row 31) into the box, but never so far that the
// critter's left edge leaves it — the critter leans furthest left in its first wobble frame, opaque
// from column 1 of its canvas. The pan follows the pose, so the moon stays in view as far as the
// critter allows over the whole sway. A box that shows the moon in the middle pose, the desktop's, is
// not panned.
const MOON_EDGE = new Vector3(130 - PLANE.width / 2, PLANE.height / 2 - 31.5, LAYERS[0]!.z - FRONT_Z);
const CRITTER_EDGE = new Vector3(CRITTER_FEET[0] - 16 + 1 - PLANE.width / 2, PLANE.height / 2 - (CRITTER_FEET[1] - 16), 0);
const MOON_EDGE_MIDDLE = cssOffsetX(MOON_EDGE, swayAt(0));
// CSS pixels kept between either edge and the edge of the canvas
const FRAMING_MARGIN = 4;

/** How far the picture pans left under `pose` on a box `width` CSS pixels wide, in whole CSS pixels. */
function framingShift(width: number, pose: StackPose): number {
  const half = width / 2 - FRAMING_MARGIN;
  if (MOON_EDGE_MIDDLE <= half) return 0;
  const need = cssOffsetX(MOON_EDGE, pose) - half;
  const room = half + cssOffsetX(CRITTER_EDGE, pose);
  return Math.round(Math.max(0, Math.min(need, room)));
}

function labelPalette(): DataTexture {
  const rows = [[0xffffff, 0x000000], ...LAYERS.map(({file}) => [0x000000, Number.parseInt(PLATES[file]!.slice(1), 16)])];
  const data = new Uint8Array(rows.length * 2 * 4);
  rows.flat().forEach((rgb, i) => {
    data.set([(rgb >> 16) & 0xff, (rgb >> 8) & 0xff, rgb & 0xff, 0xff], i * 4);
  });
  const palette = new DataTexture(data, 2, rows.length, RGBAFormat, UnsignedByteType);
  palette.colorSpace = SRGBColorSpace;
  palette.magFilter = NearestFilter;
  palette.minFilter = NearestFilter;
  palette.needsUpdate = true;
  return palette;
}

/** The frames of a tag of the critter, as indices of the sheet: the order of the critter's layer. */
function sheetFrames(tag: FrameBasedAnimationInfo): number[] {
  return tag.frames.map(({data}) => {
    if (!isAsepriteFrameData(data)) throw new Error(`${SUBJECT}: critter.json is no Aseprite sheet`);
    return data.index;
  });
}

/**
 * The frame of the critter `seconds` in: with motion it wobbles {@link WOBBLES} times and then blinks
 * — the blink tag without its long open frame, the rest pose —; without, it only blinks.
 */
function critterTimeline(wobble: FrameBasedAnimationInfo, blink: FrameBasedAnimationInfo) {
  const wobbleFrames = sheetFrames(wobble);
  const blinkFrames = sheetFrames(blink);
  const rest = blink.durations?.[0] ?? blink.duration / blink.frameCount;
  const wobbling = WOBBLES * wobble.duration;
  const cycle = wobbling + blink.duration - rest;
  return (seconds: number, motion: boolean): number => {
    if (!motion) return blinkFrames[animationFrameAt(blink, seconds)]!;
    const t = seconds - cycle * Math.floor(seconds / cycle);
    return t < wobbling ? wobbleFrames[animationFrameAt(wobble, t)]! : blinkFrames[animationFrameAt(blink, rest + t - wobbling)]!;
  };
}

/**
 * Mounts the layer stack into `box` (the contract of `sceneHost.ts`): a canvas of its own over the
 * still, which it hides once the first frame of the whole scene is drawn. Rejects — having taken
 * down what it built — when the display cannot start or an asset does not load.
 */
export async function mount(box: HTMLElement, env: SceneEnv): Promise<SceneHandle> {
  const still = box.querySelector('img');
  const canvas = document.createElement('canvas');
  canvas.className = 'stack-canvas';
  box.append(canvas);

  let display: Display | undefined;
  let frames: FramePacer | undefined;
  let disposed = false;

  const listeners = new AbortController();
  const {signal} = listeners;
  let motion = env.motion;
  const offMotion = env.onMotionChange((allowed) => {
    motion = allowed;
    frames?.invalidate();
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
    display = new Display(canvas, {pauseOutsideViewport: true, resizeToElement: box});
    const renderer = display.renderer!;
    const deviceLost = renderer.onDeviceLost;
    renderer.onDeviceLost = (info) => {
      deviceLost.call(renderer, info);
      lost(new Error(`${SUBJECT}: the ${info.api} device was lost: ${info.message}`));
    };
    canvas.addEventListener('webglcontextlost', () => lost(new Error(`${SUBJECT}: the WebGL context was lost`)), {signal});

    // what is built from here goes with the display, the last kept first
    const parts = new DemoParts(display);

    const projection = new ParallaxProjection('xy|bottom-left', {
      pixelZoom: ZOOM,
      distanceToProjectionPlane: CAMERA_DISTANCE - FRONT_Z,
      // the stack lies within 300 artwork pixels of the point the camera turns about: a narrow range
      // of depth, fine enough for the ground a quarter pixel behind the critter
      near: 100,
      far: 4000,
    });
    const stage = parts.keep(new Stage2D(projection));
    // a transparent clear: the wall of the page shows around the planes
    const sr = parts.keep(new StageRenderer().setClearColor(new Color(0x000000), 0).add(stage));

    const store = parts.keep(new TextureStore(renderer));
    store.parse(
      {
        defaultTextureClasses: ['nearest', 'srgb'],
        items: {critter: {atlasUrl: 'critter.json', atlasAdapter: 'aseprite'}, font: {imageUrl: 'landing-8.png'}},
      },
      {baseUrl: BASE_URL},
    );

    // the three layer PNGs, back to front, each at its depth behind the front plane, drawn small by
    // the perspective rather than compensated
    const backLayers = LAYERS.slice(0, -1);
    const layers = parts.keep(
      new StageArt(
        {files: backLayers.map(({file}) => file), baseUrl: BASE_URL},
        {
          name: 'layer stack',
          projection,
          compensateDepth: false,
          renderer,
          layers: Object.fromEntries(backLayers.map(({file, z}) => [file.replace(/\.png$/, ''), {depth: FRONT_Z - z}])),
          material: CUT_OUT,
        },
      ),
    );
    stage.scene.add(layers);

    // the critter, a loose prop out of its sheet: every frame in the order of the sheet, its feet —
    // the bottom middle of its canvas — on the pink ground
    const critter = parts.keep(
      new StageArt(
        {
          store,
          id: 'critter',
          layers: [
            {
              name: 'critter',
              frames: /^critter \d+\.aseprite$/,
              pivot: [16, 32],
              at: [CRITTER_FEET[0] - PLANE.width / 2, CRITTER_FEET[1] - PLANE.height / 2],
            },
          ],
        },
        {name: 'critter', projection, compensateDepth: false, material: CUT_OUT},
      ),
    );
    stage.scene.add(critter);

    // the flat colour of the scene — the frames of the planes and the pink ground —, one mesh
    const quads: Quad[] = [];
    const left = -PLANE.width / 2;
    const bottom = -PLANE.height / 2;
    LAYERS.forEach(({z}, i) => {
      // the frame of each plane just outside its edge, as on the board: solid round the sky, dashed
      // round the others, which are clear above their skylines and show their extent by it alone
      planeFrame(quads, z - FRONT_Z, i === 0 ? FRAME.sky : FRAME.color, i === 0 ? 0 : FRAME.dash);
    });
    // a hair behind the critter's plane, so that the two never fight over a pixel
    quads.push({color: GROUND.color, x0: left, y0: bottom, x1: -left, y1: bottom + GROUND.height, z: -0.25});

    const palette = labelPalette();
    parts.onDispose(() => palette.dispose());

    const [[font], [fontPage], animations] = await Promise.all([
      fetchText(SUBJECT, `${BASE_URL}landing-8.fnt`).then((fnt) => BitmapFont.parse(fnt)),
      store.getAsync('font', ['texture']),
      store.getAsync('critter', 'frameBasedAnimations'),
      layers.loaded,
      critter.loaded,
      display.start(),
    ]);
    if (disposed) return {dispose};
    const problems = [...layers.problems, ...critter.problems];
    if (problems.length > 0) {
      throw new Error(`${SUBJECT}: the art did not load: ${problems.map(({reason}) => reason).join('; ')}`);
    }

    // a files art packs its layers into an atlas read linearly; pixel art wants every texel whole
    const layersMap = layers.mesh.getTexture('colorMap');
    if (layersMap) {
      layersMap.magFilter = NearestFilter;
      layersMap.minFilter = NearestFilter;
      layersMap.needsUpdate = true;
    }

    // --- the labels -------------------------------------------------------------------------------

    // In the sway the camera looks at the stack from below (rx above 0 tilts its top away), so a back
    // plane's top edge, and the label above it, sinks behind the planes in front; no gap above the
    // planes clears them over the whole sway. So the labels lie on their planes and turn with them,
    // and are drawn after the scene without the depth test: each plate, then its text, back to front.
    // Two plates never cover each other over the sway and the four corners of the hover — only
    // face-on, in passing, where the nearer label is drawn over the farther one
    const plateMaterial = new MeshBasicMaterial({vertexColors: true, ...ON_TOP});
    parts.onDispose(() => plateMaterial.dispose());
    const plateBottom = PLANE.height / 2 + LABEL.gap;
    LAYERS.forEach(({file, z}, i) => {
      const text = labelText(file, z);
      const planeZ = z - FRONT_Z;
      const {width} = layoutText(font, text, {scale: LABEL.scale});
      const plateWidth = width + 2 * LABEL.padX;
      const plateQuad = {
        color: PLATES[file]!,
        x0: left,
        y0: plateBottom,
        x1: left + plateWidth,
        y1: plateBottom + LABEL.height,
        z: planeZ,
      };
      const plate = new Mesh(quadsGeometry([plateQuad]), plateMaterial);
      plate.renderOrder = 1 + 2 * i;
      stage.scene.add(plate);
      parts.onDispose(() => plate.geometry.dispose());

      const glyphs = parts.keep(
        new FeatureSprites(LabelKind, {capacity: text.length, textures: {colorMap: fontPage, palette}, ...ON_TOP}),
      );
      glyphs.renderOrder = 2 + 2 * i;
      stage.scene.add(glyphs);
      // the line box of the font is 10 pixels of the font high, the letters with their descenders in
      // its rows 0 … 7: the box one pixel of the font below the top of the plate centres them on it
      const top = plateBottom + LABEL.height - LABEL.scale;
      for (const glyph of writeText(glyphs, font, text, {x: left + LABEL.padX, y: top, z: planeZ, scale: LABEL.scale})) {
        glyph.paletteRow = i + 1;
      }
      glyphs.update();
    });

    const flat = new Mesh(quadsGeometry(quads), new MeshBasicMaterial({vertexColors: true}));
    stage.scene.add(flat);
    parts.onDispose(() => {
      flat.geometry.dispose();
      flat.material.dispose();
    });

    // --- the frame loop ---------------------------------------------------------------------------

    const critterLayer = critter.layer('critter');
    const critterFrameAt = critterTimeline(animations.animation('wobble'), animations.animation('blink'));
    const critterPose = {frame: 0};

    const pose: StackPose = swayAt(0);
    const target: StackPose = {...pose};
    let lastInput = Number.NEGATIVE_INFINITY;
    const settled = untilSettled();

    frames = parts.keep(new FramePacer(display));
    frames.onFrame(({now, deltaTime}) => {
      const swaying = motion && now - lastInput >= IDLE;
      if (swaying) Object.assign(target, swayAt(now));
      const share = 1 - Math.exp(-deltaTime / (swaying ? SWAY_EASE : FOLLOW));
      pose.ry += (target.ry - pose.ry) * share;
      pose.rx += (target.rx - pose.rx) * share;
      const moving = Math.abs(target.ry - pose.ry) > 0.01 || Math.abs(target.rx - pose.rx) > 0.01;
      if (!moving) Object.assign(pose, target);
      return swaying ? 'steady' : settled(moving);
    });
    frames.onFrame(({now}) => {
      critterPose.frame = critterFrameAt(now, motion);
      critterLayer.set(critterPose);
      const critterChanged = critter.takeChanged();
      return layers.takeChanged() || critterChanged;
    });

    const placeCamera = (width: number, height: number) => {
      const camera = stage.camera;
      if (camera === undefined) return;
      orbitCamera(pose, camera.position, camera.quaternion);
      // the framing of a narrow box: the whole picture shifted, the perspective left as it is
      const shift = framingShift(width, pose);
      if (camera instanceof PerspectiveCamera) {
        const view = camera.view;
        if (shift === 0) {
          if (view?.enabled) camera.clearViewOffset();
        } else if (!view?.enabled || view.offsetX !== shift || view.fullWidth !== width || view.fullHeight !== height) {
          camera.setViewOffset(width, height, shift, 0, width, height);
        }
      }
    };

    let shown = false;
    display.onRenderFrame((frame) => {
      sr.resize(frame.width, frame.height, frame.pixelRatio);
      sr.updateFrame(frame.now, frame.deltaTime, frame.frameNo);
      placeCamera(frame.width, frame.height);
      if (frames!.shouldDraw(frame)) {
        layers.update();
        critter.update();
        sr.renderTo(frame.renderer);
        if (!shown) {
          // the first frame of the whole scene is on the canvas: the still goes in the same frame
          shown = true;
          if (still) still.hidden = true;
        }
      }
    });

    // --- the pointer ------------------------------------------------------------------------------

    const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
    let swipe: {id: number; x: number; y: number; ry: number; turning: boolean} | undefined;

    canvas.addEventListener(
      'pointermove',
      (event) => {
        const rect = canvas.getBoundingClientRect();
        if (event.pointerType !== 'touch') {
          Object.assign(
            target,
            poseFromPointer(
              clamp((event.clientX - rect.left) / rect.width, 0, 1),
              clamp((event.clientY - rect.top) / rect.height, 0, 1),
            ),
          );
          lastInput = display!.now;
          return;
        }
        if (swipe?.id !== event.pointerId) return;
        const dx = event.clientX - swipe.x;
        swipe.turning ||= swipeTurns(dx, event.clientY - swipe.y);
        if (!swipe.turning) return;
        target.ry = clamp(swipe.ry + (dx / rect.width) * SWIPE_TURN, RY_RANGE[0], RY_RANGE[1]);
        lastInput = display!.now;
      },
      {signal},
    );
    canvas.addEventListener(
      'pointerdown',
      (event) => {
        if (event.pointerType !== 'touch') return;
        // the swipe turns from where the stack stands; the tilt stays as it is
        swipe = {id: event.pointerId, x: event.clientX, y: event.clientY, ry: pose.ry, turning: false};
        target.rx = pose.rx;
      },
      {signal},
    );
    const endSwipe = (event: PointerEvent) => {
      if (swipe?.id === event.pointerId) swipe = undefined;
    };
    // a vertical swipe is the page's to scroll: the browser takes it over with a pointercancel
    canvas.addEventListener('pointerup', endSwipe, {signal});
    canvas.addEventListener('pointercancel', endSwipe, {signal});

    frames.invalidate();
    return {dispose};
  } catch (error) {
    dispose();
    throw error;
  }
}
