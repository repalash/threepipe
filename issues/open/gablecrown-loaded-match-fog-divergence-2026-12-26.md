# Gablecrown: a match loaded from a save file once diverged from the same save run headless (explored fog only)

Status: open, not reproduced since. Found 2026-12-26 by the e2e test "a save downloads as a file and loads back
from it, playing on alike" (tests/grammar-rts.spec.ts).

## What happened

On the first attempt (two e2e workers at once, software GL) the check at the test's line 209 failed:
`runSave(saved, Δ)` (the downloaded file loaded headless and run Δ ticks) was not deep-equal to the live match loaded
from the same file through the menu and run Δ ticks by the frame loop. The retry passed.

The diff touched only `players[*].explored` (the fog's run-length code), 13 runs in two players. Each time the live
match had one more explored cell at a run's edge (e.g. `26, 70` headless against `27, 69` live). Units, buildings,
resources, the RNG state and the AI states were all equal, so the units stood in the same places. The live world
therefore marked vision once more, or at another tick, than the headless one.

## Ruled out

- **The sim is deterministic.** Load → save is idempotent. Two loads of one save stepped 300 ticks by hand stay
  equal. A live match run for 4 × 8 s and compared with the headless run was equal each time (a script in the page,
  since removed).
- **Nothing outside the sim touches the world.**
  - updateVision is called only by the World constructor, loadWorld and step (every 5 ticks).
  - The view, HUD and hints issue no commands and write no entity fields.
  - The sim never reads `world.events`, which the game consumes every frame.
  - The sim has no `Math.random`, `Date.now` or `performance.now`.
- **Repeats under load passed.** `--repeat-each 4` with parallel workers: 4 passed. The phone scripts' round trips
  (tools/mobile.mjs, tools/save-out.mjs, the same comparison) passed in about ten runs.

## Next

Rerun the e2e with `--repeat-each 10` or more and two or three workers, and log on failure:
- the live and headless ticks;
- how many saves and loads ran (a second `play(d)` from a double `change` event on the file input is one suspect);
- the updateVision calls with their ticks.

Do not weaken the assertion: this is a real divergence until shown otherwise.
