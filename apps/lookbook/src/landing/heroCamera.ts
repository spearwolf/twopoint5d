// The camera of the hero of the landing page, for its two scenes: the poster under the words of the
// headline (hero.ts) and the splinters over them (heroShards.ts). Each has a camera of its own; both
// follow the same pointer, the same scroll and the same clock, so the two canvases show one space.
import {ParallaxProjection, type Stage2D} from '@spearwolf/twopoint5d';
import {PerspectiveCamera} from 'three/webgpu';

/** The painted canvas, in artwork pixels. */
export const ART = {width: 2600, height: 1300} as const;
// the box in the middle of the canvas a screen of any shape shows whole. The still is placed by the same
// numbers: landing.css, .hero-box > img
const SAFE = {width: 1120, height: 1120} as const;
// on a wide box the picture stands this share of the width right of the middle: the headline has the left
const ASIDE = {from: 1.2, share: 0.1} as const;

/** From the camera to the plane of the figures, in artwork pixels. */
export const DISTANCE = 1500;
// how far the camera leans at the edge of the window, and how far it sways on its own
const LEAN = {x: 420, y: 150} as const;
const SWAY = {x: 150, y: 46} as const;
// the share of the distance the scroll takes away by the time the hero has left the window
const DIVE = 0.42;
// the camera closes 1 − 1/e of the way to its target in this many seconds
const FOLLOW = 0.22;
// a sway of its own takes over this many seconds after the last move of the pointer
const IDLE = 4;

// the clock of the page, since the displays of the two scenes start at different times
const clock = (): number => performance.now() / 1000;

export interface HeroCamera {
  readonly projection: ParallaxProjection;
  /** Moves the pose on by a frame, or to rest without motion; answers whether it is on its way to a new target. */
  follow(deltaTime: number, motion: boolean): boolean;
  /** Puts the camera of `stage` into the pose, for a canvas of this size. */
  place(stage: Stage2D, width: number, height: number): void;
}

/** @param signal takes the listeners off */
export function openHeroCamera(box: HTMLElement, signal: AbortSignal): HeroCamera {
  // the camera on the plane: x and y off the axis, dive 0 … 1
  const pose = {x: 0, y: 0, dive: 0};
  const target = {x: 0, y: 0, dive: 0};
  let lastInput = Number.NEGATIVE_INFINITY;

  const readScroll = () => {
    const rect = box.getBoundingClientRect();
    target.dive = Math.min(1, Math.max(0, -rect.top / Math.max(1, rect.height)));
  };
  readScroll();

  window.addEventListener('scroll', readScroll, {passive: true, signal});
  window.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType === 'touch') return;
      target.x = (event.clientX / window.innerWidth - 0.5) * 2 * LEAN.x;
      target.y = (0.5 - event.clientY / window.innerHeight) * 2 * LEAN.y;
      lastInput = clock();
    },
    {passive: true, signal},
  );

  return {
    projection: new ParallaxProjection('xy|bottom-left', {
      fit: 'contain',
      ...SAFE,
      distanceToProjectionPlane: DISTANCE,
      near: 50,
      far: 8000,
    }),

    follow(deltaTime, motion) {
      if (!motion) {
        Object.assign(pose, {x: 0, y: 0, dive: 0});
        return false;
      }
      const now = clock();
      if (now - lastInput > IDLE) {
        target.x = Math.sin(now * 0.45) * SWAY.x;
        target.y = Math.sin(now * 0.31 + 1) * SWAY.y;
      }
      const share = 1 - Math.exp(-deltaTime / FOLLOW);
      pose.x += (target.x - pose.x) * share;
      pose.y += (target.y - pose.y) * share;
      pose.dive += (target.dive - pose.dive) * share;
      return Math.abs(target.x - pose.x) + Math.abs(target.y - pose.y) > 6 || Math.abs(target.dive - pose.dive) > 0.002;
    },

    place(stage, width, height) {
      const camera = stage.camera;
      if (!(camera instanceof PerspectiveCamera)) return;
      camera.position.set(pose.x, pose.y, DISTANCE * (1 - DIVE * pose.dive));
      camera.lookAt(0, 0, 0);
      // the art stands on the bottom edge of the box, however tall that is: the picture is shifted, the
      // perspective stays that of the painting
      const lift = Math.round(((ART.height - stage.height) / 2) * (height / stage.height));
      const aside = width / height > ASIDE.from ? Math.round(-ASIDE.share * width) : 0;
      const view = camera.view;
      if (view?.offsetY !== lift || view.offsetX !== aside || view.fullWidth !== width || view.fullHeight !== height) {
        camera.setViewOffset(width, height, aside, lift, width, height);
      }
    },
  };
}
