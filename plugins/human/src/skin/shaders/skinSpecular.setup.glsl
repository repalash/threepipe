vec3 skinSlope = normal - nonPerturbedNormal; // of the normal map
skinNarrowNormal = normalize(nonPerturbedNormal + skinSlope * skinLobe.w);
skinWideNormal = normalize(normal - skinSlope * skinLobe.z);
skinWideRoughness = min(material.roughness + skinLobe.x, 1.);
skinWideShare = skinLobe.y;
skinCavity = 1.;
#ifdef SKIN_DETAIL_MAP
    vec4 skinDetail = texture2D(skinDetailMap, vSkinUv);
    skinCavity = skinDetail.r;
    skinWideRoughness = max(skinDetail.g, material.roughness);
    skinWideShare = skinDetail.b;
    material.specularColor = min(material.specularColor * 2. * skinDetail.a, vec3(1.));
#endif
