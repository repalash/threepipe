# Speed: what was measured

GPU time (timer queries, lower quartile of 45 frames) on an Apple M1 Pro in a virtual machine, at 1100 x 773. The machine is shared, so old and new were always measured in turn.

| | Before | Now |
|---|---|---|
| `human-face`, the camera moves | 26.6 ms | 14.5 ms |
| Face Maker, the camera moves | 29 to 35 ms | 19 ms |
| Face Maker, the face smiles | 48 ms | 34 ms |

The finished picture is the same: a new one differs from an old one as much as two old ones do (their grain). Flicker of white hair in motion: 10.6, before 10.5.

## What did it

- **Shadow look-ups that are never used.** Skin reads its shadows from a texture, but its shader still had the loop over many shadow views, for meshes without one. Code that does not run still slows a shader down. Without it: 23 to 15 ms for the main pass.
- **The shirt of `human-face`** had no UVs, so it looked up its shadows in each pixel: as slow as the head. Now it collects them too.
- **Light on hair.** Each pixel worked out the pigment, tuft and angles of its strand again for each of 12 lights. Now once. While something moves an area light is two lights, not four; one light made the hair visibly brighter.

## What did not help

- **Fewer triangles for the head.** 40,000 in place of 330,000 look nearly the same (mean difference 2 of 255, normals held by meshoptimizer), but save nothing here, neither in the picture nor as shadow casters. They are still worth it for the size of the file, and for phones: not measured yet.
- **Leaving out lamps that do not reach a strand:** no difference.
- **No `discard` in the hair shader:** little on this GPU.
- **No MSAA** saves about 6 ms, but white hair flickers more (11.3 for 10.5, and 2.0% of the pixels jump for 1.4%). Wider strands do not make up for it.

## Next

1. Still pictures: 64 frames, each with all strands.
2. A moving face: 9 to 14 ms for the shadow views, 7 to 8 ms for the light map of the skin.
3. Hair cards and the Game level, for several people at once.
4. Files: geometry with meshopt compression, textures as KTX2.
5. Phones: nothing is measured there.

## Slow computers

A MacBook Air with M1 is too slow for the full resolution (reported by a user). The demos have `AdaptiveResolutionPlugin` now: fewer pixels while something moves, by the time of the frames. Checked in Chromium with software graphics on a scene with heavy pixels: 7 to 33 frames a second after 6 frames. **Not measured on an Air yet.** What does not depend on pixels stays: strands of hair, shadow views, the light map of the skin. If the lowest step is still too slow there, fewer strands in motion are next.

## How to measure

- Clock time is useless on a shared machine: the same page gave 23 and 55 ms. Use `EXT_disjoint_timer_query_webgl2` around each pass.
- Hide objects by their layer. `visible` also hides their children, like the hair on the head.
- A finished picture has 64 frames. Wait for them, however long it takes: an unfinished reference looks like flicker.

## Phones

Safari on an iPhone reloaded both people demos about a second after they began: too much memory. Bytes counted at the size of its screen (393 x 660 x 3):

| | Before | On a phone now |
|---|---|---|
| Face Maker | 1,117 MB on the GPU, 512 MB decoded pictures, 159 MB arrays | 417, 92, 142 MB |
| Human Face | 675, 176, 107 MB | 330, 0, 88 MB |

- What it was: maps of 4096, of two ages and drawn again for the person; decoded pictures that nobody freed; a shadow map of 4096; a second person made ahead.
- On an iPhone (iOS 26, 393 x 695): ready after 5 and 8 seconds. Six people of all ages one after the other in the same page.
- Turning the head runs at 16 to 21 frames a second at a render scale of 2. At 1.5: 27, at 1: 41. Without hair at 2: 31. It stays at 2, as the finished picture is softer else.
- The simulator of Xcode is no test for this: it cannot compare depths, so all of `AreaLightShadowPlugin` is black there, and it has no limit for memory.
- Not done: `character-plugin` loads a GLB with full size maps.
