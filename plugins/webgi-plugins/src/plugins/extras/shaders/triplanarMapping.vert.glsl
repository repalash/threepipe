{
    mat4 triplanarMatrix = mat4(1.); // from the geometry to the space of the projection
    #ifdef USE_BATCHING
    triplanarMatrix = batchingMatrix;
    #endif
    #ifdef USE_INSTANCING
    triplanarMatrix = instanceMatrix * triplanarMatrix;
    #endif

    if (triplanarFixToObject) {
        vTriplanarPosition = transformed;
        vTriplanarNormal = normalize(objectNormal);
        #ifdef USE_NORMALMAP_TANGENTSPACE
        vTriplanarToView = normalMatrix;
        #if defined(USE_BATCHING) || defined(USE_INSTANCING)
        vTriplanarToView = vTriplanarToView * transpose(inverse(mat3(triplanarMatrix)));
        #endif
        #endif
    } else {
        triplanarMatrix = modelMatrix * triplanarMatrix;
        vTriplanarPosition = (triplanarMatrix * vec4(transformed, 1.)).xyz;
        vTriplanarNormal = normalize(transpose(inverse(mat3(triplanarMatrix))) * objectNormal);
        #ifdef USE_NORMALMAP_TANGENTSPACE
        vTriplanarToView = mat3(viewMatrix);
        #endif
    }
}
