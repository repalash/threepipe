import {BaseImporterPlugin, Importer, type ThreeViewer} from 'threepipe'
import {MaterialXLoader} from './MaterialXLoader'
import {MaterialXMaterialExtension} from './MaterialXMaterialExtension'

/**
 * Adds support for loading [MaterialX](https://materialx.org) documents (`.mtlx`, `application/x-materialx`) as
 * threepipe materials, see {@link MaterialXLoader}, and registers the {@link MaterialXMaterialExtension} that adds the
 * GLSL of procedural graphs to the materials.
 *
 * ```ts
 * viewer.addPluginSync(MaterialXPlugin)
 * const material = await viewer.load<PhysicalMaterial>('https://example.com/Brass.mtlx')
 * // a document with several materials
 * const materials = await viewer.assetManager.importer.import<PhysicalMaterial>('library.mtlx')
 * ```
 *
 * A `.mtlx` in a zip, or dropped with its textures, finds its textures by their paths relative to it.
 */
export class MaterialXPlugin extends BaseImporterPlugin {
    public static readonly PluginType = 'MaterialXPlugin'
    protected _importer = new Importer<MaterialXLoader>(MaterialXLoader, ['mtlx'], ['application/x-materialx'], true, (l, assetImporter) => {
        if (l) l.importer = assetImporter // it loads the textures
        return l
    })

    /** Adds the generated code of the materials with procedural graphs */
    readonly materialExtension = new MaterialXMaterialExtension()

    private _viewer?: ThreeViewer
    private _lastTime = 0

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        this._viewer = viewer
        viewer.assetManager.materials.registerMaterialExtension(this.materialExtension)
        viewer.addEventListener('preFrame', this._preFrame)
    }

    onRemove(viewer: ThreeViewer) {
        viewer.removeEventListener('preFrame', this._preFrame)
        viewer.assetManager.materials.unregisterMaterialExtension(this.materialExtension)
        this._viewer = undefined
        super.onRemove(viewer)
    }

    /**
     * The `time` node is the time of the viewer timeline (seconds), the `frame` node counts the frames in which the
     * timeline time changed. A frame is rendered when they change and a material rendered last frame reads them.
     */
    private _preFrame = () => {
        const viewer = this._viewer
        if (!viewer) return
        const ext = this.materialExtension
        const time = viewer.timeline.time
        ext.timeUniform.value = time
        if (time === this._lastTime) return
        this._lastTime = time
        ext.frameUniform.value++
        if (ext.usesTime) {
            ext.usesTime = false // set again when such a material is rendered
            viewer.setDirty(this)
        }
    }
}
