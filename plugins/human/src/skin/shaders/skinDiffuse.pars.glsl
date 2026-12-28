uniform sampler2D skinLightMap; // the light at three blurs: the first in the lower 2/3, the others half as wide above it
uniform vec4 skinUvTransform; // scale, offset
uniform vec3 skinWeights[4]; // of the light that is not blurred and of the three blurs, for red, green and blue
uniform float skinActive;
#ifdef SKIN_DETAIL_MAP
uniform sampler2D skinDetailMap;
#endif
uniform vec2 skinMapTexel;
varying vec2 vSkinUv;

vec4 skinBlurred(const in vec4 rect) {
    vec2 uv = skinUvTransform.zw + vSkinUv * skinUvTransform.xy;
    return texture2D(skinLightMap, clamp(rect.xy + uv * rect.zw, rect.xy + 0.5 * skinMapTexel, rect.xy + rect.zw - 0.5 * skinMapTexel));
}
