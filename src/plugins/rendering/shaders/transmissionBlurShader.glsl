// One direction of the separable Gaussian of TransmissionBlurPass, from one mip level of tSource.
// A separable Gaussian (gaussianPdf, KERNEL_RADIUS), linear in and out (no RGBM), that reads an
// explicit level, so the blurred levels can be read back from the mip chain they are written into.
// tSource and tSourceTexelToLinear are declared by the shader material of TransmissionBlurPass (texture id tSource).

varying vec2 vUv;
uniform float sourceLod; // the level of tSource to read
uniform vec2 sourceTexelSize; // 1 / size of that level
uniform vec2 direction; // (1, 0) or (0, 1)
uniform float sigma; // in texels of the source level

float gaussianPdf(in float x, in float sigma) {
    return 0.39894 * exp(-0.5 * x * x / (sigma * sigma)) / sigma;
}

void main() {
    float weightSum = gaussianPdf(0.0, sigma);
    vec4 sum = tSourceTexelToLinear(textureLod(tSource, vUv, sourceLod)) * weightSum;
    for (int i = 1; i <= KERNEL_RADIUS; i++) {
        float x = float(i);
        float w = gaussianPdf(x, sigma);
        vec2 offset = direction * sourceTexelSize * x;
        sum += (tSourceTexelToLinear(textureLod(tSource, vUv + offset, sourceLod)) +
            tSourceTexelToLinear(textureLod(tSource, vUv - offset, sourceLod))) * w;
        weightSum += 2.0 * w;
    }
    gl_FragColor = sum / weightSum;
    #include <colorspace_fragment>
}
