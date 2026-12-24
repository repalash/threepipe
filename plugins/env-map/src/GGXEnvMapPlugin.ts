import {
    AViewerPluginSync,
    CubeReflectionMapping,
    CubeRefractionMapping,
    EquirectangularReflectionMapping,
    EquirectangularRefractionMapping,
    IMaterial,
    ITexture,
    MaterialExtension,
    onChange,
    serialize,
    Texture,
    ThreeViewer,
    uiDropdown,
    uiFolderContainer,
    uiToggle,
    updateMaterialDefines,
    WebGLCubeRenderTarget,
} from 'threepipe'
import {GGXEnvMapGenerator} from './GGXEnvMapGenerator'
import {patchEnvMapShader} from './shaders'

const mappings: number[] = [CubeReflectionMapping, CubeRefractionMapping, EquirectangularReflectionMapping, EquirectangularRefractionMapping]

/** A filtered map (17 MB for a 2k one) is removed when no material was drawn with it for this many frames */
const UNUSED_FRAMES = 120

interface FilteredMap {
    target: WebGLCubeRenderTarget
    version: string
    /** the last frame it was used in */
    frame: number
    onDispose: () => void
}

/**
 * Lights the physical materials with a GGX-filtered cube map in place of three.js's own filtered map (PMREM).
 *
 * The highlights of rough surfaces get the shape of the GGX lobe that the materials have for lights, where three.js r168
 * blurs the map with approximate Gaussians, and a reflection is one texture lookup in place of two.
 * The environment maps themselves are not changed: disable or remove the plugin and the materials are as before.
 * @category Plugins
 */
@uiFolderContainer('GGX Environment')
export class GGXEnvMapPlugin extends AViewerPluginSync {
    public static readonly PluginType = 'GGXEnvMapPlugin'

    @uiToggle('Enabled')
    @onChange(GGXEnvMapPlugin.prototype.setDirty)
    @serialize() enabled = true

    /**
     * Samples for each texel when a map is filtered (once for a map, not every frame). 1024 is closer to the exact result
     * for low roughness and small bright lights, and takes four times as long.
     */
    @uiDropdown('Samples', [128, 256, 512, 1024].map(value => ({label: String(value), value})))
    @onChange(GGXEnvMapPlugin.prototype._samplesChanged)
    @serialize() samples = 256

    private _generator?: GGXEnvMapGenerator
    private _maps = new Map<Texture, FilteredMap>()
    private _wanted = new Set<Texture>()
    private _frame = 0
    private _uniforms = {
        ggxEnvMap: {value: null as Texture | null},
        ggxEnvMapMaxLod: {value: 0},
    }

    constructor(enabled = true, samples = 256) {
        super()
        this.enabled = enabled
        this.samples = samples
    }

    readonly materialExtension: MaterialExtension = {
        extraUniforms: this._uniforms,
        shaderExtender: (shader, material) => {
            if (material.defines?.GGX_ENV_MAP) shader.fragmentShader = patchEnvMapShader(shader.fragmentShader)
        },
        computeCacheKey: material => material.defines?.GGX_ENV_MAP ? 'ggx' : 'pmrem',
        ownedDefines: ['GGX_ENV_MAP'],
        // not onObjectRender: the event has the scene that is drawn, which can be another one (material previews)
        onRegister: material => material.addEventListener('beforeRender', this._beforeRender),
        onUnregister: material => material.removeEventListener('beforeRender', this._beforeRender),
        isCompatible: material => (material as any).isMeshStandardMaterial,
    }

    setDirty() {
        if (this._viewer) this._viewer.setDirty()
    }

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        viewer.addEventListener('preRender', this._preRender)
        viewer.addEventListener('postRender', this._postRender)
        viewer.materialManager.registerMaterialExtension(this.materialExtension)
        viewer.setDirty()
    }

    onRemove(viewer: ThreeViewer) {
        viewer.removeEventListener('preRender', this._preRender)
        viewer.removeEventListener('postRender', this._postRender)
        viewer.materialManager.unregisterMaterialExtension(this.materialExtension)
        this._clear()
        super.onRemove(viewer)
    }

    dispose() {
        this._clear()
        super.dispose()
    }

    /** The filtered map for an environment map, undefined when there is none (yet). */
    getFilteredMap(texture: ITexture | Texture): WebGLCubeRenderTarget | undefined {
        return this._maps.get(texture as Texture)?.target
    }

    private _beforeRender = ({target, scene}: {target: IMaterial, scene?: any}) => {
        // the map that three.js uses for the material (WebGLRenderer, getProgram)
        const slot = target.userData?.envMapSlotKey
        const texture: Texture | null = (target as any).envMap || slot && scene?.textureSlots?.[slot] || scene?.environment
        let map: FilteredMap | undefined
        if (texture && !this.isDisabled()) {
            map = this._maps.get(texture)
            // not filtered yet: this frame is with three.js's map, and it is filtered after it (_postRender)
            if (map) map.frame = this._frame
            else this._wanted.add(texture)
        }
        this._uniforms.ggxEnvMap.value = map?.target.texture ?? null
        this._uniforms.ggxEnvMapMaxLod.value = map ? GGXEnvMapGenerator.MaxLod(map.target.width) : 0
        updateMaterialDefines({['GGX_ENV_MAP']: map ? 1 : undefined}, target)
    }

    private _preRender = () => {
        if (!this._viewer || this.isDisabled()) return
        this._frame++
        for (const [texture, map] of [...this._maps]) {
            if (this._frame - map.frame > UNUSED_FRAMES) this._remove(texture)
            else this._update(texture) // when it changed
        }
        const environment = this._viewer.scene.environment
        if (environment) this._update(environment as Texture)
    }

    private _postRender = () => {
        if (!this._wanted.size) return
        let added = false
        for (const texture of this._wanted) added = this._update(texture) || added
        this._wanted.clear()
        if (added) this._viewer?.setDirty()
    }

    /** Filters the map when it is new or changed. Returns whether it did. */
    private _update(texture: Texture): boolean {
        if (!texture.isTexture || !mappings.includes(texture.mapping)) return false
        const cube = (texture as any).isCubeTexture
        const image = texture.image as any
        if (cube ? image?.length !== 6 || !image[0] : !(image?.height > 0)) return false // not loaded yet
        const version = `${texture.version}_${(texture as any).pmremVersion ?? 0}`
        const map = this._maps.get(texture)
        if (map?.version === version) return false
        this._generator ??= new GGXEnvMapGenerator(this._viewer!.renderManager.webglRenderer, this.samples)
        const target = this._generator.generate(texture, map?.target)
        if (map) {
            map.target = target
            map.version = version
            return true
        }
        const onDispose = () => this._remove(texture)
        texture.addEventListener('dispose', onDispose)
        this._maps.set(texture, {target, version, onDispose, frame: this._frame})
        return true
    }

    private _remove(texture: Texture) {
        const map = this._maps.get(texture)
        if (!map) return
        texture.removeEventListener('dispose', map.onDispose)
        this._viewer?.renderManager.disposeTarget(map.target as any)
        this._maps.delete(texture)
    }

    protected _samplesChanged() {
        if (!this._viewer) return
        this._generator?.dispose()
        this._generator = undefined
        for (const map of this._maps.values()) map.version = '' // filtered again in the next frame
        this.setDirty()
    }

    private _clear() {
        for (const map of [...this._maps.keys()]) this._remove(map)
        this._wanted.clear()
        this._uniforms.ggxEnvMap.value = null
        this._generator?.dispose()
        this._generator = undefined
    }
}
