import type {Context, Next} from 'hono'
import type {CloudEnv} from './env'
import {logError, sha256Hex} from './env'
import {CATALOG_BROWSER_CACHE, CATALOG_EDGE_CACHE} from './limits'

/**
 * Workers Cache (wrangler.jsonc `cache`) sits in front of the Worker: a response it may store is served again without
 * running the Worker, to anyone who asks for the same path. Its key is the path and query, not the host or the cookie
 * (https://developers.cloudflare.com/workers/cache/cache-keys/), so:
 * - a response with no `Cache-Control` would be stored by heuristic freshness (a 200 for 2 hours): it gets `private`;
 * - every response it may store gets `Vary: Host`, so cloud.* and files.* never answer with each other's response.
 * Our own cache headers: src/limits.ts (edge cache), src/files.ts (the files host), {@link catalogCache} (the catalog).
 */
export async function cacheDefaults(c: Context<CloudEnv>, next: Next) {
    await next()
    // c.header after the response: Hono copies the response first, so headers passed on from a fetch can change too
    if (!c.res.headers.has('cache-control')) c.header('cache-control', 'private')
    if (edgeCacheable(c.res.headers)) {
        const vary = c.res.headers.get('vary') || ''
        if (!/(^|,)\s*host\s*(,|$)/i.test(vary)) c.header('vary', vary ? `${vary}, Host` : 'Host')
    }
}

/** Whether Cloudflare's cache may store a response: its `Cloudflare-CDN-Cache-Control` when set, else `Cache-Control`. */
export function edgeCacheable(headers: Headers): boolean {
    const cc = (headers.get('cloudflare-cdn-cache-control') ?? headers.get('cache-control') ?? '').toLowerCase()
    return !/(^|[,\s])(private|no-store)\b/.test(cc)
}

/** Whether a request carries a key (Authorization) or a cookie: its response is never stored for others. */
export const sentCredentials = (req: Request) => !!(req.headers.get('authorization') || req.headers.get('x-authorization') || req.headers.get('cookie'))

/** The tag of the catalog responses: purged on every catalog write but those with the admin token (POST /api/v1/catalog/purge). */
export const CATALOG_TAG = 'catalog'
/** And of the lists sorted by rank alone: a ranking run (src/votes.ts) purges these, not the tags and totals, which cost the most to read */
export const RANK_TAG = 'catalog-rank'
/** The catalog tables (teenybase.ts): admin-only through the table API; a write there purges the catalog responses. */
export const CATALOG_TABLE = /^\/api\/v1\/table\/threepipe_asset(s|_links|_files|_tags|_parts|_sources|_licenses)(\/|$)/
/**
 * teenybase's write routes of a table. Only these purge: `POST /select` and `POST /list` are reads, and anyone may send
 * them (a purge each would let anyone use up the account's purges).
 */
const WRITE_ROUTE = /\/(insert|update|delete|edit\/[^/]+)$/

/**
 * The catalog through teenybase's table API: an anonymous read is cached at the edge (a day, tag `catalog`) and in
 * browsers (a minute). A request with a key or a cookie is not stored for others (its answer stays `private`).
 * A write purges the tag after it succeeds, except a write with the admin token: the importer writes hundreds of rows
 * in batches (a purge each would use up the purge rate limit) and calls POST /api/v1/catalog/purge once at the end.
 */
export async function catalogCache(c: Context<CloudEnv>, next: Next) {
    if (!CATALOG_TABLE.test(c.req.path)) return next()
    await next()
    const method = c.req.method
    if (method === 'GET' || method === 'HEAD') {
        if (c.res.status !== 200 || sentCredentials(c.req.raw) || c.res.headers.has('cache-control')) return
        c.header('cache-control', CATALOG_BROWSER_CACHE)
        c.header('cloudflare-cdn-cache-control', CATALOG_EDGE_CACHE)
        c.header('cache-tag', CATALOG_TAG)
        return
    }
    if (method !== 'POST' || !WRITE_ROUTE.test(c.req.path) || c.res.status >= 400) return
    if (c.get('$db')?.auth?.superadmin) return // the admin token: POST /api/v1/catalog/purge after the batch
    await purgeCache(c, [CATALOG_TAG])
}

/**
 * Purges the responses with these tags from the edge cache. A failed purge (Cloudflare limits purges to 5 a minute and a
 * burst of 25 per account, https://developers.cloudflare.com/workers/cache/purge/#rate-limits) is logged for a person:
 * the edge then serves the old response until its edge lifetime ends (src/limits.ts).
 * Without Workers Cache (local dev) there is nothing to purge: `{purged: false}`. Each call is a `cache_purge` log line.
 */
export async function purgeCache(c: Context<CloudEnv>, tags: string[]): Promise<{purged: boolean, errors?: {code: number, message: string}[]}> {
    // Hono types its context as its own ExecutionContext, without the Workers one's `cache`
    const cache = (c.executionCtx as unknown as ExecutionContext).cache
    let result: {purged: boolean, errors?: {code: number, message: string}[]} = {purged: false}
    if (cache && tags.length) {
        try {
            const r = await cache.purge({tags})
            result = r.success ? {purged: true} : {purged: false, errors: r.errors}
        } catch (e) {
            result = {purged: false, errors: [{code: 0, message: String(e)}]}
        }
        if (result.errors) logError('cache purge failed', {tags, errors: result.errors})
    }
    console.log(JSON.stringify({cache_purge: tags, purged: result.purged, path: c.req.path}))
    return result
}

/**
 * The cache tag of an upload scope (`s/<slug>`, `p/<name>`, `b/<repo>/<ref>`, `a/<hash>/<name>`, an a/ folder's `a/<id>`): on the files host's
 * responses, for a purge of one scope (an a/ removal, src/uploads.ts; src/limits.ts says why no other). Tags are printable ASCII
 * of at most 1024 characters (others are dropped without an error): the scope percent-encoded, or its sha256 when longer.
 */
export async function scopeTag(scope: string): Promise<string> {
    const tag = scope.split('/').map(encodeURIComponent).join('/')
    return tag.length <= 1024 ? tag : 'sha256:' + await sha256Hex(scope)
}
