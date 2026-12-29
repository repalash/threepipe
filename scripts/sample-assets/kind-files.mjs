// The files of the catalog's `image`, `file` and `preset` kinds: which formats each takes, how a browser shows a file, and what is
// wrong with an asset's files. One list, shared by the Worker's rules (services/cloud/src/catalogRules.ts, which checks
// every write with kindFilesProblem) and the catalog scripts (catalog-tables.mjs, which checks a set before writing it).
// The /catalog page (services/cloud/src/page/catalog.client.js) keeps its own copy of IMAGE_FORMATS and FILE_VIEWS: it is
// a plain script, served as text.
//
//   image  a picture: concept art, UI concepts, reference sheets, renders. Its files are in a browser image format; several
//          files are other sizes of the picture, or, with metadata.frames {count, fps}, the frames of a sequence in order
//   file   anything else: code, docs, data, zips, video, audio. A download, its format the extension of its url; a browser
//          shows text, markdown, pdf, video and audio (metadata.view, set by the Worker from the default file's format)
//   preset settings an app applies: a json file, metadata.preset {app, type} which app reads it and what it sets

/** The formats of an image: what a browser shows in an <img>, which runs no script (an SVG's neither) */
export const IMAGE_FORMATS = ['png', 'jpg', 'jpeg', 'webp', 'avif', 'gif', 'svg']
/** The frames of a sequence at most (its files): a render of a few seconds at 24 or 30 fps is 100 to 400 frames */
export const FRAMES_MAX = 1000

/**
 * How a browser shows a file of the `file` kind, by its format; any other format is a download only. Text is shown as
 * text, never run or rendered (an html or svg file too).
 */
export const FILE_VIEWS = {
    text: ['txt', 'log', 'csv', 'tsv', 'json', 'jsonl', 'xml', 'yaml', 'yml', 'toml', 'ini', 'cfg', 'conf', 'env',
        'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'html', 'htm', 'css', 'scss', 'svg', 'py', 'sh', 'bash', 'zsh', 'ps1', 'bat',
        'glsl', 'vert', 'frag', 'wgsl', 'hlsl', 'c', 'h', 'cpp', 'hpp', 'cc', 'cs', 'rs', 'go', 'java', 'kt', 'swift', 'rb',
        'php', 'lua', 'sql', 'gd', 'gdshader', 'tscn', 'tres', 'osl', 'mtl', 'gltf'],
    markdown: ['md', 'markdown'],
    pdf: ['pdf'],
    video: ['mp4', 'm4v', 'webm', 'ogv'],
    audio: ['mp3', 'wav', 'ogg', 'oga', 'opus', 'm4a', 'aac', 'flac', 'weba'],
}
/** The views of a file: FILE_VIEWS' keys, and `download` (a browser can't show it: a zip, a .blend) */
export const VIEWS = [...Object.keys(FILE_VIEWS), 'download']

/** How a browser shows a file of this format: text, markdown, pdf, video, audio or download */
export function fileView(format) {
    for (const [view, formats] of Object.entries(FILE_VIEWS)) if (formats.includes(format)) return view
    return 'download'
}

/** The extension of a URL's file name, lower case (`a/x/Apply.PY` → `py`), or '' when it has none */
export function urlExtension(url) {
    let last = ''
    try { last = new URL(url).pathname.split('/').pop() ?? '' } catch { return '' }
    try { last = decodeURIComponent(last) } catch { /* a malformed escape: the name as it is */ }
    return /\.([A-Za-z0-9]{1,16})$/.exec(last)?.[1]?.toLowerCase() ?? ''
}
// the same format by two extensions (the catalog scripts write jpg for .jpeg: catalog-tables.mjs extensionOf)
const SAME = {jpeg: 'jpg', htm: 'html', tif: 'tiff', yml: 'yaml'}
const sameFormat = (a, b) => a === b || (SAME[a] ?? a) === (SAME[b] ?? b)

const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/
const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v)

/**
 * What is wrong with the files of an asset of the kind `image`, `file` or `preset`, or '' (any other kind: ''). `files` in the order
 * sent ({format, url, map_urls?, is_default, ...}), `metadata` the asset's. An image: each file a url in an
 * image format; metadata.frames {count, fps} makes them a sequence, count its number of files. A file: each one a url,
 * its format the url's extension (when it has one). A file's metadata.view is not checked: a write replaces it with the one
 * its default file's format gives (fileView), so a row exported before FILE_VIEWS changed is written again as it is.
 */
export function kindFilesProblem(kind, files, metadata) {
    const m = isObject(metadata) ? metadata : {}
    if (kind === 'image') {
        for (const [i, f] of files.entries()) {
            if (!f.url) return `files[${i}]: an image's file is a picture with its url (no map_urls)`
            if (!IMAGE_FORMATS.includes(f.format)) return `files[${i}]: format ${f.format}: an image is ${IMAGE_FORMATS.join(', ')} (an hdr or exr is an environment, a ktx2 a texture; any other file is a file)`
        }
        if (m.frames !== undefined && m.frames !== null) {
            const fr = m.frames
            if (!isObject(fr)) return 'metadata.frames: a sequence is {count, fps}, its files the frames in order'
            const other = Object.keys(fr).find(k => k !== 'count' && k !== 'fps')
            if (other) return `metadata.frames.${other}: not a field (count, fps)`
            if (fr.count !== files.length) return `metadata.frames.count: the number of frames, its files (${files.length}), in order, the first the default`
            if (!(typeof fr.fps === 'number' && fr.fps > 0 && fr.fps <= 240)) return 'metadata.frames.fps: the frames a second it plays at (24, 30, ...), up to 240'
            if (files.length < 2) return 'metadata.frames: a sequence has two frames or more'
            if (!files[0].is_default) return 'files: a sequence\'s first frame is its default file (is_default, the asset\'s url)'
        }
        return ''
    }
    if (kind === 'file') {
        for (const [i, f] of files.entries()) {
            if (!f.url) return `files[${i}]: a file is a download with its url (no map_urls)`
            const ext = urlExtension(f.url)
            if (ext && !sameFormat(f.format, ext)) return `files[${i}]: format ${f.format}: a file's format is the extension of its url (${ext})`
        }
        return ''
    }
    if (kind === 'preset') {
        for (const [i, f] of files.entries())
            if (!f.url || f.format !== 'json') return `files[${i}]: a preset is a json file with its url`
        const p = m.preset
        if (!isObject(p) || !SLUG.test(p.app ?? '') || !SLUG.test(p.type ?? '')) return 'metadata.preset: {app, type}, the app that reads it and what it sets (photo-studio, lighting)'
        const other = Object.keys(p).find(k => k !== 'app' && k !== 'type')
        if (other) return `metadata.preset.${other}: not a field (app, type)`
        return ''
    }
    return ''
}

/** The MIME type of an image or a file by its format, for a page's schema.org record; undefined when not known */
export const MIME_TYPES = {
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', avif: 'image/avif', gif: 'image/gif', svg: 'image/svg+xml',
    txt: 'text/plain', md: 'text/markdown', markdown: 'text/markdown', csv: 'text/csv', json: 'application/json', html: 'text/html', js: 'text/javascript',
    mjs: 'text/javascript', css: 'text/css', py: 'text/x-python', xml: 'application/xml', pdf: 'application/pdf', zip: 'application/zip',
    mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', ogv: 'video/ogg', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg',
    opus: 'audio/opus', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', weba: 'audio/webm',
}
