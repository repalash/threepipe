import {
    ClampToEdgeWrapping,
    CustomBlending,
    FileLoader,
    FloatType,
    HalfFloatType,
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
    OneFactor,
    OneMinusSrcAlphaFactor,
    PhysicalMaterial,
    RedFormat,
    RepeatWrapping,
    RGBAFormat,
    RGFormat,
    Source,
    SRGBColorSpace,
    UnlitMaterial,
    UnsignedByteType,
    type Wrapping,
} from 'threepipe'
import {MxDocument} from './MxDocument'
import {MxGraph, type MxNode} from './MxGraph'
import {type MxAddressMode, MxLifter} from './MxExpr'
import {mxSupportedSurfaces, type MxTarget} from './surfaces'
import {type MxMaterialPlan, mxUvToThree, type MxTexExpr, texColorSpaceKind} from './MxBinder'
import {type MxCompiledMaterial, mxCompileNode, type MxMaterialFlags, type MxMaterialUserData, mxSamplerKey, mxSetCompiledMaterial} from './glsl/mxCompile'

/** The texture coordinates of a map have the directions of uv0: uv0 with an offset and a positive scale */
function sameFrameAsUv0(tex: MxTexExpr) {
    const t = mxUvToThree(tex.uv.matrix)
    return tex.uv.channel === 0 && !!t && t.rotation === 0 && t.repeat[0] > 0 && t.repeat[1] > 0
}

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
    if (absoluteUrl.test(uri)) return uri
    // a path from the root (`/textures/a.png`) is on the host of the document
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(documentUrl)) return new URL(uri, documentUrl).href
    if (uri.startsWith('/')) return uri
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

/** The file and sampling settings of a texture, see {@link MaterialXLoader.ConfigureTexture} */
export type MxTextureSettings = Pick<MxTexExpr, 'file' | 'colorspace' | 'uaddress' | 'vaddress' | 'filter' | 'uv'>

const identityUv = {channel: 0, matrix: [1, 0, 0, 0, 1, 0, 0, 0, 1]}

/** The settings of a texture for one use, see {@link MaterialXLoader.ConfigureTexture} */
function textureKey(tex: MxTextureSettings, url: string): string {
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

        const compiled: {node: MxNode, c: MxCompiledMaterial}[] = []
        for (const node of nodes) {
            let c: MxCompiledMaterial | undefined
            try {
                c = mxCompileNode(lifter, node)
            } catch (e: any) { // the other materials of the document still load
                doc.error(`material "${node.name}" can not be read: ${e?.message ?? e}`, node.element)
                continue
            }
            if (!c) {
                const surface = node.category === 'surfacematerial' ? node.input('surfaceshader') : undefined
                if (surface?.kind === 'node') doc.warn(`surface "${surface.node.category}" is not supported (supported: ${mxSupportedSurfaces.join(', ')})`, surface.node.element)
                else doc.warn(`material "${node.name}" has no surface shader`, node.element)
                continue
            }
            if (c.mapping.ignored.length) doc.warn(`material "${node.name}": inputs of ${c.mapping.category} with no material property are not used: ${c.mapping.ignored.join(', ')}`)
            compiled.push({node, c})
        }

        const textures = new TextureCache(this, url, options)
        const materials: IMaterial[] = []
        for (const {node, c: planned} of compiled) {
            // generated instead of a map: a greyscale read of a texture whose pixels can't be read, a dropped clamp of a
            // float texture (not bounded to [0, 1])
            const generate: MxTarget[] = []
            for (const m of planned.plan.maps) {
                const float = m.unit && isFloatTexture(await textures.get(m.tex))
                if (float || m.grey && await textures.grey(m.tex) === null) generate.push(m.target)
            }
            const c = generate.length ? mxCompileNode(lifter, node, generate) ?? planned : planned
            const material = await this._createMaterial(c.plan, textures, options)
            material.name = node.name
            // the maps as MaterialX reads them: the material extension changes the three.js chunks (see MxMaterialFlags)
            const bound = (targets: MxTarget[]) => c.plan.maps.some(m => targets.includes(m.target) && (material as any)[m.slot]?.isTexture)
            const flags: MxMaterialFlags = {}
            if (bound(['normal', 'clearcoatNormal'])) flags.flatZeroNormals = true
            // a normal map read with uvs whose frame is not uv0's: another uv set, a rotation or a mirror (a positive
            // scale and an offset keep the directions of uv0)
            if (c.plan.maps.some(m => (m.target === 'normal' || m.target === 'clearcoatNormal') && (material as any)[m.slot]?.isTexture && !sameFrameAsUv0(m.tex))) flags.normalFrameUv0 = true
            if (bound(['color'])) flags.colorMapRGB = true
            if (c.program || c.plan.maps.some(m => (material as any)[m.slot]?.isTexture)) flags.texcoords = true
            if (c.program) {
                // generated targets: the material extension adds the code, its samplers read these textures
                const ud: MxMaterialUserData = {document: text, material: node.name, url, textures: {}, ...flags}
                if (generate.length) ud.generate = generate
                await Promise.all(c.program.samplers.map(async s => {
                    ud.textures[mxSamplerKey(s)] = await textures.get({...s, uv: identityUv}) ?? null
                }))
                material.userData._materialX = ud
                mxSetCompiledMaterial(text, node.name, c, ud.generate)
            } else if (Object.keys(flags).length) material.userData._materialX = flags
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
        if (plan.premultipliedAlpha) {
            // the colour is multiplied by the opacity in the plan: (One, OneMinusSrcAlpha), for the alpha too
            material.blending = CustomBlending
            material.blendSrc = OneFactor
            material.blendDst = OneMinusSrcAlphaFactor
        }
        await Promise.all(plan.maps.map(async m => {
            if (!(m.slot in material)) return
            const texture = await textures.get(m.tex, m.grey)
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
    static ConfigureTexture(texture: ITexture, tex: MxTextureSettings) {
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

    /**
     * A texture whose r, g and b are its red channel, for a map that reads `.g` or `.b` (roughness, metalness) of a float
     * image, which MaterialX reads at `.r` (`mx_image_float`).
     * - the texture itself when its r, g and b are equal (a greyscale file saved as RGB): it keeps its `rootPath`
     * - else a copy, with no `rootPath` (saved with its data): of a data texture (`RedFormat` like a `Y` EXR, `RGFormat`,
     *   `RGBAFormat`), or of an image, read as WebGL reads it (with no colour space conversion) through a canvas. The
     *   colour of a pixel with alpha below 1 is read un-premultiplied by the canvas, so it may differ by a rounding.
     * @returns undefined when the pixels can't be read: a compressed or video texture, an image with no canvas (Node.js)
     */
    static async GreyRGBA(texture: ITexture): Promise<ITexture | undefined> {
        const t = texture as ITexture & {isDataTexture?: boolean, isCompressedTexture?: boolean, isVideoTexture?: boolean}
        if (t.isCompressedTexture || t.isVideoTexture || !t.image) return undefined
        if (t.isDataTexture) return greyData(t)
        return greyImage(t)
    }
}

/** A texture whose values are not bounded to [0, 1] (half float or float: an EXR, an HDR) */
function isFloatTexture(t: ITexture | undefined) {
    return t?.type === FloatType || t?.type === HalfFloatType
}

const dataChannels: Record<number, number> = {[RedFormat]: 1, [RGFormat]: 2, [RGBAFormat]: 4}

function greyData(texture: ITexture): ITexture | undefined {
    const image = texture.image as {data?: ArrayLike<number> & {constructor: any}, width: number, height: number}
    const channels = dataChannels[texture.format]
    const one = texture.type === HalfFloatType ? 0x3c00 : texture.type === FloatType ? 1 : texture.type === UnsignedByteType ? 255 : undefined
    if (!image.data || !channels || one === undefined) return undefined
    const n = image.width * image.height
    const src = image.data
    if (channels === 4 && isGrey(src, n)) return texture
    const data = new src.constructor(n * 4)
    for (let i = 0; i < n; i++) {
        const v = src[i * channels]
        data[i * 4] = v
        data[i * 4 + 1] = v
        data[i * 4 + 2] = v
        data[i * 4 + 3] = channels === 4 ? src[i * 4 + 3] : one
    }
    return greyCopy(texture, {data, width: image.width, height: image.height})
}

async function greyImage(texture: ITexture): Promise<ITexture | undefined> {
    const image = texture.image as ImageBitmapSource & {width?: number, height?: number, naturalWidth?: number, naturalHeight?: number}
    const w = image.naturalWidth || image.width || 0
    const h = image.naturalHeight || image.height || 0
    if (!w || !h || typeof createImageBitmap === 'undefined') return undefined
    const canvas = typeof document !== 'undefined' ? document.createElement('canvas') :
        typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : undefined
    if (!canvas) return undefined
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d', {willReadFrequently: true}) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null
    if (!ctx) return undefined
    let pixels: ImageData
    try {
        // the values WebGL reads: three.js unpacks with no colour space conversion (UNPACK_COLORSPACE_CONVERSION NONE
        // for linear textures and for sRGB ones in the working primaries)
        const bitmap = await createImageBitmap(image, {colorSpaceConversion: 'none', premultiplyAlpha: 'none'})
        ctx.drawImage(bitmap, 0, 0)
        bitmap.close()
        pixels = ctx.getImageData(0, 0, w, h)
    } catch (e) {
        console.warn('MaterialXLoader: unable to read the pixels of a texture', e)
        return undefined
    }
    const d = pixels.data
    const n = w * h
    if (isGrey(d, n)) return texture
    for (let i = 0; i < n; i++) {
        d[i * 4 + 1] = d[i * 4]
        d[i * 4 + 2] = d[i * 4]
        d[i * 4 + 3] = 255
    }
    ctx.putImageData(pixels, 0, 0)
    return greyCopy(texture, canvas)
}

/** Whether r, g and b are equal in every pixel of RGBA data */
function isGrey(d: ArrayLike<number>, n: number): boolean {
    for (let i = 0; i < n; i++) {
        const r = d[i * 4]
        if (d[i * 4 + 1] !== r || d[i * 4 + 2] !== r) return false
    }
    return true
}

function greyCopy(texture: ITexture, data: unknown): ITexture {
    const res = texture.clone() as ITexture
    res.source = new Source(data)
    res.format = RGBAFormat
    res.unpackAlignment = 4
    delete res.userData.rootPath
    res.needsUpdate = true
    return res
}

/**
 * Loads each file once and gives one texture per use (file and settings): a clone of the loaded texture (the image is
 * shared), which is never changed.
 */
class TextureCache {
    private readonly _files = new Map<string, Promise<ITexture | undefined>>()
    private readonly _uses = new Map<string, ITexture>()
    private readonly _greys = new Map<string, Promise<ITexture | null | undefined>>()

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

    /**
     * The texture of an image node read as greyscale, see {@link MaterialXLoader.GreyRGBA}
     * @returns undefined when the file did not load, null when its pixels can't be read (the target is generated)
     */
    grey(tex: MxTextureSettings): Promise<ITexture | null | undefined> {
        const key = textureKey(tex, this.resolve(tex.file))
        let p = this._greys.get(key)
        if (!p) {
            p = this.get(tex).then(async t => t && (await MaterialXLoader.GreyRGBA(t) ?? null))
            this._greys.set(key, p)
        }
        return p
    }

    /**
     * @param tex - the settings of the image node
     * @param grey - read as greyscale, see {@link grey}
     */
    async get(tex: MxTextureSettings, grey = false): Promise<ITexture | undefined> {
        if (grey) return await this.grey(tex) ?? undefined
        const url = this.resolve(tex.file)
        const key = textureKey(tex, url)
        const used = this._uses.get(key)
        if (used) return used
        const base = await this._load(url)
        if (!base) return undefined
        const again = this._uses.get(key) // set while loading
        if (again) return again
        // a clone per use (the image is shared): the importer caches the loaded texture by url, so it is also the
        // texture of other documents, which configure it for their own use
        const texture = base.clone() as ITexture
        MaterialXLoader.ConfigureTexture(texture, tex)
        this._uses.set(key, texture)
        return texture
    }
}
