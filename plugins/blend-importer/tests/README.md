# blend-importer tests

`npm run test:unit:blend-importer` (or `npm run test --prefix plugins/blend-importer`).

These run in plain Node: the `js.blend` parser, `loader/meshData.ts` and the mesh kernel all work
headless, so the tests parse **real `.blend` files** rather than hand-built datablocks. That is
deliberate. A synthetic datablock would encode this repo's understanding of Blender's DNA rather than
test it, and every bug found while writing these tests was a disagreement with a real file.

## Getting the `.blend` corpus

The files are not in the repo - they run to hundreds of megabytes. Put them in `tmp/blend-fixtures/`
at the repo root, or point `BLEND_FIXTURES_DIR` at wherever they already are:

```sh
BLEND_FIXTURES_DIR=/path/to/blend-files npm run test:unit:blend-importer
```

The Blender 5.3 files made with `bpy` for these tests (the `*-5.3.blend` rows below) are on threepipe cloud, with
the scripts that made them under `bpy/`:

```sh
mkdir -p tmp/blend-fixtures && cd tmp/blend-fixtures
for f in collection-instances default-cube-blender external-images hidden instanced-lights light-children \
         modifier-stacks node-groups scenes-lights shared-collections solidify-topology subsurf-boundary texture-nodes \
         viewport-camera viewport-ortho viewport-persp; do
    curl -fsSLO "https://files.threepipe.org/p/blend-importer-fixtures/$f-5.3.blend"
done
mkdir -p tex && curl -fsSL -o tex/check.png "https://files.threepipe.org/p/blend-importer-fixtures/tex/check.png"  # node-groups' image
```

The others are Blender's demo files and older saves; their rows say where they come from.

`tests/fixtures.ts` walks up from this package looking for `tmp/blend-fixtures`, so a git worktree
finds the main checkout's copy without any configuration.

**Every test skips when the corpus is missing**, and says so in the run. Nothing silently passes, but
nothing here protects you either - if you are changing the importer, get the files.

The files currently used, all of them ordinary Blender saves:

| file | Blender | layout | why |
| --- | --- | --- | --- |
| `blend-load-test-prim-cube.blend` | 4.3 | `CustomData` | the smallest quad mesh with a UV seam |
| `blend-load-test-prim-cube-tri.blend` | 4.3 | `CustomData` | the same cube triangulated |
| `blend-load-poly-test.blend` | 4.3 | `CustomData` | n-gons of 3, 4, 8, 12 and 22 sides, four of them concave |
| `blend-load-test-prim.blend` | 4.3 | `CustomData` | a 482-vertex UV sphere: mixed face sizes, 32-valence poles |
| `blender-5.0.0-startup.blend` | 5.0 | `attribute_storage` | the only layout where attributes are not `CustomData` |
| `curve_bevel_profile.blend` | 2.91 | `MPoly`/`MLoop` | the pre-3.6 layout, which is still most of the corpus |
| `scenes-lights-5.3.blend` | 5.3 | `attribute_storage` | three scenes, a background scene, color management, normalized and unnormalized lights (made by a `bpy` script, described in `scenes-lights.test.ts`) |
| `external-images-5.3.blend` | 5.3 | `attribute_storage` | a material whose base colour and metallic come from external images that aren't there (`bpy`, described in `external-images.test.ts`) |
| `shared-collections-5.3.blend` | 5.3 | `attribute_storage` | collections linked in two places, hidden or excluded in one (`bpy`, described in `scene-objects.test.ts`) |
| `light-children-5.3.blend` | 5.3 | `attribute_storage` | objects parented to a point light, a spot light and a camera, and a scaled parent with a child, with Blender's world matrices (`bpy`, described in `scene-objects.test.ts`) |
| `texture-nodes-5.3.blend` | 5.3 | `attribute_storage` | a Normal Map and a Mix fed by images on their Strength/Factor inputs too, and a packed image used by two nodes, one through a Mapping node (`bpy`, described in `texture-nodes.test.ts`) |
| `solidify-topology-5.3.blend` | 5.3 | `attribute_storage` | Solidify after touching faces, Subdivision, Mirror and Array with and without merging (one Array whose copies merge across a gap), with Blender's evaluated triangle counts and positions (`bpy`, described in `solidify.test.ts`) |
| `subsurf-boundary-5.3.blend` | 5.3 | `attribute_storage` | a 2x2 plane with Subdivision level 2, Boundary Smooth "All" and "Keep Corners", with Blender's evaluated vertex positions (`bpy`, described in `subsurf-boundary.test.ts`) |
| `modifier-stacks-5.3.blend` | 5.3 | `attribute_storage` | modifier stacks, one object per 0.4.0 known limitation: Subdivision after Mirror, Array and Solidify; Simple Subdivision then Solidify; an Array merging a smooth strip; a Mirror of a roof with a sharp and a smooth ridge. Blender's evaluated meshes (positions, corner normals) are in `blender/modifier-stacks-5.3.json`, from `blender/gen-modifier-stacks.py` (described in `modifier-stacks.test.ts`) |
| `viewport-{persp,ortho,camera}-5.3.blend` | 5.3 | `attribute_storage` | the factory startup with its 3D viewport set to a known view: perspective, orthographic, and through the camera (`bpy`, described in `viewport.test.ts`) |
| `test.400.blend` | 4.0 | `CustomData` | an orthographic 3D viewport saved from Blender's interface ([js.blend](https://github.com/acweathersby/js.blend) `dev` branch, `test/test.400.blend`; described in `viewport.test.ts`) |
| `instanced-lights-5.3.blend` | 5.3 | `attribute_storage` | an area light with Normalize unticked in a collection, instanced at scale 1 and 2 (`bpy`, described in `scene-objects.test.ts`) |
| `node-groups-5.3.blend` | 5.3 | `attribute_storage` | materials whose surface comes out of a node group: a Principled BSDF in a group, an external image (`tex/check.png`, beside the file) reaching it through the group's input, a Reroute and a Mix; one group in two materials with different inputs; a group in a group; a stray Principled outside; a group passing a value straight through, with an output linked to nothing inside; a group's colour input feeding a float socket. Blender's glTF exporter's reading of each is in `blender/node-groups-5.3.json`, from `blender/gen-node-groups.py` (described in `node-groups.test.ts`) |
| `mr_elephant.blend` | 2.93 | `MPoly`/`MLoop` | Blender's Mr Elephant demo: lights before 4.0, CMYK packed JPEGs |
| `classroom-2.79.blend` | 2.79 | `MPoly`/`MLoop` | Blender's Classroom demo (`download.blender.org/demo/test/classroom.zip`): Cycles lights with emission nodes, from before 2.80 |

## Ground truth

The parity assertions compare against `plugins/mesh-kernel/tests/fixtures/*.json`, which were
extracted from the same `.blend` files by `extract-blend-fixture.mjs` reading the DNA blocks directly.
Nothing in them is derived or hand-written - see that folder's `README.md`. Sharing them means the
importer and the kernel are checked against one description of what Blender wrote, not two.

The parity test's discriminating power was checked by mutating the importer and confirming failures,
not assumed:

| mutation | result |
| --- | --- |
| `calculateEdges()` instead of the authored `.edge_verts` / `.corner_edge` | 4 parity tests fail |
| skip the Blender Z-up -> three Y-up rotation | 4 parity tests fail |
| weld per-corner UVs to one per vertex ("last write wins", what the importer used to do) | 5 tests fail |

The concave-n-gon test carries its own discriminator: it asserts that a first-corner fan - the old
triangulation - *does* produce at least one inverted triangle on that fixture, so the surrounding
"ear clipping produces none" assertion is evidence rather than a tautology.

## Blender's results in the repository

`tests/blender/` holds small JSON files that Blender wrote, with the `bpy` scripts that made them. The tests compare the
importer against these without downloading anything:
- `mirror-cases-5.3.json`, from `gen-mirror-cases.py`: Mirror on polygon meshes (`mirror-mesh.test.ts`).
- `camera-cases-5.3.json`, from `gen-camera-cases.py`: the frame Blender renders (`Camera.view_frame`) for perspective
  and orthographic cameras with each sensor fit, render shape and lens shift (`camera.test.ts`).
- `node-groups-5.3.json`, from `gen-node-groups.py`: Blender's glTF exporter's base colour, roughness and metallic for
  each material of `node-groups-5.3.blend` (`node-groups.test.ts`).

`tests/fixtures-tiff/` holds small TIFF files with known pixels, written by Pillow (`gen.py`), for `tiff.test.ts`.
- `modifier-stacks-5.3.json`, from `gen-modifier-stacks.py`: Blender's evaluated meshes of the objects of
  `modifier-stacks-5.3.blend`. The script writes that file too.
