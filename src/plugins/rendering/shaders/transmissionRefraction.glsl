// Two-surface refraction for transmission: TransmissionPlugin.refractionModel.
// Inserted by makeTransmissionRefractionExtension into three's transmission_pars_fragment, after GBufferPlugin.unpack.glsl,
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
//   TRANSMISSION_MODEL        0 fixed, 1 thin, 2 sphere, 3 slab, 4 backface (TRANSMISSION_REFRACTION_MODELS)
//   TRANSMISSION_HAS_DEPTH    1 when the G-buffer depth of this view is bound (tNormalDepth): the exit ray is traced
//   TRANSMISSION_DEPTH_AWARE  1 for the depth-aware blur level
//   TRANSMISSION_MARCH_STEPS  the steps of the screen-space trace of the exit ray (transmissionTraceRay)
// The TypeScript twin of the maths (for the unit tests) is TransmissionRefraction.ts.

uniform sampler2D tTransmissionBackface; // TransmissionBackfacePass: rg octahedral outward view normal, b view z, a object id
uniform float transmissionObjectId; // the id of the object drawn, in TransmissionBackfacePass; 0: not in it
uniform float transmissionRayThickness; // the thickness given to the surfaces of the depth buffer by the trace, in steps of the trace

// The length of the path inside the glass, for volumeAttenuation (written by getTransmissionSampleRefraction).
float transmissionPathLength = 0.;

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

// Octahedral decoding (Cigolle et al. 2014, JCGT 3(2), listing 1); the encoding is in TransmissionBackfacePass.
vec3 transmissionOctDecode(const in vec2 e) {
    vec3 v = vec3(e.xy, 1. - abs(e.x) - abs(e.y));
    if (v.z < 0.) v.xy = (1. - abs(v.yx)) * vec2(v.x >= 0. ? 1. : -1., v.y >= 0. ? 1. : -1.);
    return normalize(v);
}

// The refraction at the exit, from inside (ior) to the outside; nIn is the exit normal facing into the glass. On total
// internal reflection: the direction of the critical angle, tangent to the exit surface (Wyman 2005, 3.3: angles above
// the critical angle are clamped to it, "such rays refract tangent to the exitant surface").
vec3 transmissionRefractOut(const in vec3 t1, const in vec3 nIn, const in float ior, out bool tir) {
    vec3 t2 = refract(t1, nIn, ior);
    tir = dot(t2, t2) == 0.;
    return tir ? normalize(t1 - dot(t1, nIn) * nIn) : t2;
}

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
    // Chris Wyman 2005, "An Approximate Image-Space Approach for Interactive Refraction" (SIGGRAPH), 3.1-3.3.
    vec3 entryView = (viewMatrix * vec4(position, 1.)).xyz;
    vec4 back0;
    if (transmissionBackfaceAt(transmissionViewToScreen(entryView, projMatrix), back0) && back0.b < entryView.z - 1e-5 * abs(entryView.z)) {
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
        TransmissionExit e;
        e.inside = ratio * dV + (1. - ratio) * dN; // 3.1: d = (theta_t / theta_i) dV + (1 - theta_t / theta_i) dN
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
            e.inside = tFar;
        }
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

// the binary search steps of a crossing found by the trace (transmissionTraceRay); can be set in the material defines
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

// The view z of the surface the trace meets at uv: the G-buffer depth (depthToViewZ gives -1000 far for the background).
float transmissionTraceViewZ(const in vec2 uv) {
    return depthToViewZ(getDepth(uv));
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

#if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV)
// The environment in a world direction, blurred for the roughness (as getIBLRadiance reads it).
vec4 transmissionEnvironmentSample(const in vec3 direction, const in float roughness, const in float ior) {
    return vec4(textureCubeUV(envMap, envMapRotation * direction, applyIorToRoughness(roughness, ior)).rgb * envMapIntensity, 1.);
}
#endif

// The level of three's transmission shader, from the roughness only (getTransmissionSample).
vec4 transmissionSampleRoughness(const in vec2 uv, const in float roughness, const in float ior) {
    transmissionDebugLod = roughness == 0. ? 0. : log2(transmissionSamplerSize.x) * applyIorToRoughness(roughness, ior);
    return getTransmissionSample(uv, roughness, ior);
}

// getTransmissionSample for the models 1-4: where the ray leaves the glass (transmissionExit), then where it meets the
// opaque scene behind (transmissionTraceRay), sampled there with the level of the mode.
// The arguments are the ones of getIBLVolumeRefraction; fragCoord and rayExit are three's (unused here, the model
// replaces them). Writes the path inside the glass to transmissionPathLength, for volumeAttenuation.
vec4 getTransmissionSampleRefraction(const in vec2 fragCoord, const in float roughness, const in float ior,
        const in vec3 position, const in vec3 n, const in vec3 threeV, const in float thickness, const in mat4 modelMatrix,
        const in mat4 viewMatrix, const in mat4 projMatrix, const in vec3 rayExit) {

    vec3 entryView = (viewMatrix * vec4(position, 1.)).xyz;
    bool perspective = isPerspectiveMatrix(projMatrix);
    // towards the camera along the view ray: three's v is from the camera position, which is wrong in orthographic
    vec3 v = perspective ? threeV : inverseTransformDirection(vec3(0., 0., 1.), viewMatrix);
    // the thickness in world units, scaled by the model as three scales its transmission ray, along the normal
    vec3 modelScale = vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
    float worldThickness = thickness * length(n * modelScale);
    vec3 t1 = refract(-v, n, 1. / ior);
    // the start of the traces: the middle of a step
    float traceJitter = 0.5;

    TransmissionExit e;
    bool straight = true; // no offset and the view direction
#if TRANSMISSION_MODEL != 1
    if (worldThickness > 0.) {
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
    }
    transmissionPathLength = e.inside;
    transmissionDebugInside = e.inside;
    transmissionDebugTir = e.tir ? 1. : 0.;
    transmissionDebugRejected = 0.;
    transmissionDebugGap = -1.;

    vec2 uvEntry = transmissionViewToScreen(entryView, projMatrix);
    vec3 exitView = (viewMatrix * vec4(e.position, 1.)).xyz;
    vec2 uvExit = transmissionViewToScreen(exitView, projMatrix);
    transmissionDebugExit = length((uvExit - uvEntry) * transmissionSamplerSize);

#if TRANSMISSION_HAS_DEPTH == 1
    vec2 uv;
    bool background;
    vec3 hitView;
    vec3 dirView = normalize((viewMatrix * vec4(e.direction, 0.)).xyz);
    if (straight) {
        // the surface behind is the one at the same pixel
        uv = uvEntry;
        float depth = getDepth(uv);
        background = depth >= 0.999;
        hitView = transmissionScreenToView(uv, depthToViewZ(depth), projMatrix);
        transmissionDebugHit = background ? 0. : 1.;
    } else {
        // An opaque object inside the glass (a mosquito in amber, the stems in a vase): the path inside, from the entry
        // point along t1 to the exit, is traced first; a hit there is what the ray meets, before the exit (the
        // two-surface models otherwise start at the back face and skip it). 16 steps: the path is short.
        vec3 t1View = normalize((viewMatrix * vec4(t1, 0.)).xyz);
        float tIn;
        vec3 hitIn = transmissionTraceRay(entryView, t1View * e.inside, transmissionRayThickness * e.inside / 16., traceJitter, 16, tIn);
        if (e.inside > 0. && tIn <= 1.) {
            uv = hitIn.xy;
            hitView = transmissionScreenToView(uv, hitIn.z, projMatrix);
            background = false;
            transmissionDebugHit = 2.;
            transmissionDebugGap = distance(hitView, entryView);
            transmissionPathLength = transmissionDebugGap;
            transmissionDebugInside = transmissionDebugGap;
#if TRANSMISSION_DEPTH_AWARE == 1
            // blurred by the first (rough) interface over the distance to it; no second interface
            return transmissionSampleDepthAwareAt(uv, roughness, ior, false, transmissionDebugGap, hitView.z, projMatrix);
#else
            return transmissionSampleRoughness(uv, roughness, ior);
#endif
        }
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
            if (clipInf.w > 0. && uvInf.x >= 0. && uvInf.x <= 1. && uvInf.y >= 0. && uvInf.y <= 1. && getDepth(uvInf) >= 0.999) {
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
                float depth = getDepth(uv);
                background = depth >= 0.999;
                hitView = transmissionScreenToView(uv, depthToViewZ(depth), projMatrix);
                transmissionDebugHit = -1.;
            } else {
                transmissionDebugHit = -1.;
#if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV)
                transmissionDebugLod = -1.;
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
        float depth = getDepth(uv);
        background = depth >= 0.999;
        hitView = transmissionScreenToView(uv, depthToViewZ(depth), projMatrix);
        exitView = entryView;
        insideForBlur = 0.;
    }

    if (!background) transmissionDebugGap = distance(hitView, exitView);

#if TRANSMISSION_DEPTH_AWARE == 1
    // the gap is the distance the ray travels after the exit (the cone footprint of screen-space refraction in EEVEE
    // Legacy also grows with the hit distance), plus the weighted path inside
    return transmissionSampleDepthAwareAt(uv, roughness, ior, background, transmissionDebugGap + transmissionThicknessWeight * insideForBlur, hitView.z, projMatrix);
#else
    return transmissionSampleRoughness(uv, roughness, ior);
#endif

#else
    // No depth: Filament's screen-space refraction (evaluateRefraction, REFRACTION_MODE_SCREEN_SPACE), the screen at
    // the projection of the exit point.
    transmissionDebugHit = -2.;
    return transmissionSampleRoughness(uvExit, roughness, ior);
#endif
}
