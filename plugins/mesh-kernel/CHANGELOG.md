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
  - `solidifyMeshData`: the Solidify modifier on a `MeshData`'s arrays, as Blender's modifier runs on a `Mesh` (its
    layout too: element for element the same vertices, edges and faces), several times faster than through a BMesh.
  - Array and Solidify (the modifiers) match Blender 5.3's evaluated meshes, UVs, material slots, shading flags,
    creases and bevel weights included, with thickness clamp and angle clamp (`tests/modifier-parity.test.ts`); poke
    and wireframe match Blender's operators.
  - `bakeGeometry` / `geometryDataToBufferGeometry` (render buffers, with the three module passed in), and
    `meshDataFromTriangles` / `mergeCoplanarFaces` (triangles back to n-gons).
