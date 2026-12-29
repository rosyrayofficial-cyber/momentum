# Design rules

The look is **Daylight** (chosen by the owner on 29 December 2026): white, black text, dark orange,
with a Strava-like feel. The audience is ambitious people who want to get things done, and the app
is their productivity buddy. It replaced the pastel picture and all of its doodles.

## In use

- Colours live in [`css/tokens.css`](../css/tokens.css). Nothing else defines one.
- White everywhere. Black only while talking (with an orange circle) and on the finished-task card.
- **Dark orange is for the thing to do next**, one per screen. Everything else you can tap has a 2 px
  outline. The bottom bar is the one exception, as in the approved mockup.
- No doodles, drawings or mascots. Structure comes from stats rows, hairlines, cards and bar charts.
- **One font everywhere:** Schibsted Grotesk. Headlines and numbers are extra heavy.
- Spacing: 4, 8, 12, 16, 24, 32, 48 pixels.
- Bottom bar: **Home, Tasks, Talk, You**. Talk is a big orange circle. The bar hides on the timer,
  in a help chat, while talking and on the first visit.
- A finished task goes in the log on You with its time and steps. Nothing is posted or shared.

`tests/design.cjs` checks contrast, that values come from the token file, the one font and the
wording. It runs first in `npm test`.

## Words

Momentum is a helper. Ask what the person wants done; never suggest they are a procrastinator,
lazy, late or behind. Plain words, no exclamation marks.

## Talking and helping

- **Talk:** hands-free. It notices when you stop, answers aloud and listens again until closed. A
  button still ends your turn by hand. Without sign-in or a microphone, you type.
- **Help me with this** (Home and timer): a chat that asks one question if something is missing,
  otherwise writes the thing. Type or talk. It reads aloud only when you talked, never a draft.
  The chat is kept on the phone per task and removed when the task is done or deleted.

## Moments

- **A step done:** one clean orange ring from the timer and "Beautifully done." for a second and a
  half. It never blocks a tap.
- **A task finished:** a full screen, "You Did It.", a black card with the task, time, steps and
  done today, one button. Undo afterwards.

## Sound

Original sounds made by [`tools/sounds.py`](../tools/sounds.py). Sound effects start on, music off.
