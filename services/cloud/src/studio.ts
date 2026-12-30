import type {Context, Next} from 'hono'
import type {CloudEnv} from './env'
import {ASSET_CACHE} from './limits'

/**
 * Light Studio (apps/photo-studio) at STUDIO_HOST: the files of its build, from this commit (scripts/build-samples.mjs, into
 * samples-lib/studio/). An origin of its own, so its code has the key to its own folder (src/connect.ts) and never the session
 * cookie: nothing else of the cloud answers on this host, the API neither.
 */
export async function studioHost(c: Context<CloudEnv>, next: Next) {
    const url = new URL(c.req.url)
    if (!c.env.STUDIO_HOST || url.hostname !== c.env.STUDIO_HOST) return next()
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') return c.text('method not allowed', 405)
    const inm = c.req.header('if-none-match')
    const r = await c.env.ASSETS.fetch(new URL('/studio' + url.pathname + (url.pathname.endsWith('/') ? 'index.html' : ''), url),
        {method: c.req.method, headers: inm ? {'if-none-match': inm} : {}})
    if (r.status !== 200 && r.status !== 304) return c.text('not found', 404, {'cache-control': 'no-store'})
    const etag = r.headers.get('etag')
    return new Response(r.body, {status: r.status, headers: {
        'content-type': r.headers.get('content-type') || 'application/octet-stream', ...etag ? {etag} : {},
        // Vite puts a hash in the names under assets/; the pages and the decoders are checked each time
        'cache-control': url.pathname.startsWith('/assets/') ? ASSET_CACHE : 'private, no-cache',
        'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin',
        'content-security-policy': 'frame-ancestors \'self\'', // itself: the hidden frame of its sign-in
    }})
}
