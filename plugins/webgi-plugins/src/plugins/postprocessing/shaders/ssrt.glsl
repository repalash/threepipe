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

// state: x = ray minus scene view z at the last step (> 0: in front of the depth buffer), y = t of the next step,
// z = t of the crossing (> 1: none yet), w = ray view z at the last step. Stops at the first crossing.
void _traceRayCrossing(in vec4 ray_origin, in vec4 ray_dir, in float tolerance, inout vec4 state, in float iStepCount){
    vec4 sample_uv;
    float rz, d;

    #pragma unroll_loop_start
    for (int i = 0; i < 8; i++){
        if ( state.z > 1. && state.y < 1. ){
            sample_uv = ray_origin + ray_dir * state.y;
            rz = sample_uv.z / sample_uv.w;
            d = rz - getDepth2(sample_uv.xy, 0.);
            // in front at the last step and behind now, by at most the depth the ray moved in this step and the tolerance
            if (state.x > 0. && d <= 0. && -d <= abs(rz - state.w) + tolerance) {
                state.z = state.y;
            } else {
                state.x = d;
                state.w = rz;
                state.y += iStepCount;
            }
        }
    }
    #pragma unroll_loop_end

}

// thickness: the thickness ascribed to each depth sample, as a fraction of its view depth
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

    vec4 march = vec4(1., state.y, 2., ray_origin.z / ray_origin.w);
    float hitT = 2.;
    vec4 hitSample = ray_origin + ray_dir;
    // after a crossing behind an object the march goes on from there, so a few more rounds than steps / 8
    for (int r = 0; r < 8; r++) {
        if (march.y >= 1.) break;
        _traceRayCrossing(ray_origin, ray_dir, tolerance, march, iStepCount);
        if (march.z > 1.) continue;
        // binary search between the last step in front (t0) and the first behind (t1)
        float t0 = max(march.y - iStepCount, 0.), t1 = march.y;
        vec4 s;
        for (int i = 0; i < SSRT_REFINE_STEPS; i++) {
            float tm = 0.5 * (t0 + t1);
            s = ray_origin + ray_dir * tm;
            if (s.z / s.w - getDepth2(s.xy, 0.) <= 0.) t1 = tm; else t0 = tm;
        }
        s = ray_origin + ray_dir * t1;
        float sceneZ = getDepth2(s.xy, 0.);
        float maxBehind = thickness * abs(sceneZ);
        #if defined(SSR_BACKFACE_THICKNESS) && SSR_BACKFACE_THICKNESS > 0 && defined(GBUFFER_HAS_BACKFACE) && GBUFFER_HAS_BACKFACE == 1
        // the thickness of the object at this pixel: its nearest back face behind it (GBufferPlugin.requestBackfaces)
        float backDepth = getBackfaceDepth(s.xy);
        if (backDepth < 0.999) maxBehind = sceneZ - depthToViewZ(backDepth) + SSRT_BACKFACE_EPSILON * abs(sceneZ);
        #endif
        if (sceneZ - s.z / s.w <= maxBehind) {
            hitT = t1;
            hitSample = s;
            break;
        }
        // behind an object: on from this step, which is behind the depth buffer (no crossing until in front again)
        s = ray_origin + ray_dir * march.y;
        march.w = s.z / s.w;
        march.x = march.w - getDepth2(s.xy, 0.);
        march.y += iStepCount;
        march.z = 2.;
    }

    state.z = hitT < 0.999 ? hitT : 9999999.;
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
