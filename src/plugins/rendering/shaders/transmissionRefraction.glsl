// Two-surface refraction for transmission: TransmissionPlugin.refractionModel.
// Inserted by makeTransmissionRefractionExtension into three's transmission_pars_fragment, after the G-buffer unpack,
// cameraHelpers.glsl and transmissionDepthAware.glsl
// (transmissionBlurLod, transmissionScreenToView, transmissionViewToScreen, transmissionSampleDepthAwareAt), so the
// helpers of that chunk (textureBicubic, applyIorToRoughness, transmissionSamplerMap/Size) and of the physical shader
// (envMap, inverseTransformDirection) are defined above.
//
// The sphere and slab exits are ported from Filament (https://github.com/google/filament,
// shaders/src/surface_light_indirect.fs, refractedRaySolidSphere and refractionSolidBox), Copyright (C) 2015 The
// Android Open Source Project, Apache License 2.0 (http://www.apache.org/licenses/LICENSE-2.0); changed: world space,
// the exit returned as a struct, the total internal reflection of Wyman. The back-face model follows the paper of
// Chris Wyman 2005. Unity HDRP (Refraction.hlsl) and EEVEE Next (thickness modes) use the same sphere and slab
// approach; no code is taken from them.
//
// Defines (TransmissionPlugin sets them per render, in the material defines and the extension's cache key):
//   TRANSMISSION_MODEL        0 fixed, 1 thin, 2 sphere, 3 slab, 4 backface, 5 traced, 6 peeled (TRANSMISSION_REFRACTION_MODELS)
//   TRANSMISSION_HAS_DEPTH    1 when the G-buffer depth of this view is bound (tNormalDepth): the exit ray is traced
//   TRANSMISSION_DEPTH_AWARE  1 for the depth-aware blur level
//   TRANSMISSION_MARCH_STEPS  the steps of the screen-space trace of the exit ray (transmissionTraceRay)
//   TRANSMISSION_TRACE_CLIPPING 1 when a traced material has clipping planes ('traced': the hits they clip are skipped)
// The TypeScript twin of the maths (for the unit tests) is TransmissionRefraction.ts.

uniform sampler2D tTransmissionBackface; // TransmissionBackfacePass: rg octahedral outward view normal, b view z, a object id
uniform float transmissionObjectId; // the id of the object drawn, in TransmissionBackfacePass; 0: not in it
uniform float transmissionOuterIor; // the ior of the medium around the object (sorted glass: ice in water), 1: air; the material ior is divided by it
uniform float transmissionRayThickness; // the thickness given to the surfaces of the depth buffer by the trace, in steps of the trace
// Sorted glass (TransmissionPlugin.sortedGlassDepth): TransmissionGlassDepthPass, per channel 1 / distance of the nearest of
// the opaque scene and the front faces of glass drawn before this object, and the channel to read (one-hot; 0: the
// G-buffer depth, the opaque scene only).
uniform sampler2D tTransmissionGlassDepth;
uniform vec4 transmissionGlassDepthSelector;

// Sampled rough glass (as EEVEE Next): while ProgressivePlugin accumulates frames (camera still), each frame
// refracts through one GGX microfacet normal sampled at the entry and at the exit and jitters the start of the trace,
// so the frames average to the rough lobe; 0 while moving (the prefiltered blur). Set by TransmissionPlugin.
uniform float transmissionSampleFrame; // the frame of the accumulation (renderer.frameCount), 0: not sampled
uniform float transmissionSampleBlurScale; // the blur each sample keeps, a fraction of the prefiltered one
// Real-time sampled glass (TransmissionDenoisePass): TRANSMISSION_OUTPUT_RAW == 1 in the raw pass (the fragment writes
// only the sampled transmitted light, transmissionRawSample); TRANSMISSION_DENOISED == 1 in the transmission render,
// which reads the denoised light at its pixel instead of tracing.
uniform sampler2D tTransmissionDenoised;
// TransmissionDenoisePass.normalDepth: the depth of the nearest denoised glass at each pixel (the G-buffer's packing)
uniform sampler2D tTransmissionDenoisedDepth;
vec3 transmissionRawSample = vec3(0.);
bool transmissionDenoisedSample = false; // getTransmissionSampleRefraction0 returned the denoised light

// The length of the path inside the glass, for volumeAttenuation (written by getTransmissionSampleRefraction).
float transmissionPathLength = 0.;
// the colour channel of this call in three's dispersion loop (getTransmissionSampleRefractionChannel), -1 outside it:
// the ior of each other medium on the ray is the one of this channel, spread as three spreads the drawn one's
int transmissionTraceChannel = -1;

// Per-pixel noise of a frame (interleaved gradient noise, Jimenez 2014, as screen-space reflections use it).
float transmissionNoise(const in float seed) {
    vec3 magic = vec3(0.06711056, 0.00583715, 52.9829189);
    return fract(magic.z * fract(dot(gl_FragCoord.xy + seed * vec2(2.083, 4.867), magic.xy)));
}

// Two uniform numbers per pixel and frame for a 2D sample, as EEVEE's blue noise and per-frame offset: the R2 sequence of
// the frame (Roberts, "The Unreasonable Effectiveness of Quasirandom Sequences", 2018), so a pixel's frames cover the
// square evenly and its accumulation converges fast, shifted per pixel by a random offset (pcg3d, Jarzynski and Olano,
// "Hash Functions for GPU Rendering", JCGT 2020), so neighbouring pixels are independent (the ray reuse of the denoiser
// takes their samples together). Two calls of transmissionNoise would be functions of one number (a curve).
vec2 transmissionNoise2(const in float frame) {
    uvec3 v = uvec3(uvec2(gl_FragCoord.xy), 7919u);
    v = v * 1664525u + 1013904223u;
    v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
    v ^= v >> 16u;
    v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
    vec2 offset = vec2(v.xy) * (1. / 4294967296.);
    return fract(offset + frame * vec2(0.7548776662466927, 0.5698402909980532));
}

// A GGX microfacet normal around n (Walter et al. 2007, "Microfacet Models for Refraction", eq. 35-36: importance
// sampling of D), for the GGX alpha `a` and the random numbers xi.
vec3 transmissionSampleGgx(const in vec3 n, const in float a, const in vec2 xi) {
    float phi = 6.28318530718 * xi.x;
    float cosTheta = sqrt((1. - xi.y) / (1. + (a * a - 1.) * xi.y));
    float sinTheta = sqrt(max(0., 1. - cosTheta * cosTheta));
    vec3 up = abs(n.z) < 0.999 ? vec3(0., 0., 1.) : vec3(1., 0., 0.);
    vec3 tx = normalize(cross(up, n));
    vec3 ty = cross(n, tx);
    return normalize(tx * (sinTheta * cos(phi)) + ty * (sinTheta * sin(phi)) + n * cosTheta);
}

// The GGX alpha of the sampled lobe (three's IOR remap of the roughness, squared, as the depth-aware blur uses it),
// 0 when not sampling.
float transmissionSampleAlpha = 0.;
// The GGX alpha of the sampled exit over the material's (1: as EEVEE; 1.6: one sampled interface spreads as two, as the
// accumulated glass of the plugin is calibrated, TransmissionPlugin.sampleRoughnessScale). Not for 'traced' and
// 'peeled', which sample each interface they cross.
uniform float transmissionExitAlphaScale;

// The sampled ray of this pixel, for the ray reuse of TransmissionRayDenoiser (the raw pass writes it): view space.
// transmissionRayPdf 0: no ray to share (a smooth or straight path, an opaque object inside, the surface behind
// rejected, 'traced' and 'peeled', dispersion); the pixel keeps its own light. The lobe (transmissionRayLobeAlpha and
// Eta) is written without a ray too: the denoiser filters rough glass by it.
float transmissionRayPdf = 0.;
vec3 transmissionRayDirection = vec3(0., 0., -1.); // the direction the ray leaves the glass in
float transmissionRayDistance = 0.; // from the exit point to the surface it meets (1e4: none)
vec3 transmissionRayExitOffset = vec3(0.); // the exit point minus the entry point (the pixel's surface)
vec3 transmissionRayLobeV = vec3(0., 0., 1.); // the sampled interface: the inside direction back along the ray (world)
vec3 transmissionRayLobeN = vec3(0., 0., 1.); // its normal facing into the glass (world)
float transmissionRayLobeAlpha = 0.;
float transmissionRayLobeEta = 1.; // the index ratio at it, inside over outside

#if TRANSMISSION_OUTPUT_RAW == 1
// the raw pass of TransmissionDenoisePass (TransmissionRayDenoiser reads them): location 0 is the light (rgb) and
// transmissionRayLobeEta (a)
layout(location = 1) out highp vec4 transmissionRawRay; // the direction (octahedral), the distance, log2 of the density (< -100: none)
layout(location = 2) out highp vec4 transmissionRawExit; // the exit offset, the GGX alpha of the lobe (0: none)
layout(location = 3) out highp vec4 transmissionRawLobe; // the lobe's v and n (octahedral), view space
#endif

// For debug views (see the transmission examples).
float transmissionDebugExit = 0.; // the offset of the exit point from the entry point on the screen, in pixels
float transmissionDebugInside = 0.; // the length of the path inside the glass
float transmissionDebugTir = 0.; // 1: total internal reflection at the exit, clamped to the critical angle
float transmissionDebugBackface = 0.; // backface: 1 back face at entry and exit, 2 exit normal from the silhouette rule, 3 no back face (sphere proxy)
float transmissionDebugHit = 0.; // 1 the trace hit the depth, 0 background on the screen, -1 environment map or screen edge, -2 no depth (exit point projected)

struct TransmissionExit {
    vec3 position; // where the ray leaves the glass (world)
    vec3 direction; // the direction it leaves in (world)
    float inside; // the length of the path inside the glass
    bool tir;
};

// The refraction at the exit, from inside (ior) to the outside; nIn is the exit normal facing into the glass. On total
// internal reflection: the direction of the critical angle, tangent to the exit surface (Wyman 2005, 3.3: angles above
// the critical angle are clamped to it, "such rays refract tangent to the exitant surface").
vec3 transmissionRefractOut(const in vec3 t1, const in vec3 nIn0, const in float ior, out bool tir) {
    vec3 nIn = nIn0;
    bool sampled = transmissionSampleAlpha > 0.;
    if (sampled) {
        // the sampled exit, as EEVEE: a visible GGX normal for the inside direction back along t1 (on the side of nIn0)
        nIn = transmissionSampleVndf(-t1, nIn0, transmissionSampleAlpha, transmissionNoise2(transmissionSampleFrame));
        transmissionRayLobeV = -t1;
        transmissionRayLobeN = nIn0;
        transmissionRayLobeAlpha = transmissionSampleAlpha;
        transmissionRayLobeEta = ior;
    }
    vec3 t2 = refract(t1, nIn, ior);
    tir = dot(t2, t2) == 0.;
    // the density of the sampled direction; none beyond the critical angle (that ray is not one of the lobe)
    if (sampled) transmissionRayPdf = tir ? 0. : transmissionRefractionPdf(-t1, nIn0, normalize(t2), transmissionSampleAlpha, ior);
    return tir ? normalize(t1 - dot(t1, nIn) * nIn) : t2;
}

#if TRANSMISSION_OUTPUT_RAW == 1
// The ray of this pixel for TransmissionRayDenoiser (see transmissionRawRay), in view space.
void transmissionWriteRawRay(const in mat4 viewMatrix) {
    bool ray = transmissionRayPdf > 0.;
    transmissionRawRay = vec4(transmissionOctEncode(transmissionRayDirection), transmissionRayDistance, ray ? log2(transmissionRayPdf) : -1000.);
    transmissionRawExit = vec4(transmissionRayExitOffset, transmissionRayLobeAlpha);
    transmissionRawLobe = vec4(transmissionOctEncode(normalize((viewMatrix * vec4(transmissionRayLobeV, 0.)).xyz)),
        transmissionOctEncode(normalize((viewMatrix * vec4(transmissionRayLobeN, 0.)).xyz)));
}
#endif

// 'sphere': Filament refractedRaySolidSphere (surface_light_indirect.fs:482-499): the sphere of diameter `diameter`
// tangent at the entry point. The chord along t1 is -dot(n, t1) * diameter, and n1 = normalize(NoR * t1 - n / 2) is
// the exit normal facing into the sphere (from the exit point towards the centre, position - n * diameter / 2).
TransmissionExit transmissionExitSphere(const in vec3 position, const in vec3 n, const in vec3 t1, const in float ior, const in float diameter) {
    TransmissionExit e;
    float NoR = dot(n, t1);
    e.inside = diameter * -NoR;
    e.position = position + t1 * e.inside;
    vec3 n1 = normalize(NoR * t1 - n * 0.5);
    e.direction = transmissionRefractOut(t1, n1, ior, e.tir);
    return e;
}

// 'slab': Filament refractionSolidBox (surface_light_indirect.fs:512-525): parallel faces `thickness` apart, the path
// is thickness / cos(theta_t) and the ray leaves in the view direction (a slab shifts the ray, it does not bend it).
TransmissionExit transmissionExitSlab(const in vec3 position, const in vec3 n, const in vec3 v, const in vec3 t1, const in float ior, const in float thickness) {
    TransmissionExit e;
    float NoR = dot(n, t1);
    e.inside = thickness / max(-NoR, 0.001);
    e.position = position + t1 * e.inside;
    // out through the back face, whose normal facing into the glass is n (refract needs it against the ray): -v again
    // for a smooth slab; a sampled microfacet when sampling
    e.direction = transmissionRefractOut(t1, n, ior, e.tir);
    return e;
}

// The search of the exit along the refracted ray in the back faces ('backface', transmissionExit); can be set in the material
// defines, as TRANSMISSION_TRACE_REFINE.
#ifndef TRANSMISSION_BACKFACE_STEPS
#define TRANSMISSION_BACKFACE_STEPS 8
#endif
#ifndef TRANSMISSION_BACKFACE_REFINE
#define TRANSMISSION_BACKFACE_REFINE 5
#endif

// The back face of the object being drawn at uv, from TransmissionBackfacePass (the nearest back face there, with the
// id of its object): false outside the screen, for no back face, or for another object's.
bool transmissionBackfaceAt(const in vec2 uv, out vec4 data) {
    data = texture2D(tTransmissionBackface, uv);
    return transmissionObjectId > 0.5 && abs(data.a - transmissionObjectId) < 0.5 &&
        uv.x >= 0. && uv.x <= 1. && uv.y >= 0. && uv.y <= 1.;
}

#if TRANSMISSION_MODEL == 4
// The length of the path inside the glass along t1 for 'backface', from the back faces at the pixel (false: none of
// this object there, the sphere proxy instead). transmissionExit and the trace to an object inside the glass use it.
bool transmissionBackfaceInside(const in vec3 position, const in vec3 n, const in vec3 v, const in vec3 t1, const in float ior,
        const in float thickness, const in mat4 viewMatrix, const in mat4 projMatrix, out float inside) {
    inside = 0.;
    // Chris Wyman 2005, "An Approximate Image-Space Approach for Interactive Refraction" (SIGGRAPH), 3.1-3.3.
    vec3 entryView = (viewMatrix * vec4(position, 1.)).xyz;
    vec4 back0;
    if (!(transmissionBackfaceAt(transmissionViewToScreen(entryView, projMatrix), back0) && back0.b < entryView.z - 1e-5 * abs(entryView.z))) return false;
    {
        // dV: the distance from the entry point to the back face along the view ray of the pixel (3.1, "the
        // non-refracted distance between front and back facing geometry", from the depths of the two surfaces)
        vec3 backView = isPerspectiveMatrix(projMatrix) ? entryView * (back0.b / entryView.z) : vec3(entryView.xy, back0.b);
        float dV = distance(entryView, backView);
        // dN: the distance along -N. Wyman precomputes it per vertex; here the material's thickness, which
        // KHR_materials_volume defines as the thickness of the volume beneath the surface (a baked dN).
        float dN = thickness;
        float thetaI = acos(clamp(dot(n, v), 0., 1.));
        float thetaT = acos(clamp(dot(-n, t1), 0., 1.));
        float ratio = thetaI > 1e-3 ? thetaT / thetaI : 1. / ior; // the limit at normal incidence (Snell, small angles)
        inside = ratio * dV + (1. - ratio) * dN; // 3.1: d = (theta_t / theta_i) dV + (1 - theta_t / theta_i) dN
        // Davis and Wyman 2007, "Interactive Refractions with Total Internal Reflection" (GI), 3.1: the distance
        // along t1 itself to the back faces, by a search against their depth, instead of the blend above. Near the
        // silhouette of a thin wall the view ray runs along the wall (a long dV) while t1 crosses it: the blend put the
        // exit far inside (walls looked several times thicker, and the ray left bent the wrong way). Marched in
        // TRANSMISSION_BACKFACE_STEPS steps up to 2 dV + dN (t1 is at most 1 / cos(critical angle) = 1.34 times the
        // path along the normal of a wall), then a binary search; the blend stays when no crossing is found. A point
        // whose pixel has no back face of the object has left its silhouette (crossed a side).
        vec3 t1View = normalize((viewMatrix * vec4(t1, 0.)).xyz);
        float searchLength = 2. * dV + dN;
        float tNear = 0., tFar = -1.;
        vec4 backS;
        for (int i = 1; i <= TRANSMISSION_BACKFACE_STEPS; i++) {
            float t = searchLength * float(i) / float(TRANSMISSION_BACKFACE_STEPS);
            vec3 p = entryView + t1View * t;
            if (!transmissionBackfaceAt(transmissionViewToScreen(p, projMatrix), backS) || p.z <= backS.b) {
                tFar = t;
                break;
            }
            tNear = t;
        }
        if (tFar > 0.) {
            for (int i = 0; i < TRANSMISSION_BACKFACE_REFINE; i++) {
                float t = 0.5 * (tNear + tFar);
                vec3 p = entryView + t1View * t;
                if (!transmissionBackfaceAt(transmissionViewToScreen(p, projMatrix), backS) || p.z <= backS.b) tFar = t;
                else tNear = t;
            }
            inside = tFar;
        }
        return true;
    }
}
#endif

// The length of the path inside the glass along t1 for the model of TRANSMISSION_MODEL (1-4), the e.inside of
// transmissionExit without its refraction at the exit: for a ray into the glass other than its t1 (a sampled entry).
float transmissionInsideLength(const in vec3 position, const in vec3 n, const in vec3 v, const in vec3 t1, const in float ior,
        const in float thickness, const in mat4 viewMatrix, const in mat4 projMatrix) {
#if TRANSMISSION_MODEL == 3
    return thickness / max(-dot(n, t1), 0.001);
#else
#if TRANSMISSION_MODEL == 4
    float inside;
    if (transmissionBackfaceInside(position, n, v, t1, ior, thickness, viewMatrix, projMatrix, inside)) return inside;
#endif
    return thickness * -dot(n, t1);
#endif
}

// Where and in which direction the ray leaves the glass, for the model of TRANSMISSION_MODEL (1-4).
// position, n: entry point and outward normal (world); v: towards the camera along the view ray; t1 = refract(-v, n,
// 1 / ior); thickness: the material's thickness in world units, along the normal (> 0); thinLength: three's path.
TransmissionExit transmissionExit(const in vec3 position, const in vec3 n, const in vec3 v, const in vec3 t1, const in float ior,
        const in float thickness, const in mat4 viewMatrix, const in mat4 projMatrix) {
    transmissionDebugBackface = 0.;
#if TRANSMISSION_MODEL == 3
    return transmissionExitSlab(position, n, v, t1, ior, thickness);
#else
#if TRANSMISSION_MODEL == 4
    // Chris Wyman 2005, "An Approximate Image-Space Approach for Interactive Refraction" (SIGGRAPH), 3.1-3.3, with the
    // length inside from transmissionBackfaceInside
    float inside;
    if (transmissionBackfaceInside(position, n, v, t1, ior, thickness, viewMatrix, projMatrix, inside)) {
        TransmissionExit e;
        e.inside = inside;
        e.position = position + t1 * e.inside;
        // 3.2: the normal of the back face at the projection of the exit point
        vec4 back2;
        vec3 nOut;
        if (transmissionBackfaceAt(transmissionViewToScreen((viewMatrix * vec4(e.position, 1.)).xyz, projMatrix), back2)) {
            nOut = inverseTransformDirection(transmissionOctDecode(back2.rg), viewMatrix);
            transmissionDebugBackface = 1.;
        } else {
            // 3.3: outside the silhouette (d too large, t1 meets a side), the exit normal is t1 projected onto the
            // plane perpendicular to the camera's look-at vector
            vec3 lookAt = -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
            nOut = t1 - dot(lookAt, t1) * lookAt;
            nOut = dot(nOut, nOut) > 1e-8 ? normalize(nOut) : t1;
            transmissionDebugBackface = 2.;
        }
        // the refraction needs the normal facing into the glass (against t1)
        e.direction = transmissionRefractOut(t1, faceforward(nOut, t1, nOut), ior, e.tir);
        return e;
    }
    // No back face of this object at the pixel: an open mesh or a single plane, or another object's back face nearer
    // (nested glass); the sphere proxy instead.
    transmissionDebugBackface = 3.;
#endif
    return transmissionExitSphere(position, n, t1, ior, thickness);
#endif
}

// the binary search steps of a crossing found by a march (transmissionTraceRay, the 'peeled' layers)
// (TRANSMISSION_TRACE_REFINE and TRANSMISSION_PEEL_STEPS can be set in the material defines, e.g. to measure them)
#ifndef TRANSMISSION_TRACE_REFINE
#define TRANSMISSION_TRACE_REFINE 6
#endif

#if TRANSMISSION_HAS_DEPTH == 1
// The length of the exit ray for the trace: to the far plane, or for a ray towards the camera to just before the near
// plane (the trace does not clip at the near plane, and its steps are spread evenly along the ray).
float transmissionTraceLength(const in vec3 origin, const in vec3 direction) {
    float near = cameraNearFar.x;
    float far = cameraNearFar.y;
    if (direction.z < -1e-4) return min((far + origin.z) / -direction.z, far);
    if (direction.z > 1e-4) return max(0., min((-near * 1.01 - origin.z) / direction.z, far));
    return far;
}

// The view z of the surface the trace meets at uv: the G-buffer depth, or in the sorted glass render the nearest of it
// and the front faces of the glass drawn before this object (tTransmissionGlassDepth: nearness 1 / -z, 0 for the
// background, which is depthToViewZ's -1000 far).
float transmissionTraceViewZ(const in vec2 uv) {
    if (transmissionGlassDepthSelector != vec4(0.)) {
        float nearness = dot(texture2D(tTransmissionGlassDepth, uv), transmissionGlassDepthSelector);
        return nearness > 0. ? -1. / nearness : -cameraNearFar.y * 1000.;
    }
    return depthToViewZ(transmissionDepth(uv));
}

// The screen-space trace of the exit ray and of the path inside the glass. Even steps in screen space with
// perspective-correct depth, as traceRay of ssrt.glsl (viewToScreen3: uv, viewZ / clipW and 1 / clipW, linear on the screen),
// with two differences:
// - the clip to the screen edge scales all four components (traceRay leaves z unscaled: the same with a perspective
//   camera, where z = viewZ / clipW is the constant -1, wrong with an orthographic one);
// - a hit is decided where the ray crosses the depth: between a step in front of the surface and the next one behind
//   it, a binary search finds the crossing, and it is a hit when the ray there is behind the surface by less than
//   `band` (view units). traceRay accepts any step that lands in its band, so whether a thin object (the stems in a
//   vase) is hit, or a crossing at a depth edge passes, depended on where the steps of each pixel landed: neighbouring
//   pixels flipped between a hit and a miss. Behind a depth edge (the ray passes behind an object) the search ends on
//   the edge, far behind the surface there: not a hit, the trace goes on.
// jitter: the start of the steps, in steps; one more step at the end of the ray, so the last interval is tested too
// (an object just before the exit of the glass). Returns the hit (uv, view z of the ray); t: its parameter, 2 on a miss.
// The surfaces are the G-buffer depth and, in the sorted glass render, the front faces of the glass drawn before
// (transmissionTraceViewZ): a liquid in a glass is met by the exit ray of the wall, not passed to the backdrop.
vec3 transmissionTraceRay(const in vec3 originView, const in vec3 rayView, const in float band, const in float jitter, const in int steps, out float t) {
    vec4 o = viewToScreen3(originView);
    vec4 d = viewToScreen3(originView + rayView) - o;
    // the part of the ray on the screen (from an origin on it)
    vec2 end = o.xy + d.xy;
    float clip = 1.;
    if (end.x > 1.) clip = min(clip, (1. - o.x) / d.x);
    if (end.x < 0.) clip = min(clip, -o.x / d.x);
    if (end.y > 1.) clip = min(clip, (1. - o.y) / d.y);
    if (end.y < 0.) clip = min(clip, -o.y / d.y);
    d *= clamp(clip, 0., 1.);
    float stepT = 1. / float(steps);
    float prevT = 0.;
    float prevDiff = o.z / o.w - transmissionTraceViewZ(o.xy); // < 0: the ray is behind the surface
    for (int i = 0; i <= steps; i++) {
        float ti = min((float(i) + jitter) * stepT, 1.);
        vec4 p = o + d * ti;
        float diff = p.z / p.w - transmissionTraceViewZ(p.xy);
        if (prevDiff >= 0. && diff < 0.) {
            float a = prevT;
            float b = ti;
            float diffB = diff;
            for (int k = 0; k < TRANSMISSION_TRACE_REFINE; k++) {
                float m = 0.5 * (a + b);
                vec4 q = o + d * m;
                float diffM = q.z / q.w - transmissionTraceViewZ(q.xy);
                if (diffM < 0.) {
                    b = m;
                    diffB = diffM;
                } else a = m;
            }
            if (diffB > -band) {
                t = b;
                vec4 q = o + d * b;
                return vec3(q.xy, q.z / q.w);
            }
        }
        prevDiff = diff;
        prevT = ti;
    }
    t = 2.;
    vec4 q = o + d;
    return vec3(q.xy, q.z / q.w);
}
#endif

#if TRANSMISSION_MODEL == 5 || TRANSMISSION_MODEL == 6
// 'traced' and 'peeled': from the refraction at the drawn surface, the ray is followed through every glass surface it
// meets: leaving a material (a back face) it bends out with that material's index and is absorbed over the path inside
// it; entering one (a front face) it bends in; total internal reflection reflects it. Nested media (ice in water,
// liquid in glass) keep a stack of the media the ray is in: the index ratio at a surface is the medium it leaves over
// the one it enters, and the absorption is the medium it travels through. It ends where it leaves all glass, or at an
// opaque surface met on the way (the G-buffer depth, traced along each segment: a mosquito in amber, the stems in a
// vase). At each surface the dielectric Fresnel splits the light: the ray follows the refracted branch, with its share
// (1 - F), and the reflected share F is the environment in the reflected direction (its further path inside the glass is
// not followed): the reflections of the inner surfaces, the veil a path tracer shows over thick glass. Total internal
// reflection (F = 1) is followed.
// The two models differ in how the next surface is found (transmissionNextSurface):
// - 'traced' (TransmissionGlassTracer): one BVH of all glass with this model, in world space (three-mesh-bvh's shader
//   BVH, its structs and bvhIntersectFirstHit are inserted above);
// - 'peeled' (TransmissionPeelPass): the depth-peeled layers of the glass on the screen (depth
//   peeling, Everitt 2001); the ray marches to the next layer.
uniform sampler2D tTransmissionTraceMaterials; // per material: (ior, attenuation distance or -1, dispersion, ends rays), (attenuation colour, roughness), (base colour, 0)
uniform float transmissionTraceSelf; // the index of the drawn material: its ior is the one of this call (dispersion)
#ifndef TRANSMISSION_TRACE_BOUNCES
#define TRANSMISSION_TRACE_BOUNCES 8
#endif
vec3 transmissionTracedTransmittance = vec3(1.); // the absorption along the traced path (volumeAttenuation then gets 0)
float transmissionTracedWeight = 1.; // the share of the light the refracted branch keeps (the product of the 1 - F)
vec3 transmissionTracedReflection = vec3(0.); // the light of the reflected shares, added to the sample
bool transmissionTracedOpaque = false; // an opaque surface was met inside the glass
vec3 transmissionTracedOpaqueHit = vec3(0.); // its (uv, view z)
float transmissionTracedOpaqueGap = 0.; // its distance from the last surface the ray bent at
float transmissionDebugSurfaces = 0.; // the number of glass surfaces the ray met after the drawn one
#endif

#if TRANSMISSION_MODEL == 5
uniform BVH transmissionBVH;
uniform sampler2D tTransmissionTraceNormals; // per vertex: world normal, material index (w)

#ifndef TRANSMISSION_TRACE_CLIPPING
#define TRANSMISSION_TRACE_CLIPPING 0
#endif
#if TRANSMISSION_TRACE_CLIPPING == 1
// TransmissionGlassTracer.clipping: per material (row), texel 0 (plane count, the count of the first planes that each
// clip alone), then the world planes (normal, constant)
uniform sampler2D tTransmissionTraceClipping;
// the hits clipped away that the search of the next surface skips, as the render discards them
#ifndef TRANSMISSION_TRACE_CLIP_SKIPS
#define TRANSMISSION_TRACE_CLIP_SKIPS 8
#endif

// Whether the clipping planes of material `materialIndex` clip the world point p (as three: a negative signed distance
// to a plane; the first planes each clip alone, the others only all together, clipIntersection).
bool transmissionTraceClipped(const in float materialIndex, const in vec3 p) {
    int row = int(materialIndex + 0.5);
    vec4 head = texelFetch(tTransmissionTraceClipping, ivec2(0, row), 0);
    int count = int(head.x + 0.5), alone = int(head.y + 0.5);
    bool all = count > alone;
    for (int i = 0; i < count; i++) {
        vec4 plane = texelFetch(tTransmissionTraceClipping, ivec2(i + 1, row), 0);
        bool outside = dot(plane.xyz, p) + plane.w < 0.;
        if (i < alone) {
            if (outside) return true;
        } else all = all && outside;
    }
    return all;
}
#else
#define TRANSMISSION_TRACE_CLIP_SKIPS 1
#endif

// The next glass surface along the ray from ro (world) in rd: its distance, its shading normal (world), the index of its
// material, and whether the ray leaves the material there (the side of the face). False: no glass ahead.
bool transmissionNextSurface(const in vec3 ro, const in vec3 rd, const in float eps, const in mat4 viewMatrix, const in mat4 projMatrix,
        out float dist, out vec3 normal, out float materialIndex, out bool leavingFace) {
    uvec4 face = uvec4(0u);
    vec3 faceNormal = vec3(0.);
    vec3 bary = vec3(0.);
    float side = 1.;
    dist = 0.;
    normal = vec3(0., 1., 0.);
    materialIndex = 0.;
    leavingFace = false;
    float start = eps;
    for (int k = 0; k < TRANSMISSION_TRACE_CLIP_SKIPS; k++) {
        bool hit = bvhIntersectFirstHit(transmissionBVH, ro + rd * start, rd, face, faceNormal, bary, side, dist);
        if (!hit) return false;
        dist += start;
        materialIndex = texelFetch1D(tTransmissionTraceNormals, face.x).w;
#if TRANSMISSION_TRACE_CLIPPING == 1
        // clipped away: not drawn, so not met; the search goes on behind it
        if (transmissionTraceClipped(materialIndex, ro + rd * dist)) {
            start = dist + eps;
            continue;
        }
#endif
        normal = normalize(textureSampleBarycoord(tTransmissionTraceNormals, bary, face.xyz).xyz);
        leavingFace = side < 0.;
        return true;
    }
    return false; // more clipped hits than TRANSMISSION_TRACE_CLIP_SKIPS: no glass ahead
}
#endif

#if TRANSMISSION_MODEL == 6
// TransmissionPeelPass: the layers in an atlas of transmissionPeelGrid tiles (layer k: column k % 2, row k / 2), per
// texel (octahedral outward view normal, view z, material index + 1; 0: no surface). At a pixel the layers are in depth
// order (layer 0 the nearest) and the ones after an empty layer are empty.
uniform sampler2D tTransmissionPeel;
uniform vec2 transmissionPeelGrid;
uniform float transmissionPeelLayers;
uniform vec4 transmissionPeelBounds; // world bounding sphere of the peeled objects: the marches end where the ray leaves it
#ifndef TRANSMISSION_PEEL_STEPS
#define TRANSMISSION_PEEL_STEPS 16
#endif

// The size of a pixel of the layers at view z `z`, in world units (as pixelsPerUnit in transmissionDepthAware.glsl).
float transmissionPeelPixel(const in float z, const in mat4 projMatrix) {
    float height = float(textureSize(tTransmissionPeel, 0).y) / transmissionPeelGrid.y;
    return 2. * (isPerspectiveMatrix(projMatrix) ? max(-z, 1e-6) : 1.) / (projMatrix[1][1] * height);
}

// Layer k at uv (0..1 of the screen), and the uv of the centre of its texel; (0, 0, 0, 0) outside the screen.
vec4 transmissionPeelFetch(const in int k, const in vec2 uv, out vec2 center) {
    center = uv;
    if (uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1.) return vec4(0.);
    ivec2 size = textureSize(tTransmissionPeel, 0) / ivec2(transmissionPeelGrid + 0.5);
    ivec2 p = min(ivec2(uv * vec2(size)), size - 1);
    center = (vec2(p) + 0.5) / vec2(size);
    return texelFetch(tTransmissionPeel, p + ivec2(k % 2, k / 2) * size, 0);
}

// The view z of the surface of a layer texel `s` (centre `center`) on the view ray through the view point p: on the
// plane of the texel (its centre and normal), so that the depth is continuous across the texel, not constant over it.
// Where the plane is nearly along the view ray, the depth of the texel, and within `range` of it.
float transmissionPeelDepth(const in vec4 s, const in vec2 center, const in vec3 p, const in float range, const in mat4 projMatrix) {
    vec3 n = transmissionOctDecode(s.rg);
    vec3 c = transmissionScreenToView(center, s.b, projMatrix);
    float z = s.b;
    if (isPerspectiveMatrix(projMatrix)) {
        // the view ray through p is lambda * p: dot(n, lambda * p) = dot(n, c)
        float np = dot(n, p);
        if (abs(np) > 1e-3 * length(p)) {
            float lambda = dot(n, c) / np;
            if (lambda > 0.) z = lambda * p.z;
        }
    } else if (abs(n.z) > 1e-3) {
        z = c.z - (n.x * (p.x - c.x) + n.y * (p.y - c.y)) / n.z;
    }
    return clamp(z, s.b - range, s.b + range);
}

// The number of layers in front of the view point p on its view ray (nearer to the camera): where p is among the glass
// surfaces of its pixel. It changes along a ray where the ray crosses a surface.
int transmissionPeelRank(const in vec3 p, const in mat4 projMatrix) {
    vec2 uv = transmissionViewToScreen(p, projMatrix);
    float range = 8. * transmissionPeelPixel(p.z, projMatrix);
    int rank = 0;
    for (int k = 0; k < 8; k++) {
        if (float(k) >= transmissionPeelLayers) break;
        vec2 center;
        vec4 s = transmissionPeelFetch(k, uv, center);
        if (s.a < 0.5) break;
        // the depth on the texel's plane is within range of the texel's depth (transmissionPeelDepth clamps it): outside
        // that band the side of p is known without the plane
        if (s.b + range <= p.z) break;
        if (s.b - range <= p.z && transmissionPeelDepth(s, center, p, range, projMatrix) <= p.z) break;
        rank = k + 1;
    }
    return rank;
}

// The next glass surface along the ray from ro (world) in rd, in the peeled layers. The ray is marched on the screen,
// and at each step its depth is ranked among the layers of the pixel it projects to (transmissionPeelRank): the rank
// changes where it crosses a surface, whichever layer that surface is in at each pixel (a layer holds different
// surfaces at different pixels: the back of a tumbler's wall at one, the top of its thick bottom at the next).
// (Projecting the ray onto the next layer of the same index instead misses those.) Steps grow quadratically (a thin
// wall is crossed after a short path, the far wall of a vase after a long one), from a quarter of a pixel past ro (the
// surface just left, which the planes of its texels only approximate) up to where the ray leaves the bounding sphere of
// the peeled glass. A change of the rank is refined by a binary search, and is a hit when the ray there is within a
// pixel or two (in depth) of the layer crossed; else it was a jump of a layer from one surface to another (an edge on
// the screen), and the march goes on.
bool transmissionNextSurface(const in vec3 ro, const in vec3 rd, const in float eps, const in mat4 viewMatrix, const in mat4 projMatrix,
        out float dist, out vec3 normal, out float materialIndex) {
    dist = 0.;
    normal = vec3(0., 1., 0.);
    materialIndex = 0.;
    if (transmissionPeelLayers < 0.5) return false;
    vec3 a = (viewMatrix * vec4(ro, 1.)).xyz;
    vec3 d = normalize((viewMatrix * vec4(rd, 0.)).xyz);
    // the part of the ray inside the bounding sphere
    vec3 oc = a - (viewMatrix * vec4(transmissionPeelBounds.xyz, 1.)).xyz;
    float b = dot(oc, d);
    float disc = b * b - (dot(oc, oc) - transmissionPeelBounds.w * transmissionPeelBounds.w);
    if (disc <= 0.) return false;
    float tMax = -b + sqrt(disc);
    float t0 = max(eps, 0.25 * transmissionPeelPixel(a.z, projMatrix));
    if (tMax <= t0) return false;
    float prevT = t0;
    vec3 p = a + d * t0;
    int prevRank = transmissionPeelRank(p, projMatrix);
    for (int i = 0; i < TRANSMISSION_PEEL_STEPS; i++) {
        float x = float(i + 1) / float(TRANSMISSION_PEEL_STEPS);
        float t = t0 + (tMax - t0) * x * x;
        p = a + d * t;
        int rank = transmissionPeelRank(p, projMatrix);
        if (rank != prevRank) {
            // the first change of the rank between prevT and t
            float lo = prevT;
            float hi = t;
            int rankHi = rank;
            for (int k = 0; k < TRANSMISSION_TRACE_REFINE; k++) {
                float m = 0.5 * (lo + hi);
                vec3 q = a + d * m;
                int rm = transmissionPeelRank(q, projMatrix);
                if (rm != prevRank) {
                    hi = m;
                    rankHi = rm;
                } else lo = m;
            }
            // the layer crossed: the last one in front of the ray when it went behind it, the first one behind it when
            // it came back
            vec3 q = a + d * hi;
            vec2 center;
            vec4 sHi = transmissionPeelFetch(rankHi > prevRank ? rankHi - 1 : rankHi, transmissionViewToScreen(q, projMatrix), center);
            float pixel = transmissionPeelPixel(q.z, projMatrix);
            if (sHi.a > 0.5 && abs(q.z - transmissionPeelDepth(sHi, center, q, 8. * pixel, projMatrix)) < 2. * pixel + abs(d.z) * (hi - lo)) {
                dist = hi;
                normal = normalize(inverseTransformDirection(transmissionOctDecode(sHi.rg), viewMatrix));
                materialIndex = sHi.a - 1.;
                return true;
            }
        }
        prevRank = rank;
        prevT = t;
    }
    return false;
}
#endif

#if TRANSMISSION_MODEL == 5 || TRANSMISSION_MODEL == 6
// The Fresnel reflectance of a dielectric interface for unpolarized light (pbrt-v4 FrDielectric): cosI the cosine of the
// incidence angle, eta the index ratio of the medium entered over the medium left. 1 for total internal reflection.
float transmissionFresnelDielectric(const in float cosI, const in float eta) {
    float c = clamp(cosI, 0., 1.);
    float sin2T = (1. - c * c) / (eta * eta);
    if (sin2T >= 1.) return 1.;
    float cosT = sqrt(1. - sin2T);
    float rParl = (eta * c - cosT) / (eta * c + cosT);
    float rPerp = (c - eta * cosT) / (c + eta * cosT);
    return 0.5 * (rParl * rParl + rPerp * rPerp);
}

TransmissionExit transmissionExitTraced(const in vec3 position, const in vec3 t1, const in float ior, const in float roughness,
        const in mat4 viewMatrix, const in mat4 projMatrix, const in float jitter) {
    TransmissionExit e;
    e.tir = false;
    e.inside = 0.;
    transmissionTracedTransmittance = vec3(1.);
    transmissionTracedWeight = 1.;
    transmissionTracedReflection = vec3(0.);
    transmissionTracedOpaque = false;
    transmissionDebugSurfaces = 0.;
    vec3 ro = position;
    vec3 rd = t1;
    // the media the ray is in, innermost last: air, then the drawn material (entered at the front surface: t1)
    float iorStack[5];
    int matStack[5];
    iorStack[0] = 1.;
    matStack[0] = -1;
    iorStack[1] = ior;
    matStack[1] = transmissionTraceSelf < -0.5 ? -1 : int(transmissionTraceSelf + 0.5); // -1: not in the table
    int depth = 1;
    // start past the surface just left (the triangle test has its own epsilon too)
    float eps = max(1e-6, 1e-5 * distance(cameraPosition, position));
    for (int i = 0; i < TRANSMISSION_TRACE_BOUNCES; i++) {
        float dist;
        vec3 normal;
        float materialIndex;
#if TRANSMISSION_MODEL == 5
        bool leavingFace;
        bool hit = transmissionNextSurface(ro, rd, eps, viewMatrix, projMatrix, dist, normal, materialIndex, leavingFace);
        bool leaving = hit && leavingFace;
#else
        bool hit = transmissionNextSurface(ro, rd, eps, viewMatrix, projMatrix, dist, normal, materialIndex);
        // the ray leaves a material where it meets a surface of a medium it is in that faces away from it (the
        // layers keep the outward normal): the front of another object of the same material inside is entered
        bool leaving = false;
        if (hit && dot(normal, rd) > 0.) for (int j = 1; j < 5; j++) if (j <= depth && matStack[j] == int(materialIndex + 0.5)) leaving = true;
#endif
        // the level of the medium left: the innermost one of this material in the stack, else the innermost (a
        // medium below it is left where volumes overlap: enter A, enter B, leave A)
        int exited = depth;
        if (leaving) for (int j = 1; j < 5; j++) if (j <= depth && matStack[j] == int(materialIndex + 0.5)) exited = j;
        vec4 m0 = vec4(1.5, -1., 0., 0.);
        if (hit) m0 = texelFetch(tTransmissionTraceMaterials, ivec2(int(materialIndex + 0.5) * 3, 0), 0);
        // the medium travelled through on this segment (absorption): the innermost
        vec4 c0 = vec4(1.5, -1., 0., 0.);
        vec4 c1 = vec4(1.);
        if (matStack[depth] >= 0) {
            c0 = texelFetch(tTransmissionTraceMaterials, ivec2(matStack[depth] * 3, 0), 0);
            c1 = texelFetch(tTransmissionTraceMaterials, ivec2(matStack[depth] * 3 + 1, 0), 0);
        }
        bool inMedium = depth > 0;
#if TRANSMISSION_HAS_DEPTH == 1
        // an opaque surface on this segment: there the ray ends (absorbed up to it when inside a material)
        if (hit) {
            vec3 a = (viewMatrix * vec4(ro, 1.)).xyz;
            vec3 d = (viewMatrix * vec4(rd * dist, 0.)).xyz;
            float t;
            vec3 h = transmissionTraceRay(a, d, transmissionRayThickness * dist / 8., jitter, 8, t);
            if (t <= 1.) {
                // the distance to the hit in view space: t is the parameter on the screen (perspective-correct, and
                // of the segment clipped to the screen), not a fraction of dist
                float gap = min(distance(transmissionScreenToView(h.xy, h.z, projMatrix), a), dist);
                transmissionTracedOpaque = true;
                transmissionTracedOpaqueHit = h;
                transmissionTracedOpaqueGap = gap;
                if (inMedium) {
                    if (c0.y > 0.) transmissionTracedTransmittance *= exp(log(max(c1.rgb, vec3(1e-4))) / c0.y * gap);
                    e.inside += gap;
                }
                break;
            }
        }
#endif
        if (!hit) break; // left all glass
        // a material that is partly diffuse (transmission < 1) or blended (transparent, opacity < 1) is not a medium the
        // ray goes through: it ends there as on an opaque surface, and samples it in the scene drawn before (in no group
        // of the sorter, it is refreshed into what the glass in front samples, shaded and blended)
        if (!leaving && m0.w > 0.5) {
            vec3 hitView = (viewMatrix * vec4(ro + rd * dist, 1.)).xyz;
            transmissionTracedOpaque = true;
            transmissionTracedOpaqueHit = vec3(transmissionViewToScreen(hitView, projMatrix), hitView.z);
            transmissionTracedOpaqueGap = dist;
            if (inMedium) {
                if (c0.y > 0.) transmissionTracedTransmittance *= exp(log(max(c1.rgb, vec3(1e-4))) / c0.y * dist);
                e.inside += dist;
            }
#if TRANSMISSION_HAS_DEPTH != 1
            // the opaque hit is read with the depth only: without it the exit point is sampled, so it is the hit
            ro += rd * dist;
#endif
            break;
        }
        transmissionDebugSurfaces += 1.;
        float mIor = abs(materialIndex - transmissionTraceSelf) < 0.5 ? ior :
            transmissionTraceChannel < 0 ? m0.x : m0.x + float(transmissionTraceChannel - 1) * (m0.x - 1.) * 0.025 * m0.z;
        // the shading normal facing against the ray (smooth normals can disagree with the face's side)
        vec3 against = dot(rd, normal) > 0. ? -normal : normal;
        // the segment travelled inside the current medium (Beer-Lambert, as volumeAttenuation)
        if (inMedium) {
            if (c0.y > 0.) transmissionTracedTransmittance *= exp(log(max(c1.rgb, vec3(1e-4))) / c0.y * dist);
            e.inside += dist;
        }
        // the index ratio: the medium the ray is in over the one it goes into. Leaving a medium below the innermost
        // (overlapping volumes), the ray stays in the innermost: no refraction there (nested dielectrics, the most
        // recently entered medium wins; Schmidt and Budge 2002)
        float n1 = iorStack[depth];
        float n2;
        if (leaving) n2 = exited < depth ? n1 : depth > 0 ? iorStack[depth - 1] : 1.;
        else n2 = mIor;
        // the roughness of each glass entered: through a sampled microfacet when sampling, and its lobe added to the blur
        // (transmissionPathAlpha2) once the ray is in. Any entry here is another pass through glass (the drawn glass's
        // own first one, at its front surface, is its roughness): another object, also of the same material, or the
        // drawn object entered again (a hollow glass)
        float hitAlpha = 0.;
        if (!leaving)
            hitAlpha = pow2(applyIorToRoughness(texelFetch(tTransmissionTraceMaterials, ivec2(int(materialIndex + 0.5) * 3 + 1, 0), 0).w, m0.x));
        vec3 nRefract = against;
        if (transmissionSampleAlpha > 0. && hitAlpha > 0.) {
            vec3 mf = transmissionSampleGgx(against, hitAlpha, vec2(transmissionNoise(transmissionSampleFrame * 17.3 + float(i) * 3.7 + 11.), transmissionNoise(transmissionSampleFrame * 19.1 + float(i) * 5.3 + 13.)));
            if (dot(mf, rd) < 0.) nRefract = mf;
        }
        vec3 next = refract(rd, nRefract, n1 / n2);
        ro += rd * dist;
        vec3 reflected = reflect(rd, against);
        if (dot(next, next) < 1e-8) {
            rd = reflected; // stays in the same medium
            e.tir = true;
        } else {
            // the reflected share: the environment in the reflected direction, through the absorption and the shares
            // of the surfaces before
            float fresnel = transmissionFresnelDielectric(dot(-rd, against), n2 / n1);
#if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV)
            transmissionTracedReflection += transmissionTracedTransmittance * (transmissionTracedWeight * fresnel) *
                textureCubeUV(envMap, envMapRotation * reflected, roughness).rgb * envMapIntensity;
#endif
            transmissionTracedWeight *= 1. - fresnel;
            rd = normalize(next);
            // the tint of a medium entered, as three multiplies the light through a material by its diffuseColor (the
            // drawn material's own by three, after this sample)
            if (!leaving) transmissionTracedTransmittance *= texelFetch(tTransmissionTraceMaterials, ivec2(int(materialIndex + 0.5) * 3 + 2, 0), 0).rgb;
            transmissionPathAlpha2 += hitAlpha * hitAlpha;
            if (leaving) {
                // the medium left is removed, the ones above it move down
                for (int j = 1; j < 4; j++) if (j >= exited && j < depth) {
                    iorStack[j] = iorStack[j + 1];
                    matStack[j] = matStack[j + 1];
                }
                depth = max(0, depth - 1);
            } else if (depth < 4) {
                depth++;
                iorStack[depth] = mIor;
                matStack[depth] = int(materialIndex + 0.5);
            }
        }
    }
    e.position = ro;
    e.direction = rd;
    return e;
}
#endif

#if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV)
// The environment in a world direction, blurred for the roughness (as getIBLRadiance reads it).
vec4 transmissionEnvironmentSample(const in vec3 direction, const in float roughness, const in float ior) {
    return vec4(textureCubeUV(envMap, envMapRotation * direction, transmissionRoughnessWithPath(roughness, ior)).rgb * envMapIntensity, 1.);
}
#endif

// The level of three's transmission shader, from the roughness only (getTransmissionSample).
vec4 transmissionSampleRoughness(const in vec2 uv, const in float roughness, const in float ior) {
    // getTransmissionSample, with the rough glass on the path (transmissionRoughnessWithPath); smooth glass at level 0
    // explicitly, as there (not texture2D: its level from the screen derivatives of the refracted uv, which jump at edges)
    bool noBlur = roughness == 0. && transmissionPathAlpha2 == 0.;
    transmissionDebugLod = noBlur ? 0. : log2(transmissionSamplerSize.x) * transmissionRoughnessWithPath(roughness, ior);
    // sampled: the blur scaled as in transmissionSampleDepthAwareAt (a level is twice the blur of the one above)
    if (transmissionBlurScale < 1.) transmissionDebugLod = max(0., transmissionDebugLod + log2(transmissionBlurScale));
    return transmissionSamplerMapTexelToLinear(textureBicubic(transmissionSamplerMap, uv, transmissionDebugLod));
}

#if TRANSMISSION_DENOISED == 1
// Whether the denoised light at this pixel is of the surface drawn, at view z `viewZ`: the denoise pass renders the
// denoised glass depth tested, so where other glass is in front of this one the pixel holds the light of that glass.
// Compared in the depth of its target (linear from near to far, stored as its square root in 16 bits: unpackDepth),
// within a few steps of that precision.
bool transmissionOwnsDenoised(const in float viewZ) {
    ivec2 size = textureSize(tTransmissionDenoisedDepth, 0);
    ivec2 texel = clamp(ivec2(gl_FragCoord.xy / vec2(textureSize(tTransmissionDenoised, 0)) * vec2(size)), ivec2(0), size - 1);
    float stored = unpackDepth(texelFetch(tTransmissionDenoisedDepth, texel, 0).xy);
    float own = viewZToDepth(viewZ);
    return abs(stored - own) <= 8. * max(sqrt(own), 1e-3) / 65535.;
}
#endif

// getTransmissionSample for the models 1-4: where the ray leaves the glass (transmissionExit), then where it meets the
// opaque scene behind (transmissionTraceRay), sampled there with the level of the mode.
// The arguments are the ones of getIBLVolumeRefraction; fragCoord and rayExit are three's (unused here, the model
// replaces them). Writes the path inside the glass to transmissionPathLength, for volumeAttenuation.
vec4 getTransmissionSampleRefraction0(const in vec2 fragCoord, const in float roughness, const in float ior,
        const in vec3 position, const in vec3 n, const in vec3 threeV, const in float thickness, const in mat4 modelMatrix,
        const in mat4 viewMatrix, const in mat4 projMatrix, const in vec3 rayExit) {

    transmissionPathAlpha2 = 0.; // the rough glass on the path, only 'traced' and 'peeled' add to it
    vec3 entryView = (viewMatrix * vec4(position, 1.)).xyz;
    bool perspective = isPerspectiveMatrix(projMatrix);
    // towards the camera along the view ray: three's v is from the camera position, which is wrong in orthographic
    vec3 v = perspective ? threeV : inverseTransformDirection(vec3(0., 0., 1.), viewMatrix);
    // the thickness in world units, scaled by the model as three scales its transmission ray, along the normal
    vec3 modelScale = vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
    float worldThickness = thickness * length(n * modelScale);
    bool sampled = transmissionSampleFrame > 0.5 && roughness > 0.;
    float rIor = applyIorToRoughness(roughness, ior);
    transmissionRayPdf = 0.;
    vec3 nEntry = n;
#if TRANSMISSION_MODEL == 5 || TRANSMISSION_MODEL == 6
    transmissionSampleAlpha = sampled ? rIor * rIor : 0.;
    // no ray to share (the ray crosses many interfaces), but the lobe of the glass, for the bilateral pass of the
    // denoiser; in the units of the sampled exit of the other models (see transmissionExitAlphaScale)
    transmissionRayLobeAlpha = transmissionSampleAlpha * transmissionExitAlphaScale;
    transmissionRayLobeEta = ior;
    // the entry refraction, through a sampled microfacet when sampling (kept facing the camera); each interface the
    // trace crosses after it samples its own
    if (sampled) {
        vec3 m = transmissionSampleGgx(n, transmissionSampleAlpha, vec2(transmissionNoise(transmissionSampleFrame * 3.17), transmissionNoise(transmissionSampleFrame * 5.31 + 1.)));
        if (dot(m, v) > 0.) nEntry = m;
    }
    vec3 t1 = refract(-v, nEntry, 1. / ior);
#else
    // as EEVEE: the entry refraction along the dominant direction of its lobe (a fixed direction), the exit sampled
    // (transmissionRefractOut)
    transmissionSampleAlpha = sampled ? rIor * rIor * transmissionExitAlphaScale : 0.;
    vec3 t1 = sampled ? transmissionDominantDirection(n, v, 1. / ior, transmissionPerceivedRoughness(rIor, ior)) : refract(-v, n, 1. / ior);
    // beyond the critical angle at the entry (refract gives none), as without sampling
    if (sampled && dot(refract(-v, n, 1. / ior), refract(-v, n, 1. / ior)) < 1e-8) t1 = vec3(0.);
#endif
    transmissionBlurScale = sampled ? transmissionSampleBlurScale : 1.;
    // the start of the traces, jittered per frame when sampling (as SSR jitters its rays), else the middle of a step
    float traceJitter = sampled ? transmissionNoise(transmissionSampleFrame * 13.1 + 7.) : 0.5;

    TransmissionExit e;
    bool straight = true; // no offset and the view direction
    // total internal reflection at the entry: glass of a lower index than the medium around it (ice in water, ior < 1
    // here) seen beyond the critical angle; no light enters it (refract gives no direction)
    bool entryTir = false;
#if TRANSMISSION_MODEL != 1
    entryTir = worldThickness > 0. && dot(t1, t1) < 1e-8;
#endif
#if TRANSMISSION_MODEL == 5 || TRANSMISSION_MODEL == 6
    if (worldThickness > 0. && !entryTir) {
        e = transmissionExitTraced(position, t1, ior, roughness, viewMatrix, projMatrix, traceJitter);
        straight = false;
    } else
#elif TRANSMISSION_MODEL != 1
    if (worldThickness > 0. && !entryTir) {
        e = transmissionExit(position, n, v, t1, ior, worldThickness, viewMatrix, projMatrix);
        straight = false;
    } else
#endif
    {
        // 'thin', and every model at thickness 0 (thin-walled, KHR_materials_volume): no offset, the view direction;
        // the attenuation keeps three's path
        e.position = position;
        e.direction = -v;
        e.inside = length(rayExit - position);
        e.tir = false;
        transmissionDebugBackface = 0.;
        // the same position every frame, the sampled microfacet unused (a reflection at the entry uses it, below): the
        // full prefiltered blur
        if (!entryTir) transmissionBlurScale = 1.;
    }
    if (entryTir) {
        // the reflected ray, no path inside
        e.direction = reflect(-v, nEntry);
        e.inside = 0.;
        e.tir = true;
#if TRANSMISSION_MODEL == 5 || TRANSMISSION_MODEL == 6
        // no traced path (transmissionExitTraced resets these): the sample as it is
        transmissionTracedTransmittance = vec3(1.);
        transmissionTracedWeight = 1.;
        transmissionTracedReflection = vec3(0.);
        transmissionTracedOpaque = false;
        transmissionDebugSurfaces = 0.;
#endif
    }
    transmissionPathLength = e.inside;
#if TRANSMISSION_MODEL == 5 || TRANSMISSION_MODEL == 6
    if (!straight) transmissionPathLength = 0.; // absorbed along the traced path (transmissionTracedTransmittance)
#endif
    transmissionDebugInside = e.inside;
    transmissionDebugTir = e.tir ? 1. : 0.;
    transmissionDebugRejected = 0.;
    transmissionDebugGap = -1.;

    vec2 uvEntry = transmissionViewToScreen(entryView, projMatrix);
    vec3 exitView = (viewMatrix * vec4(e.position, 1.)).xyz;
    vec2 uvExit = transmissionViewToScreen(exitView, projMatrix);
    transmissionDebugExit = length((uvExit - uvEntry) * transmissionSamplerSize);

#if TRANSMISSION_HAS_DEPTH == 1 && TRANSMISSION_MODEL != 5 && TRANSMISSION_MODEL != 6
    // An opaque object inside the glass (a mosquito in amber, the stems in a vase): the path inside, from the entry
    // point along t1 to the exit, is traced first; a hit there is what the ray meets, before the exit (the
    // two-surface models otherwise start at the back face and skip it), and ends the path the attenuation uses (also
    // for the denoised light below). 16 steps: the path is short.
    bool hitsInside = false;
    vec3 hitIn = vec3(0.);
    if (!straight && !entryTir && e.inside > 0.) {
        // when sampling, along a refraction through a sampled microfacet of the entry (the rough interface in front of
        // the object, as 'traced' and 'peeled' sample theirs), not the fixed dominant direction: the frames then move
        // the hit and its silhouette, and add up to the blur of the entry
        vec3 t1In = t1;
        bool sampledIn = false;
        if (sampled) {
            vec3 m = transmissionSampleGgx(n, rIor * rIor, vec2(transmissionNoise(transmissionSampleFrame * 3.17), transmissionNoise(transmissionSampleFrame * 5.31 + 1.)));
            vec3 t = refract(-v, m, 1. / ior);
            if (dot(m, v) > 0. && dot(t, t) > 1e-8) {
                t1In = t;
                sampledIn = true;
            }
        }
        // the path inside along that ray: an oblique one leaves the glass sooner (or later) than t1
        float insideIn = sampledIn ? transmissionInsideLength(position, n, v, t1In, ior, worldThickness, viewMatrix, projMatrix) : e.inside;
        vec3 t1View = normalize((viewMatrix * vec4(t1In, 0.)).xyz);
        float tIn;
        hitIn = transmissionTraceRay(entryView, t1View * insideIn, transmissionRayThickness * insideIn / 16., traceJitter, 16, tIn);
        if (tIn <= 1.) {
            hitsInside = true;
            transmissionRayPdf = 0.;
            transmissionDebugGap = distance(transmissionScreenToView(hitIn.xy, hitIn.z, projMatrix), entryView);
            transmissionPathLength = transmissionDebugGap;
            transmissionDebugInside = transmissionDebugGap;
        }
    }
#endif

#if TRANSMISSION_DENOISED == 1
    // the denoised sampled light of this pixel (TransmissionDenoisePass); the path inside the glass above is this
    // pixel's own (the attenuation uses it), up to an opaque object inside it. Smooth pixels (a roughness map with
    // zeros) keep their own ray below, and so do pixels where the denoised light is of other glass in front of this one.
    if (roughness > 0. && transmissionOwnsDenoised(entryView.z)) {
        transmissionDenoisedSample = true;
        return vec4(texture2D(tTransmissionDenoised, gl_FragCoord.xy / vec2(textureSize(tTransmissionDenoised, 0))).rgb, 1.);
    }
#endif

    if (entryTir) {
        // all the light is reflected: three adds the share 1 - F of this sample to its own reflection (F), so this is
        // the environment in the reflected direction, at the level of three's reflection (as the traced reflections)
        transmissionDebugHit = -1.;
#if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV)
        return vec4(textureCubeUV(envMap, envMapRotation * e.direction, roughness).rgb * envMapIntensity, 1.);
#else
        return vec4(0., 0., 0., 1.);
#endif
    }

#if TRANSMISSION_HAS_DEPTH == 1
    vec2 uv;
    bool background;
    vec3 hitView;
    vec3 dirView = normalize((viewMatrix * vec4(e.direction, 0.)).xyz);
    if (straight) {
        // the surface behind is the one at the same pixel
        uv = uvEntry;
        float depth = transmissionDepth(uv);
        background = depth >= 0.999;
        hitView = transmissionScreenToView(uv, depthToViewZ(depth), projMatrix);
        transmissionDebugHit = background ? 0. : 1.;
    } else {
#if TRANSMISSION_MODEL == 5 || TRANSMISSION_MODEL == 6
        // an opaque surface met along the traced path (transmissionExitTraced), blurred over its distance from the
        // last surface the ray bent at
        if (transmissionTracedOpaque) {
            uv = transmissionTracedOpaqueHit.xy;
            hitView = transmissionScreenToView(uv, transmissionTracedOpaqueHit.z, projMatrix);
            transmissionDebugHit = 2.;
            transmissionDebugGap = transmissionTracedOpaqueGap;
#if TRANSMISSION_DEPTH_AWARE == 1
            return transmissionSampleDepthAwareAt(uv, roughness, ior, false, transmissionTracedOpaqueGap, hitView.z, projMatrix);
#else
            return transmissionSampleRoughness(uv, roughness, ior);
#endif
        }
#else
        // an opaque object inside the glass (traced above)
        if (hitsInside) {
            uv = hitIn.xy;
            hitView = transmissionScreenToView(uv, hitIn.z, projMatrix);
            background = false;
            transmissionDebugHit = 2.;
#if TRANSMISSION_DEPTH_AWARE == 1
            // blurred by the first (rough) interface over the distance to it; no second interface
            return transmissionSampleDepthAwareAt(uv, roughness, ior, false, transmissionDebugGap, hitView.z, projMatrix);
#else
            return transmissionSampleRoughness(uv, roughness, ior);
#endif
        }
#endif
        // the exit ray, to the far plane (transmissionTraceRay); the band is traceThickness steps of the trace long
        float traceLength = transmissionTraceLength(exitView, dirView);
        float band = transmissionRayThickness * traceLength / float(TRANSMISSION_MARCH_STEPS);
        float tHit;
        vec3 hitScreen = transmissionTraceRay(exitView, dirView * traceLength, band, traceJitter, TRANSMISSION_MARCH_STEPS, tHit);
        if (traceLength > 0. && tHit <= 1.) {
            uv = hitScreen.xy;
            background = false;
            hitView = transmissionScreenToView(uv, hitScreen.z, projMatrix); // hitScreen.z: the view z of the ray there
            transmissionDebugHit = 1.;
        } else {
            // No hit: the ray goes to the background. Its point at infinity, when that is on the screen and shows the
            // background there; else the environment map, or the screen at the end of the trace.
            vec4 clipInf = projMatrix * vec4(dirView, 0.);
            vec2 uvInf = clipInf.xy / clipInf.w * 0.5 + 0.5;
            background = true;
            hitView = vec3(0.);
            if (clipInf.w > 0. && uvInf.x >= 0. && uvInf.x <= 1. && uvInf.y >= 0. && uvInf.y <= 1. && transmissionDepth(uvInf) >= 0.999) {
                uv = uvInf;
                transmissionDebugHit = 0.;
            } else if (dirView.z < 0.) {
                // Away from the camera and off the screen (or passing behind every surface): the screen where the ray
                // leaves it, as SSR falls back to the edge; the surface there stands in for the one off the screen
                // (closer to it than the environment, which has none of the scene).
                vec2 uvEnd = transmissionViewToScreen(exitView + dirView * traceLength, projMatrix);
                vec2 uvDir = uvEnd - uvExit;
                // the part of the segment exit -> end inside the screen: t to the edge it crosses first, per axis
                float tx = abs(uvDir.x) > 1e-6 ? ((uvDir.x > 0. ? 1. : 0.) - uvExit.x) / uvDir.x : 1.;
                float ty = abs(uvDir.y) > 1e-6 ? ((uvDir.y > 0. ? 1. : 0.) - uvExit.y) / uvDir.y : 1.;
                uv = clamp(uvExit + uvDir * clamp(min(tx, ty), 0., 1.), 0., 1.);
                float depth = transmissionDepth(uv);
                background = depth >= 0.999;
                hitView = transmissionScreenToView(uv, depthToViewZ(depth), projMatrix);
                transmissionDebugHit = -1.;
            } else {
                transmissionDebugHit = -1.;
#if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV)
                transmissionDebugLod = -1.;
                transmissionRayDirection = dirView;
                transmissionRayDistance = 1e4;
                transmissionRayExitOffset = exitView - entryView;
                return transmissionEnvironmentSample(e.direction, roughness, ior);
#else
                uv = clamp(hitScreen.xy, 0., 1.);
#endif
            }
        }
    }

    float insideForBlur = e.inside;
    // Same-side check (as in getTransmissionSampleDepthAware): the surface found is in front of the plane of the entry
    // point, so it is not behind the glass; then the unrefracted position.
    vec3 normalView = normalize((viewMatrix * vec4(n, 0.)).xyz);
    if (!background && dot(hitView - entryView, normalView) > 1e-5) {
        transmissionDebugRejected = 1.;
        uv = uvEntry;
        float depth = transmissionDepth(uv);
        background = depth >= 0.999;
        hitView = transmissionScreenToView(uv, depthToViewZ(depth), projMatrix);
        exitView = entryView;
        insideForBlur = 0.;
        // the same position every frame: the full prefiltered blur (the sampled rays do not move it)
        transmissionBlurScale = 1.;
        transmissionRayPdf = 0.; // not where the sampled ray went
    }

    if (!background) transmissionDebugGap = distance(hitView, exitView);
    // the ray of the denoiser: where it went and how far
    transmissionRayDirection = dirView;
    transmissionRayDistance = background ? 1e4 : distance(hitView, exitView);
    transmissionRayExitOffset = exitView - entryView;

#if TRANSMISSION_DEPTH_AWARE == 1
    // the gap is the distance the ray travels after the exit (the cone footprint of screen-space refraction in EEVEE
    // Legacy also grows with the hit distance), plus the weighted path inside
    return transmissionSampleDepthAwareAt(uv, roughness, ior, background, transmissionDebugGap + transmissionThicknessWeight * insideForBlur, hitView.z, projMatrix);
#else
    return transmissionSampleRoughness(uv, roughness, ior);
#endif

#else
    // No depth: Filament's screen-space refraction (evaluateRefraction, REFRACTION_MODE_SCREEN_SPACE), the screen at
    // the projection of the exit point. No ray is traced, so the sampled exit direction is not used and the exit point
    // is the same every frame: the full prefiltered blur, and no ray for the denoiser to share.
    transmissionDebugHit = -2.;
    transmissionBlurScale = 1.;
    transmissionRayPdf = 0.;
    return transmissionSampleRoughness(uvExit, roughness, ior);
#endif
}

// getTransmissionSampleRefraction0, keeping the sample for the raw pass of TransmissionDenoisePass.
vec4 getTransmissionSampleRefraction(const in vec2 fragCoord, const in float roughness, const in float ior,
        const in vec3 position, const in vec3 n, const in vec3 threeV, const in float thickness, const in mat4 modelMatrix,
        const in mat4 viewMatrix, const in mat4 projMatrix, const in vec3 rayExit) {
    transmissionDenoisedSample = false;
    vec4 c = getTransmissionSampleRefraction0(fragCoord, roughness, ior, position, n, threeV, thickness, modelMatrix, viewMatrix, projMatrix, rayExit);
#if TRANSMISSION_MODEL == 5 || TRANSMISSION_MODEL == 6
    // the refracted branch with its absorption and share, and the reflected shares of the surfaces it crossed. They
    // change with each sampled ray (one crosses the glass behind, the next misses it), so the raw sample has them, and
    // the denoised light already has them: not again on it. volumeAttenuation then has no path (in the traced one).
    if (!transmissionDenoisedSample)
        c.rgb = c.rgb * (transmissionTracedTransmittance * transmissionTracedWeight) + transmissionTracedReflection;
#endif
    // the other models: the raw sample is before the absorption (volumeAttenuation after the denoised sample), so the
    // denoised light gets this pixel's own absorption once, not the one in the raw samples again
    transmissionRawSample = c.rgb;
    return c;
}

// getTransmissionSampleRefraction in three's dispersion loop (one call per channel, with its ior): the raw sample keeps
// the channel of each call, so the denoiser gets the path of each ior.
vec4 getTransmissionSampleRefractionChannel(const in int channel, const in vec2 fragCoord, const in float roughness, const in float ior,
        const in vec3 position, const in vec3 n, const in vec3 threeV, const in float thickness, const in mat4 modelMatrix,
        const in mat4 viewMatrix, const in mat4 projMatrix, const in vec3 rayExit) {
    vec3 raw = transmissionRawSample;
    transmissionTraceChannel = channel;
    vec4 c = getTransmissionSampleRefraction(fragCoord, roughness, ior, position, n, threeV, thickness, modelMatrix, viewMatrix, projMatrix, rayExit);
    transmissionTraceChannel = -1;
    raw[channel] = transmissionRawSample[channel];
    transmissionRawSample = raw;
    // each channel took its own path, the ray written is the last one's: not a ray of the whole sample, no reuse
    transmissionRayPdf = 0.;
    return c;
}
