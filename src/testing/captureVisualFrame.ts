import type {ThreeViewer} from '../viewer/ThreeViewer'
import type {GBufferPlugin} from '../plugins/pipeline/GBufferPlugin'
import type {VisualFrame} from './visual-validation'

/** Decode the byte attachments of GBufferPlugin. WebGL starts at the bottom, ImageData at the top. */
export function unpackVisualGBuffer(width: number, height: number, packed: Uint8Array, flags?: Uint8Array) {
    const n = width * height
    if (packed.length !== 4 * n || flags && flags.length !== 4 * n) throw new Error('Unexpected G-buffer size')
    const mask = new Uint8Array(n), depth = new Float32Array(n), normals = new Float32Array(3 * n)
    const materialIds = flags ? new Uint8Array(n) : undefined
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const i = y * width + x, j = ((height - 1 - y) * width + x) * 4
            // The clear colour is white. Even the far plane packs as (255, 0).
            if (packed[j] === 255 && packed[j + 1] === 255) continue
            mask[i] = 1
            depth[i] = ((packed[j] + packed[j + 1] / 255) / 255) ** 2
            // GBufferPlugin.unpack.glsl. Clamp quantization overshoot at the edge of the disk.
            const u = packed[j + 2] * 4 / 255 - 2, v = packed[j + 3] * 4 / 255 - 2
            const r2 = Math.min(4, u * u + v * v)
            const scale = Math.sqrt(1 - r2 / 4)
            normals[3 * i] = u * scale
            normals[3 * i + 1] = v * scale
            normals[3 * i + 2] = 1 - r2 / 2
            if (materialIds && flags) materialIds[i] = flags[j + 2]
        }
    }
    return {mask, depth, normals, materialIds}
}

/**
 * Read one fresh frame of a stationary viewer. With `gbuffer`, also read the existing
 * single-sampled RGBA8 GBufferPlugin target. No render passes or material overrides are installed.
 * Capture after assets have loaded, with fixed camera, lighting, resolution and timeline.
 */
export async function captureVisualFrame(viewer: ThreeViewer, {gbuffer = false} = {}): Promise<VisualFrame> {
    const camera = viewer.scene.mainCamera
    const {renderManager} = viewer
    if (!viewer.renderEnabled || !camera.visible || !renderManager.defaultRenderToScreen) {
        throw new Error('Visual capture requires a visible camera and rendering to the canvas')
    }
    // postFrame also fires when the viewer skips rendering (e.g. a zero-sized viewport).
    const previous = renderManager.totalFrameCount
    viewer.setDirty()
    if (!await viewer.nextFrame() || !viewer.renderEnabled || viewer.scene.mainCamera !== camera ||
        renderManager.totalFrameCount === previous || !renderManager.defaultRenderToScreen) {
        throw new Error('Visual capture interrupted')
    }
    const {width, height} = viewer.canvas
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Visual capture requires Canvas 2D')
    ctx.drawImage(viewer.canvas, 0, 0)
    const frame: VisualFrame = {
        width, height, data: ctx.getImageData(0, 0, width, height).data,
        camera: [...camera.matrixWorldInverse.elements, ...camera.projectionMatrix.elements],
    }
    if (!gbuffer) return frame
    const plugin = viewer.getPlugin<GBufferPlugin>('GBuffer')
    const target = plugin?.target
    if (!target || !plugin.pass?.enabled || target.samples || target.width !== width || target.height !== height) {
        throw new Error('Enable GBufferPlugin with a matching, single-sampled target')
    }
    // A registered pass can remain enabled even when a manual pipeline omits it.
    if (!renderManager.composer.passes.includes(plugin.pass) || plugin.pass.renderToScreen) {
        throw new Error('The active pipeline must render into the G-buffer')
    }
    const read = (index: number) => {
        const bytes = renderManager.renderTargetToBuffer(target, index)
        if (!(bytes instanceof Uint8Array)) throw new Error('Visual capture requires an RGBA8 G-buffer')
        return bytes
    }
    return {...frame, ...unpackVisualGBuffer(width, height, read(0), plugin.flagsTexture ? read(1) : undefined)}
}
