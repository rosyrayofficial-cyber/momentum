# Design rules

The look follows the owner's picture of three onboarding screens (28 December 2026): flat pastel
pages, huge two-line headlines, hand-drawn black doodles, black pill buttons. It replaced
"Celestial".

## In use

- Colours live in [`css/tokens.css`](../css/tokens.css). Nothing else defines one.
- One look only, no dark theme. Peach is Home, lime is the timer and Tasks, pink is Profile and
  talking. The phone's own bars take the same colour.
- **One font everywhere:** Schibsted Grotesk (weights 400, 500, 650).
- One black pill per screen: the thing to do next. Everything else you can tap has a 2 px black
  outline. Cards are white with the same outline.
- Spacing: 4, 8, 12, 16, 24, 32, 48 pixels.
- Three tabs: **Home, Tasks, Profile**. They hide on the timer, while talking and on the first visit.
- Nothing is painted behind words at the top of a screen, and nothing scrolls under the clock.
- Doodles are inline SVG in `index.html` (classes only, so they follow the tokens).

`tests/design.cjs` checks contrast, that values come from the token file, the one font and the
wording. It runs first in `npm test`.

## Words

Momentum is a helper. Ask what the person wants done; never suggest they are a procrastinator,
lazy, late or behind. Plain words, no exclamation marks.

## Moments

- **A step done:** a hand-drawn burst and "Beautifully done." for a second and a half. It never
  blocks a tap.
- **A task finished:** a full screen, "You Did It.", the task's name, one button. Undo afterwards.

## Sound

Original sounds made by [`tools/sounds.py`](../tools/sounds.py). Sound effects start on, music off.
