#ifndef BLUE_NOISE_HELPERS
#define BLUE_NOISE_HELPERS

// A tile of blue noise (four independent channels) repeated over the screen, set by RenderManager.updateShaderProperties
// (or to renderManager.blueNoiseTexture by hand in a material).
uniform sampler2D blueNoiseTexture;

#define BLUE_NOISE_SIZE 64.

// The noise of a pixel: blue noise in space (a fine-grained error that a blur removes fast), and a low-discrepancy
// sequence in time: each frame shifts the values by the R_d sequence of Roberts ("The Unreasonable Effectiveness of
// Quasirandom Sequences", 2018) (a Cranley-Patterson rotation, as EEVEE), so the samples of one pixel over the frames
// cover [0, 1)^d evenly and temporal accumulation converges.
// fragCoord: pixel coordinates (gl_FragCoord.xy); frame: the frame index.
// Each function starts from the same channels: for more than one sample in a pixel, take them from one blueNoise4, or
// shift fragCoord by about half the tile for another.
vec4 blueNoiseTexel(const in vec2 fragCoord) {
    return texture2D(blueNoiseTexture, (floor(fragCoord) + 0.5) / BLUE_NOISE_SIZE) + 0.5 / 256.;
}

// Four numbers in [0, 1); in time, R4 (the fractional parts of 1/g^k, g the root of x^5 = x + 1)
vec4 blueNoise4(const in vec2 fragCoord, const in float frame) {
    return fract(blueNoiseTexel(fragCoord) + frame * vec4(0.8566748838545029, 0.733891856627126, 0.6287067210378086, 0.53859725722361));
}

// Two numbers in [0, 1) (the R and G channels); in time, R2 (the fractional parts of 1/g and 1/g^2, g the plastic number)
vec2 blueNoise2(const in vec2 fragCoord, const in float frame) {
    return fract(blueNoiseTexel(fragCoord).rg + frame * vec2(0.7548776662466927, 0.5698402909980532));
}

// One number in [0, 1) (the R channel); in time, the golden ratio sequence
float blueNoise1(const in vec2 fragCoord, const in float frame) {
    return fract(blueNoiseTexel(fragCoord).r + frame * 0.6180339887498949);
}

#endif
