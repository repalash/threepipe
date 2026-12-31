{
    // the light on the other side of a thin part, straight behind this point
    float skinMm = vSkinThickness.x * skinThrough.x;
    if ( skinThrough.y > 0. && skinMm > 0. && skinMm < 7. ) {
        vec3 skinN = - nonPerturbedNormal, skinP = geometryPosition + skinN * vSkinThickness.y;
        RectAreaLight skinL = rectAreaLights[ i ];
        #ifdef AREA_SHADOW_LIGHTS
            skinL.color *= areaShadow( UNROLLED_LOOP_INDEX, skinP, skinN );
        #endif
        vec3 skinC[ 4 ];
        skinC[ 0 ] = skinL.position + skinL.halfWidth - skinL.halfHeight;
        skinC[ 1 ] = skinL.position - skinL.halfWidth - skinL.halfHeight;
        skinC[ 2 ] = skinL.position - skinL.halfWidth + skinL.halfHeight;
        skinC[ 3 ] = skinL.position + skinL.halfWidth + skinL.halfHeight;
        vec3 skinV = normalize( skinN + 0.1 * normalize( cross( skinN, abs( skinN.y ) < 0.9 ? vec3( 0, 1, 0 ) : vec3( 1, 0, 0 ) ) ) );
        skinThroughLight += skinThrough.y * skinTransmit( skinMm ) * skinL.color * LTC_Evaluate( skinN, skinV, skinP, mat3( 1.0 ), skinC );
    }
}
