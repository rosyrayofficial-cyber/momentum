# Design rules

The look is **Celestial** ([the owner's words](design-direction.md)). It replaced Tide on
27 December 2026; Tide had replaced the cobalt card.

## In use

- Colours live in [`css/tokens.css`](../css/tokens.css), light and dark. Nothing else defines one.
- Serif: Cormorant Garamond for greetings, headings and numbers. Sans: Hanken Grotesk for the rest.
- Spacing: 4, 8, 12, 16, 24, 32, 48 pixels.
- Type: 14, 16, 20, 28, 34 and 48, three sizes per screen at most. Weights 400, 500 and 600.
  Line height 1.5 for text, 1.2 for headings. (The tab bar's small labels are outside the screen.)
- One champagne-filled button per screen: the thing to do next.
- Gold and taupe are for lines and fills, never for words.
- Things you can tap have an outline in the darker gold. Cards have a thin pale-gold edge.
- One soft shadow. Gradients only as masks that melt a painting into the page.
- One painting per screen at most. It never sits behind small text at full strength.
- Dark theme: warm charcoal, and the paintings turn into faint moonlight.

`tests/design.cjs` checks contrast, that every value in `app.css` comes from the token file, and the
wording. It runs first in `npm test`.

## The paintings

Seven pictures in `public/images/`, drawn by code (`node tools/paint.cjs`). See
[artwork.md](artwork.md) for how to swap in other pictures. The app icons come from
`node tools/icons.cjs`.
