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
  /** Buttons and small UI: quick, settles without overshoot. */
  snappy: { damping: 28, stiffness: 320, mass: 0.6, overshootClamping: true } satisfies WithSpringConfig,
  /** Cards, sheets, progress bars: smooth, no wobble. */
  gentle: { damping: 24, stiffness: 160, mass: 0.9, overshootClamping: true } satisfies WithSpringConfig,
  /** Small emphasis (selection, celebration): a touch firmer, still no bounce. */
  bouncy: { damping: 25, stiffness: 220, mass: 0.7, overshootClamping: true } satisfies WithSpringConfig,
} as const;

/** Ease-out curve for things appearing: fast start, soft landing, no overshoot. */
export const EASE_OUT = Easing.out(Easing.cubic);
/** Ease-in-out for things moving or resizing in place. */
export const EASE_IN_OUT = Easing.inOut(Easing.cubic);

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
