# Gameplay objects and weapons (props set 9): spec

Fifteen assets from the asset inventory (revision 6, sections "Gameplay objects" and "Weapons and gear"), with their
variants. Set id `gameplay`. Built like sets 1 to 6 (demos/props-set: the modelling command API on the mesh kernel,
run.mjs checks, catalog.mjs export). Phase 1: this spec only. No builder code before the user approves it.

The truth is museum collections (the Met's collection API, the V&A's API, the Mary Rose Trust, the Danish National
Museum), coin and cartridge standards, a military human-engineering standard and the published dimensions of firearm
classes. Generic: no real coin's design, no maker's design, logo, marking or model name. A firearm takes the median
proportions of its class (five pistols, three revolvers, four rifles), never one model's outline.

Every number has a source or is marked **(chosen)**. "Read" means I read the page, the API record or the document text;
"snippet" means only a search summary was seen (weaker, and it says so); "secondary" means a retailer, a replica maker or
an encyclopaedia. Sources: section 8. Scratch notes and downloaded texts: `/tmp/claude-0/s/766870173900/scratchpad/gameplay/`.

**The lesson of set 4.** The rocks passed every check and still looked wrong on the GPU (soft dough, painted stripes).
So each asset below has a **"Reads as real"** list: the few things a viewer must see at a glance (silhouette, bevels,
fullers, grip wraps, edge highlights, details at their real size), and **reference photos** with the proportions to
compare in the GPU review. A model is not done until those read on the GPU sheets, whatever the numbers say.

## 0. The set

### 0.1 What is in, and why

Picked by the inventory's scores (section "Most needed": coin 21; sword, pistol and rifle 19; bow 14; key, shield and
locked door 12; gem 11; potion and checkpoint 9; health pack 8; lever, pressure plate and battle axe 7; ammo box 2), the
moving parts the task names (lever, plate, crate lid, pistol slide, revolver cylinder, rifle bolt), and what can be
grounded in a measured original.

| # | Id | Asset | Inventory id, score | Why |
| --- | --- | --- | --- | --- |
| 1 | `coin` | coin: gold (default), silver, token | `coin`, 21 | the top gameplay asset; mint specifications |
| 2 | `gem` | cut gem: round brilliant (default), emerald cut | `gem`, 11 | Tolkowsky's published proportions (1919) |
| 3 | `key` | iron warded key | `key`, 12 | the Met's padlock-with-key pair (53.216.7) |
| 4 | `padlock` | iron box padlock with its key | `key` / `locked-door`, 12 | "a key and a lock": the same museum pair; the right key turns in it (a measured check) |
| 5 | `lever` | wall lever with a quadrant | `lever`, 7 | moving part; MIL-STD-1472F lever figure |
| 6 | `pressure-plate` | floor pressure plate | `pressure-plate`, 7 | moving part; MIL-STD-1472F pedal travel |
| 7 | `potion` | potion flask (default) and vial | `potion`, 9 | DIN ISO 1773 flask sizes |
| 8 | `ammo-can` | steel ammunition can, .50 class | `ammo-box` 2 / `health-pack` 8 | crate with a moving lid; a real standard can |
| 9 | `sword` | longsword (default), arming sword (= shortsword) | `sword`, 19 | Met swords 2006.564 and 07.53.2; Oakeshott typology |
| 10 | `katana` | katana with its hilt (no scabbard) | `sword` (variant katana), 19 | Met blades: nagasa and sori; Met tsuba |
| 11 | `round-shield` | Viking-age round shield | `shield`, 12 | Trelleborg and Gokstad shields |
| 12 | `longbow` | English longbow with arrow (variants: drawn, arrow alone) | `bow` 14, `arrow` 5 | Mary Rose bows and arrows |
| 13 | `pistol` | full-size semi-automatic pistol, generic | `pistol`, 19 | five service pistols' published sizes |
| 14 | `revolver` | medium-frame double-action revolver, generic | `pistol` (variant revolver), 19 | cartridge standard and three revolvers |
| 15 | `bolt-rifle` | bolt-action service rifle, generic | `rifle`, 19 | four service rifles' published sizes |

The shortsword is the `sword` builder's `arming` variant, not its own folder (open question 4; catalog need 3 exports
it as its own catalog item). The arrow is the `longbow` builder's `arrow` variant the same way.

**Deferred, and why.** Musket and flintlock (the lock, frizzen and pan are a set of their own; Brown Bess and
Charleville numbers are read, section 8, so it is next); checkpoint flag (the street set's flagpole covers the pole and
the flag; a checkpoint is its variant later); battle axe (score 7, the lowest of the candidates); health pack (open
question 8); jump pad and spikes (scores 14 and 11, but level mechanics with no measured original). Open question 1
offers swaps.

Ids: none of the fifteen exists in demos/props-set (checked 2026-12-18). Helpers shared by these builders live in
`gameplay-kit/kit.mjs` (not an asset, like `castle/kit.mjs`): the loft and ribbon meshes (0.4), the mass and balance
checks (2.2), the hand frame (0.3).

### 0.2 Frame and origins

Metres, y up, front +z, the model's left +x (as every set). Two kinds of origin:

- **Things that lie or stand** (coin, gem, key, padlock, pressure plate, potion, ammo can): origin on the ground at the
  centre of the footprint, as every earlier set. The lever is a wall item (`meta.origin: 'wall'`: the back plate's
  face on z = 0, centred on x).
- **Held weapons** (sword, katana, shield, longbow, pistol, revolver, bolt rifle): origin at the **grip point** in the
  **hand frame** (0.3), so a game parents the model to a hand bone with no offset (open question 2). Each also carries a
  `rest` anchor: the transform that lays it on the ground for a prop (the sword flat, the pistol on its side).

### 0.3 The hand frame and sockets (game attachment)

A socket is a named point and frame (parts.md). Every held item has `grip`; some have more.

| Socket | On | Point | Frame |
| --- | --- | --- | --- |
| `grip` | every held item | the centre of the closed fist: on the grip's axis, at the middle finger (one hand breadth, 90 mm **(chosen)**, below the guard on a one-hand grip; the centre of the front hand's place on a two-hand grip) | +y along the grip axis from the little finger towards the index finger; +z out of the knuckles (the blade's true edge, the muzzle's side of the grip, the shield's face, the arrow's flight); +x = y × z |
| `support` | longsword, katana, bolt rifle | the second hand: the longsword's pommel end of the grip, the katana's lower tsuka, the rifle's fore-end | same convention |
| `tip` / `muzzle` | blades / firearms | the point of the blade; the muzzle's centre, +z along the bore | for trails, VFX, raycasts |
| `eject` | pistol, revolver (crane open), bolt rifle | the ejection port's centre, +x out of the port | shell VFX |
| `nock` | longbow | the nocking point on the string | for the arrow |
| `rest` | every held item | — | the model-to-ground transform for a lying prop |

Exported (catalog need 2) as an empty node `socket-<name>` under each LOD's root, with its translation and rotation, and
in the manifest's `anchors` (an empty field today). A run.mjs check (need 1) proves each socket point is inside its host
part (the grip point inside the grip) and that `grip` is the origin with an identity frame.

### 0.4 How the curved parts are built (and the kernel bugs)

- **Blades, bow limbs, the katana's curve** are lofts: rings of a computed section (diamond, lenticular, with fullers
  and edge bevels in the section itself, not cut by booleans) along a computed centre line, brought in with `import`
  (OBJ), as the sack's body is. Width, thickness and section change along the length (distal taper, profile taper); a
  `sweep` with `radii` cannot do that (it scales width and thickness together).
- **Grip wraps** (the longsword's cord-and-leather grip, the katana's tsuka-ito, the bow's string serving) are ribbons
  computed on the grip's own surface with an analytic frame (the surface normal), brought in with `import`. Never a
  `sweep` along a helix (its frame twists: known bug).
- **Rotated parts** are baked (`applyTransform`) before the export `join` (known bug: `join` misplaces members with a
  rotation) and before any bounds are measured (known bug: stale bounds of a turned object).
- **Boolean cutters** (chambers, ejection ports, keyholes, ward slots, screw holes) reach at least 2 mm past every face
  they cut (known bug: slivers on shared faces).
- **Moving parts keep a running clearance** (0.15 to 0.3 mm, as real mechanisms do) from the parts they slide or turn
  against; where they truly bear face to face (a slide on its rails), the pair is declared `touches` (known bug: the
  motion check reports false clashes for unions that touch face to face).
- **Fine features** are sized above `inspect`'s 0.01 mm rounding: reeding, serrations and ward slots are 0.3 mm or more.

## 1. Gameplay objects

### 1.1 coin: gold coin (variants: `silver`, `token`; `rest: flat | edge`)

| | Value | Source |
| --- | --- | --- |
| Gold (default) | Ø 32.70 mm, 2.87 mm thick at the rim, 33.931 g, 22 kt (91.67% Au, 3% Ag, 5.33% Cu), reeded edge | the 1 oz bullion class: American Gold Eagle 1 oz (Wikipedia table, read); Krugerrand 1 oz 32.77 × 2.84 mm, 33.930 g, 22 kt, 180 reeds (Wikipedia table, read) |
| Gold density | 17.73 g/cm³ (K22 with copper and silver) | Wikipedia, Fineness, density table (read): K22 916/1000, "copper and silver" 17.73 |
| Gold volume | 33.931 / 17.73 = **1.914 cm³** (derived): the flat disc of the rim's size would hold 2.410 cm³, so the fields are sunk and the relief is low | derived |
| Reeds | 180 | Krugerrand (read) |
| Silver | Ø 40.6 mm, 2.98 mm, 31.103 g of 0.999 silver, reeded | American Silver Eagle infobox (read); silver 10.49 g/cm³ (Wikipedia, Fineness, read) → 2.965 cm³ (derived) |
| Token | Ø 26.49 mm, 2.00 mm, 8.1 g, plain edge, golden manganese brass | Sacagawea dollar infobox (read). Brass density 8.5 g/cm³ **(chosen, not read)** |
| Rim, relief | rim 1.2 mm wide **(chosen)**; field 0.35 mm below the rim on each face **(chosen, then set by the volume check)**; relief up to 0.25 mm above the field **(chosen)**; beaded border of 120 dots inside the rim **(chosen)** | — |
| Design | generic: obverse an eight-pointed star in a ring; reverse a wreath of 2 × 9 leaves **(chosen)**. No text, no portrait, no real coin's device | the brief: no real currency imagery |

Parts as built: `blank` (a lathe of the coin's half section: rim, sunk field, edge; a coin is struck from one blank, so
one part), `reeds` (the reeded edge as the blank's own outline: the lathe's outer edge replaced by a computed ring of
180 grooves 0.3 mm deep **(chosen)**, one mesh with the blank), `device-obv`, `device-rev` (the relief: computed low
meshes set 0.05 mm into the field, `allowOverlap` with that depth). The token has a centre hole variant `holed` (Ø 5 mm
**(chosen)**: real tokens are often holed).

**Reads as real:** a raised rim that catches a bright ring of light on both faces; the sunk field reading darker
inside it; the fine reeding breaking the edge highlight into a ribbed line; relief so low it shows only in grazing
light (a game coin's thick embossing reads as a toy). Thickness to diameter 1 : 11 (gold), 1 : 13.6 (silver).

**Reference photos:** Wikimedia Commons, Category:American Gold Eagle and Category:Krugerrand (edge-on and face
shots: rim width, reed pitch, relief height); British Museum, a Venetian gold ducat (21 mm, 3.5 g: Wikipedia, Ducat,
read) for the "old gold coin" look of the `rest: edge` pickup.

Params: `metal` (gold, silver, token), `rest` (`flat` lying, origin under the centre; `edge` standing on its edge,
for spinning pickups), `scale` (1; open question 3). Slots: `gold`, `silver` (new), `brass` (token). Moving: none (a
game spins the root). Sockets: none.

### 1.2 gem: cut gem (variants: `cut: brilliant | emerald`; colours)

| | Value | Source |
| --- | --- | --- |
| Brilliant | diameter 100; table 53.0; total depth 59.3; crown 16.2; pavilion 43.1; pavilion angle 40°45′, crown (bezel) angle 34°30′ | Tolkowsky, *Diamond Design* (1919), "Best Proportions of a Brilliant" (archive.org text, read) |
| Facets | 57 or 58: 33 on the crown (table, 8 star, 8 bezel, 16 upper girdle), 24 on the pavilion (8 mains, 16 lower girdle), the culet optional | Wikipedia, Brilliant (gemstone cut) (read) |
| Girdle | 2% of the diameter, faceted in 32 **(chosen)** (Tolkowsky's ideal had none; real stones keep one) | Wikipedia (read): "the girdle and culet … are cut from the ideal brilliant" |
| Emerald cut | step cut: a rectangle with cut corners, 3 rows of steps on the crown and 3 on the pavilion **(chosen)**, length : width 1.40 **(chosen within 1.30 to 1.50, retailers, snippet)**, corners 15% of the width **(chosen)** | Wikipedia, Diamond cut, "Step cuts" (read): rectilinear facets parallel to the girdle, corners truncated |
| Size | 20 mm across the girdle **(chosen)**: a large museum stone (a 1 ct round is about 6.5 mm: not read); `size` param | open question 3 |

Parts: `stone` (one computed faceted mesh, flat shaded: smooth angle 1°, every facet a plane). A gem is one piece.

**Reads as real:** crisp planar facets with hard edges (never smoothed), the table a large flat octagon, the 8-point
star pattern round it, the pavilion's long kites meeting at the culet; a thin girdle band; the depth (59% of the
width) so it is not a flat button. Colour from the slot, sparkle from the facets.

**Reference photos:** Tolkowsky (1919) figs. 35 to 37 (archive.org, `diamonddesign00tolk`: the section and the facet
plan); Smithsonian NMNH, the Hope Diamond page (a large cushion brilliant); Wikimedia Commons, Category:Emerald cut
gemstones.

Params: `cut`, `size`, `color` (`diamond` → `crystal`, `emerald` → `emerald`, `amethyst` → `amethyst`, `ruby`,
`sapphire` → `crystal` with a colour override through `params.slotColors`: no new slot). Moving: none. Sockets: none.

### 1.3 key: iron warded key (variants: `large`, `brass`)

| | Value | Source |
| --- | --- | --- |
| Length | 0.139 m | Met 53.216.7a, b, "Padlock with Key", German, 17th–18th c., steel: key L. 5 1/2 in. (13.9 cm) (Met API, read) |
| `large` | 0.161 m | Met 53.216.6a, b, dated 1783: key L. 6 3/8 in. (16.1 cm) (read) |
| Form | an oval bow (ring) with a small pierced hole, a collar, a round solid shank, a flat bit with ward slots | V&A O380788 (read): "the key is with a solid oval bow pierced with a small circular hole"; V&A O384554 and O384146: "the key has an open bow" (read) |
| Sizes | bow 0.040 × 0.032 m outside, 7 mm thick; shank Ø 8 mm; collar Ø 11 mm; bit 18 mm long (radial) × 15 mm (along the shank) × 3 mm thick; two ward slots 1.5 mm wide **(all chosen; to compare in the V&A photos)** | — |

Parts as built: `bow` (a computed oval ring with a rounded section, its hole), `collar`, `shank` (a lathe; the bow and
collar forged on: `touches`), `bit` (a plate on the shank's end, the ward slots cut through it, cutters 2 mm past both
faces). Lying flat on its bit's side (origin under the key's centre); `grip` anchor at the bow.

**Reads as real:** the open oval bow (a negative space) larger than the bit; a slim round shank with a turned collar;
a flat, rectangular bit with clean ward slots that show as dark notches; forged edges softened (2 mm bevel on the bow,
0.5 mm on the bit). Not a cartoon key: the bit is small, the shank long (bow : shank : bit about 0.29 : 0.58 : 0.13 of
the length, **(chosen)**, checked against the V&A photos).

**Reference photos:** V&A O384554 and O380788 (padlocks with their keys); V&A O384146; the Met's 53.216.7 has no image.

Slots: `steel-dark` (`brass` variant: `brass`). Moving: none on its own (it turns in the padlock).

### 1.4 padlock: iron box padlock with its key (pose: open)

| | Value | Source |
| --- | --- | --- |
| Height | 0.133 m overall | Met 53.216.7a: padlock H. 5 1/4 in. (13.3 cm) (read) |
| Form | a box body "rectangular running into a point below", a hinged loop (shackle), an ornamental key escutcheon | V&A O380788, Sussex, 17th c. (read) |
| Comparison | 15.9 × 10.8 × 9.2 cm (V&A O384554, German 17th c.); 15.2 × 9.5 × 9.8 cm (V&A O384146) (read) | |
| Sizes | body 0.085 wide × 0.045 deep × 0.080 to the point **(chosen from the V&A proportions)**; shackle an iron bar 10 × 8 mm **(chosen)**, hinged on a pin at one top corner, its free end dropping into a slot in the top plate | — |

Construction (as such locks are made, **(chosen layout)**): a front and back plate riveted to a bent side band (the
box), the escutcheon (keyhole plate) on the front, inside a fixed ward (a curved plate concentric with the keyhole) and
a spring bolt that catches the shackle's free end. The key (the `key` module placed with `b.place`, at this lock's
size) sits in the keyhole.

Parts: `plate-front`, `plate-back`, `band`, `rivet-*` (LOD 0), `escutcheon` (its keyhole cut through the front plate
and the escutcheon), `ward` (inside, visible through the keyhole), `bolt`, `shackle`, `hinge-pin`, `key/*` (placed).

**Reads as real:** the pointed shield-shaped body, its plates' thickness at the edges (2 mm iron with 1 mm bevels),
rivet heads round the band, the dark keyhole with real depth, the heavy shackle. Hand-forged: never a modern
laminated padlock shape.

**Reference photos:** V&A O380788 (the shape), V&A O384554 and O384146 (proportions: height to width 1.47 and 1.60;
the default is 0.133 / 0.085 = 1.56).

Moving: the `key` turns 0 to 90° about its shank (`b.moves`), its bit passing the ward through the slots; the
`shackle` turns 0 to 100° about its hinge pin (pose `open`, after the key's turn). Slots: `steel-dark`.

### 1.5 lever: wall lever with a quadrant (pose: thrown)

A puzzle and dungeon lever built as real hand levers are: an iron back plate fixed to the wall, a quadrant (a slotted
arc) with a notch at each end, the lever on a pivot pin, a spring catch on the lever that drops into a notch, and a
wooden grip. The form follows the railway signal lever (catch handle and quadrant) **(chosen precedent)**; the sizes
follow the human-engineering standard.

| | Value | Source |
| --- | --- | --- |
| Grip | Ø 40 mm **(chosen within 38 to 75 mm for a hand grasp)**, 120 mm long **(chosen)** | MIL-STD-1472F, Figure 18 "Lever" (read): diameter, hand grasp, minimum 38 mm, maximum 75 mm |
| Travel | ±30° from the vertical; pivot to grip centre 0.35 m, so the grip travels a 0.35 m chord **(chosen)** | MIL-STD-1472F, Figure 18 (read): displacement forward, one hand, maximum 360 mm |
| Resistance | not modelled (9 to 135 N for one hand, a game value) | MIL-STD-1472F Figure 18 (read) |
| Plate, quadrant | back plate 0.14 × 0.36 × 0.012 m with 4 bolts; quadrant 12 mm thick, its arc slot 14 mm wide; notches 10 mm deep **(chosen)** | — |

Parts: `plate`, `bolt-*` (4, `b.part` fasteners), `quadrant`, `pivot-pin`, `lever` (a tapered flat bar 30 × 12 mm at
the pivot to 25 × 10 at the grip **(chosen)**), `grip` (a lathe on the lever's end), `catch` (a sliding block on the
lever: in its notch at rest), `catch-handle` (the squeeze handle beside the grip, LOD 0 and 1).

**Reads as real:** the quadrant's arc with its two notches (the lever visibly locks), the iron's thickness and bevels,
the bolts into the wall, a turned wooden grip; the lever tapering towards the grip.

**Reference photos:** MIL-STD-1472F Figure 18 (the lever's dimensions, drawing); Wikimedia Commons, Category:Lever
frames (signal box levers: catch handle, quadrant, notch); a third photo to choose in phase 2 (a wall-mounted hand
lever).

Moving: `lever` turns −30 to +30° about the pivot (x axis, `b.moves`), `grip`, `catch` and `catch-handle` attached.
Pose `thrown`: +30°. Slots: `steel-dark`, `wood-raw`. Origin: `meta.origin: 'wall'`, the plate's centre on z = 0.

### 1.6 pressure-plate: floor pressure plate (pose: pressed; variant `stone`)

| | Value | Source |
| --- | --- | --- |
| Travel | 20 mm **(chosen within 13 to 65 mm)** | MIL-STD-1472F, Figure 21 "Pedals" (read): displacement, normal operation, minimum 13 mm, maximum 65 mm |
| Size | plate 0.60 × 0.60 m **(chosen: larger than a boot sole; one stride lands on it)** in a frame 0.70 × 0.70 m | — |
| Frame | surface-mounted: a steel frame 30 mm high with a 45° ramp on its outer edges **(chosen)**, so it sits on any floor | — |
| Plate | 8 mm steel chequer (raised lozenges 2 mm high, 25 × 8 mm, at 30 mm pitch **(chosen; the tread standards were not read)**), resting on four springs; at rest its top is 20 mm above the frame's top, pressed it is flush | — |

Parts: `frame` (four ramped bars mitred at the corners), `base` (the floor tray), `spring-*` (four coil springs: real
geometry, LOD 0), `plate`, `tread` (the lozenges, one mesh on the plate, LOD 0 only: 2 mm is under a pixel at 6 m).
Variant `stone`: a stone slab 60 mm thick in a stone kerb, no tread, for fantasy levels **(chosen)**.

**Reads as real:** the gap round the plate (a 5 mm dark reveal, **(chosen)**), the plate standing proud of the frame
at rest, the frame's ramped edges, the tread's lozenge rhythm at close range.

**Reference photos:** Wikimedia Commons, Category:Checker plates (the lozenge pattern); MIL-STD-1472F Figure 21; a
safety mat product photo to choose in phase 2 (frame and ramp edging).

Moving: `plate` (with `tread`) slides down 0 to 20 mm (`b.slides`); pose `pressed`. Slots: `steel-dark`, `steel-galv`
(springs); `stone` (variant).

### 1.7 potion: potion flask (variants: `vial`; colours health, mana, stamina)

| | Value | Source |
| --- | --- | --- |
| Flask | flat-bottom narrow-neck flask, 100 mL: outside Ø 64 mm, height 110 mm, neck Ø 26 mm, beaded rim | DURAN narrow-neck round-bottom 100 mL, DIN ISO 1773 (faust.ch listing via search, snippet: 26 mm neck, 110 mm, 64 mm); the flat-bottom flask is the same family (DWK page blocked) |
| Wall | 1.2 mm glass **(chosen)** | — |
| Cork | tapered cork 24 → 20 mm, 25 mm long, 15 mm of it in the neck **(chosen)** | — |
| Fill | 70% of the inside volume **(chosen)** | — |
| `vial` | a test tube 16 × 150 mm with a rounded bottom and a cork **(chosen; ISO 4142 not read)** standing in a small turned wooden foot **(chosen)** | — |

Parts: `glass` (one lathe: outside, over the beaded rim, down the inside: a hollow vessel), `liquid` (a closed lathe of
the inner profile up to the fill line, 0.3 mm inside the glass: no shared faces), `cork` (a lathe; seated in the neck:
`touches`), `string` (a twine binding round the neck, a closed ring, LOD 0).

**Reads as real:** glass with thickness at the rim and base (a bright rim line, a thick base); the liquid's meniscus
line inside the round body; the cork standing proud of the rim with its taper; the narrow neck to body ratio (26 : 64).

**Reference photos:** DWK DURAN flat-bottom flask, 100 mL, product photo (dwk.com, 217112404); Science Museum Group
collection, a laboratory flask (to pick in phase 2); a Met or V&A apothecary bottle (to pick).

Slots: `glass`, `liquid` (new, colour per variant: health red, mana blue, stamina green), `wood-end` (cork, colour
override). Moving: none. Origin: on the ground (it stands on its flat base).

### 1.8 ammo-can: steel ammunition can, .50 class (pose: open)

| | Value | Source |
| --- | --- | --- |
| Outside | 11.75 × 6.00 × 7.125 in (298 × 152 × 181 mm), the handle adding 0.25 in | alloutdoor.com M2A1 FAQ (snippet, secondary); a retailer lists 12 × 6.152 × 7.375 in (snippet). To verify against the drawing (not found) |
| Inside | 11.125 × 5.688 × 6.813 in | same (snippet) |
| Empty mass | about 5.2 lb (2.36 kg) | same (snippet) |
| Build | pressed steel body with a rolled rim; a lid with a rubber gasket in its channel, hinged on one end by a removable hinge, latched on the other by a cam lever; a folding wire handle on the lid | Wikipedia, Ammunition box (read): "a rubber gasket is commonly found in the hinged lid"; layout **(chosen, from photos)** |
| Paint | olive drab `#4b5320` **(chosen; no colour standard read)**; stencil left blank (no markings) | — |

Parts: `body` (a hollow box 1.2 mm steel **(chosen)**, stiffening ribs pressed in its sides, its rim), `lid` (a pressed
tray), `gasket` (rubber, in the lid's channel), `hinge-*` (the knuckles on body and lid, the pin), `latch` (the cam
lever), `latch-keeper`, `handle` (a bent rod), `handle-clip-*`.

**Reads as real:** the pressed ribs on the long sides, the lid's overhang and channel, the chunky latch lever on the
end, the folding handle lying flat, rounded corners (6 mm radius **(chosen)**), the gasket's black line when open.

**Reference photos:** Wikimedia Commons, Category:Ammunition boxes (M2A1 class side and end views); the Wikipedia
article's M19A1 photo; a third side-on photo to pick in phase 2.

Moving: `lid` turns 0 to 110° about the hinge pin (`b.moves`; the handle and gasket attached); `latch` turns 0 to 90°
about its pivot; `handle` turns 0 to 90°. Pose `open`: latch 90°, lid 110°. Slots: `steel-paint` (OD colour override),
`rubber`, `steel-dark` (hinge pin, latch pivot). Open question 8: the first-aid variant.

## 2. Weapons

### 2.1 sword: longsword (default) and arming sword (`arming`, the shortsword)

The blade forms follow Oakeshott's typology (Wikipedia, Oakeshott typology, read: type descriptions, cross-sections,
fullers, grips). The sizes and masses come from two Met swords whose records were read through the Met API.

| | Longsword (default) | Arming sword (`arming`) | Source |
| --- | --- | --- | --- |
| Original | Met 2006.564, hand-and-a-half sword, probably German, ca. 1400–1430, steel and copper alloy | Met 07.53.2, sword, Western European, possibly 12th–early 13th c., iron | Met collection API (read) |
| Overall | 1.248 m | 0.959 m | same: L. 49 1/8 in. (124.8 cm); L. 37 3/4 in. (95.9 cm) |
| Blade | 0.978 m | 0.816 m | L. of blade 38 1/2 in. (97.8 cm); 32 1/8 in. (81.6 cm) |
| Guard (cross) | 0.254 m | 0.171 m | Met 14.25.1196, hand-and-a-half sword, 15th c.: W. 10 in. (25.4 cm) (read; 2006.564 has no width); 07.53.2: W. 6 3/4 in. (17.1 cm) (read) |
| Mass | 1.560 kg | 1.158 kg | Wt. 3 lb. 7 oz. (1560 g); 2 lb. 9 oz. (1158 g) (read) |
| Type | Oakeshott XVIa **(chosen; open question 5)**: a flat blade tapering steadily to an acute point, a fuller over its upper third, a ridge towards the point; grip for one and a half hands | Oakeshott X: a broad flat blade, a wide shallow fuller nearly to the rounded point; grip about 9 cm; cross 18–20 cm, square in section, tapering to its tips | Wikipedia, Oakeshott typology (read) |
| Grip | 0.20 m between guard and pommel **(chosen within 15 to 30 cm)** | 0.095 m | Wikipedia, Longsword infobox (read): grip 20–30 cm; Oakeshott X (read): about 9 cm |
| Blade width at the guard | 0.045 m **(chosen; the RA IX.1106 replica: 43.3 mm, secondary)** | 0.050 m **(chosen)** | kultofathena listing of the licensed replica of Royal Armouries IX.1106 (read; replica, secondary) |
| Thickness | 7.5 mm at the guard to 2.5 mm at 50 mm from the point **(chosen, then set by the mass check)**; replica 9.4 to 3.1 mm (secondary) | 5.0 to 2.0 mm **(chosen, set by the mass check)** | same |
| Fuller | 0.32 of the blade, 12 mm wide, 1.5 mm deep at its middle **(chosen)** | 0.85 of the blade, 22 mm wide, 1.2 mm deep **(chosen)** | Oakeshott (read): XVIa "a shorter fuller (usually 1/3)"; X "a very wide and shallow fuller … fading just before the point" |
| Point of balance | 70 to 110 mm from the guard (pass band) | reported (no source read) | replicas of RA IX.1106 3 1/4 in (83 mm) and IX.915 92–94 mm (sellers' pages, secondary) |
| Pommel | wheel pommel Ø 55 mm, 25 mm thick, its faces recessed **(chosen)** | Brazil-nut pommel 50 × 40 × 22 mm **(chosen)** | Oakeshott (read): X and XIII pommels "Brazil-nut or disk" |

Construction as built: the blade and its tang are one forging; the tang passes through the guard (a slot), through the
grip core and through the pommel, and is peened over a small block on top. The grip is a wooden core (two halves round
the tang), bound with cord risers and covered in leather.

| Part | How it is built | Contact |
| --- | --- | --- |
| `blade` | a loft (0.4) from the shoulders to the point: the section XVIa lenticular with a fuller down to 0.32, then a flattened diamond with a central ridge to the point; X lenticular with the wide fuller; every section has an edge flat 0.3 mm **(chosen)** and a secondary edge bevel 2 mm wide **(chosen)** so the edges catch a bright line | the guard's lower face (`touches`, at the shoulders) |
| `tang` | a tapering bar 14 → 8 mm wide, 5 mm thick **(chosen)**, from the shoulders through the guard, grip and pommel | inside them: `allowOverlap` with each, and a verify (2.2) that the tang runs the full length inside |
| `guard` | a bar tapering to its tips, square section 14 → 9 mm **(chosen)**, slightly faceted ends; a slot for the tang | on the blade's shoulders |
| `grip-core` | a lathe of an elongated barrel (waisted for the hand-and-a-half grip: Wikipedia, Longsword, read: XVIIIb "often waisted"), oval 30 × 24 mm **(chosen)** | between guard and pommel (contacts along y) |
| `riser-*` | 3 cord rings under the leather (longsword), 2 (arming) **(chosen)**: low ridges 1.5 mm high | on the core |
| `grip-wrap` | the leather cover as a computed skin 1.2 mm over the core and risers, with a seam down the back and a binding twist at each end **(chosen)** | on the core (`touches`) |
| `pommel` | wheel (longsword): a lathe with recessed faces and a chamfered rim; Brazil-nut (arming): a computed mesh | on the grip's top |
| `peen` | the tang's end peened over a 10 × 10 × 4 mm block **(chosen)** | on the pommel's top |

**Reads as real:** (1) the silhouette: a long blade tapering to a sharp point, a cross much wider than the blade (25 :
4.5 cm on the longsword), a grip that is visibly a hand and a half; (2) the fuller as a dark groove with two bright edge
lines that fade out a third of the way down, then a ridge line running to the point; (3) the edge bevels as two thin
bright lines along each edge; (4) the cord risers under the leather; (5) the peen on the pommel; (6) proportions of
the cross: square section, tapering arms, sharp-edged but not razor (1 mm bevels). The blade is never a flat plank.

**Reference photos:** Met 2006.564 (`images.metmuseum.org/CRDImages/aa/original/DP146428.jpg`, 3 more views):
overall to blade to cross; Met 14.25.1196 (`DP-15647-003.jpg`): cross width 25.4 cm against 122.9 cm overall; Met
07.53.2 (`LC-07_53_2-001.jpg`) for the arming sword: fuller width, Brazil-nut pommel. Met 32.75.225 (`DT759.jpg`,
ca. 1400, 102.2 cm, blade 81.3 cm, 1673 g; its record also lists widths of 8.89 and 23.5 cm without saying of what) as
the held-out photo.

Params: `type` (`longsword`, `arming`), `blade`, `grip`, `guard` lengths within the types' ranges; `blade: XVIa |
XVIIIa | XIIIa` (open question 5). Slots: `steel-polished` (new: the blade, tang, guard, pommel, peen), `leather` (new),
`rope` (risers; hidden under the leather at LOD 0, they shape it). Sockets: `grip` (one hand below the guard),
`support` (the longsword's lower grip), `tip`, `rest`. Moving: none.

### 2.2 How the mass and the balance are checked (both swords, the katana)

`b.verify` with real geometry: the sword is cut into 40 slabs across its length (each slab a box intersected with a copy
of each part, `measure` volume: 6 significant figures, fine for 5 cm³ slabs), each slab's mass from its parts' volumes ×
density (steel 7.85, wood 0.65, leather 0.90, cord 1.2 g/cm³ **(chosen)**), then the total mass and the point of
balance from the guard. Pass marks in section 4.

### 2.3 katana: katana with its hilt (koshirae without the scabbard)

| | Value | Source |
| --- | --- | --- |
| Nagasa (cutting edge) | 0.724 m | Met 36.25.1677, blade for a katana, 14th c.: L. of blade 35 11/16 in. (90.6 cm), L. of cutting edge 28 1/2 in. (72.4 cm), D. of curvature 13/16 in. (2.1 cm) (read). The Met's katana blades: cutting edges 62.4 to 80.8 cm, curvature 0.96 to 3.0 cm (25 records, read) |
| Definition | blade longer than 2 shaku (60.6 cm); late 14th–15th c. blades 70 to 73 cm | Wikipedia, Katana (read) |
| Sori | 0.021 m, the deepest point of the back from the chord, centred a little towards the hilt (`torii-zori`, **(chosen)**) | Met 36.25.1677 (read) |
| Nakago (tang) | 0.182 m = 0.906 − 0.724 (derived from the same record) | derived |
| Section | shinogi-zukuri: an elongated pentagon to hexagon, ridge line (shinogi), a yokote line where the point begins | Wikipedia, Katana (read) |
| Width, thickness | motohaba 31 mm, sakihaba 21 mm, kasane 7.0 mm at the machi to 5.0 mm **(chosen)** | — |
| Kissaki | chu-kissaki, 32 mm long **(chosen)** | — |
| Tsuba | Ø 76 mm, 5 mm thick, iron, a round plate with a tang hole and two side holes (hitsu-ana) | Met 38.25.7, tsuba, Diam. 3 in. (7.6 cm), thickness 3/16 in. (0.5 cm) (read); Met object 25672, a tsuba of Diam. 8.4 cm, 0.5 cm (read) |
| Tsuka | 0.25 m **(chosen within 24 to 30 cm, sword sellers, snippet)**, oval 32 × 25 mm **(chosen)**, wood core covered in same (ray skin), wrapped in flat silk cord (tsuka-ito) 10 mm wide **(snippet: 7 to 10 mm)** in a diamond (hineri-maki) pattern, 9 diamonds each side **(chosen)** | Wikipedia, Japanese sword mountings (read): fuchi, kashira, menuki, mekugi, same-kawa, tsuka-ito, seppa, habaki |
| Mass | reported (no source read) | — |

Parts: `blade` (loft along the curved centre line: ha, shinogi-ji, mune; the hamon is a material line and is left out:
flat colours only), `nakago` (with its `mekugi-ana`, a hole cut 2 mm past both faces), `habaki` (a wedge collar,
brass), `seppa-1`, `tsuba`, `seppa-2`, `fuchi` (collar), `tsuka-core` (wood), `same` (the ray-skin panel, 0.8 mm skin
with a nodular surface as small domes at LOD 0 **(chosen)**), `ito` (the wrap: two counter-wound flat ribbons computed
on the tsuka's surface (0.4), crossing to leave diamond windows where the same shows), `menuki-*` (two small ornaments
under the wrap, generic), `kashira` (pommel cap, the ito laced through it), `mekugi` (a bamboo peg through tsuka and
nakago).

**Reads as real:** the continuous curve of the back from tang to point (sori 2.1 cm over 72 cm, never a bent plank);
the ridge line (shinogi) as a crisp highlight running into the yokote; the diamond windows of the wrap with white ray
skin in them; the round tsuba with its seppa and the brass habaki flashing at the blade's base; the slight swell of the
tsuka and its oval section.

**Reference photos:** Met X.11, blade and mounting (`images.metmuseum.org/CRDImages/aa/original/sfsbx11s2.JPG`: L.
105.5 cm, blade 89.1, edge 70.2, curvature 2.1 cm); Met 07.109.4 (`DT217427.jpg`: L. 109.8 cm, edge 69.9, curvature
1.65 cm); Met 38.25.7 tsuba (`38.25.7_001apr2014.jpg`).

Slots: `steel-polished` (blade), `steel-dark` (tsuba, fuchi, kashira, seppa), `brass` (habaki, menuki), `rope` (ito,
colour override black), `ivory` (new: same), `wood-raw` (mekugi). Sockets: `grip` (the upper hand, below the tsuba),
`support` (the lower hand), `tip`, `rest`. Moving: none. Variant `saya` (the scabbard) later.

### 2.4 round-shield: Viking-age round shield

| | Value | Source |
| --- | --- | --- |
| Diameter | 0.80 m | Danish National Museum, shields (read): the Trelleborg shield, pine, "a diameter of around 80 cm"; Gokstad 94 cm; most round shields 75 to 90 cm (Wikipedia, Viking Age arms and armour, read) |
| Boards | 7 planks, 8 mm thick at the centre thinning to 5 mm at the rim | "Looking for the evidence" shields page (read, secondary; citing henrikkarll.dk for Trelleborg); the edge taper starts about 6 cm from the rim (Warming 2023, as reported by sciencenorway.no, read) |
| Boss | hemispherical iron boss (Rygh 562 class): Ø 140 mm over the flange, 100 mm without, 60 mm high **(from finds: Birka Bj 581 13.5 cm and 6 cm, Kyrkhus 14.2 / 10.2 cm; sagy.vikingove.cz, snippet)**; 5 rivets through the flange **(chosen within 4 to 8, same, snippet)** | — |
| Grip | a wooden handle across the centre hole on the back, "somewhat less than half the shield" long (0.36 m **(chosen)**), its middle rounded for the fist | Trelleborg, same page (read, secondary); the boss "covers the hole in the wood where a warrior grasps the handle" (sciencenorway.no, read) |
| Hole | 0.11 m round **(chosen: the Trelleborg hole is "somewhat oval", no size)** | — |
| Facing | rawhide over the front, holes round the rim for its stitching; painted | Warming 2023 via sciencenorway.no (read): perforations "probably used to fasten rawhide"; Gokstad shields yellow and black, Trelleborg red and white (read) |
| Rim | a rawhide binding over the edge, stitched every 25 mm **(chosen)** | Wikipedia, Viking Age arms and armour (read): "reinforced their shields with leather or, occasionally, iron around the rim" |

Parts: `board-1` … `board-7` (each a plank cut to the circle with the taper as its section, butted edge to edge:
`touches`), `hole` (cut through the middle boards, cutter 2 mm past both faces), `facing` (rawhide 1 mm over the front,
painted in two halves: `facing-red`, `facing-white` as Trelleborg **(chosen)**), `rim` (a sweep round the edge, C
section), `stitch-*` (LOD 0), `boss` (a lathe: dome, neck, flange), `rivet-*`, `grip` (the handle: a computed bar,
rounded in its middle, tapering flat at its ends where it is nailed), `nail-*` (LOD 0), `grip-wrap` (leather on the
handle's middle, LOD 0 and 1).

**Reads as real:** the boss's dome standing 6 cm proud with a bright rim on its flange; the board joints as fine lines
across the face (the facing is thin: they show), the rim binding's rolled edge and its stitches; the back: raw planks,
the grip bar, nail heads; the shield thinner at the edge (the rim reads 7 mm with the binding, not 20).

**Reference photos:** Danish National Museum, Trelleborg shield page (en.natmus.dk shields); Wikimedia Commons,
Category:Gokstad ship shields (the yellow and black reconstruction); a reconstruction with rawhide facing (Warming,
sciencenorway.no article photos).

Slots: `wood-raw` (pine colour override), `paint-red`, `paint-white` (the facing halves), `leather` (rim, grip wrap),
`steel-dark` (boss, rivets, nails). Sockets: `grip` (the middle of the handle; +z out of the face), `rest` (lying face up).
Moving: none.

### 2.5 longbow: English longbow and arrow (variants: `drawn`, `arrow`)

| | Value | Source |
| --- | --- | --- |
| Length | 1.98 m (the Mary Rose bows' average); range 1.839 to 2.113 m | Mary Rose Trust, longbows and arrows (read): "The length varies from 1,839mm to 2,113mm"; Wikipedia, English longbow (read): "average length of 1.98 m" |
| Section | D-shaped, about 35 mm wide and 33 mm deep at the centre | Mary Rose Trust (read) |
| Taper | constant through the handle 0.10 m each side of the centre, tapering to 22 mm wide near the tips and 13 mm at the nocks **(chosen; a forum's taper scheme, snippet)** | — |
| Wood | yew: sapwood on the back (5 mm **(chosen)**), heartwood belly | Wikipedia, English longbow (read): "the preferred material … was yew" |
| Nocks | horn nocks on both tips, 40 mm long **(chosen)**; one horn nock was recovered | Mary Rose Trust (read) |
| String | linen or hemp, Ø 3 mm **(chosen)**; brace height 0.15 m (the traditional fistmele) **(chosen)** | — |
| Draw | 0.76 m draw length (`drawn` pose) | Mary Rose Trust (read): predicted draw lengths 712 to 762 mm; Wikipedia (read): "the majority having a draw length of 76 cm" |
| Arrow | total 0.80 m **(chosen within 667 to 880 mm, most 715 to 845)**, poplar shaft Ø 11 mm **(chosen)**, three goose fletchings 0.18 m **(chosen)**, a self nock with a horn insert, a bodkin head 0.06 m **(chosen within 5 to 15 cm)** | Mary Rose Trust (read): lengths, "feathers of geese or swans", poplar; Wikipedia (read): heads add 5 to 15 cm |

Parts: `back` (sapwood) and `belly` (heartwood): two lofts sharing the interface surface (one stave, two woods: the
loft is split by a computed surface, so no faces coincide), `nock-top`, `nock-bottom` (horn, a lathe each, the limb's
tip set into them), `string` (a computed tube from nock to nock, straight when braced, two straight runs to the nocking
point when drawn), `serving` (the string's wrapped middle, LOD 0), `arrow/*` (shaft, nock, fletching ×3, bindings,
head), placed on the string at the nocking point.

The bend (`drawn`): each limb bends as a curve whose curvature follows its stiffness (∝ width × depth³ of the section)
**(chosen: a beam bending model, not a simulation)**; the string's length stays the same in both poses (a verify).

**Reads as real:** the long, slim D section with the flat back and round belly (not a round stick); the two-tone yew
(pale back, orange belly) visible along the sides; the even taper to small horn nocks; a thin string with a brace gap of
a fist; the arrow's three fletchings at 120°, cut low, and the dark bodkin head.

**Reference photos:** Mary Rose Trust, longbows and arrows page (bows, arrows, the arrow spacers); Wikimedia Commons,
Category:Mary Rose longbows; the Wikipedia infobox photo "Self-yew English longbow, 6 ft 6 in (1.98 m)".

Slots: `wood-raw` (yew heartwood override), `wood-end` (sapwood override; the arrow shaft), `ivory` (horn: colour
override), `rope` (string), `fabric-b` (fletching), `steel-dark` (head). Sockets: `grip` (the handle's middle; +z towards
the target), `nock`, `rest`. Moving: the string and limbs are posed, not animated (`drawn` is a pose and a variant).
Variant `arrow`: the arrow alone, lying (origin on the ground).

### 2.6 pistol: full-size semi-automatic pistol (generic)

Class figures (Wikipedia infoboxes, read): Beretta 92 217 mm long, barrel 125, 950 g; SIG P226 196 × 140 × 38.1 mm,
barrel 112, 964 g; CZ 75 206.3 × 138 × 32.6 mm, barrel 120; HK USP 194 × 135 × 32 mm, barrel 108; M1911 216 mm, barrel
127. Four of the five have an exposed hammer and separate grip panels.

| | Value | Source |
| --- | --- | --- |
| Length | 0.205 m | the class median of 194, 196, 206.3, 216, 217 mm is 206.3; 205 **(chosen)** |
| Height | 0.138 m (slide top to magazine base) | median of 135, 138, 140 |
| Width | 0.034 m over the grip panels; slide 0.024 m **(chosen)** | median of 32, 32.6, 38.1 → 32.6; 34 **(chosen)** with panels |
| Barrel | 0.118 m | median of 108, 112, 120, 125, 127 is 120; 118 **(chosen)** |
| Grip angle | 18° from the bore's normal **(chosen)** | — |
| Cartridge | 9 × 19 mm: 29.69 mm overall, bullet Ø 9.01 mm, case base 9.93 | Wikipedia, 9×19mm Parabellum infobox (read) |
| Slide travel | 0.034 m: the cartridge's length plus 4 mm, so a round can feed **(derived, chosen margin)** | derived |
| Magazine | double stack, 15 rounds **(chosen)**, its base plate below the grip | — |
| Mass | 0.95 kg class (reported, not checked: the solid model has no internal cavities) | Beretta 950 g, P226 964 g (read) |

Parts as built: `frame` (receiver and grip frame in one: dust cover, trigger guard, magazine well as an opening, the
beavertail), `slide` (its ejection port an opening 34 × 11 mm cut 2 mm past, rear cocking serrations 12 grooves at
2.5 mm pitch **(chosen)**, front sight dovetail), `barrel` (visible at the ejection port as the chamber hood and at the
muzzle as a crown 1 mm inside the slide's face), `recoil-guide` (its end under the muzzle), `grip-panel-l`,
`grip-panel-r` (each with a fine chequered field as a computed lozenge surface at LOD 0 and one screw), `trigger`,
`hammer`, `slide-stop`, `safety` (a frame lever), `magazine` (body and base plate), `sight-front`, `sight-rear`
(dovetailed, `touches` in their dovetails), `pin-*` (frame pins, LOD 0).

**Reads as real:** the slide's long, flat-sided block with bevelled top edges (2 mm) over a frame narrower at the
dust cover; the dark ejection port with the brass-free barrel hood inside; the cocking serrations as a crisp ribbed
patch; the trigger guard's open loop (negative space); the grip's rake (18°) and the hammer's spur standing above the
slide line; the muzzle's real bore (9 mm) seen from the front. Matte black finish with edge wear left to materials.

**Reference photos:** Wikimedia Commons categories of the class members (Category:CZ 75, Category:Beretta 92,
Category:SIG Sauer P226: pick one right-side profile each in phase 2, at least one solved for the slide-to-grip ratio);
no museum record with a photo was reachable (Smithsonian and IWM pages blocked).

Slots: `steel-dark` (slide, frame, barrel, small parts), `plastic-hdpe` (grip panels, colour override near-black),
`brass` (none at rest). Sockets: `grip` (the centre of the grip frame at the middle finger; +y up the grip's rake, +z
forward), `muzzle`, `eject`, `rest`. Moving: `slide` slides back 0 to 34 mm (`b.slides`, the barrel attached for its
first 3 mm **(chosen: the tilting barrel is simplified to moving with the slide)**), `trigger` turns 0 to 12°, `hammer`
turns 0 to 60°, `magazine` slides down 0 to 120 mm. Pose `locked-back`: slide back 34 mm.

### 2.7 revolver: medium-frame double-action revolver, six shots (generic)

| | Value | Source |
| --- | --- | --- |
| Barrel | 4 in (0.102 m) | S&W Model 10 infobox: "standard 4 in barrel", about 34 oz (read) |
| Length | 0.235 m **(chosen)** | 4 in K-frame lengths 8.87 in (225 mm) and 9.9 in (251 mm) (retailers, snippet) |
| Cartridge | .38 Special: overall 1.550 in (39.37 mm), case 1.155 in, rim Ø .440 in (11.18 mm), rim .058 in, case base .379 in (9.63 mm) | Wikipedia, .38 Special infobox (read) |
| Cylinder | 6 chambers; Ø 36 mm **(1.4 in, snippet, secondary)**; length 40.0 mm (≥ 39.37 **(derived)**); chambers on a 11.5 mm radius (between the web needed between chambers, 1.5 mm, and the outer wall, 1.5 mm: **derived**); 6 flutes | Wikipedia, Smith & Wesson Model 10 (read): "6-round cylinder" |
| Gap | cylinder to barrel 0.15 mm **(chosen)** | — |
| Swing-out | the cylinder on its crane swings out to the left (+x), 80° **(chosen)** | — |

Parts: `frame` (with its top strap, the window for the cylinder, the trigger guard), `barrel` (with its forcing cone and
the front sight ramp, an under-lug shroud for the ejector rod **(chosen)**), `cylinder` (chambers and flutes cut by
booleans, cutters 2 mm past), `crane`, `ejector-rod`, `ejector-star` (LOD 0), `cylinder-latch`, `hammer`, `trigger`,
`stock-l`, `stock-r` (wood grips with one screw), `sight-front`, and the rear sight as a groove in the top strap.
`round-*` (six cartridges' rims seen at the cylinder's back: variant `loaded`).

**Reads as real:** the cylinder's six chambers seen from the front and its flutes (dark scallops) from the side; the
gap line between cylinder and barrel; the hammer's spur and the curved trigger in its round guard; the wooden stocks'
grain-coloured panels; the frame's window round the cylinder with a running clearance.

**Reference photos:** Met 2019.444a (`images.metmuseum.org/CRDImages/aa/original/DP-19201-002.jpg`: a double-action
revolver, L. 29.5 cm, barrel 15.2 cm, for the frame and cylinder proportions); Wikimedia Commons, Category:Smith &
Wesson Model 10 and Category:Ruger GP100 (class profiles; pick in phase 2).

Slots: `steel-dark`, `wood-raw` (walnut override), `brass` (`loaded` rims). Sockets: `grip`, `muzzle`, `eject` (the
cylinder's back face, crane open), `rest`. Moving: `cylinder` turns about its own axis in 60° steps (checked at 30°
and 60°: clear of the frame window), `crane` turns 0 to 80° about its pivot (cylinder attached), `hammer` 0 to 45°,
`trigger` 0 to 25°. Pose `open`: crane 80°.

### 2.8 bolt-rifle: bolt-action service rifle (generic, Mauser pattern)

Class figures (Wikipedia infoboxes, read): Karabiner 98k 1110 mm, barrel 600, 3.7–4.1 kg; Rifle No. 4 Mk I 44.45 in
(1129 mm), barrel 25.2 in (640 mm), 9.06 lb (4.11 kg); M1903 Springfield 43.2 in (1097 mm), barrel 24 in (610 mm),
8.7 lb; Mosin–Nagant M91/30 1232 mm, barrel 730 mm, 4 kg.

| | Value | Source |
| --- | --- | --- |
| Length | 1.110 m | the class median of 1097, 1110, 1129, 1232 is 1119.5; 1110 **(chosen, the 98k's)** |
| Barrel | 0.600 m | median of 600, 610, 640, 730 is 625; 600 **(chosen with the length)** |
| Cartridge | 7.92 × 57 mm: 82.00 mm overall, rim Ø 11.95 mm | Wikipedia, 7.92×57mm Mauser infobox (read) |
| Bolt | turns up 90° then draws back 0.085 m (the cartridge plus 3 mm **(derived)**); a turned-down handle with a round knob **(chosen)** | — |
| Stock | one-piece walnut stock with a semi-pistol grip, an upper handguard, two barrel bands, a nose cap, a steel butt plate **(chosen layout of the class)** | — |
| Sights | a hooded front blade on a base; a tangent rear sight on the barrel ahead of the receiver **(chosen)** | — |
| Mass | 3.7 to 4.1 kg class (reported only: the solid model has no magazine cavity or bore length check) | read (above) |

Parts: `stock`, `handguard`, `butt-plate`, `band-1`, `band-2`, `nose-cap`, `barrel` (a stepped lathe with its bore), 
`receiver`, `bolt` (body, handle, knob, safety lug, cocking piece), `trigger-guard` (with the magazine floor plate),
`trigger`, `sight-front`, `sight-hood`, `sight-rear` (base, leaf, slider), `sling-swivel-*`, `screw-*` (LOD 0).

**Reads as real:** the long, slim profile (1.11 m with a 0.60 m barrel: the stock carries half the length); the bolt
handle sticking out to the right with its round knob; the barrel bands breaking the fore-end into three; the wrist's
semi-pistol grip; the hooded front sight; wood against blued steel.

**Reference photos:** Wikimedia Commons, Category:Karabiner 98k, Category:Lee–Enfield No. 4 and Category:M1903
Springfield (right-side profiles; pick in phase 2); the Met has none in the class.

Slots: `wood-raw` (walnut override), `steel-dark`. Sockets: `grip` (the wrist), `support` (the fore-end at the front
band **(chosen)**), `muzzle`, `eject` (the open action), `rest`. Moving: `bolt` turns 0 to 90° about the bore axis
(`b.moves`), then slides 0 to 85 mm (`b.slides`) in pose `open` (turned); `trigger` 0 to 10°. Pose `open`.

## 3. Slots

Reused: `gold`, `brass`, `steel-dark`, `steel-galv`, `steel-paint`, `wood-raw`, `wood-end`, `rope`, `glass`, `rubber`,
`stone`, `crystal`, `emerald`, `amethyst`, `paint-red`, `paint-white`, `fabric-b`, `plastic-hdpe`. Per-model colour
overrides (`meta.colors`): yew heartwood `#a5532a`, sapwood `#d9c29a`, walnut `#5b3a22`, pine `#c9a46a`, ammo-can OD
`#4b5320`, tsuka-ito black `#1a1a1c`, cork `#b08a5a`, horn `#4a3b2c` **(all chosen)**. Gem colours through
`params.slotColors`.

New slots (lib.mjs, only inside `// gameplay objects and weapons (set 9)`):

| Slot | Colour | Roughness | Metalness | Other | Used by |
| --- | --- | --- | --- | --- | --- |
| `steel-polished` | `#c9ced3` | 0.18 | 1 | | blades, guard, pommel (a polished blade is not galvanised steel: different highlight) |
| `leather` | `#5a3a22` | 0.6 | 0 | | grips, shield rim and grip wrap |
| `silver` | `#d6d6d3` | 0.25 | 1 | | silver coin |
| `liquid` | `#a3122a` | 0.08 | 0 | opacity 0.85 | potion |
| `ivory` | `#e9e2cf` | 0.5 | 0 | | ray skin (same), horn nocks (override) |

Every level keeps its slots unless a drop is written in section 5.

## 4. Checks (sets 1 to 6's, plus)

Every asset: envelope, contacts, no unexpected overlaps, touching pairs only touch (Manifold intersection under 1 mm³
or thinner than 0.01 mm), closed parts face outward, triangle budget, across levels the same bounds within a pixel, the
same slots (or a declared drop), LOD 1 ≤ 0.5 and LOD 2 ≤ 0.2 of LOD 0's triangles; things that lie on the ground (min
y = 0); held weapons: the `grip` socket at the origin with an identity frame, and every socket inside its host (need 1).
Every check is seen to fail once on a planted fault before it is trusted (review.md).

| Asset | Checks and pass marks |
| --- | --- |
| coin | diameter 32.70 / 40.60 / 26.49 ±0.05 mm (`sectionWidth` at mid thickness); rim thickness 2.87 / 2.98 / 2.00 ±0.02 mm (landmark); **volume = mass ÷ density**: gold 1.914 cm³, silver 2.965 cm³, token 0.953 cm³, each ±3% (`measure` volume of the union); 180 reeds (count of outer-edge vertex pairs at mid thickness, from `inspect`); relief below the rim on both faces (the faces' highest points under the rim, landmark) |
| gem | girdle diameter = `size` ±0.05 mm; table width 53.0% ±0.5; crown height 16.2% ±0.3, pavilion depth 43.1% ±0.3 (landmarks); pavilion and crown angles 40.75° and 34.5° ±0.2° (from the vertices of one main facet, verify); 57 facets (planar faces counted after merging coplanar triangles, verify); emerald cut: length / width 1.40 ±0.01 |
| key | length 0.139 ±0.5 mm (`large` 0.161); bow, collar, shank, bit forged together (touches); the bit's ward slots are openings 1.5 mm wide through the bit |
| padlock | height 0.133 ±0.5 mm; the shackle's free end sits in its slot at rest (touches); **the right key turns**: the placed key turns 0, 30, 60, 90° and passes the ward (motion clear), and a key without slots (a planted fault) clashes with the ward; the shackle turns 0 to 100° clear (pose `open`); the keyhole is an opening through the front plate and escutcheon |
| lever | grip Ø 40 mm (`sectionWidth`; 38 ≤ Ø ≤ 75 by the standard); the lever turns −30, 0, +30° clear of the plate and quadrant; the grip's chord over the travel ≤ 0.360 m (verify from the grip's two end positions); the catch sits in a notch at both ends (touches) |
| pressure-plate | plate top 0.020 ±0.5 mm above the frame top at rest, flush ±0.5 mm when pressed (pose); slides 0, 10, 20 mm clear; the reveal round the plate 5 ±0.5 mm (`gapsOver` / openings); the frame's ramps meet the ground (contact) |
| potion | outside Ø 64.0 ±0.5 mm and height 110 ±1 mm; inside volume ≥ 100 mL (verify from the inner profile, as the amphora); the liquid 70% ±3 of it; the cork seated in the neck (touches) and the liquid inside the glass without touching it (clear by 0.3 mm: real intersection 0) |
| ammo-can | 298 × 181 × 152 mm (the body, ±1 mm; the handle on top); the lid closes on the gasket and the gasket on the body's rim (touches); the lid turns 0, 45, 90, 110° clear (latch open); the latch turns 0 to 90° clear; the handle folds flat (0°) and stands (90°) clear |
| sword | overall 1.248 / 0.959 m ±2 mm; blade 0.978 / 0.816; cross 0.254 / 0.171; grip length; blade width at the shoulders 45 / 50 mm (`sectionWidth`); fuller depth and its end at 0.32 / 0.85 of the blade (verify on sections); the tang runs through guard, grip and pommel and ends under the peen (verify: its intersection with each is its full length inside); **mass 1.560 / 1.158 kg ±8%**; **point of balance 70 to 110 mm from the guard** (longsword; arming reported) (2.2) |
| katana | cutting edge 0.724 ±2 mm (chord from the machi to the tip); sori 21 ±1 mm (the back's deepest point from the chord); tsuba Ø 76 ±0.5 mm, 5 mm thick; tsuka 0.250; the mekugi passes through tsuka and nakago (an opening in each, and the peg in both: real intersection); the ito ribbons lie on the tsuka (touches) and leave 9 diamond windows each side (verify: windows counted as same patches not covered); mass and balance reported (2.2) |
| round-shield | diameter 0.800 ±1 mm; board thickness 8.0 at the centre and 5.0 at the rim ±0.2 mm (`sectionWidth` along y on a board); 7 boards edge to edge (touches, `gapsUnder` 0.5 mm); boss Ø 140 / 100 mm and 60 mm proud of the facing; the hole is an opening 0.11 m and the grip spans it; the boss covers the hole (a probe through the hole from the front hits the boss) |
| longbow | length 1.980 ±2 mm (nock to nock, braced: chord); section 35 × 33 mm at the centre ±0.5 (`sectionWidth`); brace height 0.150 ±2 mm; the string touches both nocks; **the string's length is the same braced and drawn** ±1 mm (verify); drawn: the nocking point 0.760 ±5 mm from the back of the handle; the arrow's nock on the string (touches); arrow 0.80 m, fletchings at 120° ±1° |
| pistol | 205 × 138 × 34 mm ±1; barrel 118 ±0.5 (landmark on the barrel part); bore Ø 9.0 (opening through the muzzle); the slide slides 0, 17, 34 mm clear of the frame and its parts (the rails as `touches`); the ejection port is an opening ≥ 29.69 mm long; the magazine slides out 0 to 120 mm clear; trigger and hammer turn clear; the grip panels sit on the frame (touches); sights in their dovetails (touches) |
| revolver | length 0.235 ±1 mm; barrel 0.102 ±0.5; cylinder Ø 36.0 and length 40.0 ±0.1; 6 chambers, each an opening ≥ 9.65 mm through the cylinder; cylinder-to-barrel gap 0.15 ±0.05 mm (`gapsOver` 0.10); the cylinder turns 30° and 60° clear in the frame window; the crane swings 0 to 80° clear (the cylinder attached); hammer and trigger turn clear |
| bolt-rifle | length 1.110 ±2 mm; barrel 0.600 ±1 (muzzle to the receiver face); the bolt turns 0 to 90° clear, then (pose `open`) slides 0 to 85 mm clear of the receiver; the bolt's travel ≥ 82.0 mm (the cartridge); bands and nose cap round the stock and barrel (touches); sights on the barrel (touches) |

### 4.1 GPU review (the set 4 lesson)

On the GPU host, never software rendering (kernel-pipeline.md). For each asset: the six orthographic views in flat
silhouette, front and rear 3/4, close-ups of the junctions the parts tables name (the guard on the blade, the peen, the
tsuba stack, the boss flange, the nocks, the slide on the frame, the cylinder gap, the bolt in the receiver), each
moving part at both ends of its travel, each level at its switch distance, and the "Reads as real" list answered as
yes/no questions from the renders. The reference photos are compared side by side at the same view; where a photo is a
clean side profile (the swords, the firearms, the bow), its camera is solved (PnP on known points: the overall length,
the cross's tips, the muzzle, the grip's base) and the outline overlap (IoU) and the feature-line distance are scored,
with one photo per asset held back as a test (SKILL.md gate 2). A 1.8 m figure for scale in the set scene: a sword at
the hip, the bow standing beside it, coins and a gem on a table.

## 5. LOD budgets (to measure)

Switch distances (run.mjs): max(6, 3 × diagonal) and max(18, 9 × diagonal); 1 px = 0.000863 × distance. Every asset
here has a diagonal under 2 m, so every one switches at 6 m (1 px = 5.2 mm) and 18 m (1 px = 15.5 mm). Small things
are a few pixels at 6 m: they ship one or two levels.

| Asset | Diagonal | Levels | LOD 0 | LOD 1 | LOD 2 | What goes |
| --- | --- | --- | --- | --- | --- | --- |
| coin | 0.046 m | 3 | 2.5k | 300 | 50 | LOD 1: reeds, beads and relief (0.3 mm: 0.06 px at 6 m) → a 32-sided blank with rim and field; LOD 2: a 12-sided disc. The coin is 6 px across at 6 m |
| gem | 0.02 | 1 | 150 | | | under 1k; facets are the identity |
| key | 0.15 | 2 | 1.2k | 400 | | LOD 1: ward slots (1.5 mm) closed, segments halve |
| padlock | 0.17 | 3 | 3k | 1.2k | 400 | LOD 1: rivets, ward and inner bolt (inside); LOD 2: the key's bit, the escutcheon as a raised plate |
| lever | 0.6 | 3 | 1.5k | 600 | 150 | LOD 1: bolts' threads, the catch handle; LOD 2: the catch, the quadrant's notches; bolts as studs |
| pressure-plate | 0.85 | 3 | 12k | 300 | 100 | LOD 1: tread lozenges (2 mm high) and springs (`steel-galv` dropped: hidden under the plate, under a pixel at 6 m between plate and frame); LOD 2: the frame as one ramped ring |
| potion | 0.13 | 2 | 1.5k | 500 | | LOD 1: the twine binding, lathe segments halve; the liquid stays (it is the colour) |
| ammo-can | 0.38 | 3 | 3k | 1k | 300 | LOD 1: hinge knuckles merge, ribs stay (5 mm, 1 px: they hold the side's shading); LOD 2: ribs, gasket (`rubber` dropped: closed lid hides it), handle as a flat bar |
| sword | 1.27 | 3 | 5k | 1.5k | 450 | LOD 1: the wrap's seam and bindings, risers become the leather's shape only, edge bevels merge into the section (2 mm: under a pixel at 6 m); LOD 2: the fuller as a darker flat band in the section (4 rings along the blade), the pommel 8-sided; `rope` dropped at LOD 1 (risers inside the leather) |
| katana | 1.03 | 3 | 9k | 2.5k | 600 | LOD 1: same-gawa nodules, menuki, seppa merge into the tsuba; the ito's diamonds stay as ribbons with fewer samples; LOD 2: the ito as a banded skin (two ribbons of 6 samples per turn), `ivory` kept as the windows' colour |
| round-shield | 1.14 | 3 | 5k | 1.2k | 300 | LOD 1: stitches, nails, the grip wrap; LOD 2: boards as one disc with the plank lines as 2 mm grooves dropped (1 px), boss 12-sided, rivets gone |
| longbow | 1.99 | 3 | 3k | 1k | 300 | LOD 1: serving, arrow bindings; LOD 2: the string as a 4-sided bar, the fletchings as one fin each; the back and belly stay two parts (the two-tone yew is the identity) |
| pistol | 0.25 | 3 | 7k | 2k | 500 | LOD 1: pins, serrations (2.5 mm: 0.5 px), chequering; LOD 2: sights as blocks, trigger and hammer kept (silhouette), magazine merged under the grip |
| revolver | 0.27 | 3 | 7k | 2k | 500 | LOD 1: ejector star, screws; flutes stay (they are its silhouette from the side); LOD 2: chambers as 6 dark discs 1 mm deep, flutes as 6 flats |
| bolt-rifle | 1.13 | 3 | 8k | 2.5k | 700 | LOD 1: screws, rear-sight slider, swivel rings; LOD 2: bands as raised rings on one stock part, sights as blocks |

What every level keeps (identity anchors): the coin's rim; the gem's facets; the key's open bow; the padlock's shackle;
the lever's quadrant arc; the plate's gap; the potion's neck and liquid; the can's lid and latch; the swords' cross and
fuller line; the katana's curve and tsuba; the shield's boss; the bow's D section and string; the pistol's trigger guard
opening and hammer; the revolver's cylinder; the rifle's bolt handle. The budgets are estimates; section 6 will hold the
measured numbers.

## 6. As built

Phase 3, 2027-01-01, on the fixed kernel (Manifold 4.0.0, modelling-editor `ec3c4ce9`). Every asset and catalog
variant below runs `node demos/props-set/run.mjs <id> [--variant <key>]` to **ALL PASS** at every level and every
pose: 33 of 33 runs (scratchpad/gameplay/all5.log). Builders: `demos/props-set/<id>/<id>.mjs`; shared helpers:
`gameplay-kit/kit.mjs` (computed meshes brought in with `import`, ring lofts, ear-clipped caps, polygon offsets, the
coil spring, the mass and balance slabs). The phase 2 table (kernel before the fixes) is kept in git history.

### 6.1 Triangles per level (measured) and the main numbers

| Asset (variants) | LOD 0 / 1 / 2 | Spec estimate | Measured checks (selection) |
| --- | --- | --- | --- |
| coin (silver, token, holed, edge) | 4926 / 384 / 144 (silver 4910, token 3978, holed 4488 / 576 / 224) | 2.5k / 300 / 50 | volume 1.913 cm³ = 33.91 g (gold), 2.964 cm³ (silver), 0.951 cm³ (token), each level; 180 grooves and 180 crests; relief under the rim both faces |
| gem (emerald, ruby, sapphire, amethyst) | 174 (emerald 124), one level | 150 | table 53.00%, crown 16.15%, pavilion 43.10%; bezel 34.50°, main 40.76°; 57 facets + 32 girdle; emerald 1.401 |
| key (large, brass) | 900 / 324 | 1.2k / 400 | length 139.0; ward slots 1.5 mm openings through the bit |
| padlock (poses unlocked, open) | 4906 / 1242 / 962 | 3k / 1.2k / 400 | height 133.0; body 85 x 85 with a swept spike foot (V&A O380788); the key turns 30-90° clear; locked: the shackle turned 5° hits the bolt (1.1 mm³); a key without slots hits the wards (28.9 mm³) |
| lever (poses released, thrown) | 2180 / 996 / 420 | 1.5k / 600 / 150 | grip Ø 40.0; chord 348 mm (<= 360); locked at both ends; released: turns -30 to +30° clear |
| pressure-plate (stone) | 6424 / 72 / 72 (stone 3304 / 88 / 88) | 12k / 300 / 100 | plate 20.0 proud; slides 10 and 20 mm clear at every level (springs left out of the clash test: they deform); reveal 5.00 all round |
| potion (vial, mana, stamina) | 4176 / 1320 (vial 2768 / 1000) | 1.5k / 500 | Ø 64.0 x 110.0; neck 26.0; inside 139.9 mL (brim-full), liquid 98.0 mL = 70.0% |
| ammo-can (poses unlatched, open) | 2104 / 944 / 408 | 3k / 1k / 300 | lid 298 x 152, top 181; latched: the lid turned 0.5° hits the hook; unlatched the lid turns 45-110° clear |
| sword (arming) | 8694 / 2338 / 754 (arming 7362 / 2206 / 786) | 5k / 1.5k / 450 | 1248 / 959 long; blade 978 / 816; cross 185 / 171; shoulders 36 / 55 wide; grip 206; mass 1527 g (-2.1%) / 1142 g (-1.4%); balance 91 mm (70-110) / 169 mm (reported) |
| katana | 21956 / 6000 / 2648 | 9k / 2.5k / 600 | edge chord 724.0, sori 21.00; tsuba 76.0 x 5.0; tsuka 250.0; tang 182.0; ray-skin nodules in the windows (LOD 0) |
| round-shield | 12976 / 5044 / 1584 | 5k / 1.2k / 300 | Ø 800; boards 8.00 / 5.00; the hole Ø 110; boss 140 / 100, 60 proud |
| longbow (drawn, arrow) | 8498 / 3960 / 1344 (drawn 8452 / 3934 / 1326; arrow 586 / 238 / 98) | 3k / 1k / 300 | stave 1980.0 (centre line); brace height 150.0; drawn string 1951.07 both; fletchings 120.00° |
| pistol (poses cocked, locked back) | 6662 / 1730 / 1184 | 7k / 2k / 500 | 34 x 138 x 205; barrel 118.0; bore Ø 9 opening; slide 17, 34 mm clear; magazine 60, 120 mm clear |
| revolver (loaded; pose open) | 6834 / 1928 / 1168 (loaded 7602 / 2796 / 1168) | 7k / 2k / 500 | 235 long; cylinder 36.0 x 40.0; six chambers clear for Ø 9.60; cylinder 30, 60° clear with its rounds (run.mjs's own motion check) |
| bolt-rifle (poses turned, open) | 9344 / 4032 / 1854 | 8k / 2.5k / 700 | 1110 long; barrel 600; the bolt turns 30-90° clear; locked: drawn 3 mm it hits the ring |

Every level keeps LOD 1 <= 0.5 and LOD 2 <= 0.2 of LOD 0. Budgets raised in phase 3: katana LOD 0 22000 (the
nodules, 5.9k), pistol LOD 2 1300, pressure-plate stone 3500.

### 6.2 Phase 3 changes

- **Workarounds removed** (the kernel and run.mjs fixes): `turnCheck` is gone from kit.mjs and the revolver (the
  cylinder's rounds are now grandchildren in run.mjs's motion check); the pressure plate's travel is a `slides` with
  `{ignore: springs}` at every level, not pose-only; the arrow variant is on the ground (per-variant `origin`), lying
  on its hen feathers, not a grip origin in the air.
- **Finishes** (the GPU review's near-black parts): new slots `iron` #77736c r0.62 m0.75 (key, padlock, lever, shield
  boss and rivets, tsuba, fuchi, kashira, arrowhead) and `steel-blued` #414a56 r0.32 m0.85 (pistol, revolver,
  rifle). The pressure plate is galvanised chequer plate (`steel-galv`), springs `steel-dark`. Brass key stays brass.
- **Pistol reshaped**: rounded dust cover and beavertail (arcs), a separate 11 mm trigger guard, a lofted grip frame
  of superellipse sections with a palm swell, lofted panels with chequering on the curved face, a 4 mm top bevel and
  a nose chamfer on the slide. It still reads a little boxy in the 3/4 view at render distance.
- **Sword from the photo comparison**: the longsword's cross 254 -> 185 mm, shoulders 45 -> 36 mm, the 85% width 0.44
  -> 0.36 of it, wheel pommel Ø 48 x 32 mm; the arming sword's shoulders 50 -> 55 mm, 85% width 0.84 -> 0.65. The Met
  publishes only L, blade length and mass; these widths come from the solved photos below.
- **Padlock from the V&A photos** (O380788, O384554): the body runs into a pointed foot with swept sides (was a
  straight V); body 85 mm tall; shackle legs at ±34 mm.
- **Katana**: ray-skin nodules (Ø 1.4, 0.25 mm proud, 3.2 mm staggered) where the cord windows leave it bare.
- **Views**: coin and gem views framed to fill (OrbitControls' minDistance lowered, camera autoNearFar off with the
  view's near/far); the 1.8 m figure is off for items under 0.3 m and stands behind-right of the rest, out of the
  cameras' line; held items are lifted (sword, katana 0.25 m, shield 0.42, bow 1.0, guns 0.08-0.12, lever 0.25).

### 6.3 Photo comparisons (section 4.1)

Met Open Access photos (public domain), GrabCut masks, a frontal camera solved per photo (scale, roll, position:
a 2D similarity on the tip, the pommel's end and the cross tips, at the Met's L and the blade length; f = 6 H), the
model rendered on the GPU (ANGLE Metal) as a silhouette from that camera, then scored. Files:
scratchpad/gameplay/compare/ (cameras.json, scores.json, overlay-*.png, overlays.png, renders/).

| Photo | Model | Role | Reproj. RMS | IoU | Outline mean | Features (model - photo) |
| --- | --- | --- | --- | --- | --- | --- |
| 2006.564 (27966) | longsword | fit | 0.0 px | 0.823 | 1.5 mm | length -5.7, cross -1.9, blade width +0.0, pommel +1.9 mm |
| 07.53.2 (25601) | arming | fit | 25.5 px | 0.715 | 6.1 mm | cross -1.5, blade width -7.4, pommel -10.4 mm |
| X.11 (21811) | katana (blade, habaki, tang) | fit | 0.0 px | 0.843 | 1.4 mm | length +10.1, sori (with tang) -2.0 mm |
| 14.25.1196 (35888) | longsword | fit | 8.4 px | 0.330 | 15.6 mm | another type (cross 247 wide, a different blade) |
| 32.75.225 (23367) | longsword | held back | 42.7 px | 0.329 | 17.0 mm | another type (curved quillons, +156 mm cross row) |

The widths were fitted on 27966, 25601 and 21811; 35888 and the held-back 23367 are other longsword types (their
published crosses and blades differ from the model's type), so their low scores say the model is one type, not that
the fit is loose. The arming photo has a cast shadow: its mask is a fixed threshold (35) without GrabCut. No photo
was reachable for the guns, bow, shield, coin, gem, key, lever, plate, potion or ammo can (Wikimedia Commons answers
429); the V&A padlocks were compared by eye only.

### 6.4 Deviations from the spec, and why

- **Firearms' grip frame** (pistol, revolver, rifle): the origin is at the fist's centre on the grip's axis, but +y is
  the bore's normal and +z the bore, not +y up the grip's rake (0.3). The rake is built into the model. A bore-aligned
  frame is the usual firearm convention. Open for the user.
- **Sword**: see 6.2; the longsword's grip is 206 mm (it follows the overall length); the arming sword's pommel 50 x
  32 x 24 mm (spec 40 tall). Thickness solved for the mass and balance: longsword 9.25 mm at the shoulders, arming
  6.75 mm (capped at 7), so the arming sword balances at 169 mm (reported).
- **Padlock**: 95 mm deep (spec 45 mm), so its own 139 mm key reaches the wards: the V&A's box padlocks are 9.2 and
  9.8 cm deep.
- **Lever**: the quadrant is an edge-notched arc plate; the lever stands out of the wall.
- **Ammo can**: the hinge pin is below the skirt's edge and outside it; LOD 2 drops the gasket and the pins.
- **Potion**: the inside is 139.9 mL brim-full (the nominal 100 mL is to the neck).
- **Gem**: the girdle is 2% at its thinnest, 3.8% at the corners; it stands on its culet.
- **Katana**: the over cord stays lifted over its whole crossing; the cords stand 0.35 mm off the skin.
- **Longbow**: the 1.98 m is along the stave's centre line (braced chord 1943 mm, reported); the arrow's nock slot is
  9 mm deep.
- **Pistol**: the hammer cocks through 75°; the slide's travel is checked in pose `cocked`.
- **Revolver**: grip raked 22°; LOD 2 shows no chambers.
- **Bolt rifle**: stock and handguard are one outline split at y = -4 mm; LOD 2 leaves out the lugs.

### 6.5 Not done

- Photos for the assets listed in 6.3; the revolver's one photo (2019.444) is a 6 in top-break, proportions only.
- The pistol could still be less boxy (the 3/4 view); the coin's LOD 2 diameter is across the 12-gon's corners.

## 7. Needs from the shared tools

Kept additive and small; nothing changes for sets 1 to 8 (each earlier model is run again after the change and must
give the same numbers):

1. **lib.mjs.**
   - The five new SLOTS (section 3), inside the set 9 block.
   - A `socket(name, host, position, {y, z})` method on the Builder: records `this.sockets` (about 5 lines); `place`
     leaves sockets out (a placed module's sockets are its own). Without it, run.mjs and catalog.mjs have no common
     place to read sockets from.
2. **run.mjs.**
   - `meta.origin: 'grip'`: skip the on-the-ground and centred-footprint rows; instead check that the `grip` socket is at
     (0, 0, 0) with an identity frame.
   - For every socket with a host: a 1 mm probe cube at the socket must intersect the host (the point is inside the
     part).
   - About 20 additive lines; models without sockets are untouched.
3. **catalog.mjs.**
   - A `gameplay` entry in `SETS`.
   - Each socket as an empty child node `socket-<name>` of the LOD root (translation, rotation, `extras.socket`), and the
     manifest's `anchors` filled (the field exists and is empty today).
   - A `variant` key on a props entry, so a variant is exported as its own catalog item (the shortsword, the arrow, the
     vial). It builds with `meta.variants[key].params` and reads `tmp/props-set/<id>/<key>/`, where run.mjs already
     writes variants. This also serves set 5's unexported variants (strongbox, dressel-20).
   - About 30 additive lines.
4. **facets.mjs** (scripts/sample-assets, on `master`): `category` has no value for weapons or pickups. Add `weapon`
   and `pickup` (open question 6). This file is outside the worktree: the parent session makes that change.
5. Nothing in the kernel. The known bugs are planned around (0.4).

Phase 2 runs beside the roads-and-rail and home-interior agents in the same worktree. This set writes only its own
folders (the fifteen ids and `gameplay-kit/`), this spec, its block in lib.mjs SLOTS, and the additive lines above. The
lib.mjs, run.mjs and catalog.mjs changes are made once, early, and announced to the parent session, so the other agents
can rebase on them.

## 8. Sources

Read (text fetched; the raw files are in the scratch folder):
- Tolkowsky, M., *Diamond Design* (1919), archive.org `diamonddesign00tolk` (full text): "Best Proportions of a Brilliant".
- MIL-STD-1472F, *Human Engineering* (1999), denix.osd.mil (PDF text): Figure 18 "Lever", Figure 21 "Pedals".
- The Met collection API (collectionapi.metmuseum.org, objects): 2006.564 (27966), 14.25.1196 (35888), 07.53.2 (25601),
  25.188.12 (32782), 32.75.225 (23367), 36.25.1677 (24353), X.11 (21811), 07.109.4 (22101), 91.2.57 (21890), 38.25.7
  (29512), 25672, 53.216.6 (27507), 53.216.7 (27508), 2019.444 (788174), and 25 katana blade records (Blade for a Sword
  (Katana)). Object pages: `https://www.metmuseum.org/art/collection/search/<id>`.
- V&A collections API (api.vam.ac.uk/v2): O380788, O384554, O384146, O373761, O325387 (padlocks and keys).
- Mary Rose Trust, "Longbows and arrows": https://maryrose.org/discover/collections/the-weaponry-of-the-mary-rose/longbows-and-arrows/
- Danish National Museum, shields: https://en.natmus.dk/historical-knowledge/denmark/prehistoric-period-until-1050-ad/the-viking-age/weapons/shields/
- sciencenorway.no, Warming's Gokstad re-examination: https://sciencenorway.no/archaeology-viking-age-vikings/new-studies-are-upending-our-ideas-about-viking-shields/2203358
- "Looking for the evidence", wooden shields (secondary compilation): https://sites.google.com/site/lookingfortheevidencedarkages/home/wooden-shields
- Royal Armouries shop, licensed replica of IX.1106 (replica): https://shop.royalarmouries.org/collections/swords/products/royal-armouries-holy-roman-empire-14th-century-longsword ;
  Kult of Athena listing of the same (replica, secondary): https://www.kultofathena.com/?p=478883
- Wikipedia (raw wikitext): Quarter (United States coin), American Gold Eagle, American Silver Eagle, Sacagawea dollar,
  Krugerrand, Fineness, Ducat, Brilliant (gemstone cut), Diamond cut, Oakeshott typology, Longsword, Knightly sword,
  Katana, Japanese sword mountings, English longbow, Viking Age arms and armour, Ammunition box, Beretta 92, SIG Sauer
  P226, CZ 75, Heckler & Koch USP, M1911 pistol, Smith & Wesson Model 10, Ruger GP100, Colt Python, 9×19mm Parabellum,
  .38 Special, 7.92×57mm Mauser, Karabiner 98k, Lee–Enfield, M1903 Springfield, Mosin–Nagant, Brown Bess, Charleville
  musket, Flintlock.

Snippets only (not read; weaker): DURAN flask sizes (faust.ch, partial); M2A1 can sizes and mass (alloutdoor.com,
targetsportsusa.com, crowwholesale.com); emerald-cut length-to-width ranges (retailers); katana tsuka length and ito
width (sword sellers); shield boss sizes R562 (sagy.vikingove.cz); 4 in K-frame revolver lengths and cylinder width
(retailers); the longbow limb taper (a forum).

Blocked: usmint.gov (Cloudflare check), metmuseum.org object pages (429), gia.edu (503), dwk.com (403), the Warming
paper on tandfonline (403), DTIC ADA275086 (the M2A1 packaging report, 403), si.edu (403), the Royal Armouries
collection site (404), Wikimedia Commons API (rate limit: the photo categories are named, files to pick in phase 2).

## 9. Open questions for the user

1. **The fifteen.**
   - (a) As listed: musket, checkpoint flag, battle axe and health pack deferred **(recommended)**.
   - (b) Swap the revolver for a flintlock musket (Brown Bess class: 62 in, 46 in barrel, .75; numbers read).
   - (c) Swap the padlock for a checkpoint flag (a variant of the street flagpole).
2. **Where a weapon's origin is.**
   - (a) At the grip, in the hand frame (0.3), with a `rest` anchor for lying on the ground. A game parents it to a
     hand bone with no offset **(recommended)**.
   - (b) On the ground lying flat, like every other prop, with a `grip` socket node. The game applies the socket's
     inverse.
   - (c) Both, as a param `origin: grip | ground`.
3. **Pickup scale.** A real gold coin is 33 mm and a 20 mm gem is already a museum stone; game pickups are often ten
   times larger.
   - (a) True size, with a `scale` param that games set (default 1) **(recommended: the library's rule is real size)**.
   - (b) A game default (coin 0.1 m, gem 0.08 m), the real size as a variant.
   - (c) Two catalog items each.
4. **Shortsword.**
   - (a) The arming sword (Oakeshott X, Met 07.53.2: 0.96 m, blade 0.82) as the `sword` builder's `arming` variant
     **(recommended)**.
   - (b) A short, broad type XIV (blade about 0.65 m).
   - (c) A Roman gladius (blade about 0.5 m).
5. **Longsword blade.**
   - (a) Oakeshott XVIa: a fuller over the upper third, a ridge to the point (both lines read on the GPU)
     **(recommended)**.
   - (b) XVIIIa: a diamond section with a raised mid-rib, no fuller.
   - (c) XIIIa: lenticular with a long fuller, a spatulate point (the 13th-c. "great sword").
6. **Catalog facets for weapons and pickups.**
   - (a) Add `category: weapon` and `category: pickup` to facets.mjs **(recommended)**.
   - (b) File them under `decoration` and tag `weapon` / `pickup` as plain tags.
7. **Variants in the catalog.**
   - (a) catalog.mjs exports a named variant as its own item (need 3): shortsword, arrow, vial **(recommended)**.
   - (b) A folder per variant (more folders, duplicated builders).
8. **Health pack.**
   - (a) The ammo can only **(recommended: it is the real object the inventory's crate needs)**.
   - (b) Add a first-aid variant of the can: green with a white cross plate after ISO 7010 E003 (never the red cross
     emblem, which is protected).
   - (c) A separate wall-mounted first-aid box later.
9. **Lever.**
   - (a) A wall lever in the railway lever's form (catch handle, quadrant, notches) at the standard's hand sizes
     **(recommended)**.
   - (b) A floor lever in a one-lever ground frame.
   - (c) A knife switch (an electrical lever; a horror and sci-fi favourite).
10. **Firearm interiors.**
    - (a) The outside only: what shows through openings (the chamber hood in the ejection port, the bore at the muzzle,
      the chambers) is real geometry, the rest is solid **(recommended)**.
    - (b) Working internals (springs, firing pin, magazine follower), about 3× the triangles.

## 10. What I could not verify

- The US Mint's own specification table (Cloudflare-blocked): coin sizes come from Wikipedia's infoboxes and tables,
  which cite it; the Gold Eagle's reed count was not found (180 is the Krugerrand's).
- The ammo can's dimensions and mass are retailers' figures; the drawing and the DTIC report were not reachable.
- The DIN ISO 1773 table itself: the 100 mL flask's 64 × 110 mm and 26 mm neck are from a distributor's partial listing.
- The swords' blade widths, thicknesses and points of balance come from replicas of Royal Armouries swords sold under
  licence, not from the museum's records; the mass checks against the Met's weights are the primary control.
- The Met's object descriptions (blade section, fuller, Oakeshott type) could not be read: the pages answered 429; only
  the API's dimensions and weights were read, so the type for each Met sword is my choice, not the Met's.
- Katana width, thickness, tsuka length and ito width are chosen or from sellers; the nagasa, sori, tang and tsuba are
  from the Met.
- The Viking shield's board count and thickness are from a secondary compilation; the boss sizes are snippets.
- Longbow limb taper, brace height and arrow diameter are chosen or from a forum; length, centre section, draw length
  and arrow lengths are from the Mary Rose Trust.
- The firearms' grip angle, slide width, revolver cylinder diameter and rifle stock layout are chosen within the class;
  no museum photo of a modern pistol or bolt rifle with a record was reachable.
- No public reference photo was solved yet: the cameras are solved in phase 2.
