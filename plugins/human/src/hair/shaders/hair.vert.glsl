int hairRow = int(-hairSegment.x + 0.5);
int hairS = hairRow > 1 ? gl_InstanceID / (hairRow - 1) : int(hairSegment.y + 0.5);
int hairJ = hairRow > 1 ? gl_InstanceID - hairS * (hairRow - 1) : 0;
int hairP = hairRow > 1 ? hairS * hairRow + hairJ : int(hairSegment.x + 0.5);
int hairW = textureSize(hairStrands, 0).x;
vec4 hairStrand = texelFetch(hairStrands, ivec2(hairS % hairW, hairS / hairW), 0);
int hairEnd = int(position.x + 0.5); // 0 or 1: the start or the end of the segment
vec4 hairA = hairPoint(hairP), hairB = hairPoint(hairP + 1);
vec4 hairC = hairEnd == 0 ? hairA : hairB;
// the directions at the ends come from the neighbours, so the ribbon has no gaps and the light runs smoothly along it
vec4 hairPrev = hairP > 0 && hairA.a > 0. ? hairPoint(hairP - 1) : hairA;
vec3 hairDir = hairB.xyz - hairA.xyz;
if (hairEnd == 0 && hairA.a >= 0. && hairP > 0) hairDir = normalize(hairDir) + normalize(hairA.xyz - hairPrev.xyz + 1e-9 * hairDir);
if (hairEnd == 1 && hairB.a >= 0.) hairDir = normalize(hairDir) + normalize(hairPoint(hairP + 2).xyz - hairB.xyz + 1e-9 * hairDir);
vec3 transformed = hairC.xyz;
vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.);
vec3 hairT = normalize((modelViewMatrix * vec4(normalize(hairDir), 0.)).xyz);
float hairScale = length(modelViewMatrix[0].xyz);
bool hairPerspective = projectionMatrix[2][3] < -0.5;
float hairPixels = 0.5 * hairView.x * projectionMatrix[1][1] / (hairPerspective ? max(-mvPosition.z, 1e-4) : 1.); // for a unit of length
float hairR = hairStrand.x * hairView.z * hairScale * abs(hairC.a) * hairPixels; // half width in pixels
// far away: fewer strands, each as much wider (Frostbite's hair)
float hairKeep = clamp(hairStrand.x * hairView.z * hairScale * hairPixels * 2. / max(hairView.y, 1e-3), 0.12, 1.);
hairR /= hairKeep;
vec3 hairToEye = hairPerspective ? normalize(-mvPosition.xyz) : vec3(0., 0., 1.);
vec3 hairSide = cross(hairT, hairToEye);
hairSide /= max(length(hairSide), 0.05);
float hairEdge = hairR + (hairView.w > 0.5 ? 0. : 0.75);
if (hairView.w > 0.5 && hairView.w < 1.5) { hairEdge = max(hairR, 0.5); }
// one of the strands that are left out: no width (both ends decide on their own, so the place must stay)
float hairShare = fract(hairStrand.w), hairTuft = floor(hairStrand.w);
if (hairShare > hairKeep) hairEdge = 0.;
mvPosition.xyz += hairSide * position.y * hairEdge / hairPixels;
vHair = vec4(position.y * hairEdge, hairR, hairRow > 1 ? float(hairJ + hairEnd) / float(hairRow - 1) : hairEnd == 0 ? uv.x : uv.y, hairShare);
vHairTuft = vec2(floor(hairTuft / 16.), mod(hairTuft, 16.)) / 15.;
vHairPigment = hairStrand.yz;
vHairStands = 1. - hairKeep;
vHairTangent = hairT;
gl_Position = projectionMatrix * mvPosition;
