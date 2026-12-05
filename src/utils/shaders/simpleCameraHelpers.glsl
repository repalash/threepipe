#ifndef SIMPLE_CAMERA_HELPERS
#define SIMPLE_CAMERA_HELPERS
#ifndef USE_TRANSMISSION
uniform mat4 projectionMatrix;
#endif
vec3 viewToScreen(const in vec3 pos) {
    vec4 projected = projectionMatrix * vec4(pos, 1.0);
    return vec3(0.5 + 0.5 * projected.xy / projected.w, projected.w);
}
vec3 screenToView(const in vec2 uv, const in float viewZ) {
    // perspective and orthographic, as screenToView3 in cameraHelpers.glsl
    vec2 ndc = 2. * uv - 1.;
    float clipW = projectionMatrix[2][3] * viewZ + projectionMatrix[3][3];
    float xe = (ndc.x * clipW - projectionMatrix[2][0] * viewZ - projectionMatrix[3][0]) / projectionMatrix[0][0];
    float ye = (ndc.y * clipW - projectionMatrix[2][1] * viewZ - projectionMatrix[3][1]) / projectionMatrix[1][1];
    return vec3(xe, ye, viewZ);
}
#endif
