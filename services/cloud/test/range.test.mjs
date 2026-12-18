import {test} from 'node:test'
import assert from 'node:assert/strict'
import {parseRange, preconditionFailed, readFile} from '../src/range.ts'

test('parseRange', () => {
    assert.deepEqual(parseRange('bytes=0-4', 10), {offset: 0, length: 5})
    assert.deepEqual(parseRange('bytes=6-', 10), {offset: 6, length: 4})
    assert.deepEqual(parseRange('bytes=-3', 10), {offset: 7, length: 3})
    assert.deepEqual(parseRange('bytes=-30', 10), {offset: 0, length: 10})
    assert.deepEqual(parseRange('bytes=8-100', 10), {offset: 8, length: 2})
    // ranges the file cannot answer: 416
    for (const h of ['bytes=10-', 'bytes=12-20', 'bytes=-0']) assert.equal(parseRange(h, 10), null, h)
    assert.equal(parseRange('bytes=0-0', 0), null)
    // Ranges to ignore (RFC 9110 14.2): the whole file
    for (const h of ['bytes=5-4', 'bytes=0-1,3-4', 'bytes=x-y', 'bytes=-', 'items=0-1', 'bytes 0-1']) assert.equal(parseRange(h, 10), undefined, h)
})

/**
 * A bucket with one key, as R2 answers the calls readFile makes: `get` with `onlyIf` (Headers) returns the object without
 * a body when If-Match is not its ETag. `between` runs after each head, before the get (an upload in between).
 */
function bucket(versions, between = () => {}) {
    const b = {
        now: versions[0], heads: 0, gets: [],
        async head() {
            b.heads++
            const o = b.now && {etag: b.now.etag, httpEtag: `"${b.now.etag}"`, size: b.now.bytes.length, uploaded: b.now.uploaded}
            between(b)
            return o
        },
        async get(key, {onlyIf, range} = {}) {
            b.gets.push({ifMatch: onlyIf?.get?.('if-match') ?? null, range})
            if (!b.now) return null
            const o = {etag: b.now.etag, httpEtag: `"${b.now.etag}"`, size: b.now.bytes.length}
            const ifMatch = onlyIf?.get?.('if-match')
            if (ifMatch && ifMatch !== o.httpEtag) return o
            const bytes = range ? b.now.bytes.slice(range.offset, range.offset + range.length) : b.now.bytes
            return {...o, bytes, body: {cancel: async() => {}}}
        },
    }
    return b
}
const req = (headers) => new Request('https://files.test/s/x/clip.mp4', {headers})
const v1 = {etag: 'v1', bytes: 'a'.repeat(1000)}, v2 = {etag: 'v2', bytes: 'b'.repeat(2000)}

test('readFile: the range is read from the version its size is of', async() => {
    const b = bucket([v1])
    const {obj, range} = await readFile(b, 'k', req({range: 'bytes=-100'}))
    assert.deepEqual(range, {offset: 900, length: 100})
    assert.equal(obj.bytes, 'a'.repeat(100))
    assert.equal(b.gets[0].ifMatch, '"v1"')
})

test('readFile: a file replaced between the head and the get gets its range evaluated again', async() => {
    // the head sees v1 (1000 bytes), then v2 (2000 bytes) is uploaded before the get
    const b = bucket([v1], (bk) => { if (bk.heads === 1) bk.now = v2 })
    const {obj, range} = await readFile(b, 'k', req({range: 'bytes=-100'}))
    assert.deepEqual(range, {offset: 1900, length: 100}) // not 900-999 of v2
    assert.equal(obj.etag, 'v2')
    assert.equal(obj.bytes, 'b'.repeat(100))
    assert.equal(b.heads, 2)
})

test('readFile: a file that keeps changing is a 503, never a mixed answer', async() => {
    const b = bucket([v1], (bk) => { bk.now = bk.now === v1 ? v2 : v1 })
    await assert.rejects(readFile(b, 'k', req({range: 'bytes=0-9'})), (e) => e.status === 503)
})

test('readFile: deleted between the head and the get is not found', async() => {
    const b = bucket([v1], (bk) => { bk.now = null })
    assert.equal((await readFile(b, 'k', req({range: 'bytes=0-9'}))).obj, null)
})

test('readFile: a stale If-Match of the request is a 412 of the same version, decided before any byte is read', async() => {
    const b = bucket([v1])
    const r = await readFile(b, 'k', req({range: 'bytes=0-9', 'if-match': '"old"'}))
    assert.equal(r.failed, 412)
    assert.ok(!('body' in r.obj))
    assert.equal(b.gets.length, 0)
    // the current ETag passes, and the read is pinned to it
    const ok = await readFile(b, 'k', req({range: 'bytes=0-9', 'if-match': '"v1"'}))
    assert.deepEqual(ok.range, {offset: 0, length: 10})
    assert.equal(b.gets.at(-1).ifMatch, '"v1"')
})

test('readFile: If-Range of another version, or no Range: the whole file; a bad range: null (416)', async() => {
    let r = await readFile(bucket([v1]), 'k', req({range: 'bytes=0-9', 'if-range': '"v0"'}))
    assert.equal(r.range, undefined)
    assert.equal(r.obj.bytes.length, 1000)
    r = await readFile(bucket([v1]), 'k', req({}))
    assert.equal(r.range, undefined)
    r = await readFile(bucket([v1]), 'k', req({range: 'bytes=1000-'}))
    assert.equal(r.range, null)
    assert.equal(r.obj.size, 1000)    // a Range to ignore (several ranges, a reversed one): the whole file, no ranged read
    for (const range of ['bytes=0-1,3-4', 'bytes=9-2']) {
        const b = bucket([v1])
        r = await readFile(b, 'k', req({range}))
        assert.equal(r.range, undefined, range)
        assert.equal(r.obj.bytes.length, 1000, range)
        assert.equal(b.gets.at(-1).range, undefined, range)
    }
})

test('a range the file cannot answer: a failed precondition decides first (304/412, not 416)', async() => {
    const b = bucket([{etag: 'v1', bytes: new Uint8Array(10)}])
    const request = h => new Request('https://x/f', {headers: {range: 'bytes=100-', ...h}})
    // a matching If-None-Match: no body and no range field, which files.ts answers 304
    let r = await readFile(b, 'f', request({'if-none-match': '"v1"'}))
    assert.ok(r.obj && !('range' in r)); assert.equal(r.failed, 304)
    // a stale If-Match: 412 the same way
    r = await readFile(b, 'f', request({'if-match': '"v0"'}))
    assert.ok(r.obj && !('range' in r)); assert.equal(r.failed, 412)
    // If-Match passes, If-None-Match fails: 304 (the old guess from the headers said 412)
    r = await readFile(b, 'f', request({'if-match': '"v1"', 'if-none-match': '"v1"'}))
    assert.equal(r.failed, 304)
    // no precondition, or one that passes: 416
    r = await readFile(b, 'f', request({}))
    assert.equal(r.range, null)
    r = await readFile(b, 'f', request({'if-match': '"v1"', 'if-none-match': '"v0"'}))
    assert.equal(r.range, null)
})

test('preconditionFailed follows RFC 9110 13.2.2', () => {
    const head = {httpEtag: '"v1"', uploaded: new Date('2026-12-01T00:00:00Z')}
    const f = h => preconditionFailed(head, new Request('https://x/f', {headers: h}))
    assert.equal(f({'if-match': '*'}), undefined)
    assert.equal(f({'if-match': 'W/"v1"'}), 412) // strong comparison
    assert.equal(f({'if-none-match': 'W/"v1"'}), 304) // weak comparison
    assert.equal(f({'if-unmodified-since': 'Sun, 30 Nov 2026 00:00:00 GMT'}), 412)
    assert.equal(f({'if-match': '"v1"', 'if-unmodified-since': 'Sun, 30 Nov 2026 00:00:00 GMT'}), undefined) // If-Match wins
    assert.equal(f({'if-modified-since': 'Tue, 01 Dec 2026 00:00:00 GMT'}), 304)
    assert.equal(f({'if-none-match': '"v0"', 'if-modified-since': 'Tue, 01 Dec 2026 00:00:00 GMT'}), undefined) // If-None-Match wins
})

test('a satisfiable range: the request\'s date precondition is not lost to the version pin', async() => {
    const b = bucket([{etag: 'v2', bytes: new Uint8Array(10), uploaded: new Date('2026-12-02T00:00:00Z')}])
    // a client resuming the older file (unmodified since Dec 1): 412, and no bytes are read
    const r = await readFile(b, 'f', new Request('https://x/f', {headers: {range: 'bytes=0-4', 'if-unmodified-since': 'Tue, 01 Dec 2026 00:00:00 GMT'}}))
    assert.equal(r.failed, 412)
    assert.equal(b.gets.length, 0)
    // passing: the read is pinned to the version checked
    const ok = await readFile(b, 'f', new Request('https://x/f', {headers: {range: 'bytes=0-4', 'if-unmodified-since': 'Thu, 03 Dec 2026 00:00:00 GMT'}}))
    assert.deepEqual(ok.range, {offset: 0, length: 5})
    assert.equal(b.gets.at(-1).ifMatch, '"v2"')
})
