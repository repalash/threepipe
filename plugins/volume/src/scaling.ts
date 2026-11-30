// Value scaling before the transfer function, for data with a large dynamic range (astronomy, fluorescence,
// simulations). The functions are the ones of SAOImage DS9 (Smithsonian Astrophysical Observatory), "Scales" in its
// reference manual: on the value x in 0..1 over the range, log is log10(a x + 1) / log10(a) with the exponent a
// (1000 by default), sqrt is sqrt(x), asinh is asinh(10 x) / 3.

/**
 * How values are spread over the transfer function: `linear` (default), or `log`, `sqrt` and `asinh`, which give more
 * of the transfer function to faint values (DS9's scales).
 */
export type VolumeValueScale = 'linear' | 'log' | 'sqrt' | 'asinh'

export const valueScales: VolumeValueScale[] = ['linear', 'log', 'sqrt', 'asinh']

/**
 * The transfer function coordinate of `t` (the value over the range, 0..1). Not linear scales clamp `t` to 0..1.
 */
export function scaleValue(t: number, scale: VolumeValueScale, logExponent = 1000): number {
    if (scale === 'linear') return t
    const x = Math.min(1, Math.max(0, t))
    if (scale === 'log') return Math.log(logExponent * x + 1) / Math.log(logExponent)
    if (scale === 'sqrt') return Math.sqrt(x)
    return Math.asinh(10 * x) / 3
}

/**
 * The inverse of {@link scaleValue}: the value over the range (0..1) at a transfer function coordinate.
 */
export function unscaleValue(c: number, scale: VolumeValueScale, logExponent = 1000): number {
    if (scale === 'linear') return c
    // between the scaled ends (DS9's log ends a little above 1, its asinh a little below)
    const y = Math.min(scaleValue(1, scale, logExponent), Math.max(0, c))
    const x = scale === 'log' ? (Math.pow(logExponent, y) - 1) / logExponent : scale === 'sqrt' ? y * y : Math.sinh(3 * y) / 10
    return Math.min(1, Math.max(0, x))
}

/**
 * GLSL of the scales: `volScale(t)` and its derivative `volScaleSlope(t)`, with the uniform `uLogExponent` and the
 * scale (the index in {@link valueScales}) as the define `VOL_VALUE_SCALE` or else the uniform `uValueScale`.
 */
export const valueScaleGLSL = /* glsl */`
// the scale is a define in the material (VOL_VALUE_SCALE, no cost for linear) and a uniform in the kernels
#ifdef VOL_VALUE_SCALE
#define VOL_SCALE_INDEX VOL_VALUE_SCALE
#else
uniform int uValueScale;
#define VOL_SCALE_INDEX uValueScale
#endif
uniform float uLogExponent;
float volScale(float t) {
    if (VOL_SCALE_INDEX == 0) return t;
    float x = clamp(t, 0.0, 1.0);
    if (VOL_SCALE_INDEX == 1) return log(uLogExponent * x + 1.0) / log(uLogExponent);
    if (VOL_SCALE_INDEX == 2) return sqrt(x);
    return asinh(10.0 * x) / 3.0;
}
float volScaleSlope(float t) {
    if (VOL_SCALE_INDEX == 0) return 1.0;
    if (t < 0.0 || t > 1.0) return 0.0;
    if (VOL_SCALE_INDEX == 1) return uLogExponent / ((uLogExponent * t + 1.0) * log(uLogExponent));
    if (VOL_SCALE_INDEX == 2) return 0.5 / sqrt(max(t, 1e-6));
    return 10.0 / (3.0 * sqrt(100.0 * t * t + 1.0));
}
`

export function valueScaleUniforms() {
    return {uValueScale: {value: 0}, uLogExponent: {value: 1000}}
}

export function setValueScaleUniforms(uniforms: Record<string, {value: any}>, scale: VolumeValueScale, logExponent: number) {
    uniforms.uValueScale.value = Math.max(0, valueScales.indexOf(scale))
    uniforms.uLogExponent.value = logExponent
}
