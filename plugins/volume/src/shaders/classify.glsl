// The voxel model: what a volume holds at a texture coordinate, as colour and opacity. Shared by the ray march
// (volume.frag.glsl) and the lighting kernels (derived/opacityParams.ts), so the shadows and the ambient occlusion
// see the opacity that is drawn. Comes after sampling.glsl; the value scales (scaling.ts) go in at
// #include <vol_value_scale> (shaders/voxelModel.ts assembles it).
//
// Three hooks. A material extension replaces one by defining the matching VOL_CUSTOM_* macro and the function in its
// parsFragmentSnippet; with VolumeMaterialExtension.lightingKernels its code goes into the kernels too, where the same
// names hold (volumeMap, transferMap, uValueMap, volReconstruct, volClassifyTransfer).
//   float volSample(vec3 uvw)              raw texture value at a texture coordinate (0..1 per axis)
//   vec4  volClassify(float v, vec3 uvw)   value on the transfer function (0..1) to colour and opacity per voxel
//   vec3  volWarp(vec3 uvw)                where the march reads the field and its light for a point of the ray
//                                          (VOL_CUSTOM_WARP): moves the content (wind, a flow) without moving the box.
//                                          The march only; the kernels build from the field as it is stored
// A volSample hook may read volSampleDetail, the detail the caller needs: 1 all of it (the march), 0.5 a coarser
// estimate, 0 the field as it is stored (the cloud light's short taps toward the sun, as Cloud Lab reads them).

uniform sampler3D volumeMap;       // the field
uniform sampler2D transferMap;     // RGBA lookup over 0..1, VOL_TF_WIDTH texels
uniform vec2 uValueMap;            // transfer function coordinate = texture value * x + y
uniform vec3 uCropMin;             // crop box in texture coordinates
uniform vec3 uCropMax;
#include <vol_value_scale>

// labels (material.labelField), composite mode only. Nested: VOLUME_MODE is read only with VOL_LABELS (the kernels
// get it only then, and GLSL has no undefined macro as 0)
#ifdef VOL_LABELS
#if VOLUME_MODE == 0
#define VOL_LABELS_ON
uniform highp sampler3D uLabelMap; // LabelColorVolume: label colour premultiplied by opacity
uniform float uLabelReady;
uniform float uLabelsOnly;         // 1: the label map is the field shown, the labels show alone
uniform float uLabelOpacity;
uniform mat4 uLabelTransform;      // texture coordinate to that of the label map (their patient spaces)
#endif
#endif

float volSample(vec3 uvw);
vec4 volClassify(float v, vec3 uvw);
float volSampleDetail = 1.0;
vec3 volWarp(vec3 uvw);

// value on the transfer function at a texture coordinate, before the value scale, not clamped to the range
float volRawValue(vec3 uvw) {
    return volSample(uvw) * uValueMap.x + uValueMap.y;
}

// value on the transfer function at a texture coordinate (after the value scale)
float volValue(vec3 uvw) {
    return volScale(volRawValue(uvw));
}

// the transfer function at a value: texel i holds the value at i / (width - 1) (TransferFunction.bake), its centre is
// at (i + 0.5) / width
vec4 volClassifyTransfer(float v) {
    return texture(transferMap, vec2((clamp(v, 0.0, 1.0) * (VOL_TF_WIDTH - 1.0) + 0.5) / VOL_TF_WIDTH, 0.5));
}

// outside the crop box: not drawn
bool volCropped(vec3 uvw) {
    return any(lessThan(uvw, uCropMin)) || any(greaterThan(uvw, uCropMax));
}

#ifdef VOL_LABELS_ON
// colour and opacity of the labels at a texture coordinate (linear filtering of premultiplied colour: smooth edges)
vec4 volLabel(vec3 uvw) {
    if (uLabelReady < 0.5) return vec4(0.0);
    vec3 l = (uLabelTransform * vec4(uvw, 1.0)).xyz;
    if (any(lessThan(l, vec3(0.0))) || any(greaterThan(l, vec3(1.0)))) return vec4(0.0);
    vec4 c = texture(uLabelMap, l);
    return c.a > 1.0 / 512.0 ? vec4(c.rgb / c.a, c.a * uLabelOpacity) : vec4(0.0);
}
#endif

// region default hooks

#ifndef VOL_CUSTOM_SAMPLE
float volSample(vec3 uvw) {
    return volReconstruct(volumeMap, uvw); // sampling.glsl
}
#endif

#ifndef VOL_CUSTOM_WARP
vec3 volWarp(vec3 uvw) {
    return uvw;
}
#endif

#ifndef VOL_CUSTOM_CLASSIFY
vec4 volClassify(float v, vec3 uvw) {
    #ifdef VOL_LABELS_ON
    if (uLabelsOnly > 0.5) return volLabel(uvw);
    vec4 s = volClassifyTransfer(v);
    // the labels over the scan: the larger opacity, the colours weighted by their opacities as the label is laid over
    // the scan (premultiplied over), so a transparent scan adds no colour to a label, nor a transparent label to the scan
    vec4 l = volLabel(uvw);
    float sw = s.a * (1.0 - l.a);
    float w = l.a + sw;
    vec3 rgb = w > 0.0 ? (l.rgb * l.a + s.rgb * sw) / w : s.rgb;
    return vec4(rgb, max(s.a, l.a));
    #else
    return volClassifyTransfer(v);
    #endif
}
#endif

// endregion
