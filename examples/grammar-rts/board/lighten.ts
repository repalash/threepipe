import type {Material, Object3D, Texture} from 'threepipe'

// Phones and tablets close a page that takes too much memory. The board has every material of the game on show at once,
// each with 2k images: here they are made smaller as they come, and the big ones let go.

const seen = new WeakSet<object>()
/** what our look never reads: heights and hollows of a photo (looklab/style.ts paints its own) */
const UNUSED = ['displacementMap', 'aoMap', 'bumpMap', 'lightMap', 'metalnessMap'] as const

/**
 * A material's images, none over `size` pixels; the originals are released. Each becomes a canvas the processor keeps: Safari on a
 * phone or a tablet drops all that its graphics process holds when memory runs short, an ImageBitmap (what a GLB file's pictures are)
 * among it, and a page has nothing left to draw it from again. `few`: and only the pictures our look reads
 */
export function lighten(m: Material, size: number, few = false) {
    if (few) for (const k of UNUSED) { const x = m as any; if (x[k]?.isTexture) { x[k] = null; if (k === 'metalnessMap') x.metalness = 0; m.needsUpdate = true } }
    for (const v of Object.values(m)) {
        const t = v as Texture | null
        if (!t?.isTexture || !t.source || seen.has(t.source)) continue
        const image = t.source.data as (ImageBitmap & HTMLImageElement) | null, w = image?.naturalWidth || image?.width || 0, h = image?.naturalHeight || image?.height || 0
        // (images only: not data, not compressed; one that is small and safe already stays)
        if (!w || !image || (image as any).data || (t as any).isCompressedTexture || image instanceof HTMLCanvasElement || Math.max(w, h) <= size && image instanceof HTMLImageElement) continue
        seen.add(t.source)
        const c = document.createElement('canvas'), k = Math.min(1, size / Math.max(w, h))
        c.width = Math.max(1, Math.round(w * k))
        c.height = Math.max(1, Math.round(h * k))
        const g = c.getContext('2d', {willReadFrequently: true})!
        g.imageSmoothingQuality = 'high'
        g.drawImage(image, 0, 0, c.width, c.height)
        t.source.data = c
        t.needsUpdate = true
        image.close?.()
    }
}

/** Lets go of a batch taken off: its buffers and the textures of its matrices (its material and its geometries' sources stay) */
export function release(o: Object3D | undefined) {
    o?.removeFromParent()
    o?.traverse(c => {
        const b = c as any
        // (one lent by the piece it belongs to is drawn again: items.ts)
        if (!b.isBatchedMesh || b.userData.at) return
        b.geometry.dispose()
        b._matricesTexture?.dispose()
        b._indirectTexture?.dispose()
        b._colorsTexture?.dispose()
    })
}
