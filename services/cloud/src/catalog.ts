import type {Context, Hono} from 'hono'
import {HTTPException} from 'hono/http-exception'
import {base64url, CloudEnv, jsonBody} from './env'
import {assertScope, requireUser} from './auth'
import {CATALOG_TAG, purgeCache, sentCredentials} from './cache'
import {CATALOG_BROWSER_CACHE, CATALOG_EDGE_CACHE} from './limits'

/**
 * The sample asset catalog's API (tables in teenybase.ts: threepipe_assets, threepipe_asset_files, threepipe_asset_tags,
 * threepipe_asset_parts, threepipe_asset_links). Anyone reads it, with no key; each query uses an index (the list's `q`
 * filters the rows the index gives). The teenybase table API of these tables is admin-only. Docs: website/guide/asset-catalog.md
 *
 *   GET  /api/v1/catalog/assets?kind&source&status&commercial&attribution&tag&not_tag&key&q&order&cursor&limit&count
 *                                                     → {items: [card], next, total?}. tag, not_tag and key repeat (tag: all
 *                                                     of them, not_tag: none of them); count=1 adds the number of matches
 *   GET  /api/v1/catalog/assets/<source>/<name>       → the card with source_url, metadata, files, tags, parts and links
 *   GET  /api/v1/catalog/assets/<source>/<name>/files → {files}
 *   GET  /api/v1/catalog/parts?kind&role&asset&q&status&cursor&limit&count → {items: [part], next, total?}: what is inside
 *                                                     the assets' files (the textures of the models), across assets
 *   GET  /api/v1/catalog/summary                      → {total, kinds, sources, statuses, source_info}: counts of the `ok` assets
 *   POST /api/v1/catalog/assets {assets: [...]}       admin token: writes assets with their files, tags and parts, one D1 batch
 *   POST /api/v1/catalog/purge                        admin: purges the cached catalog responses (once after a batch of writes)
 *   GET  /api/v1/assets/<source>/<name>[?format&res&lod]  → 302 to the asset's file, wherever it is (a stable link)
 *
 * Every public response is built by catalogJson(): the edge cache (the `catalog` cache tag, purged on write) and the
 * anonymous read rate limit (PUBLIC_DB_RL) attach there.
 */

/**
 * The kinds of asset: one kind is one viewer of the /samples page (src/page/samples.client.js VIEWERS) and one renderer of
 * the catalog's previews (scripts/sample-assets). Any format can be in any kind: the format only picks the loader in it.
 * What an asset is (a world, a generator, a test) is a tag, not a kind.
 *   model        a 3D view: meshes, whole worlds, point clouds, splats, 3D tiles (with its parameters when it has a generator)
 *   material     a material on the shader ball
 *   environment  what lights a scene and stands behind it: hdr, exr, or an image (jpg, png, webp)
 *   texture      an image
 *   page         an html or md page, framed, with a link to it
 *   animation    a skeletal clip, played on the model it is made for: metadata.preview_model {key, url} (any model with the
 *                clip's bone names plays it)
 */
export const CATALOG_KINDS = ['model', 'material', 'environment', 'texture', 'page', 'animation'] as const
/** The kinds of part (what is inside an asset's file, threepipe_asset_parts): textures, for now */
export const PART_KINDS = ['texture'] as const
const KINDS: readonly string[] = CATALOG_KINDS
const STATUSES = ['ok', 'wip', 'broken']
const SOURCE = /^[a-z0-9][a-z0-9._-]{0,79}$/
const NAME = /^[A-Za-z0-9._-]{1,160}$/
/** a list's page: at most this many cards */
export const LIST_MAX = 100
const LIST_DEFAULT = 50
const TAGS_MAX = 8 // tags in one list query
const KEYS_MAX = 100 // keys in one list query
const Q_MAX = 100
/**
 * The sources (who made the assets): their label and home page. A new source is added here (there is no sources table);
 * the summary sends them with the counts. A source not here shows its name.
 */
export const CATALOG_SOURCES: Record<string, {label: string, url?: string}> = {
    'threepipe': {label: 'threepipe', url: 'https://threepipe.org'},
    'poly-haven': {label: 'Poly Haven', url: 'https://polyhaven.com'},
    'ambientcg': {label: 'ambientCG', url: 'https://ambientcg.com'},
    'khronos': {label: 'Khronos glTF samples', url: 'https://github.com/KhronosGroup/glTF-Sample-Assets'},
    'gltf-research-scenes': {label: 'glTF research scenes', url: 'https://github.com/ErfanMo77/gltf-research-scenes'},
    'blender': {label: 'Blender', url: 'https://www.blender.org'},
    'threejs': {label: 'three.js examples', url: 'https://threejs.org'},
    'microsoft-rocketbox': {label: 'Microsoft Rocketbox', url: 'https://github.com/microsoft/Microsoft-Rocketbox'},
}

/** The columns of a card (a list's item); the JSON ones are parsed */
const CARD = ['key', 'kind', 'source', 'name', 'label', 'status', 'license', 'commercial', 'attribution', 'authors', 'tags',
    'url', 'thumb_url', 'video_url', 'size', 'triangles', 'poly', 'files_main', 'created', 'updated']
const FILE = ['format', 'resolution', 'lod', 'label', 'url', 'size', 'triangles', 'width', 'height', 'load_as', 'maps', 'map_urls',
    'normal_convention', 'is_default', 'metadata']
/** The columns of a part, and of the asset it is in (a part in a list across assets) */
const PART = ['asset', 'kind', 'name', 'role', 'width', 'height', 'thumb_url', 'metadata']
const JSON_COLUMNS = new Set(['authors', 'tags', 'files_main', 'metadata', 'map_urls'])

/**
 * The sort orders: the SQL value and its direction. A missing size or triangle count sorts last either way. `name` and
 * `created` read an index in order; size and triangles sort the rows the filters give.
 */
const ORDERS: Record<string, {expr: string, desc: boolean}> = {
    'name': {expr: 'name', desc: false}, '-name': {expr: 'name', desc: true},
    'created': {expr: 'created', desc: false}, '-created': {expr: 'created', desc: true},
    'size': {expr: 'IFNULL(size, 9007199254740991)', desc: false}, '-size': {expr: 'IFNULL(size, -1)', desc: true},
    'triangles': {expr: 'IFNULL(triangles, 9007199254740991)', desc: false}, '-triangles': {expr: 'IFNULL(triangles, -1)', desc: true},
}

type Row = Record<string, unknown>
const parseRow = (r: Row) => {
    for (const k of Object.keys(r)) if (JSON_COLUMNS.has(k) && typeof r[k] === 'string') {
        try { r[k] = JSON.parse(r[k] as string) } catch { /* teenybase checks the JSON on write: keep the text */ }
    }
    return r
}
const partRow = (r: Row) => {
    parseRow(r)
    for (const k of Object.keys(r)) if (r[k] === null) delete r[k]
    return r
}
const fileRow = (r: Row) => {
    parseRow(r)
    r.is_default = !!r.is_default
    for (const k of FILE) if (r[k] === null) delete r[k] // only what a file has
    return r
}
const bad = (message: string) => new HTTPException(400, {message})

/** Every public catalog response. The edge cache and the read rate limit attach here. */
export function catalogJson(c: Context<CloudEnv>, body: unknown, status: 200 | 404 = 200) {
    const headers: Record<string, string> = {'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*'}
    // a request with a key or a cookie is not stored for others; an anonymous one is cached at the edge (tag `catalog`,
    // purged on write, src/cache.ts) and briefly in browsers
    if (sentCredentials(c.req.raw)) headers['cache-control'] = 'private'
    else if (status === 200) Object.assign(headers, {'cache-control': CATALOG_BROWSER_CACHE, 'cloudflare-cdn-cache-control': CATALOG_EDGE_CACHE, 'cache-tag': CATALOG_TAG})
    else Object.assign(headers, {'cache-control': 'public, max-age=30', 'cloudflare-cdn-cache-control': 'max-age=60', 'cache-tag': CATALOG_TAG})
    return c.body(JSON.stringify(body), status, headers)
}

/** The cursor of the next page: the last card's order value and key */
const encodeCursor = (value: unknown, key: string) => base64url(new TextEncoder().encode(JSON.stringify([value, key])))
function decodeCursor(s: string): [string | number, string] {
    try {
        const v = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), ch => ch.charCodeAt(0))))
        if (Array.isArray(v) && v.length === 2 && ['string', 'number'].includes(typeof v[0]) && typeof v[1] === 'string') return v as [string | number, string]
    } catch { /* below */ }
    throw bad('cursor: not one this API gave')
}

/** The WHERE of a list (without its cursor) and its parameters */
function listFilter(q: (k: string) => string | undefined, all: (k: string) => string[]) {
    const where: string[] = [], params: unknown[] = []
    const kind = q('kind'), source = q('source'), status = q('status') ?? 'ok', commercial = q('commercial'), attribution = q('attribution')
    if (kind) {
        if (!KINDS.includes(kind)) throw bad(`kind: one of ${KINDS.join(', ')}`)
        where.push('kind = ?'); params.push(kind)
    }
    if (source) {
        if (!SOURCE.test(source)) throw bad('source: a source name, like threepipe or poly-haven')
        where.push('source = ?'); params.push(source)
    }
    if (status !== 'all') {
        if (!STATUSES.includes(status)) throw bad(`status: one of ${STATUSES.join(', ')}, or all`)
        where.push('status = ?'); params.push(status)
    }
    if (commercial !== undefined) {
        if (!['0', '1', 'unknown'].includes(commercial)) throw bad('commercial: 1, 0 or unknown')
        where.push(commercial === 'unknown' ? 'commercial IS NULL' : 'commercial = ?')
        if (commercial !== 'unknown') params.push(Number(commercial))
    }
    if (attribution !== undefined) {
        if (!['0', '1'].includes(attribution)) throw bad('attribution: 1 or 0')
        where.push('attribution = ?'); params.push(Number(attribution))
    }
    const tags = [...new Set(all('tag').filter(Boolean))]
    if (tags.length > TAGS_MAX) throw bad(`tag: at most ${TAGS_MAX}`)
    if (tags.some(t => t.length > 100)) throw bad('tag: at most 100 characters')
    // the assets that have every tag: the (tag, asset) index gives each tag's assets. A list is one bound JSON value
    // (json_each), so the statement stays under D1's 100 bound parameters however long the lists are
    if (tags.length === 1) {
        where.push('key IN (SELECT asset FROM threepipe_asset_tags WHERE tag = ?)'); params.push(tags[0])
    } else if (tags.length) {
        where.push('key IN (SELECT asset FROM threepipe_asset_tags WHERE tag IN (SELECT value FROM json_each(?)) GROUP BY asset HAVING COUNT(*) = ?)')
        params.push(JSON.stringify(tags), tags.length)
    }
    const notTags = [...new Set(all('not_tag').filter(Boolean))]
    if (notTags.length > TAGS_MAX || notTags.some(t => t.length > 100)) throw bad(`not_tag: at most ${TAGS_MAX}, of at most 100 characters`)
    // none of these tags
    if (notTags.length) {
        where.push('key NOT IN (SELECT asset FROM threepipe_asset_tags WHERE tag IN (SELECT value FROM json_each(?)))'); params.push(JSON.stringify(notTags))
    }
    const keys = [...new Set(all('key').filter(Boolean))]
    if (keys.length > KEYS_MAX) throw bad(`key: at most ${KEYS_MAX}`)
    if (keys.length) {
        if (keys.some(k => k.length > 250)) throw bad('key: <source>/<name>')
        where.push('key IN (SELECT value FROM json_each(?))'); params.push(JSON.stringify(keys))
    }
    const text = q('q')?.trim()
    if (text) {
        if (text.length > Q_MAX) throw bad(`q: at most ${Q_MAX} characters`)
        const like = '%' + text.replace(/[\\%_]/g, m => '\\' + m) + '%'
        where.push('(label LIKE ? ESCAPE \'\\\' OR name LIKE ? ESCAPE \'\\\')'); params.push(like, like)
    }
    return {where, params}
}

/**
 * The list query: cards in `order`, after the cursor. Exported to check its query plans (README.md, The
 * catalog's queries).
 */
export function listQuery(q: (k: string) => string | undefined, all: (k: string) => string[]) {
    const orderName = q('order') ?? 'name'
    const order = ORDERS[orderName]
    if (!order) throw bad(`order: one of ${Object.keys(ORDERS).join(', ')}`)
    const limitText = q('limit')
    const limit = limitText === undefined ? LIST_DEFAULT : Number(limitText)
    if (!Number.isInteger(limit) || limit < 1 || limit > LIST_MAX) throw bad(`limit: 1 to ${LIST_MAX}`)
    const {where, params} = listFilter(q, all)
    // a list of keys: one lookup each in the key index. The planner can't size a json_each list, and would scan every
    // asset in name order instead (idx_threepipe_assets_key is teenybase's index of the unique `key` field)
    const table = all('key').some(Boolean) ? 'threepipe_assets INDEXED BY idx_threepipe_assets_key' : 'threepipe_assets'
    const countSql = `SELECT COUNT(*) AS n FROM ${table}${where.length ? ' WHERE ' + where.join(' AND ') : ''}`
    const countParams = [...params]
    const cursor = q('cursor')
    if (cursor) {
        const [value, key] = decodeCursor(cursor)
        where.push(`(${order.expr}, key) ${order.desc ? '<' : '>'} (?, ?)`); params.push(value, key)
    }
    const dir = order.desc ? 'DESC' : 'ASC'
    const sql = `SELECT ${CARD.join(', ')}, ${order.expr} AS _o FROM ${table}${where.length ? ' WHERE ' + where.join(' AND ') : ''}`
        + ` ORDER BY ${order.expr} ${dir}, key ${dir} LIMIT ?`
    return {sql, params: [...params, limit + 1], limit, countSql, countParams}
}

const ASSET_SQL = `SELECT ${CARD.join(', ')}, source_url, metadata FROM threepipe_assets WHERE source = ? AND name = ?`
const FILES_SQL = `SELECT ${FILE.join(', ')} FROM threepipe_asset_files WHERE asset = ? ORDER BY rowid` // written default first
const TAGS_SQL = 'SELECT tag FROM threepipe_asset_tags WHERE asset = ? ORDER BY tag'
/** an asset's parts, in the order written; an asset has at most PARTS_MAX (the write refuses more) */
const PARTS_SQL = `SELECT ${PART.filter(k => k !== 'asset').join(', ')} FROM threepipe_asset_parts WHERE asset = ? ORDER BY rowid`
const LINKS_SQL = 'SELECT relation, to_asset AS asset FROM threepipe_asset_links WHERE from_asset = ? LIMIT 500'
const USED_BY_SQL = 'SELECT relation, from_asset AS asset FROM threepipe_asset_links WHERE to_asset = ? LIMIT 500'
// each reads one index from start to end, in its order (kind, source, status first), with no table rows
const SUMMARY_SQL = [
    'SELECT kind AS k, SUM(status = \'ok\') AS n FROM threepipe_assets GROUP BY kind',
    'SELECT source AS k, SUM(status = \'ok\') AS n FROM threepipe_assets GROUP BY source',
    'SELECT status AS k, COUNT(*) AS n FROM threepipe_assets GROUP BY status',
]
/** The endpoints' other queries, to check their plans with EXPLAIN QUERY PLAN (README.md, The catalog's queries) */
export const CATALOG_QUERIES = {ASSET_SQL, FILES_SQL, TAGS_SQL, PARTS_SQL, LINKS_SQL, USED_BY_SQL, SUMMARY_SQL}

/**
 * The parts query: the parts of a kind (and role, asset, a name like `q`) across assets, of the assets with the status
 * (ok by default), by asset in the order written; a page continues after the last part's (asset, rowid). Exported to
 * check its query plans (README.md, The catalog's queries).
 */
export function partsQuery(q: (k: string) => string | undefined) {
    const kind = q('kind') ?? 'texture', role = q('role'), asset = q('asset'), status = q('status') ?? 'ok', text = q('q')?.trim()
    if (!(PART_KINDS as readonly string[]).includes(kind)) throw bad(`kind: one of ${PART_KINDS.join(', ')}`)
    const limitText = q('limit')
    const limit = limitText === undefined ? LIST_DEFAULT : Number(limitText)
    if (!Number.isInteger(limit) || limit < 1 || limit > LIST_MAX) throw bad(`limit: 1 to ${LIST_MAX}`)
    const where = ['p.kind = ?'], params: unknown[] = [kind]
    if (role) {
        if (role.length > 40) throw bad('role: at most 40 characters')
        where.push('p.role = ?'); params.push(role)
    }
    if (asset) {
        if (asset.length > 250) throw bad('asset: <source>/<name>')
        where.push('p.asset = ?'); params.push(asset)
    }
    if (status !== 'all') {
        if (!STATUSES.includes(status)) throw bad(`status: one of ${STATUSES.join(', ')}, or all`)
        where.push('a.status = ?'); params.push(status)
    }
    if (text) {
        if (text.length > Q_MAX) throw bad(`q: at most ${Q_MAX} characters`)
        where.push('p.name LIKE ? ESCAPE \'\\\''); params.push('%' + text.replace(/[\\%_]/g, m => '\\' + m) + '%')
    }
    const from = 'threepipe_asset_parts p JOIN threepipe_assets a ON a.key = p.asset'
    const countSql = `SELECT COUNT(*) AS n FROM ${from} WHERE ${where.join(' AND ')}`
    const countParams = [...params]
    const cursor = q('cursor')
    if (cursor) {
        const [rowid, key] = decodeCursor(cursor)
        if (typeof rowid !== 'number') throw bad('cursor: not one this API gave')
        where.push('(p.asset, p.rowid) > (?, ?)'); params.push(key, rowid)
    }
    const sql = `SELECT ${PART.map(k => 'p.' + k).join(', ')}, p.rowid AS _r, a.label AS asset_label, a.kind AS asset_kind, a.license, a.attribution, a.commercial`
        + ` FROM ${from} WHERE ${where.join(' AND ')} ORDER BY p.asset, p.rowid LIMIT ?`
    return {sql, params: [...params, limit + 1], limit, countSql, countParams}
}

function assetParams(c: Context<CloudEnv>) {
    const source = c.req.param('source')!, name = c.req.param('name')!
    if (!SOURCE.test(source) || !NAME.test(name)) throw new HTTPException(404, {message: 'no such asset'})
    return {source, name, key: `${source}/${name}`}
}

/** How long a data centre keeps an asset link's pick (no D1 read), and browsers the redirect */
const LINK_TTL = 300

export function catalogRoutes(app: Hono<CloudEnv>) {
    /**
     * A stable link to an asset's file: a 302 to it where it is (files.threepipe.org, samples.threepipe.org or its
     * source), so the link keeps working when the file moves, e.g. when threepipe starts hosting a file it links to.
     * The default file, or the first one with the given `format`, `res` (resolution) and `lod`; a 404 lists the files.
     * Every request runs the Worker (the redirect is not stored at the edge) and is counted (ASSET_HITS, Workers
     * Analytics Engine: which assets are used); the pick is kept LINK_TTL seconds in the data centre's cache.
     */
    app.get('/api/v1/assets/:source/:name', async c => {
        const {key} = assetParams(c)
        const format = c.req.query('format') || '', res = c.req.query('res') || '', lod = c.req.query('lod') || ''
        if (format.length > 40 || res.length > 40 || lod && !/^\d{1,2}$/.test(lod)) throw new HTTPException(400, {message: 'format, res: text; lod: a number'})
        const cache = (globalThis as any).caches?.default as Cache | undefined
        const cacheKey = new Request(`https://asset-links.threepipe.internal/${encodeURI(key)}?${new URLSearchParams({format, res, lod})}`)
        let url = (await cache?.match(cacheKey).then(r => r?.text()).catch(() => undefined)) || undefined
        if (!url) {
            const db = c.env.PRIMARY_DB
            const [asset, files] = await db.batch([db.prepare('SELECT url FROM threepipe_assets WHERE key = ?').bind(key),
                db.prepare('SELECT format, resolution, lod, url, is_default FROM threepipe_asset_files WHERE asset = ? ORDER BY rowid').bind(key)])
            const a = asset.results[0] as {url: string} | undefined
            if (!a) return catalogJson(c, {error: 'no such asset'}, 404)
            const list = files.results as {format: string, resolution: string | null, lod: number | null, url: string | null, is_default: number}[]
            const pick = format || res || lod
                ? list.find(f => f.url && (!format || f.format === format) && (!res || f.resolution === res) && (!lod || f.lod === Number(lod)))
                : list.find(f => f.is_default && f.url) ?? {url: a.url}
            if (!pick?.url) return catalogJson(c, {error: 'no such file', files: list.filter(f => f.url).map(f => ({format: f.format, res: f.resolution, lod: f.lod}))}, 404)
            url = pick.url
            c.executionCtx.waitUntil(cache?.put(cacheKey, new Response(url, {headers: {'cache-control': `max-age=${LINK_TTL}`}})) ?? Promise.resolve())
        }
        c.env.ASSET_HITS?.writeDataPoint({indexes: [key.slice(0, 96)], blobs: [key, format, res, lod, String((c.req.raw as any).cf?.country ?? '')], doubles: [1]})
        return c.body(null, 302, {location: url, 'cache-control': `public, max-age=${LINK_TTL}`, 'cloudflare-cdn-cache-control': 'no-store', 'access-control-allow-origin': '*'})
    })

    /**
     * Purges the catalog responses from the edge cache. Writes with the admin token don't purge each request (the
     * importer writes in batches): a script that writes the catalog calls this once at the end.
     * The admin token, or a signed-in admin. 503 with Retry-After when Cloudflare refused the purge (its rate limit).
     */
    app.post('/api/v1/catalog/purge', async(c) => {
        const db = c.get('$db')
        await db.initAuth()
        if (!db.auth?.superadmin) {
            const user = await requireUser(c)
            assertScope(user)
            if (user.role !== 'admin') throw new HTTPException(403, {message: 'admins only'})
        }
        const result = await purgeCache(c, [CATALOG_TAG])
        if (result.errors) return c.json({tags: [CATALOG_TAG], ...result}, 503, {'retry-after': '60'})
        // purged: false with no errors: no edge cache here (local dev)
        return c.json({tags: [CATALOG_TAG], ...result})
    })
    app.get('/api/v1/catalog/assets', async c => {
        const {sql, params, limit, countSql, countParams} = listQuery(k => c.req.query(k), k => c.req.queries(k) ?? [])
        const db = c.env.PRIMARY_DB
        const count = c.req.query('count') === '1'
        const [list, total] = count
            ? await db.batch([db.prepare(sql).bind(...params), db.prepare(countSql).bind(...countParams)])
            : [await db.prepare(sql).bind(...params).all(), null]
        const rows = list.results as Row[]
        const items = rows.slice(0, limit)
        const last = rows.length > limit ? items[items.length - 1] : undefined
        const next = last ? encodeCursor(last._o, last.key as string) : null
        for (const r of items) { delete r._o; parseRow(r) }
        return catalogJson(c, {items, next, ...total ? {total: (total.results[0] as {n: number}).n} : {}})
    })

    app.get('/api/v1/catalog/assets/:source/:name', async c => {
        const {source, name, key} = assetParams(c)
        const db = c.env.PRIMARY_DB
        const [asset, files, tags, parts, links, usedBy] = await db.batch([
            db.prepare(ASSET_SQL).bind(source, name), db.prepare(FILES_SQL).bind(key), db.prepare(TAGS_SQL).bind(key),
            db.prepare(PARTS_SQL).bind(key), db.prepare(LINKS_SQL).bind(key), db.prepare(USED_BY_SQL).bind(key)])
        const row = asset.results[0] as Row | undefined
        if (!row) return catalogJson(c, {error: 'no such asset'}, 404)
        parseRow(row)
        return catalogJson(c, {...row, files: (files.results as Row[]).map(fileRow), tags: (tags.results as {tag: string}[]).map(t => t.tag),
            parts: (parts.results as Row[]).map(partRow), links: {uses: links.results, used_by: usedBy.results}})
    })

    app.get('/api/v1/catalog/assets/:source/:name/files', async c => {
        const {source, name, key} = assetParams(c)
        const db = c.env.PRIMARY_DB
        const [asset, files] = await db.batch([db.prepare('SELECT key FROM threepipe_assets WHERE source = ? AND name = ?').bind(source, name), db.prepare(FILES_SQL).bind(key)])
        if (!asset.results.length) return catalogJson(c, {error: 'no such asset'}, 404)
        return catalogJson(c, {files: (files.results as Row[]).map(fileRow)})
    })

    /** What is inside the assets' files, across assets: e.g. every normal map (kind=texture&role=normal), with its asset */
    app.get('/api/v1/catalog/parts', async c => {
        const {sql, params, limit, countSql, countParams} = partsQuery(k => c.req.query(k))
        const db = c.env.PRIMARY_DB
        const count = c.req.query('count') === '1'
        const [list, total] = count
            ? await db.batch([db.prepare(sql).bind(...params), db.prepare(countSql).bind(...countParams)])
            : [await db.prepare(sql).bind(...params).all(), null]
        const rows = list.results as Row[]
        const items = rows.slice(0, limit)
        const last = rows.length > limit ? items[items.length - 1] : undefined
        const next = last ? encodeCursor(last._r, last.asset as string) : null
        for (const r of items) { delete r._r; partRow(r) }
        return catalogJson(c, {items, next, ...total ? {total: (total.results[0] as {n: number}).n} : {}})
    })

    app.get('/api/v1/catalog/summary', async c => {
        const db = c.env.PRIMARY_DB
        const [kinds, sources, statuses] = (await db.batch(SUMMARY_SQL.map(s => db.prepare(s))))
            .map(r => Object.fromEntries((r.results as {k: string, n: number}[]).filter(x => x.n > 0).map(x => [x.k, x.n])))
        const total = Object.values(kinds).reduce((a, b) => a + b, 0)
        const sourceInfo = Object.fromEntries(Object.keys(sources).map(s => [s, CATALOG_SOURCES[s] ?? {label: s}]))
        return catalogJson(c, {total, kinds, sources, statuses, source_info: sourceInfo})
    })

    app.post('/api/v1/catalog/assets', async c => {
        const db = c.get('$db')
        await db.initAuth()
        if (!db.auth.superadmin) throw new HTTPException(db.auth.uid ? 403 : 401, {message: 'the admin token only'})
        const body = await jsonBody<{assets: unknown[]}>(c)
        if (!Array.isArray(body.assets) || !body.assets.length || body.assets.length > WRITE_MAX) throw bad(`assets: 1 to ${WRITE_MAX}`)
        const assets = body.assets.map((a, i) => checkAsset(a, i))
        const keys = assets.map(a => a.key)
        if (new Set(keys).size !== keys.length) throw bad('assets: an asset twice')
        const statements = writeStatements(c.env.PRIMARY_DB, assets)
        if (statements.length > STATEMENTS_MAX) throw bad(`assets: too many files and tags for one request (${statements.length} statements, at most ${STATEMENTS_MAX}): send fewer assets`)
        await c.env.PRIMARY_DB.batch(statements)
        return c.json({written: assets.length, files: assets.reduce((n, a) => n + a.files.length, 0), tags: assets.reduce((n, a) => n + a.tags.length, 0),
            parts: assets.reduce((n, a) => n + a.parts.length, 0)})
    })
}

/* ---------- writing (the admin token) ---------- */

const WRITE_MAX = 100 // assets in one request
const STATEMENTS_MAX = 900 // statements in one D1 batch (a Worker runs at most 1,000 queries per request)
const D1_PARAMS = 100 // bound parameters in one statement
const PARTS_MAX = 500 // parts of one asset
const ASSET_COLUMNS = ['kind', 'source', 'name', 'label', 'tags', 'license', 'authors', 'source_url', 'url', 'thumb_url', 'video_url',
    'size', 'triangles', 'poly', 'metadata', 'key', 'status', 'commercial', 'attribution', 'files_main'] as const
const FILE_COLUMNS = ['asset', ...FILE] as const

interface FileIn {format: string, is_default: number, [k: string]: unknown}
interface PartIn {kind: string, name: string, [k: string]: unknown}
interface AssetIn {key: string, id?: string, row: Record<typeof ASSET_COLUMNS[number], unknown>, created?: string, files: FileIn[], tags: string[], parts: PartIn[]}

const str = (v: unknown, max: number) => typeof v === 'string' && v.length > 0 && v.length <= max
const optStr = (v: unknown, max: number) => v === undefined || v === null || str(v, max)
const optInt = (v: unknown) => v === undefined || v === null || Number.isSafeInteger(v)
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const nul = (v: unknown) => v === undefined ? null : v

/**
 * One asset of a write, checked; `key`, `files_main` and the tags rows come from it here. `id` (optional): the id of a new
 * row (a copy of the catalog keeps its ids); a row already there keeps its own.
 */
function checkAsset(a: unknown, i: number): AssetIn {
    const at = (msg: string) => bad(`assets[${i}]: ${msg}`)
    if (!isObject(a)) throw at('an object')
    if (!KINDS.includes(a.kind as string)) throw at(`kind: one of ${KINDS.join(', ')}`)
    if (typeof a.source !== 'string' || !SOURCE.test(a.source)) throw at('source: a slug (who made it: threepipe, poly-haven, ...)')
    if ('set_name' in a) throw at('set_name: it is `source` now')
    if (a.id !== undefined && !(typeof a.id === 'string' && /^[A-Za-z0-9_-]{8,40}$/.test(a.id))) throw at('id: an id like the ones this API gives')
    if (typeof a.name !== 'string' || !NAME.test(a.name)) throw at('name: a slug')
    if (!str(a.label, 500) || !str(a.url, 2000)) throw at('label and url are needed')
    for (const k of ['license', 'source_url', 'thumb_url', 'video_url', 'poly'] as const) if (!optStr(a[k], 2000)) throw at(`${k}: text`)
    for (const k of ['size', 'triangles'] as const) if (!optInt(a[k])) throw at(`${k}: an integer`)
    const status = a.status ?? 'ok'
    if (!STATUSES.includes(status as string)) throw at(`status: one of ${STATUSES.join(', ')}`)
    if (![0, 1, null, undefined].includes(a.commercial as number)) throw at('commercial: 1, 0 or null')
    if (![0, 1].includes(a.attribution as number)) throw at('attribution: 1 or 0')
    const tags = a.tags ?? []
    if (!Array.isArray(tags) || tags.length > 200 || tags.some(t => !str(t, 100))) throw at('tags: up to 200 strings')
    if (new Set(tags).size !== tags.length) throw at('tags: a tag twice')
    if (a.authors !== undefined && a.authors !== null && !Array.isArray(a.authors)) throw at('authors: an array')
    if (a.metadata !== undefined && a.metadata !== null && !isObject(a.metadata)) throw at('metadata: an object')
    if (isObject(a.metadata) && 'files' in a.metadata) throw at('metadata.files: the files go in `files`')
    // an animation has no geometry of its own: its viewer and its preview play it on the model it is made for
    const preview = isObject(a.metadata) ? a.metadata.preview_model : undefined
    if (a.kind === 'animation' && !(isObject(preview) && str(preview.url, 2000) && /^https:\/\//.test(preview.url as string)))
        throw at('metadata.preview_model: an animation needs {key, url} of the model it plays on')
    if (a.created !== undefined && !(typeof a.created === 'string' && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(a.created))) throw at('created: YYYY-MM-DD HH:MM:SS')
    const filesIn = a.files ?? []
    if (!Array.isArray(filesIn) || filesIn.length > 100) throw at('files: up to 100')
    const checked = filesIn.map((f, j) => checkFile(f, (msg: string) => at(`files[${j}]: ${msg}`)))
    // the default first, the rest in their order: the files are read back in the order they were written
    const files = [...checked.filter(f => f.is_default), ...checked.filter(f => !f.is_default)]
    const defaults = files.filter(f => f.is_default)
    if (defaults.length > 1) throw at('files: one default')
    if (defaults[0] && defaults[0].url !== a.url) throw at('files: the default file is the asset\'s url')
    const partsIn = a.parts ?? []
    if (!Array.isArray(partsIn) || partsIn.length > PARTS_MAX) throw at(`parts: up to ${PARTS_MAX}`)
    const parts = partsIn.map((p, j) => checkPart(p, (msg: string) => at(`parts[${j}]: ${msg}`)))
    const key = `${a.source}/${a.name}`
    const json = (v: unknown) => v === undefined || v === null ? null : JSON.stringify(v)
    const row = {
        kind: a.kind, source: a.source, name: a.name, label: a.label, tags: JSON.stringify(tags), license: nul(a.license), authors: json(a.authors),
        source_url: nul(a.source_url), url: a.url, thumb_url: nul(a.thumb_url), video_url: nul(a.video_url), size: nul(a.size), triangles: nul(a.triangles),
        poly: nul(a.poly), metadata: json(a.metadata), key, status, commercial: nul(a.commercial), attribution: a.attribution, files_main: json(filesMain(files)),
    }
    return {key, id: a.id as string | undefined, row, created: a.created as string | undefined, files, tags: tags as string[], parts}
}

function checkPart(p: unknown, at: (msg: string) => HTTPException): PartIn {
    if (!isObject(p)) throw at('an object')
    if (!(PART_KINDS as readonly string[]).includes(p.kind as string)) throw at(`kind: one of ${PART_KINDS.join(', ')}`)
    if (!str(p.name, 500)) throw at('name is needed')
    if (!optStr(p.role, 40)) throw at('role: text')
    if (!optStr(p.thumb_url, 2000)) throw at('thumb_url: text')
    for (const k of ['width', 'height'] as const) if (!optInt(p[k])) throw at(`${k}: an integer`)
    if (p.metadata !== undefined && p.metadata !== null && !isObject(p.metadata)) throw at('metadata: an object')
    const extra = Object.keys(p).filter(k => !PART.includes(k) || k === 'asset')
    if (extra.length) throw at(`unknown fields ${extra.join(', ')} (anything else goes in metadata)`)
    return {...p, kind: p.kind as string, name: p.name as string}
}

function checkFile(f: unknown, at: (msg: string) => HTTPException): FileIn {
    if (!isObject(f)) throw at('an object')
    if (!str(f.format, 40)) throw at('format is needed')
    for (const k of ['resolution', 'label', 'url', 'load_as', 'maps', 'normal_convention'] as const) if (!optStr(f[k], 2000)) throw at(`${k}: text`)
    for (const k of ['lod', 'size', 'triangles', 'width', 'height'] as const) if (!optInt(f[k])) throw at(`${k}: an integer`)
    if (f.map_urls !== undefined && f.map_urls !== null && !isObject(f.map_urls)) throw at('map_urls: an object')
    if (f.metadata !== undefined && f.metadata !== null && !isObject(f.metadata)) throw at('metadata: an object')
    if (!f.url && !isObject(f.map_urls)) throw at('a url or map_urls')
    const known = new Set([...FILE, 'is_default'])
    const extra = Object.keys(f).filter(k => !known.has(k))
    if (extra.length) throw at(`unknown fields ${extra.join(', ')} (anything else goes in metadata)`)
    if (f.is_default !== undefined && typeof f.is_default !== 'boolean') throw at('is_default: true or false')
    return {...f, format: f.format as string, is_default: f.is_default ? 1 : 0}
}

/** '1k' → 1024, '1.5k' → 1536, '2048' → 2048; anything else after them */
const pixels = (r: unknown) => {
    const m = /^(\d+(?:\.\d+)?)(k?)$/i.exec(String(r ?? ''))
    return m ? Number(m[1]) * (m[2] ? 1024 : 1) : Infinity
}

/**
 * Every resolution of the default file's format (the same format, load_as, maps and lod), smallest first:
 * [{resolution, size, url, load_as?}]. The default file alone when it has no resolution; null without a default file.
 */
export function filesMain(files: FileIn[]) {
    const def = files.find(f => f.is_default)
    if (!def) return null
    const same = (k: string) => (f: FileIn) => (f[k] ?? null) === (def[k] ?? null)
    const group = def.resolution == null ? [def]
        : files.filter(f => f.url && f.resolution != null && same('format')(f) && same('load_as')(f) && same('maps')(f) && same('lod')(f))
    // one file per resolution, the default first
    const seen = new Set<unknown>()
    return [def, ...group.filter(f => f !== def)].filter(f => !seen.has(f.resolution) && !!seen.add(f.resolution))
        .sort((a, b) => pixels(a.resolution) - pixels(b.resolution))
        .map(f => ({resolution: f.resolution ?? null, size: f.size ?? null, url: f.url, ...f.load_as ? {load_as: f.load_as} : {}}))
}

/** Multi-row INSERTs of `rows`, each under the bound-parameter limit */
function inserts(db: D1Database, table: string, columns: readonly string[], rows: unknown[][]) {
    const per = Math.floor(D1_PARAMS / (columns.length + 1)) // + id
    const out: D1PreparedStatement[] = []
    for (let i = 0; i < rows.length; i += per) {
        const chunk = rows.slice(i, i + per)
        out.push(db.prepare(`INSERT INTO ${table} (id, ${columns.join(', ')}) VALUES ${chunk.map(() => `(${new Array(columns.length + 1).fill('?').join(', ')})`).join(', ')}`)
            .bind(...chunk.flatMap(r => [newId(), ...r])))
    }
    return out
}
const newId = () => base64url(crypto.getRandomValues(new Uint8Array(16)))

/**
 * The statements of a write, in one D1 batch (a transaction): each asset's row (a new one, or the one of its source and
 * name updated: its id and created stay), then its files, tags and parts replaced.
 */
function writeStatements(db: D1Database, assets: AssetIn[]) {
    const out: D1PreparedStatement[] = []
    const cols = ASSET_COLUMNS
    for (const a of assets) {
        const withCreated = a.created ? [...cols, 'created'] : [...cols]
        out.push(db.prepare(`INSERT INTO threepipe_assets (id, ${withCreated.join(', ')}) VALUES (${new Array(withCreated.length + 1).fill('?').join(', ')})
            ON CONFLICT (source, name) DO UPDATE SET ${cols.filter(k => k !== 'source' && k !== 'name').map(k => `${k} = excluded.${k}`).join(', ')}`)
            .bind(a.id ?? newId(), ...cols.map(k => a.row[k]), ...a.created ? [a.created] : []))
        out.push(db.prepare('DELETE FROM threepipe_asset_files WHERE asset = ?').bind(a.key))
        out.push(...inserts(db, 'threepipe_asset_files', FILE_COLUMNS, a.files.map(f => FILE_COLUMNS.map(k =>
            k === 'asset' ? a.key : k === 'map_urls' || k === 'metadata' ? (f[k] ? JSON.stringify(f[k]) : null) : nul(f[k])))))
        out.push(db.prepare('DELETE FROM threepipe_asset_tags WHERE asset = ?').bind(a.key))
        out.push(...inserts(db, 'threepipe_asset_tags', ['asset', 'tag'], a.tags.map(t => [a.key, t])))
        out.push(db.prepare('DELETE FROM threepipe_asset_parts WHERE asset = ?').bind(a.key))
        out.push(...inserts(db, 'threepipe_asset_parts', PART, a.parts.map(p => PART.map(k =>
            k === 'asset' ? a.key : k === 'metadata' ? (p.metadata ? JSON.stringify(p.metadata) : null) : nul(p[k])))))
    }
    return out
}
