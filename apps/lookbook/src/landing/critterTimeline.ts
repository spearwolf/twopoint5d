import {animationFrameAt, type FrameBasedAnimationInfo} from '@spearwolf/twopoint5d';

// wobble this many times, then blink once
const WOBBLES = 5;

/**
 * The frame of a critter that stands and plays, `seconds` in: with motion it wobbles five times and
 * then blinks — the blink tag without its long open frame, the rest pose —; without, it only
 * blinks. `framesOf` answers the frames of a tag in the form the scene draws them with: indices of
 * the sheet for a stage art, atlas frames for sprites.
 */
export function critterTimeline<F>(
  wobble: FrameBasedAnimationInfo,
  blink: FrameBasedAnimationInfo,
  framesOf: (tag: FrameBasedAnimationInfo) => readonly F[],
): (seconds: number, motion: boolean) => F {
  const wobbleFrames = framesOf(wobble);
  const blinkFrames = framesOf(blink);
  const rest = blink.durations?.[0] ?? blink.duration / blink.frameCount;
  const wobbling = WOBBLES * wobble.duration;
  const cycle = wobbling + blink.duration - rest;
  return (seconds, motion) => {
    if (!motion) return blinkFrames[animationFrameAt(blink, seconds)]!;
    const t = seconds - cycle * Math.floor(seconds / cycle);
    return t < wobbling ? wobbleFrames[animationFrameAt(wobble, t)]! : blinkFrames[animationFrameAt(blink, rest + t - wobbling)]!;
  };
}
