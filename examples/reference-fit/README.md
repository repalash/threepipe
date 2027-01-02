# Reference fit

**Good for** estimating a camera from known 3D points and their pixels, then tuning shape parameters.<br>
**Limit** It cannot discover the point pairs or judge the artistic quality of a result.

Run `npm run build:all`, then `npm run serve`. Open `/examples/reference-fit/`. The three presets generate independent synthetic targets with different angles and part positions. Save JSON records the input points, fitted view, tested parameter combinations and scores.

## Using another model

1. Pick at least six stationary features spread across the object. Include features at different depths when solving field of view. Pair their world coordinates with the corresponding top-left image pixels. These can come from a human, a detector or an agent. Use confidence weights to reduce the effect of uncertain points.
2. Call `fitCamera(points, initial, {width, height}, {fitFov: true})` from `camera-fit.ts`. Supply an approximate world pose looking at the correct side. Position uses scene units. Rotation is [x, y, z] in radians, Euler order YXZ. Vertical FOV is in degrees. The default locks the supplied FOV. This local solver assumes a centred principal point, square pixels and no lens distortion.
3. Check `errors` and inspect the largest residuals. Reserve some landmarks for validation when possible. Apply the result to a stationary perspective camera with no transformed parent. Disable controls and automatic look-at. Keep projection, crop and lighting fixed while changing shape.
4. In `fitParameters(initial, ranges, score)`, expose a few meaningful controls with independent bounds. The score callback applies a complete candidate and returns a finite loss. Reapply `best` after the search since the last trial can be worse. This is a local coordinate search and can get stuck when multiple controls must change together.
5. For synthetic targets, use the union of colour and silhouette differences as illustrated in `script.ts`. For a photograph, supply a foreground mask or use landmark, contour and edge distances. Avoid comparing raw colour before lighting is matched. Single views cannot verify hidden geometry. Validate against another angle before accepting a recipe.

Run `npm run test:unit -- tests/unit/reference-fit.test.ts` and `npm run test:e2e -- --grep reference-fit` for the numerical and browser checks.
