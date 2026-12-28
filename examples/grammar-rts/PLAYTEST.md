# Play test of 0.3.41, 2026-12-28

Palash's town (49 min, Glass age) played on: to minute 91 on his iPad (Safari, 1366 x 917, about 25 real minutes; touches made by script, so what only a real finger does is not in here), then to minute 164 in a fast browser with
a mouse (1600 x 850). Largest town: 157 people, 83 buildings. Everything here was seen, not guessed; numbers are measured.

## 1. It breaks

| | What | Seen | Cause |
|---|---|---|---|
| 1.1 | The iPad drops the game's graphics and brings them back; since then trees have no leaves in any season, the stream is milky | caught once live, twice by its traces | memory: 276 pictures, 1.19 GB on the card (first counted as 3.9 GB, the same ones several times; 0.24 GB after pass 1), 455 MB of shapes; pictures from GLB files (ImageBitmap) are lost for good then |
| 1.2 | 9 frames a second on the iPad, at half sharpness | 105 to 110 ms a frame, 60 at scale .6 | everything a bit: grass 25 ms, ground 26, start things 18, town 11; not blur, not SSAO, not scripts (1.2 ms) |
| 1.3 | Open meadow by the town: "Nobody has seen this place yet" | 14 to 21 of 482 places in view | unseen squares of 2 m inside known land; the mist smooths over them, the rule does not |
| 1.4 | The Menu button lies over "slower", "stop" or "faster", by the width of the numbers: pressing faster opens the menu | Safari and Chrome | sticky in the bar |
| 1.5 | The Lantern spire ends a peaceful game without a warning; after it the town is frozen (0 of 47 move), but the clock runs and buildings are still sold | minute 87 | winning rule |
| 1.6 | After opening a big town its houses and fields are empty lots for half a minute and more | 62 buildings | models made one after another |
| 1.7 | Leaving the page did not save | 32 s lost, iPad in the frame | |

## 2. A big town cannot be played

| | What | Seen |
|---|---|---|
| 2.1 | People stand idle: builders after every building, farmers when a field is empty, gatherers when a wood is used up, new ones at the hall | 63 of 133 idle although an order was given every second (505 in 8 min); 85 of 152 after two minutes alone |
| 2.2 | One cannot see who is idle: they act out work in the air | Palash |
| 2.3 | The idle button takes one at a time and moves the camera away; no "all idle"; a double tap takes the working ones too; a box always prefers soldiers | |
| 2.4 | Soldiers stand by the hall while the town is attacked | 8 outlaws tore down 6 buildings in 3 minutes, 10 soldiers never moved; 20 people lost before |
| 2.5 | Attacks are told in small words at the top left, drowned by "There is no more wood near" every few seconds; nothing points there | |
| 2.6 | Food without end (42,000), stone and ore stand still: none left in known land, only the market helps and nothing says so | 18 fields give 700 a minute |
| 2.7 | After the last age no aim is shown; the spire is hidden on the "war" page | |
| 2.8 | A site whose builder is called away stays unbuilt for good | two fields, over 30 min |
| 2.10 | An easy opponent is often ruined by outlaws (it trains hardly any soldiers): then it never attacks | on 3 of 16 lands it has under 12 people after 20 min; the same before and after pass 3 |
| 2.9 | Day and year do not follow the speed (4x) | 27 game minutes: 0.66 of a season in place of 2.25 |

## 3. Touch

| | What |
|---|---|
| 3.1 | With people picked, a tap on the ground lets them go; only a long press sends them, and nothing says so |
| 3.2 | After choosing a building nothing shows that one is placing; the outline cannot be dragged (the land moves) |
| 3.3 | Where it cannot stand it looks like a finished one; the reason comes only after pressing the pale tick, far away at the top left |
| 3.4 | Buttons have no names, prices are tiny and lie over the icons where there are two or three |
| 3.5 | Speed buttons 26 x 24, menu 32 x 29 (a finger needs 44) |
| 3.6 | Fields and people behind tall houses cannot be tapped: the house is picked |
| 3.7 | "Take it down" destroys at once, without asking; "take it back" lies right beside "train" |
| 3.8 | With nobody picked one cannot build; in the last age the action buttons jump from the right to the left |
| 3.9 | Settings show mouse wheel and edge scrolling, nothing for picture quality; "Its items" is in the player's menu |
| 3.10 | The compass button also zooms in close |

## 4. Look

| | What |
|---|---|
| 4.1 | Nights are too dark to play (Palash) |
| 4.2 | Snow comes (3.10 to 3.25) and goes (3.90 to 0.15) nearly at once (Palash: "the ground just flips") |
| 4.3 | The sun hardly moves: 60 degrees round, .33 to .68 high; always from the left front (Palash) |
| 4.4 | Snow has orange and turquoise stains |
| 4.5 | Houses and fields can stand in the stream and on the lane; the spire covers both |
| 4.6 | Town wall: separate pillars of different height |
| 4.7 | The spire's lamps hover beside their posts; the mill's stone base floats over a slope |
| 4.8 | The blur covers the upper part, where one builds |
| 4.10 | Snow looks flat, like a white picture laid over the ground (Palash) |
| 4.9 | The stream shows a fine grid pattern on the iPad; single bushes turn orange among green ones |

## Good as it is

Camera by touch (the land stays under the finger), pinch and turn, walls by finger, the box, long press for a button's words, the sandbox by
touch, saving and loading, 60 frames a second on the Mac with 157 people, and the look of the town in autumn and winter.

## Waiting times

iPad: page to hall 11 s, Continue 6 s, Load 8.4 s; the server's list of saves 2.3 to 4.9 s.

## Decided (Palash, 2026-12-28)

Idle villagers find work by themselves, the nearest and most needed first; the player's orders come first; who is idle all the same stands still
with a mark. The spire does not end a peaceful game: a celebration, then the town goes on. Order of the passes: memory and speed on the iPad;
what blocks one; villagers and soldiers acting by themselves; touch; the look.

## Done (2026-12-28, not all measured on the iPad yet)

- Pass 1: 1.1 (pictures 1,008 to 237 MB, the page's own memory 976 to about 600 MB, lost graphics come back whole), 1.2 (three strengths of picture; to be measured on the iPad).
- Pass 2: 1.3, 1.4, 1.5, 1.6 (a new game shows as soon as one's town centre stands), 1.7 (kept every minute and when the page is left).
- Pass 3: 2.1, 2.2, 2.3 (all idle ones at once), 2.4, 2.5, 2.6 (said when no stone or ore is known; the food still grows without end), 2.7, 2.8, 2.9.
- Open from these: 2.10, and food without end.
- Pass 4: 3.1 (a tap on open ground sends them; the X lets go), 3.2 (it is there at once and can be dragged), 3.3 (red, and why, beside it), 3.4 (a word under each sign, the price below), 3.5, 3.6 (tapped twice, or with villagers picked: the field behind the house), 3.7 (pressed twice), 3.8, 3.9, 3.10.
- Of pass 5: 4.5 for new houses (the lane and the stream refuse them; the opponents' own still may).
- New here: the first buildings waited for photos of the asset server, up to 27 s on a slow line: small copies come with the game (3 s); the land 50 m round the town is known from the start.
- Pass 5, begun: 4.1 (dusk and night lighter), 4.2 (the year jumped where it begins again; snow comes and goes over half a season, patch by patch), 4.3 (the sun goes round 168 degrees in a day, 15 to 43 high), 4.4 (the meadow's tones lay over the snow), 4.10 (it has depth: edges, drifts, no small bumps through it). 4.6 (one wall where it runs straight, piers at corners, ends and crossings), 4.8 (sharp from where one plays). Open: 4.7 (with the new buildings), 4.9.

## On Palash's iPhone (2026-12-28, 0.3.50 to 0.3.52, measured in his Safari)
| | Small map | Large map (600 m) |
|---|---|---|
| a frame at the town, half way out, all of it | 41, 63, 38 ms | 35, 38, 33 ms |
| sharpness it settles at | 1.0 of 3 | 1.0 of 3 |
| frozen at the start | | 7.6 s |

- **The page was zoomed in for good:** Safari zoomed by 16/13 into the menus of *New game* (letters of 13 px) and the game took every pinch. Fixed.
- Fixed: the first view cut the town hall, the map lay under the orders, the sandbox's sliders pushed the pictures away, a lifted finger still held somebody.
- Played through *Play with an AI* (together/): a house built, a villager followed, a pond dug.
- **Next: the start (7.6 s), then the grass:** the phone draws at its lowest sharpness.

## The start (2026-12-28, 0.3.56, on the Mac, from one map to another; one run each)
| | before | now |
|---|---|---|
| Big land, first time | 3.1 s | 2.5 s |
| Islands | 1.4 s | 1.25 s |
| Big land again | 1.8 s | 1.5 s |

- **The meadow was worked out twice:** once without trees, again as they came. Now it waits for them (`field.ts`: `_awaits`).
- Tried and left out: remembering the meadow's random numbers. The same meadow to the byte, and no faster in the browser.
- **Next:** the meadow (0.5 s) and the Big land's rivers and erosion (0.9 s) beside the page, in a worker: the picture does not stand still.
