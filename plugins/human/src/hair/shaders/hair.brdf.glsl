// Light in hair after Marschner et al. 2003 with the fits of Karis, "Physically Based Hair Shading in Unreal" (SIGGRAPH 2016
// course): reflection (R), light through the strand (TT), and reflected inside it (TRT).
// Colour from pigment: absorption for a unit of strand radius, Chiang et al. 2016 and d'Eon et al. 2011.
vec3 hairAbsorption() {
    vec3 own = vHairPigment.x * vec3(0.419, 0.697, 1.37) + max(vHairPigment.y, 0.) * vec3(0.187, 0.4, 1.05) + max(-vHairPigment.y, 0.) * vec3(1., 1.04, 1.12);
    // one that stands for others has the colour of all: white and dark strands would be coarse dots else
    return vHairStands < 0.01 ? own : -log(max(mix(exp(-3. * own), hairMean, vHairStands), 1e-4)) / 3.;
}
float hairGauss(const in float b, const in float x) { return exp(-0.5 * x * x / (b * b)) / (2.5066283 * b); }
float hairFresnel(const in float c) { float q = 1. - saturate(c); float q2 = q * q; return 0.0465 + 0.9535 * q2 * q2 * q; }
// Light that has gone from strand to strand. The more it is absorbed the fewer strands it went through, so the colour grows with the
// square root of the absorption (Chiang et al. 2016, section 4.2), and dark hair is not orange. Weights: from the colours of real hair
vec3 hairTint(const in vec3 sigma) { return exp(-1.8 * sqrt(sigma) - 0.4 * sigma.g - max(vHairPigment.y, 0.) * vec3(0., 0.3, 0.5)); }
// How far below the tip, 0 to 1. The middle of a pixel can be off the end of a strand that is smaller than the pixel
float hairDeep() { return 1. - saturate(vHair.z); }
// Share of the light that comes down through the coat of hair to this place on the strand: all at the tip, less at the root
float hairReach() { return exp(-hairDepth * hairDeep()); }
// What a strand gets of all light as part of its tuft
float hairTuftLight() {
    float deep = hairDeep();
    // those at the edge of a tuft lie lower, and one tuft is in the shadow of the next. All of them together keep their light
    float tuft = (1. + 0.65 * (2. * vHairTuft.x - 1.)) * (1.45 - 1.2 * smoothstep(0.3, 0.95, vHairTuft.y)) * (1.5 - 1.35 * deep);
    return mix(1., tuft, hairTufts);
}
// Light from what the hair grows on, through the strand: the roots get most of it, tips see the hair below them
vec3 hairFromUnder(const in vec3 sigma) { return (0.1 + 0.6 * hairDeep()) * hairUnder * exp(-2. * sigma); }
// What is the same for all lights: hairStrand() sets it
vec3 hairT, hairN, hairSigma, hairSoft;
float hairSv, hairCv, hairAv, hairDown, hairTuftNow;
void hairStrand(const in vec3 V) {
    hairT = normalize(vHairTangent);
    hairSigma = hairAbsorption();
    hairSv = clamp(dot(hairT, V), -1., 1.);
    hairCv = sqrt(1. - hairSv * hairSv);
    hairAv = asin(hairSv);
    hairN = normalize(V - hairSv * hairT + 1e-5);
    hairDown = hairReach();
    hairTuftNow = hairTuftLight();
    // light that went through more strands before: soft, with the colour of the pigment
    hairSoft = hairLook.y * 0.3183 * 0.5 * (hairTint(hairSigma) * sqrt(hairDown) + hairFromUnder(hairSigma));
}
// `area`: angular half size of the light, radians
vec3 hairScatter(const in vec3 L, const in vec3 V, const in float area) {
    float sl = clamp(dot(hairT, L), -1., 1.);
    float cd = cos(0.5 * abs(hairAv - asin(sl)));
    vec3 lp = L - sl * hairT, vp = V - hairSv * hairT;
    float cp = dot(lp, vp) * inversesqrt(dot(lp, lp) * dot(vp, vp) + 1e-4);
    float ch = sqrt(saturate(0.5 + 0.5 * cp));
    float beta = hairLook.x * hairLook.x;
    vec3 b = vec3(beta, 0.5 * beta, 2. * beta) + 0.5 * area;
    float sum = sl + hairSv;
    vec3 S = vec3(0.);
    { const float sa = -0.0699428, ca = 0.997551; float shift = 2. * sa * (ca * ch * hairCv + sa * hairSv); // scales, tilted by 0.07
      S += hairLook.z * hairGauss(b.x * 1.4142 * max(ch, 0.1), sum - shift) * 0.25 * ch * hairFresnel(sqrt(saturate(0.5 + 0.5 * dot(V, L)))); }
    { float a = 1. / (1.19 / cd + 0.36 * cd); float h = ch * (1. + a * (0.6 - 0.8 * cp)); float f = hairFresnel(cd * sqrt(saturate(1. - h * h)));
      vec3 Tp = exp(-2. * hairSigma * sqrt(saturate(1. - h * h * a * a)) / cd);
      S += hairGauss(b.y, sum - 0.035) * exp(-3.65 * cp - 3.98) * (1. - f) * (1. - f) * Tp; }
    { float f = hairFresnel(cd * 0.5);
      S += hairLook.z * hairGauss(b.z, sum - 0.14) * exp(17. * cp - 16.78) * (1. - f) * (1. - f) * f * exp(-3.2 * hairSigma / cd); }
    S *= hairDown;
    S += max(dot(hairN, L) + 1., 0.) * sqrt(1. - sl * sl) * hairSoft;
    return min(S * hairTuftNow, vec3(1.5)); // strands seen from their end shine without limit: single white pixels
}
vec3 hairAmbient(const in vec3 irradiance) {
    return irradiance * 0.3183 * hairTuftNow * (hairLook.y * 0.6 + 0.12) * (hairTint(hairSigma) * sqrt(hairDown) + hairFromUnder(hairSigma));
}
