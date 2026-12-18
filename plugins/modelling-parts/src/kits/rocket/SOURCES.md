# Rocket kit: sources and choices

Pages opened on 2026-12-18. Formulas are ported as written in these sources; where the kit picks a proportion of its
own (a game module, not a fact about a real vehicle) it says so below.

## Formulas

| What | Where it is used | Source |
| --- | --- | --- |
| Tangent ogive: rho = (R^2 + L^2) / 2R, y = sqrt(rho^2 - (L - x)^2) + R - rho | `noseRadius('ogive')`: nose cones, booster noses, fairings | Wikipedia, "Nose cone design", Tangent ogive: https://en.wikipedia.org/wiki/Nose_cone_design |
| Haack series: theta = acos(1 - 2x/L), y = R / sqrt(pi) * sqrt(theta - sin(2 theta)/2 + C sin^3 theta); C = 0 von Karman (LD-Haack), C = 1/3 LV-Haack | `noseRadius('von-karman' / 'lv-haack')` | same page, Haack series |
| NACA four-digit symmetrical thickness: y_t = 5t (0.2969 sqrt x - 0.1260 x - 0.3516 x^2 + 0.2843 x^3 - 0.1015 x^4); -0.1036 would close the trailing edge, the standard -0.1015 leaves it 0.0105 t thick | `nacaHalfThickness`, fin sections | Wikipedia, "NACA airfoil", Equation for a symmetrical 4-digit NACA airfoil: https://en.wikipedia.org/wiki/NACA_airfoil |
| Rao thrust-optimised parabola (TOP) construction: arc of 1.5 Rt before the throat, 0.382 Rt after it to N at theta_n (x_N = 0.382 Rt sin theta_n, y_N = Rt + 0.382 Rt (1 - cos theta_n)), a parabola from N to the exit E with the slopes theta_n and theta_e; length L = f Rt (sqrt(eps) - 1 + 1.5 (sec 15 - 1)) / tan 15 for f of a 15 degree cone | `raoNozzle`, `bellLength`: the engine bell | J. M. Seitzman, AE6450 Rocket Propulsion, "Nozzle Geometries" (Georgia Tech, 2012/2018), slides 15-16: https://www.seitzman.gatech.edu/classes/ae6450/nozzle_geometries.pdf (citing Rao, Jet Propulsion 28, 1958 and J. Amer. Rocket Soc. 31, 1961) |
| theta_n and theta_e against area ratio for an 80 % bell | `raoAngles` (a table of six points, linear in between) | Read by eye (to about 1 degree) from the chart "Approximate Optimal Design Angles", slide 17 of the same notes, reproduced from Sutton, *Rocket Propulsion Elements* |
| Throat arc rules of thumb (1.5 Rt convex converging arc, 0.382 Rt diverging arc), 30 degree converging half-angle, length as a percent of a 15 degree cone | engine converging section | R. Garcia, "Making Correct Parabolic Nozzles", Reaction Research Society, 2023-01-28: https://rrs.org/tag/rao/ |
| Conical nozzle, 15 degree half-angle | booster nozzle | Seitzman, slides 6-11 (the 15 degree cone is the reference nozzle) |

The bell's parabola is built as a quadratic Bezier N, Q, E with Q where the tangent lines at N and E cross. A quadratic
Bezier is a parabola, and this one passes N and E with the slopes theta_n and theta_e, the four conditions of the
construction in Seitzman's slide 15; the test checks the end slopes.

## Proportions from real vehicles (in kind, not copied)

| Fact | Value | Source | Used as |
| --- | --- | --- | --- |
| Sounding rocket length over diameter | 0.46 m x 12.2 m (about 27), 0.44 m x 8-12 m (18-27) | Wikipedia, "Black Brant (rocket)": https://en.wikipedia.org/wiki/Black_Brant_(rocket) | the sounding rocket preset is 0.8 m x 12.4 m (about 15), stubbier for a game silhouette |
| Orbital rocket stages | 10 m stages 42 m and 25 m tall, a 6.6 m third stage 17.9 m; 111 m x 10 m overall | Wikipedia, "Saturn V": https://en.wikipedia.org/wiki/Saturn_V | the two-stage preset is 2.4 m x 49 m (about 20); its first stage tank 10 diameters |
| Blunt capsule | a frustum 3.91 m across the base, 3.23 m tall for the cone (height / base about 0.83), an ablative blunt heat shield | Wikipedia, "Apollo command and service module": https://en.wikipedia.org/wiki/Apollo_command_and_service_module | the capsule: a 1.2 D sphere-cap shield, a 30 degree sidewall by default, height / base 0.6 to 0.9 (tested) |

## The kit's own choices (game conventions)

- Diameter classes 0.8, 1.6, 2.4 and 3.2 m (multiples of 0.8 m) and one radial size, `radial`. Chosen for this kit, not
  taken from any game or vehicle.
- Stack nodes `stack-top` / `stack-bottom` on the axis, `up` +x; radial nodes `radial-out` (on tanks, a ring named
  `radial-0` ..) and `radial-in` (on boosters, fins and legs), `up` +y. The interstage's `engine` node is a
  `stack-bottom` facing down into the bay, so an engine can hang from it (an upper stage's engine, or an aft skirt
  hung on a first-stage engine).
- Engine: exit 0.84 x the class diameter, contraction ratio 3, chamber as long as it is wide, wall 1.2 % of the class
  diameter, a mount 12 % of the class diameter tall over the dome. Booster: area ratio 8, exit 0.76 x its diameter,
  ogive nose 1.6 diameters. Joint bands 0.4 % of the diameter proud of the skin; tapers 20 degrees half-angle.
- Landing legs, decoupler bolts, raceways, stringers, hatch and windows are proportioned by eye for the silhouette.
