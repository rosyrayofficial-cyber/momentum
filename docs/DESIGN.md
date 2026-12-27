# Design rules

The look is **Celestial** ([the owner's words](design-direction.md)). It replaced Tide on
27 December 2026; Tide had replaced the cobalt card.

## In use

- Colours live in [`css/tokens.css`](../css/tokens.css), light and dark. Nothing else defines one.
- Serif: Cormorant Garamond for greetings, headings and step numbers. Sans: Hanken Grotesk for the rest,
  including the timer. All figures are lining, so 1 and 0 never look like letters.
- Spacing: 4, 8, 12, 16, 24, 32, 48 pixels.
- Type: 14, 16, 20, 28, 34 and 48, three sizes per screen at most. Weights 400, 500 and 600.
  Line height 1.5 for text, 1.2 for headings. (The tab bar's small labels are outside the screen.)
- One champagne-filled button per screen: the thing to do next.
- Gold and taupe are for lines and fills, never for words.
- Things you can tap have an outline (`--line`). Fields and the current item use the darker gold
  (`--edge-gold`), the current one 2 px thick. Cards have a thin pale-gold edge.
- Lists show at most two buttons per item; the rest sit behind "More".
- One soft shadow. Gradients only as masks that melt a painting into the page.
- One painting per screen at most. It never sits behind small text at full strength. On Focus it
  takes the room left between the words and the buttons, and disappears when there is none.
- Dark theme: warm charcoal, and each painting has its own night version (moon, stars, lit windows).

`tests/design.cjs` checks contrast, that every value in `app.css` comes from the token file, and the
wording. It runs first in `npm test`.

## The paintings

Seven pictures in `public/images/`, four with a night version, drawn by code (`node tools/paint.cjs`). See
[artwork.md](artwork.md) for how to swap in other pictures. The app icons come from
`node tools/icons.cjs`.
