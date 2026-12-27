// impostor: the point of a frame that the view ray through a point of the sprite shows, with one step of parallax
// from the frame's depth (Brucks 2018: virtual frame projection, single depth offset). uv: in the frame, 0..1; lod:
// the mip level, from the ray's uv before the parallax step (no jumps at depth edges)
vec2 impAtlasUv(vec2 frame, vec2 uv) {
    return (frame + impParams.z + clamp(uv, 0.0, 1.0) * impParams.y) / impParams.x;
}
float impLod(vec2 atlasUv) {
    vec2 size = vec2(textureSize(impAlbedo, 0));
    vec2 dx = dFdx(atlasUv) * size, dy = dFdy(atlasUv) * size;
    return clamp(0.5 * log2(max(dot(dx, dx), dot(dy, dy))), 0.0, impParams.w);
}
// the colour (rgb, alpha) and the normal with its weight (object space, xyz, alpha) of one frame
void impSample(vec2 frame, vec3 p, vec3 ray, out vec4 albedo, out vec3 normal) {
    vec3 c = impSphere.xyz;
    float r2 = 2.0 * impSphere.w;
    vec3 d = impGridToDir(frame / (impParams.x - 1.0));
    vec3 x, y;
    impFrameBasis(d, x, y);
    float a = max(-dot(ray, d), 1e-3);
    // the ray meets the frame's plane (through the center, facing d)
    vec3 h = p + ray * (dot(p - c, d) / a);
    vec2 uv = vec2(dot(h - c, x), dot(h - c, y)) / r2 + 0.5;
    vec2 auv = impAtlasUv(frame, uv);
    float lod = impLod(auv);
    float nlod = max(lod - impShade.z, 0.0);
    float height = textureLod(impNormalDepth, auv, nlod).a * 2.0 - 1.0;
    // the point of the ray at that height above the plane
    vec3 q = h - ray * (height * impSphere.w / a) * impShade.y;
    vec2 quv = vec2(dot(q - c, x), dot(q - c, y)) / r2 + 0.5;
    auv = impAtlasUv(frame, quv);
    albedo = textureLod(impAlbedo, auv, lod);
    // outside the frame: nothing was captured there
    if (any(lessThan(quv, vec2(0.0))) || any(greaterThan(quv, vec2(1.0)))) albedo.a = 0.0;
    normal = textureLod(impNormalDepth, auv, nlod).xyz * 2.0 - 1.0;
}
