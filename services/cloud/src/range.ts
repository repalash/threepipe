import {HTTPException} from 'hono/http-exception'

// Byte ranges of the files host (src/files.ts), on their own so test/range.test.mjs runs them in Node with a fake bucket.

/** A byte range of a file, as R2 takes it. */
export interface ByteRange {offset: number, length: number}

/**
 * The file with the request's conditional headers (R2 evaluates them: an object without a body when one fails) and its
 * Range. → `range`: the part to send (206), none (the whole file, 200), or null: a Range the file cannot answer (416).
 * A Range is checked against the size before any byte is read: R2 answers a range past the end, several ranges or a
 * malformed one with the whole object, and a 206 that carries the whole object corrupts resumed downloads. The read is
 * pinned to the version that size is of (`If-Match` its ETag): an upload that replaced the file in between gets the
 * range evaluated again on the new version, so the bytes never come from another version than the range.
 * An If-Range that is not the current ETag gets the whole file (RFC 9110 13.1.5).
 */
export async function readFile(bucket: R2Bucket, key: string, req: Request): Promise<{obj: R2Object | R2ObjectBody | null, range?: ByteRange | null, failed?: 304 | 412}> {
    const header = req.headers.get('range')
    if (!header) return {obj: await bucket.get(key, {onlyIf: req.headers})}
    for (let attempt = 0; attempt < 3; attempt++) {
        const head = await bucket.head(key)
        if (!head) return {obj: null}
        const ifRange = req.headers.get('if-range')
        if (ifRange !== null && ifRange !== head.httpEtag) return {obj: await bucket.get(key, {onlyIf: req.headers})}
        const range = parseRange(header, head.size)
        // a range the file cannot answer: the request's preconditions first (RFC 9110 13.2.2: a failed one is 412 or
        // 304, not 416); the head has no body, which files.ts answers as such
        if (!range) {
            const failed = preconditionFailed(head, req)
            return failed ? {obj: head, failed} : {obj: head, range: null}
        }
        // the request's own If-Match pins it already: a different version than the head is read again below
        const onlyIf = new Headers(req.headers)
        if (!onlyIf.has('if-match')) onlyIf.set('if-match', head.httpEtag)
        const obj = await bucket.get(key, {onlyIf, range})
        // the version read: the head's, or a precondition of the request failed on it (no body: 304 or 412)
        if (obj?.etag === head.etag) return {obj, range}
        if (obj && 'body' in obj) await obj.body.cancel()
    }
    throw new HTTPException(503, {message: 'the file kept changing while it was read; try again'})
}

/**
 * The status of a failed precondition of the request on this version (412 or 304; undefined when they pass), in RFC 9110
 * 13.2.2 order: If-Match (strong comparison),
 * else If-Unmodified-Since; then If-None-Match (weak comparison), else If-Modified-Since. What R2 evaluates for `onlyIf`,
 * for the one answer that is decided before R2 is asked for bytes.
 */
export function preconditionFailed(head: {httpEtag: string, uploaded?: Date}, req: Request): 304 | 412 | undefined {
    const h = req.headers, tags = (v: string) => v.split(',').map(t => t.trim()).filter(Boolean)
    const weak = (t: string) => t.replace(/^W\//, '')
    const time = (v: string | null) => { const t = v ? Date.parse(v) : NaN; return Number.isFinite(t) ? t : undefined }
    const uploaded = head.uploaded ? Math.floor(head.uploaded.getTime() / 1000) * 1000 : undefined
    const ifMatch = h.get('if-match')
    if (ifMatch !== null) {
        if (!(ifMatch.trim() === '*' || tags(ifMatch).some(t => !t.startsWith('W/') && t === head.httpEtag))) return 412
    } else {
        const since = time(h.get('if-unmodified-since'))
        if (since !== undefined && uploaded !== undefined && uploaded > since) return 412
    }
    const ifNoneMatch = h.get('if-none-match')
    if (ifNoneMatch !== null) return ifNoneMatch.trim() === '*' || tags(ifNoneMatch).some(t => weak(t) === weak(head.httpEtag)) ? 304 : undefined
    const modified = time(h.get('if-modified-since'))
    return modified !== undefined && uploaded !== undefined && uploaded <= modified ? 304 : undefined
}

/** 416 for a range the file cannot answer, with its size, as RFC 9110 asks. */
export function unsatisfiable(size: number) {
    return new Response(null, {status: 416, headers: {'content-range': `bytes */${size}`, 'accept-ranges': 'bytes', 'access-control-allow-origin': '*'}})
}

/**
 * One Range only: `bytes=<start>-<end?>` or `bytes=-<suffix>`, clamped to the object; null → 416. The rule of ij-share's
 * parseRange (ijewel-mono services/share-worker/src/worker.js).
 */
export function parseRange(header: string, size: number): ByteRange | null {
    if (!size) return null // nothing to slice; R2 rejects a zero-length range
    const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
    if (!m || (!m[1] && !m[2])) return null
    if (!m[1]) {
        const suffix = Number(m[2])
        return suffix ? {offset: Math.max(0, size - suffix), length: Math.min(suffix, size)} : null
    }
    const start = Number(m[1])
    const end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1
    if (start >= size || end < start) return null
    return {offset: start, length: end - start + 1}
}
