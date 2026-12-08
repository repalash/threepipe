# A car creeps along an obstacle it rests on while one hull cell's contact stays off

Found 2026-12-08 by the wreck-arena regression bisect (the lab's Delivery Van side hit, a block shoved into the van's
side, after the inverse-inertia fix 6a057a21). Observed, not traced yet.

After the crush ends the van leans 25-28 degrees on the block, on two wheels, with the block still against it: one of
its 15 hull cells keeps its contact with the block off (a resting crush: the cell still overlaps the dented obstacle).
The van then creeps along at about 3.5 cm/s while the block hardly moves (1.7 mm/s), and the block wakes the lattice for
a few steps now and then (steps 1020, 1260, 1320, 1530, 1590, 1650, 1830 over a 15 s run); the lattice sleeps between.

Suspect: the cell whose contact is off gives no support (no friction, no normal force) until the lattice presses a node
into the obstacle, so the car slides on that side; the lattice's press then pushes it on. Check the resting crush's
support: friction and normal from the pressed nodes while asleep, or the cell's contact back on with the dented hull
when it no longer overlaps by more than `restSlop`.

## To do

- A package test: a box obstacle resting against a damaged car's side after a side hit; the car's drift over 10 s
  stays under a few mm, the obstacle's too.
- The fix at the cause, then the game's lab van side hit settles fully (its body check now measures the share of the
  last 2 s the lattice is awake, under 20 %).
