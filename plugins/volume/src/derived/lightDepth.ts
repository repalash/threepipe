/**
 * How the light volume stores the light reaching a point: its optical depth τ toward the light, as `1 / (1 + k τ)`
 * (as Cloud Lab stores its sun optical depth). In 8 bits this keeps τ up to about 1000 with steps that stay small
 * where it matters, where the transmittance exp(-τ) itself rounds to 0 past τ ≈ 5.5: multiple scattering reads
 * exp(-τ / 8), which is still 0.29 at τ = 10.
 */
export const LIGHT_DEPTH_K = 0.24

/** The stored value for an optical depth. */
export function encodeLightDepth(tau: number) {
    return 1 / (1 + LIGHT_DEPTH_K * tau)
}

/** The optical depth of a stored value (0 is no light). */
export function decodeLightDepth(e: number) {
    return (1 / Math.max(e, 1e-4) - 1) / LIGHT_DEPTH_K
}

/**
 * GLSL of {@link encodeLightDepth} and {@link decodeLightDepth}: `volEncodeLightDepth(tau)`, `volDecodeLightDepth(e)`.
 */
export const lightDepthGLSL = /* glsl */`
float volEncodeLightDepth(float tau) {
    return 1.0 / (1.0 + ${LIGHT_DEPTH_K.toFixed(6)} * max(tau, 0.0));
}
float volDecodeLightDepth(float e) {
    return (1.0 / max(e, 1e-4) - 1.0) / ${LIGHT_DEPTH_K.toFixed(6)};
}
`
