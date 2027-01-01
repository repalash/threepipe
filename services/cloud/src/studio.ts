import type {Context, Next} from 'hono'
import type {CloudEnv} from './env'
import {ASSET_CACHE} from './limits'

const CSP = {
    studio: 'frame-ancestors \'self\'', // itself: the hidden frame of its sign-in
    // the factory shows what anyone writes into a public project: only its own scripts run, and no javascript: address does
    factory: 'default-src \'self\'; script-src \'self\'; style-src \'self\' \'unsafe-inline\'; img-src https: http://localhost:* data: blob:; connect-src \'self\' https: http://localhost:*; '
        + 'frame-src \'self\' https://cloud.threepipe.org http://localhost:*; object-src \'none\'; base-uri \'none\'; form-action \'none\'; frame-ancestors \'self\'',
}

/**
 * Light Studio (apps/photo-studio) at STUDIO_HOST and the factory (apps/factory) at FACTORY_HOST: the files of their builds, from
 * this commit (scripts/build-samples.mjs, into samples-lib/studio/ and samples-lib/factory/). Each has an origin of its own, so its
 * code has its own key (src/connect.ts) and never the session cookie: nothing else of the cloud answers on these hosts, the API neither.
 */
export async function appHosts(c: Context<CloudEnv>, next: Next) {
    const url = new URL(c.req.url)
    const app = url.hostname === c.env.STUDIO_HOST ? 'studio' : url.hostname === c.env.FACTORY_HOST ? 'factory' : undefined
    if (!app) return next()
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') return c.text('method not allowed', 405)
    const inm = c.req.header('if-none-match')
    const r = await c.env.ASSETS.fetch(new URL(`/${app}` + url.pathname + (url.pathname.endsWith('/') ? 'index.html' : ''), url),
        {method: c.req.method, headers: inm ? {'if-none-match': inm} : {}})
    if (r.status !== 200 && r.status !== 304) return c.text('not found', 404, {'cache-control': 'no-store'})
    const etag = r.headers.get('etag')
    return new Response(r.body, {status: r.status, headers: {
        // what agents read is text in every browser, not a download
        'content-type': url.pathname.endsWith('.md') ? 'text/plain; charset=utf-8' : r.headers.get('content-type') || 'application/octet-stream', ...etag ? {etag} : {},
        // Vite puts a hash in the names under assets/; the pages and the decoders are checked each time
        'cache-control': url.pathname.startsWith('/assets/') ? ASSET_CACHE : 'private, no-cache',
        'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin',
        'content-security-policy': CSP[app],
    }})
}
