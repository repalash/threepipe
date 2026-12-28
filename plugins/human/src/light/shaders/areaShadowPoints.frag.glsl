// Shadows at the points of a texture (strands of hair): the first three area lights, and the ambient light in alpha
uniform highp sampler2D points; // xyz: place in the space of the mesh
uniform mat4 pointsMatrix;
void main() {
    vec3 p = (pointsMatrix * vec4(texelFetch(points, ivec2(gl_FragCoord.xy), 0).xyz, 1.)).xyz;
    gl_FragColor = vec4(1.);
    for (int i = 0; i <= AREA_SHADOW_LIGHTS; i++) {
        if (i > 2 && i < AREA_SHADOW_LIGHTS) continue;
        ivec2 range = ivec2(areaShadowRange[i] + 0.5);
        if (range.y < 1) continue;
        float v = 0.;
        for (int k = range.x; k < range.x + range.y; k++) {
            // there is no surface: a step towards the light keeps a strand from shading itself
            vec4 z = vec4(texelFetch(areaShadowViews, ivec2(0, k), 0).w, texelFetch(areaShadowViews, ivec2(1, k), 0).w, texelFetch(areaShadowViews, ivec2(2, k), 0).w, 0.);
            if (dot(z, z) < 0.5) z.xyz = normalize(vec3(texelFetch(areaShadowViews, ivec2(0, k), 0).z, texelFetch(areaShadowViews, ivec2(1, k), 0).z, texelFetch(areaShadowViews, ivec2(2, k), 0).z));
            v += areaShadowView(k, p, -z.xyz);
        }
        v /= float(range.y);
        if (i == AREA_SHADOW_LIGHTS) gl_FragColor.a = v;
        else if (i == 0) gl_FragColor.r = v;
        else if (i == 1) gl_FragColor.g = v;
        else gl_FragColor.b = v;
    }
}
