# modelling: INTERSECT of a sound union with a part it does not touch gives a false piece

> **Fixed** on `modelling-editor` in `59f22349` (2027-01-01). Two causes. (1) The kernel's ear clipper
> (`bake.ts` `tessellatePolygon`) fanned faces with collinear or coincident corners, covering more than the face;
> it now uses the `BLI_polyfill_calc` port, as Blender does. (2) `manifold-3d` 3.5.3 and 3.5.5 changed a closed
> wall while building the Manifold (an edge flip moved a corner 6 cm out of its face's plane, +4300 cm³); 4.0.0
> keeps it. After both, `shop-corner --variant right` passes. Test: `manifoldBoolean.test.ts` (fixture
> `tests/fixtures/manifold-wall.json`) fails on 3.5.3. The multicut report did not reproduce.

Branch: `modelling-editor` (the `boolean` command). Found 2026-12-31 by the town set (set 10) of
demos/props-set; reproduced 2027-01-01.

## Repro

`shop-corner-right-cmds-lod0.json.gz` holds the commands run.mjs builds for `shop-corner --variant right`,
at LOD 0. Unzip it, then run this from a `modelling-editor` checkout:

```bash
gunzip -k issues/open/modelling-boolean-false-clash/shop-corner-right-cmds-lod0.json.gz
```

```bash
D=issues/open/modelling-boolean-false-clash; node $D/settest.mjs $D/shop-corner-right-cmds-lod0.json __m2-at0.3 '[["__m2-sw10-frame","__m2-sw10-upper","__m2-sw10-arch-r","__m2-fw21-arch-r","__m2-fw21-key","__m2-sw21-frame","__m2-sw21-arch-l","__m2-sw21-arch-r","__m2-sw21-key","__m2-wall-f","__m2-wall-s","__m2-pw2-arch-r","__m2-pw2-key","__m2-wall-p"]]'
```

- The script unions these 14 parts (walls, window frames, arches and keystones), then intersects the
  result with the lower sash of window `sw10` raised 0.3 m (`cutters: 'keep'`).
- The result is a closed tetrahedron of 105 cm³ at x 2.81 to 2.83, y 5.92 to 6.17, z 3.07 to 3.11. That is
  inside the window's clear opening, where no part is.
- The sash against each part alone gives nothing, and so does the three walls' union alone.
- `unionvol.mjs` (same arguments) shows that the union itself is sound: its volume equals the sum of the
  parts' volumes (25.0957 m³), and it is closed with 44 components. So the fault is in the INTERSECT.

`ddmin.mjs` cut the case down from the motion check's full union to these 14 parts; `ddmin-right.log`
has the log.

## A second case

`gas-station-cmds-lod2.json.gz`: motion `__m0` (the kiosk's left door leaf at -30°). The union of 11
storefront parts gives 316 cm³ against the turned leaf, which touches none of them one at a time
(`ddmin-gas.log`).

## Effect

- run.mjs's motion check intersects each moving part with one union of all the other parts, so it reports
  false clashes.
- `shop-corner:right` fails 4 motion rows at LOD 0 (105 to 646 cm³, sashes sw10, sw11, sw20 and sw21),
  so that variant stays out of the catalog until this is fixed.
- The gas station and the saloon were worked around by keeping parts separate.

## Related

- `modelling-boolean-coplanar/`: INTERSECT that depends on the operand order. It may be the same fault.
- A third report, that one DIFFERENCE with several overlapping turned cutters leaves an unsound mesh,
  did not reproduce on 2027-01-01: the town set's `repro-multicut` scripts give equal volumes before and
  after the far-cube union.

## To do

- Reduce the union to the fewest faces that still give the piece, and compare the classification with
  Blender's exact boolean (`BLI_mesh_boolean`).
- Add a test: this union intersected with the raised sash has zero volume.
- Optional, for run.mjs: test a moving part against the parts near it one at a time, instead of against
  one union. This is not a fix for the kernel bug.
