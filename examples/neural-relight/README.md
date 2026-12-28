# A relightable diffuse studio

Drag the sun in **Neural** mode, then choose **Reference** to snap to the nearest
of three unseen lights. At a test light you can switch views without moving
the light. **Error ×10** shows ten times the absolute linear RGB difference.
Orbiting the camera does not change the lighting bake.

## Reproduce the experiment

The example fetches a pretrained [model and maps](https://files.threepipe.org/a/600fbc850291da20/model.json)
on ThreePipe Cloud. Only training needs Python. In a fresh Python environment
(tested with Python 3.12, NumPy 2 and CPU PyTorch 2.16), from the repository root, run

```sh
npm ci
python3 -m pip install numpy torch
npm run train:relight
npm start
```

Open [the local bake](http://localhost:5173/examples/neural-relight/index.html?local).
The script writes `model.json` and `maps.bin` to the ignored `bake/` directory.
Remove `?local` to use the published files. The maps are five concatenated RGBA8
arrays, each 96 × 576, bottom row first within each surface. The first two
contain learned features. The other three are only for visual comparison.

## Where the training data comes from

1. Map a 96 × 96 grid to the UVs of each of six surfaces. Keep one row in
   the training set per surface sample and light. We use 33 training lights
   (1,824,768 rows) and three additional lights halfway between training
   positions. The camera never enters the data.
2. For each light, sample 17 rays along a strip to approximate soft visibility.
   Compute diffuse transfer between 16 × 16 patches per surface with a finite
   footprint near contact. Apply two radiosity updates, then gather onto the
   full grid. The targets are direct visibility and linear RGB sky plus
   indirect light, before the receiving surface's albedo. This is an
   approximate diffuse solver for this particular geometry.
3. Initialize eight features per sample from the principal components of the
   **training** responses. Concatenate four functions of sun position
   `[t, t², sin(πt), cos(πt)]`, where the light points toward
   `normalize([1.5t, 1, 0.65])`. Optimize the features and the 12 → 24 → 24 → 4
   network together with Adam for 5,000 minibatches. The loss adds visibility
   MSE to ten times mean RGB MSE. Noise during training simulates byte storage.
   Freeze the decoder and refine each code over all training directions.
4. Quantize the features to two RGBA8 maps. Export the decoder as 1,012
   parameters in three output-major dense layers. The vertex shader runs it
   before interpolation. The fragment shader combines visibility, the cosine
   term, sunlight, diffuse fill and albedo. No training runs in the viewer.

## Measuring error

The trainer evaluates the quantized features against full-precision reference
lighting at every UV sample, including hidden surfaces. The UI reports this
precomputed mean absolute linear RGB error for the selected test light.
The displayed reference uses byte-quantized coefficients, and the viewport
interpolates between samples, so the displayed heatmap differs slightly.

| Method | Raw map bytes | Mean absolute error | RMS error |
| --- | ---: | ---: | ---: |
| Two learned maps + decoder | 442,368 | 0.00268 | 0.00667 |
| Two ordinary maps | 442,368 | 0.03867 | 0.08423 |
| Five ordinary maps | 1,105,920 | 0.01033 | 0.03521 |
| Nine ordinary maps | 1,990,656 | 0.00260 | 0.01043 |
| 33 ordinary maps | 7,299,072 | 0.00068 | 0.00260 |

These numbers are for this bake. The baselines linearly interpolate uniformly
spaced RGBA8 maps in the light parameter. Sizes exclude the roughly 21 kB
JSON decoder and metadata, the three comparison maps, and transfer compression.
The largest neural error was 0.578 in one red channel on the floor. The 99th
percentile absolute channel error was 0.0258. Check moving shadow edges.

## Using a different scene

Replace `surfaces` and `bake` with a UV-space renderer. For a GLB, rasterize
non-overlapping lightmap UVs to world position and normal, then use shadow rays
and diffuse path tracing to generate the same four linear targets. Use the same
UV charts and light convention in the viewer. An irregular mesh can decode
into a texture at light-change time instead of subdividing every triangle.
Keep test directions out of both feature initialization and optimization.

Moving a caster or changing a wall's reflectance invalidates the bake. A free
sun needs two angular coordinates and training directions covering that domain.
Sigmoid outputs assume coefficients in [0, 1]. Scale or encode HDR targets first.
