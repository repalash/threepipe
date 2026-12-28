#ifndef SSRT_PARS_SNIP
#define SSRT_PARS_SNIP

#define pow2(a) a*a

// The packed depth of the texel at uv. A filtered read at the edge of an object mixes its depth with the one behind it,
// a surface that is not there: rays that pass beside the object hit it
float ssrtDepthTexel(const in sampler2D t, const in vec2 uv) {
    ivec2 size = textureSize(t, 0);
    return unpackDepth(texelFetch(t, clamp(ivec2(uv * vec2(size)), ivec2(0), size - 1), 0).xy);
}

float getDepth2(const in vec2 uv, const in float lod) {
    float viewDepth = getDepth(uv);
    return depthToViewZ(viewDepth);
}

#define LOD_DEPTH 1.0// todo: generate mipmap depth and set.
#define LOD_COLOR 5.0

// multiple of 4
//#define I_STEP_COUNT (1./float(STEP_COUNT))

void _traceRay(in vec4 ray_origin, in vec4 ray_dir, in float tolerance, inout vec3 state, in int loopMax, in float iStepCount){
    vec4 sample_uv;
    float d, hit;
    float dLod = 0.;//floor(LOD_DEPTH * roughness);

    #pragma unroll_loop_start
    for (int i = 0; i < 8; i++){
        if ( UNROLLED_LOOP_INDEX < loopMax ){

            sample_uv = ray_origin + ray_dir * state.y;
            d = getDepth2(sample_uv.xy, dLod);
            d = sample_uv.z/sample_uv.w - d;
            if (abs(d + tolerance) < tolerance){

                hit = clamp(state.x / (state.x - d), 0., 1.) - 1.;
                hit = (state.y + hit * iStepCount);
                state.z = min(state.z, hit);

            }
            state.x = d;//depth diff
            state.y += 1. * iStepCount;

        }
    }
    #pragma unroll_loop_end

}

vec3 traceRay(in vec3 ray_origin_view, in vec3 ray_dir_view, in float tolerance, inout vec3 state, in int _STEP_COUNT){
    vec4 sample_uv;
//    float stepCount = float(_STEP_COUNT);

    vec4 ray_origin = viewToScreen3(ray_origin_view);

    vec3 ray_end_view = ray_origin_view + ray_dir_view;
    vec4 ray_dir = viewToScreen3(ray_end_view); // ray_end

    // clamp ray to screen edge.
    vec2 clamp_end = clamp(ray_dir.xy, vec2(0.), vec2(1.));
    vec2 correction = abs(ray_dir.xy - clamp_end);
    correction = ( step(0.01, correction) * correction / (abs(clamp_end - ray_origin.xy) + 0.01) ) + 1.; // = ((b-c)/(c-a) + 1) see bottom
    correction.x = 1./min(max(correction.y, correction.x), 10.);

    ray_dir = ray_dir - ray_origin;

    ray_dir *= correction.x;
//    tolerance /= correction.x;

//    if(len(ray_dir.xyw) < 0.1){
//        ray_dir.xyw = normalize(ray_dir.xyw)*0.1;
//    }

    float iStepCount = 1./float(_STEP_COUNT);
    tolerance *= 0.125;
//    tolerance *= iStepCount;

    _traceRay(ray_origin, ray_dir, tolerance, state, _STEP_COUNT, iStepCount);
    if(_STEP_COUNT > 8 && state.z > 0.98) _traceRay(ray_origin, ray_dir, tolerance, state, _STEP_COUNT-8, iStepCount);
    if(_STEP_COUNT > 15 && state.z > 0.98) _traceRay(ray_origin, ray_dir, tolerance, state, _STEP_COUNT-16, iStepCount);
    if(_STEP_COUNT > 23 && state.z > 0.98) _traceRay(ray_origin, ray_dir, tolerance, state, _STEP_COUNT-16, iStepCount);


    sample_uv = ray_origin + ray_dir * state.z;
    sample_uv.z /= sample_uv.w;

    state.z = state.z < 0.999 ? state.z : 9999999.;
    return sample_uv.xyz;
}


// Ray march with thickness test and binary search refinement.
// See McGuire and Mara 2014, "Efficient GPU Screen-Space Ray Tracing"

#ifndef SSRT_REFINE_STEPS
#define SSRT_REFINE_STEPS 5
#endif
// crossings that can be refined and rejected without using the steps of the march
#ifndef SSRT_MAX_CROSSINGS
#define SSRT_MAX_CROSSINGS 4
#endif
// 4 iterations per chunk: 1 per step (the ray end included), up to 8 per crossing
#ifdef SSR_STEP_COUNT
#define SSRT_CHUNKS ((SSR_STEP_COUNT + 8 * SSRT_MAX_CROSSINGS + 3) / 4)
#else
#define SSRT_CHUNKS ((16 + 8 * SSRT_MAX_CROSSINGS + 3) / 4)
#endif
// slack behind the back faces, fraction of view depth
#ifndef SSRT_BACKFACE_EPSILON
#define SSRT_BACKFACE_EPSILON 0.002
#endif
#if defined(SSR_BACKFACE_THICKNESS) && SSR_BACKFACE_THICKNESS > 0
uniform sampler2D tSSRBackface;
#endif


struct SsrtMarch {
    float t;
    float lastD, lastZ, lastT, lastS;   // ray - scene z, ray z, t and scene z at the last step (the origin at first)
    float lo, hi, hiSceneZ, hiRayZ;     // binary search
    float crossD, crossZ, crossT, crossS, crossStep; // step of the crossing, to continue from if rejected
    float hitT;                         // > 1: no hit
    int search;                         // binary search steps left
    bool validate;
    bool done;
    bool crossSame;                     // the steps before and at the crossing see the same surface
};

void _ssrtIteration(inout SsrtMarch m, const in vec4 ray_origin, const in vec4 ray_dir, const in float tolerance, const in float iStepCount) {
    if (m.done || m.validate) return;
    if (m.search == 0 && m.t >= 1.) {
        // the last step can jump past the ray end: sample the end itself first
        if (m.lastT >= 1.) {
            m.done = true;
            return;
        }
        m.t = 1.;
    }
    float tt = m.search > 0 ? 0.5 * (m.lo + m.hi) : m.t;
    vec4 s = ray_origin + ray_dir * tt;
    float rayZ = s.z / s.w;
    float sceneZ = depthToViewZ(ssrtDepthTexel(tNormalDepth, s.xy));
    float d = rayZ - sceneZ;
    if (m.search > 0) {
        if (d <= 0.) {
            m.hi = tt;
            m.hiSceneZ = sceneZ;
            m.hiRayZ = rayZ;
        } else m.lo = tt;
        m.search--;
        if (m.search == 0) m.validate = true;
        return;
    }
    // crossed the depth buffer in this step
    if (m.lastD > 0. && d <= 0. && -d <= abs(rayZ - m.lastZ) + tolerance) {
        m.lo = m.lastT;
        m.hi = m.t;
        m.hiSceneZ = sceneZ;
        m.hiRayZ = rayZ;
        m.crossD = d;
        m.crossZ = rayZ;
        m.crossT = m.t;
        m.crossS = sceneZ;
        m.crossStep = abs(rayZ - m.lastZ) + tolerance;
        m.crossSame = abs(sceneZ - m.lastS) <= m.crossStep;
        m.search = SSRT_REFINE_STEPS;
        return;
    }
    m.lastD = d;
    m.lastZ = rayZ;
    m.lastT = m.t;
    m.lastS = sceneZ;
    m.t += iStepCount;
}

void _ssrtValidate(inout SsrtMarch m, const in vec4 ray_origin, const in vec4 ray_dir, const in float thickness, const in float iStepCount) {
    if (!m.validate) return;
    m.validate = false;
    float maxBehind = thickness * abs(m.hiSceneZ);
    #if defined(SSR_BACKFACE_THICKNESS) && SSR_BACKFACE_THICKNESS > 0
    float backDepth = ssrtDepthTexel(tSSRBackface, (ray_origin + ray_dir * m.hi).xy);
    if (backDepth < 0.999) maxBehind = m.hiSceneZ - depthToViewZ(backDepth) + SSRT_BACKFACE_EPSILON * abs(m.hiSceneZ);
    #endif
    if (m.hiSceneZ - m.hiRayZ <= maxBehind) {
        m.hitT = m.hi;
        m.done = true;
        return;
    }
    // the search found a nearer object between the steps, which hides where the ray crossed the surface both steps see:
    // the step after the crossing is the hit, the closest visible point of that surface
    if (m.crossSame && m.hiSceneZ - m.crossS > m.crossStep) {
        m.hitT = m.crossT;
        m.done = true;
        return;
    }
    // behind the object, continue
    m.lastD = m.crossD;
    m.lastZ = m.crossZ;
    m.lastT = m.crossT;
    m.lastS = m.crossS;
    m.t = m.crossT + iStepCount;
}

// validate once per chunk, not every iteration (faster in inline)
void _ssrtChunk(inout SsrtMarch m, const in vec4 ray_origin, const in vec4 ray_dir, const in float tolerance, const in float thickness, const in float iStepCount) {
    #pragma unroll_loop_start
    for (int i = 0; i < 4; i++){
        _ssrtIteration(m, ray_origin, ray_dir, tolerance, iStepCount);
    }
    #pragma unroll_loop_end
    _ssrtValidate(m, ray_origin, ray_dir, thickness, iStepCount);
}

// unrolled chunks instead of a loop with break, which is much slower in inline (ANGLE Metal)
vec3 traceRayThick(in vec3 ray_origin_view, in vec3 ray_dir_view, in float tolerance, in float thickness, inout vec3 state, in int _STEP_COUNT){
    vec4 ray_origin = viewToScreen3(ray_origin_view);

    vec3 ray_end_view = ray_origin_view + ray_dir_view;
    vec4 ray_dir = viewToScreen3(ray_end_view); // ray_end

    // clamp ray to screen edge (as traceRay)
    vec2 clamp_end = clamp(ray_dir.xy, vec2(0.), vec2(1.));
    vec2 correction = abs(ray_dir.xy - clamp_end);
    correction = ( step(0.01, correction) * correction / (abs(clamp_end - ray_origin.xy) + 0.01) ) + 1.;
    correction.x = 1./min(max(correction.y, correction.x), 10.);

    ray_dir = ray_dir - ray_origin;
    ray_dir *= correction.x;

    float iStepCount = 1./float(_STEP_COUNT);
    tolerance *= 0.125;

    // half a step later than the jitter (state.y in [0.5, 1.5) steps): steps - 1 samples before the ray end, then the end
    SsrtMarch m = SsrtMarch(state.y + 0.5 * iStepCount, 1., ray_origin.z / ray_origin.w, 0., 0., 0., 0., 0., 0., 0., 0., 0., 0., 0., 2., 0, false, false, false);
    if (!m.done) _ssrtChunk(m, ray_origin, ray_dir, tolerance, thickness, iStepCount);
    if (!m.done) _ssrtChunk(m, ray_origin, ray_dir, tolerance, thickness, iStepCount);
    if (!m.done) _ssrtChunk(m, ray_origin, ray_dir, tolerance, thickness, iStepCount);
    if (!m.done) _ssrtChunk(m, ray_origin, ray_dir, tolerance, thickness, iStepCount);
    if (!m.done) _ssrtChunk(m, ray_origin, ray_dir, tolerance, thickness, iStepCount);
    if (!m.done) _ssrtChunk(m, ray_origin, ray_dir, tolerance, thickness, iStepCount);
    if (!m.done) _ssrtChunk(m, ray_origin, ray_dir, tolerance, thickness, iStepCount);
    if (!m.done) _ssrtChunk(m, ray_origin, ray_dir, tolerance, thickness, iStepCount);
    #if SSRT_CHUNKS > 8
    if (!m.done) _ssrtChunk(m, ray_origin, ray_dir, tolerance, thickness, iStepCount);
    if (!m.done) _ssrtChunk(m, ray_origin, ray_dir, tolerance, thickness, iStepCount);
    if (!m.done) _ssrtChunk(m, ray_origin, ray_dir, tolerance, thickness, iStepCount);
    if (!m.done) _ssrtChunk(m, ray_origin, ray_dir, tolerance, thickness, iStepCount);
    #endif
    #if SSRT_CHUNKS > 12
    if (!m.done) _ssrtChunk(m, ray_origin, ray_dir, tolerance, thickness, iStepCount);
    if (!m.done) _ssrtChunk(m, ray_origin, ray_dir, tolerance, thickness, iStepCount);
    if (!m.done) _ssrtChunk(m, ray_origin, ray_dir, tolerance, thickness, iStepCount);
    if (!m.done) _ssrtChunk(m, ray_origin, ray_dir, tolerance, thickness, iStepCount);
    #endif

    state.z = m.hitT < 0.999 ? m.hitT : 9999999.;
    vec4 hitSample = ray_origin + ray_dir * min(m.hitT, 1.);
    hitSample.z /= hitSample.w;
    return hitSample.xyz;
}


/**
for ray clipping

a = ray_origin
b = ray_end
c = clamp(b)
x = c.y - a.y
y = b.y - c.y
(c.y-a.y)/(b.y-c.y) = m/(l-m)
m/(l-m) = k
m = kl - km
m = kl/(1+k)

((c-a)/(b-c) ) / (1 + (c-a)/(b-c))
x/(y*(1+x/y))
x/(y+x)
1/(y/x+1)

x/(y + yx)
1/(y/x + y)

ray scale =

k/(1+k)
1/(1/k+1)

=
1/((b-c)/(c-a) + 1)

**/
#endif
