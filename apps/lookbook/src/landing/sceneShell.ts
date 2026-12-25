/**
 * The shell every live scene of the landing page runs in (the contract of `sceneHost.ts`): its
 * canvas, its listeners, the motion preference, the wiring of a lost context to `env.fail()`, the
 * still hidden once the first frame is drawn (its alt handed to the canvas), and a `dispose()` that takes all of it down again in
 * the one order that works. A scene builds its `Display` on {@link SceneShell.canvas}, hands it to
 * {@link SceneShell.adopt} and calls {@link SceneShell.shown} from its first drawn frame.
 */
import type {Display} from '@spearwolf/twopoint5d';
import type {SceneEnv} from './sceneHost.js';

/** What the shell needs of a display: a `Display` passes as it is, a spec hands in a stand-in. */
export type ShellDisplay = Pick<Display, 'renderer' | 'dispose'>;

export interface SceneShellOptions {
  /** the subject of the error messages, the name of the scene module (`layerStack`) */
  subject: string;
  env: SceneEnv;
  /** where the canvas goes: appended as the last child of `box`, or of `container` when given */
  box: HTMLElement;
  /** the class of the canvas, which the stylesheet of the page places */
  className: string;
  /** the still the scene hides once it draws, and the shell shows again as it goes; none for a scene without one */
  still: HTMLImageElement | null;
  /** an element of the scene's own around the canvas: appended to `box` and removed with the canvas in it */
  container?: HTMLElement;
  /**
   * the element that carries the still's alt while the scene is shown, as `role="img"` with an
   * `aria-label`, and gives it up as the scene goes; the canvas itself when there is no `container`,
   * and nothing when neither is given
   */
  describedBy?: HTMLElement;
  /** hears every change of the motion preference, after {@link SceneShell.motion} has taken it */
  onMotionChange?: (motion: boolean) => void;
}

export interface SceneShell {
  readonly canvas: HTMLCanvasElement;
  /** the signal of every listener the scene adds: aborted first as the scene goes */
  readonly signal: AbortSignal;
  /** whether motion is allowed right now: the preference as the last change left it */
  readonly motion: boolean;
  readonly isDisposed: boolean;
  /**
   * Takes `display` under the shell and answers it: `dispose()` releases it, and a lost WebGPU
   * device or WebGL context of it reaches `env.fail()` — unless the shell is disposed already, as
   * the release of the renderer loses its WebGL context on purpose.
   */
  adopt<D extends ShellDisplay>(display: D): D;
  /** The first frame is on the canvas: hides the still, once. */
  shown(): void;
  /**
   * Takes the scene down, once: the listeners first, then the motion subscription, then the
   * display; the canvas (with its container) goes and the still comes back even when the release of
   * the display throws, which is thrown on afterwards.
   */
  dispose(): void;
}

/** Creates the canvas of a scene in its box and answers the shell around it. */
export function openSceneShell({
  subject,
  env,
  box,
  className,
  still,
  container,
  describedBy,
  onMotionChange,
}: SceneShellOptions): SceneShell {
  const canvas = document.createElement('canvas');
  canvas.className = className;
  if (container) {
    container.append(canvas);
    box.append(container);
  } else {
    box.append(canvas);
  }

  const listeners = new AbortController();
  const {signal} = listeners;
  let display: ShellDisplay | undefined;
  let disposed = false;
  let shown = false;
  let motion = env.motion;
  const offMotion = env.onMotionChange((allowed) => {
    motion = allowed;
    onMotionChange?.(allowed);
  });

  const describer = describedBy ?? (container ? undefined : canvas);

  const lost = (reason: unknown) => {
    if (!disposed) env.fail(reason);
  };

  return {
    canvas,
    signal,
    get motion() {
      return motion;
    },
    get isDisposed() {
      return disposed;
    },
    adopt(adopted) {
      display = adopted;
      const renderer = adopted.renderer;
      if (renderer) {
        const deviceLost = renderer.onDeviceLost;
        renderer.onDeviceLost = (info) => {
          deviceLost.call(renderer, info);
          lost(new Error(`${subject}: the ${info.api} device was lost: ${info.message}`));
        };
      }
      canvas.addEventListener('webglcontextlost', () => lost(new Error(`${subject}: the WebGL context was lost`)), {signal});
      return adopted;
    },
    shown() {
      if (shown) return;
      shown = true;
      if (still) {
        // the hidden still leaves the accessibility tree with its alt, so the describer takes it over — a
        // container of the scene's own is hidden from assistive technology on purpose and is none
        if (still.alt) {
          describer?.setAttribute('role', 'img');
          describer?.setAttribute('aria-label', still.alt);
        }
        still.hidden = true;
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      // first the listeners: the release of the renderer loses the WebGL context of the canvas on purpose
      listeners.abort();
      offMotion();
      try {
        display?.dispose();
      } finally {
        (container ?? canvas).remove();
        // the still is its own name again: no second announcement
        describer?.removeAttribute('role');
        describer?.removeAttribute('aria-label');
        if (still) still.hidden = false;
      }
    },
  };
}
