# Gablecrown: a match loaded from a save file once diverged from the same save run headless (explored fog only)

Status: closed (a race in the e2e's wait for the loaded match; 6/6 clean after the fix, see the update). Found 2026-12-26 by the e2e test "a save downloads as a file and loads back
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

## Update (same day): a second failure, and a race in the test

A second failure turned up in the e2e run with `--workers 2`, and this time the whole state differed. The live match
was consistently about 3 ticks ahead of the headless one: cooldowns −96.3 against −96.0, a queue's `t` 15.6 against
15.3, units further along. The `tick` counter was the same on both sides.

The e2e waited for `__game.ready && __game.world.tick >= saved.tick`. That is already true of the match before the
load, which stands at the saved tick while the file is read. It can also be true of a match that has only half
started. tools/mobile.mjs and tools/save-out.mjs also wait for the menu to close and never failed. The e2e now
waits for a world that is not the one before the load, and for the menu to be closed.

If the repeats stay clean, close this as a test race. If not, the divergence is real; investigate from the logs.

Result: with the fixed wait, `--repeat-each 6 --workers 3` passed 6 of 6.
