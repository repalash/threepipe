# Photo fit

**Good for** estimating the toy model’s framing and silhouette from an isolated product photo.<br>
**Limit** It cannot calibrate arbitrary generators or assess visual quality.

Open the example and choose **Run automatic fit**. The first example, [Reference fit](../reference-fit/README.md), uses known correspondences. Here the estimator gets only a raster. The sample generator returns a fresh RGBA image, with no reference landmarks, pose, G-buffer mask or material IDs.

## Local product shots

Open a JPG or PNG containing one object against a fairly uniform background. Choose **Mask** or **Edges**. Only image decoding and processing happen in the tab. The app does not send the selected file to a service. The longer dimension is fitted into a 480 by 360 canvas with the original proportions. Padding is added after foreground extraction. Reset re-estimates the background threshold.

- For a transparent background, alpha at least 128 defines foreground. On opaque images a four-connected fill starts at the border using its median RGB. A gradual change can follow a shadow, but a sharp change stops the fill. We keep the largest connected object. Automatic tolerance selection favours compact regions and penalizes clipping.
- The edge layer combines foreground boundary pixels and strong local maxima of the Sobel gradient inside the mask. The PNG is a black and white mask in working coordinates. JSON includes the source size, working crop, threshold, edge pixel indices and fit history. An index maps to the pixel centre at `[index % width + 0.5, Math.floor(index / width) + 0.5]`.
- Mask extraction works independently of the model. Touching the border, similar foreground and background colours, cast shadows, clutter, disconnected parts and transparent materials can give incorrect results. Inspect the mask before relying on a score.

## Fitting a known shape

The alignment adapter in `align.ts` models the two rounded blocks of the camera fixture. It compares their projected extents in 64 directions, filters orange shutter pixels, and uses distances to the viewfinder and flash edges to distinguish left from right. It seeds several near-front views, estimates image scale and translation, then refines viewpoint and framing. This assumes an upright, centred perspective lens and no distortion. The field of view estimate is approximate.

With the view fixed, `fitParameters` tests lens X and shutter Y. The candidate mask comes from the G-buffer. The loss is 25 times the silhouette disagreement (1 minus IoU) plus the mean bidirectional distance between edge sets. A two-pass chamfer transform approximates distance in pixels. Each pixel contributes at most 24 pixels of error. Inspect the overlay, especially for a weak match. The score does not certify three-dimensional accuracy.

To use another generator, supply its fixed outline and feature geometry, exclude movable details when estimating pose, and expose bounded shape controls. The mask, edge extraction and coordinate search can be reused. This example does not infer arbitrary meshes, face landmarks or material properties.

## Verification

Run `npm run build:all`, `npm run test:unit -- tests/unit/photo-fit.test.ts` and `npm run test:e2e -- --grep photo-fit`. Tests cover masks, interior details, gradients, invalid images, edge distances, the fitting loop, file input and exports.
