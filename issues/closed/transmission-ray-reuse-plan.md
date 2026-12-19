# Real-time rough glass: denoise by reusing neighbouring rays

Status: done (approved, implemented on this branch). Follows repalash/threepipe#350 (merged). Differences from the plan: the lobe is EEVEE's (one sampled exit with a known density, not a Gaussian: a Monte Carlo showed the Gaussian does not fit), and still frames keep what converges (see TransmissionRayDenoiser).

## Why

`TransmissionPlugin.denoise` samples one GGX ray per rough-glass pixel each frame (the raw pass of
`TransmissionDenoisePass`) and denoises it with `SpatioTemporalDenoiser` (SVGF: temporal accumulation, then an
edge-avoiding à-trous filter guided by the glass surface's normal and depth).

On the first frames after a change the history is short, so the à-trous filter is strong. It averages the light of
neighbouring pixels as it is, so it blurs the image seen through the glass: moving frosted glass looks softer than
the same glass at rest.

A fix tried in #350 filtered the ratio of the sampled light to the prefiltered blur instead. It was taken out because
it carries the prefiltered blur's errors into still views: a sharp outline of a ball close behind fully rough glass.

## What engines do

Blender EEVEE (Next) has no prefiltered blur. It traces one ray per pixel and reuses neighbouring rays, each weighted
by how likely this pixel's own lobe is to send light that way. This is the ratio estimator of Stachowiak's stochastic
screen-space reflections:

- Stachowiak, "Stochastic Screen-Space Reflections", SIGGRAPH 2015 Advances in Real-Time Rendering.
- Stachowiak, SEED presentation at Digital Dragons 2018, slide 54 (the reference EEVEE's source cites:
  https://www.ea.com/seed/news/seed-dd18-presentation-slides-raytracing).

In EEVEE's source (`eevee_ray_denoise.bsl.hh`, `spatial_main`; the steps below are read from it, not copied):

- 1 to 16 neighbour rays, more for rougher surfaces, in a disc of radius up to 8 pixels, rotated per pixel by noise.
- Each neighbour's hit position is rebuilt for this pixel: the neighbour's offset on the surface plane plus its ray
  times its hit distance. This keeps contact sharpness.
- Weight = pdf of this pixel's lobe for that direction × 1 / pdf of the neighbour's ray (the "ratio estimator").
- Radiance is averaged in log space. The weighted variance is kept for the temporal pass.
- Then temporal accumulation, clamped to the local mean ± deviation in YCoCg, then a light bilateral filter.

EEVEE is GPL; threepipe is Apache-2.0. The implementation follows the papers and is written fresh, as for the other
ports.

## Design for threepipe

### 1. Raw pass writes the ray, not only its light

`TransmissionDenoisePass.raw` becomes a two-texture target (MRT):

- texture 0: sampled light (as now);
- texture 1: the exit direction of the sampled ray in view space (xy; z from unit length, sign from the camera), its
  hit distance from the exit point, and 1 / pdf.

The sampler already lives in `transmissionRefraction.glsl` (`transmissionSampleGgx`, an entry and an exit microfacet).

### 2. The pdf of a pixel's lobe

Our ray crosses two rough surfaces, while EEVEE's crosses one. Plan: treat the exit direction as one lobe, a
Gaussian in the tangent plane around the pixel's smooth (unsampled) refracted direction.

- Its width is the one already calibrated against Cycles: sigmaTan = alpha / sqrt(2) × 1.16 (`transmissionDepthAware.glsl`).
- 1 / pdf of the sampled ray is evaluated with the same formula at the pixel that traced it.
- The pdf_local / pdf_ray ratio only needs consistency between pixels, not an exact BTDF. A Monte Carlo of the
  shader's two-microfacet sampler will check that the Gaussian fits.

### 3. Resolve pass (new, before the temporal pass)

A full-screen pass over the glass pixels:

- reads the centre's smooth direction and sigma from `normalDepth` plus a small per-pixel lobe texture, or recomputes
  them from the glass G-buffer;
- takes N neighbour rays in a disc of radius r(sigma), N = 4 to 16;
- rebuilds each neighbour's hit for this pixel;
- weights each with pdf_local / pdf_ray, then with the glass depth and normal edge weights already in the denoiser
  (only rays of the same glass surface);
- writes the weighted mean light and its variance.

### 4. Temporal pass

Keep `SpatioTemporalDenoiser`'s temporal accumulation and moments, fed with the resolved light. Add a
neighbourhood clamp (YCoCg mean ± k·deviation) for transmission, as its reflection mode already has. The à-trous
filter runs with fewer iterations, or not at all, once the resolve does the spatial work. To be decided by
measurement.

### 5. What stays

- `readsDenoised`, `transmissionOwnsDenoised` and the sorted-frame logic from #350.
- The prefiltered blur, for glass that is not denoised. Its silhouette jump is a separate issue: a depth-of-field
  style gather (Abadie, "A Life of a Bokeh", SIGGRAPH 2018).

## Verification

Software GL in the container, then the same on a GPU (the ijewelOS GPU host or the owner's browser tab):

1. Shell game, cups at roughness 0.35: first-frame difference between denoised and prefiltered. It was 0.0212 before
   #350; the target is below the ratio's 0.0111. Also the still view after 64 frames against sampled (denoise off).
2. Ball inside a cup at roughness 1: no outline, still or moving, against sampled with 64 frames.
3. 6 mm slab, roughness 0.2 to 0.5, against the Blender Cycles references (edge width within 10%).
4. Overlapping rough balls, sorted: the same or better than #350.
5. Bright light behind dark rough glass: moments and output finite.
6. Cost: ms per frame for the raw, resolve and temporal passes at 1080p, against #350.
7. Unit tests for the lobe pdf and the hit rebuild (pure functions mirrored in TypeScript, as `transmissionBlurLod` is).

## Open questions

- Is a Gaussian lobe in direction close enough to the two-surface sampler? The Monte Carlo decides. If not, use the
  exit microfacet's GGX pdf with the entry fixed at the smooth direction.
- Raw-target memory: one more RGBA16F full-screen texture.
- WebGL 1: MRT needs `WEBGL_draw_buffers`. The denoiser is already WebGL 2 only (GLSL3), so no change.
