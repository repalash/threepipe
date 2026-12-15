// The voxel model: what a volume holds at a texture coordinate, as colour and opacity. Shared by the ray march
// (volume.frag.glsl) and the lighting kernels (derived/opacityParams.ts), so the shadows and the ambient occlusion
// see the opacity that is drawn. Comes after sampling.glsl.
//
// Two hooks. A material extension replaces one by defining the matching VOL_CUSTOM_* macro and the function in its
// parsFragmentSnippet; with VolumeMaterialExtension.lightingKernels its code goes into the kernels too, where the same
// names hold (volumeMap, transferMap, uValueMap, volReconstruct, volClassifyTransfer).
//   float volSample(vec3 uvw)              raw texture value at a texture coordinate (0..1 per axis)
//   vec4  volClassify(float v, vec3 uvw)   value on the transfer function (0..1) to colour and opacity per voxel

uniform sampler3D volumeMap;       // the field
uniform sampler2D transferMap;     // RGBA lookup over 0..1, VOL_TF_WIDTH texels
uniform vec2 uValueMap;            // transfer function coordinate = texture value * x + y
uniform vec3 uCropMin;             // crop box in texture coordinates
uniform vec3 uCropMax;

float volSample(vec3 uvw);
vec4 volClassify(float v, vec3 uvw);

// value on the transfer function at a texture coordinate
float volValue(vec3 uvw) {
    return volSample(uvw) * uValueMap.x + uValueMap.y;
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

// region default hooks

#ifndef VOL_CUSTOM_SAMPLE
float volSample(vec3 uvw) {
    return volReconstruct(volumeMap, uvw); // sampling.glsl
}
#endif

#ifndef VOL_CUSTOM_CLASSIFY
vec4 volClassify(float v, vec3 uvw) {
    return volClassifyTransfer(v);
}
#endif

// endregion
