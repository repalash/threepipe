import {MaterialExtension, Vector4} from 'threepipe'

/** The wind's clock, and the truck that pushes plants aside: x, y, z of its middle, and how fast it goes (0..1). Shared by all leaves. */
export const leafWind = {time: {value: 0}, truck: {value: new Vector4(0, -1e4, 0, 0)}}

/**
 * Light through thin leaves, petals and moss: the sun behind a leaf lights the side the camera sees, tinted by the
 * leaf (transmitted light is yellower than reflected light). three.js lights only the side that faces the light, so a
 * backlit plant is black without it. Direct light only, with the light's shadow. One pass, no thickness map; after the
 * two-sided foliage model of Unreal and Frostbite (Barre-Brisebois and Bouchard, "Approximating Translucency for a Fast,
 * Cheap and Convincing Subsurface Scattering Look", GDC 2011).
 */
export function leafLight(strength = 0.9, tint: [number, number, number] = [1.05, 1.15, 0.45]): MaterialExtension {
    return {
        extraUniforms: {windTime: leafWind.time, windTruck: leafWind.truck, leafStrength: {value: strength}, leafTint: {value: tint}} as any,
        parsVertexSnippet: 'uniform float windTime;\nuniform vec4 windTruck;\n',
        shaderExtender: (shader) => {
            shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', /* glsl */`
#ifdef USE_INSTANCING
    mat4 leafToWorld = modelMatrix * instanceMatrix;
    vec4 leafP = leafToWorld * vec4(transformed, 1.0);
    vec3 leafFoot = leafToWorld[3].xyz;
    float leafH = max(0.0, leafP.y - leafFoot.y);
    // gusts travel along the track; a tall fern sways, moss hardly moves
    float gust = 0.55 + 0.45 * sin(windTime * 0.7 - leafFoot.x * 0.12);
    vec2 sway = vec2(sin(windTime * 1.7 + leafFoot.x * 0.9 + leafP.y), cos(windTime * 1.3 + leafFoot.z * 1.1 + leafP.x * 0.7)) * 0.016 * gust * leafH * min(leafH, 2.0);
    // the truck bends what it drives by, more when it is fast
    vec3 away = leafP.xyz - windTruck.xyz;
    away.x *= 0.62;
    float near = exp(-dot(away, away) * 0.55) * (0.35 + 0.65 * windTruck.w);
    leafP.xz += sway + normalize(vec2(away.x * 0.4, away.z) + 1e-4) * near * min(leafH, 1.2) * 0.75;
    leafP.y -= near * leafH * 0.3;
    vec4 mvPosition = viewMatrix * leafP;
    gl_Position = projectionMatrix * mvPosition;
#else
    #include <project_vertex>
#endif
`)
            shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_pars_fragment>', /* glsl */`#include <lights_physical_pars_fragment>
uniform float leafStrength;
uniform vec3 leafTint;
void RE_Direct_Leaf(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
    RE_Direct_Physical(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
    float back = saturate(0.15 - dot(geometryNormal, directLight.direction));
    // looking toward the light through the leaf it glows
    float through = pow(saturate(dot(geometryViewDir, -normalize(directLight.direction + geometryNormal * 0.25))), 4.0);
    // petals and dry leaves let their own colour through, green ones turn yellower
    vec3 tint = mix(vec3(1.0), leafTint, saturate((material.diffuseColor.g - max(material.diffuseColor.r, material.diffuseColor.b)) * 12.0));
    reflectedLight.directDiffuse += (back + 0.8 * through) * leafStrength * directLight.color * BRDF_Lambert(material.diffuseColor * tint);
}
#undef RE_Direct
#define RE_Direct RE_Direct_Leaf
`)
        },
        computeCacheKey: 'leafLight',
        isCompatible: (m: any) => !!m.isPhysicalMaterial || !!m.isGBufferMaterial,
    }
}
