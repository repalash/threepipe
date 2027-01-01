# modelling: `import` keeps random UUIDs, so a replay is not byte-identical

> **Fixed** on `modelling-editor` in `ec3c4ce9` (2027-01-01). `import` gives a file's objects UUIDs derived
> from the document (`ModellingDocument.deriveImportedUuids`); a glTF keeps the ones it was saved with. The
> material UUIDs were already stable through the document's material library. Test: `modelling-cli`
> `tests/import.test.ts`.

Branch: `modelling-editor` (plugins/modelling). Found 2026-12-31 while checking set 12 (boats) of demos/props-set.

## What happens

Building the same model twice gives GLBs that differ only in material UUIDs:

- `node demos/props-set/run.mjs river-skiff` twice: the binary chunks are identical, but the JSON differs
  in `materials[*].extras.uuid`.
- The pallet (no `import` commands) rebuilds byte-identically; its material UUIDs are the name-based
  ones from `ModellingDocument.stableUuid` (`4ea2ebae-f5da-55b4-…`, version 5).
- The sword (9 `import` commands) and the skiff (35) have random version 4 UUIDs (`d161230c-eca6-4cc0-…`).

## Why

- `ModellingDocument._createObjectWith` gives every object and material a UUID derived from the
  document id and entry id. The comment on `stableUuid` explains why: so a replayed transcript exports
  the same file.
- `import` (`commands/import.ts`) loads `data` or `url` with `viewer.load` and hands the loaded meshes
  to `ModellingDocument.importObject`, then `adopt`. The meshes keep the object and material that the
  loader made, with three.js's random UUIDs.
  - For OBJ these UUIDs never come from the file.
  - For a GLB they come from the file only when it was saved with UUIDs.
- `join` keeps the first object's material, so a slot whose first part was imported exports that
  random UUID. Export with `uuids: false` drops object UUIDs, but materials still write theirs
  (`userData.uuid` goes to `extras`).

## Fix to decide

In `import`, for meshes loaded from a file (not those adopted with `object`), derive the object's and
material's UUIDs with `stableUuid`, as `_createObject` does, salted the same way on a clash. Keep a UUID
only when the file itself carried it (a glTF saved with `preserveUUIDs`), as `importObject`'s doc
promises.

Add a test that runs the same `import` transcript twice and compares the exported bytes.

Until this is fixed, catalog GLBs of models that import meshes (sets 9 and 12 so far) change
their material UUIDs on every build. Their geometry does not change.
