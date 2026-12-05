
uniform mat4 inverseViewMatrix;

vec3 getWorldPositionFromViewZ(const in vec2 uv, const in float viewDepth) {
    // perspective and orthographic, as screenToView3 in cameraHelpers.glsl
    vec2 ndc = 2. * uv - 1.;
    float clipW = projection[2][3] * viewDepth + projection[3][3];
    float xe = (ndc.x * clipW - projection[2][0] * viewDepth - projection[3][0]) / projection[0][0];
    float ye = (ndc.y * clipW - projection[2][1] * viewDepth - projection[3][1]) / projection[1][1];
    return (inverseViewMatrix * vec4(xe, ye, viewDepth, 1.)).xyz;
}
