# Momentum

A phone-first web app for people who can't get started. One rule: at every moment the user sees
one next step, small and physical, reachable with one thumb.

## Owner's feedback from testing on a phone (overrides the original brief)

- Everything you can tap has a visible outline. Items and sections are clearly separated.
  Don't rely on space alone, even though the brief asked for no borders.
- Label things in plain words ("Task", "Next step") and say what a button does. No "Park" wording.
- "Bare bones" was a complaint. New screens need visible structure.

## Working here

- Commit straight to `main`.
- Raise `VERSION` in `sw.js` whenever an app file changes, and list new files there.
- `npm test`, and `npm run test:sync` (needs Postgres and PostgREST).
- Never say a test passed on a real phone unless the owner ran it.
