uniform highp sampler2DShadow areaShadowMap; // the depth from points on the lights, a tile for each
uniform highp sampler2D areaShadowViews; // five texels for each view: its matrix, then the tile (offset, size) and the size of a texel at distance 1
uniform vec2 areaShadowRange[AREA_SHADOW_LIGHTS + 1]; // (floats: three.js uploads no arrays of ivec2) first view and number of views of each area light, then of the ambient light
uniform vec2 areaShadowBias; // along the normal, in texels, and in depth

float areaShadowView(const in int k, const in vec3 world, const in vec3 worldNormal) {
    vec4 tile = texelFetch(areaShadowViews, ivec2(4, k), 0);
    mat4 m = mat4(texelFetch(areaShadowViews, ivec2(0, k), 0), texelFetch(areaShadowViews, ivec2(1, k), 0), texelFetch(areaShadowViews, ivec2(2, k), 0), texelFetch(areaShadowViews, ivec2(3, k), 0));
    float w = m[0][3] * world.x + m[1][3] * world.y + m[2][3] * world.z + m[3][3];
    vec4 p = m * vec4(world + worldNormal * areaShadowBias.x * tile.w * w, 1.);
    vec3 q = p.xyz / p.w * 0.5 + 0.5;
    if (any(lessThan(q.xy, vec2(0.))) || any(greaterThan(q.xyz, vec3(1.)))) return 1.;
    float texel = 1. / float(textureSize(areaShadowMap, 0).x);
    vec2 uv = tile.xy + clamp(q.xy * tile.z, vec2(texel), vec2(tile.z - texel));
    float z = q.z - areaShadowBias.y;
    return 0.25 * (texture(areaShadowMap, vec3(uv + texel * vec2(-0.5, -0.5), z)) + texture(areaShadowMap, vec3(uv + texel * vec2(0.5, -0.5), z)) +
        texture(areaShadowMap, vec3(uv + texel * vec2(-0.5, 0.5), z)) + texture(areaShadowMap, vec3(uv + texel * vec2(0.5, 0.5), z)));
}
// view space to world space, the view matrix is a rotation and a translation
vec3 areaShadowWorld(const in vec3 p) { return transpose(mat3(viewMatrix)) * (p - viewMatrix[3].xyz); }

// share of the area light that the point sees
float areaShadow(const in int light, const in vec3 viewPosition, const in vec3 viewNormal) {
    ivec2 range = ivec2(areaShadowRange[light] + 0.5);
    if (range.y < 1) return 1.;
    vec3 p = areaShadowWorld(viewPosition), n = transpose(mat3(viewMatrix)) * viewNormal;
    float v = 0.;
    for (int k = range.x; k < range.x + range.y; k++) v += areaShadowView(k, p, n);
    return v / float(range.y);
}
// share of the ambient light that reaches the point, weighted as a diffuse surface sees it
float areaShadowAmbient(const in vec3 viewPosition, const in vec3 viewNormal) {
    ivec2 range = ivec2(areaShadowRange[AREA_SHADOW_LIGHTS] + 0.5);
    if (range.y < 1) return 1.;
    vec3 p = areaShadowWorld(viewPosition), n = transpose(mat3(viewMatrix)) * viewNormal;
    float v = 0., s = 1e-4;
    for (int k = range.x; k < range.x + range.y; k++) {
        // the direction of a view from its matrix: the third row of a parallel projection points away from its light
        vec3 d = -normalize(vec3(texelFetch(areaShadowViews, ivec2(0, k), 0).z, texelFetch(areaShadowViews, ivec2(1, k), 0).z, texelFetch(areaShadowViews, ivec2(2, k), 0).z));
        float c = dot(n, d);
        if (c <= 0.) continue;
        s += c;
        v += c * areaShadowView(k, p, n);
    }
    return v / s;
}
