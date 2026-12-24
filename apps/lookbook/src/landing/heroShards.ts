// The splinters of the hero: crystals with a black outline that tumble in front of everything, the words
// and the boxes of the page included. So they have a canvas of their own over the text, while the poster
// is under it (hero.ts); the camera of both is that of heroCamera.ts.
//
// The scene has no still: without it the poster is one without splinters. With motion they burst out of
// the middle of the picture as the scene starts.
import {Display, FramePacer, Stage2D, StageRenderer} from '@spearwolf/twopoint5d';
import {abs, attribute, color, dot, float, fwidth, min, mix, normalWorldGeometry, smoothstep, step, vec3} from 'three/tsl';
import {BackSide, Color, Group, Mesh, MeshBasicNodeMaterial, Vector3} from 'three/webgpu';
import {DemoParts} from '~demos/utils/demoParts';
import {SeededRandom} from '~demos/utils/seededRandom';
import {ART, DISTANCE, openHeroCamera} from './heroCamera.js';
import type {SceneEnv, SceneHandle} from './sceneHost.js';
import {openSceneShell} from './sceneShell.js';
import {type Shard, shardGeometry} from './shardGeometry.js';

const SUBJECT = 'heroShards';

// the colours of src/styles/skin.css, each with the one its faces turned from the light go to
const INK = 0x0a0a12;
const COLORS = {
  acid: [0xc8ff00, 0x2f9e00],
  paper: [0xf4f1e8, 0x7a66e0],
  cyan: [0x19e3ff, 0x1450e0],
  yellow: [0xffd400, 0xff6a00],
} as const;

// where each stands in the painting at rest: x and y from its top left corner, half the length, the turn
// clockwise in degrees. Those by the boxes on the left hang over their edges, clear of the words
const SHARDS: readonly [x: number, y: number, size: number, turn: number, color: keyof typeof COLORS][] = [
  [505, 838, 26, 296, 'acid'],
  [429, 680, 57, 211, 'paper'],
  [1384, 939, 66, 164, 'paper'],
  [234, 919, 29, 189, 'yellow'],
  [584, 127, 45, 111, 'acid'],
  [1387, 844, 50, 221, 'paper'],
  [2314, 645, 54, 199, 'yellow'],
  [1847, 153, 55, 230, 'acid'],
  [668, 732, 72, 44, 'paper'],
  [1935, 376, 58, 309, 'cyan'],
  [2054, 739, 50, 340, 'acid'],
  [1737, 254, 33, 322, 'paper'],
  [573, 170, 28, 69, 'cyan'],
  [1748, 876, 39, 341, 'paper'],
  [800, 985, 71, 30, 'yellow'],
  [1108, 862, 59, 199, 'acid'],
  [2189, 957, 64, 318, 'paper'],
  [2040, 220, 40, 202, 'cyan'],
  [391, 767, 41, 239, 'paper'],
  [865, 935, 24, 199, 'yellow'],
  [1356, 975, 44, 65, 'acid'],
];
const SEED = 9;

// how far before the plane of the figures they hang, in artwork pixels
const NEAR = {from: 260, to: 620} as const;
// the lines, in artwork pixels at rest: around a crystal, and to either side of an edge on it
const OUTLINE = 5;
const EDGE = 1.6;
// how long the way out of the middle takes one of them, and by how much the last starts after the first
const BURST = {seconds: 0.9, spread: 0.35} as const;

/** 0 … 1, a little beyond 1 on the way. */
const easeOutBack = (t: number): number => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;

function bodyMaterial([lit, shaded]: readonly [number, number]): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial();
  // three flat tones
  const light = dot(normalWorldGeometry, vec3(-0.45, 0.75, 0.5).normalize());
  const shade = float(1).sub(step(-0.25, light).mul(0.55)).sub(step(0.35, light).mul(0.45));
  // the distance to the nearest edge of the face
  const toEdge = attribute<'vec3'>('edge', 'vec3');
  const nearest = min(toEdge.x, toEdge.y, toEdge.z);
  const face = smoothstep(float(EDGE).sub(fwidth(nearest)), float(EDGE).add(fwidth(nearest)), abs(nearest));
  material.colorNode = mix(color(INK), mix(color(lit), color(shaded), shade), face);
  return material;
}

/**
 * Mounts the splinters into `box` (the contract of `sceneHost.ts`), a box over the text of the hero that
 * lets every click through. Rejects — having taken down what it built — when the display cannot start.
 */
export async function mount(box: HTMLElement, env: SceneEnv): Promise<SceneHandle> {
  let frames: FramePacer | undefined;
  const shell = openSceneShell({
    subject: SUBJECT,
    env,
    box,
    className: 'hero-canvas',
    still: null,
    onMotionChange: () => frames?.invalidate(),
  });
  const {canvas, signal, dispose} = shell;

  try {
    const display = shell.adopt(
      new Display(canvas, {pauseOutsideViewport: true, resizeToElement: box, maxPixelRatio: 2, antialias: true}),
    );
    const parts = new DemoParts(display);
    const camera = openHeroCamera(box, signal);
    const stage = parts.keep(new Stage2D(camera.projection));
    const sr = parts.keep(new StageRenderer().setClearColor(new Color(0x000000), 0).add(stage));

    const bodies = Object.fromEntries(
      Object.entries(COLORS).map(([name, tones]) => [name, parts.keep(bodyMaterial(tones))]),
    ) as Record<keyof typeof COLORS, MeshBasicNodeMaterial>;
    // the outline is the same crystal, larger all around and seen from inside: what shows is its rim
    const outline = parts.keep(new MeshBasicNodeMaterial({color: INK, side: BackSide}));

    const random = new SeededRandom(SEED);
    const shards = SHARDS.map(([x, y, size, turn, name]) => {
      const z = random.range(NEAR.from, NEAR.to);
      // closer to the camera and as much smaller: at rest it stands where it was painted
      const scale = (DISTANCE - z) / DISTANCE;
      const shape: Shard = {
        size,
        waist: Array.from({length: random.next() < 0.5 ? 3 : 4}, () => size * random.range(0.26, 0.46)),
        lift: size * random.range(-0.2, 0.2),
      };
      const group = new Group();
      const crystal = new Group();
      crystal.add(
        new Mesh(parts.keep(shardGeometry(shape)), bodies[name]),
        new Mesh(parts.keep(shardGeometry(shape, OUTLINE)), outline),
      );
      group.add(crystal);
      group.rotation.z = (-turn * Math.PI) / 180;
      stage.scene.add(group);
      return {
        group,
        crystal,
        scale,
        home: new Vector3((x - ART.width / 2) * scale, (ART.height / 2 - y) * scale, z),
        phase: random.range(0, 2 * Math.PI),
        spin: random.range(0.35, 0.9) * (random.next() < 0.5 ? -1 : 1),
        delay: random.range(0, BURST.spread),
      };
    });

    /** @param age seconds since the burst */
    const pose = (now: number, age: number) => {
      for (const {group, crystal, scale, home, phase, spin, delay} of shards) {
        const out = easeOutBack(Math.min(1, Math.max(0, (age - delay) / BURST.seconds)));
        group.position.set(home.x * out, home.y * out, home.z * out);
        group.scale.setScalar(Math.max(1e-3, scale * out));
        crystal.rotation.set(Math.sin(now * spin * 0.7 + phase) * 0.35, phase + now * spin, 0);
      }
    };

    await display.start();
    if (shell.isDisposed) return {dispose};

    let start: number | undefined;
    frames = parts.keep(new FramePacer(display));
    frames.onFrame(({now, deltaTime}) => {
      const moving = camera.follow(deltaTime, shell.motion);
      if (!shell.motion) {
        start = Number.NEGATIVE_INFINITY;
        pose(0, Number.POSITIVE_INFINITY);
        return false;
      }
      start ??= now;
      const age = now - start;
      pose(now, age);
      return moving || age < BURST.seconds + BURST.spread || 'steady';
    });

    display.onRenderFrame((frame) => {
      sr.resize(frame.width, frame.height, frame.pixelRatio);
      sr.updateFrame(frame.now, frame.deltaTime, frame.frameNo);
      camera.place(stage, frame.width, frame.height);
      if (frames!.shouldDraw(frame)) {
        sr.renderTo(frame.renderer);
        shell.shown();
      }
    });

    frames.invalidate();
    return {dispose};
  } catch (error) {
    dispose();
    throw error;
  }
}
