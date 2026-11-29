import {
    AViewerPluginEventMap,
    AViewerPluginSync,
    AssetExporterEventMap,
    Importer,
    IObject3D,
    Object3D,
    onChange,
    serialize,
    ThreeViewer,
    Timer,
    uiFolderContainer,
    uiSlider,
    uiToggle,
} from 'threepipe'
import {SparkRenderer} from '@sparkjsdev/spark'
import {GaussianSplatLoader} from './GaussianSplatLoader'
import {isSplatMesh} from './splatObject'

/**
 * Renders [3D Gaussian Splatting](https://repo-sam.inria.fr/fungraph/3d-gaussian-splatting/) files with
 * [Spark](https://sparkjs.dev) and loads them: `.spz`, `.splat`, `.ksplat`, `.sog` and splat `.ply` files (see
 * {@link GaussianSplatLoader}). Splats are sorted with the meshes of the scene (depth test on, no depth write).
 *
 * The plugin adds one Spark `SparkRenderer` to the viewer's scene (in the root, not saved, not pickable, not in the
 * bounds, the GBuffer or the depth buffer). Spark updates the splats when the viewer renders, and generates and sorts
 * them again only when the camera or a splat object changed; a sort (in a worker) renders the viewer again when it ends.
 * So the viewer stops rendering when nothing changes, and `ProgressivePlugin` converges after the last sort.
 *
 * The settings of the renderer are the plugin's properties, saved with the plugin and shown in its UI.
 *
 * Add it before `PLYLoadPlugin` to load splat `.ply` files with it: the first importer of an extension loads the file.
 * Its loader also loads the other `.ply` files, as `PLYLoadPlugin` does.
 *
 * @category Plugins
 */
@uiFolderContainer('Gaussian Splatting')
export class GaussianSplattingPlugin extends AViewerPluginSync<AViewerPluginEventMap> {
    public static readonly PluginType = 'GaussianSplattingPlugin'
    /**
     * The type of the previous plugin of this package: saved configs and `getPlugin('ThreeGaussianSplatPlugin')` find this one.
     */
    public static readonly OldPluginType = 'ThreeGaussianSplatPlugin'

    /**
     * Render the splats. When `false`, the splats are hidden and not updated.
     */
    @uiToggle('Enabled')
    @serialize()
    @onChange(GaussianSplattingPlugin.prototype._refreshEnabled)
        enabled = true

    dependencies = []

    /**
     * File extensions loaded by the plugin. `.rad` (Spark's paged level of detail format) is not in the list: Spark loads
     * it from a URL in pages, not from the bytes of a file.
     */
    static readonly FILE_EXTENSIONS = ['spz', 'splat', 'ksplat', 'sog', 'ply']

    // region settings (SparkRenderer options, Spark's defaults)

    /**
     * Largest distance from its center at which a splat is drawn, in standard deviations.
     * Values from `sqrt(4)` to `sqrt(9)` look good; smaller is faster.
     */
    @uiSlider('Max std dev', [1, 4], 0.01)
    @serialize()
    @onChange(GaussianSplattingPlugin.prototype._applySettings)
        maxStdDev = Math.sqrt(8)

    /**
     * Splats with a lower alpha are not drawn.
     */
    @uiSlider('Min alpha', [0, 0.1], 0.0001)
    @serialize()
    @onChange(GaussianSplattingPlugin.prototype._applySettings)
        minAlpha = 0.5 / 255

    /**
     * Sort the splats by their distance to the camera (`true`) or by their depth along the view direction.
     */
    @uiToggle('Sort radial')
    @serialize()
    @onChange(GaussianSplattingPlugin.prototype._applySettingsAndUpdate)
        sortRadial = true

    /**
     * Gaussian falloff of a splat: 1 is a Gaussian, 0 a flat disc.
     */
    @uiSlider('Falloff', [0, 1], 0.01)
    @serialize()
    @onChange(GaussianSplattingPlugin.prototype._applySettings)
        falloff = 1

    /**
     * Blur added to the projected 2D size of each splat, in pixels squared (anti-aliasing, as in the 3DGS reference
     * renderer).
     */
    @uiSlider('Blur amount', [0, 2], 0.01)
    @serialize()
    @onChange(GaussianSplattingPlugin.prototype._applySettings)
        blurAmount = 0.3

    /**
     * Blur added before the opacity is adjusted for {@link blurAmount} (as in Mip-Splatting). 0 for most files.
     */
    @uiSlider('Pre-blur amount', [0, 2], 0.01)
    @serialize()
    @onChange(GaussianSplattingPlugin.prototype._applySettings)
        preBlurAmount = 0

    /**
     * Scale of the focal length used to size the splats on screen. 1 is correct; other values make splats sharper or
     * softer.
     */
    @uiSlider('Focal adjustment', [0.1, 4], 0.01)
    @serialize()
    @onChange(GaussianSplattingPlugin.prototype._applySettings)
        focalAdjustment = 1

    /**
     * Use the level of detail of splats that have one (loaded with the `lod` import option, or a `.rad` file).
     */
    @uiToggle('Level of detail')
    @serialize()
    @onChange(GaussianSplattingPlugin.prototype._applySettingsAndUpdate)
        enableLod = true

    /**
     * Scale of the number of splats drawn with level of detail (Spark's default count depends on the device).
     */
    @uiSlider('LoD splat scale', [0.1, 4], 0.01)
    @serialize()
    @onChange(GaussianSplattingPlugin.prototype._applySettingsAndUpdate)
        lodSplatScale = 1

    // endregion

    protected _spark?: SparkRenderer

    /**
     * The Spark renderer of the viewer, while the plugin is added. Use it for Spark settings that the plugin does not
     * have, and call `viewer.setDirty()` after a change.
     */
    get spark(): SparkRenderer | undefined {
        return this._spark
    }

    protected _importer = new Importer(GaussianSplatLoader, GaussianSplattingPlugin.FILE_EXTENSIONS, [], true)

    constructor(enabled = true) {
        super()
        this.enabled = enabled
    }

    onAdded(viewer: ThreeViewer): void {
        super.onAdded(viewer)
        const spark = new SparkRenderer({
            renderer: viewer.renderManager.webglRenderer,
            // Spark updates the splats in its onBeforeRender, once per render, and generates and sorts them again only
            // when the camera or a splat changed. Its `update()` always generates and sorts again, and the end of the
            // sort calls onDirty: calling it each frame renders forever
            autoUpdate: true,
            onDirty: this._onSparkDirty,
            // Spark 2.4 advances its timer (the `time` of dyno effects) only when one is passed in (`ownsTimer =
            // !!options.timer`, spark.module.js 12304, 12522): without it, time stays 0. A timer of its own, not the
            // renderer's, which the composer already advances
            timer: new Timer(),
        })
        spark.name = 'SparkRenderer'
        spark.userData.userSelectable = false
        spark.userData.bboxVisible = false
        spark.userData.autoRegisterInManager = false
        spark.castShadow = false
        spark.receiveShadow = false
        const mat = spark.material
        // Spark's raw ShaderMaterial (allowOverride false) would draw its colors into the depth and normal targets
        mat.userData.renderToGBuffer = false
        mat.userData.renderToDepth = false
        mat.userData.pluginsDisabled = true
        mat.userData.autoRegisterInManager = false
        this._spark = spark
        this._copySettings()
        this._refreshEnabled()
        viewer.scene.addObject(spark, {addToRoot: true})

        viewer.assetManager.importer.addImporter(this._importer)
        viewer.assetManager.exporter.addEventListener('exportFile', this._onExportFile)
        if (viewer.getPlugin('PLYLoadPlugin'))
            viewer.console.warn('GaussianSplattingPlugin: added after PLYLoadPlugin, which loads all .ply files. Add GaussianSplattingPlugin first to load splat .ply files')
    }

    onRemove(viewer: ThreeViewer): void {
        viewer.assetManager.importer.removeImporter(this._importer)
        viewer.assetManager.exporter.removeEventListener('exportFile', this._onExportFile)
        const spark = this._spark
        if (spark) {
            this._spark = undefined
            spark.removeFromParent()
            // Spark's dispose frees its geometry, material, textures, targets and workers
            spark.dispose()
        }
        super.onRemove(viewer)
    }

    protected _onSparkDirty = () => {
        this._viewer?.setDirty(this)
    }

    /**
     * Called by `disable(key)` and `enable(key)` (and the `enabled` toggle): shows or hides the splats.
     */
    setDirty() {
        this._refreshEnabled()
    }

    protected _refreshEnabled() {
        if (this._spark) this._spark.visible = !this.isDisabled()
        this._viewer?.setDirty(this)
    }

    protected _applySettings() {
        this._copySettings()
        this._viewer?.setDirty(this)
    }

    protected _copySettings() {
        const spark = this._spark
        if (!spark) return
        spark.maxStdDev = this.maxStdDev
        spark.minAlpha = this.minAlpha
        spark.sortRadial = this.sortRadial
        spark.falloff = this.falloff
        spark.blurAmount = this.blurAmount
        spark.preBlurAmount = this.preBlurAmount
        spark.focalAdjustment = this.focalAdjustment
        spark.enableLod = this.enableLod
        spark.enableDriveLod = this.enableLod
        spark.lodSplatScale = this.lodSplatScale
    }

    private _updating?: Promise<void>
    private _updateAgain = false

    /**
     * Apply the settings, and generate and sort the splats again: Spark's own update (when rendering) runs again only
     * when the camera or a splat changed, and these settings change the generated splats or their order.
     */
    protected _applySettingsAndUpdate() {
        this._copySettings()
        this.updateSplats()
    }

    /**
     * Generate and sort the splats again now, for the viewer's main camera (Spark's `update()`), and render. Needed only
     * after changing a Spark setting that the plugin does not have and that changes the splats or their order.
     * One at a time: a call while an update runs runs one more update after it.
     */
    async updateSplats(): Promise<void> {
        if (this._updating) {
            this._updateAgain = true
            return this._updating
        }
        const spark = this._spark
        const viewer = this._viewer
        if (!spark || !viewer || this.isDisabled()) return
        this._updating = spark.update({scene: viewer.scene, camera: viewer.scene.mainCamera})
            .catch((e) => viewer.console.error('GaussianSplattingPlugin: update failed', e))
            .finally(() => {
                this._updating = undefined
                if (this._updateAgain) {
                    this._updateAgain = false
                    this.updateSplats()
                }
            })
        viewer.setDirty(this)
        return this._updating
    }

    private _warnedNotSaved = new WeakSet<object>()

    protected _onExportFile = (e: AssetExporterEventMap['exportFile']) => {
        if (e.state !== 'processing') return
        const obj = e.obj as IObject3D | undefined
        if (!(obj as Object3D)?.isObject3D) return
        obj!.traverse((o) => {
            if (!isSplatMesh(o) || o.userData.rootPath || this._warnedNotSaved.has(o)) return
            this._warnedNotSaved.add(o)
            this._viewer?.console.warn(`GaussianSplattingPlugin: the splats of "${o.name}" are not saved in the file, only splats loaded from a URL are (loaded again from it)`)
        })
    }
}
