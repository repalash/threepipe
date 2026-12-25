import type {Context, Hono} from 'hono'
import {HTTPException} from 'hono/http-exception'
import type {CloudEnv} from './env'
import {cleanSegments, fileUrl} from './env'
import {assertScope, isStaff, requireUser} from './auth'
import {FileKind, FolderSummary, kindOf, ListedFile, summarize} from './folderSummary'

/**
 * The files on the files host, for the Files page (src/page/files.client.js). The files are public, but their URLs are
 * not listed anywhere, so listing them is for staff, with the session cookie or an access key:
 *
 *   GET /api/v1/folders                        → {folders: [{path, owner, created}]}: every s/, p/ and b/ folder, the last
 *                                                claimed first. From `scopes` (one D1 query): nothing of their files
 *   GET /api/v1/folders?prefix=a&after=        → {folders: [{path, summary}], next}: the a/ files and folders, by id. Single
 *                                                a/ files have no row, so these come from R2, about 1000 files a request
 *   GET /api/v1/folders/summary/<folder>       → {path, summary}: what is in one folder (summary null: all was deleted)
 *   GET /api/v1/folders/list/<folder>?cursor=  → {path, files: [{path, url, size, uploaded, kind}], next}
 * (Not /api/v1/files: that is teenybase's own route for the files of a table's rows.)
 */

/** R2 list calls (1000 files each at most) of one summary: a build of all the examples has thousands of files. */
const SUMMARY_LISTS_MAX = 10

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
    .map(o => ({path: o.key.slice(prefix.length), size: o.size, uploaded: o.uploaded.toISOString()}))

async function folderSummary(bucket: R2Bucket, folder: string): Promise<FolderSummary | null> {
    const prefix = folder + '/', files: ListedFile[] = []
    let cursor: string | undefined
    for (let i = 0; i < SUMMARY_LISTS_MAX; i++) {
        const page = await bucket.list({prefix, cursor, include: ['customMetadata']})
        files.push(...live(page.objects, prefix))
        cursor = page.truncated ? page.cursor : undefined
        if (!cursor) break
    }
    return summarize(files, !!cursor) ?? null
}

/**
 * A page of the a/ files and folders after the id `after`, with their summaries. R2 lists by key, so a folder's files
 * come together; the last one of a page may go on in the next, so it is left for that one (unless it fills the page).
 */
async function assetFolders(bucket: R2Bucket, after: string) {
    // '0' is the character after '/': the next key that is not in the folder `after`
    const page = await bucket.list({prefix: 'a/', ...after ? {startAfter: `a/${after}0`} : {}, include: ['customMetadata']})
    const groups = new Map<string, R2Object[]>()
    for (const o of page.objects) {
        const id = o.key.split('/')[1]
        if (!groups.has(id)) groups.set(id, [])
        groups.get(id)!.push(o)
    }
    const ids = [...groups.keys()]
    const cut = page.truncated && ids.length > 1
    if (cut) ids.pop()
    return {
        folders: ids.map(id => ({path: `a/${id}`, summary: summarize(live(groups.get(id)!, `a/${id}/`), page.truncated && !cut)})).filter(f => f.summary),
        next: page.truncated ? ids[ids.length - 1] : null,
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
        const {results} = await c.env.PRIMARY_DB.prepare(`SELECT s.scope AS path, u.username AS owner, s.created FROM scopes s
                LEFT JOIN users u ON u.id = s.owner_id WHERE s.scope NOT LIKE 'a/%' AND s.scope NOT LIKE 'd/%' ORDER BY s.created DESC, s.scope`)
            .all<{path: string, owner: string | null, created: string}>()
        return c.json({folders: results}, 200, headers)
    })

    app.get('/api/v1/folders/summary/:path{.+}', async c => {
        await requireStaff(c)
        const path = folderParam(c)
        return c.json({path, summary: await folderSummary(c.env.CLOUD_BUCKET, path)}, 200, headers)
    })

    app.get('/api/v1/folders/list/:path{.+}', async c => {
        await requireStaff(c)
        const path = folderParam(c), prefix = path + '/'
        const page = await c.env.CLOUD_BUCKET.list({prefix, cursor: c.req.query('cursor') || undefined, include: ['customMetadata']})
        const files: FolderFile[] = live(page.objects, prefix).map(f => ({...f, url: fileUrl(c, prefix + f.path), kind: kindOf(f.path)}))
        return c.json({path, files, next: page.truncated ? page.cursor : null}, 200, headers)
    })
}
