#ifndef SSRT_PARS_SNIP
#define SSRT_PARS_SNIP

#define pow2(a) a*a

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


// The ray march of SSReflectionPlugin, with a thickness test. The depth buffer holds only the front faces, so a ray
// point behind a surface can be inside the object or behind it; traceRay takes any point up to `tolerance` behind as a
// hit, so thin objects reflect as streaks and holes fill. Here a hit needs the ray to cross from in front of the depth
// buffer to behind it within a step. The crossing is refined by binary search (no stair steps between the samples), and
// taken only if the ray there is at most `thickness` behind the surface (McGuire and Mara 2014, "Efficient GPU
// Screen-Space Ray Tracing", JCGT 3(4): each depth sample is a voxel of that thickness); else the ray passed behind an
// object, and the march goes on.

#ifndef SSRT_REFINE_STEPS
#define SSRT_REFINE_STEPS 5
#endif
// with the back faces (SSR_BACKFACE_THICKNESS): the slack behind them, a fraction of the view depth (the precision of the
// packed depth, and the planes drawn from both sides, which are their own back face)
#ifndef SSRT_BACKFACE_EPSILON
#define SSRT_BACKFACE_EPSILON 0.002
#endif
#if defined(SSR_BACKFACE_THICKNESS) && SSR_BACKFACE_THICKNESS > 0
// GBufferPlugin.backfaceTexture: the nearest back face behind each pixel, packed as tNormalDepth (depth 1: none)
uniform sampler2D tSSRBackface;
#endif


// The state of traceRayThick
struct SsrtMarch {
    float t;                            // t of the next step of the march
    float lastD, lastZ;                 // ray minus scene view z (> 0: in front) and ray view z at the last step
    float lo, hi, hiSceneZ, hiRayZ;     // the binary search: last t in front, first t behind (and its depths)
    float crossD, crossZ, crossT;       // the step of the crossing, to go on from when it is rejected
    float hitT;                         // t of the hit (> 1: none)
    int search;                         // binary search steps left (0: marching)
    bool validate;                      // a search is done: the end of the chunk checks the thickness
    bool done;
};

// One iteration of traceRayThick, with one depth fetch: a step of the march, or of the binary search after a crossing.
void _ssrtIteration(inout SsrtMarch m, const in vec4 ray_origin, const in vec4 ray_dir, const in float tolerance, const in float iStepCount) {
    if (m.done || m.validate) return;
    if (m.search == 0 && m.t >= 1.) {
        m.done = true;
        return;
    }
    float tt = m.search > 0 ? 0.5 * (m.lo + m.hi) : m.t;
    vec4 s = ray_origin + ray_dir * tt;
    float rayZ = s.z / s.w;
    float sceneZ = getDepth2(s.xy, 0.);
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
    // in front at the last step and behind now, by at most the depth the ray moved in this step and the tolerance
    if (m.lastD > 0. && d <= 0. && -d <= abs(rayZ - m.lastZ) + tolerance) {
        m.lo = max(m.t - iStepCount, 0.);
        m.hi = m.t;
        m.hiSceneZ = sceneZ;
        m.hiRayZ = rayZ;
        m.crossD = d;
        m.crossZ = rayZ;
        m.crossT = m.t;
        m.search = SSRT_REFINE_STEPS;
        return;
    }
    m.lastD = d;
    m.lastZ = rayZ;
    m.t += iStepCount;
}

// The end of a binary search: a hit if the ray is at most the thickness of the object behind its surface, else on
// from the step of the crossing (behind an object).
void _ssrtValidate(inout SsrtMarch m, const in vec4 ray_origin, const in vec4 ray_dir, const in float thickness, const in float iStepCount) {
    if (!m.validate) return;
    m.validate = false;
    float maxBehind = thickness * abs(m.hiSceneZ);
    #if defined(SSR_BACKFACE_THICKNESS) && SSR_BACKFACE_THICKNESS > 0
    // the thickness of the object at this pixel: its nearest back face behind it (GBufferPlugin.requestBackfaces)
    float backDepth = unpackDepth(texture2D(tSSRBackface, (ray_origin + ray_dir * m.hi).xy).xy);
    if (backDepth < 0.999) maxBehind = m.hiSceneZ - depthToViewZ(backDepth) + SSRT_BACKFACE_EPSILON * abs(m.hiSceneZ);
    #endif
    if (m.hiSceneZ - m.hiRayZ <= maxBehind) {
        m.hitT = m.hi;
        m.done = true;
        return;
    }
    // behind an object: on from the step of the crossing, which is behind the depth buffer (no crossing until in front
    // again)
    m.lastD = m.crossD;
    m.lastZ = m.crossZ;
    m.t = m.crossT + iStepCount;
}

// 4 iterations, then the thickness check of a search that ended in them (once per chunk: in each iteration, it made the
// material shaders that trace inline slow)
void _ssrtChunk(inout SsrtMarch m, const in vec4 ray_origin, const in vec4 ray_dir, const in float tolerance, const in float thickness, const in float iStepCount) {
    #pragma unroll_loop_start
    for (int i = 0; i < 4; i++){
        _ssrtIteration(m, ray_origin, ray_dir, tolerance, iStepCount);
    }
    #pragma unroll_loop_end
    _ssrtValidate(m, ray_origin, ray_dir, thickness, iStepCount);
}

// thickness: the thickness ascribed to each depth sample, as a fraction of its view depth. The iterations are unrolled,
// in chunks of 8 as traceRay: a loop that ends at a different iteration in each pixel was 5-8 ms slower at 1080p in
// the material shaders that trace inline (Mac, ANGLE Metal).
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

    SsrtMarch m = SsrtMarch(state.y, 1., ray_origin.z / ray_origin.w, 0., 0., 0., 0., 0., 0., 0., 2., 0, false, false);
    // the steps and the binary search of up to two crossings (with the iterations a chunk leaves after a search): 8 chunks
    // of 4 for 16 steps, 4 more for each 8 steps more
    _ssrtChunk(m, ray_origin, ray_dir, tolerance, thickness, iStepCount);
    if (!m.done) _ssrtChunk(m, ray_origin, ray_dir, tolerance, thickness, iStepCount);
    if (!m.done) _ssrtChunk(m, ray_origin, ray_dir, tolerance, thickness, iStepCount);
    if (!m.done) _ssrtChunk(m, ray_origin, ray_dir, tolerance, thickness, iStepCount);
    if (!m.done) _ssrtChunk(m, ray_origin, ray_dir, tolerance, thickness, iStepCount);
    if (!m.done) _ssrtChunk(m, ray_origin, ray_dir, tolerance, thickness, iStepCount);
    if (!m.done) _ssrtChunk(m, ray_origin, ray_dir, tolerance, thickness, iStepCount);
    if (!m.done) _ssrtChunk(m, ray_origin, ray_dir, tolerance, thickness, iStepCount);
    #if defined(SSR_STEP_COUNT) && SSR_STEP_COUNT > 16
    if (!m.done) _ssrtChunk(m, ray_origin, ray_dir, tolerance, thickness, iStepCount);
    if (!m.done) _ssrtChunk(m, ray_origin, ray_dir, tolerance, thickness, iStepCount);
    #endif
    #if defined(SSR_STEP_COUNT) && SSR_STEP_COUNT > 24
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
