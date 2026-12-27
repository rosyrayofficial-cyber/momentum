# Design plan and values

The add-on asks for two or three directions before any styling, then one choice.

## Three directions

The nine numbers are neutral steps from the card's surface (1) to the ink (9), written as
`lightness chroma` in OKLCH at one hue.

**A. Cobalt card** (hue 255, chosen). Cool grey-blue paper, one cobalt accent.

| Step | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | Accent |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Light | .985 .004 | .945 .010 | .905 .014 | .845 .018 | .720 .022 | .560 .028 | .470 .028 | .350 .026 | .250 .022 | .510 .170 |
| Dark | .320 .018 | .265 .018 | .370 .020 | .450 .022 | .540 .022 | .680 .022 | .790 .016 | .870 .012 | .945 .008 | .760 .115 |

**B. Pine** (hue 165). Faintly green paper, a deep pine accent. Calmer, but Start stands out less.

| Step | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | Accent |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Light | .984 .004 | .943 .009 | .902 .012 | .842 .016 | .718 .020 | .555 .026 | .465 .026 | .345 .024 | .248 .020 | .480 .095 |
| Dark | .318 .016 | .263 .016 | .368 .018 | .448 .020 | .538 .020 | .678 .020 | .788 .014 | .868 .010 | .944 .007 | .760 .100 |

**C. Ember** (hue 50). Warm paper and the orange of the first version. Close to "cream with
terracotta", which the add-on rules out.

| Step | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | Accent |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Light | .985 .004 | .945 .008 | .905 .012 | .845 .016 | .720 .020 | .560 .024 | .470 .024 | .350 .022 | .250 .018 | .600 .160 |
| Dark | .320 .012 | .265 .012 | .370 .014 | .450 .016 | .540 .016 | .680 .016 | .790 .012 | .870 .010 | .945 .006 | .760 .140 |

## The choice

Cobalt keeps the cool grey-blue you've been testing with, so the neutrals can lean toward the
accent without drifting into cream and terracotta. One saturated blue on a quiet screen makes
Start the thing your eye goes to first.

The values live in [`css/tokens.css`](../css/tokens.css). To try another direction, only that
file changes (the check then names the two or three colours copied elsewhere).

## Now

```
+------------------------------------+
| Sunday 27 December          16 bold|
| Saved on this phone         16     |
| +------------------------------\   |
| |                               \  |
| | Task                        16 | |
| | Write the biology report    20 | |  serif
| | ------------------------------ | |  hairline
| | Next step                   16 | |
| | Open the document           28 | |  biggest thing on screen
| | and type the title.            | |
| | About 3 min                 16 | |
| |                                | |
| | [          Start           ]   | |  accent, bottom 40%
| | [  I'm frozen ] [ Not this one]| |  outlined, quiet
| +--------------------------------+ |
|------------------------------------|
| [ Now ]     [ Tasks ]   [Settings] |
+------------------------------------+
```

## Rules in use

- Spacing: 4, 8, 12, 16, 24, 32, 48 pixels.
- Type: 14, 16, 20, 28, 34, three sizes per screen at most. Serif for task titles, a plain
  grotesque for the rest. Weights 400 and 600. Line height 1.5 for text, 1.2 for headings.
- The accent is only on Start and the timer ring.
- No shadows or gradients. Surfaces have a hairline; things you can tap have a 2 pixel outline.
- Square card and sheets, 12 pixel buttons. The card keeps its one cut corner.
- Text grows with the phone's text size. The header and bottom bar stop early.

`tests/design.cjs` checks contrast, that every value in `app.css` comes from the token file, where
the accent appears, and the wording. It runs first in `npm test` and fails it on any breach.
