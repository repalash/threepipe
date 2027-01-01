# modelling: INTERSECT is not symmetric when two parts share a long curved coplanar face

> **Fixed** by the same commit as `modelling-boolean-false-clash` (`59f22349` on `modelling-editor`). On parts
> rebuilt with the fixed kernel (roundabout `ko1-edge`, `ko1-fw-sub`) the INTERSECT is 11 mm³ (a film on the shared
> face) one way and empty the other, instead of 57 cm³ and -7 cm³. The repro files here import the parts as the old
> kernel built them, so they still show a small negative volume.

Branch: `modelling-editor` (the `boolean` command). Found 2026-12-31 by the roads set (set 7) of
demos/props-set; reproduced 2027-01-01.

## Repro

Two command lists in this folder, the same two parts (a road curve's kerb `ko1-edge` and its footway
`ko1-fw-sub`, which share a long curved vertical face) with the INTERSECT taken in each order:

```bash
node plugins/modelling-cli/dist/cli.mjs run issues/open/modelling-boolean-coplanar/repro-coplanar-fw-first.json
```

```bash
node plugins/modelling-cli/dist/cli.mjs run issues/open/modelling-boolean-coplanar/repro-coplanar-edge-first.json
```

Run them from a `modelling-editor` checkout.

| Order | Result faces | Result volume | Result bounds x, z |
|---|---|---|---|
| footway first, with kerb | 46 | +5.72e-5 m³ (57 cm³) | -24 to -5.94, 5.94 to 24 |
| kerb first, with footway | 85 | -6.90e-6 m³ (-7 cm³) | -22.79 to -5.94, 5.94 to 21.43 |

The two parts only touch, so both should give an empty or zero-volume result. One order reports a
false clash of 57 cm³, and the other gives a negative volume, which means inverted faces.

## Effect

- run.mjs's `touches` and overlap checks depend on which part comes first. The roads kit now puts the
  smaller part first, which is a workaround, not a fix.
- This is likely the same bug as the known false clashes for unions that touch face to face: the
  motion check, and set 12's ring union, which gave 5 components with spurious holes.

## To do

- Find where the coplanar case is classified, and compare it with Blender's boolean (`BLI_mesh_boolean`
  exact solver, coplanar handling), then port the fix.
- Add both orders as a test: the INTERSECT of two touching solids has zero volume in either order.
