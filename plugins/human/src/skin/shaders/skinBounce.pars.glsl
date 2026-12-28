uniform sampler2D skinBounce;
uniform float skinBounces;
// light that comes from the skin around, for a white surface. `ambient`: share of the ambient light that gets here, below 0 when that is not known.
// What it does not get through is filled with skin
vec3 skinBounced(const in vec2 place, const in float ambient) {
    if (skinBounces <= 0.) return vec3(0.);
    vec4 b = texture2D(skinBounce, place);
    return skinBounces * (ambient < 0. ? min(b.a, 1.) : 1. - ambient) * b.rgb / max(b.a, 1e-3);
}
