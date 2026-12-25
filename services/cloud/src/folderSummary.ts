/**
 * What the Files page shows of an upload folder (`s/<slug>`, `p/<name>`, `b/<repo>/<ref>`, `a/<id>`), from the list of
 * its files: how many and how big, what kinds, the file to open and a picture for its card. No imports: the unit tests
 * (test/folderSummary.test.mjs) load this file as it is.
 */
export type FileKind = 'page' | 'model' | 'image' | 'video' | 'doc' | 'other'

const KINDS: [FileKind, RegExp][] = [
    ['page', /\.html?$/i],
    ['model', /\.(?:glb|gltf|vrm|fbx|obj|stl|ply|3mf|amf|dae|3dm|usdz|usda|usdc|usd|blend|drc|splat|ksplat|spz|step|stp|iges|igs|brep|pcd|vox)$/i],
    ['image', /\.(?:png|jpe?g|webp|avif|gif|svg|hdr|exr|ktx2|tiff?)$/i],
    ['video', /\.(?:mp4|webm|mov|m4v)$/i],
    ['doc', /\.(?:md|markdown|txt|pdf|csv)$/i],
]
export const kindOf = (path: string): FileKind => KINDS.find(([, re]) => re.test(path))?.[0] ?? 'other'

export interface ListedFile {
    /** the path in the folder */
    path: string
    size: number
    /** ISO time */
    uploaded: string
    /** who made it, as recorded at upload (src/uploads.ts madeBy) */
    by?: MadeBy
}

/** Who made an upload: the access link it came through and what the uploader said of itself. */
export interface MadeBy {link?: string, link_name?: string, agent?: string, session?: string, note?: string}

export interface FolderSummary {
    files: number
    size: number
    /** the newest upload in the folder, ISO */
    updated: string
    /** the kinds in the folder; the files of a site (under a folder with an index.html) count as its page only */
    kinds: FileKind[]
    /** the file to open, a path in the folder */
    entry: string
    entry_kind: FileKind
    /** an image for the card, a path in the folder */
    thumb?: string
    /** the folder has more files than were read: `files` and `size` are of the ones read */
    more?: boolean
    /** who made its files: each different link, agent and session once (the notes are on the files), newest first */
    by?: MadeBy[]
}

/** Images a browser shows, and that are not too big to load on a page with many cards. */
const THUMB = /\.(?:png|jpe?g|webp|avif|gif)$/i
export const THUMB_BYTES_MAX = 4 * 1024 * 1024
/** A file name that says it is a picture of the thing. */
const THUMB_NAME = /(?:^|[-_. ])(?:preview|poster|thumb|thumbnail|cover|screenshot|hero|og)(?=[-_. \d])/i
/** Of two images that fit as well, one up to this size is taken before a bigger one. */
const THUMB_BYTES_SMALL = 1024 * 1024
/** Models whose textures are files of their own: the images in their folder are textures, unless their name says otherwise. */
const TEXTURED = /\.(?:gltf|obj|fbx|dae|usda|usdc|usd)$/i
/** A page about the upload, not the upload. */
const ABOUT = /^(?:licen[cs]e|credits?|notice|readme|attribution)\b.*\.html?$/i

const depth = (path: string) => path.split('/').length
const dirOf = (path: string) => path.slice(0, path.lastIndexOf('/') + 1)
const baseOf = (path: string) => path.slice(path.lastIndexOf('/') + 1)

/** The first in the order of `keys` (numbers, smaller first), then by path. */
function best<T extends {path: string}>(list: T[], keys: (f: T) => number[]): T | undefined {
    const rank = new Map(list.map(f => [f, keys(f)]))
    return list.slice().sort((a, b) => {
        const x = rank.get(a)!, y = rank.get(b)!
        for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i]
        return a.path < b.path ? -1 : 1
    })[0]
}

/** The summary of a folder's files; undefined when it has none (every file was deleted). */
export function summarize(files: ListedFile[], more = false): FolderSummary | undefined {
    if (!files.length) return undefined
    const sites = files.filter(f => /^index\.html?$/i.test(baseOf(f.path))).map(f => dirOf(f.path))
    const inSite = (path: string) => sites.some(dir => path.startsWith(dir))
    const kinds = new Set<FileKind>()
    let size = 0, updated = ''
    for (const f of files) {
        size += f.size
        if (f.uploaded > updated) updated = f.uploaded
        kinds.add(inSite(f.path) ? 'page' : kindOf(f.path))
    }
    if (kinds.size > 1) kinds.delete('other')

    // what to open: the topmost page (index.html before others), then a model, a video, a write-up (a licence page too), an image
    const order: FileKind[] = ['page', 'model', 'video', 'doc', 'image', 'other']
    const loose = files.filter(f => !inSite(f.path) || kindOf(f.path) === 'page')
    const entry = best(loose, f => [
        order.indexOf(ABOUT.test(baseOf(f.path)) ? 'doc' : kindOf(f.path)), depth(f.path), /^(?:index\.html?|readme\.md)$/i.test(baseOf(f.path)) ? 0 : 1,
    ])!

    // the card's picture: one named as a preview, else an image outside a site or next to its index.html (deeper ones
    // are the site's own textures and icons), nor a model's textures (its picture has its name: lamp.gltf, lamp.png)
    const model = TEXTURED.test(entry.path) ? baseOf(entry.path).replace(/\.[^.]+$/, '') + '.' : ''
    const thumb = best(files.filter(f => THUMB.test(f.path) && f.size <= THUMB_BYTES_MAX
        && (THUMB_NAME.test(baseOf(f.path)) || !inSite(f.path) || sites.includes(dirOf(f.path)))
        && (!model || THUMB_NAME.test(baseOf(f.path)) || baseOf(f.path).startsWith(model))),
    f => [THUMB_NAME.test(baseOf(f.path)) ? 0 : 1, depth(f.path), f.size <= THUMB_BYTES_SMALL ? 0 : 1])

    // who made it: the newest uploads first, each link, agent and session once
    const by: MadeBy[] = [], seen = new Set<string>()
    for (const f of files.slice().sort((a, b) => a.uploaded < b.uploaded ? 1 : -1)) {
        if (!f.by) continue
        const who: MadeBy = {...f.by}
        delete who.note
        const id = JSON.stringify(who)
        if (Object.keys(who).length && !seen.has(id)) { seen.add(id); by.push(who) }
    }

    return {files: files.length, size, updated, ...by.length ? {by} : {}, kinds: KINDS.map(k => k[0]).concat('other').filter(k => kinds.has(k)),
        entry: entry.path, entry_kind: kindOf(entry.path), ...thumb ? {thumb: thumb.path} : {}, ...more ? {more} : {}}
}
