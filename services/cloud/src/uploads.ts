import type {Context, Hono} from 'hono'
import {HTTPException} from 'hono/http-exception'
import type {CloudEnv} from './env'
import {cleanSegments, fileUrl, hex} from './env'
import {assertScope, CloudUser, isStaff, requireUserAndScope, ScopeRow} from './auth'
import {sizeText, UPLOAD_BATCH_BYTES, UPLOAD_BATCH_FILES} from './limits'
import {uploadSource} from './parts'
import {purgeCache, scopeTag} from './cache'


// the drive (d/) has its own routes: src/drive.ts
type Prefix = 's' | 'a' | 'b' | 'p'
const PREFIXES: Prefix[] = ['s', 'a', 'b', 'p']

const MIME: Record<string, string> = {
    html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8',
    css: 'text/css; charset=utf-8', json: 'application/json; charset=utf-8', md: 'text/markdown; charset=utf-8', markdown: 'text/markdown; charset=utf-8', txt: 'text/plain; charset=utf-8',
    svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon',
    mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mp3: 'audio/mpeg', wasm: 'application/wasm', pdf: 'application/pdf', zip: 'application/zip',
    glb: 'model/gltf-binary', gltf: 'model/gltf+json', bin: 'application/octet-stream', hdr: 'application/octet-stream', exr: 'application/octet-stream',
    ktx2: 'image/ktx2', woff2: 'font/woff2',
}

/** The Content-Type of a file: its extension's (MIME), else the one sent (not form or octet-stream), else octet-stream */
export function contentTypeFor(path: string, given?: string | null): string {
    const ext = path.includes('.') ? path.split('.').pop()!.toLowerCase() : ''
    const type = given?.trim().toLowerCase()
    return MIME[ext] || (type && !type.startsWith('application/octet-stream') && !type.startsWith('application/x-www-form-urlencoded') ? type : 'application/octet-stream')
}

const decoded = (v?: string) => {
    if (!v) return v
    try { return decodeURIComponent(v) } catch { return v } // a % that is not an escape: the value as sent
}
/** `v` cut to at most `bytes` bytes of UTF-8, at a character's end */
const cut = (v: string, bytes: number) => {
    const b = new TextEncoder().encode(v)
    return b.length <= bytes ? v : new TextDecoder().decode(b.slice(0, bytes)).replace(/\uFFFD+$/, '')
}

/**
 * Who made an upload, on its R2 object with the owner: the access link it came through (id and name) and what the
 * uploader says of itself in the optional headers x-upload-agent (e.g. "Claude Code, Opus 5.5"), x-upload-session (the
 * chat or transcript, a link or an id) and x-upload-note. Staff see it on /files; the files host never sends it.
 * A value may be percent-encoded (a header holds Latin-1 only; npm run cloud:upload encodes them all), and is cut to fit
 * R2's 2 KB of custom metadata.
 */
export function madeBy(c: Context<CloudEnv>, user: CloudUser): Record<string, string> {
    const out: Record<string, string> = {}
    if (user.link) out.link = user.link
    if (user.linkName) out.link_name = cut(user.linkName, 160)
    for (const k of ['agent', 'session', 'note'] as const) {
        const v = decoded(c.req.header('x-upload-' + k))?.trim()
        if (v) out[k] = cut(v, k === 'agent' ? 160 : 600)
    }
    return out
}

interface Target {
    key: string
    /** the part of the key that belongs to one owner: `s/<slug>`, `b/<repo>/<ref>`, `p/<name>`; none for `a/` */
    scope?: string
    expiresAt: string | null
    sha256?: string
}

/** The part of a key that belongs to one owner: `s/<slug>`, `b/<repo>/<ref>`, `p/<name>`; none for `a/` or a path too short to have one. */
function scopeOf(prefix: Prefix, segs: string[]): string | undefined {
    const n = prefix === 'b' ? 2 : prefix === 'a' ? 0 : 1
    return n && segs.length >= n ? `${prefix}/${segs.slice(0, n).join('/')}` : undefined
}

function target(prefix: Prefix, segs: string[], c: Context<CloudEnv>): Target {
    switch (prefix) {
    case 's': {
        if (segs.length < 2) throw new HTTPException(400, {message: 's/<slug>/<file path>'})
        // shares stay until deleted; a `?ttl=` from an older client is ignored
        return {key: 's/' + segs.join('/'), scope: scopeOf(prefix, segs), expiresAt: null}
    }
    case 'b':
        if (segs.length < 3) throw new HTTPException(400, {message: 'b/<repo>/<pr-123 or sha>/<file path>'})
        return {key: 'b/' + segs.join('/'), scope: scopeOf(prefix, segs), expiresAt: null}
    case 'p':
        if (segs.length < 2) throw new HTTPException(400, {message: 'p/<name>/<file path>'})
        return {key: 'p/' + segs.join('/'), scope: scopeOf(prefix, segs), expiresAt: null}
    case 'a': {
        if (segs.length !== 1) throw new HTTPException(400, {message: 'a/<file name>'})
        const sha = (c.req.header('x-content-sha256') || '').toLowerCase()
        if (!/^[0-9a-f]{64}$/.test(sha)) throw new HTTPException(400, {message: 'send x-content-sha256: <hex sha256 of the file>'})
        return {key: `a/${sha.slice(0, 8)}/${segs[0]}`, expiresAt: null, sha256: sha}
    }
    }
}

/** `<prefix>/<path>` of a request to /api/v1/uploads/:prefix/:path, checked. */
function requestKey(c: Context<CloudEnv>): {prefix: Prefix, segs: string[], key: string} {
    const prefix = c.req.param('prefix') as Prefix
    if (!PREFIXES.includes(prefix)) throw new HTTPException(404, {message: `prefix is one of ${PREFIXES.join(', ')}`})
    const segs = cleanSegments((c.req.param('path') || ''))
    if (!segs) throw new HTTPException(400, {message: 'bad path'})
    return {prefix, segs, key: prefix + '/' + segs.join('/')}
}

/**
 * Streams a request body of `size` bytes into R2 through a SHA-256 digest; nothing is buffered. `stored` is null when
 * `onlyIf` failed. With `options.sha256` (hex) R2 stores the bytes only when they hash to it: other bytes are never at
 * the key, not even until a check after the put (a read meanwhile would be served and cached), and come back as
 * `mismatch` with `stored` null.
 */
export async function putStreamed(bucket: R2Bucket, key: string, body: ReadableStream, size: number, options: R2PutOptions) {
    const digest = new crypto.DigestStream('SHA-256')
    const fixed = new FixedLengthStream(size)
    const [toDigest, toR2] = body.tee()
    const digested = toDigest.pipeTo(digest)
    const piped = toR2.pipeTo(fixed.writable)
    let stored: R2Object | null
    try {
        stored = await bucket.put(key, fixed.readable, options)
    } catch (e) {
        // R2 refused bytes that do not hash to options.sha256 (and stored nothing); any other failure is thrown
        await Promise.allSettled([piped, digested])
        const sha256 = await digest.digest.then(hex, () => '')
        if (typeof options.sha256 === 'string' && sha256 && sha256 !== options.sha256) return {stored: null, sha256, mismatch: true}
        throw e
    }
    await Promise.all([piped, digested])
    return {stored, sha256: hex(await digest.digest), mismatch: false}
}

/**
 * Claims the scope for the user, or 403 when another user has it. `row` is its owner, read with the user in one query
 * (requireUserAndScope); D1 is written only to claim a new scope. A scope stays its first owner's (shares too: they no
 * longer expire). Of two claims at the same time one wins: the insert changes nothing when the scope exists.
 */
async function claimScope(env: CloudflareBindings, scope: string, user: CloudUser, row: ScopeRow | null) {
    // names that look like ours, in any case (the PR builds b/threepipe/…, p/threepipe…, s/ThreePipe…): staff only, like project
    // slugs, so nobody claims an official-looking URL or the build of a PR before CI uploads it
    if (/^[sbp]\/threepipe/i.test(scope) && !isStaff(user))
        throw new HTTPException(403, {message: `${scope.split('/').slice(0, 2).join('/')}… is for threepipe`})
    const taken = () => new HTTPException(403, {message: `'${scope}' belongs to another user`})
    if (row) {
        if (row.owner !== user.id) throw taken()
        return
    }
    // the owner after the insert: the user, or whoever claimed it a moment earlier
    const won = await env.PRIMARY_DB.prepare(`INSERT INTO scopes (id, scope, owner_id) VALUES (?1, ?2, ?3)
            ON CONFLICT (scope) DO UPDATE SET owner_id = scopes.owner_id RETURNING owner_id`)
        .bind(crypto.randomUUID(), scope, user.id).first<{owner_id: string}>()
    if (won?.owner_id !== user.id) throw taken()
}

/**
 * The condition of a PUT to an `s/`, `b/` or `p/` file or a drive item's file, from the request: `If-Match: <etag>` writes only over the file
 * with that ETag (the one files.threepipe.org sent with it, weak `W/"…"` or not), `If-Match: *` only over a file that is there,
 * `If-None-Match: *` only where there is no file, so two
 * clients that read, change and write the same file can't overwrite each other unseen (a failed condition is a 412).
 * A removed file's tombstone counts as no file. None without those headers.
 */
export async function writeCondition(c: Context<CloudEnv>, key: string): Promise<Headers | undefined> {
    const ifMatch = c.req.header('if-match')?.trim(), ifNoneMatch = c.req.header('if-none-match')?.trim()
    if (ifMatch && ifNoneMatch) throw new HTTPException(400, {message: 'send if-match or if-none-match, not both'})
    if (ifNoneMatch !== undefined && ifNoneMatch !== '*') throw new HTTPException(400, {message: 'if-none-match takes only *'})
    if (ifMatch !== undefined && !/^(?:W\/)?"[^"]*"$|^\*$/.test(ifMatch)) throw new HTTPException(400, {message: 'if-match takes a quoted etag, as the file was served with'})
    // Cloudflare weakens the ETag of a response it compresses (W/"…", text files from the files host): it is still the
    // etag of this R2 object, and R2 compares If-Match strongly, so it goes to R2 without the W/
    if (ifMatch && ifMatch !== '*') return new Headers({'if-match': ifMatch.replace(/^W\//, '')})
    if (!ifMatch && !ifNoneMatch) return undefined
    // a tombstone (src/uploads.ts delete) is an object in R2, so `*` can't go to R2 as it is: write over the version
    // seen here (if-match *: a live file; if-none-match *: no file or that same tombstone)
    const existing = await c.env.CLOUD_BUCKET.head(key)
    const live = existing && !existing.customMetadata?.deleted
    if (ifMatch) {
        if (!live) throw new HTTPException(412, {message: 'if-match: * and there is no file'})
        return new Headers({'if-match': existing.httpEtag})
    }
    return existing && !live ? new Headers({'if-match': existing.httpEtag}) : new Headers({'if-none-match': '*'})
}

interface Stored {key: string, size: number, sha256: string, expiresAt: string | null}

/** Runs `fn` on every item, `n` at a time; the results in the order of the items. */
export async function inParallel<T, R>(items: T[], n: number, fn: (item: T) => Promise<R>): Promise<R[]> {
    const out: R[] = new Array(items.length)
    let i = 0
    await Promise.all(Array.from({length: Math.min(n, items.length)}, async() => {
        while (i < items.length) {
            const k = i++
            out[k] = await fn(items[k])
        }
    }))
    return out
}

/** The files of a multipart upload of many files (`[field name, file]`), its size and count checked. */
export async function formFiles(c: Context<CloudEnv>): Promise<[string, File][]> {
    const size = Number(c.req.header('content-length'))
    if (!Number.isInteger(size) || size <= 0) throw new HTTPException(411, {message: 'send the files as multipart/form-data, with Content-Length'})
    if (size > UPLOAD_BATCH_BYTES) throw new HTTPException(413, {message: `max ${sizeText(UPLOAD_BATCH_BYTES)} per request (a bigger file: one PUT)`})
    const form = await c.req.raw.formData().catch(() => {
        throw new HTTPException(400, {message: 'send multipart/form-data: one part per file, its field name the path'})
    })
    const parts = [...form.entries()].filter((e): e is [string, File] => typeof e[1] !== 'string')
    if (!parts.length) throw new HTTPException(400, {message: 'no files'})
    if (parts.length > UPLOAD_BATCH_FILES) throw new HTTPException(413, {message: `max ${UPLOAD_BATCH_FILES} files per request`})
    return parts
}

/**
 * Uploads (`PUT` one file, `POST` many) and deletes (`DELETE`) of files in the cloud bucket (the drive is src/drive.ts;
 * a/ folders src/assetFolders.ts, whose routes come first).
 * Keys are the URL paths; the owner, expiry and deletion are on the R2 object (src/files.ts serves with one R2 read).
 * D1: one read per request (the user and the scope's owner, `scopes`), a write only to claim a scope. No row per file.
 * Nothing expires: s/ shares, b/ builds and p/ pages stay until their owner (or staff) deletes them.
 */
export function uploadRoutes(app: Hono<CloudEnv>) {
    app.put('/api/v1/uploads/:prefix/:path{.+}', async(c) => {
        const {prefix, segs} = requestKey(c)
        const t = target(prefix, segs, c)
        // an a/ file's short hash (8 hex) is never an a/ folder's id (16 hex, src/assetFolders.ts): no folder to look for
        const {user, scopeRow} = await requireUserAndScope(c, t.scope)
        const src = await uploadSource(c, user)
        assertScope(user)
        if (t.scope) await claimScope(c.env, t.scope, user, scopeRow)
        // an a/ file never changes: its type is the extension's (MIME), not what its first uploader sent
        const contentType = contentTypeFor(t.key, prefix === 'a' ? null : c.req.header('content-type'))

        if (prefix === 'a') {
            const existing = await c.env.CLOUD_BUCKET.head(t.key)
            if (existing) {
                if (existing.customMetadata?.deleted) throw new HTTPException(410, {message: `removed: ${existing.customMetadata.deleted}`})
                if (existing.customMetadata?.sha256 !== t.sha256) throw new HTTPException(409, {message: 'another file has the same short hash and name; rename the file'})
                return c.json({url: fileUrl(c, t.key), path: t.key, size: existing.size, sha256: t.sha256, expires_at: null, existed: true})
            }
        }

        const onlyIf = prefix === 'a' ? new Headers({'if-none-match': '*'}) : await writeCondition(c, t.key)
        if (src.start) return c.json(await src.start())
        const {stored, sha256, mismatch} = await putStreamed(c.env.CLOUD_BUCKET, t.key, await src.body(), src.size, {
            httpMetadata: {contentType},
            customMetadata: {owner: user.id, ...t.sha256 ? {sha256: t.sha256} : {}, ...madeBy(c, user)},
            ...t.sha256 ? {sha256: t.sha256} : {},
            ...onlyIf ? {onlyIf} : {},
        })
        if (mismatch) throw new HTTPException(400, {message: 'x-content-sha256 does not match the uploaded bytes'})
        if (!stored && prefix !== 'a') throw new HTTPException(412, {message: 'the file changed since you read it (if-match or if-none-match did not hold): read it again'})
        if (!stored) throw new HTTPException(409, {message: 'the file was written by another request at the same time; retry'})

        c.header('etag', stored.httpEtag)
        return c.json({url: fileUrl(c, t.key), path: t.key, size: src.size, sha256, etag: stored.httpEtag, expires_at: t.expiresAt})
    })

    // Many files in one request, like ij-share's folder upload: multipart/form-data, each part a file whose field name
    // is its path under the URL's folder. The key and the scope are checked once for all of them.
    app.post('/api/v1/uploads/:prefix/:path{.+}', async(c) => {
        const prefix = c.req.param('prefix') as Prefix
        if (!PREFIXES.includes(prefix) || prefix === 'a') throw new HTTPException(400, {message: 'many files go to s/, b/ or p/, or to an a/ folder declared first (POST /api/v1/uploads/a/)'})
        // the URL names the scope, so it is checked with the user before the body is read
        const scope = scopeOf(prefix, cleanSegments(c.req.param('path').replace(/\/+$/, '')) || [])
        if (!scope) throw new HTTPException(400, {message: `POST to the folder: ${prefix === 'b' ? 'b/<repo>/<ref>' : prefix + '/<name>'}/`})
        const {user, scopeRow} = await requireUserAndScope(c, scope)
        assertScope(user)
        const folder = c.req.param('path').replace(/\/+$/, '')
        const parts = await formFiles(c)
        const items = parts.map(([name, file]) => {
            const segs = cleanSegments(`${folder}/${name}`)
            if (!segs) throw new HTTPException(400, {message: `bad path: ${name}`})
            return {t: target(prefix, segs, c), file}
        })
        if (items.some(i => i.t.scope !== scope)) throw new HTTPException(400, {message: `the files of one request go under one ${prefix === 'b' ? 'b/<repo>/<ref>' : prefix + '/<name>'}`})
        if (new Set(items.map(i => i.t.key)).size !== items.length) throw new HTTPException(400, {message: 'a path appears twice'})
        await claimScope(c.env, scope, user, scopeRow)
        // 6 at a time: a worker request has at most 6 R2 calls waiting for an answer (more only queue)
        const stored = await inParallel(items, 6, async({t, file}): Promise<Stored> => {
            const body = await file.arrayBuffer()
            await c.env.CLOUD_BUCKET.put(t.key, body, {
                httpMetadata: {contentType: contentTypeFor(t.key, file.type)},
                customMetadata: {owner: user.id, ...madeBy(c, user)},
            })
            return {key: t.key, size: body.byteLength, sha256: hex(await crypto.subtle.digest('SHA-256', body)), expiresAt: t.expiresAt}
        })
        return c.json({files: stored.map(f => ({url: fileUrl(c, f.key), path: f.key, size: f.size, sha256: f.sha256, expires_at: f.expiresAt}))})
    })

    app.delete('/api/v1/uploads/:prefix/:path{.+}', async(c) => {
        const {prefix, segs, key} = requestKey(c)
        const scope = scopeOf(prefix, segs)
        const {user, scopeRow} = await requireUserAndScope(c, scope)
        assertScope(user)
        const obj = await c.env.CLOUD_BUCKET.head(key)
        if (!obj || obj.customMetadata?.deleted) throw new HTTPException(404, {message: 'not found'})
        // owners delete the files of their scope; a/ stays permanent unless staff removes it (copyright, abuse, storage)
        // the scope's owner, or who uploaded this file (a share that went to another user when shares still expired)
        const mine = !!scope && (scopeRow?.owner === user.id || obj.customMetadata?.owner === user.id), asset = prefix === 'a'
        if (!isStaff(user) && (!mine || asset)) throw new HTTPException(403, {message: asset ? 'permanent assets are removed by staff only' : 'not your file'})
        // an a/ folder goes as a whole (src/assetFolders.ts): every file 410, one purge
        if (asset && obj.customMetadata?.folder) throw new HTTPException(400, {message: `a file of the folder a/${segs[0]}/: remove the folder, DELETE /api/v1/uploads/a/${segs[0]}/`})
        const reason = (c.req.query('reason') || (mine ? 'deleted by owner' : 'removed by staff')).slice(0, 200)
        // a small tombstone object at the path, so the link answers 410
        await c.env.CLOUD_BUCKET.put(key, '', {customMetadata: {deleted: reason, deleted_at: new Date().toISOString(), deleted_by: user.id}})
        // an a/ file is kept a year at the edge (src/files.ts): a removal (staff only, rare) purges it. Other files show the
        // 410 within a minute without one (src/limits.ts: purges are limited per account).
        if (asset) await purgeCache(c, [await scopeTag(key)])
        return c.json({deleted: key, reason})
    })
}
