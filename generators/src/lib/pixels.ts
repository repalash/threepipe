/**
 * Pixel helpers of the texture generators: colours, a size x size RGBA image filled by a function, a normal map from a
 * height map, and the DataTexture of an image, made with the app's threepipe (`provided.threepipe`: a generator bundles
 * none).
 */
import type {DataTexture} from 'threepipe'

/** '#rrggbb' as [r, g, b] in 0..255 */
export function rgb(hex: string): [number, number, number] {
    const h = /^#?([0-9a-f]{6})$/i.exec(hex)?.[1] ?? '000000'
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
}

/** a + (b - a) t per channel */
export const mix = (a: number[], b: number[], t: number): [number, number, number] =>
    [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

export const clamp01 = (x: number) => x < 0 ? 0 : x > 1 ? 1 : x
export const smoothstep = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t) }

/**
 * A size x size RGBA image (Uint8Array), each pixel's colour from `fn(u, v)` with u, v in [0, 1) at the pixel's centre;
 * row 0 is v = 0 (a DataTexture is not flipped)
 */
export function image(size: number, fn: (u: number, v: number, x: number, y: number) => ArrayLike<number>): Uint8Array<ArrayBuffer> {
    const data = new Uint8Array(size * size * 4)
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const c = fn((x + 0.5) / size, (y + 0.5) / size, x, y)
        const i = (y * size + x) * 4
        data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = c.length > 3 ? c[3] : 255
    }
    return data
}

/** A height field (size x size, values 0..1) as an image: grey levels */
export function greyImage(size: number, height: Float32Array): Uint8Array<ArrayBuffer> {
    return image(size, (_u, _v, x, y) => { const g = Math.round(clamp01(height[y * size + x]) * 255); return [g, g, g] })
}

/**
 * A tangent-space normal map (OpenGL's convention, three.js's) of a height field that wraps at its edges (a tiling
 * texture): the slope by central differences, `strength` the height in pixels of a step from 0 to 1
 */
export function normalImage(size: number, height: Float32Array, strength: number): Uint8Array<ArrayBuffer> {
    const h = (x: number, y: number) => height[((y + size) % size) * size + ((x + size) % size)]
    return image(size, (_u, _v, x, y) => {
        // a DataTexture isn't flipped (flipY false): row 0 is v = 0, and rows go up with v, as OpenGL's +Y. n = (-dh/du, -dh/dv, 1)
        const dx = (h(x + 1, y) - h(x - 1, y)) * 0.5 * strength
        const dy = (h(x, y + 1) - h(x, y - 1)) * 0.5 * strength
        const len = Math.hypot(dx, dy, 1)
        return [(-dx / len * 0.5 + 0.5) * 255, (-dy / len * 0.5 + 0.5) * 255, (1 / len * 0.5 + 0.5) * 255]
    })
}

/** The app's threepipe, as a generator gets it (`ctx.provided.threepipe`) */
export type Threepipe = typeof import('threepipe')

/** A repeating DataTexture of an image, with mipmaps; `srgb` for colours, not for data (roughness, normals, heights) */
export function dataTexture(tp: Threepipe, data: Uint8Array<ArrayBuffer>, size: number, srgb: boolean, name = ''): DataTexture {
    const texture = new tp.DataTexture(data, size, size)
    texture.name = name
    if (srgb) texture.colorSpace = tp.SRGBColorSpace
    texture.wrapS = texture.wrapT = tp.RepeatWrapping
    texture.magFilter = tp.LinearFilter
    texture.minFilter = tp.LinearMipmapLinearFilter
    texture.generateMipmaps = true
    texture.anisotropy = 4
    texture.needsUpdate = true
    return texture
}
