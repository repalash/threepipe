int getToneMapBit(in int number) {
    #ifdef WebGL2Context
    return (number/2) % 2;
    #else
    return int(mod(floor(float(number)/2.), 2.));
    #endif
}

vec3 TonemappingSaturation(vec3 rgb) {
    const vec3 W = vec3(0.2125, 0.7154, 0.0721);
    vec3 intensity = vec3(dot(rgb, W));
    return mix(intensity, rgb, toneMappingSaturation);
}

vec3 TonemappingContrast(vec3 color){
    // around the middle grey of the screen, not of linear light: there half is a light grey, and a contrast of 1.05 takes
    // 0.025 off everything, which is black for all that is darker than 44 of 255 on the screen
    vec3 shown = pow(max(color, vec3(0.)), vec3(1. / 2.2));
    return pow(max((shown - vec3(0.5)) * toneMappingContrast + vec3(0.5), vec3(0.)), vec3(2.2));
}

vec4 ToneMapping(in vec4 color) {
    vec4 outColor = color;

    #if defined( TONE_MAPPING )

    outColor.rgb = toneMapping(outColor.rgb);
    outColor.rgb = TonemappingContrast(outColor.rgb);
    outColor.rgb = TonemappingSaturation(outColor.rgb);

    #endif

    return outColor;
}
