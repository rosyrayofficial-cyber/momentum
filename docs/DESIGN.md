# Design rules

The look is **Celestial** ([the owner's words](design-direction.md) and their
[reward system request](reward-system.md)). It replaced Tide on 27 December 2026; Tide had replaced
the cobalt card.

## In use

- Colours live in [`css/tokens.css`](../css/tokens.css). Nothing else defines one.
- One look only: warm ivory and champagne gold. No dark theme (the owner chose this); a phone in
  dark mode gets the same light app.
- Serif: Cormorant Garamond for greetings, headings and the celebration lines, in a warm brown
  (`--title`). Sans: Hanken Grotesk for the rest, including the timer. Lining figures.
- Spacing: 4, 8, 12, 16, 24, 32, 48 pixels.
- Type: 14, 16, 20, 28, 34 and 48, three sizes per screen at most. Weights 400, 500 and 600.
  Line height 1.5 for text, 1.2 for headings. (The tab bar's small labels are outside the screen.)
- One champagne-filled pill per screen: the thing to do next. Other buttons are outlined pills.
- Gold and taupe are for lines and fills, never for words.
- Things you can tap have an outline (`--line`). Fields and the current item use the darker gold
  (`--edge-gold`), the current one 2 px thick. Cards have a thin pale edge.
- Lists show at most two buttons per item; the rest sit behind "More".
- One soft shadow. Gradients are defined only in `tokens.css`: the button fill, the glows and the
  masks that melt a painting into the page.
- Text never sits on a painting at full strength.

`tests/design.cjs` checks contrast, that every value in `app.css` comes from the token file, and the
wording. It runs first in `npm test`.

## The mountain (the signature)

- Layers: distant peaks, a sun halo, the peak with its stairway and temple, warm light, clouds and
  birds, with an SVG ribbon on top that follows the path in [`js/route.js`](../js/route.js).
- The ribbon's length is the share of steps done: 2 of 5 is 40%. It is read from the task's own
  steps, never made up. The light gets warmer as it climbs.
- It is on Home (behind the greeting), on a task's steps, small on Focus when there is room, and
  full screen when a task is finished.
- The peak loads first; the distance, light and clouds fade in after it.

## Moments

- **A step done** (about 1.6 seconds): the finished text lifts away, a gold ring closes, sparks, a
  chime, "Beautifully done." and the count. It never blocks the buttons.
- **A task finished:** full screen, the light dims, the ribbon runs to the summit, the clouds part,
  the temple lights up, a longer chime, "You made it." / "Every small step brought you here." and
  **Continue**. Tapping the picture skips to the end.
- The add-on's "no ceremonies" rule is overridden by the owner's request. **Profile →
  Celebrations** turns both moments off.
- **Reduce motion** (in Profile, or the phone's own setting) holds everything still.
- Apart from these, only slow ambient movement: drifting clouds, gliding birds, rising motes.

## Sound

- Six original sounds made by [`tools/sounds.py`](../tools/sounds.py): chimes, glass bells, a
  singing bowl, a soft flute and wind.
- **Sound effects** are on and **Background music** is off at first. Volume is in Profile.
- The app asks iOS to treat its sounds as ambient, so the silent switch should mute them (not yet
  checked on a real phone).

## The paintings

Drawn by code: `tools/art.py` (mountain layers, lotus, bridge, sky, app icons) and
`tools/paint.cjs` (the faint cloud texture and the small cloud line). See [artwork.md](artwork.md)
for how to swap in other pictures.
