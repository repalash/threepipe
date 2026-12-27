{
    vec3 incident = normalize(vViewPosition);
    vec3 noiseNormal = normalize(voronoise3(vUv * thinColorNoiseParams.xy * 60., thinColorNoiseParams.z, thinColorNoiseParams.w));
    vec3 film = thinFilmColor(normal, incident, thinBaseLayerFactors) + thinFilmColor(noiseNormal, incident, thinNoiseLayerFactors);
    film /= max(thinBaseLayerFactors.a + thinNoiseLayerFactors.a, 1e-5);
    diffuseColor.rgb = mix(diffuseColor.rgb, film, thinFilmFactor);
}
