// Applies the SSGI buffer to the material. Replaces three.js aomap_fragment (the plugin removes that include), so
// the material's own occlusion map is applied here too: the darker of the baked and the screen-space occlusion
// wins, so a baked map is never lost and an occluder seen by both is not counted twice.
#if defined(SSRTAO_ENABLED) && SSRTAO_ENABLED > 0

float ambientOcclusion = 1.;
#ifdef USE_AOMAP
// reads channel R, compatible with a combined OcclusionRoughnessMetallic (RGB) texture
ambientOcclusion = ( texture2D( aoMap, vAoMapUv ).r - 1.0 ) * aoMapIntensity + 1.0;
#endif

// vViewPosition is the negated view position (three.js). With a perspective camera the sign cancels in the divide by w,
// with an orthographic one (w = 1) it would mirror the lookup through the screen centre.
vec3 screenPos_gi = viewToScreen(-vViewPosition.xyz);
vec4 ssgi = vec4(0.);
bool ssgiApply = true;
#if SSRTAO_ENABLED == 2 // split mode: the left side shows the material without SSGI
ssgiApply = screenPos_gi.x > ssrtaoSplitX;
#endif

if (ssgiApply) {
    ssgi = tSSGIMapTexelToLinear( texture2D( tSSGIMap, screenPos_gi.xy) );
    float ssgiVisibility = pow(clamp(1. - ssgi.a, 0., 1.), ssaoPower);
#ifdef GI_COMPOSER
    // The environment light of this pixel came from a GI module that includes the occlusion of the scene (a
    // lightmap, environment shadows; GIComposer.ts): only the material's own map applies, not the screen-space one.
    if (giEnvOwned < 0.5)
#endif
    ambientOcclusion = min(ambientOcclusion, ssgiVisibility);
}
// Near occlusion (baked map, screen space), for the specular term below.
float nearOcclusion = ambientOcclusion;
#ifdef GI_COMPOSER
// World occlusion from the GI modules (a sky visibility grid; GIComposer.ts): far occluders that the screen does not
// show. The darker of near and far wins, as for the baked map, so an occluder that both see is not counted twice.
// A separate module, so the split view's left side keeps it too.
ambientOcclusion = min(ambientOcclusion, giOcclusion);
#endif

reflectedLight.indirectDiffuse *= ambientOcclusion;

#if defined( USE_CLEARCOAT )
// a reflection lobe: the near occlusion, as three.js applies the AO map, and the providers' reflection visibility
float clearcoatOcclusion = nearOcclusion;
#ifdef GI_COMPOSER
clearcoatOcclusion = min(clearcoatOcclusion, giSpecVisibility);
#endif
clearcoatSpecularIndirect *= clearcoatOcclusion;
#endif

#if defined( USE_SHEEN )
sheenSpecularIndirect *= ambientOcclusion;
#endif

#if defined(SSGI_ENABLED) && SSGI_ENABLED > 0
vec3 ssgiColor = ssgi.rgb * ssgiIntensity;
#ifdef GI_COMPOSER
// The environment light of this pixel includes the bounce of the static scene (a baked bounce sees off-screen
// surfaces, which SSGI cannot): SSGI's bounce would count part of it twice.
if (giBounceOwned > 0.5) ssgiColor = vec3(0.0);
#endif
reflectedLight.indirectDiffuse += ssgiColor * (material.diffuseColor.rgb);
#endif

#if defined( USE_ENVMAP )

float dotNV = saturate( dot( geometryNormal, geometryViewDir ) );
// computeSpecularOcclusion of three.js
float specularOcclusion = saturate( pow( dotNV + nearOcclusion, exp2( - 16.0 * material.roughness - 1.0 ) ) - 1.0 + nearOcclusion );
#ifdef GI_COMPOSER
specularOcclusion = min(specularOcclusion, giSpecVisibility);
#endif
reflectedLight.indirectSpecular *= specularOcclusion;

#if defined(SSGI_ENABLED) && SSGI_ENABLED > 0
#if defined(SSREFL_ENABLED) && SSREFL_ENABLED > 0
// SSR draws the reflections where it traces (roughnessFactor < 0.9, ssrPatch.glsl); rougher surfaces keep the GI
if (roughnessFactor >= 0.9) reflectedLight.indirectSpecular += ssgiColor * material.specularColor;
#else
reflectedLight.indirectSpecular += ssgiColor * material.specularColor;
#endif
#endif

#elif defined(GI_COMPOSER)
// no environment map: a provider can still give its own light, and its multiscattering goes to the specular term
reflectedLight.indirectSpecular *= giSpecVisibility;
#endif

#endif
