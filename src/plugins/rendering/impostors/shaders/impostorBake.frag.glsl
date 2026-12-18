// The albedo (linear, the target encodes it to sRGB) and alpha of the material, and its normal in the object's space
// with the height of the point along the view (bakeDir), in units of the bounding sphere's radius
precision highp float;
uniform vec3 diffuse;
uniform float opacity;
uniform float alphaTest;
uniform vec3 bakeDir;
uniform vec4 bakeSphere;
#ifdef USE_MAP
uniform sampler2D map;
uniform mat3 mapTransform;
#endif
#ifdef USE_ALPHAMAP
uniform sampler2D alphaMap;
uniform mat3 alphaMapTransform;
#endif
#ifdef USE_NORMALMAP
uniform sampler2D normalMap;
uniform mat3 normalMapTransform;
uniform vec2 normalScale;
#endif
varying vec3 vObjPos;
varying vec3 vObjNormal;
varying vec2 vUv;
#ifdef USE_VERTEX_COLOR
varying vec3 vColor;
#endif

layout(location = 0) out highp vec4 gAlbedo;
layout(location = 1) out highp vec4 gNormalDepth;

// three.js r168 normal_fragment_maps (getTangentFrame), in the object's space
mat3 getTangentFrame(vec3 eye_pos, vec3 surf_norm, vec2 uv) {
    vec3 q0 = dFdx(eye_pos.xyz);
    vec3 q1 = dFdy(eye_pos.xyz);
    vec2 st0 = dFdx(uv.st);
    vec2 st1 = dFdy(uv.st);
    vec3 N = surf_norm;
    vec3 q1perp = cross(q1, N);
    vec3 q0perp = cross(N, q0);
    vec3 T = q1perp * st0.x + q0perp * st1.x;
    vec3 B = q1perp * st0.y + q0perp * st1.y;
    float det = max(dot(T, T), dot(B, B));
    float scale = (det == 0.0) ? 0.0 : inversesqrt(det);
    return mat3(T * scale, B * scale, N);
}

void main() {
    vec4 color = vec4(diffuse, opacity);
#ifdef USE_MAP
    color *= texture(map, (mapTransform * vec3(vUv, 1.0)).xy);
#endif
#ifdef USE_VERTEX_COLOR
    color.rgb *= vColor;
#endif
#ifdef USE_ALPHAMAP
    color.a *= texture(alphaMap, (alphaMapTransform * vec3(vUv, 1.0)).xy).g;
#endif
    if (color.a < max(alphaTest, 0.01)) discard;
    // a cut material is opaque where it is kept
    if (alphaTest > 0.0) color.a = 1.0;

    vec3 n = normalize(vObjNormal);
#ifdef DOUBLE_SIDED
    n *= gl_FrontFacing ? 1.0 : -1.0;
#endif
#ifdef USE_NORMALMAP
    mat3 tbn = getTangentFrame(vObjPos, n, vUv);
#ifdef DOUBLE_SIDED
    tbn[0] *= gl_FrontFacing ? 1.0 : -1.0;
    tbn[1] *= gl_FrontFacing ? 1.0 : -1.0;
#endif
    vec3 mapN = texture(normalMap, (normalMapTransform * vec3(vUv, 1.0)).xy).xyz * 2.0 - 1.0;
    mapN.xy *= normalScale;
    n = normalize(tbn * mapN);
#endif
    // facing the camera of the bake (a thin card seen from behind)
    if (dot(n, bakeDir) < 0.0) n = reflect(n, bakeDir);

    float height = clamp(dot(vObjPos - bakeSphere.xyz, bakeDir) / bakeSphere.w, -1.0, 1.0);
    gAlbedo = vec4(color.rgb, color.a);
    gNormalDepth = vec4(n * 0.5 + 0.5, height * 0.5 + 0.5);
}
