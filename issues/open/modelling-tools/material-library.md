# Modelling document: a shared material library (T144)

Status: implemented on modelling-editor (2026-12-18), sharing by equal looks as Palash chose. Not done yet: a
library panel in the editor (the Properties panel edits a library material in place; the document takes the edit
into the library, but it is not a modelling history step unless a command is recording), and an editor UI test.

Found and fixed on the way: `join` of single-slot meshes wrote no `material_index`, so every face drew with the first
input's material (kernel `ops/join.ts`); `bakeGeometry` made one group per contiguous run, so a joined mesh with
interleaved slots exported a primitive per run (it now sorts triangles by slot, as Blender's draw cache does).
On the car prototype: 53 materials and 53 draw calls before; 12 materials after, and 18 draw calls with the parts
joined per car at delivery (one body of 10 materials plus four wheels of two).

## Problem

Every object in a modelling document owns one `PhysicalMaterial` (`document.ts` `_createObjectWith`), and
`material` edits that copy. So 12 chrome parts are 12 materials and 12 draw calls in the GLB: the tier-B car
prototype exports 49-53 materials and draw calls, 13 materials and 19 draw calls once equal materials are merged.
Related faults with the same root:

- `duplicate`, `array {into: objects}` and `separate` copy only the colour (`commands/edit.ts` 378, 600): a duplicated
  chrome part loses its metalness and roughness.
- The kernel's material slots (`MeshData.materials`, the per-face `material_index`, baked into geometry groups,
  remapped by `boolean`) are ignored: an object always renders with one material, so `join` of a chrome and a
  rubber part draws both in one.

## Model (Blender's)

- **Library**: the document's named materials, document data slot `materials`:
  `{[name]: MaterialSpec}`. `MaterialSpec` is the JSON of every property `material` sets (today's
  `MaterialSnapshot`) plus texture references by UUID (relief normal map, decal print). Data slots are already
  recorded for undo and saved in the glTF topology extension (`setData`, `recordData`).
- **Live materials**: one `PhysicalMaterial` per library name, kept by the document, `material.name` = the library
  name, a stable UUID derived from `material/<name>`. Rebuilt or updated from the spec on every data change
  (including undo/redo), never edited behind the spec's back.
- **Slots**: an object's mesh names its materials in `MeshData.materials` (already in the kernel, the topology
  extension and snapshots). The object's three.js material is the library material of each slot: one slot = one
  material, several = an array matching the baked geometry groups. An empty slot list uses the default material.

## Commands

- `material {object, preset/params}` (no `name`): copy-on-write. The object's current material spec, with the
  parameters applied, is looked up in the library by equal properties; the match is assigned, or a new entry is
  made, named after the preset (`chrome`, `chrome.001`, ...) or `material.NNN`. So equal looks share one material
  without the caller naming anything, and editing one object never changes another.
- `material {name, preset/params}` (no `object`): edit the library entry for every object that uses it (Blender's
  edit of a shared datablock). With `object` as well: assign that entry to the objects, creating it if missing.
- `material {object, slot}`: the slot to change on a multi-material object (default: every slot of the object).
- New objects (`primitive {color}`, `lathe`, `part`, `import` of a plain mesh, ...): the default look with that colour,
  shared through the same equal-properties lookup, so all grey primitives are one material.
- `duplicate`, `array {into: objects}`, `separate`, `mirror` copies: the copy keeps the source's slots (shares its
  materials). `join`: slots are united and face indices remapped (the kernel's remap, as `boolean` does).
- `groove` gap strips and `decal` prints: library entries like any other (`gap-black` shared; each print has its own
  texture, so its own entry).
- `inspect`: each object's slots; `inspect` with no object: the library (name, users, properties).
- `delete`: entries no object uses are dropped at the end of the command (Blender keeps zero-user datablocks until
  save; a document that only grows would leak).
- `look` style overrides: unchanged, but iterate the library instead of objects.

## File round trip

- Export: objects reference the shared live materials, so the glTF has one material per library entry. Names are
  written (`material.name`).
- Import of a GLB written here: the topology extension restores the `materials` data slot and every mesh's slots;
  the glTF materials provide textures (by UUID). Import of any other glTF: each glTF material becomes a library
  entry (named from the file, made unique), with properties read from the material; equal ones are merged.

## Undo

The library is one data slot, so `material` records `materials` and the entries it touches; slots are mesh data,
already in object snapshots. `EntrySnapshot.material` (per-object) goes away; old in-memory snapshots are not kept
across sessions, so nothing needs migrating.

## Editor

`modelling-editor` Properties shows the object's materials (already handles arrays). Changes made there go through
`material` commands (by name for a shared entry), so they land in history. A library panel is a later step.

## Tests

- Undo/redo of every `material` form restores library and slots exactly (`tests/undo-fidelity.test.ts`).
- Equal looks share: 12 chrome cubes export one material.
- `duplicate` keeps metalness/roughness; `join` of two looks draws two groups with two materials.
- Round trip: export, import, export gives the same library and slots (replay determinism suite).
- The car prototype: draw calls after export, without the gltf-transform merge.

## Open question

Copy-on-write sharing by equal properties (above) or sharing only by explicit `name`. The first keeps every
existing build script and the skill's examples working and makes the GLBs lean without changes; the second is
simpler to explain but leaves today's scripts at one material per object.
