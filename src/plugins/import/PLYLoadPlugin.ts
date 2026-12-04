import {ILoader, Importer} from '../../assetmanager'
import {PLYLoader} from 'three/examples/jsm/loaders/PLYLoader.js'
import {AnyOptions} from 'ts-browser-helpers'
import {BufferGeometry, Color, Mesh, Points, PointsMaterial} from 'three'
import {PhysicalMaterial} from '../../core'
import {estimatePointSize, PointCloudLoadOptions} from '../../three/utils/points'
import {BaseImporterPlugin} from '../base/BaseImporterPlugin'

/**
 * Adds support for loading `.ply`, `text/plain+ply` files and data uris.
 * A file with faces is a mesh; a file with only vertices (a scan) is a point cloud, sized by {@link PointCloudLoadOptions}.
 * @category Plugins
 */
export class PLYLoadPlugin extends BaseImporterPlugin {
    public static readonly PluginType = 'PLYLoadPlugin'
    protected _importer = new Importer(class extends PLYLoader implements ILoader {
        transform(res: BufferGeometry, options: AnyOptions & PointCloudLoadOptions): Mesh|Points|undefined {
            if (!res) return undefined
            // PLYLoader sets an index only when the file has faces
            if (!res.index) {
                return new Points(res, new PointsMaterial({
                    size: options.pointSize ?? estimatePointSize(res),
                    vertexColors: res.hasAttribute('color'),
                }))
            }
            if (!res.attributes?.normal) res.computeVertexNormals()
            // todo set mesh name from options/path
            return new Mesh(res, new PhysicalMaterial({
                color: new Color(1, 1, 1),
                vertexColors: res.hasAttribute('color'),
            }))
        }
    }, ['ply'], ['text/plain+ply'], false)
}
