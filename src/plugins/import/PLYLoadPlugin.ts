import {ILoader, Importer} from '../../assetmanager'
import {PLYLoader} from 'three/examples/jsm/loaders/PLYLoader.js'
import {AnyOptions} from 'ts-browser-helpers'
import {BufferGeometry, Color, Mesh, Points} from 'three'
import {PhysicalMaterial, PointsMaterial2} from '../../core'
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
        parse(data: ArrayBuffer | string): BufferGeometry {
            const geometry = super.parse(data)
            // whether the file has faces, from its header: the geometry can't tell, PLYLoader drops the index of a mesh
            // with per face texture coordinates or colours (toNonIndexed)
            const faces = plyFaceCount(data)
            if (faces === undefined ? geometry.index : faces > 0) geometriesWithFaces.add(geometry)
            return geometry
        }
        transform(res: BufferGeometry, options: AnyOptions & PointCloudLoadOptions): Mesh|Points|undefined {
            if (!res) return undefined
            if (!geometriesWithFaces.has(res) && !res.index) {
                return new Points(res, new PointsMaterial2({
                    size: options.pointSize ?? estimatePointSize(res),
                    sizeMode: 'world',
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

const geometriesWithFaces = new WeakSet<BufferGeometry>()

/**
 * The number of faces a PLY file declares (`element face <n>` in its header), 0 when it declares none, `undefined`
 * when the header can't be read. The header is ASCII in binary files too, before `end_header`.
 */
function plyFaceCount(data: ArrayBuffer | string): number | undefined {
    const start = typeof data === 'string' ? data.slice(0, 65536) :
        new TextDecoder().decode(new Uint8Array(data, 0, Math.min(data.byteLength, 65536)))
    const end = start.indexOf('end_header')
    if (!start.startsWith('ply') || end < 0) return undefined
    const face = /^element\s+face\s+(\d+)/m.exec(start.slice(0, end))
    return face ? parseInt(face[1]) : 0
}
