# Vehicle kit: sources

What each real dimension or formula in the kit was taken from, and which numbers are the kit's own choices.
Pages opened on 2026-12-18.

## Read from sources

| What | Where it is used | Source |
| --- | --- | --- |
| NACA 4-digit section: thickness `yt = 5t (0.2969 sqrt(x) - 0.1260 x - 0.3516 x^2 + 0.2843 x^3 - 0.1015 x^4)`, two-parabola mean line with maximum camber `m` at `p`, thickness laid perpendicular to the mean line (`xu = x - yt sin(theta)`, `yu = yc + yt cos(theta)`) | `naca4`, `kit/vehicle/wing`, `kit/vehicle/propeller` | E. N. Jacobs, K. E. Ward, R. M. Pinkerton, *The Characteristics of 78 Related Airfoil Sections from Tests in the Variable-Density Wind Tunnel*, NACA Report 460, 1933, pp. 2-3 and figure 2 (NTRS 19930091108, https://ntrs.nasa.gov/citations/19930091108; the PDF was read) |
| Closed trailing edge: last thickness coefficient -0.1036 in place of -0.1015 | `naca4` | Wikipedia, *NACA airfoil*, "Equation for a symmetrical 4-digit NACA airfoil" (https://en.wikipedia.org/wiki/NACA_airfoil) |
| Tyre size designation: `[P\|LT\|T\|ST]<section width mm>/<aspect %><R\|ZR\|D\|B\|-><rim diameter in>` with a service description after; overall diameter = rim + 2 x width x aspect / 100; an omitted aspect ratio is 82; flotation sizes `<overall in>x<width in>R<rim in>[LT]` | `parseTyre`, `kit/vehicle/tyre`, `kit/vehicle/rim` | Wikipedia, *Tire code* (https://en.wikipedia.org/wiki/Tire_code) |
| Rim flange heights and widths of 5 degree drop-centre rims: flange B on diameter codes 10-13 (G 14.5 mm, B min 10.0 mm, well gauge Ha 15.0 mm), J on 14 and up (G 17.5 mm, B min 11.0 mm, Ha 17.3 mm); rim width A = width code x 25.4 mm | `B_FLANGE`, `J_FLANGE`, `kit/vehicle/rim`, the tyre's bead and lower sidewall | ISO 4000-2:2013 *Passenger car tyres and rims - Part 2: Rims*, tables 1 and 2, from the iTeh preview (https://cdn.standards.iteh.ai/samples/61085/3b39c58b26ed41a89e5b32243d51a03b/ISO-4000-2-2013.pdf); ISO 4000-2:2021 table 1 (same flange assignment, https://cdn.standards.iteh.ai/samples/78725/a28b37516ff4493dbddd433804afe2f0/ISO-4000-2-2021.pdf) |
| Measuring rim width pairings used to check the rim-width rule: P225/75R15 on 6.0 in, P225/70R15 on 6.5 in; the width grows in half-inch steps with section width and is narrower for taller series | `measuringRimWidthIn` | Tire Rack, *What is the measuring rim width for a tire* (https://www.tirerack.com/upgrade-garage/what-is-the-measuring-rim-width-for-a-tire). The page itself refused automated access; the figures are from its search-result text. 205/55R16 on 6.5 in is the common fitment. |

## The kit's own choices (game conventions, not standards)

- Grid module 0.25 m; plate a fifth of a cell (0.05 m); every grid face carries a `block-face` connector per cell.
- Rim width rule: section width x 0.70 (aspect 75 and up), 0.75 (60-70), 0.80 (45-55), 0.85 (35-40), 0.90 (below), to
  the nearest half inch. It reproduces the pairings above; the standards organisations' approved-rim tables are the
  authority for a real fitment.
- Tyre section shape (crown width 0.78 x section width, widest point at 45 % of the sidewall height), tread depths
  (road 8 mm, off-road lug 16 mm, smooth 4 mm), rib and lug layout, pitch counts.
- Hub size class `4x100` (four studs on a 100 mm circle, 19 mm nuts) for every wheel; the hub face sits 10 mm inboard
  of the tyre.
- Seat, steering wheel (0.36 m), engine (cylinder pitch 95 mm, 0.5 m wide), roll bar (45 mm tube), lamp, door,
  bonnet, roof and windscreen proportions; propeller chord and thickness distribution (NACA 44xx, 18 % to 6 %) and the
  fixed-pitch blade angle `atan(pitch / (2 pi r))` (the helix angle of a screw of that pitch).
