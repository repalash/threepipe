import {Cache as threeCache} from 'three'

function isEmptyPayload(data: any): boolean {
    if (data == null) return true
    if (data instanceof ArrayBuffer) return data.byteLength === 0
    if (ArrayBuffer.isView(data)) return data.byteLength === 0
    if (typeof Blob !== 'undefined' && data instanceof Blob) return data.size === 0
    if (typeof data === 'string') return data.length === 0
    return false
}

// same decoding as in three.js FileLoader
async function decodeResponse(response: Response, responseType: string, mimeType?: DOMParserSupportedType): Promise<any> {
    switch (responseType) {
    case 'arraybuffer':
        return response.arrayBuffer()
    case 'blob':
        return response.blob()
    case 'document': {
        const text = await response.text()
        if (!text) return undefined
        const parser = new DOMParser()
        return parser.parseFromString(text, mimeType ?? 'text/html')
    }
    case 'json': {
        const text = await response.text()
        return text ? JSON.parse(text) : undefined
    }
    default:
        if (mimeType === undefined) {
            return response.text()
        } else {
            // sniff encoding
            const re = /charset="?([^;"\s]*)"?/i
            const exec = re.exec(mimeType)
            const label = exec && exec[1] ? exec[1].toLowerCase() : undefined
            const decoder = new TextDecoder(label)
            return decoder.decode(await response.arrayBuffer())
        }
    }
}

/**
 * CacheStorage keeps only http(s) requests: `put` rejects other schemes (data:, blob:, an app's own like asset:, files: or
 * tauri:, chrome-extension:), so those aren't stored or looked up. A relative URL is resolved against the page; one that
 * can't be (no page, as in Node) is left to the storage.
 */
function isCacheable(url: string) {
    let protocol: string
    try {
        protocol = new URL(url, globalThis.location?.href).protocol
    } catch {
        return true
    }
    return protocol === 'http:' || protocol === 'https:'
}

export function overrideThreeCache(storage?: Cache | Storage) {
    if ((threeCache as any)._orig) {
        if ((threeCache as any)._storage === storage) return
        Object.assign(threeCache, (threeCache as any)._orig)
        delete (threeCache as any)._orig
        delete (threeCache as any)._storage
    }
    // Nothing to patch without a storage. three.js Cache is used as is, its `get` returns a promise when a responseType is passed, which FileLoader depends on.
    if (!storage) return
    const cache = storage as Cache
    const oldCache = {...threeCache}
    ;(threeCache as any)._orig = oldCache
    ;(threeCache as any)._storage = storage
    threeCache.get = (url: string, responseType?: string, mimeType?: DOMParserSupportedType): Promise<any> | any => {
        if (!responseType) return oldCache.get(url)
        if (!isCacheable(url)) return Promise.resolve(undefined)
        return cache.match(url).then(async response => {
            if (!response) return undefined
            // Guard against corrupted cache entries - 0-byte (saved from a prior failed fetch — e.g. extension
            // interfering, flaky network, aborted download) or undecodable (e.g. truncated json).
            // Without this check, once such a response is persisted to CacheStorage it
            // replays forever, breaking binary loaders (DRACO, GLB, etc.) even after the
            // original issue is gone. On hit, delete the bad entry and fall through to network.
            // Content-Length header isn't reliable on cached Responses created via
            // `new Response(data)` (it's not auto-set), so we validate after decoding.
            let payload: any
            try {
                payload = await decodeResponse(response, responseType, mimeType)
            } catch (e) {
                payload = undefined
            }
            if (isEmptyPayload(payload)) {
                console.warn('[threepipe cache] removing invalid cache entry for', url)
                await cache.delete(url).catch(()=>{/* ignore */})
                return undefined
            }
            return payload
        }).catch((e: any) => {
            // The CacheStorage lookup itself failed (CacheStorage unavailable, quota, corrupted entry). Treat it as a cache miss,
            // so the loader falls through to the network. Rejecting here leaves loaders that don't handle it (ImageLoader) waiting forever.
            console.warn('[threepipe cache] lookup failed for', url, e)
            return undefined
        })
    }
    threeCache.add = async(url: string, data: any, responseType?: string) => {
        if (!responseType) return oldCache.add(url, data)
        if (!isCacheable(url)) return
        // Don't persist empty/corrupted payloads — otherwise a one-off bad fetch
        // (extension interference, aborted download) gets stuck in CacheStorage and
        // replays forever across page reloads.
        if (isEmptyPayload(data)) {
            console.warn('[threepipe cache] skipping empty payload for', url)
            return
        }
        // The loaders don't await or catch the returned promise, so any failure here is only warned.
        try {
            // FileLoader passes the decoded data, which is not a valid Response body for json and document.
            const body: BodyInit = responseType === 'json' ? JSON.stringify(data) :
                responseType === 'document' ? new XMLSerializer().serializeToString(data) : data
            if (await cache.match(url)) await cache.delete(url)
            await cache.put(url, new Response(body, {status: 200}))
        } catch (e: any) {
            console.warn('[threepipe cache] add failed for', url, e)
        }
    }
    threeCache.remove = (url: string, responseType?: string) => {
        if (!responseType) return oldCache.remove(url)
        if (!isCacheable(url)) return
        cache.delete(url).catch((e: any)=>{console.warn('[threepipe cache] remove failed for', url, e)})
    }
}
