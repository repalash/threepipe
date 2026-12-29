import type {ThreeViewer} from 'threepipe'

// The buildings' photos, small copies that come with the game (tools/photos.mjs): 5 MB in place of 110. Whoever asks for a photo of the
// catalog gets the copy; for one that our look never reads, a single grey dot.

const NONE = 'data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA=='
const at = new URL('../photos/', import.meta.url)
let list: Promise<Record<string, string | null>> | null = null
/** where the copy of a photo is (itself: there is none) */
export async function copyOf(url: string): Promise<string> { const l = await (list ??= fetch(new URL('list.json', at)).then(async r => r.ok ? r.json() : {}).catch(() => ({}))), file = l[url]; return file === undefined ? url : file === null ? NONE : new URL(file, at).href }
/** `all`: for the original, which reads every sort of them */
export async function photos(viewer: ThreeViewer, all = false): Promise<void> {
    if (!all) await copyOf('')
    const l = all ? await fetch(new URL('list-all.json', at)).then(async r => r.ok ? r.json() : {}).catch(() => ({})) as Record<string, string | null> : (await list)!
    viewer.assetManager.importer.addURLModifier(url => { const file = l[url]; return file === undefined ? url : file === null ? NONE : new URL(file, at).href })
}
