/**
 * The scene host of the landing page (docs/superpowers/specs/2026-12-01-landing-page-design.md, §3
 * and §4): the lifecycle the live scenes plug into. It loads scene code only after the first
 * paint, mounts each scene into its `[data-scene]` box, swaps the still back in when anything
 * fails, and hands every scene the motion preference.
 *
 * The still contract for scene modules: a box holds an `<img>` with the still. A scene that runs
 * hides it with `img.hidden = true` (the `hidden` attribute) once its canvas shows a frame, and
 * appends its `<canvas>` as a child of the box. {@link showStill} undoes both. A scene builds its
 * `Display` with `{pauseOutsideViewport: true}` — the host observes no intersections itself — and
 * calls `env.fail()` on `webglcontextlost` or a lost WebGPU device. The splinters of the hero have no
 * still, their box is empty without them. The horde, whose canvas follows the view, pauses by the
 * sections its tracks cross instead (`horde.ts`).
 */

/** What a scene module's `mount()` answers: the handle that tears the scene down. */
export type SceneHandle = {dispose(): void};

/** What the host hands a scene. */
export type SceneEnv = {
  /** whether motion is allowed right now (`prefers-reduced-motion` is not `reduce`) */
  motion: boolean;
  /** listens to changes of the preference; answers the unsubscribe */
  onMotionChange(cb: (motion: boolean) => void): () => void;
  /** the scene cannot go on (context lost, device lost): the host disposes it and shows the still */
  fail(reason: unknown): void;
};

/** What the dynamic `import()` of a scene resolves to. */
export type SceneModule = {
  mount(box: HTMLElement, env: SceneEnv): Promise<SceneHandle>;
};

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/** The key of the scene that mounts on `document.body` and has no still to fall back to. */
const HORDE = 'horde';

/** `true` unless the media query `(prefers-reduced-motion: reduce)` matches. */
export function motionAllowed(mql: Pick<MediaQueryList, 'matches'>): boolean {
  return !mql.matches;
}

/**
 * Removes every `canvas` child of `box` and makes its `<img>` visible again (the `hidden`
 * attribute, see the contract in the module comment).
 */
export function showStill(box: HTMLElement): void {
  for (const canvas of Array.from(box.querySelectorAll('canvas'))) {
    canvas.remove();
  }
  const still = box.querySelector('img');
  if (still) still.hidden = false;
}

type MotionListener = (motion: boolean) => void;

/**
 * After the `load` event and an idle moment (`requestIdleCallback`, else a 200 ms timeout), imports
 * every scene of `loaders` whose `[data-scene]` box exists and mounts it. Keys are the `data-scene`
 * values (`layer-stack`, `scroller`); the key `horde` mounts on `document.body` and, failing, just
 * goes. A rejected import, a rejected `mount()` or `env.fail()` disposes what was built and calls
 * {@link showStill}; the other scenes are not touched. A box without a loader is left alone.
 */
export function startScenes(loaders: Record<string, () => Promise<SceneModule>>): void {
  const run = () => {
    const schedule =
      typeof window.requestIdleCallback === 'function'
        ? (cb: () => void) => window.requestIdleCallback(cb)
        : (cb: () => void) => setTimeout(cb, 200);
    schedule(() => {
      const motion = createMotion();
      for (const [key, load] of Object.entries(loaders)) {
        const box = key === HORDE ? document.body : document.querySelector<HTMLElement>(`[data-scene="${key}"]`);
        if (box) void mountScene(key, box, load, motion);
      }
    });
  };
  if (document.readyState === 'complete') {
    run();
  } else {
    window.addEventListener('load', run, {once: true});
  }
}

type Motion = {allowed: boolean; listeners: Set<MotionListener>};

function createMotion(): Motion {
  const mql = window.matchMedia(REDUCED_MOTION_QUERY);
  const motion: Motion = {allowed: motionAllowed(mql), listeners: new Set()};
  mql.addEventListener('change', (event) => {
    motion.allowed = motionAllowed(event);
    for (const cb of [...motion.listeners]) cb(motion.allowed);
  });
  return motion;
}

async function mountScene(key: string, box: HTMLElement, load: () => Promise<SceneModule>, motion: Motion): Promise<void> {
  const mine = new Set<MotionListener>();
  let handle: SceneHandle | undefined;
  let failed = false;

  const teardown = () => {
    for (const cb of mine) motion.listeners.delete(cb);
    mine.clear();
    try {
      handle?.dispose();
    } catch (error) {
      // biome-ignore lint/suspicious/noConsole: a scene that fails to dispose is worth a line in the devtools, the still goes in all the same
      console.error(`landing: the ${key} scene failed to dispose`, error);
    }
    handle = undefined;
  };

  const fail = (reason: unknown) => {
    if (failed) return;
    failed = true;
    // biome-ignore lint/suspicious/noConsole: a failed scene names its reason in the devtools, the page shows its still
    console.error(`landing: the ${key} scene failed`, reason);
    teardown();
    if (key !== HORDE) showStill(box);
  };

  const env: SceneEnv = {
    get motion() {
      return motion.allowed;
    },
    onMotionChange(cb) {
      mine.add(cb);
      motion.listeners.add(cb);
      return () => {
        mine.delete(cb);
        motion.listeners.delete(cb);
      };
    },
    fail,
  };

  try {
    const built = await (await load()).mount(box, env);
    if (failed) {
      // env.fail() came while mount() still ran: what it built goes now
      handle = built;
      teardown();
      // and what it showed meanwhile (hidden still, canvas) goes with it
      if (key !== HORDE) showStill(box);
    } else {
      handle = built;
    }
  } catch (error) {
    // a mount that rejected after env.fail() may have hidden the still or added a canvas since
    const failedBefore = failed;
    fail(error);
    if (failedBefore && key !== HORDE) showStill(box);
  }
}
