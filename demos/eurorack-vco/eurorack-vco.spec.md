# eurorack-vco: spec

A generic 12 HP Eurorack oscillator module (no brand, no real product's layout), built with the modelling command
API on the mesh kernel. Front-facing detail is the point: it is seen from the front and three-quarter, in a rack.

## 1. Truth (sources)

| Dimension | Value | Source |
| --- | --- | --- |
| Panel height | 128.5 mm | Doepfer A-100 mechanical spec, https://www.doepfer.de/a100_man/a100m_e.htm |
| Panel width, 12 HP | 60.60 mm (calculated 60.96) | same page, table 1 |
| Panel thickness, material | 2 mm anodised aluminium | same page |
| Mounting holes | Ø3.2 mm, centres 3.0 mm from top and bottom (122.5 mm apart), 7.5 mm from the left edge; pairs N x 5.08 mm apart; M3x6 oval-head cross screws (DIN 7985) | Doepfer page (screws, 3U); SDIY wiki Eurorack panel components (Ø3.2, 3 mm, 7.45 mm); VCV forum check of 122.5 mm |
| Knob | skirted serrated knob, line on top: Ø12.70 mm, 16.00 mm tall, 6.35 mm shaft | DigiKey, Davies Molding 1900-H listing |
| Jack | 3.5 mm mono jack, M6 x 0.5 bushing, knurled nut Ø8 mm x 1.5 mm | MOD WIGGLER forum measurements (secondary: no datasheet found) |
| LED | 3 mm (T-1) round LED, Ø3.0 mm lens | T-1 standard size |

Not sourced, chosen and marked as such: the layout of controls (a generic design on the HP grid), the gap under a
knob (1.0 mm), the PCB behind the panel (only seen from behind).

No reference photos: this is a generic design, so the checks are against the standard's numbers and the layout
drawing in section 3, not against a product photo.

## 2. Parts list (built as the real thing is)

| Part | Count | Built from | Sits on | Notes |
| --- | ---: | --- | --- | --- |
| Front panel | 1 | box 60.60 x 128.5 x 2.0, holes by boolean | the rails (origin: panel back face at z = 0) | edges 0.3 mm chamfer; anodised black |
| Mounting holes | 4 | boolean cylinders Ø3.2 | panel | at (7.5, 3.0), (7.5, 125.5), (53.22, 3.0), (53.22, 125.5) from the panel's bottom-left; 53.22 = 7.5 + 9 HP |
| Rack screws | 4 | lathe: oval head Ø5.5 x 2.0 + cross recess | panel front face, in the holes | M3x6 DIN 7985 |
| Pot shaft holes | 4 | boolean Ø7 | panel | under each knob |
| Knob | 4 | `part dial` or lathe profile: skirt Ø12.7, cap, serrations, white line | 1.0 mm above the panel, on the shaft | 1900-H style; 2 large-coarse positions, same knob |
| Jack hole | 6 | boolean Ø6 | panel | |
| Jack | 6 | lathe: knurled nut Ø8 x 1.5 (knurl), bushing Ø6 x 0.8 proud, bore Ø3.5 | panel front face | nut sits on the panel |
| LED | 1 | lathe: Ø3 dome, 2 mm proud; Ø3.2 hole | panel | emissive red slot |
| Printed legends | ~14 | `decal` text on the panel front | panel front | white print: VCO, TUNE, FINE, FM, PW, 1V/OCT, FM IN, PW IN, SAW, SQR, SIN |
| PCB | 1 | box 54 x 108 x 1.6 FR4 green | 14 mm behind the panel on the pot/jack bodies | LOD0 only; chosen size |
| Power header | 1 | box 2x5 pins, 13 x 8.5 x 9 shroud | PCB back | LOD0 only |

Layout (panel coordinates, mm, origin bottom-left, x right, y up), on the HP grid where it can be:

| Element | x | y |
| --- | ---: | ---: |
| TUNE knob | 15.24 | 100 |
| FINE knob | 45.72 | 100 |
| FM knob | 15.24 | 74 |
| PW knob | 45.72 | 74 |
| LED | 30.48 | 87 |
| Jacks row 1: 1V/OCT, FM IN, PW IN | 10.16, 30.48, 50.80 | 40 |
| Jacks row 2 (outputs): SAW, SQR, SIN | 10.16, 30.48, 50.80 | 18 |

## 3. Params, slots, LOD

- Params: none at first (one fixed module). Later: HP width, knob count.
- Slots: panel (anodised black), print (white), knob (black plastic), knob line (white), metal (jack nuts, screws),
  LED (red emissive), PCB (green).
- LOD: LOD0 everything; LOD1 drop PCB, header, screw recesses, knurls as smooth; LOD2 panel + knob and jack
  cylinders, no prints.
- Triangle budget: LOD0 <= 40k, LOD1 <= 8k, LOD2 <= 1.5k.

## 4. Checks and pass marks

- Envelope: panel 60.60 x 128.5 x 2.0 mm, within 0.05 mm (`measure` on the geometry).
- Holes: centres at the four positions above within 0.05 mm; Ø3.2 within 0.05 mm.
- Parts: knob Ø12.70 / 16.00 tall, jack nut Ø8.0 / 1.5, within 0.1 mm.
- Contact: every part touches what it sits on (gap 0 within 0.01 mm), except knobs (1.0 mm gap by design);
  no part overlaps another (`measure` overlaps).
- Topology: `validate` PASS on every object; manifold where closed.
- Layout: every control centre within 0.05 mm of the table.
- Look: GPU render, front and three-quarter, plus 4x close-ups of a knob, a jack and a screw.
- Time: wall time from this spec's approval to the first GPU sheet, recorded.
