// Adds the new views to the shadows of the frames before. Alpha has 1 added: 0 is a texel without a surface
uniform highp sampler2D before;
uniform vec4 seen; // how much was collected, by light
varying vec3 vPlace;
varying vec3 vSurface;
void main() {
    vec4 old = texelFetch(before, ivec2(gl_FragCoord.xy), 0), sum = vec4(0.), count = vec4(0.);
    areaShadowCollect(vPlace, normalize(vSurface), false, sum, count);
    vec4 have = old.a < 0.5 ? vec4(0.) : seen, all = have + count;
    old.a -= 1.;
    gl_FragColor = mix(vec4(1.), (old * have + sum) / max(all, 1e-3), step(1e-3, all)) + vec4(0., 0., 0., 1.);
}
