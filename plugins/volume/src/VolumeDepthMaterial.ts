import {
    BufferGeometry,
    Camera,
    Group,
    MeshDepthMaterial,
    NoBlending,
    Object3D,
    RGBADepthPacking,
    Scene,
    ShaderMaterial2,
    WebGLRenderer,
} from 'threepipe'
import type {VolumeMaterial} from './VolumeMaterial'
import {volumeColourDefines} from './VolumeGBufferMaterial'

/**
 * Draws an isosurface of a {@link VolumeMaterial} into a depth pass, like `DepthBufferPlugin`: the packed depth of
 * the first crossing instead of the box. Used by {@link VolumeObject} as its `customDepthMaterial` in iso mode, as
 * threepipe does for fat lines.
 *
 * It runs the ray march of the volume material, with its uniforms and its material extensions (a custom `volSample`
 * too), and writes the depth as `MeshDepthMaterial` does. The packing follows the override material of the pass that
 * draws it (`DepthBufferPlugin.depthPacking`), else {@link depthPacking}.
 *
 * @category Materials
 */
export class VolumeDepthMaterial extends ShaderMaterial2 {
    readonly isVolumeDepthMaterial = true

    /**
     * Depth packing when the pass has no `MeshDepthMaterial` override to take it from.
     */
    depthPacking: number = RGBADepthPacking

    constructor(readonly volumeMaterial: VolumeMaterial) {
        super({
            name: 'VolumeDepthMaterial',
            vertexShader: volumeMaterial.vertexShader,
            fragmentShader: volumeMaterial.fragmentShader,
            // shared: the volume material sets them for each draw
            uniforms: volumeMaterial.uniforms,
            blending: NoBlending,
            transparent: false,
            depthTest: true,
            depthWrite: true,
        })
        this._syncDefines(this.depthPacking)
    }

    private _syncDefines(packing: number) {
        const src = this.volumeMaterial.defines
        const d = this.defines as Record<string, any>
        let changed = false
        const want: Record<string, any> = {...src, VOL_DEPTH_OUTPUT: 1, DEPTH_PACKING: packing}
        for (const k of volumeColourDefines) delete want[k]
        for (const k of Object.keys(d)) if (!(k in want)) {
            delete d[k]
            changed = true
        }
        for (const [k, v] of Object.entries(want)) if (d[k] !== v) {
            d[k] = v
            changed = true
        }
        if (changed) this.needsUpdate = true
    }

    // the extensions of the volume material, which can replace the hooks of the march
    private _syncExtensions() {
        const src = this.volumeMaterial.materialExtensions ?? []
        const own = this.materialExtensions ?? []
        const extra = own.filter(e => !src.includes(e))
        if (extra.length) this.unregisterMaterialExtensions(extra)
        const missing = src.filter(e => !own.includes(e))
        if (missing.length) this.registerMaterialExtensions(missing)
    }

    onBeforeRender(renderer: WebGLRenderer, scene: Scene, camera: Camera, geometry: BufferGeometry, object: Object3D, group: Group) {
        // the uniforms of the march, for this target and camera
        this.volumeMaterial.onBeforeRender(renderer, scene, camera, geometry, object, group)
        this._syncExtensions()
        super.onBeforeRender(renderer, scene, camera, geometry, object, group)
        const o = scene.overrideMaterial as MeshDepthMaterial | null
        this._syncDefines(o?.isMeshDepthMaterial ? o.depthPacking : this.depthPacking)
        const vm = this.volumeMaterial
        this.side = vm.side
        this.clipping = vm.clipping
        this.clippingPlanes = vm.clippingPlanes
        this.clipIntersection = vm.clipIntersection
        this.depthTest = true
        this.depthWrite = true
        // the uniforms are shared with the volume material, which set them for this object: upload them for this draw
        // (two volumes drawn one after the other with this material would else keep the first one's)
        this.uniformsNeedUpdate = true
    }
}
