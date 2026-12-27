// Two highlight lobes: the narrow one with the normal of the pores, a wide one with a smoother normal. Times cos(theta).
vec3 skinSpecular(const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in PhysicalMaterial material) {
    PhysicalMaterial wide = material;
    wide.roughness = min(material.roughness + skinLobe.x, 1.);
    return mix(
        saturate(dot(normal, lightDir)) * BRDF_GGX(lightDir, viewDir, normal, material),
        saturate(dot(skinWideNormal, lightDir)) * BRDF_GGX(lightDir, viewDir, skinWideNormal, wide),
        skinLobe.y);
}
