attribute vec2 hairSegment; // first point, strand. Or -(points of each strand), when all have as many: then they follow from the instance
uniform highp sampler2D hairPoints; // rgb: place, a: width along the strand, 0 to 1
uniform highp sampler2D hairStrands; // radius, eumelanin, pheomelanin, random + the tuft (hairTufts.ts)
uniform vec4 hairView; // height of the picture in pixels, thinning of far strands, width factor, 1: a shadow map is drawn, 2: MSAA smooths the edges
varying vec4 vHair; // pixels across (from the middle), half width in pixels, share of the strand along its length, random
varying vec2 vHairPigment;
varying vec2 vHairTuft; // random number of the tuft, how near to its edge
varying float vHairStands; // how much the strand stands for others, that are left out: 0 only for itself, to 1
varying vec3 vHairTangent; // view space
varying vec3 vHairRoot;

vec4 hairPoint(const in int i) { int w = textureSize(hairPoints, 0).x; return texelFetch(hairPoints, ivec2(i % w, i / w), 0); }
