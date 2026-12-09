
uniform mat4 inverseViewMatrix;

// needs #include <cameraHelpers> before it
vec3 getWorldPositionFromViewZ(const in vec2 uv, const in float viewDepth) {
    return (inverseViewMatrix * vec4(screenToView3(uv, viewDepth), 1.)).xyz;
}
