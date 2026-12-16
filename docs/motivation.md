# Healthy motivation

Streaks, a balance score, XP and levels, achievements and a weekly recap. The design rules:

- **Show up, don't restrict.** Streaks count days with anything logged (a meal or a glass of water), not days "on target".
- **Never reward eating less.** Calories aren't part of the balance score, XP or any badge. Protein and fibre goals count when *reached*. Tests check that changing calories never changes the score or XP.
- **No shame, no red.** Above-target calories show in warm amber. Locked badges are soft grey. Missing days are never called failures. `lib/__tests__/kindWording.test.ts` blocks words like *failed*, *guilt*, *lazy*, *break your streak* in English and Bangla.
- **Rest days.** Each Monday–Sunday week has one free rest day. A missed day is covered if a logged day comes before it; two missed days in a row (or two in a week) end the run. Today never counts as missed.

| What | How it's worked out (`lib/motivation.ts`) |
| --- | --- |
| Balance score (0–100) | Protein 30 + fibre 25 + water 25 + variety 20 (6 different foods), each capped at its goal. No score until something is logged. |
| XP | +20 for a day with anything logged, +10 per meal (max 5), +2 per glass up to the water goal, +15 per meal logged from a plan (max 5), +50 per badge. |
| Levels | XP needed: 0, 100, 250, 450, 700, 1000, … (`25·(n−1)·(n+2)`). |
| Badges | first log, first scan, 3/7/30-day streaks, protein goal ×5, fibre goal ×5, 30 glasses, water goal ×7, 25 different foods, score 80+, first plan, 3 plan meals in a day, level 5. |
| Weekly recap | Days logged, meals, glasses, protein-goal days, average balance, XP, plus one kind headline. Shared as a PNG (`react-native-view-shot` + `expo-sharing`). |

**Data.** `motivation_stats(p_from)` returns per-day totals (security invoker, so only your own rows). Unlocked badges are kept in `user_achievements` (and on the phone as a backup), so each one is celebrated once. If the migration hasn't run yet, the app uses the meals on the phone (last 30 days) and keeps badges on the phone.

**Celebrations.** `CelebrationHost` shows one badge or level-up at a time, or several together, with a spring pop, a success haptic, a screen-reader announcement and confetti. With Reduce Motion on, there's no confetti and no pop.
