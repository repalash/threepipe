// Reconstruction of a field between its voxels, shared by the ray march (volSample) and the lighting kernels, so
// both see the same field.
//   VOL_CUBIC         tricubic B-spline from 8 linear lookups (Sigg and Hadwiger, "Fast Third-Order Texture
//                     Filtering", GPU Gems 2, chapter 20). Needs linear filtering.
//   VOL_FETCH_LINEAR  each linear lookup is made from 8 texel fetches: for a texture without hardware linear filtering
//                     (a float texture without OES_texture_float_linear), and in the lighting kernels, which do not
//                     depend on the filter of the texture (another material sharing the field may set it).
//   VOL_FETCH_NEAREST the nearest texel, fetched (the lighting kernels of a material that does not interpolate).

precision highp sampler3D;

float volLinearLookup(sampler3D s, vec3 uvw) {
    #ifdef VOL_FETCH_LINEAR
    // as LinearFilter with ClampToEdgeWrapping: texel centres at (i + 0.5) / size
    ivec3 size = textureSize(s, 0);
    vec3 c = uvw * vec3(size) - 0.5;
    vec3 fl = floor(c);
    vec3 f = c - fl;
    ivec3 i0 = clamp(ivec3(fl), ivec3(0), size - 1);
    ivec3 i1 = clamp(ivec3(fl) + 1, ivec3(0), size - 1);
    float c000 = texelFetch(s, ivec3(i0.x, i0.y, i0.z), 0).r;
    float c100 = texelFetch(s, ivec3(i1.x, i0.y, i0.z), 0).r;
    float c010 = texelFetch(s, ivec3(i0.x, i1.y, i0.z), 0).r;
    float c110 = texelFetch(s, ivec3(i1.x, i1.y, i0.z), 0).r;
    float c001 = texelFetch(s, ivec3(i0.x, i0.y, i1.z), 0).r;
    float c101 = texelFetch(s, ivec3(i1.x, i0.y, i1.z), 0).r;
    float c011 = texelFetch(s, ivec3(i0.x, i1.y, i1.z), 0).r;
    float c111 = texelFetch(s, ivec3(i1.x, i1.y, i1.z), 0).r;
    return mix(
        mix(mix(c000, c100, f.x), mix(c010, c110, f.x), f.y),
        mix(mix(c001, c101, f.x), mix(c011, c111, f.x), f.y), f.z);
    #else
    return texture(s, uvw).r;
    #endif
}

float volReconstruct(sampler3D s, vec3 uvw) {
    #if defined(VOL_FETCH_NEAREST)
    ivec3 size = textureSize(s, 0);
    return texelFetch(s, clamp(ivec3(floor(uvw * vec3(size))), ivec3(0), size - 1), 0).r;
    #elif defined(VOL_CUBIC)
    vec3 size = vec3(textureSize(s, 0));
    vec3 coord = uvw * size - 0.5;
    vec3 i = floor(coord);
    vec3 f = coord - i;
    vec3 f2 = f * f;
    vec3 f3 = f2 * f;
    vec3 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0;
    vec3 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
    vec3 w2 = (1.0 + 3.0 * f + 3.0 * f2 - 3.0 * f3) / 6.0;
    vec3 w3 = f3 / 6.0;
    vec3 g0 = w0 + w1;
    vec3 g1 = w2 + w3;
    vec3 p0 = (i - 0.5 + w1 / g0) / size; // texel centres at (i + 0.5) / size
    vec3 p1 = (i + 1.5 + w3 / g1) / size;
    float c000 = volLinearLookup(s, vec3(p0.x, p0.y, p0.z));
    float c100 = volLinearLookup(s, vec3(p1.x, p0.y, p0.z));
    float c010 = volLinearLookup(s, vec3(p0.x, p1.y, p0.z));
    float c110 = volLinearLookup(s, vec3(p1.x, p1.y, p0.z));
    float c001 = volLinearLookup(s, vec3(p0.x, p0.y, p1.z));
    float c101 = volLinearLookup(s, vec3(p1.x, p0.y, p1.z));
    float c011 = volLinearLookup(s, vec3(p0.x, p1.y, p1.z));
    float c111 = volLinearLookup(s, vec3(p1.x, p1.y, p1.z));
    float c00 = g0.x * c000 + g1.x * c100;
    float c10 = g0.x * c010 + g1.x * c110;
    float c01 = g0.x * c001 + g1.x * c101;
    float c11 = g0.x * c011 + g1.x * c111;
    return g0.z * (g0.y * c00 + g1.y * c10) + g1.z * (g0.y * c01 + g1.y * c11);
    #else
    return volLinearLookup(s, uvw); // the texture's own filter, or with VOL_FETCH_LINEAR 8 fetches
    #endif
}
