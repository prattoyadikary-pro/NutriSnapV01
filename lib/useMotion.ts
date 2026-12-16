import { FadeIn, FadeInDown, FadeOut, useReducedMotion, ZoomIn } from 'react-native-reanimated';

import { Durations, MAX_STAGGER_ITEMS, Springs, STAGGER_MS, Timings } from '@/constants/motion';

/**
 * Animation helpers that respect the phone's "Reduce Motion" setting:
 * when it's on, things fade instead of sliding, popping or bouncing.
 */
export function useMotion() {
  const reduced = useReducedMotion();
  const delayFor = (index = 0) => Math.min(index, MAX_STAGGER_ITEMS) * STAGGER_MS;

  return {
    reduced,
    springs: Springs,
    timings: Timings,
    durations: Durations,
    /** Fade and slide up, staggered by list position. */
    enter: (index = 0) =>
      reduced
        ? FadeIn.duration(Durations.fast).delay(delayFor(index))
        : FadeInDown.delay(delayFor(index)).springify().damping(Springs.gentle.damping).stiffness(Springs.gentle.stiffness),
    /** Pop in (scale), staggered. */
    pop: (index = 0) =>
      reduced
        ? FadeIn.duration(Durations.fast).delay(delayFor(index))
        : ZoomIn.delay(delayFor(index)).springify().damping(Springs.bouncy.damping).stiffness(Springs.bouncy.stiffness),
    exit: FadeOut.duration(Durations.fast),
  };
}
