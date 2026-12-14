# @threepipe/mesh-kernel Changelog

## [Unreleased]

## [0.1.0]

- Initial package: an editable polygon mesh kernel ported from Blender's source, with no dependencies (Node, workers
  and browsers).
  - `MeshData`: struct-of-arrays mesh with n-gon faces and attributes on the point, edge, face and corner domains,
    named as Blender names them; edge derivation, validation, `describe`.
  - `BMesh`: the linked representation (disk, radial and loop cycles), with conversion both ways.
  - Operators: extrude, duplicate, weld, remove doubles, join, dissolve, subdivide (edge cuts), inset, bevel,
    solidify (Simple), poke, wireframe; generators: primitives, spin, lathe, sweep, array, mirror.
  - `bakeGeometry` / `geometryDataToBufferGeometry` (render buffers, with the three module passed in), and
    `meshDataFromTriangles` / `mergeCoplanarFaces` (triangles back to n-gons).
