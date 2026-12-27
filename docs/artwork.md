# Artwork

**Everything in `public/images/` is drawn by our own code (`tools/art.py` and `tools/paint.cjs`),
not made by an AI image generator.** The sounds are made by code too (`tools/sounds.py`).

| File | What it is | Size |
| --- | --- | --- |
| `summit-peak.webp` | The mountain with its stairway and temple | 900×1200, transparent |
| `summit-far.webp` | Distant peaks and floating islands | 720×960, transparent |
| `summit-halo.webp` | The sun's halo behind the temple | 720×960, transparent |
| `summit-light.webp` | Warm light that appears as you climb | 720×960, transparent |
| `summit-cloud.webp` | One cloud bank, used left and right and moving | 720×288, transparent |
| `summit-birds.webp` | Cranes | 720×512, transparent |
| `lotus.webp` | A lotus on a cloud (Focus tab, empty screens) | 600×420, transparent |
| `bridge.webp` | Bridge and pagoda at the foot of Insights | 780×364, transparent |
| `sky.webp` | The top of Tasks and Insights | 780×451, transparent |
| `cloud-texture.webp` | Very faint clouds behind the Focus tab and Profile | 480×480, tileable |
| `flowing-cloud.png` | A gold cloud line on the coach button | 720×240, transparent |

## Replacing them with generated art

Make the pictures in any image tool that lets you use them in a public app, attach them to the chat,
and they get cropped, shrunk and put in under the same names.

Start every prompt with this, so the set looks like one hand painted it:

> Delicate traditional Chinese landscape painting on silk, very high key: almost entirely warm
> ivory and light beige, champagne gold highlights, pale taupe ink washes. Soft atmospheric light.
> Ethereal, peaceful, luxurious, finely detailed. No text, no calligraphy, no seals, no watermark,
> no border, no saturated colours, no dark areas, plain pure white background.

One thing to know: the ribbon and its way points follow the path in `js/route.js`, drawn to match
the stairway on `summit-peak`. A new mountain picture needs that path redrawn to fit it.
