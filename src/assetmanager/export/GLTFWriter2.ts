import {GLTFExporter, GLTFExporterOptions} from 'three/examples/jsm/exporters/GLTFExporter.js'
import {AnimationClip, BufferGeometry, CompressedTexture, Material, MeshStandardMaterial, Object3D, PixelFormat, Texture} from 'three'
import {blobToDataURL} from 'ts-browser-helpers'
import type {GLTFExporter2Options} from './GLTFExporter2'
import {getEmptyMeta, isNonRelativeUrl, ThreeSerialization} from '../../utils'
import {IMaterial} from '../../core'
import {GLTFMaterialExtrasExtension} from '../gltf/GLTFMaterialExtrasExtension'

export class GLTFWriter2 extends GLTFExporter.Utils.GLTFWriter {

    /**
     * @deprecated not written any more: `asset.subversion` is not a glTF property (validators warn about it), and every bump
     * mapped material has its own `legacyBumpScale` flag in `WEBGI_material_extras`. Files that have it are still read
     * (GLTFMaterialExtrasExtension.IsLegacyBumpScaleFile).
     */
    readonly TPAssetVersion = 1
    serializationMeta = getEmptyMeta()

    declare options: GLTFExporterOptions & {
        externalImagesInExtras: boolean,
        exporterOptions: GLTFExporter2Options
    }
    declare byteOffset: number
    declare processBuffer: (buffer: ArrayBuffer) => number

    // region deterministic image order

    /**
     * Image data waiting for its bufferView, see {@link processBufferViewImage}
     */
    private _imageBuffers: Promise<ArrayBuffer>[] = []
    private _imagesWritten = false

    /**
     * Images are encoded asynchronously and finish in any order. three.js gives each one the next bufferView when it
     * finishes, so the same scene exported twice gives different files. Here each image gets a placeholder index
     * instead (negative), and the bufferViews are written in the order of `json.images` once everything is encoded.
     */
    processBufferViewImage(blob: Blob): Promise<number> {
        if (this._imagesWritten) return super.processBufferViewImage(blob) // after the others, written when it is read
        const placeholder = -1 - this._imageBuffers.length
        this._imageBuffers.push(blob.arrayBuffer())
        return Promise.resolve(placeholder)
    }

    async processInputAsync(input: Object3D | Object3D[]) {
        // @ts-expect-error not in the three.js types
        await super.processInputAsync(input)
        // writeAsync() waits for everything in pending before it merges the buffers, so the bufferViews are written before that
        this.pending.push(this._writeAfterPending(this.pending.length))
    }

    /**
     * Waits for all the pending work, also the work added while it waits (like an image encoded by a pending
     * extension), then writes the image bufferViews.
     * @param self - index of this promise in pending, it does not wait for itself
     */
    private async _writeAfterPending(self: number) {
        for (let waited = 0; waited < this.pending.length;) {
            const next = this.pending.slice(waited).filter((_, i) => waited + i !== self)
            waited = this.pending.length
            await Promise.all(next)
        }
        await this._writeImageBufferViews()
    }

    private async _writeImageBufferViews() {
        this._imagesWritten = true
        if (!this._imageBuffers.length) return
        const buffers = await Promise.all(this._imageBuffers)
        this._imageBuffers = []
        const json = this.json
        if (!json.bufferViews) json.bufferViews = []
        for (const imageDef of json.images || []) {
            if (!(imageDef.bufferView < 0)) continue
            let buffer = buffers[-1 - imageDef.bufferView]
            if (buffer.byteLength % 4) { // bufferViews are 4-byte aligned
                const padded = new Uint8Array(Math.ceil(buffer.byteLength / 4) * 4)
                padded.set(new Uint8Array(buffer))
                buffer = padded.buffer
            }
            imageDef.bufferView = json.bufferViews.push({
                buffer: this.processBuffer(buffer),
                byteOffset: this.byteOffset,
                byteLength: buffer.byteLength,
            }) - 1
            this.byteOffset += buffer.byteLength
        }
    }

    // endregion

    serializeUserData(object: Object3D | Material | BufferGeometry | AnimationClip | Texture, objectDef: any): void {

        const userData = object.userData
        const temp: any = {}
        if (userData.__disposed) {
            console.error('Serializing a disposed object', object)
        }
        Object.entries(userData).forEach(([key, value]: any) => {
            if (!value ||
                typeof value === 'function' ||
                value.isObject3D ||
                value.isTexture ||
                value.isMaterial ||
                value.assetType != null ||
                key.startsWith('_') // private data. todo remove private values inside userdata.ecs...
            ) {
                temp[key] = value
                delete userData[key]
            }
        })

        const ud2 = ThreeSerialization.Serialize(userData, this.serializationMeta)
        Object.entries(temp).forEach(([key, value]) => {
            userData[key] = value
            delete temp[key]
        })
        object.userData = ud2
        super.serializeUserData(object as any, objectDef)
        object.userData = userData
    }

    async processObjectsAsync(objects: Object3D[]) {
        if (objects.length === 1 && objects[0]?.userData.rootSceneModelRoot) {
            // objects[0].isScene = true
            await this.processSceneAsync(objects[0])
            // delete objects[0].isScene
        } else
            await super.processObjectsAsync(objects)
    }

    protected _defaultMaterial = new MeshStandardMaterial()

    /**
     * Bakes the sign of `normalScale` into a copy of the normal map (three.js r185) only with the `bakeNormalScale`
     * option; {@link processMaterialAsync} writes the matching `normalScale` in the material extras.
     * @param normalMap - the material's normal map
     * @param flipX - whether to invert the red channel
     * @param flipY - whether to invert the green channel
     */
    async buildNormalMapTextureAsync(normalMap: Texture, flipX: boolean, flipY: boolean): Promise<Texture> {
        if (!this.options.exporterOptions?.bakeNormalScale) return normalMap
        // three.js draws the image into a 2D canvas (a compressed map is decompressed first, see setTextureUtils)
        const image = normalMap.image as {width?: number, data?: unknown} | undefined
        const drawable = (normalMap as CompressedTexture).isCompressedTexture ||
            !normalMap.isRenderTargetTexture && !!image?.width && image.data === undefined
        const canvas = typeof document !== 'undefined' || typeof OffscreenCanvas !== 'undefined'
        if (!drawable || !canvas) {
            console.warn('GLTFWriter2: bakeNormalScale cannot read this normal map, it is written as it is', normalMap)
            return normalMap
        }
        let baked: Texture
        try {
            // @ts-expect-error three-types-modded 0.187.10001-rc.2 does not declare buildNormalMapTextureAsync
            baked = await super.buildNormalMapTextureAsync(normalMap, flipX, flipY)
        } catch (e) { // e.g. a cross-origin image taints the canvas
            console.warn('GLTFWriter2: bakeNormalScale failed for this normal map, it is written as it is', normalMap, e)
            return normalMap
        }
        delete baked.userData.rootPath // embedded, the image is no longer the file at that url
        this._bakedNormalMaps.add(normalMap)
        return baked
    }

    /**
     * Normal maps that {@link buildNormalMapTextureAsync} baked, so that only their materials get the flipped `normalScale` in the extras.
     */
    private _bakedNormalMaps = new WeakSet<Texture>()

    /**
     * Checks for shader material and does the same thing...
     * @param material
     * @param geometry - the geometry the material is used with. three.js r185 bakes the sign of `normalScale` into the
     * exported normal map, inverting the green channel when the geometry has no tangents (#33837).
     */
    async processMaterialAsync(material: Material, geometry?: BufferGeometry): Promise<number|null> {
        if (this.cache.materials.has(material)) return this.cache.materials.get(material)!

        let mat = material as any

        // set default material when material is null. shader material is processed further below for custom extensions like diamonds.
        if (!mat || mat.isShaderMaterial) mat = this._defaultMaterial

        // @ts-expect-error three-types-modded 0.187.10001-rc.2 declares processMaterialAsync(material) without the geometry
        const defIndex = await super.processMaterialAsync(mat, geometry)

        if (defIndex === null) {
            console.error('GLTFWriter2: Unexpected error: Failed to process material', material)
            return null
        }

        // bakeNormalScale: the extras get the normalScale of the baked map
        const extras = this.json.materials[defIndex].extensions?.[GLTFMaterialExtrasExtension.WebGiMaterialExtrasExtension]
        if (this.options.exporterOptions?.bakeNormalScale && mat.normalMap && mat.normalScale && extras?.normalScale && this._bakedNormalMaps.has(mat.normalMap)) {
            const hasTangent = geometry !== undefined && geometry.hasAttribute('tangent')
            const {x, y} = mat.normalScale
            const flipY = hasTangent ? y < 0 : y > 0 // as GLTFExporter.processMaterialAsync
            extras.normalScale = [x < 0 ? -x : x, flipY ? -y : y]
        }

        // when not a shader material
        if (!material || mat === material) return defIndex

        // when shader material
        const defaultDef = JSON.stringify(this.json.materials[defIndex])
        const materialDef = JSON.parse(defaultDef) // for deep clone
        // console.log(defIndex, defaultDef, materialDef)

        const color = (material as IMaterial).color?.isColor ? (material as IMaterial).color!.toArray().concat([material.opacity]) : null
        if (color && !color.every((c) => c === 1) && materialDef.pbrMetallicRoughness) {
            materialDef.pbrMetallicRoughness.baseColorFactor = color
        }

        this.serializeUserData(material, materialDef)

        await this._invokeAllAsync(async(ext)=>{
            ext.writeMaterialAsync && await ext.writeMaterialAsync(material, materialDef)
        })

        // todo: test remove this
        // if (JSON.stringify(materialDef) === defaultDef) {
        //     return defIndex
        // }

        const index = this.json.materials.push(materialDef) - 1
        this.cache.materials.set(material, index)
        return index

    }

    /**
     * Same as processImage but for image blobs
     * @param blob
     * @param texture
     */
    processImageBlob(blob: Blob, texture: Texture) {
        if (!blob) return -1

        const cache = this.cache
        const options = this.options
        const pending = this.pending
        const json = this.json

        const image = texture.image

        if (!cache.images.has(image)) cache.images.set(image, {})

        const cachedImages = cache.images.get(image)
        const key = blob.type + ':flipY/' + texture.flipY.toString()

        if (cachedImages[ key ] !== undefined) return cachedImages[ key ]

        if (!json.images) json.images = []

        const imageDef: any = {mimeType: blob.type}

        if (options.binary === true) {

            pending.push(new Promise<void>((resolve)=>{

                this.processBufferViewImage(blob).then((bufferViewIndex: number)=>{

                    imageDef.bufferView = bufferViewIndex
                    resolve()

                })

            }))

        } else {

            pending.push(blobToDataURL(blob).then((dataURL: string)=>{
                imageDef.uri = dataURL
            }))

        }
        const index = json.images.push(imageDef) - 1
        cachedImages[ key ] = index
        return index

    }

    processSampler(map: Texture) {
        const samplerIndex = super.processSampler(map)

        // const samplerDef = this.json.samplers[samplerIndex]
        // if (!samplerDef) return samplerIndex

        // this.serializeUserData(map, samplerDef) // todo check when serializeUserData added to three.js core

        // todo: uncomment when sampler extras supported by gltf-transform: https://github.com/donmccurdy/glTF-Transform/issues/645
        // if (!samplerDef.extras) samplerDef.extras = {}
        // samplerDef.extras.uuid = map.uuid

        return samplerIndex

    }
    /**
     * Images of textures that are referenced by url (`userData.rootPath`) and not embedded: the value says whether a 32px preview is embedded instead.
     * Set for the duration of `super.processTextureAsync`, read in {@link processImage}. (Kept on the writer, not on the texture, because the super call awaits and the texture may be rendered meanwhile.)
     */
    private _externalImages = new Map<any, boolean>()

    async processTextureAsync(map: Texture) {
        const cache = this.cache
        const json = this.json

        if (cache.textures.has(map)) return cache.textures.get(map)!

        const srcData = map.source.data
        const mimeType = map.userData.mimeType

        const hasRootPath = !map.isRenderTargetTexture && map.userData.rootPath && typeof map.userData.rootPath === 'string' &&
            isNonRelativeUrl(map.userData.rootPath)

        const externalImage = hasRootPath && !this.options.exporterOptions.embedUrlImages

        // Fast path: preserved source bytes available — emit them directly and skip
        // three.js's canvas re-encode (`ctx.drawImage` + `canvas.toBlob`). Deterministic
        // across runs/Chromium builds, preserves original quality, avoids GPU readback.
        // Only used when we're actually going to embed image bytes in the GLB —
        // if the user asked for URL-reference export, fall through to the existing
        // rootPath handling below.
        // Also only when the source bytes are what the canvas would produce - the canvas path
        // flips the pixels of flipY textures and resizes images larger than maxTextureSize.
        const srcBuf = (map.source as any)?._sourceImgBuffer as ArrayBuffer | Uint8Array<ArrayBuffer> | undefined
        const fastMimeOk = mimeType === 'image/jpeg' || mimeType === 'image/png' || mimeType === 'image/jpg'
        const maxSize = this.options.maxTextureSize ?? Infinity
        const image = map.image as {width: number, height: number} | undefined
        const sameAsCanvas = !map.flipY && !!image && image.width <= maxSize && image.height <= maxSize
        if (srcBuf && fastMimeOk && sameAsCanvas && !externalImage && !map.isRenderTargetTexture) {
            if (!json.textures) json.textures = []
            const fastMime = mimeType === 'image/jpg' ? 'image/jpeg' : mimeType
            const blob = new Blob([srcBuf], {type: fastMime})
            const sourceIndex = this.processImageBlob(blob, map)
            const textureDef: any = {
                sampler: this.processSampler(map),
                source: sourceIndex,
            }
            if (map.name) textureDef.name = map.name
            await this._invokeAllAsync(async(ext) => {
                ext.writeTexture && await ext.writeTexture(map, textureDef)
            })
            const index = json.textures.push(textureDef) - 1
            cache.textures.set(map, index)
            const imageDef = json.images ? json.images[sourceIndex] : null
            if (imageDef) {
                if (!imageDef.extras) imageDef.extras = {}
                if (map.source) imageDef.extras.uuid = map.source.uuid
                imageDef.extras.t_uuid = map.uuid
            }
            return index
        }

        if (externalImage) {
            if (srcData) { // handled below in GLTFWriter2.processImage
                // todo make sure its only Texture, check for svg etc
                this._externalImages.set(srcData, !!this.options.exporterOptions.embedUrlImagePreviews && !(map as any).isDataTexture)
            }
            delete map.userData.mimeType // for extensions like ktx2
        }

        let processed: number
        try {
            processed = await super.processTextureAsync(map)
        } finally {
            if (externalImage) {
                if (srcData) this._externalImages.delete(srcData)
                map.userData.mimeType = mimeType
            }
        }

        const textureDef = json.textures[processed]
        if (!textureDef) {
            console.error('No texture def', processed, map)
            return processed
        }

        // if (!textureDef.extras) textureDef.extras = {}

        if (externalImage) {
            if (!textureDef) {
                console.error('textureDef is null', processed, map)
                return processed
            }
            let uri = map.userData.rootPath
            const basePath = this.options.exporterOptions._basePath
            if (basePath && typeof uri === 'string' && uri.startsWith(basePath)) {
                uri = uri.slice(basePath.length)
            }
            if (textureDef.source >= 0) {
                // console.warn('textureDef.source is already set', processed, map)
                const img = this.json.images[textureDef.source]
                if (img.uri) {
                    console.warn('uri already set', img.uri)
                } else {
                    img.uri = uri
                    img.mimeType = mimeType
                    if (!img.extras) img.extras = {}
                    img.extras.flipY = map.flipY
                    img.extras.uri = uri // uri is removed by gltf-transform if bufferView is set
                }
            } else {
                textureDef.source = this.processImageUri(map.image, uri, map.flipY, mimeType)
            }
        }
        if (textureDef.source < 0) {
            console.error('textureDef.source cannot be saved', textureDef, map)
            delete textureDef.source // gltf spec allows undefined, not -1
        } else {
            const imageDef = json.images ? json.images[textureDef.source] : null
            if (imageDef) {
                if (!imageDef.extras) imageDef.extras = {}
                if (map.source) imageDef.extras.uuid = map.source.uuid

                imageDef.extras.t_uuid = map.uuid // todo: remove when extras supported by gltf-transform: https://github.com/donmccurdy/glTF-Transform/issues/645
            }
        }

        // map uuid, extras saved in processSampler.

        return processed
    }

    // Images of url-referenced textures are not embedded (or only as a 32px preview), see processTextureAsync
    processImage(image: any, format: PixelFormat, flipY: boolean, mimeType = 'image/png') {
        if (!image) return -1
        const external = this._externalImages.get(image)
        if (external === false) return -1
        const preview = external === true
        return super.processImage(image, format, flipY, mimeType, preview ? 32 : undefined, preview ? 32 : undefined)
    }

    /**
     * Used in GLTFWriter2.processTextureAsync for rootPath. Note that this does not check for options.exporterOptions.embedUrlImages, it must be done separately.
     * @param image
     * @param uri
     * @param flipY
     * @param mimeType
     */
    processImageUri(image: any, uri: string, flipY: boolean, mimeType = 'image/png') {

        const cache = this.cache
        const json = this.json

        if (!cache.images.has(image)) cache.images.set(image, {})

        const cachedImages = cache.images.get(image)

        const key = mimeType + ':flipY/' + flipY.toString()

        if (cachedImages[ key ] !== undefined) return cachedImages[ key ]

        if (!json.images) json.images = []

        const imageDef: any = {
            mimeType, uri,
            extras: {flipY},
        }

        const index = json.images.push(imageDef) - 1
        cachedImages[ key ] = index
        return index

    }
}
