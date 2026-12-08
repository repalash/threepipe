import {test} from 'node:test'
import assert from 'node:assert/strict'
import {parseRange, readFile} from '../src/range.ts'

test('parseRange', () => {
    assert.deepEqual(parseRange('bytes=0-4', 10), {offset: 0, length: 5})
    assert.deepEqual(parseRange('bytes=6-', 10), {offset: 6, length: 4})
    assert.deepEqual(parseRange('bytes=-3', 10), {offset: 7, length: 3})
    assert.deepEqual(parseRange('bytes=-30', 10), {offset: 0, length: 10})
    assert.deepEqual(parseRange('bytes=8-100', 10), {offset: 8, length: 2})
    for (const h of ['bytes=10-', 'bytes=5-4', 'bytes=0-1,3-4', 'bytes=x-y', 'bytes=-', 'bytes=-0', 'items=0-1']) assert.equal(parseRange(h, 10), null, h)
    assert.equal(parseRange('bytes=0-0', 0), null)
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
            const o = b.now && {etag: b.now.etag, httpEtag: `"${b.now.etag}"`, size: b.now.bytes.length}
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
    const b = bucket([v1], (b) => { if (b.heads === 1) b.now = v2 })
    const {obj, range} = await readFile(b, 'k', req({range: 'bytes=-100'}))
    assert.deepEqual(range, {offset: 1900, length: 100}) // not 900-999 of v2
    assert.equal(obj.etag, 'v2')
    assert.equal(obj.bytes, 'b'.repeat(100))
    assert.equal(b.heads, 2)
})

test('readFile: a file that keeps changing is a 503, never a mixed answer', async() => {
    const b = bucket([v1], (b) => { b.now = b.now === v1 ? v2 : v1 })
    await assert.rejects(readFile(b, 'k', req({range: 'bytes=0-9'})), (e) => e.status === 503)
})

test('readFile: deleted between the head and the get is not found', async() => {
    const b = bucket([v1], (b) => { b.now = null })
    assert.equal((await readFile(b, 'k', req({range: 'bytes=0-9'}))).obj, null)
})

test('readFile: the request\'s own If-Match is kept; a failed one is a 412 of the same version', async() => {
    const b = bucket([v1])
    const {obj, range} = await readFile(b, 'k', req({range: 'bytes=0-9', 'if-match': '"old"'}))
    assert.equal(b.gets[0].ifMatch, '"old"')
    assert.ok(!('body' in obj))
    assert.deepEqual(range, {offset: 0, length: 10})
})

test('readFile: If-Range of another version, or no Range: the whole file; a bad range: null (416)', async() => {
    let r = await readFile(bucket([v1]), 'k', req({range: 'bytes=0-9', 'if-range': '"v0"'}))
    assert.equal(r.range, undefined)
    assert.equal(r.obj.bytes.length, 1000)
    r = await readFile(bucket([v1]), 'k', req({}))
    assert.equal(r.range, undefined)
    r = await readFile(bucket([v1]), 'k', req({range: 'bytes=1000-'}))
    assert.equal(r.range, null)
    assert.equal(r.obj.size, 1000)
})
