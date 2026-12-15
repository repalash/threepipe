#ifndef BLUE_NOISE_HELPERS
#define BLUE_NOISE_HELPERS

// A tile of two-channel blue noise repeated over the screen, set by RenderManager.updateShaderProperties
// (or to renderManager.blueNoiseTexture by hand in a material).
uniform sampler2D blueNoiseTexture;

#define BLUE_NOISE_SIZE 64.

// Two random numbers in [0, 1) for a pixel: blue noise in space (a fine-grained error that a blur removes fast), and
// a low-discrepancy sequence in time: each frame shifts the values by the R2 sequence (a Cranley-Patterson rotation), so
// the samples of one pixel over the frames cover [0, 1)^2 evenly and temporal accumulation converges.
// fragCoord: pixel coordinates (gl_FragCoord.xy); frame: the frame index.
vec2 blueNoise2(const in vec2 fragCoord, const in float frame) {
    vec2 noise = texture2D(blueNoiseTexture, (floor(fragCoord) + 0.5) / BLUE_NOISE_SIZE).rg + 0.5 / 256.;
    // R2: the fractional parts of 1/g and 1/g^2, g the plastic number
    return fract(noise + frame * vec2(0.7548776662466927, 0.5698402909980532));
}

// One random number in [0, 1), the first channel of blueNoise2 with the golden ratio sequence in time.
float blueNoise1(const in vec2 fragCoord, const in float frame) {
    float noise = texture2D(blueNoiseTexture, (floor(fragCoord) + 0.5) / BLUE_NOISE_SIZE).r + 0.5 / 256.;
    return fract(noise + frame * 0.6180339887498949);
}

#endif
