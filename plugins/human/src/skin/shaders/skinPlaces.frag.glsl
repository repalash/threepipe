uniform bool surface;
varying vec3 vPlace;
varying vec3 vSurface;
void main() {
    // the place and that there is one, or the normal and the area that the texel covers
    gl_FragColor = surface ? vec4(normalize(vSurface), length(cross(dFdx(vPlace), dFdy(vPlace)))) : vec4(vPlace, 1.);
}
