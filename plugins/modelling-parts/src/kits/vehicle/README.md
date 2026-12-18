# Vehicle kit (`kit/vehicle/*`)

A block-and-snap vehicle builder for a physics sandbox: chassis blocks, body panels, wheels on hub mounts, seats,
an engine, wings, a propeller. Every part is a closed solid in metres with `lod` 0-2 and connectors; presets build a
buggy, a pickup truck and a light plane with `assemble`.

```js
import {kits, PARTS} from '@threepipe/modelling-parts'
const result = kits.assemble(kits.VEHICLE_PRESETS.buggy, PARTS)   // result.errors is []
for (const cmd of kits.assemblyCommands(result, {lod: 1})) await modelling.run(cmd)
```

## Grid and connectors

The grid module is **0.25 m** (a cell). Grid parts are centred on x and z and stand on y = 0; forward is +z.

| Kind | Mates with | Size | Where |
| --- | --- | --- | --- |
| `block-face` | itself | `0.25m` | one per cell of every flat grid face; `rollStep` 90 |
| `axle` / `axle-hole` | each other | `4x100` | hub mount and fork (`axle`), rim (`axle-hole`) |
| `axle` / `axle-hole` | each other | `prop-shaft` | engine output (`shaft`), propeller (`hub`) |
| `rim-seat` | itself | `<rim in>x<rim width in>` (`16x6.5`) | rim (`tyre`), tyre (`rim`); same tyre size, same class |

Grid connector names are `<face>-<a>-<b>`: the face (`px nx py ny pz nz`, the axis its normal points along) and the
cell indices along the other two axes in x, y, z order from the negative end. `up` is +y on x and z faces and +z on
y faces, so two grid parts mated at roll 0 keep their orientation. A wing's root plate names its cells `root-<a>-<b>`.

## Parts

| Part | What | Main parameters | Connectors |
| --- | --- | --- | --- |
| `block` | Chassis or body block, rounded edges | `w`, `h`, `d` (cells) | every face cell |
| `beam` | 1 x 1 x N beam along z, chamfered | `length` (cells) | every face cell |
| `wedge` | Slope block, tall at the back (-z) | `w`, `h`, `d`, `lip` (m) | bottom, back, side cells under the slope |
| `plate` | 0.05 m plate | `w`, `d` | top and bottom cells |
| `tyre` | Tyre from its designation, tread as geometry | `size` (`205/55R16`, `LT235/75R15`, `31x10.50R15`), `tread` (`road`, `block`, `smooth`) | `rim` |
| `rim` | Drop-centre rim with B or J flanges, spokes or a disc, wheel nuts | `size` (the tyre's), `style`, `spokes` | `hub`, `tyre` |
| `hub-mount` | Mount plate, arms, coil-over or rigid leg, hub | `reach`, `drop` (m), `suspension` | `mount`, `axle` |
| `fork` | Centre-line wheel fork (tail or nose wheel) | `size`, `drop`, `cells` (1-2) | `py-<a>-0`, `axle` |
| `seat` | Bucket seat on 2 x 2 cells, facing +z | `lean` | `ny-<a>-<b>` |
| `steering-wheel` | Wheel on a column leaning back to the driver | `cells`, `diameter`, `column`, `tilt` | `ny-<a>-0` |
| `engine` | Inline engine on 2 x d cells, output shaft forward | `cylinders`, `d` | `ny-<a>-<b>`, `shaft` |
| `roll-bar` | Tube hoop with true bends, brace | `w`, `height`, `d`, `brace` | its two feet |
| `bonnet`, `roof` | Crowned panels, flat underside | `w`, `d`, `t`, `crown`, `rise` | `ny-<a>-<b>` |
| `door` | Bowed door, window frame on top | `d`, `h`, `window` (cells), `bulge` | inner face cells `nx-<a>-<b>` |
| `windscreen` | Raked, wrapped glass | `w`, `height`, `rake`, `wrap` | `ny-<a>-0` |
| `light` | Lamp: housing, bezel, domed lens | `shape`, `size` | `nz-0-0` (its back) |
| `wing` | Wing, tailplane or fin, NACA 4-digit | `chord`, `rootCells`, `span`, `taper`, `sweep`, `dihedral`, `airfoil`, `side` | `root-<a>-<b>` |
| `propeller` | Spinner and twisted, cambered blades | `diameter`, `pitch`, `blades` | `hub` |

Helpers: `parseTyre`, `wheelLayout`, `measuringRimWidthIn`, `naca4`. Sources and the kit's own conventions:
[SOURCES.md](SOURCES.md).

## Presets

| Preset | Parts | Notes |
| --- | --- | --- |
| `buggy` | 25 | 4 x 11 frame, off-road `31x10.50R15` on six-spoke rims and coil-overs, rear engine, roll hoop, 2 m wheelbase |
| `truck` | 36 | 6 x 16 frame, `LT235/75R15` on disc rims, engine bay under a bonnet, cab with doors, windscreen and roof, load bed, 2.75 m wheelbase |
| `plane` | 29 | high-wing 4 x 3 x 8 fuselage, cowled engine and two-blade propeller, NACA 2412 wings (7.5 m span), 0012 tailplane, 0010 fin, tail-dragger gear |

Wheels are placed with `hub-mount` (`drop` sets the axle below the side cell's centre), the rim on its `axle`, the tyre on the
rim's `tyre` seat; the presets pose their root so every tyre stands on y = 0. Mirror-image parts on the left come from
rotation (hub mounts, doors, lamps are symmetric front to back), except wings, which take `side: 'left'`.
