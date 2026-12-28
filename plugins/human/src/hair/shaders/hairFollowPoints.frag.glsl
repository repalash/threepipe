// Each point of a strand, moved and turned as the triangle that the strand grows on
uniform highp sampler2D tPoints; // xyz, a: width along the strand
uniform highp sampler2D tRest; // vertices of the mesh at rest
uniform highp sampler2D tNow; // and now
uniform highp sampler2D tRoots; // the three vertices under each strand
uniform highp sampler2D tOwner; // for each point its strand, and the first point of that

vec4 at(highp sampler2D t, const in float i) { int w = textureSize(t, 0).x, k = int(i + 0.5); return texelFetch(t, ivec2(k % w, k / w), 0); }
// axes of a triangle: its first side, its normal and the one across
mat3 axes(const in vec3 a, const in vec3 b, const in vec3 c) {
    vec3 x = normalize(b - a), n = normalize(cross(b - a, c - a));
    return mat3(x, n, cross(x, n));
}
void main() {
    ivec2 texel = ivec2(gl_FragCoord.xy);
    vec4 p = texelFetch(tPoints, texel, 0);
    vec2 owner = texelFetch(tOwner, texel, 0).rg;
    vec4 root = at(tRoots, owner.x);
    vec3 a = at(tRest, root.x).xyz, b = at(tRest, root.y).xyz, c = at(tRest, root.z).xyz;
    vec3 a1 = at(tNow, root.x).xyz, b1 = at(tNow, root.y).xyz, c1 = at(tNow, root.z).xyz;
    // where the strand grows in the triangle (barycentric): it stays there when the skin stretches
    vec3 e1 = b - a, e2 = c - a, d = at(tPoints, owner.y).xyz - a;
    float d11 = dot(e1, e1), d12 = dot(e1, e2), d22 = dot(e2, e2), q1 = dot(d, e1), q2 = dot(d, e2);
    float det = max(d11 * d22 - d12 * d12, 1e-30), u = (d22 * q1 - d12 * q2) / det, v = (d11 * q2 - d12 * q1) / det;
    vec3 o = a + u * e1 + v * e2, o1 = a1 + u * (b1 - a1) + v * (c1 - a1);
    gl_FragColor = vec4(o1 + axes(a1, b1, c1) * (transpose(axes(a, b, c)) * (p.xyz - o)), p.a);
}
