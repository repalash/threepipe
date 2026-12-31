vec3 skinRectLobe(const in vec3 normal, const in vec3 viewDir, const in vec3 position, const in float roughness, const in vec3 specularColor, const in vec3 rectCoords[4]) {
    vec2 uv = LTC_Uv(normal, viewDir, roughness);
    vec4 t1 = texture2D(ltc_1, uv);
    vec4 t2 = texture2D(ltc_2, uv);
    mat3 mInv = mat3(vec3(t1.x, 0, t1.y), vec3(0, 1, 0), vec3(t1.z, 0, t1.w));
    return (specularColor * t2.x + (vec3(1.) - specularColor) * t2.y) * LTC_Evaluate(normal, viewDir, position, mInv, rectCoords);
}
