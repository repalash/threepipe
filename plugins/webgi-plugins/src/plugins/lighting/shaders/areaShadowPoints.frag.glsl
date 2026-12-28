// Shadows at the points of a texture (strands of hair). Blending mixes them with those of the frames before, by light
uniform highp sampler2D points; // xyz: place in the space of the mesh
uniform mat4 pointsMatrix;
void main() {
    vec3 p = (pointsMatrix * vec4(texelFetch(points, ivec2(gl_FragCoord.xy), 0).xyz, 1.)).xyz;
    vec4 sum = vec4(0.), count = vec4(0.);
    areaShadowCollect(p, vec3(0.), true, sum, count);
    gl_FragColor = mix(vec4(1.), sum / max(count, 1.), step(0.5, count));
}
