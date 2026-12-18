# Brick kit: sources

The kit is a generic interlocking stud-brick system: the stud pitch, brick and plate heights and the stud, tube and
hole sizes are the common ones of that system, from the public references below (opened 2026-12-18). Part names,
the wheel and slope sets, the window, door and beam proportions and the presets are this kit's own.

1. Dimension list after J. Poskanzer, on the Cary Clark build FAQ: stud pitch 8 mm, brick 9.6 mm, plate 3.2 mm, stud
   5 mm x 1.7 mm, wall 1.5 mm, under-side cylinder 6.31 mm outside with a 0.657 mm wall.
   https://www.lugnet.com/~330/FAQ/Build/dimensions
2. R. Cailliau, "General Considerations" and "More Dimensions": horizontal pitch 8.0 mm, vertical pitch 9.6 mm, plate
   3.2 mm, stud 4.9 mm x 1.8 mm (measured), under-tube inside 4.9 mm, under-stud (post under one-wide parts) 3.1 mm;
   bearing hole 4.9 mm with a 6.2 mm x 0.8 mm counterbore, its centre 5.8 mm above the base of a studded beam, studless
   beams 7.4 mm thick, axle 4.8 mm, peg ring 1.6 mm wide.
   https://www.cailliau.org/en/Alphabetical/L/Lego/Dimensions/General%20Considerations/ and
   https://www.cailliau.org/en/Alphabetical/L/Lego/Dimensions/More%20Dimensions/
3. C. Bartneck, brick dimensions and measurements: a 0.2 mm gap between neighbouring bricks; 1.2 mm walls on newer
   parts (a comment there).
   https://www.bartneck.de/2019/04/21/lego-brick-dimensions-and-measurements/
4. US patent 3,005,282, "Toy building brick" (G. K. Christiansen, filed 1958, granted 1961): tubular secondary
   projections in the cavity, centred on the square of four studs, inside diameter equal to the stud diameter
   (claim 2), each stud touching the tube and the walls (three-point contact, claim 4). The tube's outside diameter
   (8 sqrt(2) - 4.8 = 6.51 mm) and the wall (4 - 0.1 - 2.4 = 1.5 mm) follow from that contact.
   https://patents.google.com/patent/US3005282A/en

## Values chosen here (no public reference used)

- Stud 4.8 x 1.7 mm (1), not the measured 4.9 x 1.8 (2): the nominal round numbers.
- Top over the cavity 1.0 mm; axle cross arms 1.8 mm wide, a cross hole 0.1 mm larger all round; studless beam
  7.8 mm wide (a brick's width), ends rounded; pin 15.4 mm long (two beams and the gap between them), collar
  6.2 x 1.6 mm sitting in both counterbores.
- Wheel sizes 18x6, 24x8, 30x14, 43x14 (tyre diameter x width, mm), rim flanges 0.6 x 0.8 mm, block tread.
- Window and door frames: jambs 1.6 mm, a plate-high head, a 1.6 mm sill on a window, a plate-high cup underneath as
  sill or threshold; pane 1 mm; door leaf 1.6 mm with 0.2 mm side and 0.1 mm top and bottom clearance.

## Algorithms

- A region with holes is meshed cell by cell as the band between two curves star-shaped about the hole's centre,
  split by rays at shared angles (a polar sweep, as a revolve samples a ring); neighbouring cells use the same angle
  set mirrored about both axes so their shared edges get the same points, and the cells are welded.
- Winding: faces are made consistent by a breadth-first walk over shared edges (each neighbour must run the shared
  edge the other way), then each connected piece is turned outwards by the sign of its volume (divergence theorem,
  as `std/geom.signedVolume`).
