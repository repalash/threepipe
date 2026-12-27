# mesh-kernel: face deselect ignores the select mode

Found while porting the select-mode flush for PR 357 (Codex review: combined select modes).

## What differs

`faceSelectSet(bm, f, false)` in `plugins/mesh-kernel/src/bmesh/marking.ts` deselects an edge of `f` only if no
other selected face uses it, in every select mode. Blender's `BM_face_select_set` (`bmesh_marking.cc`) deselects by
mode:

- vertex mode: every vertex and edge of the face, shared or not;
- edge mode: every edge of the face, then each vertex that no other selected edge uses;
- face mode: the edges no other selected face uses, then those vertices.

Blender notes that this can leave a temporarily inconsistent state (an edge deselected beside a face that stays
selected), and the mode flush settles it (#46494). So in vertex mode, deselecting one of two selected neighbouring
faces drops their shared edge, and the flush then deselects the neighbour too. Ours keeps the neighbour selected.

## Why it is not changed yet

Ours is documented ("deselecting keeps an edge alive when another selected face still uses it") and has a test
(`marking.test.ts`, "deselecting a face keeps an edge alive when another selected face uses it"). Matching Blender
changes what the editor does when the user deselects a face in vertex mode, so it needs a decision:

1. Match Blender exactly (port the three branches, change the test).
2. Keep ours, and say in the doc comment that it differs from Blender on purpose.

The three-branch port has been written and run once: it is about 20 lines, and only that test fails.
