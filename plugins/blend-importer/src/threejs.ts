/**
 * `.blend` loading for plain three.js projects, without threepipe.
 *
 * ```ts
 * import {BlendLoader} from '@threepipe/plugin-blend-importer/three'
 *
 * const {scene} = await new BlendLoader().loadAsync('model.blend')
 * myScene.add(scene)
 * ```
 *
 * This entry imports `three` (as a namespace) and nothing from threepipe, so it uses whatever three.js
 * version the project has. Features that changed between versions are detected at runtime (e.g.
 * `texture.colorSpace` on r152+, `texture.encoding` before).
 *
 * @module
 */
import * as THREE from 'three'
import type {Group, LoadingManager, Texture} from 'three'
import {gunzipSync} from 'fflate'
import {parseBlend} from './js-blend/main.js'
import {createObjects} from './loader'
import {rebuildExternalMaterials} from './loader/mesh'
import {BlendEvaluationMode, createCtx, srgbSetter} from './loader/ctx'
import type {BlendLightUnits} from './loader/light'
import {decompressBlend} from './decompress'
import {decodeTGA} from './loader/tga.js'
import {decodeTIFF} from './loader/tiff'
import {blenderImageLabel, blenderImagePath} from './loader/imagePath'
import type {BlendFileData} from './blendFile'

/** The parsed `.blend`, with `scene` the three.js `Group` holding its objects. */
export type BlendFile = BlendFileData<Group>

/** What {@link BlendLoader} resolves with. */
export interface BlendLoaderResult {
    /** A `Group` holding the file's objects (meshes, lights, cameras, empties), Y-up. */
    scene: Group
    /** The parsed file: embedded thumbnail, raw DNA structs, etc. See {@link BlendFile}. */
    blend: BlendFile
}

/**
 * Loads an external (file-path) image a Blender material references.
 *
 * Return the texture three.js-style, synchronously, filling in when its loader finishes (e.g.
 * `(url) => new EXRLoader().load(url)`): it is used as-is, of whatever class, and the function is called for
 * each use of the image. Or return a promise of a texture of any class (e.g. `new EXRLoader().loadAsync(url)`):
 * called once per file, the loader waits for it and gives each use a clone, with that use's wrap mode and UV
 * transform and, for colour maps, the sRGB colour space. Return or resolve null to skip the image: the material is
 * then built without it (its factors instead of the map).
 *
 * @param url - the image's URL, already resolved against the `.blend`'s location.
 * @param info - `path`: the path as written in the `.blend` (after `//` and `\` are normalised);
 * `srgb`: true for colour maps (base colour, emission), false for data maps (roughness, normal...).
 */
export type BlendTextureLoadFunction = (url: string, info: {path: string, srgb: boolean}) => Texture | null | Promise<Texture | null>

const three: any = THREE
const setSRGB = srgbSetter(three)

// `LoaderUtils.extractUrlBase`, which not every three.js version has.
function urlBase(url: string): string {
    const i = url.replace(/[?#].*$/, '').lastIndexOf('/')
    return i === -1 ? './' : url.slice(0, i + 1)
}

/**
 * three.js loader for Blender `.blend` files: uncompressed, gzip (Blender 2.x) and zstd (Blender
 * 3.0+) files, Blender 2.5 to 5.x. Meshes keep Blender's triangulation, flat/smooth shading, Auto
 * Smooth and sharp edges, UVs and material slots. Principled BSDF materials map to
 * `MeshPhysicalMaterial` the way Blender's glTF exporter maps them, with packed and external textures.
 * Lights, cameras and the object hierarchy are kept.
 *
 * Use like any three.js loader: `load(url, onLoad, onProgress, onError)`, `loadAsync(url)`, or
 * `parse(arrayBuffer, resourcePath, onLoad, onError)`. `setPath`, `setResourcePath`,
 * `setCrossOrigin`, `setRequestHeader`, `setWithCredentials` and the `LoadingManager` apply as for
 * other three.js loaders.
 *
 * External textures load relative to the `.blend`: PNG, JPEG, WebP... with three's `TextureLoader`, TGA
 * with a built-in decoder. For other formats (EXR, HDR, KTX2), pass a loader with {@link setTextureLoader}.
 * Images that can't be used are reported in one warning per file.
 */
export class BlendLoader extends (three.Loader as typeof THREE.Loader) {
    private _textureLoader: BlendTextureLoadFunction | null = null

    /**
     * Evaluate modifier stacks as Blender's viewport does (`'viewport'`, the default) or as its renderer
     * does (`'render'`): which modifiers run, and which Subsurf level. See {@link BlendEvaluationMode}.
     */
    evaluationMode: BlendEvaluationMode = 'viewport'

    /**
     * Longest side, in pixels, of the images packed in a `.blend`: a bigger one is shrunk while it is
     * decoded, keeping its aspect ratio, and packed images then decode one at a time. `0` (the default):
     * images as stored. Packed images only; external files load at their own size.
     */
    maxTextureSize = 0

    /** `false`: no mipmaps for the images {@link maxTextureSize} shrank (a quarter less GPU memory each). */
    downsizedMipmaps = true

    /**
     * `true`: every object in the file. By default only the active scene's objects are imported, as Blender
     * shows them (not collections kept for reuse, asset libraries or other scenes).
     */
    allObjects = false

    /**
     * The name of the Blender scene to import (e.g. `"Scene.001"`). Default `''`: the scene open when the file
     * was saved. {@link blendScenes} lists a file's scenes.
     */
    scene = ''

    /**
     * How Blender's light power becomes three.js intensity: `'blender'` (the default, as bright as in Blender's
     * renders) or `'photometric'` (x 683, as the glTF exporter's "Standard" mode). See {@link BlendLightUnits}.
     */
    lightUnits: BlendLightUnits = 'blender'

    constructor(manager?: LoadingManager) {
        super(manager)
    }

    /**
     * Load external images with your own function instead of three's `TextureLoader`, e.g. to support
     * EXR or HDR maps with `EXRLoader`/`RGBELoader`. See {@link BlendTextureLoadFunction}.
     */
    setTextureLoader(fn: BlendTextureLoadFunction | null): this {
        this._textureLoader = fn
        return this
    }

    load(url: string, onLoad: (result: BlendLoaderResult) => void, onProgress?: (event: ProgressEvent) => void, onError?: (err: unknown) => void): void {
        const {manager, path, requestHeader, withCredentials} = this as any
        let resourcePath: string
        if ((this as any).resourcePath) resourcePath = (this as any).resourcePath
        else if (path) resourcePath = urlBase(path + url)
        else resourcePath = urlBase(url)

        manager.itemStart(url)
        const fail = (e: unknown) => {
            if (onError) onError(e)
            else console.error(e)
            manager.itemError(url)
            manager.itemEnd(url)
        }
        const loader = new three.FileLoader(manager)
        loader.setPath(path)
        loader.setResponseType('arraybuffer')
        if (loader.setRequestHeader) loader.setRequestHeader(requestHeader)
        if (loader.setWithCredentials) loader.setWithCredentials(withCredentials)
        loader.load(url, (data: ArrayBuffer) => {
            this.parse(data, resourcePath, (result) => {
                onLoad(result)
                manager.itemEnd(url)
            }, fail)
        }, onProgress, fail)
    }

    async loadAsync(url: string, onProgress?: (event: ProgressEvent) => void): Promise<BlendLoaderResult> {
        return new Promise((resolve, reject) => this.load(url, resolve, onProgress, reject))
    }

    parse(data: ArrayBuffer, resourcePath: string, onLoad: (result: BlendLoaderResult) => void, onError?: (err: unknown) => void): void {
        this.parseAsync(data, resourcePath).then(onLoad, onError ?? ((e) => console.error(e)))
    }

    /**
     * Parse a `.blend` already in memory. `resourcePath` is the base URL that external textures are
     * resolved against (the `.blend`'s directory); leave it empty to skip them.
     */
    async parseAsync(data: ArrayBuffer, resourcePath = ''): Promise<BlendLoaderResult> {
        const blend = await parseBlend(decompressBlend(data, gunzipSync)) as BlendFile
        const pending: Promise<void>[] = []
        const issues: TextureIssues = {missing: [], unsupported: [], packedUnsupported: []}
        const ext: ExternalLoads = {loads: new Map(), results: new Map(), variants: new Map(), placeholders: new Set(), sync: new Set()}
        const ctx = createCtx(three, {
            evaluationMode: this.evaluationMode,
            maxTextureSize: this.maxTextureSize,
            downsizedMipmaps: this.downsizedMipmaps,
            allObjects: this.allObjects,
            scene: this.scene || undefined,
            lightUnits: this.lightUnits,
            loadExternalTexture: (p: string, srgb: boolean) => this._loadExternal(p, srgb, resourcePath, ext, pending, issues),
            onTextureIssue: (_issue, name) => issues.packedUnsupported.push(name),
            onPending: (done) => pending.push(done),
        })
        const objects = await createObjects(blend, ctx)
        if (pending.length) await Promise.all(pending)
        rebuildExternalMaterials(objects as any[], ctx, ext.placeholders, (p, srgb) => this._resolveExternal(p, srgb, resourcePath, ext))
        reportTextureIssues(issues)
        const scene: Group = new three.Group()
        scene.name = 'Blend'
        if (objects.length) scene.add(...(objects as any[]))
        blend.scene = scene
        return {scene, blend}
    }

    // The texture of an external image, or a stand-in while it loads: `ext.loads` holds one load per file,
    // which parseAsync waits for before it rebuilds the materials holding stand-ins (rebuildExternalMaterials).
    // Images that can't be loaded are collected in `issues`, reported once per file.
    private _loadExternal(blenderPath: string, srgb: boolean, resourcePath: string, ext: ExternalLoads, pending: Promise<void>[], issues: TextureIssues): Texture | null {
        const path = blenderImagePath(blenderPath)
        if (!path) return null
        const label = blenderImageLabel(blenderPath, path)
        const custom = this._textureLoader
        // TGA and TIFF: browsers can't decode them, so the bytes are fetched and decoded here
        const file = path.split(/[?#]/)[0]
        const decode = /\.tga$/i.test(file) ? (b: ArrayBuffer) => Promise.resolve(rgbaTexture(decodeTGA(b)))
            : /\.tiff?$/i.test(file) ? async(b: ArrayBuffer) => rgbaTexture(await decodeTIFF(b)) : null
        if (!custom && (typeof document === 'undefined' || /\.(exr|hdr|rgbe|ktx2|dds|psd)$/i.test(path))) {
            if (typeof document !== 'undefined') issues.unsupported.push(label)
            return null
        }
        const {manager, crossOrigin, requestHeader, withCredentials} = this as any
        // Not passed through manager.resolveURL here: the loaders below resolve it with the same manager,
        // and a URL modifier must see each URL once.
        const url = /^([a-z][a-z0-9+.-]*:|\/)/i.test(path) ? path : resourcePath + path

        if (!ext.loads.has(path)) {
            let load: Promise<Texture | null>
            if (custom) {
                const res = custom(url, {path, srgb})
                if (!res || typeof (res as any).then !== 'function') {
                    // a texture now: used as it is, the custom loader's call for each use (again when the material is
                    // rebuilt for another image of it that loads asynchronously, see _resolveExternal)
                    ext.sync.add(path)
                    const tex = res as Texture | null
                    if (tex && srgb) setSRGB(tex)
                    return tex
                }
                load = res as Promise<Texture | null>
            } else if (decode) {
                load = new Promise((resolve) => {
                    const fl = new three.FileLoader(manager)
                    fl.setResponseType('arraybuffer')
                    if (fl.setRequestHeader) fl.setRequestHeader(requestHeader)
                    if (fl.setWithCredentials) fl.setWithCredentials(withCredentials)
                    fl.load(url, (buffer: ArrayBuffer) => {
                        decode(buffer).then(resolve, () => resolve(null))
                    }, undefined, () => resolve(null))
                })
            } else {
                load = new Promise((resolve) => {
                    const tl = new three.TextureLoader(manager)
                    if (tl.setCrossOrigin) tl.setCrossOrigin(crossOrigin)
                    if (tl.setRequestHeader) tl.setRequestHeader(requestHeader)
                    tl.load(url, resolve, undefined, () => resolve(null))
                })
            }
            ext.loads.set(path, load)
            pending.push(load.then((tex) => {
                ext.results.set(path, tex && tex.isTexture ? tex : null)
                if (!tex) issues.missing.push(label)
            }, () => {
                ext.results.set(path, null)
                issues.missing.push(label)
            }))
        }
        // A stand-in, never rendered: no image, so no DOM needed.
        const placeholder: Texture = new three.Texture()
        ext.placeholders.add(placeholder)
        return placeholder
    }

    // The texture of an external image for one use in a material rebuildExternalMaterials builds again: a clone of
    // the loaded texture, in the colour space asked for, or null if it failed. An image the custom loader gave
    // synchronously is asked of it again, as for any use (not cloned: such a texture may still be filling in).
    private _resolveExternal(blenderPath: string, srgb: boolean, resourcePath: string, ext: ExternalLoads): Texture | null {
        const path = blenderImagePath(blenderPath)
        if (ext.sync.has(path)) {
            const url = /^([a-z][a-z0-9+.-]*:|\/)/i.test(path) ? path : resourcePath + path
            const res = this._textureLoader?.(url, {path, srgb})
            if (!res || typeof (res as any).then === 'function') return null // a promise now: too late to wait for it
            if (srgb) setSRGB(res as Texture)
            return res as Texture
        }
        const tex = ext.results.get(path)
        if (!tex) return null
        if (!srgb) return tex.clone()
        const key = 'srgb|' + path
        let s = ext.variants.get(key)
        if (!s) {
            s = tex.clone()
            setSRGB(s)
            ext.variants.set(key, s)
        }
        return s.clone()
    }
}

/** External images of one parse: their loads, results, and the stand-ins handed to the materials meanwhile. */
interface ExternalLoads {
    loads: Map<string, Promise<Texture | null>>
    results: Map<string, Texture | null>
    variants: Map<string, Texture>
    placeholders: Set<Texture>
    /** Files the custom loader gave a texture for synchronously. */
    sync: Set<string>
}

/** Images of one .blend that couldn't be used, reported in one warning. */
interface TextureIssues {
    /** External files that weren't found or failed to load. */
    missing: string[]
    /** External files in a format this loader doesn't read (see setTextureLoader). */
    unsupported: string[]
    /** Images embedded in a format the loader can't decode (HDR, EXR...). */
    packedUnsupported: string[]
}

function reportTextureIssues(issues: TextureIssues) {
    const list = (a: string[]) => [...new Set(a)].join(', ')
    const parts: string[] = []
    if (issues.missing.length) parts.push(`not found or failed to load: ${list(issues.missing)}`)
    if (issues.unsupported.length) parts.push(`format needs a loader, see setTextureLoader(): ${list(issues.unsupported)}`)
    if (issues.packedUnsupported.length) parts.push(`packed in a format that can't be decoded: ${list(issues.packedUnsupported)}`)
    if (!parts.length) return
    const n = new Set([...issues.missing, ...issues.unsupported, ...issues.packedUnsupported]).size
    console.warn(`BlendLoader: ${n} image(s) left out of the materials. ${parts.join('; ')}`)
}

// RGBA8 pixels, rows top-down (a decoded TGA or TIFF), as a DataTexture uploaded flipped like an image texture.
function rgbaTexture(px: {data: Uint8Array & {buffer: ArrayBuffer}, width: number, height: number}): Texture {
    const texture: any = new three.DataTexture(px.data, px.width, px.height)
    texture.flipY = true
    texture.generateMipmaps = true
    texture.minFilter = three.LinearMipmapLinearFilter
    texture.magFilter = three.LinearFilter
    texture.needsUpdate = true
    return texture
}
export type {BlendEvaluationMode} from './loader/ctx'
export {readBlendThumbnail, blendThumbnailImageData, BLEND_THUMBNAIL_BYTES} from './thumbnail'
export {blendScenes, blendViewSettings} from './loader/scene'
export {blendViewport} from './loader/viewport'
export type {BlendViewport} from './loader/viewport'
export type {BlendSceneInfo, BlendViewSettings} from './loader/scene'
export type {BlendLightUnits} from './loader/light'
export type {BlendThumbnail} from './thumbnail'
