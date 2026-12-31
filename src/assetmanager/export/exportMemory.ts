import type {Object3D} from 'three'

/**
 * About how many bytes the export of an object as a GLB needs at its peak: the bytes of its geometry (unique buffers,
 * morph targets included) and textures (decoded pixels), times what the export holds at once. Measured in Chromium:
 * a GLB holds the scene's buffers, the file and its Blob (about 3 times), Draco compression adds gltf-transform's
 * document and the encoder's copy (2 times more), encryption the encrypted copy (once more).
 * An estimate, used to warn before an export that can crash the page ({@link AssetExporter.memoryBudget}).
 * @param obj - the object or scene root to export
 * @param options - `compress` (Draco) and `encrypt`, as in the export options
 */
export function estimateExportMemory(obj: Object3D, options: {compress?: boolean, encrypt?: boolean} = {}): number {
    const arrays = new Set<ArrayBufferView>()
    const images = new Set<any>()
    const addAttribute = (attr: any) => {
        const array = attr?.isInterleavedBufferAttribute ? attr.data?.array : attr?.array
        if (array && ArrayBuffer.isView(array)) arrays.add(array)
    }
    obj.traverse((o: any) => {
        const geometry = o.geometry
        if (geometry) {
            for (const attr of Object.values(geometry.attributes ?? {})) addAttribute(attr)
            for (const list of Object.values(geometry.morphAttributes ?? {})) for (const attr of list as any[]) addAttribute(attr)
            addAttribute(geometry.index)
        }
        for (const material of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) {
            for (const value of Object.values(material)) {
                const image = (value as any)?.isTexture ? (value as any).source?.data ?? (value as any).image : undefined
                if (image) images.add(image)
            }
        }
    })
    let bytes = 0
    for (const array of arrays) bytes += array.byteLength
    for (const image of images) {
        // a DataTexture has its data; an image is written from its decoded pixels (RGBA)
        bytes += image.data?.byteLength ?? (image.width ?? 0) * (image.height ?? 0) * 4
    }
    return bytes * (3 + (options.compress ? 2 : 0) + (options.encrypt ? 1 : 0))
}

/**
 * The page runs in a browser on an iPhone or an iPad (iPadOS also reports itself as a Mac, with touch). Safari there
 * reloads the page, without an error to catch, when it needs more than about 1.5 to 2 GB of memory (the limit depends
 * on the device, and Apple does not publish it).
 */
export function isIOSBrowser(): boolean {
    if (typeof navigator === 'undefined') return false
    return /iPhone|iPad|iPod/.test(navigator.userAgent) || navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1
}
