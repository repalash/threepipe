float hairHash(const in vec3 p) {
    uvec3 v = floatBitsToUint(p) * uvec3(1664525u) + uvec3(1013904223u); // pcg3d, Jarzynski and Olano, JCGT 2020
    v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z;
    return float(v.x >> 8u) / 16777216.;
}
