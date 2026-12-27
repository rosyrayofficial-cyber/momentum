# Momentum

A phone-first web app for people who can't get started. One rule: at every moment the user sees
one next step, small and physical, reachable with one thumb.

The brief is `docs/BRIEF.md`, the add-on is `docs/ADD-ON.md` and wins over the brief. The owner's
feedback below wins over both. Choices already approved are at the end of `docs/plan.md`.
Stop after each part of the add-on so the owner can try it on a phone.

## Owner's feedback from testing on a phone (overrides the original brief)

- Everything you can tap has a visible outline. Items and sections are clearly separated.
  Don't rely on space alone, even though the brief asked for no borders.
- Label things in plain words ("Task", "Next step") and say what a button does. No "Park" wording.
- "Bare bones" was a complaint. New screens need visible structure.

## Owner's later choices

- Look: "Celestial" (`docs/design-direction.md`, rules in `docs/DESIGN.md`), newer than the brief and
  add-on on looks and features. The owner wants a wow effect.
- The step chain ("Done, next step") was approved as an addition to the brief.
- The reward system (`docs/reward-system.md`): a mountain that fills as steps are done, a small
  moment per step, a celebration per task, and sounds. It wins over the add-on's "no ceremonies".
- One look only. No dark theme.
- Bugs and flaws found by review are parked in `docs/backlog.md` until the owner asks.

## Working here

- Commit straight to `main`.
- Raise `VERSION` in `sw.js` whenever an app file changes, and list new files there.
- `npm test`, and `npm run test:sync` (needs Postgres and PostgREST).
- Never say a test passed on a real phone unless the owner ran it.
