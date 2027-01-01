import type {Context, Hono} from 'hono'
import {HTTPException} from 'hono/http-exception'
import type {CloudEnv} from './env'
import {cleanSegments, fileUrl} from './env'
import {assertScope, isStaff, requireUser} from './auth'

/**
 * Where the findings are: the bug write-ups, plans and research notes that agents and people upload as shares
 * (`s/report/<file>`, AGENTS.md). They are public files; listing them and reading them as text is for staff.
 */
export const FINDINGS_PREFIX = 's/report/'
/** The largest file /api/v1/findings/text returns: the page searches the text of each file (an upload can be 90 MB). */
export const FINDINGS_TEXT_MAX = 2 * 1024 * 1024
/** Extensions read as text (search and the page's panel); other files are listed only. */
const TEXT = /\.(?:md|markdown|txt|json|csv|log|ya?ml|html?|css|m?js|ts|glsl|sh)$/i

export interface Finding {
    /** the path under s/report/ */
    path: string
    url: string
    size: number
    uploaded: string
    etag: string
    text: boolean
    /** why and when it was deleted (a tombstone, src/uploads.ts); only with ?deleted=1 */
    deleted?: string
    deleted_at?: string
}

/** Every file under s/report/, newest first. R2 lists 1000 keys a call; the custom metadata tells a tombstone. */
export async function listFindings(bucket: R2Bucket, url: (key: string) => string, withDeleted: boolean): Promise<Finding[]> {
    const out: Finding[] = []
    let cursor: string | undefined
    do {
        const page = await bucket.list({prefix: FINDINGS_PREFIX, cursor, include: ['customMetadata']})
        for (const o of page.objects) {
            const m = o.customMetadata || {}
            if (m.deleted && !withDeleted) continue
            const path = o.key.slice(FINDINGS_PREFIX.length)
            out.push({path, url: url(o.key), size: o.size, uploaded: o.uploaded.toISOString(), etag: o.httpEtag, text: TEXT.test(path) && !m.deleted,
                ...m.deleted ? {deleted: m.deleted, deleted_at: m.deleted_at} : {}})
        }
        cursor = page.truncated ? page.cursor : undefined
    } while (cursor)
    return out.sort((a, b) => b.uploaded.localeCompare(a.uploaded) || a.path.localeCompare(b.path))
}

async function requireStaff(c: Context<CloudEnv>) {
    const user = await requireUser(c)
    assertScope(user)
    if (!isStaff(user)) throw new HTTPException(403, {message: 'findings are for staff'})
    return user
}

/**
 * The findings page's API (src/page/findings.client.js), staff only, with the session cookie or an access key:
 *   GET /api/v1/findings[?deleted=1]   → {prefix, files: Finding[]}
 *   GET /api/v1/findings/text/<path>   → the file as text (text files up to FINDINGS_TEXT_MAX), with its ETag
 */
export function findingRoutes(app: Hono<CloudEnv>) {
    app.get('/api/v1/findings', async c => {
        await requireStaff(c)
        const files = await listFindings(c.env.CLOUD_BUCKET, key => fileUrl(c, key), c.req.query('deleted') === '1')
        return c.json({prefix: FINDINGS_PREFIX, files}, 200, {'cache-control': 'private, no-store'})
    })

    app.get('/api/v1/findings/text/:path{.+}', async c => {
        await requireStaff(c)
        const segs = cleanSegments(c.req.param('path') || '')
        if (!segs) throw new HTTPException(400, {message: 'bad path'})
        const path = segs.join('/')
        if (!TEXT.test(path)) throw new HTTPException(415, {message: 'not a text file'})
        const key = FINDINGS_PREFIX + path
        // a revalidation reads only the head; the page keeps the text it has when the ETag still matches
        const head = await c.env.CLOUD_BUCKET.head(key)
        if (!head || head.customMetadata?.deleted) throw new HTTPException(404, {message: 'no such finding'})
        if (head.size > FINDINGS_TEXT_MAX) throw new HTTPException(413, {message: 'too large to read as text here: open its url'})
        const headers = {'etag': head.httpEtag, 'cache-control': 'private, no-cache', 'content-type': 'text/plain; charset=utf-8', 'x-content-type-options': 'nosniff'}
        if (c.req.header('if-none-match') === head.httpEtag) return c.body(null, 304, headers)
        const obj = await c.env.CLOUD_BUCKET.get(key)
        if (!obj || obj.customMetadata?.deleted) throw new HTTPException(404, {message: 'no such finding'})
        return c.body(obj.body, 200, {...headers, etag: obj.httpEtag})
    })
}
