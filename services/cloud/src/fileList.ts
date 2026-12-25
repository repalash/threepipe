import type {Context, Hono} from 'hono'
import {HTTPException} from 'hono/http-exception'
import type {CloudEnv} from './env'
import {cleanSegments, fileUrl} from './env'
import {assertScope, isStaff, requireUser} from './auth'
import {FileKind, FolderSummary, kindOf, ListedFile, MadeBy, summarize} from './folderSummary'

/**
 * The files on the files host, for the Files page (src/page/files.client.js). The files are public, but their URLs are
 * not listed anywhere, so listing them is for staff, with the session cookie or an access key:
 *
 *   GET /api/v1/folders                        → {folders: [{path, owner, created}]}: every s/, p/ and b/ folder, the last
 *                                                claimed first. From `scopes` (one D1 query): nothing of their files
 *   GET /api/v1/folders?prefix=a&after=        → {folders: [{path, summary, names?}], next}: the a/ files and folders, by id. Single
 *                                                a/ files have no row, so these come from R2, about 1000 files a request
 *   GET /api/v1/folders/summary/<folder>       → {path, summary}: what is in one folder (summary null: all was deleted)
 *   GET /api/v1/folders/list/<folder>?cursor=  → {path, files: [{path, url, size, uploaded, kind}], next}
 * (Not /api/v1/files: that is teenybase's own route for the files of a table's rows.)
 */

/** Files read for one summary (a build of all the examples has thousands), and for a page of a list. */
const SUMMARY_FILES_MAX = 10_000
const PAGE_FILES = 1000
/** s, p and b folders per page of GET /api/v1/folders, newest first */
const PAGE_FOLDERS = 500

interface FolderFile extends ListedFile {url: string, kind: FileKind}

async function requireStaff(c: Context<CloudEnv>) {
    const user = await requireUser(c)
    assertScope(user)
    if (!isStaff(user)) throw new HTTPException(403, {message: 'the list of files is for staff'})
}

/** The folder of the request (`s/<slug>`, `p/<name>`, `a/<id>`, `b/<repo>/<ref>`, or one deeper), checked. */
function folderParam(c: Context<CloudEnv>): string {
    const segs = cleanSegments((c.req.param('path') || '').replace(/\/+$/, ''))
    if (!segs || !/^[sabp]$/.test(segs[0]) || segs.length < (segs[0] === 'b' ? 3 : 2))
        throw new HTTPException(400, {message: 's/<slug>, p/<name>, a/<id> or b/<repo>/<ref>'})
    return segs.join('/')
}

/** The live files of an R2 list, their paths without `prefix` (a deleted file is a tombstone: src/uploads.ts). */
const live = (objects: R2Object[], prefix: string): ListedFile[] => objects.filter(o => !o.customMetadata?.deleted)
    .map(o => ({path: o.key.slice(prefix.length), size: o.size, uploaded: o.uploaded.toISOString(), ...byOf(o.customMetadata)}))

/** The made-by fields of an object's custom metadata (src/uploads.ts madeBy), if any. */
function byOf(m: Record<string, string> | undefined): {by?: MadeBy} {
    const by: MadeBy = {}
    for (const k of ['link', 'link_name', 'agent', 'session', 'note'] as const) if (m?.[k]) by[k] = m[k]
    return Object.keys(by).length ? {by} : {}
}

/**
 * The objects of a prefix, `max` or a few more, and the cursor of the next ones. One R2 list call gives 1000 at most, and
 * fewer with the custom metadata (100 in local dev): it is asked again until there are enough.
 */
async function listObjects(bucket: R2Bucket, options: {prefix: string, cursor?: string, startAfter?: string}, max: number) {
    const objects: R2Object[] = []
    let next: typeof options | undefined = options
    while (next && objects.length < max) {
        const page: R2Objects = await bucket.list({...next, include: ['customMetadata']})
        for (const o of page.objects) objects.push(o)
        next = page.truncated ? {prefix: options.prefix, cursor: page.cursor} : undefined
    }
    return {objects, cursor: next?.cursor}
}

async function folderSummary(bucket: R2Bucket, folder: string): Promise<FolderSummary | null> {
    const prefix = folder + '/'
    const {objects, cursor} = await listObjects(bucket, {prefix}, SUMMARY_FILES_MAX)
    return summarize(live(objects, prefix), !!cursor) ?? null
}

/**
 * A page of the a/ files and folders after the id `after`, with their summaries. R2 lists by key, so a folder's files
 * come together; the last one of a page may go on in the next, so it is left for that one. A folder that fills the page is
 * read on its own, further. Files with the same bytes share their id (its hash): `names` has them all.
 */
async function assetFolders(bucket: R2Bucket, after: string) {
    // '0' is the character after '/': the next key that is not in the folder `after`
    const {objects, cursor} = await listObjects(bucket, {prefix: 'a/', ...after ? {startAfter: `a/${after}0`} : {}}, PAGE_FILES)
    const groups = new Map<string, R2Object[]>()
    for (const o of objects) {
        const id = o.key.split('/')[1]
        if (!groups.has(id)) groups.set(id, [])
        groups.get(id)!.push(o)
    }
    const ids = [...groups.keys()]
    const cut = !!cursor && ids.length > 1
    if (cut) ids.pop()
    const folders = await Promise.all(ids.map(async id => {
        const files = live(groups.get(id)!, `a/${id}/`)
        const summary = cursor && !cut ? await folderSummary(bucket, `a/${id}`) : summarize(files)
        return {path: `a/${id}`, summary, ...id.length === 8 && files.length > 1 ? {names: files.map(f => f.path)} : {}}
    }))
    return {
        folders: folders.filter(f => f.summary),
        next: cursor ? ids[ids.length - 1] : null,
    }
}

export function fileListRoutes(app: Hono<CloudEnv>) {
    const headers = {'cache-control': 'private, no-store'}

    app.get('/api/v1/folders', async c => {
        await requireStaff(c)
        const prefix = c.req.query('prefix'), after = c.req.query('after') || ''
        if (prefix === 'a') {
            if (!/^[0-9a-f]*$/.test(after)) throw new HTTPException(400, {message: 'after is the `next` of the page before'})
            return c.json(await assetFolders(c.env.CLOUD_BUCKET, after), 200, headers)
        }
        if (prefix) throw new HTTPException(400, {message: 'prefix is a, or none for s, p and b'})
        // in pages, newest first: `after` is the `next` of the page before (`<created>|<path>` of its last folder)
        const limit = Math.min(Math.max(Number(c.req.query('limit')) || PAGE_FOLDERS, 1), PAGE_FOLDERS)
        const cut = after.indexOf('|'), created = cut < 0 ? '' : after.slice(0, cut), last = cut < 0 ? '' : after.slice(cut + 1)
        if (after && (!created || !last)) throw new HTTPException(400, {message: 'after is the `next` of the page before'})
        const {results} = await c.env.PRIMARY_DB.prepare(`SELECT s.scope AS path, u.username AS owner, s.created FROM scopes s
                LEFT JOIN users u ON u.id = s.owner_id WHERE s.scope NOT LIKE 'a/%' AND s.scope NOT LIKE 'd/%'
                AND (?1 = '' OR s.created < ?1 OR (s.created = ?1 AND s.scope > ?2)) ORDER BY s.created DESC, s.scope LIMIT ?3`)
            .bind(created, last, limit + 1).all<{path: string, owner: string | null, created: string}>()
        const page = results.slice(0, limit), end = page[page.length - 1]
        return c.json({folders: page, next: results.length > limit ? `${end.created}|${end.path}` : null}, 200, headers)
    })

    app.get('/api/v1/folders/summary/:path{.+}', async c => {
        await requireStaff(c)
        const path = folderParam(c)
        return c.json({path, summary: await folderSummary(c.env.CLOUD_BUCKET, path)}, 200, headers)
    })

    app.get('/api/v1/folders/list/:path{.+}', async c => {
        await requireStaff(c)
        const path = folderParam(c), prefix = path + '/'
        const {objects, cursor} = await listObjects(c.env.CLOUD_BUCKET, {prefix, cursor: c.req.query('cursor') || undefined}, PAGE_FILES)
        const files: FolderFile[] = live(objects, prefix).map(f => ({...f, url: fileUrl(c, prefix + f.path), kind: kindOf(f.path)}))
        return c.json({path, files, next: cursor ?? null}, 200, headers)
    })
}
