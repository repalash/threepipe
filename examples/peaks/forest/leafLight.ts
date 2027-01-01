import type {MaterialExtension} from 'threepipe'

/**
 * Light through thin leaves, petals and moss: the sun behind a leaf lights the side the camera sees, tinted by the
 * leaf (transmitted light is yellower than reflected light). three.js lights only the side that faces the light, so a
 * backlit plant is black without it. Direct light only, with the light's shadow. One pass, no thickness map; after the
 * two-sided foliage model of Unreal and Frostbite (Barre-Brisebois and Bouchard, "Approximating Translucency for a Fast,
 * Cheap and Convincing Subsurface Scattering Look", GDC 2011).
 */
export function leafLight(strength = 0.9, tint: [number, number, number] = [1.05, 1.15, 0.45]): MaterialExtension {
    return {
        extraUniforms: {leafStrength: {value: strength}, leafTint: {value: tint}},
        shaderExtender: (shader) => {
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
        isCompatible: (m: any) => !!m.isPhysicalMaterial,
    }
}
