# Street furniture (props set 3): spec

Twelve street assets that 8 to 11 genres of the asset inventory each need and that are not built yet (inventory,
`street`). Built like sets 1 and 2 (demos/props-set: the modelling command API, run.mjs checks, catalog.mjs export).
Generic: no brand, no logo, no maker's design; where a maker's sheet gives the size, only the size is used.

Every number has a source or is marked **(chosen)**. "Primary" means a standard, an agency or the maker; "secondary"
a retailer or a summary. Same palette and LOD rules as before; one new slot, `led` (emissive white).

## 1. The props

### 1.1 floodlight: area light mast, 30 ft

| | Value | Source |
| --- | --- | --- |
| Pole | 30 ft (9.14 m), 5 in square steel, 11 gauge (3 mm) | a 30 ft area-light pole listing (seller, secondary) |
| Base | 11.5 in square base plate, four anchor bolts on the diagonals, a concrete footing 0.6 m Ø standing 0.15 m **(chosen)** | the pole kit's bottom plate (secondary) |
| Top | a 2-3/8 in tenon, a crossarm with two LED floods 0.45 x 0.35 x 0.1 m **(chosen)**, aimed down 30° | the kit's tenon (secondary) |

Variants: `mast` (this), `wall` (later). Slot `led` on the lenses.

### 1.2 string-lights: festoon lights between two posts

| | Value | Source |
| --- | --- | --- |
| Lamps | S14 bulbs on E26 sockets, every 16 in (406 mm) | Bulbrite S14 set (maker, primary) |
| Span | 7 m between two 3 m wooden posts **(chosen)**, sag 0.4 m (a catenary) **(chosen)** | |

Parts: posts (4 x 4 in), hooks, the cable as a catenary, sockets and bulbs hanging plumb from it. A span param.

### 1.3 fuel-pump: fuel dispenser on an island

| | Value | Source |
| --- | --- | --- |
| Dispenser | 2387 mm tall, 940 mm long, 820 mm deep (a 2-product, 2-hose unit) | Gilbarco Advantage MPD sheet (maker, primary; size only) |
| Island | concrete, 3.0 x 1.2 m, 150 mm high, bull-nosed, with two steel bollards **(chosen)** | |

Parts: base cabinet, upper housing with two display panels and price windows (blank: no brand), two nozzle boots
with nozzles, two hoses hanging in a loop (a sweep), the island, bumper bollards. Variants: `modern` (this), `1950s`, `ev` later.

### 1.4 flagpole: 20 ft residential flagpole with a flag

| | Value | Source |
| --- | --- | --- |
| Pole | 20 ft (6.1 m), aluminium, tapered from 3 in to 2 in, 0.055 in wall | residential pole listings (retailers, secondary) |
| Top | a 2 in truck and a 3 in ball | same |
| Flag | 3 x 5 ft (0.91 x 1.52 m): about a quarter of the pole's height | the quarter-height rule (maker guidance, secondary) |

Parts: ground sleeve and collar, pole, cleat, halyard (a thin sweep), truck, ball, the flag as a cloth sheet with a
gentle wave **(chosen)**, plain: no country's flag (a colour param).

### 1.5 picnic-table: 6 ft picnic table (A-frame)

| | Value | Source |
| --- | --- | --- |
| Top | five 2x6 boards (1.5 x 5.5 in), 72 in long | Sawinery and Ana White plans (secondary) |
| Seats | two boards each side on 2x6 seat supports 60 in long | same |
| Heights | top at 30 in, seats at 17.5 in **(chosen within the plans' 30 in overall)** | Home Depot plan: 30 1/4 in overall (secondary) |

Parts: top boards with 1/4 in gaps, legs crossing in an A (2x6, angled), seat supports, top cleats (2x4), a centre
brace, carriage bolts at the joints (LOD 0).

### 1.6 vending-machine: cold drink vending machine (glass front)

| | Value | Source |
| --- | --- | --- |
| Size | 72 in high (1829 mm), 39 in wide, 33 in deep: within the small glass-front range (37-42 x 32-35 in) | Coca-Cola Solutions equipment sheet (maker, primary; size only) |

Parts: cabinet, a glass door with its frame and handle, shelves of cans and bottles behind the glass (simple
cylinders), a side panel with a payment column (coin slot, card reader, a small screen), a pickup bin, levelling
feet. Blank panels: no brand.

### 1.7 scaffolding: frame scaffold bay

| | Value | Source |
| --- | --- | --- |
| Frames | walk-through frames, 5 ft wide, 6 ft 4 in high **(chosen from common sizes: to verify)** | OSHA 1926.452(c): braced frames (primary, rules only) |
| Bay | 7 ft between frames, crossed braces on both sides; braces that square the frames | OSHA 1926.452(c)(1) |
| Base | base plates (or screw jacks); a deck of planks or a steel plank | OSHA 1926.451(b) |

One bay one lift high with a guardrail lift (top rail 38-45 in, OSHA 1926.451(g)(4)); bays tile along x and stack in y.

### 1.8 construction-fence: temporary mesh fence panel

| | Value | Source |
| --- | --- | --- |
| Panel | 3.5 x 2.0 m, galvanised tube frame Ø 38 mm, welded mesh 100 x 290 mm of 3.3 mm wire | UK suppliers (secondary); Jacksons (maker) for the tube and mesh |
| Feet | rubber blocks 750 x 200 x 150 mm with leg holes **(the size from a supplier, secondary)** | |
| Couplers | a clamp joining two panels' legs at the top and the foot | supplier guidance (secondary) |

Panels tile along x: each panel and a foot, the next panel's leg in the same foot. Variant `hoarding` later.

### 1.9 mailbox: curbside mailbox on a post

| | Value | Source |
| --- | --- | --- |
| Placement | bottom of the box 41 to 45 in above the road, 6 to 8 in back from the curb | USPS mailbox installation (primary) |
| Box | a traditional arched box 6.5 x 8.75 x 19 in **(chosen: USPS-STD-7's figure was not read)** | |

Parts: the box (arched top), its door on a hinge with a latch, the red flag on a pivot (moving parts), a 4 x 4 in
wooden post with an arm. Variant `post box` (a collection box) later.

### 1.10 bike-rack: inverted-U rack

| | Value | Source |
| --- | --- | --- |
| Spacing | 36 in on centre when several stand in a row | Alexandria bicycle parking guidance (agency, primary) |
| Hoop | 2 in pipe, 36 in high, 18 in wide **(chosen: APBP's own figure not read)** | |

Parts: the hoop (a sweep with two bends), two base flanges with bolts (surface mount). A row variant on 36 in centres.

### 1.11 bus-shelter: glass bus shelter

| | Value | Source |
| --- | --- | --- |
| Size | 4.2 m long, 1.6 m deep, 2.5 m high **(chosen within makers' sizes: 4220 x 1855 x 2550, 5000 x 1600 x 2500)** | NBS Source maker entries (primary) |

Parts: four posts, a roof frame and a glass (or polycarbonate) roof with a drip edge, a glass back wall, one glass
end panel, a bench, a timetable frame on the end panel, a kerb strip. Glass panels clear of the ground by 100 mm
**(chosen)**.

### 1.12 street-name-sign: street name sign on a post

| | Value | Source |
| --- | --- | --- |
| Letters | 6 in capitals (4 in allowed on local roads at 25 mph or less) | FHWA MUTCD interpretation 2(09)-... (primary) |
| Blade | 9 in high, 36 in long, white legend on green, retroreflective **(chosen; MUTCD colours)** | MUTCD 2D.45 (colours) |
| Post | 2-3/8 in round steel post, the blades at 7 ft to their bottom **(chosen: the mounting table was not read)** | |

Two blades crossed at 90° (two streets) on a cap bracket. The legend is a texture decal at LOD 0 ("MAIN ST",
"OAK AVE": generic names).

## 2. Checks (as before, plus)

- Mailbox: box bottom at 41 to 45 in; the flag and the door turn without hitting anything.
- Bike rack: two in a row 36 in on centre do not clash (tiling).
- Construction fence: panels tile 3.5 m apart and share feet without clashing.
- Scaffold: frames 7 ft apart, braces reaching both frames; bays tile along x and stack in y.
- Floodlight: pole 30 ft above the footing; the floods' faces aim 30° down.
- String lights: every bulb hangs plumb from the cable, none touches another; the cable meets both hooks.
- Picnic table: top at 30 in, seats at 17.5 in, legs on the ground; a 1.8 m figure fits between top and seat.
- Bus shelter: glass in its frames, the bench clear of the back wall, roof drains outward.

## 3. LOD budgets (to measure)

| Prop | LOD 0 | LOD 1 | LOD 2 |
| --- | --- | --- | --- |
| floodlight | 2k | 600 | 150 |
| string lights | 5k (16 bulbs) | 2.2k | 700 |
| fuel pump | 5k | 1.5k | 300 |
| flagpole | 2k | 600 | 150 |
| picnic table | 1.5k | 400 | 100 |
| vending machine | 6k (cans) | 1.2k | 200 |
| scaffolding | 3k | 800 | 200 |
| construction fence | 4k (mesh) | 800 | 100 |
| mailbox | 1k | 300 | 80 |
| bike rack | 600 | 200 | 60 |
| bus shelter | 3k | 800 | 200 |
| street name sign | 800 | 200 | 60 |

Under 1k triangles a prop ships one or two levels (as the kit). Wire mesh at LOD 1+ keeps its wires (a flat panel
pops, as the kit's railing showed) but with fewer, or the panel keeps the frame and a see-through mesh material later.

## 4. As built (all twelve pass run.mjs)

Triangles per level, measured (LOD 0 / 1 / 2; under 1k triangles a prop ships one or two levels):

| Prop | Triangles | Notes |
| --- | --- | --- |
| floodlight | 644 / 164 | the anchor bolts (steel-galv) drop at LOD 1 |
| string lights | 4360 / 2180 / 624 | sockets set down for the cable's slope; bulbs checked apart (> 0) |
| fuel pump | 2060 / 716 / 212 | hoses are a centripetal Catmull-Rom spline (lib `spline`); price windows (led) drop at LOD 2 |
| flagpole | 1044 / 468 / 192 | the origin is on the pole (`meta.originPart`), the flag flies to +x; the halyard drops at LOD 2 |
| picnic table | 1032 / 216 (824 / 216 before its boards became `timber/board` parts, 2026-12-18: 3-segment eased edges) | legs from z ±0.62 at the ground to ±0.20 under the top: my first spread (±0.70, chosen) put the leg 19 mm into the inner seat board; the real-intersection check caught it |
| vending machine | 3288 / 1304 / 160 | 48 cans; cans and shelves drop at LOD 2 (behind glass); the door turns to 100° clear |
| scaffolding | 1576 / 668 / 300 | bays tile sharing a frame (`b.tile.shared`: the next bay's a-* frame is this bay's b-*); the brace ends have eyes on the lock pins so two bays share pins; one deck at LOD 1 and 2 |
| construction fence | 1298 / 594 / 60 | the tiling unit is a panel and the foot at its +x end; the mesh drops at LOD 2 (3.3 mm wires) |
| mailbox | 336 / 156 | the door opens to 90°, the flag turns up 90°, both clear |
| bike rack | 596 / 212 | 2-3/8 in outside (a 2 in pipe's real size); two in a row 36 in apart do not touch |
| bus shelter | 264 | one level; the roof falls 100 mm from front to back (drains to the back) |
| street name sign | 420 / 196 | the legend is not there yet: `decal` has no rasteriser in Node (issues/open/props-set-catalog.md) |

Not done: scaffold stacking in y (a lift on a lift needs a bay without the guardrail lift: a param); the post box and
the fence's hoarding variant; textures (none of the three sets has any).
