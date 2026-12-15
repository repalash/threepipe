# Blue noise for per-pixel random numbers

Goal: per-pixel random numbers in threepipe shaders (the glass sample, then SSAO, SSR, SSGI, contact shadows) whose
error each frame is fine-grained (blue noise) instead of white, so a moving camera does not show a new coarse grain on
everything every frame, while temporal accumulation still converges.

## Source

- Christoph Peters' free blue-noise textures, https://momentsingraphics.de/BlueNoise.html, CC0 1.0 (the zip's
  `Data/LICENSE.txt`). The file: `Data/64_64/LDR_RGBA_0.png` (four channels, 8 bit, every level 16 times; channel
  correlations below 0.03).
- Not NVIDIA's spatiotemporal blue noise (STBN): its licence is non-commercial (research or evaluation only), which an
  Apache-2.0 library cannot ship.
- Checked: each channel has about 1/10000 of white noise's power at the lowest frequencies.

## Core (approved: core, shared)

- [x] `src/rendering/blueNoiseData.ts`: the RGBA bytes as base64, made by `npm run blue-noise:data -- <png>`
  (`scripts/blue-noise/make-data.mjs`, node only). Decoded bytes checked against the PNG.
- [x] `makeBlueNoiseTexture()`: RGBA8 DataTexture, nearest, repeat. Unit test: size, levels, blue in each channel.
- [x] `RenderManager.blueNoiseTexture` (made on first use, disposed with the manager), `IRenderManager.blueNoiseTexture`,
  and `updateShaderProperties` sets a `blueNoiseTexture` uniform when a material has one.
- [x] `blueNoiseHelpers` chunk (`#include <blueNoiseHelpers>`): `blueNoise1`, `blueNoise2`, `blueNoise4`: the tile
  shifted each frame by the R1, R2 or R4 sequence, a Cranley-Patterson rotation as EEVEE does.

## Glass (stacked on the ray-reuse denoiser PR)

- [x] `transmissionNoise2` (the sampled exit) = `blueNoise2` (R, G); the spatial pass's kernel rotation = B, the
  bilateral pass's offset = B, A half a tile away (were interleaved gradient noise).
- [x] Measured on the GPU host (shell game, 1400x800, camera still but every frame dirty, error against the still
  image, 8-bit luma): flicker 1.70 -> 1.35, coarse error (5x5 mean) 0.65-0.75 -> 0.55-0.64, total 2.10-2.24 ->
  1.96-2.09; frame time at 1080p unchanged (19.8 ms). The dark speckles at the ball's edge stay: outliers of the
  estimator, not of the noise.
- [x] Still view: the converged image (32 frames) of the cups is the same as with white noise (mean difference -0.01
  of 255, no bias; RMS 1.0, the noise left after 32 frames).
- [ ] The other glass samples (`transmissionNoise` with seeds: the entry microfacet of 'traced'/'peeled', the trace
  jitter, the hit bounces): only if the measurement shows they matter; they need other dimensions of the noise (a
  shifted tile), never the same channels as the exit in one frame.
- [x] webgi: `BaseRenderer.blueNoiseTexture`, the same chunk and data; the sync diff covers the chunk.

## Post-processing (after the core PR)

Each its own change, measured like the glass (flicker and coarse error against the still image, in motion):

- [ ] SSAO (core, `SSAOPlugin.pass.glsl:112`): `random3(vec3(vUv, frameCount * 0.1))`, white, for the spiral angle
  (and, through `mod(randomAngle, 1.)`, the radius jitter): `blueNoise2` for both.
- [ ] SSGI (`ssgiTrace.glsl:187-190`): `random3` (white) and interleaved gradient noise for the direction, IGN for the
  step jitter: `blueNoise4`.
- [ ] SSR (`ssreflection.glsl:68,107`): IGN for the lobe sample and the ray length.
- [ ] SSContactShadows (`SSContactShadowsPlugin.ts:118`): IGN for the step jitter.
- [ ] DepthOfField (`dofPoissonBox.glsl:35`): `random3`, white, for the disc rotation.
- [ ] `reflectorSample.glsl:31` (Reflector2): IGN of `vUv` (not pixels: the same value over many pixels).
IGN is already a low-discrepancy pattern tuned for TAA, so the white `random3` ones (SSAO, SSGI, DoF) come first.
