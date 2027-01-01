# References for Everytown: detail, quality and scale

Asked for on 2027-01-01: detail, quality and scale of this kind in the game. What four films show, what one can learn from them, and
how ours compares. The films and pictures stay on Palash's machine (`tmp/game-refs-2027-01-01/`): they are others' work, not to publish.
*Seen* is what is in the films. *Guess* is how it may be done; nobody has told us.

| | What | Post | Good for |
|---|---|---|---|
| R1 | **Defilade** (RBGames, Steam, 15 Dec 2026, early access; an RTS of modern war) in the snow | [Indie With Dave](https://x.com/indiewithdave/status/2132873136953512369) | ground that remembers; smoke; scale |
| R2 | Defilade in the desert: a sandstorm | [block30](https://x.com/ts_393/status/2137903332153016609) | weather as an event; light as information |
| R3 | An RTS in the making with jets one can fly | [김누리](https://x.com/vrc_nuri/status/2138902934234796330) | forests and hills to the horizon; from the map into the cockpit |
| R4 | **Pocket Transit** (Matej, a week's work with Opus 5.6; a train game in the browser, [pockettransit.com](https://pockettransit.com)) | [mhrescak](https://x.com/mhrescak/status/2137970169632940490), [his notes](https://hrescak.com/notes/pocket-transit) | the nearest to us: three.js, a whole city, fast |

## The one number to beat

Measured on the same Mac (GPU, 1600 x 900), all draws of a frame with their shadows, once each on 2027-01-01. Not the same view, so only the
order of size counts.

| | Draw calls | Triangles | Things drawn | Files loaded |
|---|---|---|---|---|
| R4: a town, its railway, a forest of hundreds of trees | 214 | 1.2 million | 13,800 | 7 scripts, 1 style sheet. **No model, no texture** |
| Everytown 0.3.71, near the hall | 1,086 | 4.8 million | 6,000 | 216 scripts, 59 models, 90 pictures and materials, 20 MB |
| Everytown 0.3.71, the whole island | 2,617 | 5.0 million | 10,300 | the same |

Both ran at 60 pictures a second there, which is as many as that screen shows. But ours spends twelve times the draw calls on three houses. **A town of hundreds is not possible that way.** It also shows that a world made wholly in code looks good: our grammars are the right road.

## What one can learn

### 1. The ground remembers (R1)
*Seen:* every wheel leaves two lines in the snow, every man footprints; craters with thrown earth; soot on the snow; the lines of the plough under it all. After a minute the land tells what happened. It is the strongest thing in the film, and it costs no new objects.
*Guess:* marks painted into a map of the ground, which the ground's material reads.
**Ours:** lawns alike everywhere. We do have a state of the ground (`GROUND.md`).
**To do:** paths wear where people really walk; ruts of carts; mud at doors, wells and gates; footprints in snow and sand; flattened grass; old marks fade.

### 2. Something at every ten metres (R1, R4)
*Seen:* no empty surface. On R1's flat roofs: hatches, pipes, patches of melted snow; balconies each different. In R4's gardens: hedges, a car, solar panels, a path, a lamp; on its city roofs water tanks and air units.
**Ours:** very good on a house, thin between houses: a garden is a lawn, two beds and a bench.
**To do:** gardens, yards and verges made by rules like houses: washing lines, wood piles, hens, tools, puddles, a cart at the gate. Roofs too.

### 3. The world has no edge (R3, R4)
*Seen:* forest, fields, rivers and villages to hills that fade into haze. In R4 the land fills the picture also from high up, with clouds drifting below the eye.
**Ours:** a square of sea that ends in white. It is the first thing that says "toy".
**To do:** sea and land go on to the horizon, far land cheap and not to be built on; haze by distance; clouds and their shadows on the land.

### 4. Depth comes from the air (R1, R2, R3)
*Seen:* smoke is lit by the sun on one side and dark on the other, throws a shadow and drifts with the wind. Haze parts near from far. A low sun gives long shadows.
**Ours:** clear air everywhere.
**To do:** chimney smoke, mist over water in the morning, dust behind carts, all lit by our sun and moved by one wind.

### 5. Weather is an event that arrives (R2)
*Seen:* the storm is a wall that one sees coming, rolls over town after town, and changes what one can see and do.
**Ours:** seasons and night change all at once.
**To do:** a rain front with its edge, its shadow and wet ground behind it; a first snowfall that lies down from one side.

### 6. Light as information (R2)
*Seen:* what one's people see is in full light, the rest dim; whose land it is, is a colour and a thin line on the ground. No words needed.
**To do:** the borders of two towns on one land, and what a chosen building reaches, shown so.

### 7. From the map into the thing (R3, R4)
*Seen:* R3 goes from the map into the cockpit and back. R4 has *Above, Orbit, Chase, Cab* for every train, and a **link to ride along**, which opens in the browser without an account. He calls it his favourite.
**Ours:** one eye, from above.
**To do:** follow any villager, cart, horse or boat; later, a link that lets others ride along. Small work for us, and made for sharing.

### 8. A system that needs the next thing (R4, his notes)
*Seen:* a village needs only passengers, a city also food, fuel and electronics. The second train needs a signal. Parks and statues have no use, and people build them anyway.
**To do:** keep it in mind for goods on roads ([AGES.md](AGES.md)): each step makes the next one wanted.

### 9. How he works (R4, his notes)
He plays, asks for one change, reloads; decides what goes in and how it looks, down to where a water tower stands on a roof.

## Where we are ahead
Near the ground our houses, paving, grass and water are richer than R4's, and nobody in these films pulls a house to another size. Keep that: scale must not cost the near view.

## Not to take
The war, the brown and grey of R1 and R2, panels over a third of the picture (R2). Our look stays bright ([LOOK.md](LOOK.md)).

## In this order (a proposal)
1. **Draw calls down**: a view of the whole land under 300 and 2 million triangles, near under 500, with nothing visibly lost. All else needs it.
2. **No edge**: horizon, haze, clouds and their shadows.
3. **The ground remembers**: worn paths, ruts, mud, prints.
4. **Between the houses**: gardens and yards by rules. Done: [BETWEEN.md](BETWEEN.md).
5. **Ride along**: follow anything that moves.
6. **Weather that arrives**, smoke and mist.
The next film can then start in one garden and pull back over a land with many towns.
