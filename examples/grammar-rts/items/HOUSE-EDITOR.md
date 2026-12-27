# The Meadow house editor, brought into the item page

Source: "Meadow through time" (https://files.threepipe.org/s/meadow-eras-01/, `source.zip`), made with ChatGPT, MIT, Palash Bansal.
Its interaction and its interface were tuned for a long time: they are ported, not made again. Its library becomes items.
Done in this order; a line is ticked when it was looked at on a GPU and has a test where one is possible.

## 1. The grips (`spatial.js` → `handles.ts`)
- [x] round grips on the thing, on the side the camera is on; blue the land, green the house's sides, orange what goes up
- [x] the side being pulled lights up, a tinted patch behind a grip can be pulled too
- [x] the measure over the grip; the other grips fade
- [x] grips keep clear of each other, the pull stays in the thing's own space
- [x] plain blocks while a building or a plot is pulled, the real one when it is let go
- [x] Shift: finer; Escape: back; arrow keys, Home, End on a focused grip
- [x] two numbers on one grip (sideways, up and down)
- [x] Escape gives back exactly the number before (a range input rounds it to its step)
- [x] the diamonds are square; the crown's grip is on the crown
- [x] the sun as a grip in the picture (sideways: its direction, up and down: its height)

## 2. The interface (`handles.js`, `handles.css`, `motion.js`)
- [x] a row is a scale: the whole row can be dragged, a tap on the track goes there, Shift is finer, touch scrolls up and down
- [x] a choice is a scale with dots; shapes show as icons, materials as swatches, their name on the right
- [x] settings in groups with an icon and a heading
- [x] tools over the picture: undo, redo, fit, reset, share, hide (H); Ctrl/Cmd+Z, 50 steps, one pull one step
- [x] the camera keeps its orbit during a pull, eases when it is moved for one, and fits again after a change of size until it is moved by hand
- [x] the last frame blends into the new one after a build; none of it with reduced motion
- [x] the look: paper cards, ink and pine, Georgia headings, in the panel, the grid and on a phone

## 3. The library: what the editor can make, each an item
The generator is `generators/src/home` (`generators/dist/model-home.js` loads it anywhere), on our own grammar engine and not on its
bundled copy. Compared with the original mesh by mesh for 21 homes: the same, but for the raggedness of the thatch of the timber
cottage. One fault of the original is mended: cushions and boards showed a strip of the picture beside theirs.
- [x] *Home* (general): the whole generator with its 25 numbers and choices
- [x] 16 homes, variants of it: Timber cottage, Reed roundhouse, Octagonal watch lodge, Clay hall; Victorian villa, Copper conservatory, Mansard residence, Queen Anne turret; Suburban house, Zinc barrel house, Terrace bungalow, Terracotta pavilion; Solar house, Glass rotunda, Wave house, Sky garden
- [x] 5 footprints (the original plan is the style's own): round, oval, octagonal, garden pavilion, soft rectangle
- [x] 7 roof shapes (the original roof is the style's own): hip or cone, domed skylight, mansard, planted terrace, barrel vault, wave canopy, spire
- [x] 4 styles, each with its grammar: timber cottage, Victorian villa, suburban house, solar house
- [x] 15 materials: wheat thatch, fired clay, blue slate, oiled cedar, copper, verdigris, brushed zinc, blackened steel, clear glass, sage ceramic, pearl titanium, dichroic glass, honey limestone, warm brick, lime plaster
- [x] 22 materials of the builders': wood, cloth, metal, stone, water
- [x] garden pieces: woven fence, pond, fountain, garden lamp, parasol, grill, woodshed, window box, lantern
- [x] room pieces: chair, table, sofa, low table, bed, shelves, pendant lamp, kitchen island, potted plant
- [x] regions (England, Scotland, Wales) and house types (detached, lodge, country house) are choices of *Home*, no items
- [x] later changes with age (brick addition 1820, wiring 1920, plumbing and paving 1960, solar 2040) are numbers of *Home*: built, viewed

## Open, for Palash
- The game's look is bright and painted (LOOK.md), these materials are closer to photographs. Items show them as they were made, in the light they were made in.
- *Timber building* (the building kit) and *Home* both make a timber cottage: which one the game's cottage is made with.
