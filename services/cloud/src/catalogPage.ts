import type {Context, Hono} from 'hono'
import type {CloudEnv} from './env'
import {logError} from './env'
import {GENERATOR_FOLDERS} from './catalogRules'
import {CATALOG_TAG, sentCredentials} from './cache'
import {catalogAssetMeta, catalogHead} from './catalogSeo'
import {CATALOG_EDGE_CACHE} from './limits'
import {etagOf, revalidated, sha256} from './page'
import CATALOG from './page/catalog.html'
import CATALOG_SCRIPT from './page/catalog.client.js'
import CATALOG_CSS from './page/catalog.css'
import VOTE from './page/vote.html'
import VOTE_SCRIPT from './page/vote.client.js'
import VOTE_CSS from './page/vote.css'

/**
 * The public page of the asset catalog (`threepipe_assets`, teenybase.ts): /catalog, for everyone, signed in or not
 * (/samples, its name before 2026-12-20, redirects to it). It reads the catalog through its public API (src/catalog.ts: /api/v1/catalog/...), like any app.
 *
 * Its live viewer runs threepipe on this origin, which has the session cookie: every script it runs comes from this
 * Worker. threepipe, its plugins, the material studio and the decoders are built from the same commit as the Worker
 * (scripts/build-samples.mjs, npm run build:samples) and deployed with it as static assets (wrangler.jsonc `assets`,
 * binding ASSETS), served here under /catalog/lib/ with a hash in each name; the page's import map (from the build's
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
 * Scripts: this origin (the page, ui.js, /catalog/lib/), WebAssembly (the decoders), the import map by its hash, the
 * generator folders (GENERATOR_FOLDERS) on the files host: a generator module and its chunks, pinned by sha256 in the
 * catalog and checked by the page before it imports them (catalog.client.js verifyGenerator; a/ files are never written
 * over), and Cloudflare Web Analytics' beacon (injected by Cloudflare);
 * workers from this origin or a blob (the Draco and Basis decoders' workers, made from their scripts in /catalog/lib/);
 * asset files and previews from any https host.
 */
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
function catalogPage(c: Context<CloudEnv>) {
    return page ??= (async() => {
        const r = await c.env.ASSETS.fetch(new URL('/manifest.json', c.req.url))
        if (!r.ok) throw new Error(`the page's scripts are not built (samples-lib/manifest.json: ${r.status}; npm run build:samples)`)
        const manifest = await r.json<Manifest>()
        const map = JSON.stringify(manifest.importmap)
        // the a/ prefix of the files host; locally /_files/a/ on this origin ('self' covers it, whatever host the browser used)
        const filesA = c.env.FILES_HOST ? `https://${c.env.FILES_HOST}/a/` : '/_files/a/'
        const html = CATALOG.replace('<script type="importmap"></script>', () => `<script type="importmap">${map}</script>`)
            .replace('<meta name="files-a" content="">', () => `<meta name="files-a" content="${filesA}">`)
        // locally the files are on this origin ('self')
        const generators = c.env.FILES_HOST ? GENERATOR_FOLDERS.map(id => `${filesA}${id}/`) : []
        return {html, csp: policy(base64(await sha256(map)), generators), etag: await etagOf(html), commit: manifest.commit}
    })().catch(e => { page = undefined; throw e })
}

/** /catalog/lib/<file>: the built scripts, by the name the import map gives (hashed: kept a year). Nothing else of samples-lib/: the studio's pages must not run here */
const LIB = /^\/catalog\/lib\/([a-z0-9-]+-[0-9a-f]{12}(?:\.mjs|\/[a-z0-9_]+\.[a-z]+))$/

export function catalogPageRoutes(app: Hono<CloudEnv>) {
    // the page's name before 2026-12-20: its links (shared assets, docs, a browser's cached page and its scripts) keep working
    app.get('/samples', c => c.redirect('/catalog' + new URL(c.req.url).search, 301))
    // the path as it came, still percent-encoded: Hono's c.req.path is decoded, and a decoded CR or LF can't go in a header
    app.get('/samples/*', c => {
        const url = new URL(c.req.url)
        return c.redirect('/catalog' + url.pathname.slice('/samples'.length) + url.search, 301)
    })
    app.get('/catalog', async c => {
        let p
        try { p = await catalogPage(c) } catch (e) {
            logError('catalog page', {error: String(e)})
            return c.text('The catalog page is not available right now.', 503, {'cache-control': 'no-store'})
        }
        // what search engines and link previews read: the asset of ?a= (one D1 read) or the catalog (src/catalogSeo.ts)
        const asset = await catalogAssetMeta(c, c.req.query('a'))
        const head = catalogHead(new URL(c.req.url).origin, asset)
        const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
        const html = p.html.replace('<title>threepipe catalog</title>', () => `<title>${esc(head.title)}</title>`)
            .replace('<meta name="description" content="">', () => `<meta name="description" content="${esc(head.description)}">`)
            .replace('<meta name="seo" content="">', () => head.tags)
        // the page follows the catalog: an anonymous one cached at the edge with its tag (purged with it), as its API is
        const cache: Record<string, string> = sentCredentials(c.req.raw) ? {} : {'cloudflare-cdn-cache-control': CATALOG_EDGE_CACHE, 'cache-tag': CATALOG_TAG}
        // its ETag from its bytes, not etagOf's memo (that keeps every body it has seen: one per asset here)
        const digest = await sha256(html)
        const etag = '"' + [...digest.slice(0, 12)].map(b => b.toString(16).padStart(2, '0')).join('') + '"'
        return revalidated(c, html, {'content-type': 'text/html; charset=utf-8', ...BASE_HEADERS, 'content-security-policy': p.csp, ...cache}, etag)
    })
    const headers = {...BASE_HEADERS, 'content-security-policy': 'default-src \'none\'; frame-ancestors \'none\''}
    app.get('/catalog/page.js', c => revalidated(c, CATALOG_SCRIPT, {'content-type': 'text/javascript; charset=utf-8', ...headers}))
    app.get('/catalog/page.css', c => revalidated(c, CATALOG_CSS, {'content-type': 'text/css; charset=utf-8', ...headers}))
    // two assets, which one looks better (src/votes.ts): no 3D, so scripts from this origin alone; the previews from any host
    app.get('/catalog/vote', c => revalidated(c, VOTE, {'content-type': 'text/html; charset=utf-8', ...BASE_HEADERS,
        'content-security-policy': 'default-src \'none\'; script-src \'self\' https://static.cloudflareinsights.com; style-src \'self\'; img-src \'self\' https: data:; media-src https:; '
            + 'connect-src \'self\'; base-uri \'none\'; form-action \'none\'; frame-ancestors \'none\''}))
    app.get('/catalog/vote.js', c => revalidated(c, VOTE_SCRIPT, {'content-type': 'text/javascript; charset=utf-8', ...headers}))
    app.get('/catalog/vote.css', c => revalidated(c, VOTE_CSS, {'content-type': 'text/css; charset=utf-8', ...headers}))
    app.get('/catalog/lib/*', async c => {
        const m = LIB.exec(c.req.path)
        if (!m) return c.text('not found', 404)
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
