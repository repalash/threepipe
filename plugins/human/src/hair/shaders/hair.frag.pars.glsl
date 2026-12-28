uniform vec4 hairView;
uniform vec3 hairLook; // roughness along the strand, scattering between strands, strength of the highlights
uniform float hairFrame;
uniform float hairDepth; // optical depth of the coat of hair at the roots
varying vec4 vHair;
varying vec2 vHairPigment;
varying float vHairStands;
varying vec2 vHairTuft;
uniform float hairTufts;
uniform vec3 hairUnder; // colour of what the hair grows on
uniform vec3 hairMean; // colour of light that went through a few strands, on average over all of them
varying vec3 vHairTangent;

// share of the pixel that the strand covers
float hairCoverage() {
    float r = abs(vHair.y);
    return clamp(min(abs(vHair.x) + 0.5, r) - max(abs(vHair.x) - 0.5, -r), 0., 1.);
}
