# Alternating camera and model fit

**Good for** refining the framing of an approximate, axis-aligned building or furniture generator from a nearby view.<br>
**Limit** An image match cannot establish scale, certify distances or judge visual quality.

Build with `npm run build:all` and `npm run build:generators`, then `npm run serve`. Open [Entrance](./index.html?case=Entrance) to run the stopping test. Choose a fixture and press **Run three rounds**. Compare **Start** and the candidate, toggle **Edges**, then **Save JSON**. Only the simulated survey has independent metric controls.

## How to read the result

- **Not enough to go on** returns no accepted camera. There must be supporting edges at least eight samples strong in both direction groups, spanning at least four of sixteen image cells, with a mean weighted support score of at least 0.30. At least two candidates must be within 0.035 of the best score and every such candidate must agree within 8 px mean projected displacement. These are heuristics. Multiple proposals can still share the same bias.
- **Framing matched** returns a `framingPose` for visual alignment. **Distances cannot be trusted.** The reference camera never decides whether the fit passes.
- **Camera calibrated** additionally requires a known matching lens and at least eight external metric control points covering six cells and spanning three dimensions. Every control must reproject within 2 px. The controls must be independent observations, fixed in the scene and excluded from both searches. This checks consistency with the supplied survey, not the accuracy of that survey.

Only `result` conveys an acceptance decision. `diagnostics` records every candidate, including rejected ones, so that a bad estimate can be investigated. Positions use metres in these fixtures. Rotations are YXZ Euler angles stored as [x,y,z] in radians. **Centre** is camera position error and **Angle** is quaternion angular error. **Drift** compares projections of a fixed 17-pixel grid of starting model points using the candidate and benchmark cameras. **Corner RMS** includes the fitted dimensions and is separate from camera-only RMS on nominal points (`nominalRms`).

## Experiment

[alternate.ts](./alternate.ts) takes a live RuntimeGeneratorPlugin object, selected bounded control names, a 640 × 480 picture, a rough pose, fixed near/far planes and a matching single-sample G-buffer capture callback. Keep the same centred perspective intrinsics throughout. The working recipe is restored in a finally block.

1. [Automatic landmarks](../automatic-landmarks/README.md) tries reciprocal patches. The geometry alternative estimates orientation from straight segments and projects edges sampled from the model's rendered normals and depth. It searches five starting shifts in twelve orientation bins. Re-render the best two proposals and any successful patch estimate to compare them with the incumbent.
2. With the camera fixed, try both directions on each selected control. Use the [generator fitter](../generator-fit/README.md) metadata and snapping rules. The local radius starts at 4% and halves after each round, with a minimum of one step. Regenerate the object for each trial. The score compares projected edges with photo edges, since these photos have no foreground masks. Optional cached relative depth gives 45% of the edge score to depth discontinuities.
3. Recompute correspondences on the new geometry, always from the original rough view. Retain only improvements to edge support. Record three rounds. Calibration checks run separately after optimization.

### Stopping test

The three photographs share a single 11-box proxy with a wing initially 13 × 7 × 3 m. Each run starts over. The entrance centre error did **not** improve over the 31.2 cm start. On the physical iPhone, the camera-only pass reached 41.0 cm and every round held that pose and those dimensions. On Chromium, camera-only reached 52.4 cm, then the width grew by 25 cm in round two and the error reached 54.2 cm. The nearer image alignment gives no reason to believe the camera is closer in space. Fixed-camera size updates can preserve an error already absorbed by the camera. This remains a failed calibration experiment.

The hall starts with a 19 × 15 m lot against 18 × 16 m. House starts with 2.8 / 3.1 m wall and roof heights against 2.6 / 3.3 m. **Hall · far start** triples the offset and uses cached depth. It exercises the earlier 2.73 m failure. The exact output varies by renderer. **Hall · surveyed control** uses synthetic, fixed world observations around the hall. **Blank reference** tests refusal.

### Two additional subjects

The matching settings were frozen before running either subject. Preset geometry, starting poses and lens estimates were prepared separately. The fitter never sees corner labels or a reference pose. For evaluation, the gallery uses 16 annotated corners and the table 12. These estimate the initial lens and benchmark camera, so they cannot serve as independent survey controls. The table is a cropped view and the centred lens approximation alone leaves about 11.55 px RMS on the nominal model. Neither has surveyed ground truth.

| Subject | Start corner RMS | Final candidate RMS | Chromium decision |
| --- | ---: | ---: | --- |
| Neue Nationalgalerie | 6.48 px | 4.92 px | Framing only |
| LACK table | 18.01 px | 122.62 px | Refused |

[Fixture data and methodology](https://files.threepipe.org/a/e12707b18c3bc708/holdouts.md) · [Photo credits, licences and modifications](https://files.threepipe.org/a/e12707b18c3bc708/credits.txt). Gallery by Flibust1er (CC0). LACK by Juhan Sonin ([CC BY 2.0](https://creativecommons.org/licenses/by/2.0/)). [Original three photographs and approximate registration](../automatic-landmarks/README.md) by Matthew Guertin (CC BY 4.0). The cached predictions use [Depth Anything V2 Small](https://huggingface.co/onnx-community/depth-anything-v2-small), Apache 2.0. No model weights are downloaded by this example.

The edge search is a small independent implementation informed by [LoD-Loc](https://github.com/VictorZoo/LoD-Loc), [directional chamfer registration](https://albertopretto.altervista.org/papers/miap_icvs2015.pdf) and [CADLoc](https://github.com/v-pnk/cadloc). Patch matching reuses the [JSFeat adaptations and licence](../automatic-landmarks/LICENSE-jsfeat.txt).

Run `npm run test:unit -- tests/unit/alternating-fit.test.ts` and `npm run test:e2e -- --grep alternating-fit`.
