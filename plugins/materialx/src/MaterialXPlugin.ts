import {BaseImporterPlugin, Importer} from 'threepipe'
import {MaterialXLoader} from './MaterialXLoader'

/**
 * Adds support for loading [MaterialX](https://materialx.org) documents (`.mtlx`, `application/x-materialx`) as
 * threepipe materials, see {@link MaterialXLoader}.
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
}
