/**
 * Shared animation settings, so every animation in the app feels the same.
 * Always go through these (or useMotion) instead of inventing timings in a screen.
 */
import { Easing, type WithSpringConfig, type WithTimingConfig } from 'react-native-reanimated';

export const Durations = {
  instant: 100,
  fast: 180,
  normal: 280,
  slow: 450,
  /** Rings, charts and counters filling up. */
  fill: 900,
} as const;

export const Springs = {
  /** Buttons and small UI: quick, no wobble. */
  snappy: { damping: 20, stiffness: 320, mass: 0.6 } satisfies WithSpringConfig,
  /** Cards, sheets, progress bars. */
  gentle: { damping: 18, stiffness: 160, mass: 0.9 } satisfies WithSpringConfig,
  /** Celebrations and icon bounces: a little overshoot. */
  bouncy: { damping: 10, stiffness: 220, mass: 0.7 } satisfies WithSpringConfig,
} as const;

export const Timings = {
  fade: { duration: Durations.normal, easing: Easing.out(Easing.quad) } satisfies WithTimingConfig,
  fill: { duration: Durations.fill, easing: Easing.out(Easing.cubic) } satisfies WithTimingConfig,
} as const;

/** Delay between items when a list animates in. */
export const STAGGER_MS = 60;
/** Don't stagger beyond this many items (later ones appear together). */
export const MAX_STAGGER_ITEMS = 8;
/** How far pressed items shrink. */
export const PRESS_SCALE = 0.97;
