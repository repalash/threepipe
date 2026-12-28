attribute vec4 places; // share of lips, beard, scalp
varying vec2 vFaceUv;
varying vec3 vPlace;
varying vec4 vPlaces;
void main() {
    vFaceUv = uv;
    #ifdef FACE_CHART
    vPlace = position * 1000.;
    vPlaces = places;
    #else
    vPlace = vec3(0.);
    vPlaces = vec4(0.);
    #endif
    gl_Position = vec4(uv * 2. - 1., 0., 1.);
}
