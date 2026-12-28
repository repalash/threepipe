#include <common>
#include <gbuffer_unpack>

#ifdef HAS_VELOCITY_BUFFER
#pragma <velocity_unpack>
#else
#define HAS_VELOCITY_BUFFER 0
#endif

#include <cameraHelpers>

varying vec2 vUv;
uniform vec2 previousRTSize;
uniform bool backgroundFixed;
uniform vec2 feedBack;
uniform bool firstFrame;
#ifdef TAA_SPLIT
uniform float taaSplitX;
#endif

//float getViewZ( const in float depth ) {
//	#if PERSPECTIVE_CAMERA == 1
//	return perspectiveDepthToViewZ( depth, cameraNearFar.x, cameraNearFar.y );
//	#else
//	return orthoDepthToViewZ( depth, cameraNearFar.x, cameraNearFar.y );
//	#endif
//}

vec3 find_closest_fragment_3x3(const in vec2 uv) {
    const vec3 offset = vec3(-1.0, 1.0, 0.0);
    vec2 texelSize = 1.0/previousRTSize;

    vec3 dtr = vec3( 1, 1, getDepth( uv + offset.yy * texelSize) );
    vec3 dtc = vec3( 0, 1, getDepth( uv + offset.zy * texelSize) );
    vec3 dtl = vec3( -1, 1, getDepth( uv + offset.xy * texelSize) );

    vec3 dml = vec3(-1, 0, getDepth( uv + offset.xz * texelSize) );
    vec3 dmc = vec3( 0, 0, getDepth( uv ) );
    vec3 dmr = vec3( 1, 0, getDepth( uv + offset.yz * texelSize) );

    vec3 dbl = vec3(-1, -1, getDepth( uv + offset.xx * texelSize) );
    vec3 dbc = vec3( 0, -1, getDepth( uv + offset.zx * texelSize) );
    vec3 dbr = vec3( 1, -1, getDepth( uv + offset.yx * texelSize) );

    vec3 dmin = dtl;
    if ( dmin.z > dtc.z ) dmin = dtc;
    if ( dmin.z > dtr.z ) dmin = dtr;

    if ( dmin.z > dml.z ) dmin = dml;
    if ( dmin.z > dmc.z ) dmin = dmc;
    if ( dmin.z > dmr.z ) dmin = dmr;

    if ( dmin.z > dbl.z ) dmin = dbl;
    if ( dmin.z > dbc.z ) dmin = dbc;
    if ( dmin.z > dbr.z ) dmin = dbr;

    return vec3(uv + texelSize.xy * dmin.xy, dmin.z);
}

vec3 find_closest_fragment_5tap(const in vec2 uv)
{
    vec2 texelSize = 1.0/previousRTSize;
    vec2 offset = vec2(1.0, -1.0);

    vec3 dtl = vec3(-1, 1, getDepth( uv + offset.yx * texelSize) );
    vec3 dtr = vec3( 1, 1, getDepth( uv + offset.xx * texelSize) );

    vec3 dmc = vec3( 0, 0, getDepth( uv) );

    vec3 dbl = vec3(-1, -1, getDepth( uv + offset.yy * texelSize) );
    vec3 dbr = vec3( 1, -1, getDepth( uv + offset.xy * texelSize) );

    vec3 dmin = dtl;
    if ( dmin.z > dtr.z ) dmin = dtr;
    if ( dmin.z > dmc.z ) dmin = dmc;

    if ( dmin.z > dbl.z ) dmin = dbl;
    if ( dmin.z > dbr.z ) dmin = dbr;

    return vec3(uv + dmin.xy * texelSize, dmin.z);
}

vec4 clip_aabb(const in vec4 aabb_min, const in vec4 aabb_max, vec4 p )
{
    const float FLT_EPS = 1e-8;
    vec4 p_clip = 0.5 * (aabb_max + aabb_min);
    vec4 e_clip = 0.5 * (aabb_max - aabb_min) + FLT_EPS;

    vec4 v_clip = p - p_clip;
    vec4 v_unit = abs(v_clip / e_clip);
    float ma_unit = max(v_unit.x, max(v_unit.y, v_unit.z));

    if (ma_unit > 1.0)
    return p_clip + v_clip / ma_unit;
    else return p;
}

#include <computeScreenSpaceVelocity>
#include <getWorldPositionFromViewZ>

vec4 currentRTTexelToLinear1(vec4 a){
    if(isinf(a.x) || isinf(a.y) || isinf(a.z) || isinf(a.w)){
        return vec4(1.);
    }
    return currentRTTexelToLinear(a);
}
// Luma and two chroma: the box around a pixel's neighbours is tight along the luma, and a colour clipped to it keeps its hue
// (B. Karis, "High Quality Temporal Supersampling", SIGGRAPH 2014)
vec4 toYCoCg(const in vec4 c) { return vec4(dot(c.rgb, vec3(0.25, 0.5, 0.25)), 0.5 * (c.r - c.b), dot(c.rgb, vec3(-0.25, 0.5, -0.25)), c.a); }
vec4 fromYCoCg(const in vec4 c) { return vec4(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z, c.a); }

vec4 lastFrame(const in vec2 uv) {
    return previousRTTexelToLinear(texture2D(previousRT, uv));
}
// The last frame between its pixels, with a Catmull-Rom filter: a bilinear one blurs the picture a little in each frame,
// and TAA reads its own result again and again. 5 bilinear reads for the 16 pixels, without the 4 corners, whose weights
// are small: J. Jimenez, "Filmic SMAA", SIGGRAPH 2016; the weights as in M. Pettineo's TextureCatmullRom (MIT).
vec4 sampleHistory(const in vec2 uv) {
    vec2 position = uv * previousRTSize, center = floor(position - 0.5) + 0.5, f = position - center;
    vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
    vec2 w12 = w1 + w2, tc0 = (center - 1.0) / previousRTSize, tc3 = (center + 2.0) / previousRTSize, tc12 = (center + w2 / w12) / previousRTSize;
    float top = w12.x * w0.y, left = w0.x * w12.y, middle = w12.x * w12.y, right = w3.x * w12.y, bottom = w12.x * w3.y;
    vec4 t = lastFrame(vec2(tc12.x, tc0.y)), l = lastFrame(vec2(tc0.x, tc12.y)), m = lastFrame(tc12), r = lastFrame(vec2(tc3.x, tc12.y)), b = lastFrame(vec2(tc12.x, tc3.y));
    vec4 sum = (t * top + l * left + m * middle + r * right + b * bottom) / (top + left + middle + right + bottom);
    // the filter shoots over at hard edges, in each channel by its own amount: coloured fringes along dark lines
    return clamp(sum, min(m, min(min(t, l), min(r, b))), max(m, max(max(t, l), max(r, b))));
}

vec4 computeTAA(const in vec2 uv, const in vec2 screenSpaceVelocity) {
    vec4 currentColor = currentRTTexelToLinear(texture2D(currentRT, uv));
    vec2 previousUv = uv - screenSpaceVelocity;
    // it was outside of the last frame: nothing to go on from
    if (any(lessThan(previousUv, vec2(0.0))) || any(greaterThan(previousUv, vec2(1.0)))) return currentColor;
    vec4 previousColor = sampleHistory(previousUv);
    const vec3 offset = vec3(1., -1., 0.);
    vec2 texelSize = 1./previousRTSize;

    // todo pick only the neighbors which are not background?
    vec4 tl = currentRTTexelToLinear1(texture2D(currentRT, uv + offset.yx * texelSize));
    vec4 tc = currentRTTexelToLinear1(texture2D(currentRT, uv + offset.zx * texelSize));
    vec4 tr = currentRTTexelToLinear1(texture2D(currentRT, uv + offset.xx * texelSize));
    vec4 ml = currentRTTexelToLinear1(texture2D(currentRT, uv + offset.yz * texelSize));
    vec4 mc = currentColor;
    vec4 mr = currentRTTexelToLinear1(texture2D(currentRT, uv + offset.xz * texelSize));
    vec4 bl = currentRTTexelToLinear1(texture2D(currentRT, uv + offset.yy * texelSize));
    vec4 bc = currentRTTexelToLinear1(texture2D(currentRT, uv + offset.zy * texelSize));
    vec4 br = currentRTTexelToLinear1(texture2D(currentRT, uv + offset.xy * texelSize));

    #ifndef TAA_NO_CLAMP
    tl = toYCoCg(tl); tc = toYCoCg(tc); tr = toYCoCg(tr); ml = toYCoCg(ml); mc = toYCoCg(mc); mr = toYCoCg(mr); bl = toYCoCg(bl); bc = toYCoCg(bc); br = toYCoCg(br);
    vec4 min5 = min(tc, min(ml, min(mc, min(mr, bc))));
    vec4 max5 = max(tc, max(ml, max(mc, max(mr, bc))));

    vec4 cmin = min(min5, min(tl, min(tr, min(bl, br))));
    vec4 cmax = max(min5, max(tl, max(tr, max(bl, br))));

    cmin = 0.5 * (cmin + min5);
    cmax = 0.5 * (cmax + max5);
    previousColor = max(fromYCoCg(clip_aabb(cmin, cmax, toYCoCg(previousColor))), vec4(0.0));
    #endif

    float lum0 = luminance(currentColor.rgb);
    float lum1 = luminance(previousColor.rgb);
    float unbiased_diff = abs(lum0 - lum1) / max(lum0, max(lum1, 0.2));
    float unbiased_weight = 1.0 - unbiased_diff;
    float unbiased_weight_sqr = unbiased_weight * unbiased_weight;
    float k_feedback = mix(feedBack.x, feedBack.y, unbiased_weight_sqr);

    return mix(currentColor, previousColor, clamp(k_feedback, 0., 1.));

}

void main() {

    // the motion of the nearest surface around the pixel: an edge moves with what is in front
    #if QUALITY == 1
    vec3 c_frag = find_closest_fragment_3x3(vUv);
    #else
    vec3 c_frag = find_closest_fragment_5tap(vUv);
    #endif

    bool off = firstFrame;
    #ifdef TAA_SPLIT
    // left of the split: the current frame, as without TAA
    off = off || vUv.x < taaSplitX;
    #endif

    if (off) {

        gl_FragColor = currentRTTexelToLinear1(texture2D(currentRT, vUv));

    } else {

        bool background = c_frag.z > 0.999;
        vec2 screenSpaceVelocity = vec2(0.0);
        #if HAS_VELOCITY_BUFFER != 0
        // (the velocity buffer has nothing where there is only background)
        if (!background) screenSpaceVelocity = getVelocity(c_frag.xy);
        else
        #endif
        if (!background || !backgroundFixed) {
            float sampleViewZ = mix(-cameraNearFar.x, -cameraNearFar.y, c_frag.z);
            screenSpaceVelocity = computeScreenSpaceVelocity(getWorldPositionFromViewZ(c_frag.xy, sampleViewZ));
        }
        gl_FragColor = computeTAA(vUv, screenSpaceVelocity);

    }

    #include <colorspace_fragment>

    #ifdef DEBUG_VELOCITY
    float sampleViewZ = mix(-cameraNearFar.x, -cameraNearFar.y, c_frag.z);
    vec3 worldPosition = getWorldPositionFromViewZ(c_frag.xy, sampleViewZ);
    vec2 screenSpaceVelocity = computeScreenSpaceVelocity(worldPosition);
//    screenSpaceVelocity *= min(1., edgef);
    gl_FragColor = vec4(10. * length(screenSpaceVelocity), 0., 0., 1.);
    #endif

}
