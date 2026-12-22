import {IMaterial, MaterialExtension, PhysicalMaterial, shaderReplaceString, ThreeViewer} from 'threepipe'

/**
 * Indirect light of a GI module, registered with the {@link GIComposer}.
 * Gives the environment light (`fragmentSample`), its occlusion (`fragmentOcclusion`), or both.
 * Call {@link GIComposer.setDirty} when any of the values or flags change.
 */
export interface GIEnvProvider {
    /** Unique id (letters, digits and `_`) */
    id: string
    /** Higher wins when multiple providers have a value for a pixel */
    priority: number
    isActive(): boolean
    /** Fragment declarations (uniforms, varyings, functions) */
    fragmentPars?: string
    /**
     * Fragment code that writes `giEnvSample` (rgb: irradiance, a > 0.01 where there is a value).
     */
    fragmentSample?: string
    /** Environment light includes occlusion (AO is skipped) */
    includesOcclusion?(): boolean
    /** Environment light includes bounce (SSGI bounce is skipped) */
    includesBounce?(): boolean
    /** Scale the environment reflection by environment light / open-sky irradiance */
    specularOcclusion?(): boolean
    /**
     * Fragment code that writes `giOccSample` (x: diffuse visibility, y: specular visibility). Minimum of all providers is used.
     */
    fragmentOcclusion?: string
    /** Vertex declarations and code (after `#include <uv_vertex>`) */
    vertexPars?: string
    vertexMain?: string
    uniforms?: NonNullable<MaterialExtension['extraUniforms']>
    onObjectRender?: MaterialExtension['onObjectRender']
    /** Extra material cache key */
    cacheKey?(): string
    appliesTo?(material: IMaterial): boolean
}

/**
 * Combines the indirect light of multiple GI modules in one material extension.
 * Each module registers a {@link GIEnvProvider}. One composer per viewer, see {@link GIComposer.Get}.
 */
export class GIComposer {
    private static _instances = new WeakMap<ThreeViewer, GIComposer>()

    static Get(viewer: ThreeViewer): GIComposer {
        let c = this._instances.get(viewer)
        if (!c) {
            c = new GIComposer(viewer)
            this._instances.set(viewer, c)
        }
        return c
    }

    private _providers: GIEnvProvider[] = []
    // uniforms of all providers, updated in place
    private _uniforms: NonNullable<MaterialExtension['extraUniforms']> = {}
    // uniforms and code at the last setDirty, the materials take them only when compiling
    private _bound = new Map<string, unknown>()
    private _code = new Map<string, string>()
    private _gen = 0

    private constructor(private _viewer: ThreeViewer) {}

    /** Highest priority first */
    get providers(): readonly GIEnvProvider[] {
        return this._providers
    }

    register(p: GIEnvProvider) {
        if (this._providers.includes(p)) return
        this._providers.push(p)
        // again for every provider, in case it was removed (like with clearExtensions)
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
     * Recompile the materials, call when anything in a provider changes
     */
    setDirty() {
        this._providers.sort((a, b) => b.priority - a.priority)
        for (const k of Object.keys(this._uniforms)) delete this._uniforms[k]
        for (const p of this._providers) Object.assign(this._uniforms, p.uniforms ?? {})
        const bound = new Map<string, unknown>(Object.entries(this._uniforms))
        const code = new Map(this._providers.map(p => [p.id, [p.fragmentPars, p.fragmentSample, p.fragmentOcclusion, p.vertexPars, p.vertexMain].join('\n')]))
        // any uniform added, removed or replaced, or code changed: recompile
        if (!sameEntries(bound, this._bound) || !sameEntries(code, this._code)) this._gen++
        this._bound = bound
        this._code = code
        this.materialExtension.setDirty?.()
        this._viewer.setDirty()
    }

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
            // globals are added even without a provider for this material, SSGI reads them
            const active = this._active(material as IMaterial)
            const vPars = active.map(p => p.vertexPars ?? '').join('\n')
            const vMain = active.map(p => p.vertexMain ?? '').join('\n')
            if (vPars) shader.vertexShader = shaderReplaceString(shader.vertexShader, 'void main()', vPars + '\n', {prepend: true})
            if (vMain) shader.vertexShader = shaderReplaceString(shader.vertexShader, '#include <uv_vertex>', '\n' + vMain + '\n', {append: true})
            const fPars = active.map(p => p.fragmentPars ?? '').join('\n')
            shader.fragmentShader = shaderReplaceString(shader.fragmentShader, 'void main()', `
// GIComposer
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
            // not after lights_fragment_maps, AnisotropyPlugin replaces that
            shader.fragmentShader = shaderReplaceString(shader.fragmentShader, '#include <lights_fragment_end>', `
// GIComposer
#if defined( RE_IndirectDiffuse )
{
    vec3 giOpenSky = iblIrradiance;
    float giSpecOcclusion = 0.0, giEnvSet = 0.0;
${envBlocks}
#if defined( RE_IndirectSpecular )
    if (giEnvSet > 0.5 && giSpecOcclusion > 0.5) {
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
            // occlusion when SSGI is not there. Not after aomap_fragment, SSAOPlugin replaces that
            if (occBlocks && shader.fragmentShader.includes('vec3 totalDiffuse =')) {
                shader.fragmentShader = shaderReplaceString(shader.fragmentShader, 'vec3 totalDiffuse =', `
#if !defined(SSRTAO_ENABLED) || SSRTAO_ENABLED < 1
reflectedLight.indirectDiffuse *= giOcclusion;
#if defined( USE_CLEARCOAT )
clearcoatSpecularIndirect *= giSpecVisibility;
#endif
#if defined( USE_SHEEN )
sheenSpecularIndirect *= giOcclusion;
#endif
reflectedLight.indirectSpecular *= giSpecVisibility;
#endif
`, {prepend: true})
            }
        },
        onObjectRender: (object, material, renderer) => {
            for (const p of this._providers) {
                if (p.onObjectRender && p.isActive() && (!p.appliesTo || p.appliesTo(material))) p.onObjectRender(object, material, renderer)
            }
        },
        computeCacheKey: (material) => 'gic' + this._gen + JSON.stringify(this._active(material as IMaterial).map(p => [p.id,
            (p.includesOcclusion?.() ? 'o' : '') + (p.includesBounce?.() ? 'b' : '') + (p.specularOcclusion?.() ? 's' : '') +
            (p.fragmentSample ? 'e' : '') + (p.fragmentOcclusion ? 'v' : ''), p.cacheKey?.() ?? ''])),
        uuid: 'GIComposer',
        isCompatible: (material: IMaterial) => (material as PhysicalMaterial).isPhysicalMaterial,
    }
}

function sameEntries<T>(a: Map<string, T>, b: Map<string, T>) {
    if (a.size !== b.size) return false
    for (const [k, v] of a) if (!b.has(k) || b.get(k) !== v) return false
    return true
}
