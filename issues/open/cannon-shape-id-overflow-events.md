# cannon: touch and sensor events stop once 32,768 cannon-es shapes were made in the page

**Fixed** in the fork `@threepipe/cannon-es` 0.21.0 (its `OverlapKeeper` keys are `i * 2^26 + j`), the plugin's
dependency since 2026-12-08; the plugin's `WideOverlapKeeper` (plugins/cannon/src/overlapKeeper.ts, the same keeper set on
its world for shapes and bodies, the first fix) is gone. Regression test in physics-contract-edges (40,000 shapes made
first; it checks that the world's own keepers have the wide keys): passes on the fork, fails on cannon-es 0.20 (no
touch or sensor event). Left open for the upstream report (see [cannon-es-fork.md](cannon-es-fork.md), item 7).

Found 2026-12-08 while adding `adoptBody` (audit step 3 item 5): the new adopted-body tests passed alone and failed in
the full `physics-contract-edges.test.ts` run, after the 9,800-triangle mesh test. Not caused by `adoptBody`: every
cannon touch, hit and sensor event depends on it.

## Cause (cannon-es 0.20.0, the latest on npm)

`World.emitContactEvents` gets the step's shape contact begins and ends from `world.shapeOverlapKeeper`, an
`OverlapKeeper` that packs a pair of shape ids into one number: `getKey(i, j) = i << 16 | j` (smaller id first), and
`unpackAndPush` reads them back as `(key & 0xffff0000) >> 16` and `key & 0xffff`. Shape ids come from the global
`Shape.idCounter`, which never goes back (every shape ever made in the page, in any world). Once the smaller id of a
pair is 32,768 or more, `i << 16` is negative (32-bit), `>> 16` gives a negative id, `getShapeById` finds nothing, and
`beginShapeContact` / `endShapeContact` carry `null` shapes. The plugin drops those (`_processContacts`: no info), so no
`touchBegin`, `touchEnd`, `hit`, `sensorEnter` or `sensorExit` comes again. An id of 65,536 or more also corrupts the
other half of the key.

Repro (plain cannon-es, no threepipe):

```js
// a box falling on a static box: 1 begin; after 40,000 throwaway shapes: 0 begins, 1 begin with null shapes
for (let i = 0; i < 40000; i++) new CANNON.Sphere(1)
```

How fast a page gets there: a static triangle mesh is one prism shape per triangle, made again at each play, reset or
shape change (the 9,800-triangle test mesh: 9,800 shapes a build), so an editor session with a big mesh loses its
events after a few plays.

## Fix options (to decide)

- The plugin derives its shape contact begins and ends itself instead of from the events: diff the step's contact
  equations (`world.contacts`, `si`/`sj`) by shape object, plus the kinematic/static test pairs, which cannon-es only
  records in the same keeper (`Narrowphase.getContacts` with `justTest`). Most robust; the held-pair logic stays.
- Or give cannon-es shapes ids that stay small: reuse freed ids for the shapes the plugin makes (`shape.id` is a plain
  field; the world's `getShapeById` searches the bodies' shapes by id, so ids only need to be unique among the shapes in
  the world). Ids of shapes made by user code (adopted bodies) would still grow.
- Report upstream (pmndrs/cannon-es: no issue found for it, searched 2026-12-08), though the package has had no release
  since 2022.

The test order no longer matters (the adopted-body tests had been placed before the big-mesh ones for this).
