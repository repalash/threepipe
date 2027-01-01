/**
 * TransfrSharePlugin.uploadFile: one PUT up to maxSingleUploadBytes, else transfr's multipart upload (start, parts,
 * complete), a failed part sent again, the server's message on a refusal, and the process state always cleared.
 */
import {afterEach, beforeAll, describe, expect, it, vi} from 'vitest'

let TransfrSharePlugin: typeof import('../../plugins/network/src/TransfrSharePlugin').TransfrSharePlugin
beforeAll(async() => {
    await import('threepipe') // the core module graph first (circular static-init)
    ;({TransfrSharePlugin} = await import('../../plugins/network/src/TransfrSharePlugin'))
})
afterEach(() => vi.unstubAllGlobals())

/** A fake transfr server on fetch; records the requests. `dropPart` fails that part's first try with a network error. */
function fakeTransfr({partSize = 4, refuse, dropPart}: {partSize?: number, refuse?: number, dropPart?: number} = {}) {
    const requests: string[] = []
    const parts: Record<number, string> = {}
    let dropped = false
    vi.stubGlobal('fetch', async(url: string, init: RequestInit) => {
        const u = new URL(url)
        requests.push(init.method + ' ' + u.pathname + u.search)
        const reply = (body: string, status = 200) => new Response(body, {status})
        if (refuse) return reply(JSON.stringify({error: 'Invalid file size: 99, max size = 50', code: 'too_large', status: refuse}), refuse)
        if (u.searchParams.has('uploads')) {
            const size = Number(u.searchParams.get('size'))
            return reply(JSON.stringify({key: 'k1-2/scene.glb', upload_id: 'u1', part_size: partSize, part_count: Math.ceil(size / partSize),
                upload_url: u.origin + '/k1-2/scene.glb?upload_id=u1'}))
        }
        if (u.searchParams.has('part')) {
            const n = Number(u.searchParams.get('part'))
            if (n === dropPart && !dropped) { dropped = true; throw new TypeError('Failed to fetch') }
            parts[n] = await new Response(init.body as Blob).text()
            return reply(JSON.stringify({part: n, etag: 'e' + n}))
        }
        if (u.searchParams.has('complete')) {
            const sent = JSON.parse(init.body as string).parts
            return reply(sent.map((p: any) => p.etag).join(',') === Object.keys(parts).map(n => 'e' + n).join(',') ? u.origin + '/k1-2/scene.glb\n' : 'bad parts', 200)
        }
        return reply(u.origin + '/k0-1' + u.pathname + '\n')
    })
    return {requests, parts}
}

function plugin() {
    const p = new TransfrSharePlugin()
    const states: any[] = []
    ;(p as any)._viewer = {assetManager: {setProcessState: (_: string, v: any) => states.push(v)}}
    return {p, states}
}

describe('TransfrSharePlugin.uploadFile', () => {
    it('sends a small file in one PUT', async() => {
        const {requests} = fakeTransfr()
        const {p, states} = plugin()
        expect(await p.uploadFile(new Blob(['hello']))).toBe('https://transfr.one/k0-1/scene.glb')
        expect(requests).toEqual(['PUT /scene.glb'])
        expect(states.at(-1)).toBeUndefined()
    })

    it('sends a file over maxSingleUploadBytes in parts, with progress, and gets one link', async() => {
        const {requests, parts} = fakeTransfr({partSize: 4})
        const {p, states} = plugin()
        p.maxSingleUploadBytes = 5
        expect(await p.uploadFile(new Blob(['0123456789']))).toBe('https://transfr.one/k1-2/scene.glb')
        expect(requests).toEqual([
            'POST /scene.glb?uploads&size=10',
            'PUT /k1-2/scene.glb?upload_id=u1&part=1', 'PUT /k1-2/scene.glb?upload_id=u1&part=2', 'PUT /k1-2/scene.glb?upload_id=u1&part=3',
            'POST /k1-2/scene.glb?upload_id=u1&complete',
        ])
        expect(parts).toEqual({1: '0123', 2: '4567', 3: '89'})
        expect(states.filter(s => s?.progress !== undefined).map(s => Math.round(s.progress))).toEqual([40, 80, 100])
        expect(states.at(-1)).toBeUndefined()
    })

    it('sends a part again after a network error', async() => {
        const {requests, parts} = fakeTransfr({partSize: 4, dropPart: 2})
        const {p} = plugin()
        p.maxSingleUploadBytes = 5
        expect(await p.uploadFile(new Blob(['0123456789']))).toBe('https://transfr.one/k1-2/scene.glb')
        expect(requests.filter(r => r.endsWith('part=2'))).toHaveLength(2)
        expect(parts[2]).toBe('4567')
    })

    it('throws with the server message and status on a refusal, and clears the process state', async() => {
        fakeTransfr({refuse: 413})
        const {p, states} = plugin()
        p.maxSingleUploadBytes = 5
        await expect(p.uploadFile(new Blob(['0123456789']))).rejects.toMatchObject({
            message: 'Failed to upload file: Invalid file size: 99, max size = 50', status: 413,
        })
        expect(states.at(-1)).toBeUndefined()
    })
})
