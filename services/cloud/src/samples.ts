import type {Hono} from 'hono'
import type {CloudEnv} from './env'
import SAMPLES from './page/samples.html'
import SAMPLES_SCRIPT from './page/samples.client.js'
import SAMPLES_CSS from './page/samples.css'

/**
 * The public page of the sample asset catalog (`threepipe_assets`, teenybase.ts): /samples, for everyone, signed in or
 * not. It reads the table through teenybase's public table API, like any app, plus one summary here for its counts.
 * Its policy differs from the portal pages' (src/page.ts): the previews come from files.threepipe.org, and the live viewer
 * loads threepipe by an import map and the assets from wherever their files are (Poly Haven, ambientCG, GitHub...).
 */
const BASE_HEADERS = {
    'cache-control': 'no-cache',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'x-frame-options': 'DENY',
}
/** The page's import map (samples.html): its exact text, allowed by hash. Computed from the page, so it cannot drift. */
const IMPORT_MAP = /<script type="importmap">([\s\S]*?)<\/script>/.exec(SAMPLES)?.[1] ?? ''
let importMapHash: Promise<string> | undefined
const sha256 = async(text: string) => btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))))
async function headers() {
    importMapHash ??= sha256(IMPORT_MAP)
    return {...BASE_HEADERS, 'content-security-policy': policy(await importMapHash)}
}
/**
 * threepipe and its plugins (ES modules, from the import map: a build on files.threepipe.org) and the meshopt decoder from
 * unpkg; Draco and Basis decoders are fetched (cdn.jsdelivr.net) and run in a blob worker with WebAssembly; asset files
 * and previews come from any https host.
 */
const policy = (mapHash: string) => [
    'default-src \'none\'',
    `script-src 'self' https://unpkg.com https://files.threepipe.org 'wasm-unsafe-eval' 'sha256-${mapHash}'`,
    'worker-src \'self\' blob:',
    'style-src \'self\'',
    'img-src \'self\' https: data: blob:',
    'media-src https:',
    'connect-src \'self\' https: data: blob:',
    'base-uri \'none\'', 'form-action \'none\'', 'frame-ancestors \'none\'',
].join('; ')

/** How long the counts are kept at the edge: the catalog changes when an admin inserts rows, a few times a month. */
const SUMMARY_TTL = 300

export function samplesRoutes(app: Hono<CloudEnv>) {
    app.get('/samples', async c => c.body(SAMPLES, 200, {'content-type': 'text/html; charset=utf-8', ...await headers()}))
    app.get('/samples/page.js', async c => c.body(SAMPLES_SCRIPT, 200, {'content-type': 'text/javascript; charset=utf-8', ...await headers()}))
    app.get('/samples/page.css', async c => c.body(SAMPLES_CSS, 200, {'content-type': 'text/css; charset=utf-8', ...await headers()}))

    /**
     * The number of assets of each kind and set, without the ones tagged `broken`: the page's tabs and source list. One
     * query, kept at the edge for a few minutes, so a busy page does not read the database for every visitor.
     */
    app.get('/api/v1/samples/summary', async c => {
        const cache = (globalThis as any).caches?.default as Cache | undefined
        // keyed by the whole URL: the page asks without a query and shares one entry; a query gets its own (the tests)
        const key = new Request(c.req.url)
        const hit = await cache?.match(key)
        if (hit) return hit
        const {results} = await c.env.PRIMARY_DB.prepare(
            'SELECT kind, set_name, COUNT(*) AS n FROM threepipe_assets WHERE NOT EXISTS (SELECT 1 FROM json_each(tags) WHERE value = \'broken\') GROUP BY kind, set_name')
            .all<{kind: string, set_name: string, n: number}>()
        const kinds: Record<string, number> = {}, sets: Record<string, number> = {}
        let total = 0
        for (const r of results) {
            kinds[r.kind] = (kinds[r.kind] ?? 0) + r.n
            sets[r.set_name] = (sets[r.set_name] ?? 0) + r.n
            total += r.n
        }
        const response = new Response(JSON.stringify({total, kinds, sets}), {headers: {
            'content-type': 'application/json',
            'cache-control': `public, max-age=${SUMMARY_TTL}`,
            'access-control-allow-origin': '*',
        }})
        if (cache) c.executionCtx.waitUntil(cache.put(key, response.clone()))
        return response
    })
}
