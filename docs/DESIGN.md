# Design rules

The look is **Daylight** (29 December 2026): near-black and dark orange, for ambitious people who
want to get things done. Since 31 December 2026 it is laid out the way Revolut does it: a light grey
page, white cards, thin grey outlines, round buttons, one very large thing at the top.

## In use

- Colours live in [`css/tokens.css`](../css/tokens.css). Nothing else defines one.
- Light grey page, white cards and sheets. Black only while talking and on the finished-task card.
- **Dark orange is for the thing to do next.** On Home that is the round **Done** button and the
  microphone. Everything else you can tap has a thin grey outline (#8A8A93). Cards you can't tap
  have a lighter hairline. The bottom bar is the one exception, as in the approved mockup.
- **Home**, top to bottom: Atlas and Your week; a short black line; one card for the next step (the
  biggest words on the screen, the task and step number, one piece of bar per step with Make it
  smaller beside it, and four round actions: Done, Help me, 5 min, Not now); Today (two rows, three
  on tall phones); days in a row; Tell Atlas. **All of it fits an iPhone 17e without scrolling** (a test checks this); the Undo bar
  takes the place of the days-in-a-row card while it shows.
- No doodles, drawings, mascots, adverts or badges.
- **One font everywhere:** Schibsted Grotesk. Headlines and numbers are extra heavy.
- Spacing: 4, 8, 12, 16, 24, 32, 48 pixels. Corners: 20 on cards, fully round on buttons.
- Bottom bar: **Home, Tasks, You**. It hides on the timer, in a help chat, while talking, on Your
  week and on the first visit.
- A finished task is kept under Your week with its time, steps and last draft. Nothing is posted
  or shared.

## Days in a row

A day counts after one done step, a finished task or a five-minute timer. It ends at 03:00. Two
rest days a week (Monday to Sunday) are forgiven. A longer gap starts again without a word. Nothing
ever says a day was missed; the card shows from two days and can be switched off under You.

`tests/design.cjs` checks contrast, that values come from the token file, the one font and the
wording. It runs first in `npm test`.

## Words

Atlas is a helper. Ask what the person wants done; never suggest they are a procrastinator,
lazy, late or behind. Plain words, no exclamation marks.

## Talking and helping

- **Talk:** hands-free. It notices when you stop, answers aloud and listens again until closed. A
  button still ends your turn by hand. Without sign-in or a microphone, you type.
- **Help me with this** (Home and timer): a chat that asks one question if something is missing,
  otherwise writes the thing. Type or talk. It reads aloud only when you talked, never a draft.
  The chat is kept on the phone per task and removed when the task is done or deleted.

## Moments

- **A step done:** one clean orange ring from the Done button or the timer, and the next step
  slides in. It never blocks a tap, and Undo is offered.
- **A task finished:** a full screen with a black card: the task, time, steps and done today, one
  button. Undo afterwards.

## Sound

Original sounds made by [`tools/sounds.py`](../tools/sounds.py). Sound effects start on, music off.
- **Tasks:** one outlined card per task, its tick circle inside. The task pop-up has no Save
  button: changes are kept when it closes.
