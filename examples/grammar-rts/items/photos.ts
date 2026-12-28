import type {ThreeViewer} from 'threepipe'

// The buildings' photos, small copies that come with the game (tools/photos.mjs): 5 MB in place of 110. Whoever asks for a photo of the
// catalog gets the copy; for one that our look never reads, a single grey dot.

const NONE = 'data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA=='
export async function photos(viewer: ThreeViewer): Promise<void> {
    const at = new URL('../photos/', import.meta.url), list = await fetch(new URL('list.json', at)).then(async r => r.ok ? r.json() : {}).catch(() => ({})) as Record<string, string | null>
    viewer.assetManager.importer.addURLModifier(url => { const file = list[url]; return file === undefined ? url : file === null ? NONE : new URL(file, at).href })
}
