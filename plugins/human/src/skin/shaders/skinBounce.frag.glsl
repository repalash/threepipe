// Light that goes from skin to skin: each texel looks at some others, another few in each frame, and keeps the average.
// rgb: the light that leaves those that face it, by how much of its view they fill, a: how much that is.
uniform highp sampler2D places;
uniform highp sampler2D surfaces;
uniform highp sampler2D before;
uniform sampler2D light; // SkinLightPass: at three blurs. Before the skin gives it its colour a second time
uniform sampler2D colorMap;
uniform highp sampler2D coords; // where the skin is in the colour map: that can have other UVs than the light
uniform vec3 color;
uniform mat3 mapTransform; // of the colour map
uniform float frame;
uniform bool hasMap;
uint seed;
float random() { // pcg, Jarzynski and Olano, JCGT 2020
    seed = seed * 747796405u + 2891336453u;
    uint w = ((seed >> ((seed >> 28u) + 4u)) ^ seed) * 277803737u;
    return float((w >> 22u) ^ w) / 4294967296.;
}
void main() {
    ivec2 at = ivec2(gl_FragCoord.xy), size = textureSize(places, 0);
    vec4 p = texelFetch(places, at, 0);
    if (p.a < 0.5) { gl_FragColor = vec4(0.); return; }
    vec4 n = texelFetch(surfaces, at, 0), sum = vec4(0.);
    seed = uint(at.x + at.y * size.x) * 1973u + uint(frame) * 9277u;
    for (int i = 0; i < SKIN_PICKS; i++) {
        // one in each cell of a grid over the UVs
        vec2 uv = (vec2(i % SKIN_GRID, i / SKIN_GRID) + vec2(random(), random())) / float(SKIN_GRID);
        ivec2 other = ivec2(uv * vec2(size));
        vec4 q = texelFetch(places, other, 0);
        if (q.a < 0.5) continue;
        vec4 m = texelFetch(surfaces, other, 0);
        vec3 d = q.xyz - p.xyz;
        float r2 = dot(d, d);
        d *= inversesqrt(max(r2, 1e-12));
        float w = max(dot(n.xyz, d), 0.) * max(-dot(m.xyz, d), 0.) * m.w / (3.14159 * (r2 + m.w));
        if (w <= 0.) continue;
        // the light where it was blurred the most, and what the skin there gives back of it
        vec4 l = texture2D(light, vec2(0.5, 2. / 3.) + uv * vec2(0.5, 1. / 3.));
        vec3 c = hasMap ? color * textureLod(colorMap, (mapTransform * vec3(texelFetch(coords, other, 0).xy, 1.)).xy, 5.).rgb : color;
        sum += w * vec4(l.rgb / max(l.a, 1e-3) * step(0.01, l.a) * sqrt(c), 1.);
    }
    sum *= float(size.x * size.y) / float(SKIN_PICKS);
    vec4 old = texelFetch(before, at, 0);
    gl_FragColor = mix(old, min(sum, vec4(1e3)), 1. / (frame + 1.));
}
