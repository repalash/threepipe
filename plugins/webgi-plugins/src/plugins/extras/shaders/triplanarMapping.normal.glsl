// The tangent frame of three.js comes from the UVs of the mesh: it does not follow the projection, and is zero without UVs.
// So the normal is made in the space of the projection, then the sides are handled like three.js does.
#ifdef FLAT_SHADED
    // normal is that of the face here, already on the side of the viewer
    vec3 triplanarSurfaceNormal = normalize( inverse( vTriplanarToView ) * normal );
#else
    vec3 triplanarSurfaceNormal = normalize( vTriplanarNormal );
#endif
normal = triplanarNormalMap( normalMap, vTriplanarPosition, triplanarSurfaceNormal, normalScale );
#ifndef FLAT_SHADED
    #ifdef FLIP_SIDED
        normal = reflect( normal, triplanarSurfaceNormal ); // keeps the tangent directions, flips the normal direction
    #endif
    #ifdef DOUBLE_SIDED
        normal = normal * faceDirection;
    #endif
#endif
normal = normalize( vTriplanarToView * normal );
