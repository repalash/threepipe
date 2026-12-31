uniform int kind;
varying vec3 vPlace;
varying vec3 vSurface;
varying vec2 vColorUv;
void main() {
    // the place and that there is one, the normal and the area that the texel covers, or where it is in the colour map
    gl_FragColor = kind == 0 ? vec4(vPlace, 1.) : kind == 1 ? vec4(normalize(vSurface), length(cross(dFdx(vPlace), dFdy(vPlace)))) : vec4(vColorUv, 0., 1.);
}
