# Artwork

Seven pictures live in `public/images/`, four of them also in a night version for the dark theme. **The ones there now are drawn by our own code
(`tools/paint.cjs`), not made by an AI image generator.** They hold the places, so the app
works and looks complete.

## Replacing them with generated art

Make them in any image tool, attach them to the chat, and they get cropped, shrunk and put in
under the same file names. Nothing else in the app has to change.

Start every prompt with this, so the set looks like one hand painted it:

> Delicate traditional Chinese landscape painting on silk, very high key: almost entirely white
> and very light beige, champagne gold highlights, pale taupe ink washes, a hint of muted sage.
> Soft atmospheric light. Ethereal, peaceful, luxurious, finely detailed. No text, no
> calligraphy, no seals, no watermark, no border, no saturated colours, no dark areas.

| File | Shape | Then add |
| --- | --- | --- |
| `celestial-panorama.webp` | wide, 3:2 | Tall misty peaks, floating islands carrying small temple pavilions, a soft white sea of clouds, warm sunlight from the upper right. Empty mist along the bottom third. |
| `cloud-texture.webp` | square | A seamless, tileable background of soft white clouds. Extremely faint, no horizon, no objects. |
| `pagoda-mist.webp` | wide, 2:1 | One many-storeyed pagoda on a floating peak, right of centre, small islands left, mist along the bottom, on a transparent (or plain white) background. |
| `lotus.png` | square | One lotus flower with two leaves, on a plain pure white background, nothing else. |
| `sunrise.webp` | wide, 3:2 | A pale golden sun rising behind layered distant mountains. |
| `flowing-cloud.png` | wide, 3:1 | One stylised auspicious cloud in fine champagne gold line, on a plain pure white background. |
| `onboarding.webp` | tall, 4:5 | A peaceful heavenly mountain landscape: a stone path climbing into clouds toward a small temple. Calm sky in the top third. |

For the two PNGs and `pagoda-mist`, ask for a plain white background. The white is removed here.

**Night versions** (`celestial-panorama-night`, `onboarding-night`, `sunrise-night`,
`pagoda-mist-night`): the same picture by moonlight. Replace the opening words about light and white
with: *night, warm charcoal sky (#262420), soft moonlight, faint stars, pale gold lamps in the temple
windows*.
