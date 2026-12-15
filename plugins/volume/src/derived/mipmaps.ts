import {WebGL3DRenderTarget, WebGLRenderer} from 'threepipe'

/**
 * Builds the mip chain of a 3D render target from its level 0, with `gl.generateMipmap(TEXTURE_3D)`.
 *
 * three-modded 0.168 cannot: `WebGLTextures.updateRenderTargetMipmap` binds a 3D target's texture to `TEXTURE_2D`
 * (fixed upstream with `getTargetType`). Until it is fixed there, targets that need mips keep `generateMipmaps` off
 * (so three.js does not try) and call this after they are drawn. Report:
 * https://files.threepipe.org/s/report-three-3d-mipmaps/report.md
 *
 * The texture's format must be filterable and colour-renderable (R8, RG8, RGBA8; half float with
 * `EXT_color_buffer_half_float`). Its `minFilter` picks a mip level when it is sampled.
 */
export function generate3DMipmaps(renderer: WebGLRenderer, target: WebGL3DRenderTarget) {
    const texture = (renderer.properties.get(target.texture) as {__webglTexture?: WebGLTexture}).__webglTexture
    if (!texture) return false
    const gl = renderer.getContext() as WebGL2RenderingContext
    // through three.js's state, so its cache of the bound texture stays right
    renderer.state.bindTexture(gl.TEXTURE_3D, texture)
    gl.generateMipmap(gl.TEXTURE_3D)
    renderer.state.unbindTexture()
    return true
}

/**
 * Mip levels of a 3D texture of this size (down to 1 × 1 × 1).
 */
export function mipLevels(size: [number, number, number]) {
    return Math.floor(Math.log2(Math.max(size[0], size[1], size[2]))) + 1
}
