import type {Context, Hono, Next} from 'hono'
import {HTTPException} from 'hono/http-exception'
import type {CloudEnv} from './env'
import {hex, jsonBody} from './env'
import {requireUser} from './auth'
import {sizeText, UPLOAD_FILE_MAX_BYTES, UPLOAD_MAX_BYTES, UPLOAD_PART_BYTES} from './limits'

/**
 * A file over UPLOAD_MAX_BYTES (Cloudflare takes at most 100 MB in one request) goes up in parts, as on transfr
 * (repalash/transfr-cf-worker, src/multipart.ts), to any URL that takes one file with PUT (s/ b/ p/ a/ files, a/ folder
 * files, the drive, the staff buckets), up to UPLOAD_FILE_MAX_BYTES:
 *
 *   PUT <url>?upload=start&size=<bytes>    the PUT's headers, no body: checked as the PUT would be (scope, sha256, quota,
 *                                           conditions) → {upload, part_size, part_count}, or the PUT's own answer when
 *                                           there is nothing to send (an a/ file that is there already)
 *   PUT <url>?upload=<upload>&part=<n>      part n (from 1): part_size bytes, the last part the rest → {part, etag}
 *   PUT <url>?upload=<upload>&complete      {"parts": [{"part": 1, "etag": "…"}, …]} and the start's headers again → the
 *                                           PUT's answer
 *   DELETE <url>?upload=<upload>            drops the parts sent so far (the cloud bucket's rule parts-staging drops
 *                                           them after a day, scripts/init-infra.sh); 404 for an id that is not one of this user's uploads
 *
 * R2 joins the parts into a staging object, `.parts/<user id>/<random>` in the cloud bucket (the files host serves no dot
 * paths, and the staff buckets' domains never see it), and the complete request writes that object to the file the way
 * a PUT writes its body (putStreamed): the same checks, conditions and sha256, so other bytes are never at the file's
 * key. The staging object is deleted at the end of the complete request, written or not.
 * D1: the parts and the drop read only the user (requireUser); start and complete are the PUT's own request.
 */

/** Where an upload's bytes come from: the request's body, or the joined parts of a part upload. */
export interface UploadSource {
    /** the file's bytes: the body's Content-Length, the size a start declares, or the joined parts' */
    size: number
    /** the bytes (not for a start) */
    body: () => Promise<ReadableStream>
    /** a start (`?upload=start`): after the PUT's checks, answer this instead of writing */
    start?: () => Promise<PartsStarted>
}

export interface PartsStarted {
    /** the upload's id in the next requests' `?upload=` */
    upload: string
    part_size: number
    part_count: number
}

const PARTS_MAX = Math.ceil(UPLOAD_FILE_MAX_BYTES / UPLOAD_PART_BYTES)
const USAGE = 'a file over the size of one request goes up in parts: PUT ?upload=start&size=<bytes>, then PUT ?upload=<upload>&part=<n> for each part, then PUT ?upload=<upload>&complete'

/** The staging object of an upload: under its user's id, so only that user can send it parts or complete it. */
const stagingKey = (userId: string, id: string) => `.parts/${userId}/${id}`

/** An upload's id: `<32 hex>.<R2's upload id>` */
const UPLOAD_ID = /^([0-9a-f]{32})\.(.+)$/

/** The staging object and R2's upload id of an upload. */
function staging(userId: string, upload: string): {key: string, uploadId: string} {
    const m = UPLOAD_ID.exec(upload)
    if (!m) throw new HTTPException(400, {message: `not an upload: ${USAGE}`})
    return {key: stagingKey(userId, m[1]), uploadId: m[2]}
}

/** The size of a one-request upload from its Content-Length, checked against the cap. */
function uploadSize(c: Context<CloudEnv>): number {
    const size = Number(c.req.header('content-length'))
    if (!Number.isInteger(size) || size <= 0) throw new HTTPException(411, {message: 'send the file as the request body, with Content-Length'})
    if (size > UPLOAD_MAX_BYTES) throw new HTTPException(413, {message: `max ${sizeText(UPLOAD_MAX_BYTES)} in one request; a bigger file (up to ${sizeText(UPLOAD_FILE_MAX_BYTES)}): ${USAGE}`})
    return size
}

/**
 * The bytes of a one-file PUT, for its handler: the request's body, a start (`?upload=start`) or the joined parts
 * (`?upload=…&complete`). The handler checks everything with `size`, answers `start()` when there is one, and writes
 * `body()` otherwise.
 */
export async function uploadSource(c: Context<CloudEnv>, user: {id: string}): Promise<UploadSource> {
    const upload = c.req.query('upload')
    if (upload === undefined) {
        const size = uploadSize(c)
        const body = c.req.raw.body
        if (!body) throw new HTTPException(400, {message: 'empty body'})
        return {size, body: async() => body}
    }
    if (upload === 'start') {
        const size = Number(c.req.query('size'))
        if (!Number.isSafeInteger(size) || size < 1) throw new HTTPException(400, {message: 'say how large the file is: ?upload=start&size=<bytes>'})
        if (size > UPLOAD_FILE_MAX_BYTES) throw new HTTPException(413, {message: `max ${sizeText(UPLOAD_FILE_MAX_BYTES)} per file`})
        return {
            size,
            body: async() => {
                throw new HTTPException(400, {message: USAGE})
            },
            start: async() => {
                const id = hex(crypto.getRandomValues(new Uint8Array(16)).buffer)
                const mp = await c.env.CLOUD_BUCKET.createMultipartUpload(stagingKey(user.id, id))
                return {upload: `${id}.${mp.uploadId}`, part_size: UPLOAD_PART_BYTES, part_count: Math.ceil(size / UPLOAD_PART_BYTES)}
            },
        }
    }
    if (c.req.query('complete') === undefined) throw new HTTPException(400, {message: USAGE})
    const {key, uploadId} = staging(user.id, upload)
    const body = await jsonBody<{parts?: unknown}>(c)
    const list = Array.isArray(body.parts) ? body.parts as {part?: unknown, etag?: unknown}[] : []
    if (!list.length || list.length > PARTS_MAX || list.some(p => !Number.isInteger(p?.part) || typeof p?.etag !== 'string'))
        throw new HTTPException(400, {message: `send {"parts": [{"part": 1, "etag": "…"}, …]}, every part in order with the etag it was answered with (up to ${PARTS_MAX})`})
    // deleted at the end of this request (partsRoutes), whatever the handler does with it
    c.set('partsStaging', key)
    let joined: R2Object
    try {
        joined = await c.env.CLOUD_BUCKET.resumeMultipartUpload(key, uploadId)
            .complete(list.map(p => ({partNumber: p.part as number, etag: p.etag as string})))
    } catch (e) {
        throw new HTTPException(400, {message: `the parts could not be joined (${(e as Error).message}): send every part, each but the last part_size bytes, with the etags they were answered with, or start again`})
    }
    if (joined.size > UPLOAD_FILE_MAX_BYTES) throw new HTTPException(413, {message: `max ${sizeText(UPLOAD_FILE_MAX_BYTES)} per file`})
    return {
        size: joined.size,
        body: async() => {
            const obj = await c.env.CLOUD_BUCKET.get(key)
            if (!obj) throw new HTTPException(409, {message: 'the joined parts are gone (completed twice at the same time?): start again'})
            return obj.body
        },
    }
}

/** One part, streamed into the upload (the user's own: the staging key holds the user's id). */
async function putPart(c: Context<CloudEnv>, upload: string) {
    const user = await requireUser(c)
    const {key, uploadId} = staging(user.id, upload)
    const n = Number(c.req.query('part'))
    if (!Number.isInteger(n) || n < 1 || n > PARTS_MAX) throw new HTTPException(400, {message: `part is 1 to ${PARTS_MAX}`})
    const size = Number(c.req.header('content-length'))
    if (!Number.isInteger(size) || size <= 0) throw new HTTPException(411, {message: 'send the part as the request body, with Content-Length'})
    if (size > UPLOAD_PART_BYTES) throw new HTTPException(413, {message: `a part is at most ${sizeText(UPLOAD_PART_BYTES)}`})
    const body = c.req.raw.body
    if (!body) throw new HTTPException(400, {message: 'empty body'})
    const fixed = new FixedLengthStream(size)
    const piped = body.pipeTo(fixed.writable)
    let part: R2UploadedPart
    try {
        part = await c.env.CLOUD_BUCKET.resumeMultipartUpload(key, uploadId).uploadPart(n, fixed.readable)
    } catch (e) {
        await piped.catch(() => undefined)
        throw new HTTPException(400, {message: `the part was not stored (${(e as Error).message}): an upload that was completed or dropped takes no parts; start again`})
    }
    await piped
    return {part: part.partNumber, etag: part.etag}
}

/**
 * The part requests of an upload (and its drop), before the routes that take one file with PUT, whose handlers do the
 * start and the complete (uploadSource); the staging object of a complete is deleted after its handler, whatever happened.
 */
export function partsRoutes(app: Hono<CloudEnv>) {
    const parts = async(c: Context<CloudEnv>, next: Next) => {
        const upload = c.req.query('upload')
        if (upload === undefined || !['PUT', 'DELETE'].includes(c.req.method)) return next()
        if (c.req.method === 'DELETE') {
            // any ?upload= is a drop, never the route's own DELETE: a mistyped id (agents build this URL by hand) is a 400,
            // not the delete of the file at the URL
            const user = await requireUser(c)
            const {key, uploadId} = staging(user.id, upload)
            await c.env.CLOUD_BUCKET.resumeMultipartUpload(key, uploadId).abort().catch((e: unknown) => {
                // R2's NoSuchUpload (10024): no upload of this user's with that id (another user's, or one R2 never gave).
                // R2 takes a drop of an upload already dropped or completed as done (production, 2026-12-22: 200 both,
                // the completed file stays). Any other error stays one (a 500 to try again), never an answer that it was dropped
                if (/\b10024\b|multipart upload does not exist/i.test(String((e as Error)?.message ?? e)))
                    throw new HTTPException(404, {message: `no upload ${upload} of yours to drop`})
                throw e
            })
            return c.json({dropped: upload})
        }
        if (c.req.query('part') !== undefined) return c.json(await putPart(c, upload))
        try {
            await next()
        } finally {
            const key = c.get('partsStaging')
            if (key) await c.env.CLOUD_BUCKET.delete(key)
        }
    }
    for (const path of ['/api/v1/uploads/*', '/api/v1/drive/files', '/api/v1/drive/items/*', '/api/v1/buckets/*']) app.use(path, parts)
}
