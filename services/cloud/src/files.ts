import type {Context, Next} from 'hono'
import type {CloudEnv} from './env'
import {verifySigned} from './drive'
import config from 'virtual:teenybase'
import {isMarkdownPath, markdownDecidedByUserAgent, markdownResponse, wantsRenderedMarkdown, wantsVideoPage} from './markdown.js'
import {isVideoPath, videoResponse} from './video.js'
import {type ByteRange, readFile, unsatisfiable} from './range'
import {ASSET_CACHE, FILES_BROWSER_CACHE, FILES_EDGE_CACHE, MARKDOWN_RENDER_BYTES, MISSING_EDGE_CACHE} from './limits'
import {scopeTag} from './cache'
import {checkLimits, clientIp} from './rateLimit'

const HTML_SANDBOX = 'sandbox allow-scripts allow-forms allow-popups allow-modals allow-downloads allow-pointer-lock allow-presentation'
/**
 * Types a browser shows without running anything (a PDF viewer does not work sandboxed); every other type gets the
 * sandbox. A `+xml` type is not passive whatever its top-level type (`model/x3d+xml`): browsers parse it as XML, which can run scripts.
 */
const PASSIVE = /^(?:image\/(?:png|jpeg|gif|webp|avif|x-icon|ktx2)|(?:video|audio|font|model)\/(?![\w.+-]*\+xml)[\w.+-]+|application\/(?:pdf|json|wasm|zip|octet-stream)|text\/(?:javascript|css|plain|markdown))\s*(?:;|$)/

/**
 * Serves the cloud bucket on FILES_HOST (or under /_files/ on the API host when FILES_HOST is not set): one R2 read per
 * request, no database. Owner, deletion and visibility are read from the object's metadata (an `expires` left on a
 * share from before shares stopped expiring is ignored).
 * Everything but passive types (HTML, SVG, XHTML, a type given at upload) gets a sandbox CSP: its scripts run in an
 * opaque origin, away from the API host's sessions. A .md file opened in a browser renders to a page that runs no script
 * (src/markdown.js, from ij-share); curl and agents get the file as it is, and `?raw=1` shows it raw in a browser. A video
 * opened in a browser gets a player page the same way (src/video.js); its <video> reads the file, which takes one Range
 * ({@link readFile}).
 *
 *   /<s|a|b|p>/<path>                  public
 *   /d/<handle>/<item>/<file>          a drive item shared as `link` (src/drive.ts)
 *   /t/<exp>.<sig>/d/<handle>/<item>/… a private drive item, signed (src/drive.ts)
 *
 * Caching (src/limits.ts): public files are kept a minute by browsers and by the edge cache in front of the Worker, a/ files
 * a year; a 404 or 410 there a minute at the edge only. Each is tagged with its upload scope (`p/<name>`, `a/<hash>/<name>`, an a/ folder's `a/<id>`)
 * for a purge (only a/ removals purge: src/limits.ts). Drive files (d/, t/) are `private`: never stored at the edge.
 * The rendered pages (markdown, video player) are `private` too. The edge answers a Range itself, from the whole file it
 * stores (it asks the Worker without the Range, and never stores a 206); a Range that reaches the Worker (drive files,
 * `teeny dev`) is answered by {@link readFile}.
 * Requests that reach the Worker count towards FILES_RL (src/rateLimit.ts).
 */
export async function filesHost(c: Context<CloudEnv>, next: Next) {
    const url = new URL(c.req.url)
    let path: string
    if (c.env.FILES_HOST) {
        if (url.hostname !== c.env.FILES_HOST) return next()
        path = url.pathname
    } else {
        if (!url.pathname.startsWith('/_files/')) return next()
        path = url.pathname.slice('/_files'.length)
    }
    const limited = await checkLimits(c, [['FILES_RL', clientIp(c.req.raw)]])
    if (limited) return limited
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') return c.text('method not allowed', 405)
    // the files host's own address has no file: the cloud's pages
    if (c.env.FILES_HOST && path === '/') return c.redirect(`${config.appUrl}/drive`, 302)
    // with the CORS header too: a sandboxed page (origin null) then sees the 404 itself, not a CORS error. A missing public
    // file (`missing` is its key) is kept a minute at the edge.
    let missing: string | undefined
    const plain = async(text: string, status: 404 | 410) => c.text(text, status, {'access-control-allow-origin': '*', ...await missingCache(missing)})
    const notFound = () => plain('not found', 404)
    let key: string
    try {
        key = decodeURIComponent(path).normalize('NFC').replace(/^\/+/, '')
    } catch {
        return notFound() // a malformed %-escape
    }
    if (key.split('/').some(s => s === '..' || s.startsWith('.'))) return notFound()

    // a private drive file is read through a signed URL: /t/<exp>.<sig>/d/<handle>/<item>/<file>
    let signed: string | undefined
    if (key.startsWith('t/')) {
        const [, token, ...rest] = key.split('/')
        signed = token
        key = rest.join('/')
        if (!key.startsWith('d/')) return notFound()
    }
    if (!/^[sabpd]\/./.test(key)) return notFound()
    if (key.endsWith('/')) key += 'index.html'
    if (!signed && /^[sabp]\//.test(key)) missing = key
    if (signed && !await verifySigned(c.env, signed, key)) return c.text('the signed URL expired or is not valid', 403)
    const allowed = (meta: Record<string, string>) => !key.startsWith('d/') || !!signed || meta.visibility === 'link'

    // a rendered page (markdown, a video's player) has its own ETag, so the file's conditional and range headers do not apply to it
    const render = isMarkdownPath(key) && wantsRenderedMarkdown(c.req.raw, url)
    const player = !render && isVideoPath(key) && wantsVideoPage(c.req.raw, url)
    let file: {obj: R2Object | R2ObjectBody | null, range?: ByteRange | null, failed?: 304 | 412} = render ? {obj: await c.env.CLOUD_BUCKET.get(key)} : player ? {obj: await c.env.CLOUD_BUCKET.head(key)} : await readFile(c.env.CLOUD_BUCKET, key, c.req.raw)
    if (!file.obj && !key.split('/').pop()!.includes('.')) {
        // a folder without the trailing slash: redirect so its relative links resolve
        const index = await c.env.CLOUD_BUCKET.head(key + '/index.html')
        if (index && allowed(index.customMetadata || {})) return c.redirect(url.pathname + '/' + url.search, 301)
    }
    if (!file.obj) return notFound()
    const meta = file.obj.customMetadata || {}
    if (meta.deleted) return plain('gone: ' + meta.deleted, 410)
    if (!allowed(meta)) return notFound()
    if (player) {
        const q = new URLSearchParams(url.search)
        q.delete('render')
        q.set('raw', '1')
        return videoResponse(file.obj, c.req.raw, {path: key, rawHref: `${encodeURIComponent(key.split('/').pop()!)}?${q}`})
    }
    // too big to render: the file as it is, with the request's conditional and range headers after all
    if (render && file.obj.size > MARKDOWN_RENDER_BYTES) {
        if ('body' in file.obj) await file.obj.body.cancel()
        file = await readFile(c.env.CLOUD_BUCKET, key, c.req.raw)
        if (!file.obj) return notFound()
    } else if (render && 'body' in file.obj) {
        const q = new URLSearchParams(url.search)
        q.delete('render')
        q.set('raw', '1')
        // framed by the files host itself and by the API's pages (the page viewer of /catalog)
        return markdownResponse(file.obj, c.req.raw, {path: key, rawHref: `${encodeURIComponent(key.split('/').pop()!)}?${q}`, frameAncestors: `'self' ${config.appUrl}`})
    }
    const obj = file.obj, range = file.range
    if (range === null) return unsatisfiable(obj.size)

    const headers = new Headers()
    obj.writeHttpMetadata(headers)
    headers.set('etag', obj.httpEtag)
    headers.set('accept-ranges', 'bytes')
    headers.set('access-control-allow-origin', '*')
    headers.set('x-content-type-options', 'nosniff')
    if (key.startsWith('d/')) headers.set('cache-control', 'private, max-age=60')
    else {
        headers.set('cache-control', key.startsWith('a/') ? ASSET_CACHE : FILES_BROWSER_CACHE)
        if (!key.startsWith('a/')) headers.set('cloudflare-cdn-cache-control', FILES_EDGE_CACHE)
        const tag = await keyTag(key, meta)
        if (tag) headers.set('cache-tag', tag)
        // without Sec-Fetch-Dest, a .md file asked for with an HTML Accept is decided by the User-Agent too: such a raw
        // answer is not stored at the edge, or it would be served to a browser that falls back the same way (for a year
        // on a/). A video is not: without Sec-Fetch-Dest it is always the file (wantsVideoPage)
        if (isMarkdownPath(key) && markdownDecidedByUserAgent(c.req.raw, url)) headers.set('cloudflare-cdn-cache-control', 'no-store')
    }
    // the file as it is; a browser opening it gets a page (wantsRenderedMarkdown and wantsVideoPage read these two). Drive files too: a
    // browser keeps them a minute, and must not show the bytes a <video> loaded when the file is opened.
    if (paged(key)) headers.set('vary', 'Accept, Sec-Fetch-Dest')
    if (key.startsWith('d/')) headers.set('referrer-policy', 'no-referrer') // the item id and the signature are the secret part of the URL
    if (!PASSIVE.test((headers.get('content-type') || '').toLowerCase())) headers.set('content-security-policy', HTML_SANDBOX)
    // R2 answers a failed precondition without a body: If-None-Match/If-Modified-Since → 304, If-Match/If-Unmodified-Since → 412
    if (!('body' in obj)) return new Response(null, {status: file.failed ?? (c.req.header('if-match') || c.req.header('if-unmodified-since') ? 412 : 304), headers})
    if (range) {
        const {offset, length} = range
        headers.set('content-range', `bytes ${offset}-${offset + length - 1}/${obj.size}`)
        headers.set('content-length', String(length))
        return new Response(c.req.method === 'HEAD' ? null : obj.body, {status: 206, headers})
    }
    headers.set('content-length', String(obj.size))
    return new Response(c.req.method === 'HEAD' ? null : obj.body, {headers})
}

/** Files a browser opening them gets a page of (markdown, video): their bytes vary by what asks. */
const paged = (key: string) => isMarkdownPath(key) || isVideoPath(key)

/** The upload scope of a public key (src/uploads.ts scopeOf): `s/<slug>`, `p/<name>`, `b/<repo>/<ref>`, `a/<hash>/<name>`. */
export function keyScope(key: string): string | undefined {
    const segs = key.split('/')
    const n = segs[0] === 'b' || segs[0] === 'a' ? 3 : segs[0] === 's' || segs[0] === 'p' ? 2 : 0
    return n && segs.length >= n ? segs.slice(0, n).join('/') : undefined
}

/**
 * The cache tag of a public key: its scope's (src/cache.ts scopeTag). A file of an a/ folder (`folder` in its metadata,
 * src/assetFolders.ts) has the folder's, `a/<id>`, so a removal purges the folder with one tag; a 404 or 410 (no file,
 * or a tombstone, never purged) has its key's.
 */
const keyTag = async(key: string, meta?: Record<string, string>) => {
    const scope = meta?.folder ? key.split('/').slice(0, 2).join('/') : keyScope(key)
    return scope ? scopeTag(scope) : undefined
}

/** A 404 or 410: never kept by browsers; a public path's a minute at the edge. */
async function missingCache(key: string | undefined): Promise<Record<string, string>> {
    if (!key) return {}
    const tag = await keyTag(key)
    return {'cache-control': 'no-store', 'cloudflare-cdn-cache-control': MISSING_EDGE_CACHE, ...tag ? {'cache-tag': tag} : {}}
}
