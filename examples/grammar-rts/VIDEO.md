# The film of the sandbox (2026-12-29)
**The one to show: the player's own story, 30 seconds** (`tools/film/hands.mjs`, `--script hands`). They look through the maps, stop at the sea, raise an island, set down one little
house, make it a farm, need more room, raise a mountain by mistake and take it back, shape the land, give it neighbours, see it in snow, and turn the day to evening. Nothing
changes in it that the pointer does not do, with the tools one sees below. The words are the player's. A calm piano (Bluebonnet by kistol, CC0) and few, soft sounds.

**Before it: one home, 29 seconds** (`tools/film/story.mjs`, `--script story`; what is heard under its music: `tools/film-sound.mjs … story`). A single room on an island
just out of the sea; pulled by its handles it becomes a farm, and the land grows to hold it; the same farm in the same picture on seven maps, one a second; and it folds back
into the one room, its window lit. The film before it was fast but had no direction: shots of many things, none of them the subject. So: one subject from the first picture to
the last; when the place changes, the framing does not (the home is turned with the camera on each map, and stands where the land behind it has the most to show); four short
lines of words that carry the story. The home is the game's own while it is pulled (`items/live-home.ts`): the film only moves the numbers the handles move.

**Before it: 26 seconds** (`tools/film/short.mjs`, `--script short`; its music: `tools/film-sound.mjs … 26.5 short`). The first one, 78 seconds, was too slow: its first nine
seconds were a meadow and an empty sea, and one closes it there. What the short one goes by:
- The first frame is already the thing itself: land coming up. No fade, no name, no view to begin with.
- Something new every second or two; the world runs up to four times as fast as the film where one only waits, and at its own speed where something lands.
- Close and far by turns, a cut on the beat (120 a minute), a house on every beat.
- The end undoes all of it, and its last picture is its first: it loops.

## The first one
Asked for: like the Shadeland post, but better: our assets and light, weather, very deep into detail and out to the far view; thought given
to light, camera and motion.

**Made frame by frame:** the page's clock is ours (`tools/film.mjs`), so every frame is finished and 1/60 s after the last, at twice the dots,
however slow it draws. 1920 × 1080, 60 a second, about 70 s. Nothing in it that the game does not do; the hand and its line are the real ones.

**Camera:** few cuts, long moves. It always moves, slowly, and never at an even speed: it leaves gently and arrives gently (one curve through all
its places, no stops between). Going in or out is by a factor a second, not by metres: so a flower and the whole valley are one move. Low
and close with a shallow focus; high and far all sharp. While a hand works the camera drifts a little about it, never against it.

**Light:** one sun that wanders through the film. It starts low and warm from behind (rims on grass and petals), stands high and clear for the
sea and the shaping (the light nets in the water need it), gets low and golden for the building, goes down for lit windows, and comes back
over snow. Long shadows wherever the ground is shown: they are what makes a slope seen.

**One story:** the Islands map has an empty bay with land all round. A place is pulled out of that sea, gets water, a wood, a town, a year.

| s | What | Light | Camera |
|---|---|---|---|
| 0–9 | Daisies, the sun comes over them. Out and up in one move until the whole bay lies there. Name | 7 to 9 in the morning | 1.5 m → 330 m in one breath |
| 9–23 | A hand pulls an island out of the sea; a ridge on it; a cliff at its end | late morning, high and clear | round it, a fifth of a turn, closer |
| 23–30 | Down the cliff's face to the foam | the same | falling |
| 30–40 | A hollow is dug, water comes up in it; down to its edge | noon | over it, then close |
| 40–56 | Level ground, trees rain, rock grows, a road lays its stones, houses come down with weight, people land | morning again, from the front | one slow crane |
| 56–68 | Gold evening, lit windows, autumn, snow, blossom, summer | a day and a year in twelve seconds; the sun sinks where it stands, so the fronts stay lit | almost still, creeping in |
| 68–78 | Out over all of it. Name and address | morning to noon | rising, turning, away |

**Made with** `tools/film.mjs` (the page frame by frame; `--every 60` for a look, one picture a second), `tools/film/clock.mjs` (our clock), `set.js` (camera, hand, picture),
`sandbox.js` (this film: its hand, camera, light, year as lists of times), `tools/film-sound.mjs` (each sound at its moment by the game's own voices, the sea, a few notes).
What the film found and what was mended: no blades on high ground near the lens, nothing could be built or grown on land that was sea, water went dull while one painted
beside it, flowers were bare wedges close by, a house flashed red in passing.
