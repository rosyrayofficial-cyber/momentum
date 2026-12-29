# Momentum

A phone-first web app for people who can't get started. One rule: at every moment the user sees
one next step, small and physical, reachable with one thumb.

## The goal (owner, 29 December 2026): every change must serve it

An AI assistant just for getting things done, as effectively as possible: it uses every tool it has to
get the person's task finished. Marketed on X. Sold as a monthly subscription. No free tier and no free trial: people pay before they
use it (the owner pointed to the Socialite app as the kind of thing they mean).

Before building anything, ask: does it help someone finish a task, or help them pay for and keep
using that? If neither, don't build it. This wins over everything below where they clash.

**Ask the owner before every design or product choice.** Offer options and wait for the answer.

The brief is `docs/BRIEF.md`, the add-on is `docs/ADD-ON.md` and wins over the brief. The owner's
feedback below wins over both. Choices already approved are at the end of `docs/plan.md`.
Stop after each part of the add-on so the owner can try it on a phone.

## Owner's feedback from testing on a phone (overrides the original brief)

- Everything you can tap has a visible outline. Items and sections are clearly separated.
  Don't rely on space alone, even though the brief asked for no borders.
- Label things in plain words ("Task", "Next step") and say what a button does. No "Park" wording.
- "Bare bones" was a complaint. New screens need visible structure.

## Owner's later choices

- **Look** (28 December 2026, replaces "Celestial"): follow the owner's picture, "make it just like
  that": flat pastels, huge headlines, black doodles and pills, one clean font. Rules in
  `docs/DESIGN.md`.
- **Helper, not judge.** Never make anyone feel like a procrastinator. Simple and clear.
- **Declutter:** one thing on the first screen. Tabs are Home, Tasks, Profile. No date, no Focus tab,
  no coach, plan, streak, badges or "how did it go?" questions. They are in git history.
- **Talking:** say your tasks to a calm voice that makes the list (needs sign-in for the AI voice).
- **First visit:** a short onboarding with one real task.
- The step chain ("Done, next step") was approved, with a small moment per step, a celebration per
  task and sounds (`docs/reward-system.md`; its mountain art went with "Celestial").
- One look only. No dark theme.
- With every change, give the owner the app link: <https://rosyrayofficial-cyber.github.io/momentum/>.
- Bugs and flaws found by review are parked in `docs/backlog.md` until the owner asks.

## Working here

- Commit straight to `main`.
- Whenever an app file changes: `python3 tools/version.py N` (the next number), and list new files in
  `sw.js`. It numbers every code and style address; without that an iPhone can show an empty page.
- `npm test`, `npm run test:sync` (needs Postgres and PostgREST), and `npm run test:safari` before
  publishing (needs `webkit2gtk-driver` and `xvfb`): updating is only safe if this passes.
- Never say a test passed on a real phone unless the owner ran it.
