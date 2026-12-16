import type {Context, Hono} from 'hono'
import type {CloudEnv} from './env'
import {logError} from './env'
import {etagOf, revalidated, sha256} from './page'
import SAMPLES from './page/samples.html'
import SAMPLES_SCRIPT from './page/samples.client.js'
import SAMPLES_CSS from './page/samples.css'

/**
 * The public page of the sample asset catalog (`threepipe_assets`, teenybase.ts): /samples, for everyone, signed in or
 * not. It reads the catalog through its public API (src/catalog.ts: /api/v1/catalog/...), like any app.
 *
 * Its live viewer runs threepipe on this origin, which has the session cookie: every script it runs comes from this
 * Worker. threepipe, its plugins, the material studio and the decoders are built from the same commit as the Worker
 * (scripts/build-samples.mjs, npm run build:samples) and deployed with it as static assets (wrangler.jsonc `assets`,
 * binding ASSETS), served here under /samples/lib/ with a hash in each name; the page's import map (from the build's
 * manifest.json) names them, with their integrity. Nothing comes from a CDN or an overwritable upload. The previews and
 * the assets' files are data, loaded from wherever they are (files.threepipe.org, Poly Haven, ambientCG, GitHub...); a page
 * asset opens in a sandboxed frame.
 */
const BASE_HEADERS = {
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'x-frame-options': 'DENY',
}
/**
 * Scripts: this origin (the page, ui.js, /samples/lib/), WebAssembly (the decoders), the import map by its hash, the
 * generator folders (GENERATOR_FOLDERS) on the files host: a generator module and its chunks, pinned by sha256 in the
 * catalog and checked by the page before it imports them (samples.client.js verifyGenerator; a/ files are never written
 * over), and Cloudflare Web Analytics' beacon (injected by Cloudflare);
 * workers from this origin or a blob (the Draco and Basis decoders' workers, made from their scripts in /samples/lib/);
 * asset files and previews from any https host.
 */
/**
 * The a/ folders of the catalog's generator builds (`assets -- patch-generators --build`, scripts/sample-assets/README.md):
 * the only scripts of the files host the page may run. Anyone signed in can upload to a/, so not all of it. A new build:
 * add its folder here and deploy before its rows are written.
 */
export const GENERATOR_FOLDERS = ['d985790a6625dea0']

const policy = (mapHash: string, generators: string[]) => [
    'default-src \'none\'',
    // + the generator folders (a/, immutable): pinned modules, each hashed by the page before it is imported
    `script-src 'self'${generators.map(g => ' ' + g).join('')} https://static.cloudflareinsights.com 'wasm-unsafe-eval' 'sha256-${mapHash}'`,
    'worker-src \'self\' blob:',
    'style-src \'self\'',
    'img-src \'self\' https: data: blob:',
    'media-src https:',
    // the page viewer (kind page): a page of the catalog in a frame, from wherever it is
    'frame-src https:',
    'connect-src \'self\' https: data: blob:',
    'base-uri \'none\'', 'form-action \'none\'', 'frame-ancestors \'none\'',
].join('; ')

const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))

interface Manifest {commit: string, importmap: {imports: Record<string, string>, integrity: Record<string, string>}}
/** The page with its import map and the policy that allows it, per Worker instance (they change only with a deploy) */
let page: Promise<{html: string, csp: string, etag: string, commit: string}> | undefined
function samplesPage(c: Context<CloudEnv>) {
    return page ??= (async() => {
        const r = await c.env.ASSETS.fetch(new URL('/manifest.json', c.req.url))
        if (!r.ok) throw new Error(`the page's scripts are not built (samples-lib/manifest.json: ${r.status}; npm run build:samples)`)
        const manifest = await r.json<Manifest>()
        const map = JSON.stringify(manifest.importmap)
        // the a/ prefix of the files host; locally /_files/a/ on this origin ('self' covers it, whatever host the browser used)
        const filesA = c.env.FILES_HOST ? `https://${c.env.FILES_HOST}/a/` : '/_files/a/'
        const html = SAMPLES.replace('<script type="importmap"></script>', () => `<script type="importmap">${map}</script>`)
            .replace('<meta name="files-a" content="">', () => `<meta name="files-a" content="${filesA}">`)
        // locally the files are on this origin ('self')
        const generators = c.env.FILES_HOST ? GENERATOR_FOLDERS.map(id => `${filesA}${id}/`) : []
        return {html, csp: policy(base64(await sha256(map)), generators), etag: await etagOf(html), commit: manifest.commit}
    })().catch(e => { page = undefined; throw e })
}

/** /samples/lib/<file>: the built scripts, by the name the import map gives (hashed: kept a year) */
const LIB = /^\/samples\/lib\/([A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)?)$/

export function samplesRoutes(app: Hono<CloudEnv>) {
    app.get('/samples', async c => {
        let p
        try { p = await samplesPage(c) } catch (e) {
            logError('samples page', {error: String(e)})
            return c.text('The sample assets page is not available right now.', 503, {'cache-control': 'no-store'})
        }
        return revalidated(c, p.html, {'content-type': 'text/html; charset=utf-8', ...BASE_HEADERS, 'content-security-policy': p.csp}, p.etag)
    })
    const headers = {...BASE_HEADERS, 'content-security-policy': 'default-src \'none\'; frame-ancestors \'none\''}
    app.get('/samples/page.js', c => revalidated(c, SAMPLES_SCRIPT, {'content-type': 'text/javascript; charset=utf-8', ...headers}))
    app.get('/samples/page.css', c => revalidated(c, SAMPLES_CSS, {'content-type': 'text/css; charset=utf-8', ...headers}))
    app.get('/samples/lib/*', async c => {
        const m = LIB.exec(c.req.path)
        if (!m || m[1] === 'manifest.json' || m[1].split('/').some(s => s.startsWith('.'))) return c.text('not found', 404)
        const inm = c.req.header('if-none-match')
        const r = await c.env.ASSETS.fetch(new URL('/' + m[1], c.req.url), inm ? {headers: {'if-none-match': inm}} : undefined)
        if (r.status !== 200 && r.status !== 304) return c.text('not found', 404, {'cache-control': 'no-store'})
        // a name with its hash never changes: a year in browsers and at the edge (Workers Cache)
        return new Response(r.status === 304 ? null : r.body, {status: r.status, headers: {
            'content-type': r.headers.get('content-type') || 'application/octet-stream', ...(r.headers.get('etag') ? {etag: r.headers.get('etag')!} : {}),
            'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff', 'cross-origin-resource-policy': 'same-origin',
        }})
    })
}
