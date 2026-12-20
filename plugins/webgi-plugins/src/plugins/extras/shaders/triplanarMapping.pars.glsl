uniform float triplanarScale;
uniform float triplanarBlend;
uniform float triplanarOffset;
uniform bool triplanarFixToObject;
varying vec3 vTriplanarPosition;
varying vec3 vTriplanarNormal;

#if defined( USE_NORMALMAP_TANGENTSPACE )
uniform mat3 normalMatrix; // three.js declares it in the fragment shader only for object space normal maps
#endif

// Triplanar mapping by Jasper Flick, MIT-0 License. https://catlikecoding.com/unity/tutorials/advanced-rendering/triplanar-mapping/

struct TriplanarUV {
    vec2 x;
    vec2 y;
    vec2 z;
};

vec3 getTriplanarWeights(in vec3 normal) {
    vec3 w = pow(clamp(abs(normal) - triplanarOffset, 0., 1.), vec3(triplanarBlend));
    return w / (w.x + w.y + w.z);
}

// 1 or -1 for each axis: the u coordinate is flipped on one of the two sides, so textures are not mirrored there
vec3 getTriplanarFlip(in vec3 normal) {
    return vec3(normal.x < 0. ? -1. : 1., normal.y < 0. ? -1. : 1., normal.z >= 0. ? -1. : 1.);
}

TriplanarUV getTriplanarUV(in vec3 position, in vec3 normal) {
    vec3 flip = getTriplanarFlip(normal);
    position *= triplanarScale;
    return TriplanarUV(
        vec2(position.z * flip.x, position.y),
        vec2(position.x * flip.y, position.z),
        vec2(position.x * flip.z, position.y)
    );
}

vec4 textureTriplanar(in sampler2D tex, in vec3 position) {
    vec3 normal = normalize(vTriplanarNormal);
    TriplanarUV uvs = getTriplanarUV(position, normal);
    vec3 w = getTriplanarWeights(normal);
    return texture2D(tex, uvs.x) * w.x + texture2D(tex, uvs.y) * w.y + texture2D(tex, uvs.z) * w.z;
}

// Tangent space normal map with the Whiteout blend, by Ben Golus, Unlicense. https://github.com/bgolus/Normal-Mapping-for-a-Triplanar-Shader
// Returns the normal in the space of the projection, world or object.
vec3 triplanarNormalMap(in sampler2D tex, in vec3 position, in vec3 normal, in vec2 scale) {
    TriplanarUV uvs = getTriplanarUV(position, normal);
    vec3 tX = texture2D(tex, uvs.x).xyz * 2. - 1.;
    vec3 tY = texture2D(tex, uvs.y).xyz * 2. - 1.;
    vec3 tZ = texture2D(tex, uvs.z).xyz * 2. - 1.;

    // the blend needs unit vectors
    tX = normalize(vec3(tX.xy * scale, tX.z));
    tY = normalize(vec3(tY.xy * scale, tY.z));
    tZ = normalize(vec3(tZ.xy * scale, tZ.z));

    vec3 flip = getTriplanarFlip(normal);
    tX.x *= flip.x;
    tY.x *= flip.y;
    tZ.x *= flip.z;

    tX = vec3(tX.xy + normal.zy, abs(tX.z) * normal.x);
    tY = vec3(tY.xy + normal.xz, abs(tY.z) * normal.y);
    tZ = vec3(tZ.xy + normal.xy, abs(tZ.z) * normal.z);

    vec3 w = getTriplanarWeights(normal);
    return normalize(tX.zyx * w.x + tY.xzy * w.y + tZ.xyz * w.z);
}
