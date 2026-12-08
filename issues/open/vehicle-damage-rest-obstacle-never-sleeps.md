# A lattice resting against a pole after a crush can never sleep (the obstacle against the volume floor)

**Status:** open, found 2026-12-08 by the wreck-arena lab test (the pickup into the lab's pole at 50 km/h: its body
check measures the share of the last 2 s the lattice is awake; 100 %).

## What happens

After the crush ends (phase 'rest': a hull cell still overlaps the pole by more than `restSlop`, so the lattice keeps
the pole pressed, not crushing), the car is at rest (v = 0, no impacts, no wakes), but the lattice never counts a quiet
step: its kinetic energy stays at 6-9 J against a sleep threshold of 0.013 J, nodes near the pole swinging at up to
3.3 m/s for as long as it runs (CPU every step, and a visibly shaking nose).

Measured with a probe of the game's lab (pickup, `Pole 50 km/h`):
- turning off the obstacle's solve (`_solveObstacles`), or the volume constraints (`_solveVolumes`), lets it sleep at
  once; turning off blocks, the floor or the backstop does not. So the pole's push and the volume floor fight.
- tets next to the pole are crushed to 8-15 % of their volume, under the 15 % floor (`volumeFloor`), which is a hard
  constraint (no compliance); the pole's push is hard too. Every substep each undoes the other; the floor moves all four
  nodes of its tets, so free nodes nearby swing.
- the fastest nodes are not the ones the pole pushes (3-6 cm outside it).
- moving the car 1 cm back from the pole at 4 s: the lattice sleeps within 0.5 s.
- the crush's reaction can only stop a closing, never move the bodies apart (`_applyReaction`), so at rest nothing
  relieves it. (Related: vehicle-damage-creep-on-resting-crush.md, friction capped by that same share.)

## Tried, not kept

1. Restitution 0 for nodes a resting obstacle pushes (their velocity out of it removed after the substep, as in the
   velocity pass of position-based contacts): kinetic energy 8.9 -> 6.7 J, still awake (the moving nodes are not the
   pushed ones).
2. A resting crush's reaction allowed to move the bodies apart at up to 0.05 m/s (`CONTACT.restSpeed`), as a split
   impulse taken back before the next reaction (no momentum): the game's pickup slept at 2.4 s, all 155 package tests
   passed; but a pickup-like body in the package (PICKUP description, engine block, 1820 kg, pole 10 cm off centre)
   that sleeps without it never slept with it.
3. A soft resting obstacle (XPBD compliance 1e-6 m/N): the game's pickup still never slept, and two pickup-like cases
   that slept stopped sleeping.

The package's stand-in does not reproduce it (it sleeps at a pole at 50, 65 and 80 km/h, and when pushed 3 cm into the
pole after its crush), nor do eight pickup-like bodies without wheels; the game's pickup has wheels and its chassis.

## To do

- A package reproduction (likely needs the game's chassis: wheels, suspension), then the fix at the cause; candidates:
  the floor's compaction limit where an obstacle holds the tet (the tet is compacted metal: the floor could follow the
  obstacle), or ending the resting press when the lattice is in such a conflict and handing the contact back to the
  rigid cell with a rebuilt hull.
- Then the game's lab pickup body check passes (its 'awake' share under 20 %).
