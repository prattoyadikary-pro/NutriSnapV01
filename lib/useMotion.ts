import { FadeIn, FadeInDown, FadeOut, useReducedMotion } from 'react-native-reanimated';

import { Durations, EASE_OUT, MAX_STAGGER_ITEMS, Springs, STAGGER_MS, Timings } from '@/constants/motion';

/**
 * Animation helpers that respect the phone's "Reduce Motion" setting:
 * when it's on, things simply fade. Otherwise they fade and rise a little, never bounce.
 */
export function useMotion() {
  const reduced = useReducedMotion();
  const delayFor = (index = 0) => Math.min(index, MAX_STAGGER_ITEMS) * STAGGER_MS;

  return {
    reduced,
    springs: Springs,
    timings: Timings,
    durations: Durations,
    /** Fade and rise slightly, staggered by list position. */
    enter: (index = 0) =>
      reduced
        ? FadeIn.duration(Durations.fast).delay(delayFor(index))
        : FadeInDown.duration(Durations.normal).easing(EASE_OUT).delay(delayFor(index)),
    /** Fade in for small items (badges, chips). Same as enter, quicker. */
    pop: (index = 0) =>
      reduced
        ? FadeIn.duration(Durations.fast).delay(delayFor(index))
        : FadeIn.duration(Durations.normal).easing(EASE_OUT).delay(delayFor(index)),
    exit: FadeOut.duration(Durations.fast),
  };
}
