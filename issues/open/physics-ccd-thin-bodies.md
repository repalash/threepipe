# CCD with thin bodies: cannon's soft contact lets them through thin floors; Rapier's CCD misses a thin disc

Found 2026-12-08 while fixing two Codex findings on #304 (cannon's CCD now starts on the thinnest shape's width along
the motion, and its push into a hit stays under half that width). Both cases below are measured with a disc (cylinder,
radius 1) falling flat with CCD on, gravity scale 0, onto a fixed box floor.

## cannon: SPOOK leaves 1/13 of the approach speed, enough to pass a floor under v/13 per step

After the CCD sweep places a fast body overlapping what it hit, the step's contact removes only 12/13 of the normal
approach speed: cannon-es's SPOOK contact equation with the default relaxation d = 3 weights the velocity term by
4d / (1 + 4d) = 12/13 (stiffness 1e7). The rest integrates in the same step.

| disc, speed, floor | after one step (y, vy) | result |
|---|---|---|
| 2 mm, 48 m/s, 0.1 floor | 2.992, -3.96 | stops (in the floor's top, pushed out next steps) |
| 8 mm, 240 m/s, 0.01 floor | 2.861, -19.83 (240/12.1) | through the floor in that step |
| 2 mm, 120 m/s, 0.01 floor | sinks ~10 m/s | through over the next steps |

So a fast body passes a floor thinner than about `speed / 13 / stepRate` (240 m/s at 120 Hz: 0.15 m), CCD or not. A
fix to weigh: at a CCD hit on a fixed or kinematic collider, take out the approach velocity along the hit normal (with
the pair's restitution) when the body is moved to the hit, as Box2D's time-of-impact solve does; a hit on a dynamic body
stays the solver's (it moves the other body). Or a stiffer relaxation for the contacts of swept bodies in that step.

## Rapier: a 2 mm disc at 48 m/s passes a 0.1 m floor with CCD on

Same scene on `RapierPhysicsPlugin` (`ccd: true` on the body): y per 60 fps frame 2.9, 2.10, 1.30, 0.50, -0.29: no
stop. At 240 m/s onto a 0.01 floor it stops, then sinks at about 0.13 m/s with no gravity. To check: whether the body's
CCD flag reaches Rapier for a collider added as a separate component, Rapier's CCD thickness for a thin cylinder (parry
`ccd_thickness`), soft CCD (`setSoftCcdPrediction`), and a Rapier-only reproduction to report upstream if it is theirs.

Repro for both: `tests/unit/physics-contract-edges.test.ts`, the cannon test "a 2 mm disc falling flat at 48 m/s",
moved into the engines' loop with the floor and speed above.
