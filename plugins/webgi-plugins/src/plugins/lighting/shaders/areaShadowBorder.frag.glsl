// Goes on over the borders of the UV islands, for the texture filter
uniform highp sampler2D from;
void main() {
    ivec2 at = ivec2(gl_FragCoord.xy), last = textureSize(from, 0) - 1;
    vec4 c = texelFetch(from, at, 0);
    if (c.a < 0.5) {
        c = vec4(0.);
        float n = 0.;
        for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
            vec4 s = texelFetch(from, clamp(at + ivec2(x, y), ivec2(0), last), 0);
            if (s.a < 0.5) continue;
            float w = 1. / float(x * x + y * y);
            c += w * s;
            n += w;
        }
        c = n > 0. ? c / n : vec4(1., 1., 1., 2.);
    }
    gl_FragColor = c - vec4(0., 0., 0., 1.);
}
