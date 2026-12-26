import {
    AlphaFormat,
    AnyPixelFormat,
    DataTexture,
    DataUtils,
    DepthFormat,
    DepthStencilFormat,
    FloatType,
    HalfFloatType,
    LinearSRGBColorSpace,
    PixelFormat,
    RedFormat,
    RedIntegerFormat,
    RGBAFormat,
    RGBAIntegerFormat,
    RGBFormat,
    RGBIntegerFormat,
    RGFormat,
    RGIntegerFormat,
    Texture, DataTextureImageData,
    TextureDataType,
    UnsignedByteType,
    WebGLRenderer,
} from 'three'
import {canvasFlipY, LinearToSRGB} from 'ts-browser-helpers'

// mirrors the `PixelFormat` union in the three.js types (r177), update together
const pixelFormats = new Set<AnyPixelFormat>([AlphaFormat, RGBFormat, RGBAFormat, DepthFormat, DepthStencilFormat, RedFormat, RedIntegerFormat, RGFormat, RGIntegerFormat, RGBIntegerFormat, RGBAIntegerFormat])

/**
 * Check if a texture format is an uncompressed {@link PixelFormat}, the formats a render target can be created with (since three r177 `RenderTargetOptions.format` is a `PixelFormat`).
 * Compressed formats (like from KTX2, DDS files) return false.
 * @param format
 */
export function isPixelFormat(format: AnyPixelFormat): format is PixelFormat {
    return pixelFormats.has(format)
}

/**
 * The type of an HDR render target: half float when the device can render to it (`EXT_color_buffer_half_float`, or
 * `EXT_color_buffer_float` in WebGL2), else 8 bit. WebGL2 alone samples float textures but does not render to them, so
 * {@link getTextureDataType} (for loaded data) does not fit render targets. Used by the snapshots and the
 * SpatioTemporalDenoiser.
 */
// todo: remove the 8 bit path (and this check) when rendering to half float is supported everywhere
export function renderableHdrType(renderer: WebGLRenderer): TextureDataType {
    const ext = renderer.extensions
    return ext.has('EXT_color_buffer_half_float') || renderer.capabilities.isWebGL2 && ext.has('EXT_color_buffer_float') ? HalfFloatType : UnsignedByteType
}

export function getTextureDataType(renderer?: WebGLRenderer): TextureDataType {
    if (!renderer) return UnsignedByteType
    const halfFloatSupport = renderer.extensions.has('EXT_color_buffer_half_float') || renderer.capabilities.isWebGL2 && renderer.extensions.has('EXT_color_buffer_float')
    const floatSupport = renderer.capabilities.isWebGL2 || renderer.extensions.has('OES_texture_float') || renderer.extensions.has('WEBGL_color_buffer_float')
    return halfFloatSupport ? HalfFloatType : floatSupport ? FloatType : UnsignedByteType
}

export function textureDataToImageData(imgData: DataTextureImageData | ImageData | {data: Float32Array|Uint16Array|Uint8Array, width: number, height: number}, colorSpace?: string, outData?: ImageData) {
    const data = outData?.data ?? new Uint8ClampedArray(imgData.height * imgData.width * 4)
    const src = imgData.data as ArrayLike<number> // DataTextureImageData.data is an ArrayBufferView since three r172 types
    const isFloat32 = imgData.data instanceof Float32Array
    const isUint16 = imgData.data instanceof Uint16Array

    for (let i = 0; i < data.length; i++) {

        if (isFloat32) { // Float32
            data[i] = src[i] * 255
        } else if (isUint16) { // Uint16 (half float)
            data[i] = DataUtils.fromHalfFloat(src[i]) * 255
        } else { // Uint8
            data[i] = src[i]
        }

        if (colorSpace === LinearSRGBColorSpace) {
            data[i] = LinearToSRGB(data[i] / 255.0) * 255
        }
        // todo: rgbm?

    }
    return outData ?? new ImageData(data, imgData.width, imgData.height)
}

/**
 *
 * @param texture
 * @param maxWidth
 * @param flipY
 * @param canvas
 */
export function textureToCanvas(texture: Texture|DataTexture, maxWidth: number, flipY = false) {
    const img = (texture as DataTexture).isDataTexture ?
        textureDataToImageData((texture as DataTexture).image, texture.colorSpace) :
        texture.image as TexImageSource // any other texture holds an image the canvas can draw (three r181 types Texture.image as unknown)
    return texImageToCanvas(img, maxWidth, flipY)
}

export function texImageToCanvas(image: TexImageSource, maxWidth: number, flipY = false) {
    let width, height
    if (!window.VideoFrame) window.VideoFrame = HTMLVideoElement as any
    if (image instanceof window.VideoFrame) {
        width = image.displayWidth
        height = image.displayHeight
    } else {
        width = image.width || (image as HTMLVideoElement).videoWidth || (image as HTMLImageElement).naturalWidth || 1
        height = image.height || (image as HTMLVideoElement).videoHeight || (image as HTMLImageElement).naturalHeight || 1
    }
    if (window.VideoFrame as any === HTMLVideoElement) delete (window as any).VideoFrame
    const canvas = document.createElement('canvas')
    // resize it to the size of our image
    canvas.width = Math.min(maxWidth, width)
    canvas.height = Math.floor(1.0 + canvas.width * height / width)

    const ctx = canvas.getContext('2d')
    if (!ctx) {
        console.error('textureToDataUrl: could not get canvas context')
        return canvas
    }

    if (flipY === true) {

        ctx.translate(0, canvas.height)
        ctx.scale(1, -1)

    }

    let needsFlipY = false
    if ((image as ImageData).data !== undefined) { // THREE.DataTexture
        const imageData = image as ImageData

        if (width !== canvas.width || height !== canvas.height) {
            const tempCanvas = document.createElement('canvas')
            tempCanvas.width = width
            tempCanvas.height = height
            const tempCtx = tempCanvas.getContext('2d')
            if (!tempCtx) {
                console.error('textureToDataUrl: could not get temp canvas context')
                ctx.putImageData(imageData, 0, 0)
            } else {
                tempCtx.putImageData(imageData, 0, 0) // for resize
                ctx.drawImage(tempCanvas, 0, 0, canvas.width, canvas.height)
            }
        } else {
            ctx.putImageData(imageData, 0, 0)
            if (flipY) needsFlipY = true // because of putImageData
        }

    } else {
        ctx.drawImage(image as any, 0, 0, canvas.width, canvas.height)
    }
    return !needsFlipY ? canvas : canvasFlipY(canvas)
}

export function textureToDataUrl(texture: Texture|DataTexture, maxWidth: number, flipY: boolean, mimeType?: string, quality?: number) {
    return textureToCanvas(texture, maxWidth, flipY).toDataURL(mimeType, quality)
}
export async function textureToBlob(texture: Texture|DataTexture, maxWidth: number, flipY: boolean, mimeType?: string, quality?: number) {
    const canvas = textureToCanvas(texture, maxWidth, flipY)
    return new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(blob => {
            if (blob) resolve(blob)
            else reject(new Error('Failed to create blob'))
        }, mimeType, quality)
    })
}
