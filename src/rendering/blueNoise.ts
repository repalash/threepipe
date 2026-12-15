import {DataTexture, NearestFilter, NoColorSpace, RepeatWrapping, RGBAFormat, UnsignedByteType} from 'three'
import {BLUE_NOISE_RG_BASE64, BLUE_NOISE_SIZE} from './blueNoiseData'

/**
 * The tile of two-channel blue noise of {@link RenderManager.blueNoiseTexture}: 64x64, the noise in R and G of an RGBA8
 * texture (RG8 textures are WebGL 2 only), nearest filter, repeat wrap.
 */
export function makeBlueNoiseTexture(): DataTexture {
    const rg = atob(BLUE_NOISE_RG_BASE64), n = BLUE_NOISE_SIZE * BLUE_NOISE_SIZE
    const data = new Uint8Array(n * 4)
    for (let i = 0; i < n; i++) {
        data[i * 4] = rg.charCodeAt(i * 2)
        data[i * 4 + 1] = rg.charCodeAt(i * 2 + 1)
        data[i * 4 + 3] = 255
    }
    const tex = new DataTexture(data, BLUE_NOISE_SIZE, BLUE_NOISE_SIZE, RGBAFormat, UnsignedByteType)
    tex.name = 'blueNoise'
    tex.magFilter = tex.minFilter = NearestFilter
    tex.wrapS = tex.wrapT = RepeatWrapping
    tex.generateMipmaps = false
    tex.colorSpace = NoColorSpace
    tex.needsUpdate = true
    return tex
}
