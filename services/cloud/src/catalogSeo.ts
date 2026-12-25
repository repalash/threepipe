import type {Context, Hono} from 'hono'
import type {CloudEnv} from './env'
import {CATALOG_TAG} from './cache'
import {CATALOG_BROWSER_CACHE, CATALOG_EDGE_CACHE} from './limits'
import {fileView, MIME_TYPES, NAME, SOURCE} from './catalogRules'

/**
 * What search engines and link previews read of the catalog: the page's title, description, Open Graph and Twitter tags
 * and a schema.org record (JSON-LD), per asset for /catalog?a=<source>/<name> (one D1 read: its row) and for the
 * catalog as a whole; robots.txt and a sitemap of every asset (a sitemap index, then 10,000 asset URLs a file). They
 * change with the catalog: cached at the edge with its tag, purged with it (src/cache.ts).
 */

/** An asset's key in a URL, `<source>/<name>`, by the API's own rules (SOURCE, NAME: src/catalog.ts assetParams) */
const validKey = (key: string) => { const i = key.indexOf('/'); return i > 0 && SOURCE.test(key.slice(0, i)) && NAME.test(key.slice(i + 1)) }
const SITEMAP_SIZE = 10000

interface AssetMeta {
    key: string, kind: string, source: string, name: string, label: string, license: string | null, authors: string | null,
    url: string | null, thumb_url: string | null, video_url: string | null, description: unknown, updated: string | null,
    /** the default file's format (an image's or a file's encodingFormat) */
    format?: string | null,
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const clip = (s: string, n: number) => s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s
const https = (u: string | null | undefined) => typeof u === 'string' && /^https:\/\/[^\s"<>]+$/.test(u) ? u : undefined
const KIND_LABEL: Record<string, string> = {model: '3D model', material: 'Material', environment: 'HDRI environment', texture: 'Texture', page: 'Web page',
    animation: 'Animation', link: 'Link', image: 'Image', file: 'File'}
/**
 * The schema.org type of a file, by how a browser shows it (kind-files.mjs FILE_VIEWS): a video, an audio clip, a document,
 * source code, else a download
 */
const FILE_TYPE: Record<string, string> = {video: 'VideoObject', audio: 'AudioObject', markdown: 'DigitalDocument', pdf: 'DigitalDocument', text: 'SoftwareSourceCode'}
const DOCUMENT_FORMATS = new Set(['txt', 'log', 'csv', 'tsv', 'json', 'jsonl', 'xml', 'yaml', 'yml', 'toml'])
/**
 * The catalog's own link preview (p/catalog/, decided 2026-12-23): a 1200 x 630 JPEG of 24 of its previews with its name
 * and what it has, and a 9 s montage of 12 turntables (made from the catalog's own stills and videos; remade in place)
 */
const CATALOG_IMAGE = 'https://files.threepipe.org/p/catalog/og.jpg'
const CATALOG_VIDEO = 'https://files.threepipe.org/p/catalog/og.mp4'
const CATALOG_DESCRIPTION = 'Free 3D models, procedural models and scenes, HDRIs, materials, textures, animations and links for threepipe and three.js, each with its licence and credit, a preview and a live 3D view.'

/** The asset of a /catalog?a= URL, or undefined (a status other than ok or wip: as the API, no such asset) */
export async function catalogAssetMeta(c: Context<CloudEnv>, key: string | undefined): Promise<AssetMeta | undefined> {
    if (!key || !validKey(key)) return undefined
    const row = await c.env.PRIMARY_DB.prepare(`SELECT key, kind, source, name, label, license, authors, url, thumb_url, video_url, updated,
            COALESCE(json_extract(metadata, '$.description'), json_extract(metadata, '$.doc')) AS description, json_extract(files_main, '$[0].format') AS format
        FROM threepipe_assets WHERE key = ? AND status IN ('ok', 'wip')`).bind(key).first<AssetMeta>()
    return row ?? undefined
}

/** The names of an asset's authors (its JSON authors: objects or names) */
function authorNames(json: string | null): {name: string, kind?: string, url?: string}[] {
    try {
        const list = JSON.parse(json ?? '[]')
        return Array.isArray(list) ? list.map(a => typeof a === 'string' ? {name: a} : a).filter(a => a && typeof a.name === 'string').slice(0, 10) : []
    } catch { return [] }
}

/** The tags for the page's head: title, description, canonical URL, Open Graph, Twitter, JSON-LD */
export function catalogHead(origin: string, asset: AssetMeta | undefined): {title: string, description: string, tags: string} {
    const pageUrl = asset ? `${origin}/catalog?a=${encodeURIComponent(asset.key)}` : `${origin}/catalog`
    if (!asset) {
        const title = 'threepipe catalog: free 3D models, materials, HDRIs and textures'
        const ld = {'@context': 'https://schema.org', '@type': 'DataCatalog', name: 'threepipe catalog', url: pageUrl, description: CATALOG_DESCRIPTION,
            publisher: {'@type': 'Organization', name: 'threepipe', url: 'https://threepipe.org'}}
        return {title, description: CATALOG_DESCRIPTION, tags: tagsOf({title, description: CATALOG_DESCRIPTION, pageUrl, image: CATALOG_IMAGE,
            imageSize: [1200, 630], video: CATALOG_VIDEO, videoSize: [1200, 630], ld})}
    }
    const authors = authorNames(asset.authors)
    const kind = KIND_LABEL[asset.kind] ?? asset.kind
    const by = authors.length ? ` by ${authors.map(a => a.name).join(', ')}` : ''
    const title = `${asset.label} · ${kind}${by} · threepipe catalog`
    // metadata.doc and description are free JSON: a string only
    const about = typeof asset.description === 'string' ? asset.description.replace(/\s+/g, ' ').trim() : ''
    // an image or a file is shown as itself, not in 3D
    const flat = asset.kind === 'image' || asset.kind === 'file'
    const description = clip(`${about ? about + ' ' : ''}${kind}${by}${asset.license ? `, ${asset.license}` : ''}. Free in the threepipe catalog${flat ? '' : ', with a live 3D view'}.`, 300)
    const thumb = https(asset.thumb_url)
    const video = https(asset.video_url)
    const file = https(asset.url)
    const format = asset.format ?? ''
    // an image without previews yet is its own link preview (one a link preview shows: not an SVG or AVIF)
    const image = thumb ? thumb.replace(/\/thumb-512\.webp$/, '/thumb-1024.webp')
        : asset.kind === 'image' && file && ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(format) ? file : CATALOG_IMAGE
    // one SPDX id: its page; a compound expression (CC-BY-4.0 AND CC-BY-NC-4.0) has no one URL, and the first id alone would
    // drop a term: left out (the description names the whole expression)
    const spdx = asset.license && /^[A-Za-z0-9.+-]+$/.test(asset.license) && !/^LicenseRef-/.test(asset.license) ? `https://spdx.org/licenses/${encodeURIComponent(asset.license)}.html` : undefined
    // a file: by how a browser shows it (data in a text format is a document, not code), else a download (DataDownload)
    const fileType = () => DOCUMENT_FORMATS.has(format) ? 'DigitalDocument' : FILE_TYPE[fileView(format)] ?? 'DataDownload'
    const type = asset.kind === 'model' ? '3DModel' : asset.kind === 'texture' || asset.kind === 'environment' || asset.kind === 'image' ? 'ImageObject'
        : asset.kind === 'animation' ? 'VideoObject' : asset.kind === 'page' ? 'WebPage' : asset.kind === 'file' ? fileType() : 'CreativeWork'
    const ld = {
        '@context': 'https://schema.org', '@type': type, name: asset.label, url: pageUrl, description,
        ...file ? {contentUrl: file} : {}, ...image ? {thumbnailUrl: image} : {},
        ...asset.kind === 'model' && file && /\.glb(\?|$)/i.test(file) ? {encodingFormat: 'model/gltf-binary'} : {},
        ...flat && MIME_TYPES[format] ? {encodingFormat: MIME_TYPES[format]} : {},
        ...spdx ? {license: spdx} : {},
        ...authors.length ? {creator: authors.map(a => ({'@type': a.kind === 'organisation' ? 'Organization' : 'Person', name: a.name, ...https(a.url) ? {url: a.url} : {}}))} : {},
        ...asset.updated ? {dateModified: asset.updated.replace(' ', 'T') + 'Z'} : {},
        isPartOf: {'@type': 'DataCatalog', name: 'threepipe catalog', url: `${origin}/catalog`},
    }
    return {title, description, tags: tagsOf({title, description, pageUrl, image, video, ld})}
}

function tagsOf({title, description, pageUrl, image, imageSize, video, videoSize = [512, 512], ld}: {title: string, description: string, pageUrl: string, image: string,
    imageSize?: [number, number], video?: string, videoSize?: [number, number], ld: object}) {
    const meta = (p: string, v: string) => `<meta property="${p}" content="${esc(v)}">`
    const named = (n: string, v: string) => `<meta name="${n}" content="${esc(v)}">`
    return [
        `<link rel="canonical" href="${esc(pageUrl)}">`,
        meta('og:site_name', 'threepipe catalog'), meta('og:type', 'website'), meta('og:title', title), meta('og:description', description),
        meta('og:url', pageUrl), meta('og:image', image), meta('og:image:alt', title),
        ...imageSize ? [meta('og:image:width', String(imageSize[0])), meta('og:image:height', String(imageSize[1]))] : [],
        ...video && /\.mp4(\?|$)/i.test(video) ? [meta('og:video', video), meta('og:video:secure_url', video), meta('og:video:type', 'video/mp4'),
            meta('og:video:width', String(videoSize[0])), meta('og:video:height', String(videoSize[1]))] : [],
        named('twitter:card', 'summary_large_image'), named('twitter:title', title), named('twitter:description', description), named('twitter:image', image),
        // data for search engines, never run: `<` escaped so the text can't end the element
        `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`,
    ].join('\n')
}

/** The cache of what follows the catalog: briefly in browsers, a day at the edge, purged with the catalog */
const CACHED = {'cache-control': CATALOG_BROWSER_CACHE, 'cloudflare-cdn-cache-control': CATALOG_EDGE_CACHE, 'cache-tag': CATALOG_TAG}

/** robots.txt and the sitemaps */
export function catalogSeoRoutes(app: Hono<CloudEnv>) {
    app.get('/robots.txt', c => {
        const origin = new URL(c.req.url).origin
        return c.text(['User-agent: *', 'Allow: /catalog', 'Disallow: /api/', 'Disallow: /drive', 'Disallow: /account', 'Disallow: /reports',
            'Disallow: /findings', 'Disallow: /files', 'Disallow: /invite', 'Disallow: /connect', '', `Sitemap: ${origin}/sitemap.xml`, ''].join('\n'), 200, CACHED)
    })
    // the index: one file per 10,000 assets (one read: the count)
    app.get('/sitemap.xml', async c => {
        const origin = new URL(c.req.url).origin
        const {n} = await c.env.PRIMARY_DB.prepare('SELECT count(*) AS n FROM threepipe_assets WHERE status = \'ok\'').first<{n: number}>() ?? {n: 0}
        const files = Array.from({length: Math.max(1, Math.ceil(n / SITEMAP_SIZE))}, (_, i) => `<sitemap><loc>${origin}/sitemaps/catalog-${i}.xml</loc></sitemap>`)
        return c.body(`<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${files.join('\n')}\n</sitemapindex>\n`,
            200, {'content-type': 'application/xml; charset=utf-8', ...CACHED})
    })
    // a page of assets, by key (one read); the first also has the catalog itself
    app.get('/sitemaps/:file', async c => {
        const origin = new URL(c.req.url).origin
        const m = /^catalog-([0-9]{1,3})\.xml$/.exec(c.req.param('file') ?? '')
        if (!m) return c.text('not found', 404)
        const part = parseInt(m[1])
        const rows = (await c.env.PRIMARY_DB.prepare('SELECT key, updated FROM threepipe_assets WHERE status = \'ok\' ORDER BY key LIMIT ? OFFSET ?')
            .bind(SITEMAP_SIZE, part * SITEMAP_SIZE).all<{key: string, updated: string | null}>()).results
        const urls = [...part === 0 ? [`<url><loc>${origin}/catalog</loc></url>`] : [],
            ...rows.map(r => `<url><loc>${esc(`${origin}/catalog?a=${encodeURIComponent(r.key)}`)}</loc>${r.updated ? `<lastmod>${r.updated.slice(0, 10)}</lastmod>` : ''}</url>`)]
        return c.body(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`,
            200, {'content-type': 'application/xml; charset=utf-8', ...CACHED})
    })
}
