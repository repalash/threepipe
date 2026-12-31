uniform highp sampler2DShadow areaShadowMap; // the depth from points on the lights, a tile for each
uniform highp sampler2D areaShadowViews; // five texels for each view: its matrix, then the tile (offset, size) and the size of a texel at distance 1
uniform vec2 areaShadowRange[AREA_SHADOW_LIGHTS + 1]; // (floats: three.js uploads no arrays of ivec2) first view and number of views of each area light, then of the ambient light
uniform vec3 areaShadowSubset; // a pixel looks up every nth view of a light, every nth of the ambient light, and the frame
uniform vec2 areaShadowBias; // along the normal, in texels, and in depth

float areaShadowView(const in int k, const in vec3 world, const in vec3 worldNormal) {
    vec4 tile = texelFetch(areaShadowViews, ivec2(4, k), 0);
    mat4 m = mat4(texelFetch(areaShadowViews, ivec2(0, k), 0), texelFetch(areaShadowViews, ivec2(1, k), 0), texelFetch(areaShadowViews, ivec2(2, k), 0), texelFetch(areaShadowViews, ivec2(3, k), 0));
    float w = m[0][3] * world.x + m[1][3] * world.y + m[2][3] * world.z + m[3][3];
    vec4 p = m * vec4(world + worldNormal * areaShadowBias.x * tile.w * w, 1.);
    vec3 q = p.xyz / p.w * 0.5 + 0.5;
    if (p.w <= 0. || any(lessThan(q, vec3(0.))) || any(greaterThan(q.xy, vec2(1.)))) return 1.;
    q.z = min(q.z, 1.); // behind all casters, like a floor that casts no shadow: any caster on the way is in front of it
    float texel = 1. / float(textureSize(areaShadowMap, 0).x);
    vec2 uv = tile.xy + clamp(q.xy * tile.z, vec2(texel), vec2(tile.z - texel));
    float z = q.z - areaShadowBias.y;
    // one sample, which the GPU blends from 2 x 2 tests: the average of the views is what makes the shadow soft
    return textureLod(areaShadowMap, vec3(uv, z), 0.);
}
// view space to world space, the view matrix is a rotation and a translation
vec3 areaShadowWorld(const in vec3 p) { return transpose(mat3(viewMatrix)) * (p - viewMatrix[3].xyz); }

int areaShadowStep(const in float n) {
#ifdef AREA_SHADOW_ALL_VIEWS
    return 1;
#else
    return max(1, int(n + 0.5));
#endif
}
// where a pixel starts, another place in each frame: interleaved gradient noise, Jimenez 2014
int areaShadowFirst(const in int by) {
    return by < 2 ? 0 : int(float(by) * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + 0.61803399 * areaShadowSubset.z)) % by;
}
// share of the area light that the point sees
float areaShadow(const in int light, const in vec3 viewPosition, const in vec3 viewNormal) {
    ivec2 range = ivec2(areaShadowRange[light] + 0.5);
    if (range.y < 1) return 1.;
    vec3 p = areaShadowWorld(viewPosition), n = transpose(mat3(viewMatrix)) * viewNormal;
    float v = 0., s = 0.;
    int by = areaShadowStep(areaShadowSubset.x);
    for (int k = range.x + areaShadowFirst(by); k < range.x + range.y; k += by) {
        v += areaShadowView(k, p, n);
        s++;
    }
    return s > 0. ? v / s : 1.;
}
// share of the ambient light that reaches the point, weighted as a diffuse surface sees it
float areaShadowAmbient(const in vec3 viewPosition, const in vec3 viewNormal) {
    ivec2 range = ivec2(areaShadowRange[AREA_SHADOW_LIGHTS] + 0.5);
    if (range.y < 1) return 1.;
    vec3 p = areaShadowWorld(viewPosition), n = transpose(mat3(viewMatrix)) * viewNormal;
    float v = 0., s = 0.;
    int by = areaShadowStep(areaShadowSubset.y), first = areaShadowFirst(by);
    // when the surface faces none of the views of this pixel, it takes those of the next one
    for (int other = 0; other < by && s == 0.; other++) for (int k = range.x + (first + other) % by; k < range.x + range.y; k += by) {
        // the direction of a view from its matrix: the third row of a parallel projection points away from its light
        vec3 d = -normalize(vec3(texelFetch(areaShadowViews, ivec2(0, k), 0).z, texelFetch(areaShadowViews, ivec2(1, k), 0).z, texelFetch(areaShadowViews, ivec2(2, k), 0).z));
        float c = dot(n, d);
        if (c <= 0.) continue;
        s += c;
        v += c * areaShadowView(k, p, n);
    }
    return s > 0. ? v / s : 1.;
}

#if NUM_RECT_AREA_LIGHTS > 0
// whether some part of the light is in front of the surface: if not, it gives no light, and its shadow need not be looked up
// `bumped`: the normal with the normal map, which can face a light that the surface does not
bool areaLightInFront(const in RectAreaLight light, const in vec3 position, const in vec3 normal, const in vec3 bumped) {
#ifdef AREA_SHADOW_ALL_SIDES // light also comes through from behind, as in hair
    return true;
#else
    vec3 d = light.position - position;
    return max(dot(d, normal) + abs(dot(light.halfWidth, normal)) + abs(dot(light.halfHeight, normal)),
        dot(d, bumped) + abs(dot(light.halfWidth, bumped)) + abs(dot(light.halfHeight, bumped))) > 0.;
#endif
}
#endif
