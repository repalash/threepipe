# How so much is drawn at once

A town of hundreds was not possible: 0.3.75 spends some 3,000 draw calls on a large land. Now everything that stands costs the same few,
however much of it there is. Measured with `tools/scale.mjs`, which can be run again at any time.

## Before and after
One whole picture, its shadows included, on the big land (600 m), 1920 × 876 at 2 dots. *Near*: by the hall; *half*: half way out; *all*: all of the land.
Draw calls · triangles in millions. 2027-01-01, both with gardens.

| homes more | 0.3.75: near | half | all | now: near | half | all |
|---|---|---|---|---|---|---|
| none | 1,163 · 5.2 | 1,544 · 10.4 | 2,910 · 11.3 | **155** · 4.2 | **121** · 4.7 | **63** · 3.5 |
| 90 | 1,943 · 11.9 | 1,713 · 20.8 | 2,959 · 18.0 | **162** · 7.4 | **122** · 9.7 | **64** · 4.5 |
| 300 | 1,997 · 16.2 | 1,847 · 38.6 | 2,996 · 34.9 | **163** · 7.5 | **122** · 11.6 | **64** · 6.6 |

Frame times with 90 homes, full sharpness (1.42), the view turning, on the M4 Pro, two rounds in turns, in milliseconds. *Drawn in*: the picture alone, without
waiting for the screen.

| | 0.3.75: frame | processor | drawn in | now: frame | processor | drawn in |
|---|---|---|---|---|---|---|
| near | 25.2, 24.9 | 23 | 42, 43 | 22.8, 22.9 | 4 | 31, 31 |
| half | 32.2, 35.0 | 14 | 43, 46 | 28.3, 27.7 | 4 | 38, 37 |
| all | 33.7, 35.2 | 34 | 49, 50 | 24.1, 24.3 | 4 | 31, 31 |

300 homes put down at once all stand after 10 seconds (25 before); their finer shapes follow in the background for a minute.

## Where the draws went (0.3.71, all of the land in view)
Everything was drawn three times: its shadow, its depth and which way it looks, its colour. In each of the three:
ground 313 to 323 pieces, what lies on dry sand 150, far trees 120, crags 63, the hall and the first two cottages 130, a stream 11.
The processor needed 27 ms for a picture, most of it to go from one draw to the next.

## How it works now
1. **One material for all that stands** (`looklab/stuff.ts`). A home has some fourteen materials, a wood sixty. In our look they are one shader with other
   numbers. Those numbers are a row in a table; each corner says which row is its own. Of a photo the look reads only the lights and darks: those
   lie in one pile of pictures. Three ways remain: seen from outside, seen from both sides, cut out (leaves).
2. **All shapes in one picture, all places in another** (`field/many.ts`). What is drawn is a list: *the next 32 triangles of this shape, at that place*. So all
   trees, weeds, stones, crags, reeds, homes, halls and placed things are one draw for each way, and one each for their shadows. How near each
   thing is, is looked at one by one; of what stands beside the picture only the shadow is drawn, and only if it falls into it.
3. **Homes** (`items/stands.ts`): what stands in many gardens (a bush, a bed, a barrel) is there once. What a home has for itself has three shapes: every piece;
   from 105 m corners 22 cm apart are one; from 300 m 60 cm (`items/afar.ts`). Each is laid down when somebody looks from there, and goes when room is needed.
4. **What lives in gardens** (`things/life.ts`: plants that come and go with the year, washing in the wind) moves in the store by the same rule as outside of it.
5. **The first things of a place** stay objects of their own, so they can be moved and bend out of the way. While one rests it is drawn with the others.
6. **Far ground**: pieces of 32 m are drawn in squares of 128 m from 95 m on, of 384 m from 330 m on. No triangle fewer, a hundredth of the draws.
7. **From 360 m on** nothing is drawn for the shade in corners and the blur: both fade out from 240 m, where they cannot be seen any more.

Nothing is put together by squares any more, so nothing has to be rebuilt after an edit: a thing that is moved changes its own 64 bytes.

## Edits
With the mouse, on the big land with 90 homes, 1920 × 876 at 2 dots, sharpness 1. Slowest frame in milliseconds, two rounds in turns; the screen shows one
every 16.7, so 33 is one missed. 0.3.75 missed one in five even with nothing done.

| | 0.3.75 | now |
|---|---|---|
| nothing done | 33, 33 | 17, 17 |
| a home put down · picked | 133, 117 · 50, 50 | 50, 50 · 33, 33 |
| pulled · let go · taken back | 67, 67 · 83, 50 · 67, 67 | 33, 50 · 50, 17 · 17, 17 |
| a path painted · taken back | 150, 150 · **2,017, 2,100** | 83, 83 · 17, 17 |
| dug · taken back | 133, 133 · 117, 133 | 33, 33 · 33, 33 |
| trees painted · taken back | 117, 117 · 33, 33 | 17, 17 · 17, 17 |
| zoomed out · in | 100, 100 · 100, 100 | 33, 33 · 33, 33 |

What made it so: the meadow grows again a few milliseconds a picture (`meadow.ts` `going`); a stroke is taken back by putting back the ground as it was there
(`field.ts` `_put`; the last 20 strokes, and where people walked since stays trodden) instead of making the land anew; only the changed part of a picture goes to the graphics card; simpler shapes are worked out in slices.
**Still over 25 ms:** one to four frames when a home is put down, picked or pulled (the kit builds the house in one go, and the ground is levelled under it), and
one when the first path is painted.

## What limits it now
The graphics card, not the processor. At Palash's size near the hall, of some 20 ms: grass 7, smooth edges (4 dots for each) 6, the ground's shader 5, all that
stands 4. Shadows 1. So the next step for the frame rate is the grass and the ground's shader, not fewer draws.

**Triangles** with all of the land in view are 3.5 to 6.6 million, not the 2 that were aimed at: most of them are the crowns of 3,000 trees, in three passes. Less
would show: a fifth, simpler tree from 720 m on saved 0.7 million and one saw it in the crowns. Half way out it is the crowns of garden trees and bushes (1.2 of 2.6
million a pass with 90 homes); thinner flower beds there lost a cloth from the line and the sunflowers, for 5 %. Impostors (#463, open, it stands on #462) could do it.

## On a phone
An iPhone ended the page when one zoomed in far (0.3.75 was not tried there). Measured on an emulated phone, 393 × 760 at 3 dots, Islands, in Chrome on the Mac,
in megabytes; *page* is what the script keeps.

| | 0.3.75: card | page | now: card | page |
|---|---|---|---|---|
| opened | 592 | 908 | 426 | 665 |
| zoomed in | 630 | 911 | 382 | 664 |
| moved about, near | 640 | 781 | 403 | 666 |

(Not in it: the piles of `looklab/stuff.ts`, some 36 MB of layers that came with the store, and the pictures as the browser has unpacked them.)

- **The eye** stays 5 m off, and out of houses and crowns (`board/clear.ts`): it backs out, or stays under a tree if there is room. It used to go to 1.4 m, into beams.
- **Less sharp when near** on touch (1.44 in place of 2, under 20 m), two samples for the edges in place of four, a shadow map of 1536.
- **Nothing twice:** the store's pages and the ground's heights are on the card alone. If the card loses all (a phone that was put away), they are laid again.
- **Nothing before it is needed:** a tree's finer shapes, the map of the fields, what was dug. Shaders are made ahead with one triangle of a shape, not all of it.
- A footprint sends its own patch of the ground. It was given the whole array with a place to start at, and Safari takes over all that lies before that: up to 23 MB.
- Undo remembers 24 MB of strokes on a phone; older ones make the land anew, as before.

- **Opening:** the script's highest point is 790 to 825 MB (0.3.75: 1,110 to 1,170). Triangles are collected in tight rows (`looklab/plants.ts` `Row`) in place of number
  lists; a link straight into the sandbox no longer makes a whole land behind a panel nobody sees; the look lab's garden comes without its lawn and bushes.

What is left is mostly the land: four samples a metre, in some ten arrays and four pictures. Coarser would break kept games (sculpted hills and trodden paths lie on that grid).

## To know when working on it
- A new material joins by itself if it is dressed (`dressMaterial`), lets no light through and has no shader of its own. What cannot is drawn by itself as before.
- A shape that stands in many places: `geometry.userData.many = true`. Leaves: `userData.leaf` (`looklab/plants.ts`).
- Room: 12.5 million corners (200 MB), a quarter on a phone, in pages that are made when they are needed. When it is full, what is not in the picture goes first.
- `node tools/scale.mjs table | times | shots | edits`; `--at 0.3.71,<address>` compares, `--homes 90` builds a town, `--why 30` says what held a frame up.
