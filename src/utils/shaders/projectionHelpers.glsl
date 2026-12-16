#ifndef PROJECTION_HELPERS
#define PROJECTION_HELPERS

// View position at uv with the view z viewZ, for perspective and orthographic projection matrices.
vec3 screenToViewProjection(const in mat4 proj, const in vec2 uv, const in float viewZ) {
    vec2 ndc = 2. * uv - 1.;
    float clipW = proj[2][3] * viewZ + proj[3][3];
    float xe = (ndc.x * clipW - proj[2][0] * viewZ - proj[3][0]) / proj[0][0];
    float ye = (ndc.y * clipW - proj[2][1] * viewZ - proj[3][1]) / proj[1][1];
    return vec3(xe, ye, viewZ);
}

#endif
