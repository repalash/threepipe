import type {Context, Next} from 'hono'
import type {CloudEnv} from './env'
import {ASSET_CACHE} from './limits'

/**
 * Our own apps, each at a host of its own: Light Studio (apps/photo-studio) at STUDIO_HOST and Character Studio
 * (apps/character-studio) at CHARACTER_HOST. The files of their builds, from this commit (scripts/build-samples.mjs, into
 * samples-lib/studio/ and samples-lib/character/). An origin of its own, so its code has the key to its own folder (src/connect.ts) and never the session
 * cookie: nothing else of the cloud answers on this host, the API neither.
 */
export async function studioHost(c: Context<CloudEnv>, next: Next) {
    const url = new URL(c.req.url)
    const app = ([[c.env.STUDIO_HOST, '/studio'], [c.env.CHARACTER_HOST, '/character']] as const).find(([host]) => host && host === url.hostname)?.[1]
    if (!app) return next()
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') return c.text('method not allowed', 405)
    const inm = c.req.header('if-none-match')
    const r = await c.env.ASSETS.fetch(new URL(app + url.pathname + (url.pathname.endsWith('/') ? 'index.html' : ''), url),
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
