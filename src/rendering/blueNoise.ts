import {DataTexture, NearestFilter, NoColorSpace, RepeatWrapping, RGBAFormat, UnsignedByteType} from 'three'
import {BLUE_NOISE_RGBA_BASE64, BLUE_NOISE_SIZE} from './blueNoiseData'

/**
 * The tile of blue noise of {@link RenderManager.blueNoiseTexture}: 64x64 RGBA8, four independent channels of blue
 * noise, nearest filter, repeat wrap.
 */
export function makeBlueNoiseTexture(): DataTexture {
    const bytes = atob(BLUE_NOISE_RGBA_BASE64)
    const data = new Uint8Array(BLUE_NOISE_SIZE * BLUE_NOISE_SIZE * 4)
    for (let i = 0; i < data.length; i++) data[i] = bytes.charCodeAt(i)
    const tex = new DataTexture(data, BLUE_NOISE_SIZE, BLUE_NOISE_SIZE, RGBAFormat, UnsignedByteType)
    tex.name = 'blueNoise'
    tex.magFilter = tex.minFilter = NearestFilter
    tex.wrapS = tex.wrapT = RepeatWrapping
    tex.generateMipmaps = false
    tex.colorSpace = NoColorSpace
    tex.needsUpdate = true
    return tex
}
