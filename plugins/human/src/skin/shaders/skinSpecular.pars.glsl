// Two highlight lobes: the narrow one with the normal of the pores, a wide one with a smoother normal. Times cos(theta).
vec3 skinSpecular(const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in PhysicalMaterial material) {
    PhysicalMaterial wide = material;
    wide.roughness = skinWideRoughness;
    vec3 narrow = skinNarrowNormal;
    return mix(
        saturate(dot(narrow, lightDir)) * BRDF_GGX(lightDir, viewDir, narrow, material),
        saturate(dot(skinWideNormal, lightDir)) * BRDF_GGX(lightDir, viewDir, skinWideNormal, wide),
        skinWideShare);
}
