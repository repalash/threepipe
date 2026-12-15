import {HalfFloatType, IWebGLRenderer, TextureDataType, UnsignedByteType} from 'threepipe'

/**
 * The type of an HDR render target: half float when the device can render to it (`EXT_color_buffer_half_float`, or
 * `EXT_color_buffer_float` in WebGL2), else 8 bit. WebGL2 alone samples float textures but does not render to them, so
 * `getTextureDataType` (for loaded data) does not fit render targets. The same rule as threepipe's snapshot targets.
 */
// todo: remove the 8 bit path (and this check) when rendering to half float is supported everywhere
export function renderableHdrType(renderer: IWebGLRenderer): TextureDataType {
    const ext = renderer.extensions
    return ext.has('EXT_color_buffer_half_float') || renderer.capabilities.isWebGL2 && ext.has('EXT_color_buffer_float') ? HalfFloatType : UnsignedByteType
}
