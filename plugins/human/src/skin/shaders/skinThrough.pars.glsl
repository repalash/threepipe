uniform vec2 skinThrough; // mm for a unit of the geometry, strength
varying vec2 vSkinThickness;
// Share of the light that comes out on the other side of an ear or the side of the nose, s mm thick: skin, cartilage, skin.
// Red goes three times as far as green and blue. The fit is from "nobody" by Ediz Ege Mercan (MIT, see NOTICE).
vec3 skinTransmit(const in float thickness) {
    float s = max(thickness, 1.5);
    return vec3(0.22, 0.085, 0.060) * exp(-vec3(0.32, 0.95, 1.05) * s) * (1. - smoothstep(5., 7., s));
}
