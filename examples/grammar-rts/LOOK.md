# Gablecrown: the look

The one place that says how the game looks. The picked scene is the *look lab*: one cottage in a fenced garden, a paved lane
before it, a stream along the near edge, a few people. Palash approved its direction on 2026-12-27, with less blur than it
first had: the detail is the point. Everything new is matched to it.

See it: `looklab/index.html` (a switch and a strength for each ingredient), `looklab/index.html?step=0` (as it was before).

## In a sentence
A small painted world in bright daylight: clean, vibrant colours, shade that is violet-blue and never brown or grey, pale
surfaces that are nearly white, rich detail in shapes and planting instead of in photographs.

## The seven ingredients (`looklab/script.ts`, all on)
1. **Violet-blue shade.** Only what the sun does not reach turns: a sunlit white stays white.
2. **White, glowing pale surfaces.** A nearly white sun, a tone curve that keeps colours pure, a soft glow.
3. **Emerald greens.** Blue-green in the shade, a little yellow in the sun.
4. **Painted, simple surfaces.** One clean colour with soft patches; a texture's lights and darks as four painted tones. Thatch is strokes and courses.
5. **Pure accents.** A few small things in a full colour: a door, a flag, flowers, berries, clothes.
6. **Miniature blur.** Light, and only outside the subject.
7. **Dense planting.** Bushes in three kinds, tufts, blossoms, pots.

## Light and camera (`review/look.ts`, items *Sun light*, *Sky light*, *Camera view*)
| | |
|---|---|
| sun | `#fff3e2`, strength 5, 42° high, soft shadows |
| sky | `#b4c0ff` from above, `#a89cd8` from the ground, strength 1.35 |
| surroundings' light | 0.12 |
| tone | exposure 1.08, saturation 0.95, contrast 1.04, from ACES to a neutral curve |
| glow | 0.22 over 0.92 |
| shade in corners | 0.3 within 1.1 m |
| camera | a long lens (20°) from 38° above |

## Colours (`items/items.json` holds them; change them there)
- greens: deep `#508a48`, sunny `#89a252`, in the shade `#227c63`; leaves `#3f7a3a`
- house: plaster `#f3e6cc`, timber `#ae8062`, thatch `#d3ad72`, slate `#7d84a0`, stone `#b3aab4`, brick `#cc7a5c`
- ground: paving `#aca2ac`, sand `#e3c58c`, bare soil `#8b6a4e`; water `#30698e` to `#6cb0b5`
- accents: door `#f27f66`, bench `#5f8fe0`, flowers `#ffd23a`, berries `#e0364f`, the player `#4f8cf0`

## Rules
- Bright daytime. When a picture drifts dark, brown or yellow, it is wrong.
- A new material is dressed with `dressMaterial(material, {kind, clean})` from `looklab/style.ts`; it says what the surface is, the look does the rest. No photograph shown as it is.
- Stones and metals lean to lilac or blue, not to brown.
- Shapes carry the detail: hewn boards, laid stones, single leaves and blades.
- All of it our own work: a style may be learned from other games, never their models, pictures or designs.
- Judged on a real graphics card, from the game's camera and from close by.

## Where it is
`looklab/scene.ts` the scene · `looklab/style.ts` the shading · `looklab/picture.ts` tone curve and blur · `looklab/plants.ts`
bushes, tufts, blossoms · `looklab/hall.ts` the timber buildings · `review/look.ts` the light, used by the item page and the game.
`keyart/ART-DIRECTION.md` is the older key art; where the two differ, this file counts.
