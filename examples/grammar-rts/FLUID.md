# A sandbox that flows (2026-12-29)
Asked for, with [Shadeland](https://github.com/xikhar/shadeland) as the example (Shikhar, MIT, plain WebGL 2; read in full in `.repos/shadeland`): that kind of
interaction and quality in our sandbox. Ours is not fluid, nothing moves properly, its handling is archaic.

## Why theirs feels alive (from its source, not from the video)
| | Theirs | Ours until now |
|---|---|---|
| **Work** | so much *a second* while one holds, more for a wide brush; every frame | a stamp for each move of the mouse, every 90 ms when held |
| **The brush** | stays under the hand while the land rises there; a pen line on the ground, an arrow, the height in metres | a coloured lid over what one shapes; it tears |
| **Its size** | a share of the view: the same feel near and far | metres |
| **Loose ground** | slides until it lies at a natural slope, with spurs and gullies; no hill comes out round | a smooth bump, 4 m at most |
| **What follows** | sand, grass, rock, water, plants come from height and slope, in the same frame | trees and houses follow after one lets go |
| **Letting go** | the ground comes to rest over the next frames, 3 ms a frame | all at once: a stall |
| **The view** | the ground is held by the hand, glides on, double click flies there and back | the same, but for the flight |
| **Keys** | Shift is the opposite, numbers pick, [ ] the size, Space moves | Escape and undo |
| **The panel** | stays there and changes | is thrown away and made again at each click: nothing in it can move |

## Steps
| | What | State |
|---|---|---|
| F1 | **Shaping flows:** raise, lower, push, smooth, flatten, cliff, roughen; ground that slides; the pen ring; all that stands follows in the same frame | **done** (0.3.59): `field/sculpt.ts` (the ground, ported with its notice), `items/shaper.ts` (the hand), `items/pen.ts` (its line). 17 ms a frame, 95 of 100 under 25; one of 50 to 78 as one lets go. A house keeps its ground |
| F2 | **The panel stays and moves:** kept elements, springs, one tool strip, its few settings beside it | **done**: `items/keep-dom.ts`; the marker, tiles, buttons, cards move |
| F3 | **Things in the hand:** they lift, lean and swing as they are carried, set down with weight; rings show who stands in the way; wheel for size and turn | open |
| F4 | **The land knows what it is:** earth, grass, sand, rock and strata from height and slope; dug deep enough, water stands in it | **begun**: rock in layers wherever it falls off (`grass.ts`); water not yet |
| F5 | **Water and shore:** clear shallows, light on the bed, foam that runs up and back | open |
| F6 | Undo that is seen: the land goes back, not jumps | **done** for shaping; painting still makes the land anew |
| F7 | The stream, pond, terrace, sand, grass and road brushes with the same pen and the same flow; the lid goes for good | open |
| F8 | Redo; double click flies close and back; the wheel for turning what is held | open |
