import {
    AmbientLight2,
    AnyOptions,
    BaseImporterPlugin,
    BufferAttribute,
    BufferGeometry2,
    ClampToEdgeWrapping,
    DataTexture,
    DirectionalLight2,
    DoubleSide,
    Euler,
    FileLoader,
    FrontSide,
    gunzipSync,
    LinearFilter,
    LinearMipmapLinearFilter,
    IAssetImporter,
    ILoader,
    Importer, Mesh,
    Matrix4,
    Mesh2,
    MirroredRepeatWrapping,
    Object3D,
    Object3D2,
    OrthographicCamera0,
    PerspectiveCamera0,
    PhysicalMaterial,
    PointLight2,
    Quaternion,
    RepeatWrapping,
    Scene,
    ShapeUtils,
    SpotLight2,
    SRGBColorSpace,
    Texture,
    ThreeViewer,
    UnlitMaterial,
    Vector2,
    Vector3,
} from 'threepipe'
import {parseBlend} from './js-blend/main.js'
import {createObjects} from './loader'
import {rebuildExternalMaterials} from './loader/mesh'
import {decompressBlend} from './decompress'
import type {BlendEvaluationMode} from './loader/ctx'
import type {BlendLightUnits} from './loader/light'
import {createCtx} from './loader/ctx'
import {blenderImageLabel, blenderImagePath} from './loader/imagePath'
import type {BlendFileData} from './blendFile'
import {decodeTGA} from './loader/tga.js'
import {decodeTIFF} from './loader/tiff'

/** What went wrong with a .blend's images, reported in one warning when the import finishes. */
interface TextureIssues {
    /** External files that aren't there. */
    missing: string[]
    /** External files in a format no registered importer reads. */
    unsupported: string[]
    /** Images embedded in a format the loader can't decode (HDR, EXR...). */
    packedUnsupported: string[]
    /** External files that were found but failed to import. */
    failed: string[]
}

function reportTextureIssues(issues: TextureIssues, blendUrl: string) {
    const parts: string[] = []
    const list = (a: string[]) => [...new Set(a)].join(', ')
    if (issues.missing.length) parts.push(`not found: ${list(issues.missing)}`)
    if (issues.unsupported.length) parts.push(`no importer for the format: ${list(issues.unsupported)}`)
    if (issues.packedUnsupported.length) parts.push(`packed in a format that can't be decoded: ${list(issues.packedUnsupported)}`)
    if (issues.failed.length) parts.push(`failed to import: ${list(issues.failed)}`)
    if (!parts.length) return
    const n = new Set([...issues.missing, ...issues.unsupported, ...issues.packedUnsupported, ...issues.failed]).size
    console.warn(`BlendLoadPlugin - ${n} image(s) of "${blendUrl.split(/[?#]/)[0].split('/').pop()}" left out of the materials. ${parts.join('; ')}`)
}

// File extension of a Blender image path, lower case.
const extOf = (path: string) => (path.split(/[?#]/)[0].split('/').pop()?.split('.').pop() ?? '').toLowerCase()
const isTiffPath = (path: string) => /^tiff?$/.test(extOf(path))

// Whether any importer registered with the AssetImporter reads files with this extension. `importers` and
// `ext` are public on threepipe's AssetImporter/Importer (0.3.0 and later) but not on the interface.
function canImport(importer: IAssetImporter, ext: string): boolean {
    const importers: any[] | undefined = (importer as any).importers
    if (!Array.isArray(importers)) return true // can't tell: let the import decide
    return importers.some(i => {
        const exts = typeof i?.ext === 'function' ? i.ext() : i?.ext
        return Array.isArray(exts) && exts.includes(ext)
    })
}

/**
 * Reads `.tga` files for the AssetImporter (threepipe has no TGA loader): an RGBA `DataTexture`, uploaded
 * flipped like an image texture. The decoder is three.js's TGALoader's (see `loader/tga.js`).
 */
class TGATextureLoader extends FileLoader implements ILoader {
    async loadAsync(url: string, onProgress?: (event: ProgressEvent) => void): Promise<any> {
        this.setResponseType('arraybuffer')
        const buffer = await super.loadAsync(url, onProgress) as ArrayBuffer
        return rgbaTexture(decodeTGA(buffer))
    }
}

/**
 * Reads `.tif` / `.tiff` files for the AssetImporter (browsers can't decode TIFF): as {@link TGATextureLoader}, with
 * three.js's TIFFLoader's decoder (UTIF.js, loaded on demand, see `loader/tiff.ts`).
 */
class TIFFTextureLoader extends FileLoader implements ILoader {
    async loadAsync(url: string, onProgress?: (event: ProgressEvent) => void): Promise<any> {
        this.setResponseType('arraybuffer')
        const buffer = await super.loadAsync(url, onProgress) as ArrayBuffer
        return rgbaTexture(await decodeTIFF(buffer))
    }
}

// RGBA8 pixels, rows top-down, as a DataTexture uploaded flipped like an image texture.
function rgbaTexture(px: {data: Uint8Array & {buffer: ArrayBuffer}, width: number, height: number}) {
    const texture = new DataTexture(px.data, px.width, px.height)
    texture.flipY = true
    texture.generateMipmaps = true
    texture.minFilter = LinearMipmapLinearFilter
    texture.magFilter = LinearFilter
    texture.needsUpdate = true
    return texture
}

/** `path`: relative to the `.blend` ({@link blenderImagePath}); `label`: how a problem with it is reported. */
interface ExternalTextureRequest { url: string, path: string, label: string }

/**
 * Resolve a Blender Image file path to an absolute URL relative to the `.blend`, as a request to import it
 * later. Resolution happens NOW, while the importer's root context for this `.blend` is active — the actual
 * import is deferred (see {@link importExternalTexture}) because importing re-enters the AssetImporter and would
 * clobber that root context for sibling textures.
 *
 * `path` is the image's path relative to the `.blend` ({@link blenderImagePath}: Blender's `//` paths, and the file
 * name of a path absolute on the author's disk). Returns `null` in Node (no DOM), for an empty path or a format no
 * importer reads.
 */
function resolveExternalTexture(path: string, label: string, importer: IAssetImporter, blendUrl: string, issues: TextureIssues): ExternalTextureRequest | null {
    if (typeof document === 'undefined') return null // image decoding needs the DOM
    if (!path) return null
    // No importer for the format: say so once, at the end, instead of an AssetImporter error per image. TIFF is
    // read by this plugin's own loader (see importExternalTexture).
    if (!isTiffPath(path) && !canImport(importer, extOf(path))) {
        issues.unsupported.push(label)
        return null
    }
    // resolveURL is on threepipe's AssetImporter (0.3.0+) but not declared on IAssetImporter.
    let url: string = (importer as any).resolveURL(path)
    // Fall back to joining against the .blend's directory if the importer didn't make it absolute
    // (e.g. the root context wasn't applied) — keeps relative sibling textures resolvable.
    if (url === path && !/^([a-z][a-z0-9+.-]*:|\/|blob:|data:)/i.test(url)) {
        url = blendUrl.replace(/[?#].*$/, '').replace(/[^/]*$/, '') + path
    }
    return {url, path, label}
}

/**
 * Import a resolved external texture through threepipe's {@link IAssetImporter} — which selects the correct
 * loader per format (EXR/HDR/KTX2/JPG/PNG/WebP/...) and applies its cache and progress tracking, so any
 * format threepipe supports works, not just browser-native rasters. Resolves with the texture, or null for a
 * missing or unreadable file (logged once per file in `issues`, no throw, so one bad path doesn't fail the
 * whole import).
 */
async function importExternalTexture(req: ExternalTextureRequest, importer: IAssetImporter, issues: TextureIssues): Promise<Texture | null> {
    // A missing file would make the AssetImporter log three errors; check first with a HEAD request
    // (http(s), relative URLs resolved against the page - blob:/data: URLs of dropped files exist). If the server or CORS
    // refuses HEAD, fall through and let the import try.
    let absolute: URL | null = null
    try {
        absolute = new URL(req.url, typeof location !== 'undefined' ? location.href : undefined)
    } catch (e) {
        absolute = null
    }
    if (absolute && /^https?:$/.test(absolute.protocol) && typeof fetch === 'function') {
        try {
            const res = await fetch(absolute.href, {method: 'HEAD'})
            // Single-page-app servers (Vite's included) answer a missing path with 200 and index.html.
            const html = res.ok && /text\/html/i.test(res.headers.get('content-type') ?? '')
            if (res.status === 404 || res.status === 410 || html) {
                issues.missing.push(req.label)
                return null
            }
        } catch (e) {
            // network/CORS error on HEAD: try the import anyway
        }
    }
    try {
        // TIFF through the plugin's decoder, whatever is registered: threepipe's image importer claims `.tiff`, but it
        // decodes through <img>, which only Safari can do with a TIFF
        const imported: any = await importer.importSingle<Texture>(req.url, isTiffPath(req.path)
            ? {fileHandler: new TIFFTextureLoader(), fileExtension: extOf(req.path)} : undefined)
        if (!imported || !imported.isTexture || !imported.image) {
            issues.failed.push(req.label)
            return null
        }
        // The importer's texture is cached and may be shared: the materials get clones (of its class, so a
        // HalfFloat/Float DataTexture of an EXR/HDR keeps its upload path).
        // EXR/HDR import as DataTextures with flipY false, their rows bottom-up, while image maps are flipped on
        // upload (flipY true): a clone with flipY true samples like them on the same UVs. WebGL's UNPACK_FLIP_Y
        // flips typed-array uploads too (checked in Chromium, 8-bit and float), so no copy of the pixels.
        if (imported.isDataTexture && imported.flipY === false) {
            const flipped = imported.clone() as DataTexture
            flipped.flipY = true
            return flipped
        }
        return imported
    } catch (e) {
        issues.failed.push(req.label)
        return null
    }
}

/**
 * Shape of the parsed Blender file passed to {@link BlendLoadOptions.onBlendLoad}. `scene` is the
 * threepipe root built from the file's objects. See {@link BlendFileData}.
 */
export type BlendFile = BlendFileData<Object3D>

/**
 * Loader options consumed by `BlendLoadPlugin`. Pass via `viewer.load(url, options)`.
 */
export interface BlendLoadOptions {
    /**
     * Called once after parsing, before the Scene is returned to the asset pipeline. Use to read
     * metadata that isn't represented in the three.js Scene — Blender's embedded thumbnail, raw
     * DNA struct data, library/kinematics references, etc.
     *
     * The callback's return value is ignored. Don't put data here onto `userData` (the import/export
     * pipeline will round-trip it as JSON — large typed arrays like the thumbnail will balloon
     * exports or fail serialization).
     *
     * @example
     * ```ts
     * viewer.load('scene.blend', {
     *     onBlendLoad: (blend) => {
     *         if (blend.thumbnail) {
     *             // render the embedded preview to a <canvas>...
     *         }
     *     },
     * })
     * ```
     */
    onBlendLoad?: (blend: BlendFile) => void
}

/**
 * Adds support for loading Blender `.blend`, `application/x-blender` files and data URIs.
 *
 * Handles uncompressed, gzip-compressed (Blender ≤ 2.93), and zstd-compressed (Blender 3.0+ default)
 * files. See {@link BlendLoadOptions} for callback hooks, including access to the embedded thumbnail
 * and the raw parsed DNA tree.
 */
export class BlendLoadPlugin extends BaseImporterPlugin {
    public static readonly PluginType = 'BlendLoadPlugin'

    /**
     * Evaluate modifier stacks the way Blender's viewport does (`'viewport'`, the default, and what
     * Blender's own exporters do) or the way its renderer does (`'render'`). The mode decides which
     * modifiers run and which Subsurf level is used; the render level is usually higher, and every
     * extra level quadruples the triangles. See {@link BlendEvaluationMode}.
     */
    evaluationMode: BlendEvaluationMode = 'viewport'

    /**
     * Longest side, in pixels, of the images packed in a `.blend`: a bigger one is shrunk while it is
     * decoded, keeping its aspect ratio, before it becomes a texture, and packed images then decode one at
     * a time so only one is ever held at full size. `0` (the default): images as stored. Packed images only;
     * external files load through the asset importer at their own size.
     *
     * For memory-bound pages: Blender's Mr Elephant demo packs 88 megapixels of images (~340 MB as RGBA,
     * ~450 MB with mipmaps); at 2048 that is 52 megapixels, at 1024 18.
     */
    maxTextureSize = 0

    /**
     * `false`: no mipmaps for the images {@link maxTextureSize} shrank, a quarter less GPU memory each
     * (and coarser shading of those textures far away). Images that weren't shrunk keep their mipmaps.
     */
    downsizedMipmaps = true

    /**
     * `true`: every object in the file. By default only the active scene's objects are imported, as Blender
     * shows them: not those in collections kept for reuse (a fake user), in an asset library, or in other
     * scenes. A file whose scene has no objects imports all of them either way.
     */
    allObjects = false

    /**
     * The name of the Blender scene to import (as Blender shows it, e.g. `"Scene.001"`). Default `''`: the scene
     * open when the file was saved. A name the file doesn't have is warned about, and the open scene is used.
     * {@link blendScenes} lists a file's scenes (call it in `onBlendLoad`).
     */
    scene = ''

    /**
     * How Blender's light power becomes three.js light intensity. `'blender'` (the default): lights as bright
     * as in Blender's renders. `'photometric'`: x 683 (watts to lumens), as the glTF exporter's "Standard" mode,
     * for a renderer with a physical camera exposure. See {@link BlendLightUnits}.
     */
    lightUnits: BlendLightUnits = 'blender'

    constructor() {
        super()
    }

    // `.tga` and `.tif`/`.tiff` support for the AssetImporter, so external TGA and TIFF maps in .blend files load.
    // Each is added only when no other importer already reads the format, and removed with the plugin.
    protected _tgaImporter = new Importer(TGATextureLoader, ['tga'], ['image/x-tga', 'image/x-targa', 'image/tga'], false)
    protected _tiffImporter = new Importer(TIFFTextureLoader, ['tif', 'tiff'], ['image/tiff'], false)
    private _addedTga = false
    private _addedTiff = false

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        const importer = viewer.assetManager.importer
        if (!canImport(importer, 'tga')) {
            importer.addImporter(this._tgaImporter)
            this._addedTga = true
        }
        if (!canImport(importer, 'tif') && !canImport(importer, 'tiff')) {
            importer.addImporter(this._tiffImporter)
            this._addedTiff = true
        }
    }

    onRemove(viewer: ThreeViewer) {
        if (this._addedTga) {
            viewer.assetManager.importer.removeImporter(this._tgaImporter)
            this._addedTga = false
        }
        if (this._addedTiff) {
            viewer.assetManager.importer.removeImporter(this._tiffImporter)
            this._addedTiff = false
        }
        super.onRemove(viewer)
    }

    // Typed as the base class declares it, so the declaration matches `BaseImporterPlugin` also in threepipe before
    // 0.6.0, where `Importer.onCtor` is a property and a subclass's Importer isn't assignable to it.
    protected _importer: Importer = new Importer(class extends FileLoader implements ILoader {
        // The AssetImporter that constructed this loader (injected via the Importer onCtor below). Used to
        // load external textures through the full pipeline (correct loader per format + cache).
        assetImporter?: IAssetImporter
        // The plugin that registered this loader, for its import settings. Injected below like the importer.
        plugin?: BlendLoadPlugin
        async loadAsync(url: string, onProgress?: (event: ProgressEvent) => void): Promise<any> {
            this.setResponseType('arraybuffer')
            let res: ArrayBuffer | null = (await super.loadAsync(url, onProgress)) as ArrayBuffer
            const decompressed = decompressBlend(res, gunzipSync)
            // Drop the reference to the original (possibly compressed) buffer so it can be
            // garbage-collected while the parser works on the decompressed copy.
            res = null
            const blend = await parseBlend(decompressed)
            // console.log(bakeGetters(blend))
            // External textures: resolve each path NOW (the importer's root context for this .blend is
            // active during createObjects), then import them all AFTER createObjects — importing re-enters
            // the AssetImporter and would otherwise clobber the root context for sibling textures.
            const importer = this.assetImporter
            // one import per file; the materials get stand-ins meanwhile and are rebuilt with the textures after
            const texReqs = new Map<string, ExternalTextureRequest | null>()
            const placeholders = new Set<Texture>()
            const issues: TextureIssues = {missing: [], unsupported: [], packedUnsupported: [], failed: []}
            const pending: Promise<void>[] = []
            const ctx = createCtx({
                Texture, DataTexture, Vector2, Vector3, Euler, Matrix4, Quaternion, ShapeUtils, SRGBColorSpace,
                FrontSide, DoubleSide, RepeatWrapping, ClampToEdgeWrapping, MirroredRepeatWrapping,
                LinearFilter, LinearMipmapLinearFilter,
            }, {
                Object3D: Object3D2,
                Mesh: Mesh2 as typeof Mesh,
                MeshPhysicalMaterial: PhysicalMaterial,
                MeshBasicMaterial: UnlitMaterial,
                PerspectiveCamera: PerspectiveCamera0,
                OrthographicCamera: OrthographicCamera0,
                PointLight: PointLight2,
                DirectionalLight: DirectionalLight2,
                SpotLight: SpotLight2,
                AmbientLight: AmbientLight2,
                BufferGeometry: BufferGeometry2,
                BufferAttribute: BufferAttribute,
                evaluationMode: this.plugin?.evaluationMode,
                maxTextureSize: this.plugin?.maxTextureSize,
                downsizedMipmaps: this.plugin?.downsizedMipmaps,
                allObjects: this.plugin?.allObjects,
                scene: this.plugin?.scene || undefined,
                lightUnits: this.plugin?.lightUnits,
                loadExternalTexture: importer
                    ? (p: string) => {
                        const path = blenderImagePath(p)
                        if (!texReqs.has(path)) texReqs.set(path, resolveExternalTexture(path, blenderImageLabel(p, path), importer, url, issues))
                        if (!texReqs.get(path)) return null
                        // a stand-in, never rendered (rebuildExternalMaterials replaces it)
                        const placeholder = new Texture()
                        placeholders.add(placeholder)
                        return placeholder
                    }
                    : undefined,
                onTextureIssue: (_issue, name) => issues.packedUnsupported.push(name),
                onPending: (done) => pending.push(done),
            })
            const objects = await createObjects(blend, ctx)
            if (pending.length) await Promise.all(pending)
            if (importer && placeholders.size) {
                const results = new Map<string, Texture | null>()
                await Promise.all([...texReqs.values()].map(async r => r && results.set(r.path, await importExternalTexture(r, importer, issues))))
                const srgbVariants = new Map<Texture, Texture>()
                rebuildExternalMaterials(objects, ctx, placeholders, (p, srgb) => {
                    const tex = results.get(blenderImagePath(p))
                    // a clone per use (each takes its node's wrap and UV transform)
                    if (!tex) return null
                    if (!srgb || tex.colorSpace === SRGBColorSpace) return tex.clone()
                    let s = srgbVariants.get(tex)
                    if (!s) {
                        s = tex.clone()
                        s.colorSpace = SRGBColorSpace
                        srgbVariants.set(tex, s)
                    }
                    return s.clone()
                })
            }
            reportTextureIssues(issues, url)
            const root = new Object3D()
            root.add(...objects)
            blend.scene = root
            return blend
        }

        transform(res: BlendFile, options: AnyOptions & BlendLoadOptions): Scene {
            if (typeof options.onBlendLoad === 'function') {
                options.onBlendLoad(res)
            }
            return res.scene as unknown as Scene
        }
    }, ['blend'], ['application/x-blender'], true, (loader, assetImporter) => {
        // Inject the AssetImporter so the loader can import external textures through the full pipeline.
        if (loader) {
            (loader as any).assetImporter = assetImporter
            ;(loader as any).plugin = this
        }
        return loader
    })
}
