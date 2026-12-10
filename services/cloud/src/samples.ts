import type {Hono} from 'hono'
import type {CloudEnv} from './env'
import SAMPLES from './page/samples.html'
import SAMPLES_SCRIPT from './page/samples.client.js'
import SAMPLES_CSS from './page/samples.css'

/**
 * The public page of the sample asset catalog (`threepipe_assets`, teenybase.ts): /samples, for everyone, signed in or
 * not. It reads the catalog through its public API (src/catalog.ts: /api/v1/catalog/...), like any app.
 * Its policy differs from the portal pages' (src/page.ts): the previews come from files.threepipe.org, and the live viewer
 * loads threepipe by an import map and the assets from wherever their files are (Poly Haven, ambientCG, GitHub...); a page
 * asset opens in a frame.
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
    // the page viewer (kind page): a page of the catalog in a frame, from wherever it is
    'frame-src https:',
    'connect-src \'self\' https: data: blob:',
    'base-uri \'none\'', 'form-action \'none\'', 'frame-ancestors \'none\'',
].join('; ')

export function samplesRoutes(app: Hono<CloudEnv>) {
    app.get('/samples', async c => c.body(SAMPLES, 200, {'content-type': 'text/html; charset=utf-8', ...await headers()}))
    app.get('/samples/page.js', async c => c.body(SAMPLES_SCRIPT, 200, {'content-type': 'text/javascript; charset=utf-8', ...await headers()}))
    app.get('/samples/page.css', async c => c.body(SAMPLES_CSS, 200, {'content-type': 'text/css; charset=utf-8', ...await headers()}))
}
