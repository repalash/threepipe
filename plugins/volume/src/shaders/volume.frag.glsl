// Volume ray march: fragment shader.
//
// The march calls five hook functions. A material extension can replace any of them: define the matching
// VOL_CUSTOM_* macro and the function in its parsFragmentSnippet (inserted just before main). volSample, volClassify
// and volWarp, and their defaults, are in classify.glsl (shared with the lighting kernels); the other defaults are at
// the end of this file.
//   vec3  volWarp(vec3 uvw)                         where the field and its light are read for a point of the ray
//                                                   (the content moves, the box and the depth stay)
//   float volSample(vec3 uvw)                       raw texture value at a texture coordinate (0..1 per axis)
//   vec4  volClassify(float v, vec3 uvw)            value on the transfer function (0..1) to colour and opacity per voxel
//   vec3  volShade(vec3 color, vec3 uvw, vec3 dir)  lighting of a sample; dir is the ray direction in texture space
//   void  volBlend(inout vec4 acc, vec4 s)          adds a sample (premultiplied colour) to the ray, front to back
//
// Lighting (VOL_LIGHTING, VolumeMaterial.shading) uses the three.js lights of the scene (material.lights) and the
// environment as spherical harmonics; the surface, volume and hybrid models follow vtk.js (vtkVolumeFS.glsl, BSD-3)
// and Exposure Render (Kroes et al. 2012).

precision highp sampler3D;

varying vec3 vOrigin;
varying vec3 vDirection;
varying vec3 vOriginView;
varying vec3 vDirectionView;

uniform vec3 uBoxSize;             // size of the box in object units, before its shear
uniform mat3 uShear;               // the shear of the box (VolumeObject.boxShear): object = uShear * ((uvw - 0.5) * uBoxSize)
uniform mat3 uShearInv;
uniform vec3 uVolumeSize;          // texel counts of the texture
uniform float uSamplingRate;       // samples per voxel along the ray
uniform float uDensity;            // opacity multiplier
#ifdef VOL_STEP_GROWTH
uniform float uStepGrowth;         // VolumeMaterial.stepGrowth: relative growth of the step per view unit from the camera
#endif
#ifdef VOL_NEAR_FADE
uniform float uNearFade;           // distance from the camera over which the opacity fades in, view units
#endif
#ifdef VOL_HAZE
uniform float uHaze;               // extinction of the air per view unit (VolumeMaterial.haze)
uniform vec3 uHazeColor;
#endif
uniform vec3 uPhysicalSize;        // size of the field in its units (voxel counts times spacing)
uniform float uOpacityUnit;        // distance in field units over which a sample has the transfer function opacity
uniform float uIsoValue;           // isosurface threshold on the transfer function coordinate (for its colour)
uniform float uIsoRaw;             // the threshold before the value scale, not clamped: the crossing is found on it
uniform vec2 uResolution;          // size of the target, for the depth lookup
uniform vec2 cameraNearFar;
uniform float frameCount;
uniform float uJitter;             // 0 or 1
uniform float uIntensity;          // scale of the colour: the transfer function colour is emitted light when unlit
uniform mat3 uNormalMatrix;        // object to view, for normals (object.normalMatrix)

#ifdef VOL_SKIP
// empty space skipping, see EmptySpaceMap and MinMaxBlocks
uniform highp sampler3D uSkipMap;   // Chebyshev distance in blocks to the nearest block that can show, / 255
uniform highp sampler3D uMinMaxMap; // range of texture values per block (min, max)
uniform float uSkipReady;          // 1 when uSkipMap is up to date
uniform float uSkipDilation;       // blocks the hooks can move content across (VOL_SKIP_BOUNDED)
uniform float uMinMaxReady;        // 1 when uMinMaxMap is up to date
uniform vec3 uBlockGrid;           // blocks along x, y, z
uniform float uBlockSize;          // voxels per block along each axis
uniform float uOpenEnds;           // 1: 0 and 1 in uMinMaxMap also stand for values below and above
uniform vec2 uOpenExtent;          // the smallest and largest texture value of the field: what an open end stands for
#endif

#ifdef VOL_LIGHTING
// VOL_LIGHTING: 1 surface, 2 volume, 3 hybrid (VolumeMaterial.shading)
uniform vec3 uEnvSH[9];            // environment radiance as spherical harmonics, world space (VolumePlugin)
uniform mat3 uEnvRotation;         // world direction to environment direction
uniform float uGradientFactor;     // hybrid: surface probability 1 - exp(-factor * |gradient per voxel|)
uniform float uAnisotropy;         // Henyey-Greenstein g of the volume scattering, -1 back to 1 forward
uniform float uMultipleScattering;  // energy of each multiple scattering octave (Wrenninge 2015), 0 for single scattering
uniform float uRoughness;          // of the surface shading
uniform float uSpecular;           // specular reflectance, F0 = 0.04 * specular
#endif

uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;

#ifdef VOL_SHADOWS
uniform highp sampler3D uLightMap; // LightVolume: transmittance and optical depth toward the shadow light (lightDepth.ts)
uniform float uLightReady;
uniform mat3 uLightPerm;           // texture coordinate to light volume coordinate (its axes are permuted)
uniform vec3 uLightOffset;         // shadow bias toward the light, in texture coordinates
uniform int uShadowLightType;      // 1 directional, 2 point, 3 spot (index in the three.js light arrays below)
uniform int uShadowLightIndex;
#endif

#ifdef VOL_CLOUD_LIGHT
#ifndef VOL_CLOUD_DEBUG
#define VOL_CLOUD_DEBUG 0
#endif
// LightCache (VolumeMaterial.lightModel 'cloud', after Cloud Lab): r the sun's optical depth (1 / (1 + 0.24 tau)), g the
// open sky above, b the lit mass (its mips: light from the neighbours), a the open space below and to the side
uniform highp sampler3D uCloudCache;
uniform float uCloudReady;
uniform vec3 uCloudSunStep;        // one cache voxel toward the sun, in texture coordinates
uniform float uCloudSunUnits;      // its length in opacity unit distances
uniform vec3 uCloudUpStep;         // one cache voxel up (world up)
uniform vec4 uCloudHeight;         // height in the box along world up, 0 to 1: dot(uvw, xyz) + w
uniform float uCloudScattering;    // light scattered more than once, from the neighbours and the sky
uniform vec3 uCloudSkyLight;       // light from the sky and from below, added to the environment's
uniform vec3 uCloudGroundLight;
uniform int uCloudLightType;       // the sun: 1 directional, 2 point, 3 spot, and its index
uniform int uCloudLightIndex;
#endif

#ifdef VOL_AO
uniform highp sampler3D uAOMap;    // AmbientOcclusionVolume
uniform float uAOReady;
uniform float uAOBias;             // lookup offset out of the surface, in voxels of the field
#endif

#ifdef VOL_GRADIENT_MAP
uniform highp sampler3D uGradientMap; // GradientField: direction * 0.5 + 0.5, length / VOL_GRADIENT_MAX
uniform float uGradientReady;
#endif

#include <common>
#ifdef VOL_LIGHTING
#include <lights_pars_begin>
#endif
#include <packing>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>

#ifndef VOLUME_MAX_STEPS
#define VOLUME_MAX_STEPS 2048
#endif

// VOL_DEBUG_STEPS: output the work per pixel instead of the image (VolumeMaterial.debugSteps)
#ifdef VOL_DEBUG_STEPS
#define VOL_COUNT(x) x += 1.0;
#else
#define VOL_COUNT(x)
#endif

vec3 volShade(vec3 color, vec3 uvw, vec3 dir);
void volBlend(inout vec4 acc, vec4 s);

// interleaved gradient noise (Jimenez 2014), animated by frame
float volNoise(vec2 p) {
    p += 5.588238 * mod(frameCount, 64.0);
    return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

vec2 volIntersectBox(vec3 o, vec3 d, vec3 bmin, vec3 bmax) {
    vec3 inv = 1.0 / d;
    vec3 t0 = (bmin - o) * inv;
    vec3 t1 = (bmax - o) * inv;
    vec3 tmin = min(t0, t1);
    vec3 tmax = max(t0, t1);
    return vec2(max(max(tmin.x, tmin.y), tmin.z), min(min(tmax.x, tmax.y), tmax.z));
}

// object space <-> texture coordinates (0..1 over the box): an affine map, a box slanted by its shear
vec3 volTexToObject(vec3 uvw) {
    return uShear * ((uvw - 0.5) * uBoxSize);
}
vec3 volObjectToTex(vec3 p) {
    return (uShearInv * p) / uBoxSize + 0.5;
}
vec3 volObjectDirToTex(vec3 d) {
    return (uShearInv * d) / uBoxSize;
}
// a gradient per texture unit to the object space normal direction (unnormalized): the inverse transpose of the map
vec3 volGradientToObject(vec3 g) {
    return transpose(uShearInv) * (g / uBoxSize);
}
// length in field units of a step in texture coordinates
float volPhysicalLength(vec3 dTex) {
    return length(uShear * (dTex * uPhysicalSize));
}

vec3 volGradient(vec3 uvw);
vec3 volLight(vec3 albedo, vec3 uvw, int model);

#ifdef VOL_LABELS_ON
// derivative of the label opacity per texture unit: the normal of label surfaces
vec3 volLabelGradient(vec3 uvw) {
    vec3 l = (uLabelTransform * vec4(uvw, 1.0)).xyz;
    vec3 size = vec3(textureSize(uLabelMap, 0));
    vec3 e = 1.0 / size;
    vec3 g = vec3(
        texture(uLabelMap, l + vec3(e.x, 0., 0.)).a - texture(uLabelMap, l - vec3(e.x, 0., 0.)).a,
        texture(uLabelMap, l + vec3(0., e.y, 0.)).a - texture(uLabelMap, l - vec3(0., e.y, 0.)).a,
        texture(uLabelMap, l + vec3(0., 0., e.z)).a - texture(uLabelMap, l - vec3(0., 0., e.z)).a
    ) * (0.5 * size * uLabelOpacity);
    // per label texture unit to per texture unit (chain rule)
    return transpose(mat3(uLabelTransform)) * g;
}
#endif

#ifdef VOL_SKIP
// the block of a texture coordinate: blocks of uBlockSize voxels, with voxel centres at integer coordinates. Block 0
// and the last block also cover the half voxel at the edges of the box.
vec3 volBlockOf(vec3 uvw) {
    return clamp(floor((uvw * uVolumeSize - 0.5) / uBlockSize), vec3(0.0), uBlockGrid - 1.0);
}

// the sample index, fractional, where the ray (sample k at base + stepTex * k) leaves the blocks lo to hi - 1.
// Sides at the edge of the grid are open: the edge blocks reach past the box.
float volBlocksExit(vec3 lo, vec3 hi, vec3 base, vec3 stepTex) {
    vec3 l = mix(lo * uBlockSize, vec3(-1e9), step(lo, vec3(0.0)));
    vec3 h = mix(hi * uBlockSize, vec3(1e9), step(uBlockGrid, hi));
    vec3 lt = (l + 0.5) / uVolumeSize;
    vec3 ht = (h + 0.5) / uVolumeSize;
    vec3 s = mix(stepTex, vec3(1e-20), lessThan(abs(stepTex), vec3(1e-20)));
    vec3 k = (mix(lt, ht, step(vec3(0.0), s)) - base) / s;
    return min(min(k.x, k.y), k.z);
}

// for a block with nothing to show, the sample index where the ray leaves the empty cube of blocks around it; else -1
float volEmptyExit(vec3 blk, vec3 base, vec3 stepTex) {
    float d = floor(texelFetch(uSkipMap, ivec3(blk), 0).r * 255.0 + 0.5) - uSkipDilation;
    if (d < 1.0) return -1.0;
    return volBlocksExit(blk - (d - 1.0), blk + d, base, stepTex);
}

// the range of values of a block on the transfer function coordinate
vec2 volBlockRange(vec3 blk) {
    vec2 mm = texelFetch(uMinMaxMap, ivec3(blk), 0).rg;
    float t0 = uOpenEnds > 0.5 && mm.x <= 0.0 ? min(uOpenExtent.x, 0.0) : mm.x;
    float t1 = uOpenEnds > 0.5 && mm.y >= 1.0 ? max(uOpenExtent.y, 1.0) : mm.y;
    // the scales are monotonic: the range of the scaled values is that of the scaled ends
    float v0 = volScale(t0 * uValueMap.x + uValueMap.y);
    float v1 = volScale(t1 * uValueMap.x + uValueMap.y);
    return vec2(min(v0, v1), max(v0, v1));
}
#endif

// the path tracer (lightModel 'pathtrace', shaders/pathtrace.ts)
#include <vol_pathtrace>

void main() {
    // ray in object space, parametrized by t' along the unnormalized direction (same as the view-space ray); the box
    // (slanted by its shear) and the crop are a box in texture coordinates, and the map is affine: same t'
    vec2 bounds = volIntersectBox(volObjectToTex(vOrigin), volObjectDirToTex(vDirection), max(vec3(0.0), uCropMin), min(vec3(1.0), uCropMax));
    if (!isOrthographic) bounds.x = max(bounds.x, 0.0); // camera inside the box
    // only what the camera sees, between its near and far planes (view space z = -near .. -far): the part of the box
    // behind the camera or past the far plane is not drawn (an orthographic ray starts behind the box)
    {
        float dz = vDirectionView.z;
        if (abs(dz) > 1e-12) {
            float tNear = (-cameraNearFar.x - vOriginView.z) / dz;
            float tFar = (-cameraNearFar.y - vOriginView.z) / dz;
            bounds.x = max(bounds.x, min(tNear, tFar));
            bounds.y = min(bounds.y, max(tNear, tFar));
        } else if (vOriginView.z > -cameraNearFar.x || vOriginView.z < -cameraNearFar.y) discard;
    }

    // clip planes (material.clippingPlanes) shorten the ray instead of cutting the box surface. A point P (view space)
    // is clipped by a plane when dot(-P, plane.xyz) > plane.w (clipping_planes_fragment): along the ray, when a + b t > 0
    #if NUM_CLIPPING_PLANES > 0
    // union planes: each one clips on its own
    for (int i = 0; i < UNION_CLIPPING_PLANES; i++) {
        vec4 plane = clippingPlanes[i];
        float a = -dot(vOriginView, plane.xyz) - plane.w;
        float b = -dot(vDirectionView, plane.xyz);
        if (abs(b) < 1e-8) { if (a > 0.0) discard; }
        else if (b > 0.0) bounds.y = min(bounds.y, -a / b);
        else bounds.x = max(bounds.x, -a / b);
    }
    #endif
    // intersection planes (clipIntersection): a point is clipped when all of them clip it, an interval of the ray
    vec2 clipped = vec2(1e20, -1e20);
    #if NUM_CLIPPING_PLANES > UNION_CLIPPING_PLANES
    clipped = vec2(-1e20, 1e20);
    for (int i = UNION_CLIPPING_PLANES; i < NUM_CLIPPING_PLANES; i++) {
        vec4 plane = clippingPlanes[i];
        float a = -dot(vOriginView, plane.xyz) - plane.w;
        float b = -dot(vDirectionView, plane.xyz);
        if (abs(b) < 1e-8) { if (a <= 0.0) clipped = vec2(1e20, -1e20); }
        else if (b > 0.0) clipped.x = max(clipped.x, -a / b);
        else clipped.y = min(clipped.y, -a / b);
    }
    if (clipped.x < clipped.y) {
        // at an end of the ray it shortens it; in the middle, the samples in it are left out (volClipped)
        if (clipped.x <= bounds.x && clipped.y >= bounds.y) discard;
        if (clipped.x <= bounds.x) bounds.x = max(bounds.x, clipped.y);
        else if (clipped.y >= bounds.y) bounds.y = min(bounds.y, clipped.x);
    }
    #endif

    // opaque scene geometry, from the G-buffer depth (GBufferPlugin) or the depth buffer (DepthBufferPlugin)
    // (not when the surface writes its depth, iso mode: the depth test does it, and the G-buffer may hold this surface)
    #if defined(HAS_NORMAL_DEPTH_BUFFER) && HAS_NORMAL_DEPTH_BUFFER == 1 && !defined(VOL_WRITE_DEPTH)
    {
        // GBufferPlugin: linear depth between the near and far planes
        float sceneDepth = getDepth(gl_FragCoord.xy / uResolution);
        if (sceneDepth < 0.999 && abs(vDirectionView.z) > 1e-8) {
            float sceneViewZ = -mix(cameraNearFar.x, cameraNearFar.y, sceneDepth);
            bounds.y = min(bounds.y, (sceneViewZ - vOriginView.z) / vDirectionView.z);
        }
    }
    #elif defined(HAS_DEPTH_BUFFER) && HAS_DEPTH_BUFFER == 1 && !defined(VOL_WRITE_DEPTH)
    {
        // DepthBufferPlugin: the depth of the depth buffer (window depth), unpacked
        float sceneDepth = getDepth(gl_FragCoord.xy / uResolution);
        // the cleared depth (1, packed) is the background; perspective depth is not linear, so a mesh far from the
        // camera can be just below 1 (0.9991 at 100 of near 0.1, far 1000)
        if (sceneDepth < 0.9999999 && abs(vDirectionView.z) > 1e-8) {
            float sceneViewZ = isOrthographic ?
                orthographicDepthToViewZ(sceneDepth, cameraNearFar.x, cameraNearFar.y) :
                perspectiveDepthToViewZ(sceneDepth, cameraNearFar.x, cameraNearFar.y);
            bounds.y = min(bounds.y, (sceneViewZ - vOriginView.z) / vDirectionView.z);
        }
    }
    #endif

    if (bounds.x >= bounds.y) discard;

    // texture space ray: sample k is at base + stepTex * k, for k from 0 to steps - 1 (up to kEnd, the end of the ray)
    vec3 dirTex = volObjectDirToTex(vDirection);
    float voxelsPerUnit = length(dirTex * uVolumeSize); // voxels crossed per unit of t'
    #ifdef VOL_LABELS_ON
    // a label map finer than the scan sets the step too, so thin labelled structures are not stepped over
    if (uLabelReady > 0.5) voxelsPerUnit = max(voxelsPerUnit, length((mat3(uLabelTransform) * dirTex) * vec3(textureSize(uLabelMap, 0))));
    #endif
    float dtRate = 1.0 / (max(uSamplingRate, 1e-3) * voxelsPerUnit);
    // a ray longer than VOLUME_MAX_STEPS samples takes longer steps, so it still reaches the end
    float dt = max(dtRate, (bounds.y - bounds.x) / float(VOLUME_MAX_STEPS));
    // opacity correction for the physical length of a step, in opacity unit distances
    float opacityExp = uDensity * volPhysicalLength(dirTex * dt) / max(uOpacityUnit, 1e-12);
    vec3 startTex = volObjectToTex(vOrigin + vDirection * bounds.x);
    vec3 stepTex = dirTex * dt;
    float offset = uJitter > 0.5 ? volNoise(gl_FragCoord.xy) : 0.5;
    vec3 base = startTex + stepTex * offset;
    vec3 uvw = base;
    // the end of the ray in sample index; samples past it (outside the crop, a clip plane or an opaque mesh) are not read
    float kEnd = (bounds.y - bounds.x) / dt - offset;
    int steps = int(clamp(floor(kEnd) + 1.0, 0.0, float(VOLUME_MAX_STEPS)));
    float fsteps = float(steps);
    #if VOLUME_MODE != 4
    if (steps == 0) discard; // shorter than half a step: no sample (an isosurface searches from the entry, below)
    #endif
    vec3 dirN = normalize(dirTex);
    // the ray parameter of sample k, for the intersection clip planes
    #define VOL_T(k) (bounds.x + (offset + (k)) * dt)
    #if NUM_CLIPPING_PLANES > UNION_CLIPPING_PLANES
    #define VOL_CLIPPED(k) (VOL_T(k) > clipped.x && VOL_T(k) < clipped.y)
    #else
    #define VOL_CLIPPED(k) false
    #endif

    // empty space skipping: only samples that add nothing are skipped, so the image is the same. Off with a custom
    // volClassify, and with a volSample or volWarp that does not bound what it changes (VOL_SKIP_BOUNDED: the empty
    // space map widens the ranges and the march shortens the distances by its bounds; the per-block ranges of MIP and
    // MinIP cannot follow a moved content). The maps know the transfer function, not the labels
    #if defined(VOL_SKIP) && !defined(VOL_CUSTOM_CLASSIFY) && !defined(VOL_LABELS_ON) && (defined(VOL_SKIP_BOUNDED) || (!defined(VOL_CUSTOM_SAMPLE) && !defined(VOL_CUSTOM_WARP)))
    #if !defined(VOL_SKIP_BOUNDED) || (VOLUME_MODE != 1 && VOLUME_MODE != 2)
    #define VOL_SKIP_ON
    #endif
    #endif

    vec4 acc = vec4(0.0);
    float k = 0.0;
    float nIter = 0.0;    // loop iterations, with VOL_DEBUG_STEPS
    float nSamples = 0.0; // samples read

    #if VOLUME_MODE == 0 || VOLUME_MODE == 5 // composite (direct volume rendering), x-ray
    #ifdef VOL_PATHTRACE
    // volumetric path tracing: one path per pixel and frame, averaged by ProgressivePlugin
    #ifdef VOL_PT_CINEMATIC
    acc = volPathTraceCinematic(vOrigin + vDirection * bounds.x, normalize(vDirection), (bounds.y - bounds.x) * length(vDirection));
    #else
    acc = volPathTrace(vOrigin + vDirection * bounds.x, normalize(vDirection), (bounds.y - bounds.x) * length(vDirection));
    #endif
    #else
    #if VOLUME_MODE == 5
    float tau = 0.0;
    #endif
    #ifdef VOL_SKIP_ON
    float kCheck = 0.0; // the next sample to look at the map: the maps are read once per block
    #endif
    #if VOLUME_MODE == 0 && defined(VOL_HAZE)
    float hazeFirst = 0.0; // the distance from the camera, weighted by what each sample adds
    #endif
    #if VOLUME_MODE == 0 && defined(VOL_STEP_GROWTH)
    // steps that grow with the distance from the camera, dt (1 + g d) (Cloud Lab: g 0.04 per km). Sample n is at
    // t_n = (t_0 + C) (1 + b)^n - C (b = g dt per unit of t in view units, C = dt / b), a lattice fixed for the pixel:
    // a skip lands on the sample the march without skipping reads. k stays the position in base steps
    float growB = max(uStepGrowth * dt * length(vDirectionView), 1e-7);
    float growC = dt / growB;
    float growT0 = bounds.x + offset * dt + growC;
    float growL = log(1.0 + growB);
    #define VOL_GROW_K(n) ((growT0 * exp((n) * growL) - growC - bounds.x) / dt - offset)
    float n = 0.0;
    #endif
    for (int i = 0; i < VOLUME_MAX_STEPS; i++) {
        #if VOLUME_MODE == 0 && defined(VOL_STEP_GROWTH)
        k = VOL_GROW_K(n);
        if (k > kEnd) break;
        #else
        if (k >= fsteps) break;
        #endif
        VOL_COUNT(nIter)
        uvw = base + stepTex * k;
        #ifdef VOL_SKIP_ON
        if (k >= kCheck && uSkipReady > 0.5) {
            vec3 blk = volBlockOf(uvw);
            float kExit = volEmptyExit(blk, base, stepTex);
            // samples before kExit are in the empty cube and have zero opacity
            #if VOLUME_MODE == 0 && defined(VOL_STEP_GROWTH)
            // the first sample of the lattice at or past kExit
            if (kExit > k) { n = max(n + 1.0, ceil(log((bounds.x + (offset + kExit) * dt + growC) / growT0) / growL - 1e-4)); continue; }
            #else
            if (kExit > k) { k = ceil(kExit); continue; }
            #endif
            kCheck = max(k + 1.0, floor(volBlocksExit(blk, blk + 1.0, base, stepTex)));
        }
        #endif
        #if VOLUME_MODE == 0 && defined(VOL_STEP_GROWTH)
        if (VOL_CLIPPED(k)) { n += 1.0; continue; } // intersection clip planes
        #else
        if (VOL_CLIPPED(k)) { k += 1.0; continue; } // intersection clip planes
        #endif
        VOL_COUNT(nSamples)
        // where the field and its light are read for this point (volWarp: the content can move, the box stays)
        vec3 q = volWarp(uvw);
        vec4 s = volClassify(volValue(q), q);
        #if VOLUME_MODE == 0
        #if defined(VOL_NEAR_FADE) || defined(VOL_HAZE)
        // the distance of the sample from the camera, in view units
        float dView = length(vOriginView + (bounds.x + dt * (k + offset)) * vDirectionView);
        #endif
        #ifdef VOL_NEAR_FADE
        // thinner next to the camera, so a camera inside a dense medium sees through it (Cloud Lab's near fade)
        s.a *= smoothstep(0.114 * uNearFade, uNearFade, dView);
        #endif
        if (s.a > 0.0) {
            #ifdef VOL_STEP_GROWTH
            // the opacity of this step's length, in base steps
            s.a = 1.0 - pow(max(1.0 - s.a, 0.0), opacityExp * (VOL_GROW_K(n + 1.0) - k));
            #else
            s.a = 1.0 - pow(max(1.0 - s.a, 0.0), opacityExp);
            #endif
            s.rgb = volShade(s.rgb, q, dirN) * s.a;
            #ifdef VOL_HAZE
            float aBefore = acc.a;
            #endif
            volBlend(acc, s);
            #ifdef VOL_HAZE
            hazeFirst += (acc.a - aBefore) * dView;
            #endif
            if (acc.a > 0.99) break;
        }
        #else
        tau += s.a;
        #endif
        #if VOLUME_MODE == 0 && defined(VOL_STEP_GROWTH)
        n += 1.0;
        #else
        k += 1.0;
        #endif
    }
    #if VOLUME_MODE == 0 && defined(VOL_HAZE)
    // the air between the camera and what the volume shows (Cloud Lab): the distance its light travels, the weighted
    // depth of the samples and the far end of the ray for what passes through, fades it toward the haze colour
    float hazeTravel = hazeFirst + (1.0 - acc.a) * length(vOriginView + bounds.y * vDirectionView);
    acc.rgb = mix(acc.rgb, uHazeColor * acc.a, 1.0 - exp(-uHaze * hazeTravel));
    #endif
    #if VOLUME_MODE == 5 // summed absorption, grey
    float a = 1.0 - exp(-tau * opacityExp);
    vec4 s = volClassify(1.0, uvw);
    acc = vec4(s.rgb * a, a);
    #endif

    #endif // VOL_PATHTRACE
    #elif VOLUME_MODE == 1 || VOLUME_MODE == 2 // maximum / minimum intensity projection
    float best = VOLUME_MODE == 1 ? -1e20 : 1e20;
    float read = 0.0;
    #ifdef VOL_SKIP_ON
    float kCheck = 0.0;
    #endif
    for (int i = 0; i < VOLUME_MAX_STEPS; i++) {
        if (k >= fsteps) break;
        VOL_COUNT(nIter)
        uvw = base + stepTex * k;
        #ifdef VOL_SKIP_ON
        if (k >= kCheck && uMinMaxReady > 0.5) {
            vec3 blk = volBlockOf(uvw);
            float kExit = volBlocksExit(blk, blk + 1.0, base, stepTex);
            // a block whose values cannot beat the best so far is skipped
            vec2 r = volBlockRange(blk);
            if ((VOLUME_MODE == 1 ? r.y <= best : r.x >= best) && kExit > k) { k = ceil(kExit); continue; }
            kCheck = max(k + 1.0, floor(kExit));
        }
        #endif
        if (VOL_CLIPPED(k)) { k += 1.0; continue; } // intersection clip planes
        read += 1.0;
        VOL_COUNT(nSamples)
        float v = volValue(volWarp(uvw));
        best = VOLUME_MODE == 1 ? max(best, v) : min(best, v);
        k += 1.0;
    }
    if (read == 0.0) discard;
    vec4 s = volClassify(best, uvw);
    acc = vec4(s.rgb * s.a, s.a);

    #elif VOLUME_MODE == 3 // average intensity
    float sum = 0.0;
    float count = 0.0;
    for (int i = 0; i < VOLUME_MAX_STEPS; i++) {
        if (k >= fsteps) break;
        VOL_COUNT(nIter)
        uvw = base + stepTex * k;
        if (!VOL_CLIPPED(k)) {
            VOL_COUNT(nSamples)
            sum += volRawValue(volWarp(uvw));
            count += 1.0;
        }
        k += 1.0;
    }
    if (count == 0.0) discard;
    // the mean of the values, then the value scale (the scale of the mean, not the mean of the scaled values)
    vec4 s = volClassify(volScale(sum / count), uvw);
    acc = vec4(s.rgb * s.a, s.a);

    #elif VOLUME_MODE == 4 // isosurface: the first crossing between a sample and the next one (or the end of the ray)
    // k is the start of the pair searched: the entry of the ray (k = -offset) first, so a crossing before the first
    // sample is found too, then each sample; the pair ends at the next sample, or the end of the ray
    k = -offset;
    // (on the values before the value scale, which clamps to the range: a threshold outside it stays apart)
    float prevV = volRawValue(volWarp(startTex));
    bool hit = false;
    #ifdef VOL_SKIP_ON
    float kCheck = 0.0;
    #endif
    for (int i = 0; i < VOLUME_MAX_STEPS + 1; i++) {
        if (k >= fsteps) break;
        VOL_COUNT(nIter)
        uvw = base + stepTex * k;
        #ifdef VOL_SKIP_ON
        if (k >= kCheck && uSkipReady > 0.5) {
            vec3 blk = volBlockOf(uvw);
            float kExit = volEmptyExit(blk, base, stepTex);
            // to the last sample in the empty cube: no crossing is inside it, but there can be one between that
            // sample and the next
            float kLast = min(ceil(kExit) - 1.0, fsteps - 1.0);
            if (kLast > k) { k = kLast; prevV = volRawValue(volWarp(base + stepTex * k)); kCheck = k + 1.0; continue; }
            kCheck = max(floor(k) + 1.0, floor(volBlocksExit(blk, blk + 1.0, base, stepTex)));
        }
        #endif
        // the next sample, or the end of the ray
        float kNext = min(floor(k) + 1.0, kEnd);
        if (kNext <= k) break;
        VOL_COUNT(nSamples)
        vec3 next = base + stepTex * kNext;
        float v = volRawValue(volWarp(next));
        // the parts of the pair outside the clipped interval of the intersection planes (empty without them), in
        // order: [k, min(kNext, c0)] and [max(k, c1), kNext]. Only those are searched for the crossing.
        float c0 = (clipped.x - bounds.x) / dt - offset;
        float c1 = (clipped.y - bounds.x) / dt - offset;
        for (int part = 0; part < 2; part++) {
            float pa = k, pb = kNext;
            if (c0 < c1) {
                pa = part == 0 ? k : max(k, c1);
                pb = part == 0 ? min(kNext, c0) : kNext;
            } else if (part == 1) break;
            if (pb <= pa) continue;
            vec3 a = base + stepTex * pa;
            vec3 b = base + stepTex * pb;
            float va = pa == k ? prevV : volRawValue(volWarp(a));
            float vb = pb == kNext ? v : volRawValue(volWarp(b));
            if ((va - uIsoRaw) * (vb - uIsoRaw) > 0.0 || va == vb) continue;
            // refine between a and b by bisection
            for (int j = 0; j < 6; j++) {
                vec3 m = 0.5 * (a + b);
                float vm = volRawValue(volWarp(m));
                if ((va - uIsoRaw) * (vm - uIsoRaw) <= 0.0) { b = m; } else { a = m; va = vm; }
            }
            uvw = 0.5 * (a + b);
            hit = true;
            break;
        }
        if (hit) break;
        prevV = v;
        if (kNext >= kEnd) break;
        k = kNext;
    }
    #ifndef VOL_DEBUG_STEPS
    if (!hit) discard;
    #endif
    // the surface is drawn where it is found (uvw: its depth); its colour, normal and light come from where the field was
    // read (volWarp)
    vec3 q = volWarp(uvw);
    vec4 s = volClassify(uIsoValue, q);
    #ifdef VOL_LIGHTING
    acc = vec4(volLight(s.rgb, q, 1), 1.0);
    #else
    vec3 n = volGradientToObject(volGradient(q)); // object space normal direction, unnormalized
    vec3 nView = normalize(uNormalMatrix * n);
    if (dot(nView, vDirectionView) > 0.0) nView = -nView;
    // headlight: diffuse plus a little ambient, until scene lights come in phase 3
    vec3 l = normalize(-vDirectionView);
    float diffuse = max(dot(nView, l), 0.0);
    float spec = pow(max(dot(reflect(-l, nView), l), 0.0), 32.0) * 0.25;
    acc = vec4(s.rgb * (0.25 + 0.75 * diffuse) + spec, 1.0);
    #endif
    #endif

    #ifndef VOL_DEBUG_STEPS
    if (acc.a <= 0.0) discard;
    #endif

    // premultiplied colour
    #ifdef VOL_GBUFFER
    // G-buffer of an isosurface (VolumeGBufferMaterial): view space position and normal of the hit
    vec3 normal = normalize(uNormalMatrix * volGradientToObject(volGradient(volWarp(uvw))));
    if (dot(normal, vDirectionView) > 0.0) normal = -normal;
    vec3 gbViewPosition = (modelViewMatrix * vec4(volTexToObject(uvw), 1.0)).xyz;
    // defined by VolumeGBufferMaterial; vViewPosition is -mvPosition, as in three.js
    volGBufferOutput(normal, -gbViewPosition);
    #elif defined(VOL_DEPTH_OUTPUT)
    // depth pass of an isosurface (VolumeDepthMaterial, DepthBufferPlugin): the depth of the hit, packed as
    // MeshDepthMaterial does (DEPTH_PACKING)
    vec4 depthClip = projectionMatrix * modelViewMatrix * vec4(volTexToObject(uvw), 1.0);
    float fragCoordZ = 0.5 * depthClip.z / depthClip.w + 0.5;
    #if DEPTH_PACKING == 3200
    gl_FragColor = vec4(vec3(1.0 - fragCoordZ), 1.0);
    #elif DEPTH_PACKING == 3201
    gl_FragColor = packDepthToRGBA(fragCoordZ);
    #elif DEPTH_PACKING == 3202
    gl_FragColor = vec4(packDepthToRGB(fragCoordZ), 1.0);
    #elif DEPTH_PACKING == 3203
    gl_FragColor = vec4(packDepthToRG(fragCoordZ), 0.0, 1.0);
    #endif
    #else
    gl_FragColor = vec4(acc.rgb * uIntensity, acc.a);
    #endif

    #include <logdepthbuf_fragment>

    #ifdef VOL_WRITE_DEPTH
    // depth of the surface instead of the back face of the box, so it is depth tested with the scene
    vec4 hitClip = projectionMatrix * modelViewMatrix * vec4(volTexToObject(uvw), 1.0);
    #ifdef USE_LOGDEPTHBUF
    gl_FragDepth = isOrthographic ? (hitClip.z / hitClip.w) * 0.5 + 0.5 : log2(1.0 + hitClip.w) * logDepthBufFC * 0.5;
    #else
    gl_FragDepth = (hitClip.z / hitClip.w) * 0.5 + 0.5;
    #endif
    #endif
    #if !defined(VOL_GBUFFER) && !defined(VOL_DEPTH_OUTPUT)
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #endif

    #ifdef VOL_DEBUG_STEPS
    // red: samples read, green: loop iterations, blue: samples without skipping; 1 is 512
    gl_FragColor = vec4(nSamples, nIter, fsteps, 512.0) / 512.0;
    #endif
}

// derivative of the transfer function coordinate per texture unit
vec3 volGradient(vec3 uvw) {
    #ifdef VOL_LABELS_ON
    // label surfaces take their normal from the label opacity, where the labels are more opaque than the scan
    if (uLabelReady > 0.5) {
        if (uLabelsOnly > 0.5) return volLabelGradient(uvw);
        float la = volLabel(uvw).a;
        if (la > 0.0 && la >= volClassifyTransfer(volValue(uvw)).a) return volLabelGradient(uvw);
    }
    #endif
    // the value scale stretches the gradient by its slope (chain rule); an isosurface needs only its direction (the
    // slope is 0 outside the range, where a threshold can be)
    #if VOL_VALUE_SCALE != 0 && VOLUME_MODE != 4
    float slope = volScaleSlope(volSample(uvw) * uValueMap.x + uValueMap.y);
    #else
    float slope = 1.0;
    #endif
    #if defined(VOL_GRADIENT_MAP) && !defined(VOL_CUSTOM_SAMPLE)
    if (uGradientReady > 0.5) {
        vec4 g = texture(uGradientMap, uvw);
        return (g.rgb * 2.0 - 1.0) * (max(g.a, 1.0 / 255.0) * VOL_GRADIENT_MAX) * uVolumeSize * uValueMap.x * slope;
    }
    #endif
    vec3 e = 1.0 / uVolumeSize;
    return vec3(
        volSample(uvw + vec3(e.x, 0., 0.)) - volSample(uvw - vec3(e.x, 0., 0.)),
        volSample(uvw + vec3(0., e.y, 0.)) - volSample(uvw - vec3(0., e.y, 0.)),
        volSample(uvw + vec3(0., 0., e.z)) - volSample(uvw - vec3(0., 0., e.z))
    ) * (0.5 * uVolumeSize * uValueMap.x * slope);
}

#ifdef VOL_LIGHTING

float volShadow(vec3 uvw, int type, int index) {
    #ifdef VOL_SHADOWS
    if (uLightReady > 0.5 && type == uShadowLightType && index == uShadowLightIndex) return exp(-volLightDepth(texture(uLightMap, uLightPerm * (uvw + uLightOffset)).rg));
    #endif
    return 1.0;
}

float volAmbientOcclusion(vec3 uvw) {
    #ifdef VOL_AO
    if (uAOReady > 0.5) return texture(uAOMap, uvw).r;
    #endif
    return 1.0;
}

// Henyey-Greenstein phase function, per steradian
float volPhase(float cosTheta) {
    float g = uAnisotropy;
    float g2 = g * g;
    return RECIPROCAL_PI * 0.25 * (1.0 - g2) / pow(max(1.0 + g2 - 2.0 * g * cosTheta, 1e-4), 1.5);
}

// GGX specular as three.js BRDF_GGX (lights_physical_pars_fragment)
vec3 volSpecularGGX(vec3 l, vec3 v, vec3 n, vec3 f0, float roughness) {
    float alpha = pow2(max(roughness, 0.03));
    vec3 h = normalize(l + v);
    float dotNL = saturate(dot(n, l));
    float dotNV = saturate(dot(n, v));
    float dotNH = saturate(dot(n, h));
    float dotVH = saturate(dot(v, h));
    vec3 F = F_Schlick(f0, 1.0, dotVH);
    float a2 = pow2(alpha);
    float gv = dotNL * sqrt(a2 + (1.0 - a2) * pow2(dotNV));
    float gl = dotNV * sqrt(a2 + (1.0 - a2) * pow2(dotNL));
    float V = 0.5 / max(gv + gl, EPSILON);
    float D = RECIPROCAL_PI * a2 / pow2(pow2(dotNH) * (a2 - 1.0) + 1.0);
    return F * (V * D);
}

// Henyey-Greenstein phase function with an anisotropy g, per steradian
float volPhaseG(float cosTheta, float g) {
    float g2 = g * g;
    return RECIPROCAL_PI * 0.25 * (1.0 - g2) / pow(max(1.0 + g2 - 2.0 * g * cosTheta, 1e-4), 1.5);
}

// Light scattered toward the eye by the volume, for the transmittance T toward the light. With multiple scattering,
// the approximation of Wrenninge ("Art-Directable Multiple Volumetric Scattering", 2015; as in Hillaire,
// "Physically Based Sky, Atmosphere and Cloud Rendering in Frostbite", 2016): octave i has energy b^i, sees the
// optical depth scaled by a^i (T^(a^i)) and a phase function of anisotropy g * c^i, with a = c = 0.5, b <= a.
float volScatter(float cosTheta, float transmittance) {
    float s = volPhase(cosTheta) * transmittance;
    #ifdef VOL_MULTIPLE_SCATTERING
    float a = 1.0, b = 1.0, c = 1.0;
    for (int i = 1; i < 4; i++) {
        a *= 0.5; b *= uMultipleScattering; c *= 0.5;
        s += b * volPhaseG(cosTheta, uAnisotropy * c) * pow(transmittance, a);
    }
    #endif
    return s;
}

void volAddLight(IncidentLight light, float shadow, vec3 n, vec3 v, vec3 albedo, vec3 f0, inout vec3 surface, inout vec3 volume) {
    if (!light.visible) return;
    vec3 c = light.color * shadow;
    float dotNL = saturate(dot(n, light.direction));
    surface += dotNL * c * (BRDF_Lambert(albedo) + volSpecularGGX(light.direction, v, n, f0, uRoughness));
    // light travels along -direction and is scattered toward the eye; the shadow is the transmittance to the light
    volume += albedo * light.color * volScatter(dot(-light.direction, v), shadow);
}

#ifdef VOL_CLOUD_LIGHT
bool volCloudSun(int type, int index) {
    return uCloudReady > 0.5 && type == uCloudLightType && index == uCloudLightIndex;
}

// extinction per opacity unit distance at a point, from the voxel model as the march sees it; none outside the box
float volSigma(vec3 q) {
    if (any(lessThan(q, vec3(0.0))) || any(greaterThan(q, vec3(1.0))) || volCropped(q)) return 0.0;
    return -uDensity * log(max(1.0 - volClassify(volValue(q), q).a, 1e-6));
}

// Cloud Lab's phase function: an isotropic part and three Henyey-Greenstein lobes (forward 0.64 and 0.89, back
// -0.28), normalized per steradian here (Cloud Lab leaves out the 1 / 4 pi)
float volCloudPhase(float mu) {
    return 0.22 * 0.25 * RECIPROCAL_PI + 0.335 * volPhaseG(mu, 0.64) + 0.043 * volPhaseG(mu, 0.89) + 0.13 * volPhaseG(mu, -0.28);
}

// radiance from the sky (the environment's spherical harmonics and the ambient light) toward a world direction
vec3 volSkyRadiance(vec3 dirWorld) {
    vec3 d = normalize(uEnvRotation * dirWorld);
    vec3 r = uEnvSH[0] * 0.282095
        + uEnvSH[1] * 0.488603 * d.y + uEnvSH[2] * 0.488603 * d.z + uEnvSH[3] * 0.488603 * d.x
        + uEnvSH[4] * 1.092548 * d.x * d.y + uEnvSH[5] * 1.092548 * d.y * d.z + uEnvSH[6] * 0.315392 * (3.0 * d.z * d.z - 1.0)
        + uEnvSH[7] * 1.092548 * d.x * d.z + uEnvSH[8] * 0.546274 * (d.x * d.x - d.y * d.y);
    return max(r, vec3(0.0)) + ambientLightColor * RECIPROCAL_PI;
}

// the optical depth toward the sun: two short taps of the field near the sample (the detail finer than the cache),
// then the cache from 1.78 of its voxels on (Cloud Lab: 0.035 and 0.128 km, the cache at 0.205 km). As Cloud Lab's
// scatter, the first tap reads a coarser detail and the second the stored field (volSampleDetail, classify.glsl)
float volCloudSunDepth(vec3 uvw) {
    vec3 st = uCloudSunStep;
    volSampleDetail = 0.5;
    float near = volSigma(uvw + st * 0.3) * 0.67;
    volSampleDetail = 0.0;
    near = (near + volSigma(uvw + st * 1.11) * 1.11) * uCloudSunUnits;
    volSampleDetail = 1.0;
    return near + volDecodeLightDepth(textureLod(uCloudCache, uvw + st * 1.78, 0.0).r);
}

// the light scattered toward the sky and from the ground, weighted by how open the sky is above and the space below
vec3 volCloudFill(vec3 uvw, vec3 sunColor, vec4 aperture) {
    float h = clamp(dot(uvw, uCloudHeight.xyz) + uCloudHeight.w, 0.0, 1.0);
    vec3 sky = volSkyRadiance(vec3(0.0, 1.0, 0.0)) + uCloudSkyLight;
    vec3 bounce = volSkyRadiance(vec3(0.0, -1.0, 0.0)) + uCloudGroundLight;
    vec3 fill = sky * (0.038 + 0.095 * h + (0.16 + 0.34 * h) * aperture.g) + bounce * (0.245 + 0.19 * (1.0 - h));
    return fill + aperture.a * 0.24 * (bounce * 0.76 + sunColor * 0.041 * 0.25 * RECIPROCAL_PI + sky * 0.092);
}

// Cloud Lab's light of the sun at a sample (engine/trace.glsl scatter): the beam through the optical depth with the
// phase function, three scattering orders with ever weaker extinction and broader lobes, the light of the lit
// neighbours, and the fill from the sky; darker where the light comes from behind and the sky is blocked
void volAddCloudSun(IncidentLight light, vec3 uvw, vec3 n, vec3 v, vec3 albedo, vec3 f0, inout vec3 surface, inout vec3 volume) {
    if (!light.visible) return;
    float tau = volCloudSunDepth(uvw);
    float shadow = exp(-tau);
    float dotNL = saturate(dot(n, light.direction));
    surface += dotNL * light.color * shadow * (BRDF_Lambert(albedo) + volSpecularGGX(light.direction, v, n, f0, uRoughness));
    float mu = dot(-light.direction, v);
    #ifdef VOL_CINEMATIC
    // any medium: Henyey-Greenstein with the material's anisotropy
    float beam = volPhaseG(mu, uAnisotropy) * shadow;
    #else
    float beam = volCloudPhase(mu) * shadow;
    #endif
    float multiple = ((0.406 + 0.103 * mu) * exp(-0.32 * tau) + (0.221 + 0.02 * mu) * exp(-0.094 * tau) + 0.068 * exp(-0.034 * tau)) * 0.25 * RECIPROCAL_PI;
    vec4 local = textureLod(uCloudCache, uvw, 2.0);
    vec4 wide = textureLod(uCloudCache, uvw + uCloudUpStep * 3.0, 3.6);
    float indirect = (local.b * 0.31 + wide.b * 0.52) * 0.25 * RECIPROCAL_PI;
    vec4 aperture = textureLod(uCloudCache, uvw, 0.0);
    #ifdef VOL_CINEMATIC
    float shoulder = 1.0;
    #else
    // Cloud Lab: backlit parts darker, more where the sky is blocked
    float back = smoothstep(0.03, 0.91, -mu);
    float relief = mix(0.42, 1.0, aperture.g);
    float shoulder = mix(1.0, 0.49 * relief + 0.06, back);
    #endif
    #if VOL_CLOUD_DEBUG == 1
    volume += vec3(shadow); return;
    #elif VOL_CLOUD_DEBUG == 2
    volume += vec3(aperture.g); return;
    #elif VOL_CLOUD_DEBUG == 3
    volume += vec3(local.b); return;
    #elif VOL_CLOUD_DEBUG == 4
    volume += vec3(aperture.a); return;
    #elif VOL_CLOUD_DEBUG == 5
    volume += albedo * light.color * beam * shoulder; return;
    #endif
    vec3 reflected = light.color * (multiple + indirect) + volCloudFill(uvw, light.color, aperture);
    volume += albedo * (light.color * beam + uCloudScattering * reflected) * shoulder;
}
#endif

// Lighting of a sample: model 1 surface (gradient normal, Lambert and GGX), 2 volume (phase function, no normal),
// 3 hybrid (surface where the gradient is strong, volume where it is weak). Lights are in view space, as three.js
// gives them; the environment and ambient lights are scaled by the ambient occlusion, the shadow light by the light
// volume.
vec3 volLight(vec3 albedo, vec3 uvw, int model) {
    vec3 posView = (modelViewMatrix * vec4(volTexToObject(uvw), 1.0)).xyz;
    vec3 v = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(-posView);
    float surfaceWeight = model == 1 ? 1.0 : 0.0;
    vec3 n = v;
    vec3 aoUvw = uvw;
    if (model != 2) {
        vec3 g = volGradient(uvw); // per texture unit
        if (dot(g, g) > 0.0) {
            n = normalize(uNormalMatrix * volGradientToObject(g));
            float side = 1.0;
            if (dot(n, v) < 0.0) { n = -n; side = -1.0; }
            #ifdef VOL_AO
            // the occlusion just outside the surface (on the side of the eye), not inside the dense part
            aoUvw += side * normalize(g / uVolumeSize) * uAOBias / uVolumeSize;
            #endif
        }
        if (model == 3) surfaceWeight = 1.0 - exp(-uGradientFactor * length(g / uVolumeSize));
    }
    vec3 f0 = vec3(0.04 * uSpecular);
    vec3 surface = vec3(0.0);
    vec3 volume = vec3(0.0);
    IncidentLight light;
    bool cloudSun = false;
    #if NUM_DIR_LIGHTS > 0
    for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
        getDirectionalLightInfo(directionalLights[i], light);
        #ifdef VOL_CLOUD_LIGHT
        if (volCloudSun(1, i)) { volAddCloudSun(light, uvw, n, v, albedo, f0, surface, volume); cloudSun = true; continue; }
        #endif
        volAddLight(light, volShadow(uvw, 1, i), n, v, albedo, f0, surface, volume);
    }
    #endif
    #if NUM_POINT_LIGHTS > 0
    for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
        getPointLightInfo(pointLights[i], posView, light);
        #ifdef VOL_CLOUD_LIGHT
        if (volCloudSun(2, i)) { volAddCloudSun(light, uvw, n, v, albedo, f0, surface, volume); cloudSun = true; continue; }
        #endif
        volAddLight(light, volShadow(uvw, 2, i), n, v, albedo, f0, surface, volume);
    }
    #endif
    #if NUM_SPOT_LIGHTS > 0
    for (int i = 0; i < NUM_SPOT_LIGHTS; i++) {
        getSpotLightInfo(spotLights[i], posView, light);
        #ifdef VOL_CLOUD_LIGHT
        if (volCloudSun(3, i)) { volAddCloudSun(light, uvw, n, v, albedo, f0, surface, volume); cloudSun = true; continue; }
        #endif
        volAddLight(light, volShadow(uvw, 3, i), n, v, albedo, f0, surface, volume);
    }
    #endif

    // ambient: irradiance on the surface; the mean radiance over all directions for the volume
    float ao = volAmbientOcclusion(aoUvw);
    vec3 nWorld = inverseTransformDirection(n, viewMatrix);
    vec3 irradiance = getAmbientLightIrradiance(ambientLightColor) + shGetIrradianceAt(normalize(uEnvRotation * nWorld), uEnvSH);
    vec3 meanRadiance = ambientLightColor * RECIPROCAL_PI + uEnvSH[0] * 0.282095;
    #if defined(USE_LIGHT_PROBES)
    irradiance += getLightProbeIrradiance(lightProbe, n);
    meanRadiance += lightProbe[0] * 0.282095;
    #endif
    #if NUM_HEMI_LIGHTS > 0
    for (int i = 0; i < NUM_HEMI_LIGHTS; i++) {
        irradiance += getHemisphereLightIrradiance(hemisphereLights[i], n);
        meanRadiance += (hemisphereLights[i].skyColor + hemisphereLights[i].groundColor) * 0.5 * RECIPROCAL_PI;
    }
    #endif
    #ifdef VOL_CLOUD_LIGHT
    if (uCloudReady > 0.5) {
        vec4 aperture = textureLod(uCloudCache, uvw, 0.0);
        #if VOL_CLOUD_DEBUG > 0
        // the cache alone
        if (cloudSun) return volume;
        #endif
        // the surface sees the open sky as its occlusion; the volume gets the fill, with the sun when there is one
        ao = aperture.g;
        surface += BRDF_Lambert(albedo) * irradiance * ao;
        if (!cloudSun) volume += albedo * uCloudScattering * volCloudFill(uvw, vec3(0.0), aperture);
        return mix(volume, surface, surfaceWeight);
    }
    #endif
    surface += BRDF_Lambert(albedo) * irradiance * ao;
    volume += albedo * meanRadiance * ao;
    return mix(volume, surface, surfaceWeight);
}

#endif

// region default hooks

#ifndef VOL_CUSTOM_SHADE
vec3 volShade(vec3 color, vec3 uvw, vec3 dir) {
    #ifdef VOL_LIGHTING
    return volLight(color, uvw, VOL_LIGHTING);
    #else
    return color;
    #endif
}
#endif

#ifndef VOL_CUSTOM_BLEND
void volBlend(inout vec4 acc, vec4 s) {
    acc += (1.0 - acc.a) * s;
}
#endif

// endregion
