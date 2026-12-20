{
    vec4 triplanarPosition = vec4(transformed, 1.);
    vec3 triplanarNormal = objectNormal;
    if (!triplanarFixToObject) {
        #ifdef USE_BATCHING
        triplanarPosition = batchingMatrix * triplanarPosition;
        triplanarNormal = mat3(batchingMatrix) * triplanarNormal;
        #endif
        #ifdef USE_INSTANCING
        triplanarPosition = instanceMatrix * triplanarPosition;
        triplanarNormal = mat3(instanceMatrix) * triplanarNormal;
        #endif
        triplanarPosition = modelMatrix * triplanarPosition;
        triplanarNormal = mat3(modelMatrix) * triplanarNormal;
    }
    vTriplanarPosition = triplanarPosition.xyz;
    vTriplanarNormal = normalize(triplanarNormal);
}
