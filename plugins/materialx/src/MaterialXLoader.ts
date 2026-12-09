import {
    ClampToEdgeWrapping,
    FileLoader,
    type IAssetImporter,
    type ILoader,
    type IMaterial,
    type ImportAddOptions,
    type ITexture,
    Loader,
    LoaderUtils,
    MirroredRepeatWrapping,
    NearestFilter,
    NearestMipmapNearestFilter,
    NoColorSpace,
    PhysicalMaterial,
    RepeatWrapping,
    SRGBColorSpace,
    UnlitMaterial,
    type Wrapping,
} from 'threepipe'
import {MxDocument} from './MxDocument'
import {MxGraph, type MxNode} from './MxGraph'
import {type MxAddressMode, MxLifter} from './MxExpr'
import {mapSurface, mxSupportedSurfaces} from './surfaces'
import {type MxMaterialPlan, mxUvToThree, planMaterial, type MxTexExpr, texColorSpaceKind} from './MxBinder'

/**
 * Options of {@link MaterialXLoader}, passed as `materialx` in the import options:
 * `viewer.load('material.mtlx', {materialx: {material: 'Brass'}})`.
 */
export interface MaterialXImportOptions {
    /** Load only the material with this name (a `surfacematerial` element). Default: every material of the document. */
    material?: string
    /**
     * A factor on the displacement of the document (the `scale` of its `displacement` node, in scene units).
     * The visible depth depends on the size and the tessellation of the mesh: 0 turns it off.
     * @default 1
     */
    displacementFactor?: number
    /**
     * Resolves a file name of the document (with its `fileprefix`) to a url, before the default resolution relative to
     * the document and {@link MaterialXLoader.FileResolvers}. Return undefined for the default.
     */
    resolveFile?: (uri: string, documentUrl: string) => string | undefined
}

declare module 'threepipe' {
    interface ImportAddOptions {
        materialx?: MaterialXImportOptions
    }
}

/** What {@link MaterialXLoader.load} gives: the text of the document and its url (textures are relative to it) */
export interface MaterialXFile {
    text: string
    url: string
}

const absoluteUrl = /^[a-z][a-z0-9+.-]*:/i

/**
 * Resolves a file name relative to the url of a document: with `URL` for an absolute document url, else as a path
 * (the name of a file in a zip or a dropped folder, a path on the same server).
 */
export function mxResolveFileUrl(uri: string, documentUrl: string): string {
    if (absoluteUrl.test(uri) || uri.startsWith('/')) return uri
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(documentUrl)) return new URL(uri, documentUrl).href
    const parts: string[] = []
    for (const p of (LoaderUtils.extractUrlBase(documentUrl) + uri).split('/')) {
        if (p === '.' || p === '' && parts.length) continue
        if (p === '..' && parts.length && parts[parts.length - 1] !== '..') parts.pop()
        else parts.push(p)
    }
    return parts.join('/')
}

/**
 * The url of a texture of a Poly Haven MaterialX document on Poly Haven's CDN. The document is at
 * `.../Textures/mtlx/<resolution>/<id>/<id>_<resolution>.mtlx` and names its files `textures/<file>`, which are at
 * `.../Textures/<ext>/<resolution>/<id>/<file>` (as listed by `https://api.polyhaven.com/files/<id>`).
 * Some Poly Haven documents name files that are not on the CDN (like `_diff_` for `_diffuse_`): those fail to load.
 */
export function polyhavenMaterialXFileUrl(uri: string, documentUrl: string): string | undefined {
    const folder = /^(https:\/\/dl\.polyhaven\.org\/file\/ph-assets\/Textures\/)mtlx\/([^/]+)\/([^/]+)\/[^/]*$/.exec(documentUrl)
    const file = /^textures\/([^/?#]+\.(jpe?g|png|exr))$/i.exec(uri)
    if (!folder || !file) return undefined
    const [, root, resolution, id] = folder
    return `${root}${file[2].toLowerCase().replace('jpeg', 'jpg')}/${resolution}/${id}/${file[1]}`
}

const wrapModes: Record<MxAddressMode, Wrapping> = {
    periodic: RepeatWrapping,
    mirror: MirroredRepeatWrapping,
    clamp: ClampToEdgeWrapping,
    constant: ClampToEdgeWrapping, // no border colour in WebGL 2: the edge texel instead of the default colour
}

/** The settings of a texture for one use, see {@link MaterialXLoader.ConfigureTexture} */
function textureKey(tex: MxTexExpr, url: string): string {
    return [url, tex.colorspace ?? '', tex.uaddress, tex.vaddress, tex.filter, tex.uv.channel, tex.uv.matrix.map(x => +x.toFixed(9)).join(',')].join('|')
}

/**
 * Loads a [MaterialX](https://materialx.org) document (`.mtlx`) as threepipe materials: a {@link PhysicalMaterial} for
 * `open_pbr_surface`, `standard_surface`, `gltf_pbr` and `UsdPreviewSurface`, an {@link UnlitMaterial} for `surface_unlit`.
 *
 * The node graph of each surface input is reduced to a constant (a material property), or one texture times a factor
 * (a map with its colour space, wrapping, uv set and offset/repeat/rotation), see {@link planMaterial}. The other inputs
 * (procedural graphs) are generated as GLSL by the MaterialX material extension.
 *
 * Files are resolved relative to the document: on a server, in a zip, or in a dropped folder (the textures of a zip or
 * a folder have no `rootPath`, so a saved material embeds them).
 */
export class MaterialXLoader extends Loader<MaterialXFile> implements ILoader<MaterialXFile, IMaterial[]> {
    /** Set by the {@link AssetManager}: loads the textures */
    importer?: IAssetImporter

    /**
     * Resolve file names to urls for known hosts, after {@link MaterialXImportOptions.resolveFile} and before the
     * resolution relative to the document. Has {@link polyhavenMaterialXFileUrl}.
     */
    static FileResolvers: ((uri: string, documentUrl: string) => string | undefined)[] = [polyhavenMaterialXFileUrl]

    load(url: string, onLoad: (file: MaterialXFile) => void, onProgress?: (event: ProgressEvent) => void, onError?: (err: unknown) => void): void {
        const loader = new FileLoader(this.manager)
        loader.setPath(this.path)
        loader.setRequestHeader(this.requestHeader)
        loader.setWithCredentials(this.withCredentials)
        loader.setResponseType('text')
        loader.load(url, text => onLoad({text: text as string, url}), onProgress, onError)
    }

    async transform(file: MaterialXFile, options: ImportAddOptions): Promise<IMaterial[]> {
        return this.parseMaterials(file.text, file.url, options.materialx)
    }

    /**
     * Creates the materials of a MaterialX document.
     * @param text - the document
     * @param url - the url of the document, files are relative to it
     * @param options - see {@link MaterialXImportOptions}
     */
    async parseMaterials(text: string, url: string, options: MaterialXImportOptions = {}): Promise<IMaterial[]> {
        const doc = MxDocument.Parse(text)
        const graph = new MxGraph(doc)
        const lifter = new MxLifter(graph)
        let nodes = graph.getMaterialNodes()
        if (options.material !== undefined) nodes = nodes.filter(n => n.name === options.material)
        if (!nodes.length) console.warn('MaterialXLoader: no material' + (options.material !== undefined ? ` named "${options.material}"` : ''), url)

        const plans: {node: MxNode, plan: MxMaterialPlan}[] = []
        for (const node of nodes) {
            const surface = node.category === 'surfacematerial' ? node.input('surfaceshader') : {kind: 'node', node, output: 'out'} as const
            if (surface?.kind !== 'node') {
                doc.warn(`material "${node.name}" has no surface shader`, node.element)
                continue
            }
            const displacement = node.category === 'surfacematerial' ? node.input('displacementshader') : undefined
            const mapping = mapSurface(lifter, surface.node, displacement?.kind === 'node' ? displacement.node : undefined)
            if (!mapping) {
                doc.warn(`surface "${surface.node.category}" is not supported (supported: ${mxSupportedSurfaces.join(', ')})`, surface.node.element)
                continue
            }
            if (mapping.ignored.length) doc.warn(`material "${node.name}": inputs of ${mapping.category} with no material property are not used: ${mapping.ignored.join(', ')}`)
            plans.push({node, plan: planMaterial(mapping)})
        }

        const textures = new TextureCache(this, url, options)
        const materials: IMaterial[] = []
        for (const {node, plan} of plans) {
            const material = await this._createMaterial(plan, textures, options)
            material.name = node.name
            if (Object.keys(plan.generated).length) {
                doc.warn(`material "${node.name}": ${Object.keys(plan.generated).join(', ')} need the MaterialX material extension (procedural graphs)`)
            }
            materials.push(material)
        }
        for (const m of doc.messages) (m.level === 'error' ? console.error : console.warn)('MaterialXLoader:', m.message, url)
        return materials
    }

    private async _createMaterial(plan: MxMaterialPlan, textures: TextureCache, options: MaterialXImportOptions): Promise<IMaterial> {
        const material: IMaterial & Record<string, any> = plan.kind === 'unlit' ? new UnlitMaterial() : new PhysicalMaterial()
        const params = {...plan.params}
        if (params.displacementScale !== undefined) {
            const k = options.displacementFactor ?? 1
            params.displacementScale = (params.displacementScale as number) * k
            params.displacementBias = (params.displacementBias as number ?? 0) * k
        }
        for (const [key, value] of Object.entries(params)) {
            if (!(key in material)) continue
            const cur = material[key]
            if (cur?.isColor && Array.isArray(value)) cur.setRGB(value[0], value[1], value[2]) // linear, the working colour space
            else if (cur?.isVector2 && Array.isArray(value)) cur.set(value[0], value[1])
            else material[key] = value
        }
        await Promise.all(plan.maps.map(async m => {
            if (!(m.slot in material)) return
            const texture = await textures.get(m.tex)
            if (texture) material[m.slot] = texture
        }))
        material.needsUpdate = true
        return material
    }

    /**
     * Sets the colour space, wrapping, filtering, uv set and transform of a texture for a MaterialX `image` node.
     * @param texture
     * @param tex - the texture expression of the image node (its colour space is set for color3/color4 images only)
     */
    static ConfigureTexture(texture: ITexture, tex: MxTexExpr) {
        texture.colorSpace = texColorSpaceKind(tex.colorspace) === 'srgb' ? SRGBColorSpace : NoColorSpace
        texture.wrapS = wrapModes[tex.uaddress]
        texture.wrapT = wrapModes[tex.vaddress]
        if (tex.filter === 'closest') {
            texture.magFilter = NearestFilter
            texture.minFilter = NearestMipmapNearestFilter
        }
        texture.channel = tex.uv.channel
        const uv = mxUvToThree(tex.uv.matrix)
        if (uv) {
            texture.offset.set(uv.offset[0], uv.offset[1])
            texture.repeat.set(uv.repeat[0], uv.repeat[1])
            texture.rotation = uv.rotation
            texture.center.set(0, 0)
        }
        texture.needsUpdate = true
    }
}

/**
 * Loads each file once and gives one texture per use (file and settings), cloning the loaded texture (the image is
 * shared) when a file is used with different settings.
 */
class TextureCache {
    private readonly _files = new Map<string, Promise<ITexture | undefined>>()
    private readonly _uses = new Map<string, ITexture>()
    private readonly _configured = new Set<ITexture>()

    constructor(readonly loader: MaterialXLoader, readonly url: string, readonly options: MaterialXImportOptions) {}

    resolve(uri: string): string {
        const custom = this.options.resolveFile?.(uri, this.url)
        if (custom) return custom
        for (const r of MaterialXLoader.FileResolvers) {
            const res = r(uri, this.url)
            if (res) return res
        }
        return mxResolveFileUrl(uri, this.url)
    }

    private _load(url: string): Promise<ITexture | undefined> {
        let p = this._files.get(url)
        if (p) return p
        const importer = this.loader.importer
        if (!importer) throw new Error('MaterialXLoader: importer not set')
        // a file of a zip or of a dropped folder is registered in the importer, its object url is not a url to save
        const fromFile = importer.resolveURL(url).startsWith('blob:')
        p = importer.importSingle<ITexture>(url).then(t => {
            if (!t?.isTexture) {
                console.error('MaterialXLoader: unable to load the texture', url)
                return undefined
            }
            if (fromFile && t.userData?.rootPath === url) delete t.userData.rootPath
            return t
        }).catch(e => {
            console.error('MaterialXLoader: unable to load the texture', url, e)
            return undefined
        })
        this._files.set(url, p)
        return p
    }

    async get(tex: MxTexExpr): Promise<ITexture | undefined> {
        const url = this.resolve(tex.file)
        const key = textureKey(tex, url)
        const used = this._uses.get(key)
        if (used) return used
        const base = await this._load(url)
        if (!base) return undefined
        const again = this._uses.get(key) // set while loading
        if (again) return again
        const texture = this._configured.has(base) ? base.clone() as ITexture : base
        this._configured.add(texture)
        MaterialXLoader.ConfigureTexture(texture, tex)
        this._uses.set(key, texture)
        return texture
    }
}
