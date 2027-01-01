# @threepipe/mesh-kernel Changelog

## 0.1.0

- Initial package. `MeshData` struct-of-arrays mesh with n-gon faces, `AttributeStorage` over the
  point/edge/face/corner domains, edge derivation, validation and describe. Node-safe, no threepipe
  dependency.
- Subdivide (all of `bmo_subdivide.cc`), Subdivide Edge-Ring (`bmo_subdivide_edgering.cc`), Loop Cut
  (`editMeshLoopCut`) and its ring preview, with Blender parity fixtures.
- Faces are tessellated as Blender does it everywhere (`tessellatePolygon`, `bakeGeometry`, the knife, the
  Manifold boolean's input): quads split 0-2 unless degenerate, n-gons through the `BLI_polyfill_calc` port. The
  old ear clipper fell back to a fan on faces with collinear or coincident corners, which covered more than the
  face and spilled across openings.
- `manifold-3d@4.0.0` (Blender 5.2.2 pins v3.5.2): 3.5.3 and 3.5.5 moved a closed mesh's geometry while building
  a Manifold, which gave false clashes. Inputs are tracked as originalID `index + 1` (0 is untracked from 4.0.0),
  the trim-by-plane cap is found by originalID, and errors are read from `ManifoldError` too. Five boolean parity
  cases differ from Blender in topology only and are checked by shape.
