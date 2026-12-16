import {ShaderChunk} from 'threepipe'

// three.js textureCubeUV, for the cinematic style's prefiltered probe
const cubeUV = ShaderChunk.cube_uv_reflection_fragment.replace('#ifdef ENVMAP_TYPE_CUBE_UV', '#if 1')

/**
 * Volumetric path tracing of the volume ({@link VolumeMaterial.lightModel} `pathtrace`), a port of volren
 * (github.com/nihofm/volren, MIT License, Copyright (c) 2020 Nikolai Hofmann), shader/common.glsl and
 * shader/pathtracer_brick_tf.glsl: the random numbers (tea, a linear congruential generator), the Henyey-Greenstein
 * phase function and its sampling, delta tracking and ratio tracking with Russian roulette over a grid of majorants
 * (volren's DDA over bricks, here one level of the volume's blocks), next event estimation to the environment with
 * multiple importance sampling, and the path loop with Russian roulette.
 *
 * These parts differ from volren, all for correctness:
 * - the environment's importance sampling follows PBRT v3 (InfiniteAreaLight): the importance map is weighted by
 *   sin(theta) and the pdf of a direction is the map's density over 2 pi^2 sin(theta); volren leaves the Jacobian of
 *   the equirectangular map out. The density is the product of the probabilities of the warp's choices, so it is
 *   the density of the samples exactly;
 * - the walk over the blocks keeps the block's index (Amanatides and Woo), where volren finds the block from the
 *   position and steps half a voxel past its side;
 * - the transmittance is ratio tracking as Novak et al. 2014;
 * - a block's majorant is the transfer function's largest optical depth over the block's value range
 *   ({@link EmptySpaceMap}), where volren looks the transfer function up at the largest density, which holds only when
 *   the opacity grows with the value.
 *
 * Units: positions and directions in object space (the box), distances along a normalized object direction; the
 * optical depth per object unit is the material's (opacity per opacity unit distance, its density) times the opacity
 * units per object unit along the direction. The camera ray that leaves the volume without a collision is transparent
 * (the scene's background shows); light from the environment reaches the volume through its next event estimation and
 * the paths that leave it.
 */
export const pathtraceGLSL = /* glsl */`
#ifdef VOL_PATHTRACE
uniform highp sampler3D uMajorantMap; // per block: the largest optical depth per opacity unit, before the density
uniform float uMajorantReady;
uniform float uGlobalMajorant;        // the same over the whole transfer function, while the map is built
uniform sampler2D uPtEnv;             // the environment, equirectangular (three.js equirectUv)
uniform sampler2D uPtImportance;      // its luminance times sin(theta), square, power of two, with mips
uniform int uPtImpBaseMip;            // the 1 x 1 mip
uniform float uPtImpSize;
uniform float uPtEnvStrength;
uniform float uPtEnvReady;
uniform int uPtBounces;
uniform float uPtAlbedo;
uniform mat3 uObjectToWorld;          // directions
uniform mat3 uWorldToObject;
uniform vec2 uPtResolution;
uniform float uPtSeed;

#define PT_PI 3.14159265358979323846
#define PT_INV_4PI (1.0 / (4.0 * PT_PI))
// a safety bound on the steps of one walk (tentative collisions and block crossings): a dense transfer function makes
// thousands of null collisions in blocks that hold a little bone (a lower bound ends such rays early, as misses; much
// higher stalls the GPU there: tighter majorants, a hierarchy over the blocks as volren walks its bricks, are the fix)
#define PT_MAX_STEPS 4096

float ptSqr(float x) { return x * x; }
float ptLuma(vec3 c) { return dot(c, vec3(0.212671, 0.715160, 0.072169)); }
float ptPowerHeuristic(float a, float b) { return ptSqr(a) / (ptSqr(a) + ptSqr(b)); }

// a tangent frame around N, v from it to object space
vec3 ptAlign(vec3 N, vec3 v) {
    vec3 T = abs(N.x) > abs(N.y) ? vec3(-N.z, 0.0, N.x) / sqrt(N.x * N.x + N.z * N.z) : vec3(0.0, N.z, -N.y) / sqrt(N.y * N.y + N.z * N.z);
    vec3 B = cross(N, T);
    return normalize(v.x * T + v.y * B + v.z * N);
}

// tiny encryption algorithm: a seed per pixel and sample
uint ptTea(uint val0, uint val1, uint N) {
    uint v0 = val0, v1 = val1, s0 = 0u;
    for (uint n = 0u; n < N; ++n) {
        s0 += 0x9e3779b9u;
        v0 += ((v1 << 4) + 0xA341316Cu) ^ (v1 + s0) ^ ((v1 >> 5) + 0xC8013EA4u);
        v1 += ((v0 << 4) + 0xAD90777Du) ^ (v0 + s0) ^ ((v0 >> 5) + 0x7E95761Eu);
    }
    return v0;
}

// a sample in [0, 1) from a linear congruential generator
float ptRng(inout uint previous) {
    previous = previous * 1664525u + 1013904223u;
    return float(previous & 0x00FFFFFFu) / float(0x01000000u);
}
vec2 ptRng2(inout uint s) { return vec2(ptRng(s), ptRng(s)); }

// volren's Henyey-Greenstein: cos_t is the cosine with the reversed incoming direction
float ptPhaseHG(float cosT, float g) {
    float denom = 1.0 + ptSqr(g) + 2.0 * g * cosT;
    return PT_INV_4PI * (1.0 - ptSqr(g)) / (denom * sqrt(denom));
}
vec3 ptSamplePhaseHG(vec3 dir, float g, vec2 u) {
    float cosT = abs(g) < 1e-4 ? 1.0 - 2.0 * u.x : (1.0 + ptSqr(g) - ptSqr((1.0 - ptSqr(g)) / (1.0 - g + 2.0 * g * u.x))) / (2.0 * g);
    float sinT = sqrt(max(0.0, 1.0 - ptSqr(cosT)));
    float phi = 2.0 * PT_PI * u.y;
    return ptAlign(dir, vec3(sinT * cos(phi), sinT * sin(phi), cosT));
}

// the environment: world directions, turned as three.js turns environment maps (uEnvRotation)
vec2 ptEquirectUv(vec3 d) {
    return vec2(atan(d.z, d.x) * (0.5 / PT_PI) + 0.5, asin(clamp(d.y, -1.0, 1.0)) / PT_PI + 0.5);
}
vec3 ptLookupEnvironment(vec3 wWorld) {
    return uPtEnvStrength * texture(uPtEnv, ptEquirectUv(normalize(uEnvRotation * wWorld))).rgb;
}
// a direction's pdf from the density over the map's square (PBRT v3): over 2 pi^2 sin(theta)
float ptMapPdfToDirection(float mapPdf, float lat) {
    float sinT = cos(lat);
    return sinT > 1e-6 ? mapPdf / (2.0 * PT_PI * PT_PI * sinT) : 0.0;
}
// the four children of a texel and the probability of the left column (the warp picks the column by the columns'
// sums, then the row in it)
float ptWarpChoice(ivec2 base, int mip, out float w0, out float w1, out float w2, out float w3) {
    w0 = texelFetch(uPtImportance, base + ivec2(0, 0), mip).r;
    w1 = texelFetch(uPtImportance, base + ivec2(1, 0), mip).r;
    w2 = texelFetch(uPtImportance, base + ivec2(0, 1), mip).r;
    w3 = texelFetch(uPtImportance, base + ivec2(1, 1), mip).r;
    float q0 = w0 + w2, q1 = w1 + w3;
    return q0 / max(1e-30, q0 + q1);
}
// volren's warp of a sample over the mips of an importance map: the texel and the uv in the map, and the product of
// the probabilities of the warp's choices
vec2 ptWarp(sampler2D imp, vec2 r, out float prob) {
    ivec2 pos = ivec2(0);
    vec2 p = r;
    prob = 1.0;
    for (int mip = 16; mip >= 0; mip--) {
        if (mip >= uPtImpBaseMip) continue;
        pos *= 2;
        float w0 = texelFetch(imp, pos + ivec2(0, 0), mip).r;
        float w1 = texelFetch(imp, pos + ivec2(1, 0), mip).r;
        float w2 = texelFetch(imp, pos + ivec2(0, 1), mip).r;
        float w3 = texelFetch(imp, pos + ivec2(1, 1), mip).r;
        float d = (w0 + w2) / max(1e-30, w0 + w1 + w2 + w3);
        float e;
        if (p.x < d) { p.x = p.x / d; prob *= d; e = w0 / max(1e-30, w0 + w2); }
        else { pos.x += 1; p.x = (p.x - d) / (1.0 - d); prob *= 1.0 - d; e = w1 / max(1e-30, w1 + w3); }
        if (p.y < e) { p.y = p.y / e; prob *= e; }
        else { pos.y += 1; p.y = (p.y - e) / (1.0 - e); prob *= 1.0 - e; }
    }
    return (vec2(pos) + clamp(p, 0.0, 1.0)) / uPtImpSize;
}
// the world direction of a uv of the equirectangular environment, turned back by its rotation
vec3 ptEquirectDirection(vec2 uv) {
    float lat = (uv.y - 0.5) * PT_PI, phi = (uv.x - 0.5) * 2.0 * PT_PI;
    return transpose(uEnvRotation) * vec3(cos(phi) * cos(lat), sin(lat), sin(phi) * cos(lat));
}
// a direction of the environment by its luminance; returns the radiance and the pdf of the direction. The pdf is the
// product of the probabilities of the warp's choices (times the texels of level 0, uniform in the last texel), so it is
// the density of the samples exactly, whatever the rounding of the map
vec4 ptSampleEnvironment(vec2 r, out vec3 wWorld) {
    float prob;
    vec2 uv = ptWarp(uPtImportance, r, prob);
    wWorld = ptEquirectDirection(uv);
    vec3 Le = uPtEnvStrength * texture(uPtEnv, uv).rgb;
    return vec4(Le, ptMapPdfToDirection(prob * uPtImpSize * uPtImpSize, (uv.y - 0.5) * PT_PI));
}
// the pdf of ptSampleEnvironment for a direction: the same choices, down to its texel
float ptPdfEnvironment(vec3 wWorld) {
    vec2 uv = ptEquirectUv(normalize(uEnvRotation * wWorld));
    ivec2 target = clamp(ivec2(floor(uv * uPtImpSize)), ivec2(0), ivec2(int(uPtImpSize) - 1));
    float prob = 1.0;
    for (int mip = 16; mip >= 0; mip--) {
        if (mip >= uPtImpBaseMip) continue;
        ivec2 c = target >> mip;
        ivec2 base = (c >> 1) << 1;
        float w0, w1, w2, w3;
        float d = ptWarpChoice(base, mip, w0, w1, w2, w3);
        bool right = (c.x & 1) == 1, up = (c.y & 1) == 1;
        float e = right ? w1 / max(1e-30, w1 + w3) : w0 / max(1e-30, w0 + w2);
        prob *= (right ? 1.0 - d : d) * (up ? 1.0 - e : e);
    }
    return ptMapPdfToDirection(prob * uPtImpSize * uPtImpSize, (uv.y - 0.5) * PT_PI);
}

// the segment of a ray (object space) inside the cropped box, in object units along it
vec2 ptBox(vec3 pos, vec3 dir) {
    vec2 b = volIntersectBox(volObjectToTex(pos), volObjectDirToTex(dir), max(vec3(0.0), uCropMin), min(vec3(1.0), uCropMax));
    return vec2(max(b.x, 0.0), b.y);
}

// optical depth per opacity unit (with the density) and the albedo at a texture coordinate
vec4 ptMedium(vec3 q) {
    vec4 c = volClassify(volValue(q), q);
    return vec4(c.rgb * uPtAlbedo, -uDensity * log(max(1.0 - c.a, 1e-6)));
}

// the walk of a ray over the blocks of the majorant map (Amanatides and Woo 1987, "A fast voxel traversal algorithm"):
// the block's index is kept and stepped across the side the ray leaves by, so every step moves on and every segment
// takes the majorant of the block it lies in. Found again from the position, a block can stall a ray that runs nearly
// along its side (the position moves less than its float precision), and volren's half voxel past the side takes the
// next block's segment with this block's majorant.
struct PtWalk {
    vec3 tp, td;    // the ray in texture coordinates (per object unit along it)
    vec3 blk;       // the block
    vec3 sides;     // the distances along the ray to the block's sides it leaves by (1e30: none)
    bool blocks;    // false: one majorant for the whole box
    float units;    // opacity units per object unit along the ray
};
#ifdef VOL_SKIP
// the distances to the sides of a block the ray leaves by; the sides at the edge of the grid are open (the edge blocks
// reach past the box, as volBlocksExit)
vec3 ptBlockSides(PtWalk w) {
    bvec3 up = greaterThanEqual(w.td, vec3(0.0));
    vec3 side = w.blk + vec3(up);
    bvec3 open = bvec3(up.x ? side.x >= uBlockGrid.x : side.x <= 0.0, up.y ? side.y >= uBlockGrid.y : side.y <= 0.0, up.z ? side.z >= uBlockGrid.z : side.z <= 0.0);
    bvec3 none = bvec3(open.x || w.td.x == 0.0, open.y || w.td.y == 0.0, open.z || w.td.z == 0.0);
    vec3 k = ((side * uBlockSize + 0.5) / uVolumeSize - w.tp) / mix(w.td, vec3(1.0), none);
    return mix(k, vec3(1e30), none);
}
#endif
PtWalk ptWalkStart(vec3 pos, vec3 dir, float t) {
    PtWalk w;
    w.tp = volObjectToTex(pos);
    w.td = volObjectDirToTex(dir);
    w.units = volPhysicalLength(w.td) / max(uOpacityUnit, 1e-12);
    w.blocks = false;
    w.blk = vec3(0.0);
    w.sides = vec3(1e30);
    #ifdef VOL_SKIP
    if (uMajorantReady > 0.5) {
        w.blocks = true;
        w.blk = volBlockOf(w.tp + w.td * t);
        w.sides = ptBlockSides(w);
    }
    #endif
    return w;
}
// the majorant (optical depth per object unit along the ray) of the walk's block
float ptWalkMajorant(PtWalk w) {
    #ifdef VOL_SKIP
    if (w.blocks) return uDensity * texelFetch(uMajorantMap, ivec3(w.blk), 0).r * w.units;
    #endif
    return uDensity * uGlobalMajorant * w.units;
}
// into the next block, across the side the ray leaves by
void ptWalkStep(inout PtWalk w) {
    #ifdef VOL_SKIP
    vec3 s = vec3(greaterThanEqual(w.td, vec3(0.0))) * 2.0 - 1.0;
    if (w.sides.x <= w.sides.y && w.sides.x <= w.sides.z) w.blk.x += s.x;
    else if (w.sides.y <= w.sides.z) w.blk.y += s.y;
    else w.blk.z += s.z;
    w.sides = ptBlockSides(w);
    #endif
}

// volren sample_volumeDDA: the distance to the first real collision (delta tracking against the block majorants)
// and the albedo there
bool ptSampleVolume(vec3 pos, vec3 dir, float tMax, out float t, out vec3 albedo, inout uint seed) {
    albedo = vec3(0.0);
    vec2 nf = ptBox(pos, dir);
    nf.y = min(nf.y, tMax);
    t = nf.x;
    if (nf.x >= nf.y) return false;
    PtWalk w = ptWalkStart(pos, dir, t);
    float tau = -log(1.0 - ptRng(seed));
    for (int i = 0; i < PT_MAX_STEPS; i++) {
        float tExit = min(w.sides.x, min(w.sides.y, w.sides.z));
        float majorant = ptWalkMajorant(w);
        float dt = max(min(tExit, nf.y) - t, 0.0);
        if (majorant * dt < tau) {
            // no collision in this block
            tau -= majorant * dt;
            if (tExit >= nf.y) return false;
            t = max(t, tExit);
            ptWalkStep(w);
            continue;
        }
        t += tau / majorant;
        vec4 m = ptMedium(w.tp + w.td * t);
        if (ptRng(seed) * majorant < m.a * w.units) {
            albedo = m.rgb;
            return true;
        }
        tau = -log(1.0 - ptRng(seed));
    }
    return false;
}

// volren transmittanceDDA: ratio tracking against the block majorants (Novak et al. 2014: the transmittance times one
// minus the ratio of the medium to the majorant at each tentative collision), with Russian roulette
float ptTransmittance(vec3 pos, vec3 dir, inout uint seed) {
    vec2 nf = ptBox(pos, dir);
    if (nf.x >= nf.y) return 1.0;
    float t = nf.x, Tr = 1.0, tau = -log(1.0 - ptRng(seed));
    PtWalk w = ptWalkStart(pos, dir, t);
    for (int i = 0; i < PT_MAX_STEPS; i++) {
        float tExit = min(w.sides.x, min(w.sides.y, w.sides.z));
        float majorant = ptWalkMajorant(w);
        float dt = max(min(tExit, nf.y) - t, 0.0);
        if (majorant * dt < tau) {
            tau -= majorant * dt;
            if (tExit >= nf.y) break;
            t = max(t, tExit);
            ptWalkStep(w);
            continue;
        }
        t += tau / majorant;
        Tr *= max(0.0, 1.0 - ptMedium(w.tp + w.td * t).a * w.units / majorant);
        if (Tr < 0.1) {
            float prob = 1.0 - Tr;
            if (ptRng(seed) < prob) return 0.0;
            Tr /= 1.0 - prob;
        }
        tau = -log(1.0 - ptRng(seed));
    }
    return Tr;
}

// the scattering at a collision. Exposure Render (Kroes et al. 2012) picks a surface BRDF or the phase function at
// random, the surface with the probability of the hybrid model; here that probability is the real-time hybrid's
// (1 - exp(-gradientFactor |gradient per voxel|), all surface for surface shading, none for volume shading) and the
// surface is the real-time surface shading (Lambert and the GGX of volSpecularGGX), so that the path tracer is the
// ground truth of the same material
vec3 volSpecularGGX(vec3 l, vec3 v, vec3 n, vec3 f0, float roughness);
struct PtScatter {
    bool surface;
    vec3 n;         // the surface's normal, object space, on the side the path comes from
    vec3 albedo;
};
PtScatter ptScatterAt(vec3 q, vec3 dir, vec3 albedo, inout uint seed) {
    PtScatter s;
    s.albedo = albedo;
    s.surface = false;
    s.n = -dir;
    #if VOL_LIGHTING == 1 || VOL_LIGHTING == 3
    vec3 g = volGradient(q); // per texture unit
    if (dot(g, g) > 0.0) {
        #if VOL_LIGHTING == 1
        float w = 1.0;
        #else
        float w = 1.0 - exp(-uGradientFactor * length(g / uVolumeSize));
        #endif
        if (ptRng(seed) < w) {
            s.surface = true;
            s.n = normalize(volGradientToObject(g));
            if (dot(s.n, dir) > 0.0) s.n = -s.n;
        }
    }
    #endif
    return s;
}
// GGX: the density of a half vector over the solid angle, as volSpecularGGX's D
float ptGGXAlpha() { return ptSqr(max(uRoughness, 0.03)); }
float ptGGXD(float nh) {
    float a2 = ptSqr(ptGGXAlpha());
    return a2 / (PT_PI * ptSqr(nh * nh * (a2 - 1.0) + 1.0));
}
// f times the cosine (surface) or the phase function (volume), with the albedo, for light arriving from wi and leaving
// toward wo; and the pdf of ptSampleScatter for wi
vec3 ptEvalScatter(PtScatter s, vec3 wo, vec3 wi, out float pdf) {
    if (!s.surface) {
        float p = ptPhaseHG(dot(wo, wi), uAnisotropy);
        pdf = p;
        return s.albedo * p;
    }
    float nl = dot(s.n, wi), nv = dot(s.n, wo);
    if (nl <= 0.0 || nv <= 0.0) { pdf = 0.0; return vec3(0.0); }
    vec3 h = normalize(wi + wo);
    float nh = max(dot(s.n, h), 0.0);
    // half Lambert (cosine), half GGX (its half vector, reflected: the Jacobian 1 / (4 wo.h))
    pdf = 0.5 * nl / PT_PI + 0.5 * ptGGXD(nh) * nh / (4.0 * max(dot(wo, h), 1e-6));
    return (s.albedo / PT_PI + volSpecularGGX(wi, wo, s.n, vec3(0.04 * uSpecular), uRoughness)) * nl;
}
vec3 ptSampleScatter(PtScatter s, vec3 dir, inout uint seed) {
    vec2 u = ptRng2(seed);
    if (!s.surface) return ptSamplePhaseHG(dir, uAnisotropy, u);
    if (ptRng(seed) < 0.5) {
        // cosine weighted around the normal
        float r = sqrt(u.x), phi = 2.0 * PT_PI * u.y;
        return ptAlign(s.n, vec3(r * cos(phi), r * sin(phi), sqrt(max(0.0, 1.0 - u.x))));
    }
    // a GGX half vector (Walter et al. 2007), the view reflected on it
    float a2 = ptSqr(ptGGXAlpha());
    float cosT = sqrt((1.0 - u.x) / (1.0 + (a2 - 1.0) * u.x));
    float sinT = sqrt(max(0.0, 1.0 - cosT * cosT)), phi = 2.0 * PT_PI * u.y;
    vec3 h = ptAlign(s.n, vec3(sinT * cos(phi), sinT * sin(phi), cosT));
    return reflect(dir, h);
}

// the light of the scene's lights at a collision (three.js light uniforms, in view space), with the transmittance
// toward each; delta lights, so no multiple importance sampling
vec3 ptSceneLights(PtScatter s, vec3 pos, vec3 wo, inout uint seed) {
    vec3 L = vec3(0.0);
    #if NUM_DIR_LIGHTS > 0 || NUM_POINT_LIGHTS > 0 || NUM_SPOT_LIGHTS > 0
    vec3 posView = (modelViewMatrix * vec4(pos, 1.0)).xyz;
    IncidentLight light;
    float pdf;
    #endif
    #if NUM_DIR_LIGHTS > 0
    for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
        getDirectionalLightInfo(directionalLights[i], light);
        if (!light.visible) continue;
        vec3 wi = normalize(uWorldToObject * inverseTransformDirection(light.direction, viewMatrix));
        vec3 f = ptEvalScatter(s, wo, wi, pdf);
        if (any(greaterThan(f, vec3(0.0)))) L += f * light.color * ptTransmittance(pos, wi, seed);
    }
    #endif
    #if NUM_POINT_LIGHTS > 0
    for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
        getPointLightInfo(pointLights[i], posView, light);
        if (!light.visible) continue;
        vec3 wi = normalize(uWorldToObject * inverseTransformDirection(light.direction, viewMatrix));
        vec3 f = ptEvalScatter(s, wo, wi, pdf);
        if (any(greaterThan(f, vec3(0.0)))) L += f * light.color * ptTransmittance(pos, wi, seed);
    }
    #endif
    #if NUM_SPOT_LIGHTS > 0
    for (int i = 0; i < NUM_SPOT_LIGHTS; i++) {
        getSpotLightInfo(spotLights[i], posView, light);
        if (!light.visible) continue;
        vec3 wi = normalize(uWorldToObject * inverseTransformDirection(light.direction, viewMatrix));
        vec3 f = ptEvalScatter(s, wo, wi, pdf);
        if (any(greaterThan(f, vec3(0.0)))) L += f * light.color * ptTransmittance(pos, wi, seed);
    }
    #endif
    return L;
}

// volren trace_path, with the scattering of ptScatterAt and the scene's lights; the camera ray is limited to tMax
// (clip planes, opaque meshes). Alpha 0: the camera ray left the volume without a collision
vec4 volPathTrace(vec3 pos, vec3 dir, float tMax) {
    uint seed = ptTea(uint(uPtSeed) * uint(gl_FragCoord.y * uPtResolution.x + gl_FragCoord.x) + 1u, uint(frameCount), 32u);
    vec3 L = vec3(0.0), throughput = vec3(1.0);
    bool freePath = true;
    int nPaths = 0;
    float t, fP = 0.0;
    for (int b = 0; b < 1024; b++) {
        vec3 albedo;
        if (!ptSampleVolume(pos, dir, b == 0 ? tMax : 1e20, t, albedo, seed)) break;
        pos += t * dir;
        vec3 wo = -dir;
        PtScatter sc = ptScatterAt(volObjectToTex(pos), dir, albedo, seed);
        // the scene's lights and the environment, by next event estimation
        L += throughput * ptSceneLights(sc, pos, wo, seed);
        if (uPtEnvReady > 0.5) {
            vec3 wiWorld;
            vec4 LePdf = ptSampleEnvironment(ptRng2(seed), wiWorld);
            if (LePdf.w > 0.0) {
                vec3 wi = normalize(uWorldToObject * wiWorld);
                float pdfS;
                vec3 f = ptEvalScatter(sc, wo, wi, pdfS);
                if (any(greaterThan(f, vec3(0.0)))) {
                    float mis = ptPowerHeuristic(LePdf.w, pdfS);
                    L += throughput * mis * f * ptTransmittance(pos, wi, seed) * LePdf.rgb / LePdf.w;
                }
            }
        }
        if (++nPaths >= uPtBounces) { freePath = false; break; }
        // the next direction: the throughput takes f over its pdf
        vec3 wi = ptSampleScatter(sc, dir, seed);
        float pdfS;
        vec3 f = ptEvalScatter(sc, wo, wi, pdfS);
        if (pdfS <= 0.0 || all(equal(f, vec3(0.0)))) { freePath = false; break; }
        throughput *= f / pdfS;
        fP = pdfS;
        dir = wi;
        float rr = ptLuma(throughput);
        if (rr < 0.1) {
            float prob = 1.0 - rr;
            if (ptRng(seed) < prob) { freePath = false; break; }
            throughput /= 1.0 - prob;
        }
    }
    if (nPaths == 0) return vec4(0.0);
    if (freePath && uPtEnvReady > 0.5) {
        vec3 dWorld = normalize(uObjectToWorld * dir);
        float mis = ptPowerHeuristic(fP, ptPdfEnvironment(dWorld));
        L += throughput * mis * ptLookupEnvironment(dWorld);
    }
    return vec4(L, 1.0);
}

#ifdef VOL_PT_CINEMATIC
// Cinematic style: the method of Siemens Healthineers' Cinematic Rendering as K. Engel's patents describe it
// (US 10,068,368 B2, US 9,905,042 B2): one unbranched path per sample, its colour multiplied by the transfer function's
// at each scatter; a surface (reflective) scatter with the hybrid's probability, else a transmissive one by the phase
// function; with the probability shadowStrength the direction is turned toward one of the intense light sources (of
// the probe, and the scene's directional lights); absorbed after pathBounces scatters; and on leaving the volume the
// light of the probe chosen by the path's history: the probe itself after a turn toward an intense source, the probe
// prefiltered by the surface's GGX lobe (three.js PMREM, roughness) when it was only reflected, the diffuse probe
// (irradiance, from the spherical harmonics) once it scattered in the tissue.
uniform sampler2D uPtIntense;       // the importance pyramid of the probe's intense sources (PathEnvironment)
uniform sampler2D uPtPrefiltered;   // the probe prefiltered by PMREMGenerator, cube UV
uniform float uPtShadowStrength;
#ifndef CUBEUV_MAX_MIP
#define CUBEUV_TEXEL_WIDTH 0.0
#define CUBEUV_TEXEL_HEIGHT 0.0
#define CUBEUV_MAX_MIP 0.0
#endif
${cubeUV}
vec3 ptProbeReflected(vec3 wWorld) {
    return uPtEnvStrength * textureCubeUV(uPtPrefiltered, normalize(uEnvRotation * wWorld), uRoughness).rgb;
}
vec3 ptProbeDiffuse(vec3 wWorld) {
    return shGetIrradianceAt(normalize(uEnvRotation * wWorld), uEnvSH) * RECIPROCAL_PI;
}
// a direction toward an intense source, picked by its intensity (the probe's intense texels by their light,
// directional lights by their colour); the light it brings when the path leaves toward it (0: read the probe)
bool ptPickIntense(inout uint seed, out vec3 wi, out vec3 Ls) {
    float wEnv = uPtEnvReady > 0.5 ? texelFetch(uPtIntense, ivec2(0), uPtImpBaseMip).r * 2.0 * PT_PI * PT_PI * uPtEnvStrength : 0.0;
    float total = wEnv;
    #if NUM_DIR_LIGHTS > 0
    IncidentLight light;
    for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
        getDirectionalLightInfo(directionalLights[i], light);
        if (light.visible) total += ptLuma(light.color);
    }
    #endif
    if (total <= 0.0) return false;
    float u = ptRng(seed) * total;
    Ls = vec3(0.0);
    if (u < wEnv) {
        float prob;
        vec2 uv = ptWarp(uPtIntense, ptRng2(seed), prob);
        wi = normalize(uWorldToObject * ptEquirectDirection(uv));
        return true;
    }
    u -= wEnv;
    #if NUM_DIR_LIGHTS > 0
    for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
        getDirectionalLightInfo(directionalLights[i], light);
        if (!light.visible) continue;
        float w = ptLuma(light.color);
        if (u < w) {
            wi = normalize(uWorldToObject * inverseTransformDirection(light.direction, viewMatrix));
            Ls = light.color;
            return true;
        }
        u -= w;
    }
    #endif
    return false;
}
vec4 volPathTraceCinematic(vec3 pos, vec3 dir, float tMax) {
    uint seed = ptTea(uint(uPtSeed) * uint(gl_FragCoord.y * uPtResolution.x + gl_FragCoord.x) + 1u, uint(frameCount), 32u);
    vec3 color = vec3(1.0);
    int history = 0;            // 0 not scattered, 1 only reflected, 2 scattered in the tissue
    bool toIntense = false;
    vec3 intenseL = vec3(0.0);
    float t;
    for (int n = 0; n < 1024; n++) {
        vec3 albedo;
        if (!ptSampleVolume(pos, dir, n == 0 ? tMax : 1e20, t, albedo, seed)) {
            if (n == 0) return vec4(0.0);
            vec3 dWorld = normalize(uObjectToWorld * dir);
            vec3 L = toIntense ? (any(greaterThan(intenseL, vec3(0.0))) ? intenseL : ptLookupEnvironment(dWorld))
                : history == 1 ? ptProbeReflected(dWorld) : ptProbeDiffuse(dWorld);
            return vec4(color * L, 1.0);
        }
        // absorbed after the most scatters
        if (n >= uPtBounces) return vec4(0.0, 0.0, 0.0, 1.0);
        pos += t * dir;
        color *= albedo;
        PtScatter sc = ptScatterAt(volObjectToTex(pos), dir, albedo, seed);
        history = sc.surface ? max(history, 1) : 2;
        toIntense = ptRng(seed) < uPtShadowStrength && ptPickIntense(seed, dir, intenseL);
        if (!toIntense) {
            if (sc.surface) dir = reflect(dir, sc.n); // the mirror direction; the lobe is in the prefiltered probe
            else dir = ptSamplePhaseHG(dir, uAnisotropy, ptRng2(seed));
        }
    }
    return vec4(0.0, 0.0, 0.0, 1.0);
}
#endif
#endif
`
