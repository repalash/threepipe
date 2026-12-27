if (skinActive > 0.) {
    vec4 skinB0 = skinBlurred(vec4(0., 0., 1., 2. / 3.));
    vec4 skinB1 = skinBlurred(vec4(0., 2. / 3., 0.5, 1. / 3.));
    vec4 skinB2 = skinBlurred(vec4(0.5, 2. / 3., 0.5, 1. / 3.));
    vec3 skinOwn = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
    // half of the colour of the skin (its square root) is taken where the light enters, half where it leaves
    vec3 skinSpread = skinWeights[0] * skinOwn + sqrt(material.diffuseColor) * (
        skinWeights[1] * skinB0.rgb / max(skinB0.a, 1e-3) + skinWeights[2] * skinB1.rgb / max(skinB1.a, 1e-3) + skinWeights[3] * skinB2.rgb / max(skinB2.a, 1e-3));
    // texels with no skin near them (UVs smaller than a texel): the light of the pixel
    vec3 skinTotal = mix(skinOwn, skinSpread, step(0.01, min(skinB0.a, min(skinB1.a, skinB2.a))));
    // the direct and the ambient light keep their shares, the ambient occlusion after this is for the ambient light only
    float skinShare = luminance(reflectedLight.directDiffuse) / max(luminance(skinOwn), 1e-5);
    reflectedLight.directDiffuse = skinTotal * skinShare;
    reflectedLight.indirectDiffuse = skinTotal * (1. - skinShare);
}
