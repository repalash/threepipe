// Helpers of the passes of TransmissionRayDenoiser (spatial ray reuse, temporal, bilateral), after EEVEE's ray denoiser.

// View-space position of a pixel at a view depth, for a perspective or an orthographic projection (w row 0 0 0 1).
vec3 rayUvToView(const in vec2 uv, const in float viewZ, const in mat4 proj) {
    vec2 ndc = 2.0 * uv - 1.0;
    if (proj[3][3] > 0.5) return vec3((ndc.x - proj[3][0]) / proj[0][0], (ndc.y - proj[3][1]) / proj[1][1], viewZ);
    return vec3(-(ndc.x + proj[2][0]) * viewZ / proj[0][0], -(ndc.y + proj[2][1]) * viewZ / proj[1][1], viewZ);
}

// The camera ray through a pixel (view space): its origin and direction
void rayCameraRay(const in vec2 uv, const in mat4 proj, out vec3 origin, out vec3 direction) {
    if (proj[3][3] > 0.5) {
        origin = rayUvToView(uv, 0.0, proj);
        direction = vec3(0.0, 0.0, -1.0);
    } else {
        origin = vec3(0.0);
        direction = normalize(rayUvToView(uv, -1.0, proj));
    }
}

// Interleaved gradient noise (Jimenez 2014) per pixel, moved each frame: in [0, 1)
float rayNoise(const in vec2 pixel, const in float frame, const in float seed) {
    vec2 p = pixel + (frame + seed) * vec2(5.588238, 5.588238 * 1.61803);
    return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

// Van der Corput radical inverse in base 2 of i < 65536
float rayRadicalInverse(const in int i) {
    int b = i;
    float r = 0.0, f = 0.5;
    for (int k = 0; k < 16; k++) {
        if (b == 0) break;
        if ((b & 1) == 1) r += f;
        b >>= 1;
        f *= 0.5;
    }
    return r;
}

// Light in log space, as EEVEE's denoiser averages it in motion: a few bright rays do not dominate the mean (less noise,
// darker than the mean of the light: much darker for a small bright light, EEVEE clamps the light it traces to 10). In a
// still frame the mean of the light itself (rayLog false), so the accumulated frames converge to the lobe's light.
uniform bool rayLog;

vec3 rayLogFromLinear(const in vec3 c) {
    return rayLog ? log2(1.0 + max(c, vec3(0.0))) : max(c, vec3(0.0));
}

vec3 rayLinearFromLog(const in vec3 l) {
    return rayLog ? exp2(l) - 1.0 : l;
}

vec3 rayYCoCgFromLinear(const in vec3 c) {
    return vec3(dot(c, vec3(0.25, 0.5, 0.25)), dot(c, vec3(0.5, 0.0, -0.5)), dot(c, vec3(-0.25, 0.5, -0.25)));
}

vec3 rayLinearFromYCoCg(const in vec3 y) {
    return vec3(y.x + y.y - y.z, y.x + y.z, y.x - y.y - y.z);
}

// EEVEE's surface weights of its bilateral pass: the distance of a point from the tangent plane of the centre, here
// relative to the view depth of the centre (EEVEE's is in world units, which depends on the scale of the scene), and
// the facing of the normals
float rayPlaneWeight(const in vec3 centerN, const in vec3 centerP, const in vec3 p, const in float scale) {
    float d = dot(centerN, p - centerP) / max(abs(centerP.z), 1e-6);
    return exp2(-scale * d * d);
}

float rayAngleWeight(const in vec3 centerN, const in vec3 n) {
    float c = clamp(dot(centerN, n), 0.0, 1.0);
    c *= c; c *= c;
    return c * c;
}
