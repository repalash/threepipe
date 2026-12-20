uniform vec4 thinBaseLayerFactors; // hue, saturation, value, weight
uniform vec4 thinNoiseLayerFactors; // hue, saturation, value, weight
uniform vec4 thinColorNoiseParams; // scale u, scale v, voronoise u, voronoise v
uniform float thinFilmFactor;

// HSV to RGB by Inigo Quilez, MIT License. https://www.shadertoy.com/view/MsS3Wc
vec3 thinFilmHsv2rgb(in vec3 c) {
    vec3 rgb = clamp(abs(mod(c.x * 6. + vec3(0., 4., 2.), 6.) - 3.) - 1., 0., 1.);
    return c.z * mix(vec3(1.), rgb, c.y);
}

// the hue follows the angle between the view and the normal
vec3 thinFilmColor(in vec3 n, in vec3 incident, in vec4 factors) {
    return thinFilmHsv2rgb(vec3(fract(1. - dot(n, incident) + factors.x), factors.yz)) * factors.a;
}
