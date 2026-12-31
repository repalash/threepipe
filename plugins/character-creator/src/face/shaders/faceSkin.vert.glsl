attribute vec4 places; // share of lips, beard, scalp
attribute vec2 shift; // of the folds of this person, in uv
attribute vec2 strength; // half of that of the folds, share of the other side of the face
varying vec4 vFolds;
varying vec2 vFaceUv;
varying vec3 vPlace;
varying vec4 vPlaces;
void main() {
    vFaceUv = uv;
    #ifdef FACE_CHART
    vPlace = position * 1000.;
    vPlaces = places;
    vFolds = vec4(shift, strength);
    #else
    vPlace = vec3(0.);
    vPlaces = vec4(0.);
    vFolds = vec4(0.);
    #endif
    gl_Position = vec4(uv * 2. - 1., 0., 1.);
}
