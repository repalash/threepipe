// impostor: in place of map_fragment. The three frames blended by their weights, the colour by its alpha (the
// dilated colour of the edges counts little); cut at the alpha cut. Sets impNormal (object space) for
// normal_fragment_begin.
vec3 impNormal = vec3(0.0, 0.0, 1.0);
{
    vec3 impRay = vImpCam.w > 0.5 ? normalize(vImpPos - vImpCam.xyz) : -vImpCam.xyz;
    vec2 impF1 = vImpFrame.xy;
    vec2 impF2 = impF1 + (vImpFrame.z > 0.5 ? vec2(1.0, 0.0) : vec2(0.0, 1.0));
    vec2 impF3 = impF1 + vec2(1.0);
    vec4 impA1, impA2, impA3;
    vec3 impN1, impN2, impN3;
    impSample(impF1, vImpPos, impRay, impA1, impN1);
    impSample(impF2, vImpPos, impRay, impA2, impN2);
    impSample(impF3, vImpPos, impRay, impA3, impN3);
    vec3 impW = vImpWeights * vec3(impA1.a, impA2.a, impA3.a);
    float impAlpha = impW.x + impW.y + impW.z;
    if (impAlpha < impShade.x) discard;
    vec3 impColor = (impA1.rgb * impW.x + impA2.rgb * impW.y + impA3.rgb * impW.z) / impAlpha;
    vec3 impNSum = (impN1 * impW.x + impN2 * impW.y + impN3 * impW.z) / impAlpha;
    impNormal = normalize(impNSum);
    // the normals under a pixel (filtering, mip maps, the three frames) average to a shorter vector the more they
    // spread; lit as one normal they would be brighter than the leaves they stand for, each lit on its own: the
    // colour is scaled by the average's length (Toksvig 2004)
    diffuseColor.rgb *= impColor * mix(1.0, clamp(length(impNSum), 0.0, 1.0), impShade.w);
}
