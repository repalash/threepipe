import {
    AViewerPluginEventMap,
    AViewerPluginSync,
    AssetExporterEventMap,
    GBufferPlugin,
    GLTFParser,
    GLTFWriter2,
    Importer,
    IObject3D,
    Object3D,
    onChange,
    serialize,
    ThreeViewer,
    Timer,
    uiDropdown,
    uiFolderContainer,
    uiSlider,
    uiToggle,
} from 'threepipe'
import {SparkRenderer} from '@sparkjsdev/spark'
import {GaussianSplatLoader} from './GaussianSplatLoader'
import {isSplatMesh} from './splatObject'
import {SplatGBufferMaterial} from './SplatGBufferMaterial'
import {
    canReadSplats,
    GLTFGaussianSplattingExport,
    GLTFGaussianSplattingImport,
    KHR_GAUSSIAN_SPLATTING,
    SplatGltfExportMode,
    splatGltfExportMode,
} from './gltfGaussianSplatting'

/**
 * Renders [3D Gaussian Splatting](https://repo-sam.inria.fr/fungraph/3d-gaussian-splatting/) files with
 * [Spark](https://sparkjs.dev) and loads them: `.spz`, `.splat`, `.ksplat`, `.sog` and splat `.ply` files, and `.rad`
 * files streamed with level of detail (see {@link GaussianSplatLoader}). Splats are sorted with the meshes of the scene (depth test on, no depth write).
 *
 * The plugin adds one Spark `SparkRenderer` to the viewer's scene (in the root, not saved, not pickable, not in the
 * bounds, the depth or the normals of the GBuffer). Spark updates the splats when the viewer renders, and generates and sorts
 * them again only when the camera or a splat object changed; a sort (in a worker) renders the viewer again when it ends.
 * So the viewer stops rendering when nothing changes, and `ProgressivePlugin` converges after the last sort.
 *
 * The settings of the renderer are the plugin's properties, saved with the plugin and shown in its UI.
 *
 * Tone mapping: splats are not tone mapped by default ({@link toneMapped}), as `KHR_gaussian_splatting` says, since their
 * colours are the display colours of the capture. The plugin depends on `GBufferPlugin` (added with it), whose flags tell
 * `TonemapPlugin` which pixels to leave out: the splats write their flags with a {@link SplatGBufferMaterial}.
 *
 * Add it before `PLYLoadPlugin` to load splat `.ply` files with it: the first importer of an extension loads the file.
 * Its loader also loads the other `.ply` files, as `PLYLoadPlugin` does.
 *
 * glTF: the plugin loads and writes the
 * [KHR_gaussian_splatting](https://github.com/KhronosGroup/glTF/tree/main/extensions/2.0/Khronos/KHR_gaussian_splatting)
 * extension ({@link GLTFGaussianSplattingImport}, {@link GLTFGaussianSplattingExport}). Which splat objects are written
 * with their splats, and which only with their URL, is set with {@link gltfExport}.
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

    dependencies = [GBufferPlugin]

    /**
     * File extensions loaded by the plugin. `.rad` (Spark's paged level of detail format) is streamed from its URL: Spark
     * fetches the pages of splats it needs for the view (see {@link GaussianSplatLoader}).
     */
    static readonly FILE_EXTENSIONS = ['spz', 'splat', 'ksplat', 'sog', 'ply', 'rad']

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
     * Use the level of detail of splats that have one (loaded with the `lod` import option, or a `.rad` file). When off,
     * the splats drawn of a `.rad` file stay as they are (Spark stops choosing splats for the view).
     */
    @uiToggle('Level of detail')
    @serialize()
    @onChange(GaussianSplattingPlugin.prototype._applySettingsAndUpdate)
        enableLod = true

    /**
     * Scale of the number of splats drawn with level of detail (Spark's default count depends on the device: 2.5M on a
     * desktop, 1M to 1.5M on a phone). For `.rad` files, more splats also means more pages fetched.
     */
    @uiSlider('LoD splat scale', [0.1, 4], 0.01)
    @serialize()
    @onChange(GaussianSplattingPlugin.prototype._applySettingsAndUpdate)
        lodSplatScale = 1

    // endregion

    /**
     * Tone map the splats like the rest of the scene. Off by default: `KHR_gaussian_splatting` defines splat colours as
     * display colours (`srgb_rec709_display`, `lin_rec709_display`), which tone mapping would change (about 12 levels
     * darker with the viewer's default tone mapping). The pixels where a splat has an alpha of at least
     * `SplatGBufferMaterial.alphaThreshold` (0.5) are left out of tone mapping, through the GBuffer flags of `GBufferPlugin`;
     * the soft edges of the splats are tone mapped with what is behind them.
     */
    @uiToggle('Tone mapped')
    @serialize()
    @onChange(GaussianSplattingPlugin.prototype._applyToneMapping)
        toneMapped = false

    /**
     * How splat objects are written to glTF and glb files (scenes saved by the editor too):
     * - `'auto'` (default): a splat object loaded from a URL is written as that URL (`userData.rootPath`) and loaded again
     *   from it; the others (loaded from a file, a blob or a data URL, or made in code) are written with their splats,
     *   as a `KHR_gaussian_splatting` primitive.
     * - `'always'`: all splat objects are written with their splats (the file does not need the URLs).
     * - `'url'`: only the URLs are written, splat objects without one are not saved (a warning on export).
     *
     * A splat object loaded with level of detail (the `lod` import option) keeps only Spark's level of detail tree, not
     * its splats, and a `.rad` file only the pages of splats of the view: they are written as their URL, or not saved
     * when they have none.
     */
    @uiDropdown('glTF export', ['auto', 'always', 'url'].map(label => ({label})))
    @serialize()
    @onChange(GaussianSplattingPlugin.prototype._refreshUi)
        gltfExport: SplatGltfExportMode = 'auto'

    protected _spark?: SparkRenderer
    protected _gBufferMaterial?: SplatGBufferMaterial

    /**
     * The Spark renderer of the viewer, while the plugin is added. Use it for Spark settings that the plugin does not
     * have, and call `viewer.setDirty()` after a change.
     */
    get spark(): SparkRenderer | undefined {
        return this._spark
    }

    protected _importer = new Importer(GaussianSplatLoader, GaussianSplattingPlugin.FILE_EXTENSIONS, [], true)

    /**
     * The `KHR_gaussian_splatting` glTF extension of the plugin, registered in the asset manager while the plugin is
     * added. The asset manager adds the import to the glTF loaders it creates after that, and the export to the glTF
     * exporter when it is created; neither is removed from a loader or an exporter that already has it when the plugin
     * is removed, so both check that the plugin is still added to that viewer and do nothing when it is not.
     */
    protected _makeGltfExtension(viewer: ThreeViewer) {
        const active = () => this._viewer === viewer
        const warn = (msg: string) => viewer.console.warn(msg)
        return {
            name: KHR_GAUSSIAN_SPLATTING,
            import: (parser: GLTFParser) => new GLTFGaussianSplattingImport(parser, active, warn),
            export: (writer: GLTFWriter2) => new GLTFGaussianSplattingExport(writer, () => active() ? this.gltfExport : undefined, warn),
        }
    }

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
        // Spark's ShaderMaterial (allowOverride false) would draw its colors into the depth and normal targets: no depth and
        // normals (no single depth for a blended splat; SSAO, SSR and depth of field do not see the splats), only the
        // flags, which the GBuffer pass draws with the splat GBuffer material (customGBufferMaterial) where splats are
        // opaque enough. The material is not registered in the material manager: no material extensions of plugins
        mat.userData.renderToGBuffer = false
        mat.userData.renderToDepth = false
        mat.userData.renderToFlags = true
        mat.userData.ssaoCastDisabled = true
        mat.userData.ssaoDisabled = true
        mat.userData.autoRegisterInManager = false
        this._spark = spark
        this._copySettings()
        this._applyToneMapping()
        this._refreshEnabled()
        viewer.scene.addObject(spark, {addToRoot: true})
        this._gBufferMaterial = new SplatGBufferMaterial(spark)
        ;(spark as Object3D as IObject3D).customGBufferMaterial = this._gBufferMaterial

        viewer.assetManager.importer.addImporter(this._importer)
        viewer.assetManager.exporter.addEventListener('exportFile', this._onExportFile)
        viewer.assetManager.registerGltfExtension(this._makeGltfExtension(viewer))
        if (viewer.getPlugin('PLYLoadPlugin'))
            viewer.console.warn('GaussianSplattingPlugin: added after PLYLoadPlugin, which loads all .ply files. Add GaussianSplattingPlugin first to load splat .ply files')
    }

    onRemove(viewer: ThreeViewer): void {
        viewer.assetManager.importer.removeImporter(this._importer)
        viewer.assetManager.exporter.removeEventListener('exportFile', this._onExportFile)
        viewer.assetManager.unregisterGltfExtension(KHR_GAUSSIAN_SPLATTING)
        const spark = this._spark
        if (spark) {
            this._spark = undefined
            // paged splats (.rad files) keep the pager of the renderer that drew them: they get the pager of the next
            // renderer only when they have none, so they would draw from this one after it is disposed
            const pager = spark.pager
            if (pager) viewer.scene.traverse((o) => {
                if (isSplatMesh(o) && o.paged?.pager === pager) {
                    o.paged.clear()
                    o.paged.pager = undefined
                }
            })
            spark.removeFromParent()
            ;(spark as Object3D as IObject3D).customGBufferMaterial = undefined
            // Spark's dispose frees its geometry, material, textures, targets and workers
            spark.dispose()
        }
        this._gBufferMaterial?.dispose()
        this._gBufferMaterial = undefined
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
        this._refreshUi()
    }

    protected _applySettings() {
        this._copySettings()
        this._viewer?.setDirty(this)
        this._refreshUi()
    }

    /**
     * {@link toneMapped} on Spark's material, read by `TonemapPlugin` for the GBuffer flags of the splats
     */
    protected _applyToneMapping() {
        const mat = this._spark?.material
        if (mat) mat.userData.gBufferData = {...mat.userData.gBufferData, tonemapEnabled: this.toneMapped}
        this._viewer?.setDirty(this)
        this._refreshUi()
    }

    /**
     * Refresh the plugin UI after a setting changed in code (or from a loaded config), as other plugins do in setDirty
     */
    protected _refreshUi() {
        this.uiConfig?.uiRefresh?.(true, 'postFrame')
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
        this._refreshUi()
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
            if (!isSplatMesh(o) || this._warnedNotSaved.has(o)) return
            const canRead = canReadSplats(o)
            if (splatGltfExportMode(o, this.gltfExport, canRead) !== 'none') return
            this._warnedNotSaved.add(o)
            this._viewer?.console.warn(`GaussianSplattingPlugin: the splats of "${o.name}" are not saved in the file: ${
                !canRead ? 'it has no splats that can be written (a splat object loaded with level of detail keeps only its level of detail tree, a .rad file only the pages of the view) and no URL' :
                    'it was not loaded from a URL and gltfExport is \'url\''}`)
        })
    }
}
