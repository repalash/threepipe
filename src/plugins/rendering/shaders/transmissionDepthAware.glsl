// Depth-aware lod for rough transmission (TransmissionPlugin mode 'depth-aware').
// Inserted by makeTransmissionRefractionExtension into three's transmission_pars_fragment, before getIBLVolumeRefraction,
// so textureBicubic, applyIorToRoughness, transmissionSamplerMap and transmissionSamplerSize are defined above.
// Needs before it: the G-buffer unpack (unpackDepth, tNormalDepth) and cameraHelpers.glsl (depthToViewZ, cameraNearFar).
//
// The blur is a Gaussian on the plane of the surface seen through the glass (Filament, PostProcessManager.cpp,
// prepareMipmapSSR, and surface_light_indirect.fs, evaluateRefraction):
//   sigma (tan theta) = k * a / sqrt(2)          spherical Gaussian of GGX, a = alpha = perceptualRoughness^2
//   sigma_world       = sigma * distance         distance = gap behind the glass + weight * length inside the glass
// k = 1.16: light through glass crosses two rough surfaces, the entry and the exit. The GGX lobes of both, refracted
// (ior 1.5), fit as one Gaussian edge, are 1.16 times the a / sqrt(2) of one (a Monte Carlo of the shader's sampler;
// 1.13 to 1.16 for roughness 0.15 to 0.35). Checked against Blender Cycles (GGX glass, 2048 samples): a 6 mm rough
// slab 2 to 6 cm in front of an edge: the blur within 5% for roughness 0.2 to 0.35, 11% wider at 0.5; a solid
// sphere 2 cm in front, with weight 0.5 (TransmissionPlugin.thicknessWeight): half the error of k = 1 and weight 0.
//   pixel size        = 2 * z / (P[1][1] * H)    = z * 2 tan(fov / 2) / H; orthographic: 2 / (P[1][1] * H)
// where z is the view depth of the surface seen through the glass (the sampled point) and H the height of level 0.
// Filament sets distance to 1 m for refraction; here it is measured from the G-buffer depth.
// The IOR remap is three's applyIorToRoughness (Khronos glTF-Sample-Viewer, KHR_materials_volume), as in the other
// modes; Filament's is mix(perceptualRoughness, 0, saturate(3 / ior - 2)), the same at ior 1 and 1.5.
// The lod is the exact inverse of the variance of TransmissionBlurPass's chain, see transmissionBlurLod.

uniform float transmissionBlurStepVariance; // variance one level adds, in texels of the level it reads (TransmissionBlurPass.stepVariance)
uniform float transmissionThicknessWeight; // weight of the length inside the glass in the distance

// The G-buffer depth of the texel at uv. The depth is packed in two bytes (unpack16) of a linearly filtered target, so
// getDepth between two texels unpacks a mix of their bytes, a depth of neither: at the edges of objects the trace of
// the exit ray met surfaces that are not there (streaks through glass in front of an edge).
float transmissionDepth(const in vec2 uv) {
    ivec2 size = textureSize(tNormalDepth, 0);
    return unpackDepth(texelFetch(tNormalDepth, clamp(ivec2(uv * vec2(size)), ivec2(0), size - 1), 0).xy);
}

// Written by getTransmissionSampleDepthAware for debug views (see the transmission examples): the lod sampled, the gap behind
// the glass in world units (-1: nothing behind but the background) and 1 when the same-side check rejected the
// refracted position.
float transmissionDebugLod = 0.;
float transmissionDebugGap = 0.;
float transmissionDebugRejected = 0.;

// Variance, in texels of level 0, of the blur sampled at a (fractional) lod of the chain. Level 0 is a copy, level i
// adds stepVariance texels^2 of level i - 1, and textureBicubic reconstructs level i with the cubic B-spline (variance
// 1/3 texels^2 of level i); a texel of level i is 2^i texels of level 0, so
//   V(i) = stepVariance * (4^i - 1) / 3 + 4^i / 3 = A * 4^i + B,  A = (stepVariance + 1) / 3,  B = -stepVariance / 3
// and textureBicubic mixes levels floor(lod) and ceil(lod) linearly, so the variance between them is linear in fract(lod).
// transmissionBlurLod returns the lod with V(lod) = variance (TransmissionBlurPass.ts has the same in TypeScript).
float transmissionBlurLod(const in float variance, const in float maxLod) {
    float a = (transmissionBlurStepVariance + 1.) / 3.;
    float b = -transmissionBlurStepVariance / 3.;
    if (variance <= a + b) return 0.;
    float level = floor(0.5 * log2((variance - b) / a));
    float p = exp2(2. * level); // 4^level
    float lod = level + clamp((variance - (a * p + b)) / (3. * a * p), 0., 1.);
    return min(lod, maxLod);
}

// View position of the point at uv (0..1) and view z, for a perspective or orthographic projection.
vec3 transmissionScreenToView(const in vec2 uv, const in float viewZ, const in mat4 projMatrix) {
    vec2 ndc = uv * 2. - 1.;
    if (isPerspectiveMatrix(projMatrix)) {
        return vec3(-(ndc.x + projMatrix[2][0]) * viewZ / projMatrix[0][0], -(ndc.y + projMatrix[2][1]) * viewZ / projMatrix[1][1], viewZ);
    }
    return vec3((ndc.x - projMatrix[3][0]) / projMatrix[0][0], (ndc.y - projMatrix[3][1]) / projMatrix[1][1], viewZ);
}

vec2 transmissionViewToScreen(const in vec3 viewPosition, const in mat4 projMatrix) {
    vec4 clip = projMatrix * vec4(viewPosition, 1.);
    return clip.xy / clip.w * 0.5 + 0.5;
}

// The transmission at uv, at the level of the depth-aware blur: the GGX cone over `dist` (world units) at the surface
// seen there (view z `surfaceViewZ`), or at infinity for the background (`background`, surfaceViewZ unused).
// Scales the blur of transmissionSampleDepthAwareAt: < 1 for the sampled rough glass of transmissionRefraction.glsl,
// where each frame keeps only part of the blur and the accumulated GGX samples make the rest.
float transmissionBlurScale = 1.;
// The GGX alpha squared of the rough glass a 'traced' or 'peeled' ray entered on its way (transmissionRefraction.glsl):
// their lobes widen the one of the drawn glass (the variances add); 0 for the other models.
float transmissionPathAlpha2 = 0.;

// The roughness of the drawn glass with its ior applied (three's applyIorToRoughness), widened by the rough glass on
// the path (transmissionPathAlpha2). The same as applyIorToRoughness without it.
float transmissionRoughnessWithPath(const in float roughness, const in float ior) {
    float r = applyIorToRoughness(roughness, ior);
    return transmissionPathAlpha2 > 0. ? sqrt(sqrt(r * r * r * r + transmissionPathAlpha2)) : r;
}

vec4 transmissionSampleDepthAwareAt(const in vec2 uv, const in float roughness, const in float ior, const in bool background,
        const in float dist, const in float surfaceViewZ, const in mat4 projMatrix) {
    if (roughness == 0.0 && transmissionPathAlpha2 == 0.) {
        transmissionDebugLod = 0.;
        // level 0, not texture2D's level from the screen derivatives: the refracted uv jumps where the refraction is
        // discontinuous (facet edges, the helper pixels of a quad over a triangle edge), and a derivative there picks
        // a blurred level (grey dashes along the edges)
        return transmissionSamplerMapTexelToLinear(textureLod(transmissionSamplerMap, uv, 0.));
    }

    float alpha = pow2(transmissionRoughnessWithPath(roughness, ior));
    float sigmaTan = alpha * 0.70710678 * 1.16; // k * a / sqrt(2), see the top of this file
    // projMatrix[1][1] * H / 2: pixels per world unit at view depth 1 (perspective), or everywhere (orthographic)
    float pixelsPerUnit = projMatrix[1][1] * transmissionSamplerSize.y * 0.5;
    bool perspective = isPerspectiveMatrix(projMatrix);

    float sigmaPixels;
    if (background) {
        // background (the cleared G-buffer): at infinity, distance / z -> 1 in perspective
        sigmaPixels = perspective ? sigmaTan * pixelsPerUnit : 1e6;
    } else {
        sigmaPixels = sigmaTan * dist * pixelsPerUnit / (perspective ? max(-surfaceViewZ, 1e-6) : 1.);
    }

    sigmaPixels *= transmissionBlurScale;

    // the last level read is floor(log2(size)) - 1: textureBicubic also reads the size of level int(lod) + 1
    float maxLod = max(0., floor(log2(max(transmissionSamplerSize.x, transmissionSamplerSize.y))) - 1.);
    float lod = transmissionBlurLod(sigmaPixels * sigmaPixels, maxLod);
    transmissionDebugLod = lod;
    return transmissionSamplerMapTexelToLinear(textureBicubic(transmissionSamplerMap, uv, lod));
}

// getTransmissionSample with the lod from the distance behind the glass.
// fragCoord: the refracted position (0..1) from three; position, n: the entry point and normal (world);
// rayExit: the refracted exit point (world), thicknessLength: length of three's transmissionRay (thickness * model scale).
vec4 getTransmissionSampleDepthAware(const in vec2 fragCoord, const in float roughness, const in float ior,
        const in vec3 position, const in vec3 n, const in vec3 rayExit, const in float thicknessLength,
        const in mat4 viewMatrix, const in mat4 projMatrix) {

    vec3 entryView = (viewMatrix * vec4(position, 1.)).xyz;
    vec3 normalView = normalize((viewMatrix * vec4(n, 0.)).xyz);
    vec3 exitView = (viewMatrix * vec4(rayExit, 1.)).xyz;
    float insideLength = thicknessLength;

    vec2 uv = fragCoord;
    float depth = transmissionDepth(uv);
    vec3 behindView = transmissionScreenToView(uv, depthToViewZ(depth), projMatrix);

    // Same-side check (pixotronics refractionpass, refractionShader.frag, sameSide): the G-buffer surface at the
    // refracted position is in front of the plane of the entry point (on the side of its normal, which faces the
    // camera), so it is not behind the glass. Use the unrefracted position, as refractionpass does: the G-buffer
    // surface there is behind the glass (the glass passed the depth test), and the distance is measured from the entry
    // point, so it already holds the path inside the glass.
    transmissionDebugRejected = 0.;
    if (depth < 0.999 && dot(behindView - entryView, normalView) > 1e-5) {
        transmissionDebugRejected = 1.;
        uv = transmissionViewToScreen(entryView, projMatrix);
        depth = transmissionDepth(uv);
        behindView = transmissionScreenToView(uv, depthToViewZ(depth), projMatrix);
        exitView = entryView;
        insideLength = 0.;
    }

    if (roughness == 0.0) {
        transmissionDebugLod = 0.;
        transmissionDebugGap = depth < 0.999 ? max(0., distance(behindView, exitView)) : -1.;
        return transmissionSamplerMapTexelToLinear(textureLod(transmissionSamplerMap, uv, 0.));
    }

    bool background = depth >= 0.999;
    float gap = 0.;
    if (background) {
        transmissionDebugGap = -1.;
    } else {
        // the gap along the view ray from the exit point (both project to uv); 0 when the surface is in front of it
        gap = -behindView.z > -exitView.z ? distance(behindView, exitView) : 0.;
        transmissionDebugGap = gap;
    }
    return transmissionSampleDepthAwareAt(uv, roughness, ior, background, gap + transmissionThicknessWeight * insideLength, behindView.z, projMatrix);
}
