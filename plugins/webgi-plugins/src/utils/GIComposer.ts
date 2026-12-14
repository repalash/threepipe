import {IMaterial, MaterialExtension, PhysicalMaterial, shaderReplaceString, ThreeViewer} from 'threepipe'

/**
 * A GI module's contribution to the indirect light of a material, registered with the {@link GIComposer}. A provider
 * gives the environment light (`fragmentSample`: a lightmap, real-time environment shadows), the occlusion of the
 * environment light (`fragmentOcclusion`: a sky visibility grid), or both.
 */
export interface GIEnvProvider {
    // The composer reads isActive, priority, the flags, cacheKey and appliesTo when it compiles the materials: after a
    // change of any of them, call GIComposer.setDirty().
    /** Unique id, in the material cache key and the shader comments (letters, digits and `_`). */
    id: string
    /** Environment light: higher wins where several providers have a value for the same pixel. */
    priority: number
    /** True while the provider adds its code to the materials (call {@link GIComposer.setDirty} when it changes). */
    isActive(): boolean
    /** Fragment declarations (uniforms, varyings, functions). */
    fragmentPars?: string
    /**
     * Environment light: fragment statements that write `giEnvSample` (vec4: rgb the irradiance, a > 0.01 where the
     * provider has a value for this pixel). `iblIrradiance` holds the open environment (0 without an environment map).
     */
    fragmentSample?: string
    /** Environment light: its value already holds the occlusion of the scene (no AO should darken it again). */
    includesOcclusion?(): boolean
    /** Environment light: its value already holds the bounce light (screen-space bounce would count it twice). */
    includesBounce?(): boolean
    /** Environment light: scales the environment reflection by its value / the open-sky irradiance. */
    specularOcclusion?(): boolean
    /**
     * Occlusion: fragment statements that write `giOccSample` (vec2, default (1, 1)): x the visibility of the
     * environment for the diffuse light, y for the reflections (1 = open). The composer takes the minimum over the
     * providers. It is not applied where the environment light comes from a provider that includes the occlusion.
     * `geometryNormal`, `geometryViewDir` and `vViewPosition` are available.
     */
    fragmentOcclusion?: string
    /** Vertex declarations and statements (after `#include <uv_vertex>`), if the provider needs varyings. */
    vertexPars?: string
    vertexMain?: string
    /** Uniforms of the provider's code. */
    uniforms?: NonNullable<MaterialExtension['extraUniforms']>
    /** Called for each object before it renders with a material that has the provider's code. */
    onObjectRender?: MaterialExtension['onObjectRender']
    /** Extra part of the material cache key (anything that changes the code beyond isActive). */
    cacheKey?(): string
    /** False for materials the provider does not apply to (transparent ones, for a provider that reads a screen buffer). */
    appliesTo?(material: IMaterial): boolean
}

/**
 * Combines the indirect light of several GI modules in one material patch.
 *
 * Each module registers a {@link GIEnvProvider}; the composer adds one block of shader code before
 * `#include <lights_fragment_end>` (after the environment light of three.js, before it is applied):
 * - the environment light of a pixel comes from the active provider with the highest priority that has a value for
 *   it, else it stays three.js's IBL;
 * - where a provider gives it, the environment reflection is scaled by that light / the open-sky light (specular
 *   occlusion), if the provider asks for it;
 * - `giEnvOwned` (1 where a provider gave the light and it includes the occlusion) and `giBounceOwned` (1 where it
 *   also includes the bounce light) tell later patches (SSGI's) to skip their occlusion or bounce there;
 * - `giOcclusion` and `giSpecVisibility`: the minimum of the occlusion providers (1 where the environment light
 *   already includes the occlusion). SSGI's patch takes the darker of them and its own occlusion; without SSGI the
 *   composer applies them after three.js's AO map.
 *
 * With no active provider the composer adds no define and no code. One composer per viewer: {@link GIComposer.Get}.
 */
export class GIComposer {
    private static _instances = new WeakMap<ThreeViewer, GIComposer>()

    /** The composer of a viewer (created on first use). */
    static Get(viewer: ThreeViewer): GIComposer {
        let c = this._instances.get(viewer)
        if (!c) {
            c = new GIComposer(viewer)
            this._instances.set(viewer, c)
        }
        return c
    }

    private _providers: GIEnvProvider[] = []
    // the uniforms of all providers (one object, updated in place: the material extension keeps a reference to it). The
    // names must differ between providers.
    private _uniforms: NonNullable<MaterialExtension['extraUniforms']> = {}

    private constructor(private _viewer: ThreeViewer) {}

    /** The registered providers, highest priority first. */
    get providers(): readonly GIEnvProvider[] {
        return this._providers
    }

    register(p: GIEnvProvider) {
        if (this._providers.includes(p)) return
        this._providers.push(p)
        // also when it is registered already (a second registration does nothing), so it comes back after something
        // removed it, as MaterialManager.clearExtensions does
        this._viewer.assetManager.materials.registerMaterialExtension(this.materialExtension)
        this.setDirty()
    }

    unregister(p: GIEnvProvider) {
        const i = this._providers.indexOf(p)
        if (i < 0) return
        this._providers.splice(i, 1)
        if (!this._providers.length) this._viewer.assetManager.materials.unregisterMaterialExtension(this.materialExtension)
        this.setDirty()
    }

    /**
     * Recompiles the materials. Call it when a provider's activity, priority, flags, code, uniforms or the materials it
     * applies to change.
     */
    setDirty() {
        this._providers.sort((a, b) => b.priority - a.priority)
        // the uniforms of the providers registered now (keys of removed providers go, keys added later come in)
        for (const k of Object.keys(this._uniforms)) delete this._uniforms[k]
        for (const p of this._providers) Object.assign(this._uniforms, p.uniforms ?? {})
        this.materialExtension.setDirty?.()
        this._viewer.setDirty()
    }

    // the active providers, or those of them that apply to a material
    private _active(material?: IMaterial) {
        return this._providers.filter(p => p.isActive() && (!material || !p.appliesTo || p.appliesTo(material)))
    }

    readonly materialExtension: MaterialExtension = {
        extraUniforms: this._uniforms,
        extraDefines: {
            ['GI_COMPOSER']: () => this._active().length ? 1 : undefined,
        },
        shaderExtender: (shader, material) => {
            if (!shader.defines?.GI_COMPOSER) return
            // the declarations go in also with no provider for this material (later patches read them)
            const active = this._active(material as IMaterial)
            const vPars = active.map(p => p.vertexPars ?? '').join('\n')
            const vMain = active.map(p => p.vertexMain ?? '').join('\n')
            if (vPars) shader.vertexShader = shaderReplaceString(shader.vertexShader, 'void main()', vPars + '\n', {prepend: true})
            if (vMain) shader.vertexShader = shaderReplaceString(shader.vertexShader, '#include <uv_vertex>', '\n' + vMain + '\n', {append: true})
            const fPars = active.map(p => p.fragmentPars ?? '').join('\n')
            // Globals, so they are declared wherever the block below goes in: SSGI's patch reads them.
            shader.fragmentShader = shaderReplaceString(shader.fragmentShader, 'void main()', `
// GI composer (GIComposer.ts): where the environment light comes from a provider that includes the occlusion (and the
// bounce) of the scene, and the occlusion of the occlusion providers
float giEnvOwned = 0.0, giBounceOwned = 0.0, giOcclusion = 1.0, giSpecVisibility = 1.0;
${fPars}
`, {prepend: true})
            const envBlocks = active.filter(p => p.fragmentSample).map(p => `
    if (giEnvSet < 0.5) { // ${p.id}
        vec4 giEnvSample = vec4(0.0);
        ${p.fragmentSample}
        if (giEnvSample.a > 0.01) {
            iblIrradiance = giEnvSample.rgb;
            giEnvOwned = ${p.includesOcclusion?.() ? '1.0' : '0.0'};
            giBounceOwned = ${p.includesBounce?.() ? '1.0' : '0.0'};
            giSpecOcclusion = ${p.specularOcclusion?.() ? '1.0' : '0.0'};
            giEnvSet = 1.0;
        }
    }`).join('\n')
            const occBlocks = active.filter(p => p.fragmentOcclusion).map(p => `
    { // ${p.id}
        vec2 giOccSample = vec2(1.0);
        ${p.fragmentOcclusion}
        giOcclusion = min(giOcclusion, giOccSample.x);
        giSpecVisibility = min(giSpecVisibility, giOccSample.y);
    }`).join('\n')
            // Before lights_fragment_end, which applies iblIrradiance and radiance. Not after lights_fragment_maps:
            // AnisotropyPlugin replaces that include with the expanded chunk before this runs (it has a higher priority).
            shader.fragmentShader = shaderReplaceString(shader.fragmentShader, '#include <lights_fragment_end>', `
// GI composer: the environment light and its occlusion from the GI modules (GIComposer.ts). Also without an
// environment map: a provider can give its own light (a lightmap); iblIrradiance and radiance are 0 then.
#if defined( RE_IndirectDiffuse )
{
    vec3 giOpenSky = iblIrradiance;
    float giSpecOcclusion = 0.0, giEnvSet = 0.0;
${envBlocks}
#if defined( RE_IndirectSpecular )
    if (giEnvSet > 0.5 && giSpecOcclusion > 0.5) {
        // the share of the open sky's light that reaches the point
        float giOpen = dot(giOpenSky, vec3(0.2126, 0.7152, 0.0722));
        float giSo = giOpen > 1e-5 ? clamp(dot(iblIrradiance, vec3(0.2126, 0.7152, 0.0722)) / giOpen, 0.0, 1.0) : 1.0;
        radiance *= giSo;
#ifdef USE_CLEARCOAT
        clearcoatRadiance *= giSo;
#endif
    }
#endif
}
#endif
${occBlocks ? `if (giEnvOwned < 0.5) {${occBlocks}
}` : ''}
`, {prepend: true})
            // Without SSGI (its patch applies the occlusion), apply it after the material's AO map: before the line
            // after aomap_fragment, which no other plugin replaces (SSAOPlugin replaces aomap_fragment and keeps the
            // include only in a branch for transmission, so code appended to the include ran for glass only).
            if (occBlocks && shader.fragmentShader.includes('vec3 totalDiffuse =')) {
                shader.fragmentShader = shaderReplaceString(shader.fragmentShader, 'vec3 totalDiffuse =', `
#if !defined(SSRTAO_ENABLED) || SSRTAO_ENABLED < 1
reflectedLight.indirectDiffuse *= giOcclusion;
#if defined( USE_CLEARCOAT )
clearcoatSpecularIndirect *= giSpecVisibility; // a reflection lobe
#endif
#if defined( USE_SHEEN )
sheenSpecularIndirect *= giOcclusion;
#endif
reflectedLight.indirectSpecular *= giSpecVisibility;
#endif
`, {prepend: true})
            }
        },
        // before every draw: no array per call
        onObjectRender: (object, material, renderer) => {
            for (const p of this._providers) {
                if (p.onObjectRender && p.isActive() && (!p.appliesTo || p.appliesTo(material))) p.onObjectRender(object, material, renderer)
            }
        },
        // the id, flags and custom key of each provider as separate fields, so different providers cannot give one key
        computeCacheKey: (material) => 'gic' + JSON.stringify(this._active(material as IMaterial).map(p => [p.id,
            (p.includesOcclusion?.() ? 'o' : '') + (p.includesBounce?.() ? 'b' : '') + (p.specularOcclusion?.() ? 's' : '') +
            (p.fragmentSample ? 'e' : '') + (p.fragmentOcclusion ? 'v' : ''), p.cacheKey?.() ?? ''])),
        uuid: 'GIComposer',
        isCompatible: (material: IMaterial) => (material as PhysicalMaterial).isPhysicalMaterial,
    }
}
