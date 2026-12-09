# Traced and peeled glass: overlapping volumes of the same material are not told apart

**Status:** open, found 2026-12-09 by a review of the transmission port
(https://github.com/repalash/threepipe/pull/300#discussion_r4854604983). To fix in a follow-up PR.

## What happens

The 'traced' and 'peeled' refraction models keep a stack of the media a ray is in
(`transmissionExitTraced` in `src/plugins/rendering/shaders/transmissionRefraction.glsl`). Each stack entry is a row
of `TransmissionMediaTable`. The table has one row per material (duplicates are skipped), and a surface (the
`traceData` w of the tracer's BVH, the alpha of a peel layer) carries only that row.

So two separate volumes that share a material are one medium. Where three volumes overlap like this, it goes wrong:

1. enter A (material M), enter B (material N, another IOR), enter C (material M);
2. leave A: the stack drops the innermost entry of M, which is C, not A.

The ray then refracts into B and takes B's absorption, while it is still inside C.

It needs three overlapping volumes, with the same material at both ends. Two overlapping volumes, or nested ones that
are entered and left in order, are right.

## Fix

Give the table one row per volume (an object and its material) instead of per material:

- `TransmissionMediaTable.update` takes (object, material) pairs, and its `index` is keyed by both;
- the tracer writes the volume row in `traceData`, the peel pass in `peelMaterial`, and `transmissionTraceSelf` is set
  per drawn object (`TransmissionPlugin`, the uniforms hook);
- the tracer's clipping rows follow the same index;
- the table grows with the object count (a pavé of thousands of stones), so it needs a 2D layout (one row is limited
  by `MAX_TEXTURE_SIZE`, at least 2048 in WebGL2); the peel layers in HalfFloat (no `EXT_color_buffer_float`) hold
  exact integers up to 2048 only.

The shared files stay the same in webgi: port the change there too.

## Test

A unit test of the table (two meshes with one material give two rows), and a render of the case above (A and C one
material, B another IOR) with 'traced' and 'peeled', old against new.
