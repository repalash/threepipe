import type {Context, Hono} from 'hono'
import {HTTPException} from 'hono/http-exception'
import type {CloudEnv} from './env'
import {cleanSegments, fileUrl, hex, sha256Hex} from './env'
import {assertScope, isStaff, requireUserAndScope} from './auth'
import {contentTypeFor, formFiles, inParallel, putStreamed, uploadSize} from './uploads'
import {ASSET_FOLDER_DECLARES_DAILY, ASSET_FOLDER_FILES, ASSET_FOLDER_ID_HEX, ASSET_FOLDER_MANIFEST_BYTES, ASSET_FOLDER_REMOVE_BATCH, driveQuota, UPLOAD_MAX_BYTES, sizeText} from './limits'
import {DRIVE_USED_SQL} from './drive'
import {purgeCache, scopeTag} from './cache'

/**
 * a/ folders: a permanent, sealed folder of files that belong together (a glTF with its textures, an OBJ with its MTL,
 * a 3D tileset), content-addressed like a/ files.
 *
 *   POST   /api/v1/uploads/a/            {files: [{path, sha256, size}]}  → {id, url, missing, existed}   (declare)
 *   POST   /api/v1/uploads/a/<id>/       multipart, each part named by its path → {files}                 (many files)
 *   PUT    /api/v1/uploads/a/<id>/<path> the file as the body, x-content-sha256 (a big one)              (one file)
 *   DELETE /api/v1/uploads/a/<id>/       staff: every file answers 410, one purge
 *
 * The manifest is the sorted lines `<path>\t<sha256>\t<size>\n` (sorted by the UTF-8 bytes of the path; paths
 * NFC-normalized, checked like every upload path by cleanSegments); the folder's id is the first 16 hex characters of its
 * sha256 (ASSET_FOLDER_ID_HEX: 64 bits; an a/ file's short hash has 8, so a file and a folder never share a prefix), its
 * files `a/<id>/<path>`. The manifest is the folder's row in `scopes` (scope `a/<id>`, owner the user who
 * declared it), so each request reads it with the user in the one D1 query (requireUserAndScope); a new folder is one
 * insert. Its files are R2 objects with `sha256` and `folder` in their metadata: served like a/ files with one R2 read,
 * tagged `a/<id>` (src/files.ts), so a removal purges the folder with one tag.
 *
 * Sealed: a path outside the manifest is refused, every file's bytes must have the manifest's size and sha256, and
 * nothing is written over (R2 `If-None-Match: *`). Anyone signed in may upload a missing file of a declared folder:
 * only the manifest's bytes are taken. Declaring the same manifest again answers the files still missing (one R2 list
 * per 1000 files), `existed: true` when none is.
 */

interface Entry {path: string, sha256: string, size: number}

const enc = new TextEncoder()

/** The UTF-8 byte order of two strings (code point order), the manifest's sort. */
function byteOrder(a: Uint8Array, b: Uint8Array): number {
    const n = Math.min(a.length, b.length)
    for (let i = 0; i < n; i++) if (a[i] !== b[i]) return a[i] - b[i]
    return a.length - b.length
}

/** A declared file list, checked: the manifest text and its entries in its order. */
function manifestOf(files: unknown): {text: string, entries: Entry[]} {
    if (!Array.isArray(files) || !files.length) throw new HTTPException(400, {message: 'send {"files": [{"path", "sha256", "size"}, ...]}'})
    if (files.length > ASSET_FOLDER_FILES) throw new HTTPException(413, {message: `max ${ASSET_FOLDER_FILES} files in a folder`})
    const seen = new Set<string>()
    const entries = files.map((f: Partial<Entry>) => {
        // the folder's key is a/<id>/<path>: R2 keys are up to 1024 bytes
        const segs = typeof f?.path === 'string' && enc.encode(f.path).length <= 1000 - `a/${'0'.repeat(ASSET_FOLDER_ID_HEX)}/`.length ? cleanSegments(f.path) : null
        if (!segs) throw new HTTPException(400, {message: `bad path: ${String(f?.path).slice(0, 200)} (relative, no . or .. parts, no \\ ? # % or control characters)`})
        const path = segs.join('/')
        const sha256 = typeof f.sha256 === 'string' ? f.sha256.toLowerCase() : ''
        if (!/^[0-9a-f]{64}$/.test(sha256)) throw new HTTPException(400, {message: `${path}: sha256 is the hex sha256 of the file`})
        if (!Number.isSafeInteger(f.size) || f.size! < 0 || f.size! > UPLOAD_MAX_BYTES) throw new HTTPException(400, {message: `${path}: size is its bytes, up to ${sizeText(UPLOAD_MAX_BYTES)}`})
        if (seen.has(path)) throw new HTTPException(400, {message: `${path} appears twice`})
        seen.add(path)
        return {path, sha256, size: f.size!, bytes: enc.encode(path)}
    })
    entries.sort((a, b) => byteOrder(a.bytes, b.bytes))
    const text = entries.map(e => `${e.path}\t${e.sha256}\t${e.size}\n`).join('')
    if (enc.encode(text).length > ASSET_FOLDER_MANIFEST_BYTES) throw new HTTPException(413, {message: `the manifest is over ${sizeText(ASSET_FOLDER_MANIFEST_BYTES)}: fewer files or shorter paths`})
    return {text, entries: entries.map(({path, sha256, size}) => ({path, sha256, size}))}
}

/** Why a member's declare inserted nothing: their declares of the last 24 hours (429), or their drive quota (413). */
async function declareRefused(c: Context<CloudEnv>, owner: string, size: number, quota: number): Promise<HTTPException> {
    const r = await c.env.PRIMARY_DB.prepare(`SELECT (SELECT COUNT(*) FROM scopes WHERE owner_id = ?1 AND created > datetime('now', '-1 day') AND scope LIKE 'a/%') AS today,
            ${DRIVE_USED_SQL('?1')} AS used`).bind(owner).first<{today: number, used: number}>()
    if ((r?.today ?? 0) >= ASSET_FOLDER_DECLARES_DAILY)
        return new HTTPException(429, {message: `${ASSET_FOLDER_DECLARES_DAILY} a/ folders a day; try again tomorrow`})
    return new HTTPException(413, {message: `drive quota: ${sizeText(quota)} (${sizeText(r?.used ?? 0)} used); this folder is ${sizeText(size)} (a member's a/ folders count in it)`})
}

/** A stored manifest, by path. */
function parseManifest(text: string): Map<string, Entry> {
    const out = new Map<string, Entry>()
    for (const line of text.split('\n')) {
        if (!line) continue
        const [path, sha256, size] = line.split('\t')
        out.set(path, {path, sha256, size: Number(size)})
    }
    return out
}

/** The id in the URL, and the folder's manifest from its scope row (404 when it was never declared). */
async function folderOf(c: Context<CloudEnv>) {
    const id = c.req.param('id')!
    if (id.length !== ASSET_FOLDER_ID_HEX || !/^[0-9a-f]+$/.test(id)) throw new HTTPException(400, {message: `a/<id>/: the id is the ${ASSET_FOLDER_ID_HEX} hex characters the declare answered`})
    const {user, scopeRow} = await requireUserAndScope(c, `a/${id}`)
    assertScope(user)
    if (!scopeRow?.manifest) throw new HTTPException(404, {message: `no folder a/${id}/: declare it first (POST /api/v1/uploads/a/)`})
    return {id, user, files: parseManifest(scopeRow.manifest)}
}

/** Every object under `a/<id>/`, with its metadata (one R2 list per 1000). */
async function listFolder(bucket: R2Bucket, id: string): Promise<Map<string, Record<string, string>>> {
    const out = new Map<string, Record<string, string>>()
    const prefix = `a/${id}/`
    let cursor: string | undefined
    do {
        const page = await bucket.list({prefix, cursor, include: ['customMetadata']})
        for (const o of page.objects) out.set(o.key.slice(prefix.length), o.customMetadata || {})
        cursor = page.truncated ? page.cursor : undefined
    } while (cursor)
    return out
}

/** A file that is there already (`If-None-Match: *` failed, or its head): the same bytes are fine, a removed folder 410. */
async function existingFile(c: Context<CloudEnv>, key: string, want: Entry, head?: R2Object) {
    const existing = head ?? await c.env.CLOUD_BUCKET.head(key)
    if (existing?.customMetadata?.deleted) throw new HTTPException(410, {message: `removed: ${existing.customMetadata.deleted}`})
    if (!existing || existing.customMetadata?.sha256 !== want.sha256) throw new HTTPException(409, {message: `${key} is there with other bytes`})
    return {url: fileUrl(c, key), path: key, size: existing.size, sha256: want.sha256, existed: true}
}

/** The file of `path` in the manifest, or 400: a folder is sealed. */
function entryOf(files: Map<string, Entry>, id: string, name: string): Entry {
    const segs = cleanSegments(name)
    const want = segs && files.get(segs.join('/'))
    if (!want) throw new HTTPException(400, {message: `${name.slice(0, 200)} is not in the manifest of a/${id}/ (a folder is sealed)`})
    return want
}

export function assetFolderRoutes(app: Hono<CloudEnv>) {
    // declare: the manifest first, then the files it lists
    app.post('/api/v1/uploads/a/', async(c) => {
        // the folder's id comes from the body, so it is read before the user (and the folder) is: its size first
        const length = Number(c.req.header('content-length'))
        if (!Number.isInteger(length) || length <= 0) throw new HTTPException(411, {message: 'send the file list as JSON, with Content-Length'})
        if (length > 2 * ASSET_FOLDER_MANIFEST_BYTES) throw new HTTPException(413, {message: `max ${ASSET_FOLDER_FILES} files, a manifest of ${sizeText(ASSET_FOLDER_MANIFEST_BYTES)}`})
        const body = await c.req.json<{files?: unknown}>().catch(() => ({} as {files?: unknown}))
        const {text, entries} = manifestOf(body.files)
        const id = (await sha256Hex(text)).slice(0, ASSET_FOLDER_ID_HEX)
        const scope = `a/${id}`
        const {user, scopeRow} = await requireUserAndScope(c, scope)
        assertScope(user)
        const differs = () => new HTTPException(409, {message: `another folder has the id ${id} (the first ${ASSET_FOLDER_ID_HEX} hex of its manifest's sha256): change a file or a path and declare again`})
        let missing: Entry[]
        if (scopeRow) {
            if (scopeRow.manifest !== text) throw differs()
            const present = await listFolder(c.env.CLOUD_BUCKET, id)
            const removed = [...present.values()].find(m => m.deleted)
            if (removed) throw new HTTPException(410, {message: `removed: ${removed.deleted}`})
            missing = entries.filter(e => !present.has(e.path))
        } else {
            // a member's folder counts against their drive quota and their declares of the day; staff's against neither.
            // Both are checked in the insert itself, so declares at the same time cannot each spend the same room. Of two
            // declares of one folder at the same time one inserts; the other reads its manifest.
            const staff = isStaff(user)
            const size = entries.reduce((n, e) => n + e.size, 0)
            const quota = driveQuota(user)
            const won = await c.env.PRIMARY_DB.prepare(`INSERT INTO scopes (id, scope, owner_id, manifest, quota_bytes)
                    SELECT ?1, ?2, ?3, ?4, ?5
                    WHERE ?6 OR ((SELECT COUNT(*) FROM scopes WHERE owner_id = ?3 AND created > datetime('now', '-1 day') AND scope LIKE 'a/%') < ?7
                        AND ${DRIVE_USED_SQL('?3')} + ?5 <= ?8)
                    ON CONFLICT (scope) DO UPDATE SET owner_id = scopes.owner_id RETURNING manifest`)
                .bind(crypto.randomUUID(), scope, user.id, text, staff ? 0 : size, staff ? 1 : 0, ASSET_FOLDER_DECLARES_DAILY, quota)
                .first<{manifest: string | null}>()
            if (!won) throw await declareRefused(c, user.id, size, quota)
            if (won.manifest !== text) throw differs()
            missing = entries
        }
        return c.json({id, url: fileUrl(c, `${scope}/`), path: `${scope}/`, files: entries.length, size: entries.reduce((n, e) => n + e.size, 0),
            missing: missing.map(e => e.path), existed: !missing.length})
    })

    // many files of a declared folder in one request (multipart, each part named by its path in the folder)
    app.post('/api/v1/uploads/a/:id{[0-9a-f]+}/', async(c) => {
        const {id, user, files} = await folderOf(c)
        const parts = await formFiles(c)
        const items = parts.map(([name, file]) => ({want: entryOf(files, id, name), file}))
        if (new Set(items.map(i => i.want.path)).size !== items.length) throw new HTTPException(400, {message: 'a path appears twice'})
        // every file checked against the manifest before any is written
        const checked = await Promise.all(items.map(async({want, file}) => {
            const body = await file.arrayBuffer()
            if (body.byteLength !== want.size) throw new HTTPException(400, {message: `${want.path}: ${body.byteLength} bytes, the manifest says ${want.size}`})
            if (hex(await crypto.subtle.digest('SHA-256', body)) !== want.sha256) throw new HTTPException(400, {message: `${want.path}: the bytes do not match the manifest's sha256`})
            return {want, body}
        }))
        // 6 at a time: a worker request has at most 6 R2 calls waiting for an answer (more only queue)
        const stored = await inParallel(checked, 6, async({want, body}) => {
            const key = `a/${id}/${want.path}`
            const put = await c.env.CLOUD_BUCKET.put(key, body, {
                httpMetadata: {contentType: contentTypeFor(key)},
                customMetadata: {owner: user.id, sha256: want.sha256, folder: '1'},
                onlyIf: new Headers({'if-none-match': '*'}),
            })
            if (!put) return existingFile(c, key, want)
            return {url: fileUrl(c, key), path: key, size: want.size, sha256: want.sha256}
        })
        return c.json({files: stored})
    })

    // one file of a declared folder (a file too big for the many-files request), streamed
    app.put('/api/v1/uploads/a/:id{[0-9a-f]+}/:path{.+}', async(c) => {
        const {id, user, files} = await folderOf(c)
        const want = entryOf(files, id, c.req.param('path'))
        const key = `a/${id}/${want.path}`
        const size = uploadSize(c)
        if (size !== want.size) throw new HTTPException(400, {message: `${want.path}: ${size} bytes, the manifest says ${want.size}`})
        // as for a/ files: the sha256 is sent, so a file that is there already is answered without reading the body
        const given = (c.req.header('x-content-sha256') || '').toLowerCase()
        if (!/^[0-9a-f]{64}$/.test(given)) throw new HTTPException(400, {message: 'send x-content-sha256: <hex sha256 of the file>'})
        if (given !== want.sha256) throw new HTTPException(400, {message: `${want.path}: x-content-sha256 is not the manifest's sha256`})
        const body = c.req.raw.body
        if (!body) throw new HTTPException(400, {message: 'empty body'})
        // there already: answered before the body is read
        const head = await c.env.CLOUD_BUCKET.head(key)
        if (head) return c.json(await existingFile(c, key, want, head))
        // R2 checks the bytes against the manifest's sha256 as it stores them: other bytes are never at the public key
        const {stored, sha256, mismatch} = await putStreamed(c.env.CLOUD_BUCKET, key, body, size, {
            httpMetadata: {contentType: contentTypeFor(key)},
            customMetadata: {owner: user.id, sha256: want.sha256, folder: '1'},
            sha256: want.sha256,
            onlyIf: new Headers({'if-none-match': '*'}),
        })
        if (mismatch) throw new HTTPException(400, {message: `${want.path}: the bytes do not match the manifest's sha256`})
        if (!stored) throw new HTTPException(409, {message: 'the file was written by another request at the same time; retry'})
        c.header('etag', stored.httpEtag)
        return c.json({url: fileUrl(c, key), path: key, size, sha256, etag: stored.httpEtag})
    })

    // staff remove a whole folder: a tombstone at every path of its manifest (uploaded or not), a purge of its tag.
    // ASSET_FOLDER_REMOVE_BATCH tombstones per request, so a request stays far inside its subrequests whatever the plan;
    // `remaining` > 0: DELETE again. Resumable the same way: a removal cut short (an R2 write failed, the request ended) is
    // finished by the next DELETE, which writes the tombstones still missing and purges again
    app.delete('/api/v1/uploads/a/:id{[0-9a-f]+}/', async(c) => {
        const {id, user, files} = await folderOf(c)
        if (!isStaff(user)) throw new HTTPException(403, {message: 'permanent assets are removed by staff only'})
        const present = await listFolder(c.env.CLOUD_BUCKET, id)
        const pending = [...files.values()].filter(e => !present.get(e.path)?.deleted)
        const reason = (c.req.query('reason') || [...present.values()].find(m => m.deleted)?.deleted || 'removed by staff').slice(0, 200)
        const meta = {deleted: reason, deleted_at: new Date().toISOString(), deleted_by: user.id, folder: '1'}
        const now = pending.slice(0, ASSET_FOLDER_REMOVE_BATCH)
        await inParallel(now, 6, e => c.env.CLOUD_BUCKET.put(`a/${id}/${e.path}`, '', {customMetadata: meta}))
        await purgeCache(c, [await scopeTag(`a/${id}`)])
        return c.json({deleted: `a/${id}/`, files: files.size, removed_now: now.length, remaining: pending.length - now.length, reason})
    })
}
