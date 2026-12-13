import {IMaterial, MaterialExtension, PhysicalMaterial, shaderReplaceString, ThreeViewer} from 'threepipe'

/**
 * A source of the environment light of a material (the diffuse light from the environment map, three.js's
 * `iblIrradiance`), registered with the {@link GIComposer}: a lightmap, real-time environment shadows, SSGI with
 * environment sampling.
 */
export interface GIEnvProvider {
    /** Unique id; becomes part of a define, so letters, digits and `_` only. */
    id: string
    /** Higher wins where several providers have a value for the same pixel. */
    priority: number
    /** True while the provider adds its code to the materials (a change recompiles them). */
    isActive(): boolean
    /** Its value already holds the occlusion of the scene (the material should not darken it again by an AO). */
    includesOcclusion: boolean
    /** Its value already holds the bounce light from other surfaces (screen-space bounce would count it twice). */
    includesBounce(): boolean
    /** Scales the environment reflection by its value / the open-sky irradiance (specular occlusion). */
    specularOcclusion(): boolean
    /** Fragment declarations (uniforms, varyings, functions). */
    fragmentPars: string
    /**
     * Fragment statements that write `giEnvSample` (vec4: rgb the irradiance, a > 0.01 where the provider has a value
     * for this pixel). `iblIrradiance` holds the open environment.
     */
    fragmentSample: string
    /** Vertex declarations and statements (after `#include <uv_vertex>`), if the provider needs varyings. */
    vertexPars?: string
    vertexMain?: string
    /** Uniforms of the provider's code. */
    uniforms?: Record<string, () => {value: any}>
    /** Called for each object before it renders with a material that has the provider's code. */
    onObjectRender?: MaterialExtension['onObjectRender']
    /** Extra part of the material cache key (anything that changes the code beyond isActive). */
    cacheKey?(): string
}

/**
 * Combines the environment light of several GI modules in one material patch.
 *
 * Each module registers a {@link GIEnvProvider}; the composer adds one block of shader code after
 * `#include <lights_fragment_maps>`:
 * - the environment light of a pixel comes from the active provider with the highest priority that has a value for
 *   it, else it stays three.js's IBL;
 * - where a provider gives it, the environment reflection is scaled by that light / the open-sky light (specular
 *   occlusion), if the provider asks for it;
 * - `giEnvOwned` (1 where a provider gave the light and it includes the occlusion) and `giBounceOwned` (1 where it
 *   also includes the bounce light) tell later patches (SSGI's) to skip their occlusion or bounce there.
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
    private _registered = false
    // the uniforms of all providers (one object, updated in place: the material extension keeps a reference to it)
    private _uniforms: Record<string, () => {value: any}> = {}

    private constructor(private _viewer: ThreeViewer) {}

    /** The registered providers, highest priority first. */
    get providers(): readonly GIEnvProvider[] {
        return this._providers
    }

    register(p: GIEnvProvider) {
        if (this._providers.includes(p)) return
        this._providers.push(p)
        this._providers.sort((a, b) => b.priority - a.priority)
        Object.assign(this._uniforms, p.uniforms ?? {})
        if (!this._registered) {
            this._viewer.assetManager.materials.registerMaterialExtension(this.materialExtension)
            this._registered = true
        }
        this.setDirty()
    }

    unregister(p: GIEnvProvider) {
        const i = this._providers.indexOf(p)
        if (i < 0) return
        this._providers.splice(i, 1)
        for (const k of Object.keys(p.uniforms ?? {})) delete this._uniforms[k]
        if (!this._providers.length && this._registered) {
            this._viewer.assetManager.materials.unregisterMaterialExtension(this.materialExtension)
            this._registered = false
        }
        this.setDirty()
    }

    /** Recompiles the materials when a provider's activity or code changes. */
    setDirty() {
        this.materialExtension.setDirty?.()
        this._viewer.setDirty()
    }

    private _active() {
        return this._providers.filter(p => p.isActive())
    }

    readonly materialExtension: MaterialExtension = {
        extraUniforms: this._uniforms,
        extraDefines: {
            ['GI_COMPOSER']: () => this._active().length ? 1 : undefined,
        },
        shaderExtender: (shader) => {
            if (!shader.defines?.GI_COMPOSER) return
            // the declarations go in also with no active provider (the define and the providers can differ until the
            // material recompiles), since later patches (SSGI's) read them
            const active = this._active()
            const vPars = active.map(p => p.vertexPars ?? '').join('\n')
            const vMain = active.map(p => p.vertexMain ?? '').join('\n')
            if (vPars) shader.vertexShader = shaderReplaceString(shader.vertexShader, 'void main()', vPars + '\n', {prepend: true})
            if (vMain) shader.vertexShader = shaderReplaceString(shader.vertexShader, '#include <uv_vertex>', '\n' + vMain + '\n', {append: true})
            const fPars = active.map(p => p.fragmentPars).join('\n')
            shader.fragmentShader = shaderReplaceString(shader.fragmentShader, 'void main()', fPars + '\n', {prepend: true})
            const blocks = active.map(p => `
    if (giEnvSet < 0.5) { // ${p.id}
        vec4 giEnvSample = vec4(0.0);
        ${p.fragmentSample}
        if (giEnvSample.a > 0.01) {
            iblIrradiance = giEnvSample.rgb;
            giEnvOwned = ${p.includesOcclusion ? '1.0' : '0.0'};
            giBounceOwned = ${p.includesBounce() ? '1.0' : '0.0'};
            giSpecOcclusion = ${p.specularOcclusion() ? '1.0' : '0.0'};
            giEnvSet = 1.0;
        }
    }`).join('\n')
            shader.fragmentShader = shaderReplaceString(shader.fragmentShader, '#include <lights_fragment_maps>', `
// GI composer: the environment light from the GI modules (GIComposer.ts)
float giEnvOwned = 0.0, giBounceOwned = 0.0;
#if defined( RE_IndirectDiffuse ) && defined( USE_ENVMAP )
{
    vec3 giOpenSky = iblIrradiance;
    float giSpecOcclusion = 0.0, giEnvSet = 0.0;
${blocks}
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
`, {append: true})
        },
        onObjectRender: (object, material, renderer) => {
            for (const p of this._providers) if (p.isActive()) p.onObjectRender?.(object, material, renderer)
        },
        computeCacheKey: () => 'gic' + this._active().map(p => p.id + (p.includesOcclusion ? 'o' : '') + (p.includesBounce() ? 'b' : '') + (p.specularOcclusion() ? 's' : '') + (p.cacheKey?.() ?? '')).join(','),
        // The define stays on a material after the extension is removed (the last provider unregisters), and the code
        // that declares giEnvOwned is gone then: remove it, so the material compiles without the composer again.
        onUnregister: (material) => {
            if (material.defines?.GI_COMPOSER === undefined) return
            delete material.defines.GI_COMPOSER
            material.needsUpdate = true
        },
        uuid: 'GIComposer',
        isCompatible: (material: IMaterial) => (material as PhysicalMaterial).isPhysicalMaterial,
    }
}
