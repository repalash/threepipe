// The tangent frame of three.js comes from the UVs of the mesh: it does not follow the projection, and is zero without UVs.
// So the normal is made in the space of the projection, then the sides are handled like three.js does.
vec3 triplanarSurfaceNormal = normalize( vTriplanarNormal );
normal = triplanarNormalMap( normalMap, vTriplanarPosition, triplanarSurfaceNormal, normalScale );
#ifdef FLIP_SIDED
    normal = reflect( normal, triplanarSurfaceNormal ); // keeps the tangent directions, flips the normal direction
#endif
#ifdef DOUBLE_SIDED
    normal = normal * faceDirection;
#endif
normal = normalize( triplanarFixToObject ? normalMatrix * normal : ( viewMatrix * vec4( normal, 0.0 ) ).xyz );
