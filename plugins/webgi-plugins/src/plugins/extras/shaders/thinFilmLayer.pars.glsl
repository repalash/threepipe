uniform vec4 thinBaseLayerFactors; // hue, saturation, value, weight
uniform vec4 thinNoiseLayerFactors; // hue, saturation, value, weight
uniform vec4 thinColorNoiseParams; // scale u, scale v, voronoise u, voronoise v
uniform float thinFilmFactor;

// each channel is a ramp over the hue, a third of a turn apart
vec3 thinFilmHsv2rgb(in vec3 c) {
    vec3 rgb = clamp(abs(fract(c.x + vec3(3., 2., 1.) / 3.) * 6. - 3.) - 1., 0., 1.);
    return c.z * mix(vec3(1.), rgb, c.y);
}

// the hue follows the angle between the view and the normal
vec3 thinFilmColor(in vec3 n, in vec3 incident, in vec4 factors) {
    return thinFilmHsv2rgb(vec3(fract(1. - dot(n, incident) + factors.x), factors.yz)) * factors.a;
}
