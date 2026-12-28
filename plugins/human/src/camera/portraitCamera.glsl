{
    ivec2 pcP = ivec2(gl_FragCoord.xy), pcMax = textureSize(tDiffuse, 0) - 1;
    vec3 pcColor = pcEncode(pcCurve(pcTone.x * diffuseColor.rgb));
    if (pcDetail.x > 0.) {
        // sharpening of the brightness, as a camera does it
        float k = exp(-0.5 / (pcDetail.y * pcDetail.y)), sum = 0., w = 0.;
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
            float g = pow(k, float(i * i + j * j));
            sum += g * pcLuma(tDiffuseTexelToLinear(texelFetch(tDiffuse, clamp(pcP + ivec2(i, j), ivec2(0), pcMax), 0)).rgb);
            w += g;
        }
        float y = dot(pcColor, vec3(0.2126, 0.7152, 0.0722));
        pcColor *= max(0., 1. + pcDetail.x * (y - sum / w) / max(y, 0.02));
    }
    if (pcDetail.z > 0.) {
        vec3 n = pcGrain(pcP);
        float y = dot(pcColor, vec3(0.2126, 0.7152, 0.0722));
        pcColor += pcDetail.z * mix(1., 0.6, y) * (n.x + pcDetail.w * vec3(n.y, -0.3 * (n.y + n.z), n.z));
    }
    diffuseColor.rgb = pcDecode(clamp(pcColor, 0., 1.));
}
