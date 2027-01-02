# Automatic landmarks

**Good for** finding visible 3D points and their image pixels to refine a rough view of a matching model.<br>
**Limit** It cannot assess visual quality, recover unseen shape or localize an arbitrary object from scratch.

Run `npm run build:all`, `npm run build:generators` and `npm run serve`. Open `/examples/automatic-landmarks/`, pick a picture and press **Find matches**. Toggle **Fitted view** to see the starting pose. Green dots show accepted pairs, with larger dots for more confident matches. **Save JSON** includes the candidates, the accepted correspondences on success, and timing. A failure has a reason and no fitted pose.

**Open photo** replaces the picture for the selected model, starting view and lens. Choose a matching 4:3 view. The browser resizes it to 640 × 480 and keeps it local. A local file has no benchmark camera, so its angle and position errors are unknown.

## Reuse with a generator

Leave the current RuntimeGeneratorPlugin object visible in isolation. Use a perspective camera with known vertical FOV, centred principal point, square pixels and no distortion. Set it to `initial` (world position and YXZ rotation in radians). Lock the near and far planes, disable MSAA and automatic clipping, enable the GBufferPlugin and use a viewport matching the picture.

```ts
import {captureVisualFrame} from 'threepipe'
import {findLandmarks} from './match.js'
import {robustCamera} from './consensus.js'

const frame = await captureVisualFrame(viewer, {gbuffer: true})
const pairs = findLandmarks(frame, picture, initial, near, far)
const fit = robustCamera(pairs, initial, picture)
if (fit.status === 'matched') {
    console.log(fit.pose, fit.landmarks, fit.rms)
} else {
    console.warn(fit.status, fit.reason)
}
```

The picture only needs width, height and RGBA data. Each pair has `world`, `pixel` and `weight` for [fitCamera](../reference-fit/README.md), plus `source` in the starting render. Pixel centres start at (0.5, 0.5) from the top left. Weight is a relative confidence in [0, 1], not a calibrated probability. Use the filtered `fit.landmarks` for further calibration. With a separate foreground mask, supply `{image, pose: fit.pose}` to [generator fit](../generator-fit/README.md). Changing the model invalidates the captured surface points.

## How it works

1. Detect YAPE06 corners on the masked model render. Keep at most one per grid cell and 300 overall. Backproject their linear view depths into world coordinates.
2. Propose a translation by correlating the central crop. Search locally in both directions with normalized luminance patches at two scales, interpolating the peak. Require contrast, a unique peak and a return within two pixels. Only the starting render supplies depth and mask.
3. Discard duplicate, non-finite or low-confidence pairs. Sample six pairs at a time with deterministic RANSAC and solve each camera with [reference fit](../reference-fit/camera-fit.ts). Keep the largest spatially distributed consensus within 0.6% of the short image side (minimum 1.5 px). Refit and prune until stable.
4. Return **not enough to go on** if fewer than 12 or 40% of eligible pairs agree, the average confidence is below 0.45, or the smaller principal standard deviation is at most 5% of the short side. An unstable fit also fails. Repeated textures can still agree on a wrong transform. A low reprojection RMS measures internal agreement only.

The detector and consensus loop are TypeScript adaptations of [JSFeat YAPE06](https://github.com/inspirit/jsfeat/blob/4c7b336bbeeb26e6cd4cdf3c7d414abe273846f3/src/jsfeat_yape06.js) and [motion estimation](https://github.com/inspirit/jsfeat/blob/4c7b336bbeeb26e6cd4cdf3c7d414abe273846f3/src/jsfeat_motion_estimator.js) by Eugene Zatepyakin ([MIT licence](LICENSE-jsfeat.txt)). This version uses the existing camera solver, a fixed random sequence, support checks and reciprocal patch matching. There are no learned weights. Compiled matching, consensus and camera solver together occupy about 18 kB (6 kB gzipped), excluding ThreePipe, the page and fixtures. The browser measures matching and camera estimation only. Rendering, decoding and downloads are separate. Phone timing has not been measured.

## Benchmarks

The fixture builds a rough starting view by perturbing the reference. Only the starting pose, rendered frame and picture reach the estimator. Position error is camera-centre distance in metres and rotation error is quaternion angular distance in degrees. The generated references use the same geometry as the candidate. Relighting moves the sun and changes colour and intensity. Recolouring changes foreground RGB. JPEG uses quality 0.45. Combined applies all three.

Local Chromium, 640 × 480, rough start. The generated views start 1.501 m and 2.949° away. The scan views start about 0.312 m and 1.871° away.

| Picture | Inliers / pairs | Rotation error | Position error |
| --- | ---: | ---: | ---: |
| Hall | 88 / 97 | 0.070° | 0.044 m |
| Hall relit | 83 / 93 | 0.081° | 0.067 m |
| Hall recoloured | 80 / 87 | 0.072° | 0.056 m |
| Hall JPEG | 86 / 96 | 0.064° | 0.030 m |
| Hall combined | 82 / 90 | 0.069° | 0.070 m |
| House (sketch) | 74 / 85 | 0.134° | 0.068 m |
| House relit | 75 / 89 | 0.141° | 0.084 m |
| House recoloured | 72 / 83 | 0.148° | 0.086 m |
| House JPEG | 76 / 87 | 0.132° | 0.065 m |
| House combined | 75 / 86 | 0.139° | 0.073 m |
| Windows (approx.) | 64 / 87 | 0.579° | 0.155 m |
| Roof corner (approx.) | 183 / 192 | 0.468° | 0.055 m |
| Entrance (approx.) | 166 / 181 | 0.420° | 0.134 m |

The blank and wrong-model controls returned no camera. At **Farther start** (triple offsets), the hall had 20 candidates without sufficient agreement and the house had only four. The scan photos retained 25, 105 and 122 inliers respectively. Large viewpoint changes, smooth surfaces, lens mismatch, occlusion and repeated windows remain difficult.

## Photo calibration and attribution

[Drone Building Scans](https://github.com/Matt1Up/drone-building-scans-dataset), Matthew Guertin, 2026, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The [flat-roof scan](https://huggingface.co/datasets/Matt1up/drone-building-scans/tree/main/flat-roof) was simplified to 149,962 triangles with a 4096 px atlas and unlit material. Photos were resized and metadata removed. [Credits and original filenames](https://files.threepipe.org/a/edb2c998a406a85a/credits.txt).

All three photographs come from the same capture as the textured mesh. This measures local registration to a scan whose texture may include the test images. Generalization to other buildings or to a loosely similar procedural model remains unproven.

The published filename associations did not reproduce the views. For evaluation, screen the published poses by low-resolution render correlation and check the view visually. Photos 1, 334 and 926 corresponded most closely to poses 275, 720 and 101. Photo 112 had no reliable association and was excluded. Register the sparse reconstruction to the mesh by point-to-plane ICP, independently of the landmark solver. The approximate similarity transform from sparse points to mesh space is

```
-0.99899953  0.01149522  0.00377320  -0.67916427
-0.01153250 -0.99895614 -0.01000306  -0.40889721
 0.00365766 -0.01004588  0.99901558  -2.66761459
```

[photos.ts](photos.ts) contains the transformed world-to-camera poses and centred pinhole approximations. Scan registration, lens distortion and simplification all affect the estimated errors. The photos have no independently surveyed camera ground truth.

Run `npm run test:unit -- tests/unit/automatic-landmarks.test.ts` and `npm run test:e2e -- --grep automatic-landmarks`.
