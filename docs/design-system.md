# NutriSnap design system and motion

## Where things live

| What | File |
| --- | --- |
| Colours (light + dark), gradients, spacing, radius, shadows, fonts, type scale | `constants/theme.ts` |
| Animation timings and springs | `constants/motion.ts` |
| Theme hook (`colors`, `gradients`, `spacing`, `radius`, `shadow()`) | `lib/useTheme.ts` |
| Motion hook (respects Reduce Motion) | `lib/useMotion.ts` |
| Reusable animated parts | `components/ui/` |
| Lottie illustrations (generated) | `assets/lottie/*.json`, built by `scripts/build-lottie.mjs` |

`constants/Colors.ts` and `constants/Layout.ts` only re-export from `theme.ts` so older imports keep working.

### Colours

- Fresh green primary (`#15803D` light / `#4ADE80` dark), warm orange accent for streaks and highlights.
- Every text colour passes WCAG AA (4.5:1), and chart and icon colours pass 3:1. `lib/__tests__/contrast.test.ts` checks this, so a palette change that hurts readability fails `npm test`.
- Gradients are decorative: never put small text on their light ends.

### Font

Nunito (rounded) is loaded in `app/_layout.tsx` with `@expo-google-fonts/nunito`. Custom fonts ignore `fontWeight` on Android, so each weight is its own family (`Fonts.regular`, `Fonts.bold` …). Nunito has no Bengali letters, so `ThemedText` and `AnimatedNumber` switch to the system font when the app is in Bangla. If the font fails to load, the app starts with the system font.

## Motion rules

1. Use the shared settings: `Springs.snappy` (buttons), `Springs.gentle` (cards, bars, rings), `Springs.bouncy` (celebrations), `Durations.*`, `STAGGER_MS`.
2. Animate on the UI thread: Reanimated shared values and Skia, never `setState` per frame.
3. Prefer `transform` and `opacity`. Width is animated only on small single views (progress bars).
4. **Reduce Motion** (iOS: Settings > Accessibility > Motion; Android: Remove animations): `useMotion().reduced` is true. Slides, pops and bounces become short fades, loops stop (Lottie shows a still frame), and the scanning line becomes a soft pulse.
5. Nothing loops forever unless it's on screen for a reason: the water wave settles about 2.5 s after a change, and the streak flame only flickers while a streak is alive.

## Components (`components/ui/`)

| Component | What it does |
| --- | --- |
| `AnimatedPressable` | Shrinks slightly with a spring, light haptic on press. Also exports `haptic()` (never throws). |
| `AnimatedCard` (used by `Card`) | Fades and slides in, staggered by `index`. `entrance="pop"` for scale-in; `tone="glass"` for frosted (real blur on iOS, translucent fill on Android). |
| `AnimatedNumber` | Counts to a value on the UI thread (no re-renders). |
| `SkeletonLoader` / `Bone` | Pulsing placeholders while loading. |
| `Toast` (`useToast().show(msg)`) | Short message at the top with a haptic; announced to screen readers. |
| `AnimatedTabBar` | Floating tab bar with a sliding highlight and icon bounce. Tab screens leave `TAB_BAR_SPACE` at the bottom. |
| `Illustration` | Plays a Lottie from `assets/lottie/`. Decorative (hidden from screen readers). |
| `RefreshIndicator` | The leaf in custom pull-to-refresh (`<Screen onRefresh>`). |

## Lottie illustrations

`node scripts/build-lottie.mjs` writes 14 small animations (2–7 KB each): one per onboarding question, plus `empty`, `success` and `loading`. They are original placeholders built from simple shapes. To use designer-made ones, save a Lottie JSON with the same file name in `assets/lottie/` (keep it under about 50 KB and avoid embedded images for speed).

## Shared element transition (meal thumbnail → meal screen)

The Today thumbnail and the photo on `app/meal/[id].tsx` share a `sharedTransitionTag` (`mealPhotoTag(id)`). In Reanimated 4 this feature is **experimental and off by default** (static feature flag `ENABLE_SHARED_ELEMENT_TRANSITIONS`). Expo Go can't change it, so in Expo Go and normal builds the photo **zooms in** instead.

To try the real transition in a development build, add this to `package.json`, then rebuild (`eas build --profile development`):

```json
"reanimated": { "staticFeatureFlags": { "ENABLE_SHARED_ELEMENT_TRANSITIONS": true } }
```

Test it on both platforms before shipping it: it's experimental and works only with the native stack.

## Performance checklist for a low-end Android phone

Test with a **release-like build** (the preview APK from `eas build --profile preview`), not Expo Go in dev mode. Dev mode is much slower and doesn't reflect real performance.

1. **Turn on the frame meter:** Settings > Developer options > *Profile HWUI rendering* > *On screen as bars*. Bars above the green line are frames slower than 16 ms (below 60 fps).
2. **Check these, one at a time:**
   - **Today:** pull to refresh; add a meal and watch the ring sweep and the bars fill; tap +1 glass a few times quickly (wave); swipe a meal to delete; scroll the whole screen fast.
   - **Onboarding:** step forward and back quickly through all 11 questions (slide + Lottie). Watch the targets count up.
   - **Scan:** analyse a photo (scanning line); drag a portion slider fast (ticks should feel even, not buzz).
   - **Plan:** fling the day cards left and right; swap a meal (flip).
   - **Progress:** open the tab (charts draw); switch 1M / 3M / All.
   - **Tab bar:** switch tabs quickly.
3. **If something drops frames:**
   - Lottie: switch `renderMode` in `Illustration.tsx` to `"SOFTWARE"` on that phone, or shrink the size.
   - Skia ring glow: remove the `BlurMask` layer in `CalorieRing.tsx` (the blur is the costliest part).
   - Long meal lists: pass `animate={false}` to cards after the first 8.
   - Charts with "All" range: data points are already hidden above 40 entries; lower that number if needed.
4. **Check with Remove animations on** (Developer options > *Remove animations*, or Accessibility): everything should still work, with fades instead of movement.
5. **Check the font:** text should be Nunito (rounded) in English and the system font in Bangla, with nothing cut off at the largest system font size.
6. **Battery and heat:** leave Today open for 5 minutes. Nothing should keep animating (the wave settles, the tab bar is still), so the phone shouldn't warm up.
7. **Memory:** open and close the meal screen 20 times. The app shouldn't slow down (photos are cached by `expo-image`).
