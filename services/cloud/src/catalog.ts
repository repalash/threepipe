import type {Context, Hono} from 'hono'
import {HTTPException} from 'hono/http-exception'
import {base64url, CloudEnv, jsonBody} from './env'
import {assertScope, isStaff, requireUser} from './auth'
import {CATALOG_TAG, purgeCache, RANK_TAG, sentCredentials} from './cache'
import {CATALOG_BROWSER_CACHE, CATALOG_EDGE_CACHE} from './limits'
import {featuredKeys} from './featured'
import {callerOf, linkSite, optedOut} from './catalogStats'
import {LIKED_SQL} from './likes'
import {
    ADMIN_STATUSES, authorsProblem, GENERATOR_FOLDERS, generatorProblem, resourceProblem, CATALOG_KINDS, CATALOG_RELATIONS, CATALOG_STATUSES, FACET_VOCABULARY, FileWant, FORMAT, httpUrl,
    fileView, FRAMES_MAX, kindFilesProblem, LinkFile, linkPath, metadataUrlProblem, NAME, normTag, PART_KINDS, pickFile, SIBLING_KINDS, siblingUrl, SOURCE, spdxLicense, TAG_MAX, tagProblem, urlExtension, VARIANT,
} from './catalogRules'

export {CATALOG_KINDS, CATALOG_RELATIONS, CATALOG_STATUSES, PART_KINDS} from './catalogRules'

/**
 * The sample asset catalog's API (tables in teenybase.ts: threepipe_assets, threepipe_asset_files, threepipe_asset_tags,
 * threepipe_asset_parts, threepipe_asset_links). Anyone reads it, with no key; each query uses an index (the list's `q`
 * filters the rows the index gives). The teenybase table API of these tables is admin-only. Its vocabulary (kinds,
 * statuses, relations, sources, facets) and the rules of a written asset: src/catalogRules.ts.
 * Docs: website/guide/asset-catalog.md
 *
 *   GET    /api/v1/catalog/assets?kind&source&status&commercial&attribution&tag&not_tag&key&q&order&cursor&limit&count
 *                                                     → {items: [card], next, total?}. tag, not_tag and key repeat (tag: all
 *                                                     of them, not_tag: none of them); count=1 adds the number of matches
 *   GET    /api/v1/catalog/featured                   → {items: [card]}: what the front page shows large, five a day (src/featured.ts)
 *   GET    /api/v1/catalog/assets/<source>/<name>     → the card with source_url, metadata, files, tags, parts and links
 *   GET    /api/v1/catalog/assets/<source>/<name>/files → {files}
 *   GET    /api/v1/catalog/parts?kind&role&asset&q&source&commercial&attribution&tag&status&cursor&limit&count → {items: [part], next, total?}: what is inside
 *                                                     the assets' files (the textures of the models), across assets
 *   GET    /api/v1/catalog/tags?prefix&kind&source&status&order&limit → {items: [{tag, n}], facets}: the tags in use with
 *                                                     their number of assets, and the facets' vocabulary
 *   .../sources, .../licenses                         what the sources and the licences with terms of their own are called: src/catalogSources.ts
 *   GET    /api/v1/catalog/summary                    → {total, kinds, sources, statuses, source_info}: counts of the `ok` assets
 *   POST   /api/v1/catalog/assets {assets: [...]}     staff or admin (or the admin token): writes assets with their files, tags, parts and links, one D1 batch
 *   DELETE /api/v1/catalog/assets/<source>/<name>     staff or admin (or the admin token): removes an asset with its files, tags, parts and links
 *   POST   /api/v1/catalog/purge                      staff or admin (or the admin token): purges the cached catalog responses (once after a batch of writes)
 *   GET    /api/v1/assets/<source>/<name>[?format&variant&res&lod&version] → 302 to the asset's file, wherever it is (a stable link)
 *   GET    /api/v1/assets/<source>/<name>/<name>.<format>  → the same, with the extension loaders pick by; under the same
 *                                                     folder, the files next to the default one (a GLB's textures)
 *
 * Every public response, errors too, is built by catalogJson(): the edge cache (the `catalog` cache tag, purged on write)
 * and the anonymous read rate limit (PUBLIC_DB_RL) attach there. Errors have one shape everywhere in the API (teenybase's):
 * {code, message, data} (catalogError, or an HTTPException).
 */

const KINDS: readonly string[] = CATALOG_KINDS
const STATUSES: readonly string[] = CATALOG_STATUSES
const RELATIONS: readonly string[] = CATALOG_RELATIONS
/** a list's page: at most this many cards */
export const LIST_MAX = 100
const LIST_DEFAULT = 50
const TAGS_MAX = 8 // tags in one list query
const KEYS_MAX = 100 // keys in one list query
const Q_MAX = 100
const TAG_LIST_MAX = 1000 // tags in one tags list
const TAG_LIST_DEFAULT = 100

/** The columns of a card (a list's item); the JSON ones are parsed */
const CARD = ['key', 'kind', 'source', 'name', 'label', 'status', 'license', 'commercial', 'attribution', 'authors', 'tags',
    'url', 'thumb_url', 'video_url', 'size', 'triangles', 'poly', 'files_main', 'created', 'updated']
const FILE = ['format', 'variant', 'version', 'resolution', 'lod', 'label', 'url', 'size', 'triangles', 'width', 'height', 'load_as', 'maps',
    'map_urls', 'normal_convention', 'is_default', 'metadata']
/** The columns of a part, and of the asset it is in (a part in a list across assets) */
const PART = ['asset', 'kind', 'name', 'role', 'width', 'height', 'thumb_url', 'metadata']
const JSON_COLUMNS = new Set(['authors', 'tags', 'files_main', 'metadata', 'map_urls'])

/**
 * The sort orders: the SQL value and its direction. A missing size or triangle count sorts last either way. `name`,
 * `created` and `best` read an index in order; size and triangles sort the rows the filters give.
 */
const ORDERS: Record<string, {expr: string, desc: boolean}> = {
    'name': {expr: 'name', desc: false}, '-name': {expr: 'name', desc: true},
    'created': {expr: 'created', desc: false}, '-created': {expr: 'created', desc: true},
    'size': {expr: 'IFNULL(size, 9007199254740991)', desc: false}, '-size': {expr: 'IFNULL(size, -1)', desc: true},
    // the rank of the nightly run (src/votes.ts), best first: it has one direction
    'best': {expr: 'rank', desc: true},
    'triangles': {expr: 'IFNULL(triangles, 9007199254740991)', desc: false}, '-triangles': {expr: 'IFNULL(triangles, -1)', desc: true},
}

/** The documented orders: `best`, which the page's lists open with, is the page's own until the API guide has it */
const PUBLIC_ORDERS = Object.keys(ORDERS).filter(o => o !== 'best')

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

const DAY_MS = 24 * 60 * 60 * 1000
/** Every public catalog response. The edge cache and the read rate limit attach here. */
export function catalogJson(c: Context<CloudEnv>, body: unknown, status: 200 | 404 = 200, tag = CATALOG_TAG) {
    const headers: Record<string, string> = {'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*'}
    // a request with a key or a cookie is not stored for others; an anonymous one is cached at the edge (tag `catalog`,
    // purged on write, src/cache.ts) and briefly in browsers
    if (sentCredentials(c.req.raw)) headers['cache-control'] = 'private'
    else if (status === 200) Object.assign(headers, {'cache-control': CATALOG_BROWSER_CACHE, 'cloudflare-cdn-cache-control': CATALOG_EDGE_CACHE, 'cache-tag': tag})
    else Object.assign(headers, {'cache-control': 'public, max-age=30', 'cloudflare-cdn-cache-control': 'max-age=60', 'cache-tag': CATALOG_TAG})
    return c.body(JSON.stringify(body), status, headers)
}
/** A 404 of the catalog, in the API's one error shape ({code, message, data}, as an HTTPException gives) */
const catalogMissing = (c: Context<CloudEnv>, message: string, data: Record<string, unknown> = {}) => catalogJson(c, {code: 404, message, data}, 404)

/**
 * The catalog's writers: the admin token, or a signed-in staff member or admin (a key of one too: a session's access
 * link); else 401 or 403. For the writes, the purge, and reading what they may write (hidden and pending assets).
 * → who it is, for the audit log: 'admin-token' or 'user:<id>'
 */
export async function requireCatalogWriter(c: Context<CloudEnv>): Promise<string> {
    const db = c.get('$db')
    await db.initAuth()
    if (db.auth?.superadmin) return 'admin-token'
    const user = await requireUser(c)
    assertScope(user) // app keys: never, as for the staff buckets
    if (!isStaff(user)) throw new HTTPException(403, {message: 'the admin token, staff or admins only'})
    return `user:${user.id}`
}
/** Whether the request is a catalog writer's (requireCatalogWriter passes); an anonymous request is not, without a database read */
async function isCatalogWriter(c: Context<CloudEnv>) {
    if (!sentCredentials(c.req.raw)) return false
    return requireCatalogWriter(c).then(() => true, () => false)
}
/**
 * One line in the worker's logs (Workers Logs) for each change of the catalog: who, what, which assets. A staff key can
 * replace or delete any asset, and neither has an undo: this is how a change is traced (review of 46bbeff)
 */
export const auditCatalog = (c: Context<CloudEnv>, by: string, action: 'write' | 'delete' | 'purge', keys: string[]) =>
    console.log(JSON.stringify({catalog_audit: {action, by, keys: keys.slice(0, 100), count: keys.length, path: c.req.path}}))
/** A pending asset (sent, not reviewed) is a catalog writer's to see: anyone else gets the answer of no such asset */
const PENDING = 'pending'
/** The status filter of a list: ok by default; hidden, pending and all for catalog writers only */
async function statusFilter(c: Context<CloudEnv>) {
    const status = c.req.query('status') ?? 'ok'
    if (status !== 'all' && !STATUSES.includes(status)) throw bad(`status: one of ${STATUSES.join(', ')}, or all`)
    if (status === 'all' || ADMIN_STATUSES.includes(status)) await requireCatalogWriter(c)
    return status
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
const like = (text: string) => '%' + text.replace(/[\\%_]/g, m => '\\' + m) + '%'
/** tags of a query, as they are stored (normTag), each once */
const queryTags = (list: string[], name: string) => {
    const tags = [...new Set(list.map(normTag).filter(Boolean))]
    if (tags.length > TAGS_MAX || tags.some(t => t.length > TAG_MAX)) throw bad(`${name}: at most ${TAGS_MAX}, of at most ${TAG_MAX} characters`)
    return tags
}

/**
 * The asset filters on threepipe_assets' own columns: its source and its licence's terms (commercial, attribution). One
 * place for the asset list and the parts (which take them as the set of their assets' keys)
 */
function assetTermsFilter(q: (k: string) => string | undefined, where: string[], params: unknown[]) {
    const source = q('source'), commercial = q('commercial'), attribution = q('attribution')
    if (source) {
        if (!SOURCE.test(source)) throw bad('source: a source name, like threepipe or poly-haven')
        where.push('source = ?'); params.push(source)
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
}

/**
 * The assets that have every tag, as `<column> IN (...)`: the (tag, asset) index gives each tag's assets. A list is one
 * bound JSON value (json_each), so the statement stays under D1's 100 bound parameters however long the lists are
 */
function allTagsFilter(column: string, tags: string[], where: string[], params: unknown[]) {
    if (tags.length === 1) {
        where.push(`${column} IN (SELECT asset FROM threepipe_asset_tags WHERE tag = ?)`); params.push(tags[0])
    } else if (tags.length) {
        where.push(`${column} IN (SELECT asset FROM threepipe_asset_tags WHERE tag IN (SELECT value FROM json_each(?)) GROUP BY asset HAVING COUNT(*) = ?)`)
        params.push(JSON.stringify(tags), tags.length)
    }
}

/** The WHERE of a list (without its cursor) and its parameters; `status` checked by statusFilter */
function listFilter(q: (k: string) => string | undefined, all: (k: string) => string[], status: string) {
    const where: string[] = [], params: unknown[] = []
    const kind = q('kind')
    if (kind) {
        if (!KINDS.includes(kind)) throw bad(`kind: one of ${KINDS.join(', ')}`)
        where.push('kind = ?'); params.push(kind)
    }
    if (status !== 'all') { where.push('status = ?'); params.push(status) }
    assetTermsFilter(q, where, params)
    allTagsFilter('key', queryTags(all('tag'), 'tag'), where, params)
    const notTags = queryTags(all('not_tag'), 'not_tag')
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
        // in the label or the name, or a whole tag, or a facet's value (`q=gothic` finds the tag style:gothic): one lookup
        // each in the (tag, asset) index
        const t = normTag(text)
        where.push('(label LIKE ? ESCAPE \'\\\' OR name LIKE ? ESCAPE \'\\\' OR key IN (SELECT asset FROM threepipe_asset_tags WHERE tag IN (SELECT value FROM json_each(?))))')
        params.push(like(text), like(text), JSON.stringify([t, ...t.includes(':') ? [] : Object.keys(FACET_VOCABULARY).map(f => `${f}:${t}`)]))
    }
    return {where, params}
}

/**
 * The list query: cards in `order`, after the cursor. Exported to check its query plans (README.md, The
 * catalog's queries). `status`: checked by statusFilter (ok, the default, when not given); `likedBy`: only what this user likes.
 */
export function listQuery(q: (k: string) => string | undefined, all: (k: string) => string[], status = q('status') ?? 'ok', likedBy?: string) {
    const orderName = q('order') ?? 'name'
    const order = ORDERS[orderName]
    if (!order) throw bad(`order: one of ${PUBLIC_ORDERS.join(', ')}`)
    const limitText = q('limit')
    const limit = limitText === undefined ? LIST_DEFAULT : Number(limitText)
    if (!Number.isInteger(limit) || limit < 1 || limit > LIST_MAX) throw bad(`limit: 1 to ${LIST_MAX}`)
    const {where, params} = listFilter(q, all, status)
    if (likedBy) { where.push(LIKED_SQL); params.push(likedBy) }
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

/**
 * The tags query: each tag in use and the number of assets with it (of the assets with the status, kind and source),
 * the most used first (order=count) or by tag; `prefix` keeps the tags that start with it (`style:` gives a facet's
 * values) and reads only that range of the (tag, asset) index. Exported to check its query plans.
 */
export function tagsQuery(q: (k: string) => string | undefined, status = q('status') ?? 'ok') {
    const kind = q('kind'), source = q('source'), prefix = normTag(q('prefix') ?? ''), order = q('order') ?? 'count'
    const limitText = q('limit')
    const limit = limitText === undefined ? TAG_LIST_DEFAULT : Number(limitText)
    if (!Number.isInteger(limit) || limit < 1 || limit > TAG_LIST_MAX) throw bad(`limit: 1 to ${TAG_LIST_MAX}`)
    if (order !== 'count' && order !== 'tag') throw bad('order: count (the most used first) or tag')
    if (prefix.length > TAG_MAX) throw bad(`prefix: at most ${TAG_MAX} characters`)
    const where: string[] = [], params: unknown[] = []
    if (status !== 'all') { where.push('a.status = ?'); params.push(status) }
    if (kind) {
        if (!KINDS.includes(kind)) throw bad(`kind: one of ${KINDS.join(', ')}`)
        where.push('a.kind = ?'); params.push(kind)
    }
    if (source) {
        if (!SOURCE.test(source)) throw bad('source: a source name, like threepipe or poly-haven')
        where.push('a.source = ?'); params.push(source)
    }
    if (prefix) {
        // [prefix, prefix with its last character + 1): every tag that starts with it, in index order
        const end = prefix.slice(0, -1) + String.fromCodePoint(prefix.codePointAt(prefix.length - 1)! + 1)
        where.push('t.tag >= ? AND t.tag < ?'); params.push(prefix, end)
    }
    const sql = 'SELECT t.tag AS tag, COUNT(*) AS n FROM threepipe_asset_tags t JOIN threepipe_assets a ON a.key = t.asset'
        + `${where.length ? ' WHERE ' + where.join(' AND ') : ''} GROUP BY t.tag ORDER BY ${order === 'tag' ? 't.tag' : 'n DESC, t.tag'} LIMIT ?`
    return {sql, params: [...params, limit]}
}

const ASSET_SQL = `SELECT ${CARD.join(', ')}, source_url, metadata FROM threepipe_assets WHERE source = ? AND name = ?`
const FILES_SQL = `SELECT ${FILE.join(', ')} FROM threepipe_asset_files WHERE asset = ? ORDER BY rowid` // written default first
const TAGS_SQL = 'SELECT tag FROM threepipe_asset_tags WHERE asset = ? ORDER BY tag'
/** an asset's parts, in the order written; an asset has at most PARTS_MAX (the write refuses more) */
const PARTS_SQL = `SELECT ${PART.filter(k => k !== 'asset').join(', ')} FROM threepipe_asset_parts WHERE asset = ? ORDER BY rowid`
// the links of an asset, without the pending assets at their other end
const LINKS_SQL = `SELECT l.relation, l.to_asset AS asset FROM threepipe_asset_links l LEFT JOIN threepipe_assets a ON a.key = l.to_asset
    WHERE l.from_asset = ? AND (a.status IS NULL OR a.status != '${PENDING}') LIMIT 500`
const USED_BY_SQL = `SELECT l.relation, l.from_asset AS asset FROM threepipe_asset_links l LEFT JOIN threepipe_assets a ON a.key = l.from_asset
    WHERE l.to_asset = ? AND (a.status IS NULL OR a.status != '${PENDING}') LIMIT 500`
// each reads one index from start to end, in its order (kind, source, status first), with no table rows
const SUMMARY_SQL = [
    'SELECT kind AS k, SUM(status = \'ok\') AS n FROM threepipe_assets GROUP BY kind',
    'SELECT source AS k, SUM(status = \'ok\') AS n FROM threepipe_assets GROUP BY source',
    'SELECT status AS k, COUNT(*) AS n FROM threepipe_assets GROUP BY status',
]
/** What a source is called, and a licence with terms of its own (src/catalogSources.ts) */
const SOURCE_SQL = 'SELECT label, url, note FROM threepipe_asset_sources WHERE source = ?', LICENSE_SQL = 'SELECT label, url, note FROM threepipe_asset_licenses WHERE license = (SELECT license FROM threepipe_assets WHERE key = ?)'
/** The endpoints' other queries, to check their plans with EXPLAIN QUERY PLAN (README.md, The catalog's queries) */
export const CATALOG_QUERIES = {ASSET_SQL, FILES_SQL, TAGS_SQL, PARTS_SQL, LINKS_SQL, USED_BY_SQL, SUMMARY_SQL}

/**
 * The parts query: the parts of a kind (and role, asset, a name like `q`) across assets, of the assets with the status
 * (ok by default), by asset in the order written; a page continues after the last part's (asset, rowid). Exported to
 * check its query plans (README.md, The catalog's queries).
 */
export function partsQuery(q: (k: string) => string | undefined, all: (k: string) => string[] = () => [], status = q('status') ?? 'ok') {
    const kind = q('kind') ?? 'texture', role = q('role'), asset = q('asset'), text = q('q')?.trim()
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
    if (status !== 'all') { where.push('a.status = ?'); params.push(status) }
    if (text) {
        if (text.length > Q_MAX) throw bad(`q: at most ${Q_MAX} characters`)
        where.push('p.name LIKE ? ESCAPE \'\\\''); params.push(like(text))
    }
    // the asset list's filters, on the part's asset: its source, its licence's terms and its tags (all of them), so a
    // page's filters narrow the parts the way they narrow the assets. As sets of asset keys (p.asset IN ...): the parts are
    // then read asset by asset through (kind, asset), in key order, so a narrow filter reads only its assets' parts and a
    // page still comes in (asset, rowid) order (README.md, The catalog's queries)
    const own: string[] = [], ownParams: unknown[] = []
    assetTermsFilter(q, own, ownParams)
    if (own.length) { where.push(`p.asset IN (SELECT key FROM threepipe_assets WHERE ${own.join(' AND ')})`); params.push(...ownParams) }
    allTagsFilter('p.asset', queryTags(all('tag'), 'tag'), where, params)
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
/** How long a data centre keeps an asset link's miss (no such asset or file): each one is still counted */
const LINK_MISS_TTL = 60
/** What a data centre keeps of an asset link: the URL (`sibling`: of a file next to the asset's, not the asset), or why there is none */
type LinkPick = {url: string, sibling?: true} | {miss: 'asset'} | {miss: 'file', files: Record<string, unknown>[]}

export function catalogRoutes(app: Hono<CloudEnv>) {
    /**
     * A stable link to an asset's file: a 302 to it where it is (files.threepipe.org, samples.threepipe.org or its
     * source), so the link keeps working when the file moves, e.g. when threepipe starts hosting a file it links to.
     * The default file, or the one that matches `format`, `variant`, `res` (resolution), `lod` and `version` (pickFile:
     * the latest version when none is asked); a 404 lists the files.
     *
     * With a path (linkPath): `<name>.<format>` is the file, so a loader finds its extension; any other path is a file next
     * to the default one, since a loader resolves a GLB's or a glTF's relative files against the link, not against where it
     * redirects. Relative URLs have no query, so only the default file's folder is reached this way.
     *
     * Every request runs the Worker (neither the redirect nor a 404 is stored at the edge) and is counted, hits and misses
     * (ASSET_HITS, Workers Analytics Engine: which assets and files are asked for, and the site that asks: linkSite), but
     * the files next to an asset's, which are part of a load already counted; the pick is kept LINK_TTL seconds (a miss
     * LINK_MISS_TTL) in the data centre's cache.
     */
    const assetLink = async(c: Context<CloudEnv>) => {
        const {key, name} = assetParams(c)
        const path = c.req.param('path') ?? ''
        const want: FileWant = {format: c.req.query('format') || '', variant: c.req.query('variant') || '', res: c.req.query('res') || '',
            lod: c.req.query('lod') || '', version: c.req.query('version') || ''}
        if ([want.format, want.variant, want.res, want.version].some(v => v.length > 40) || want.lod && !/^\d{1,2}$/.test(want.lod))
            throw bad('format, variant, res, version: text; lod: a number')
        const cache = (globalThis as any).caches?.default as Cache | undefined
        // a key on this zone's own host (the Cache API keeps only those), never served: the Worker reads it
        const cacheKey = new Request(new URL(`/_asset-links/${encodeURI(key)}?${new URLSearchParams({...want, ...path ? {path} : {}})}`, c.req.url))
        let pick = await cache?.match(cacheKey).then(r => r?.json<LinkPick>()).catch(() => undefined)
        if (!pick) {
            const db = c.env.PRIMARY_DB
            // a pending asset has no link yet: the pick is shared by everyone in the data centre
            const [asset, files] = await db.batch([db.prepare(`SELECT kind, url FROM threepipe_assets WHERE key = ? AND status != '${PENDING}'`).bind(key),
                db.prepare('SELECT format, variant, version, resolution, lod, url, is_default FROM threepipe_asset_files WHERE asset = ? ORDER BY rowid').bind(key)])
            const a = asset.results[0] as {kind: string, url: string} | undefined
            const rows = files.results as unknown as LinkFile[]
            // an asset without files is its url alone
            const list = rows.length || !a ? rows : [{format: urlExtension(a.url), variant: null, version: null, resolution: null, lod: null, url: a.url, is_default: 1}]
            const def = a && (list.find(f => f.is_default && f.url)?.url ?? a.url)
            const asked = a && path ? linkPath(name, path, list) : undefined
            if (a && def && asked && 'sibling' in asked) {
                const url = SIBLING_KINDS.includes(a.kind) ? siblingUrl(def, asked.sibling) : undefined
                if (url) pick = {url, sibling: true}
            } else if (a) {
                // the format of the path, unless the query asks for one
                const wanted = asked && 'format' in asked && !want.format ? {...want, format: asked.format} : want
                const nothingAsked = !wanted.format && !wanted.variant && !wanted.res && !wanted.lod && !wanted.version
                const url = nothingAsked ? def : pickFile(list, wanted)?.url ?? undefined
                if (url) pick = {url}
            }
            pick ??= !a ? {miss: 'asset'} : {miss: 'file', files: list.filter(f => f.url).map(f => ({format: f.format,
                ...f.variant ? {variant: f.variant} : {}, ...f.version ? {version: f.version} : {}, res: f.resolution, lod: f.lod}))}
            // tagged: a catalog write's purge (or POST /api/v1/catalog/purge) drops the pick too
            c.executionCtx.waitUntil(cache?.put(cacheKey, new Response(JSON.stringify(pick), {headers: {'content-type': 'application/json',
                'cache-control': `max-age=${'url' in pick ? LINK_TTL : LINK_MISS_TTL}`, 'cache-tag': CATALOG_TAG}})) ?? Promise.resolve())
        }
        const result = 'url' in pick ? 'ok' : pick.miss === 'asset' ? 'no-asset' : 'no-file'
        if (!('url' in pick && pick.sibling) && !optedOut(c.req.raw.headers)) c.env.ASSET_HITS?.writeDataPoint({indexes: [key.slice(0, 96)],
            blobs: [key, want.format, want.res, want.lod, String((c.req.raw as any).cf?.country ?? ''), want.variant, want.version, result,
                linkSite(c.req.raw.headers), callerOf(c.req.header('user-agent'))], doubles: [1]})
        if ('url' in pick) return c.body(null, 302, {location: pick.url, 'cache-control': `public, max-age=${LINK_TTL}`, 'cloudflare-cdn-cache-control': 'no-store', 'access-control-allow-origin': '*'})
        // a miss is never stored (at the edge it would not be counted): {code, message, data}, the API's error shape
        return c.body(JSON.stringify({code: 404, message: pick.miss === 'asset' ? 'no such asset' : 'no such file', data: pick.miss === 'file' ? {files: pick.files} : {}}), 404,
            {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'cloudflare-cdn-cache-control': 'no-store', 'access-control-allow-origin': '*'})
    }
    app.get('/api/v1/assets/:source/:name', assetLink)
    app.get('/api/v1/assets/:source/:name/:path{.+}', assetLink)

    /**
     * Purges the catalog responses from the edge cache. Writes with the admin token don't purge each request (the
     * importer writes in batches): a script that writes the catalog calls this once at the end.
     * The admin token, or a signed-in staff member or admin. 503 with Retry-After when Cloudflare refused the purge (its rate limit).
     */
    app.post('/api/v1/catalog/purge', async(c) => {
        auditCatalog(c, await requireCatalogWriter(c), 'purge', [])
        const result = await purgeCache(c, [CATALOG_TAG])
        if (result.errors) return c.json({tags: [CATALOG_TAG], ...result}, 503, {'retry-after': '60'})
        // purged: false with no errors: no edge cache here (local dev)
        return c.json({tags: [CATALOG_TAG], ...result})
    })
    app.get('/api/v1/catalog/assets', async c => {
        const status = await statusFilter(c)
        // the signed-in user's own likes (src/likes.ts): a 401 for anyone else
        let likedBy: string | undefined
        if (c.req.query('liked') === '1') { const user = await requireUser(c); assertScope(user); likedBy = user.id }
        const {sql, params, limit, countSql, countParams} = listQuery(k => c.req.query(k), k => c.req.queries(k) ?? [], status, likedBy)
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
        return catalogJson(c, {items, next, ...total ? {total: (total.results[0] as {n: number}).n} : {}}, 200, c.req.query('order') === 'best' ? `${CATALOG_TAG},${RANK_TAG}` : undefined)
    })

    // the front page's large picks: new ones each day (UTC), so the edge keeps them until midnight at most. Not under RANK_TAG: a
    // ranking run in the day would change them for who comes back
    app.get('/api/v1/catalog/featured', async c => {
        const now = Date.now(), db = c.env.PRIMARY_DB, keys = await featuredKeys(db, new Date(now).toISOString().slice(0, 10))
        const {sql, params} = listQuery(() => undefined, k => k === 'key' ? keys : [], 'ok')
        const rows = keys.length ? (await db.prepare(sql).bind(...params).all()).results as Row[] : []
        for (const r of rows) { delete r._o; parseRow(r) }
        const response = catalogJson(c, {items: keys.flatMap(k => rows.find(r => r.key === k) ?? [])})
        if (response.headers.has('cloudflare-cdn-cache-control')) response.headers.set('cloudflare-cdn-cache-control', `max-age=${Math.max(1, Math.ceil((DAY_MS - now % DAY_MS) / 1000))}`)
        return response
    })

    app.get('/api/v1/catalog/assets/:source/:name', async c => {
        const {source, name, key} = assetParams(c)
        const db = c.env.PRIMARY_DB
        const [asset, files, tags, parts, links, usedBy, sourceRow, licenseRow] = await db.batch([
            db.prepare(ASSET_SQL).bind(source, name), db.prepare(FILES_SQL).bind(key), db.prepare(TAGS_SQL).bind(key),
            db.prepare(PARTS_SQL).bind(key), db.prepare(LINKS_SQL).bind(key), db.prepare(USED_BY_SQL).bind(key),
            db.prepare(SOURCE_SQL).bind(source), db.prepare(LICENSE_SQL).bind(key)])
        const row = asset.results[0] as Row | undefined
        if (!row || row.status === PENDING && !await isCatalogWriter(c)) return catalogMissing(c, 'no such asset')
        parseRow(row)
        return catalogJson(c, {...row, source_label: (sourceRow.results[0] as Row | undefined)?.label ?? source, license_info: licenseRow.results[0] ?? null, files: (files.results as Row[]).map(fileRow),
            tags: (tags.results as {tag: string}[]).map(t => t.tag), parts: (parts.results as Row[]).map(partRow), links: {uses: links.results, used_by: usedBy.results}})
    })

    app.get('/api/v1/catalog/assets/:source/:name/files', async c => {
        const {source, name, key} = assetParams(c)
        const db = c.env.PRIMARY_DB
        const [asset, files] = await db.batch([db.prepare('SELECT status FROM threepipe_assets WHERE source = ? AND name = ?').bind(source, name), db.prepare(FILES_SQL).bind(key)])
        const row = asset.results[0] as {status: string} | undefined
        if (!row || row.status === PENDING && !await isCatalogWriter(c)) return catalogMissing(c, 'no such asset')
        return catalogJson(c, {files: (files.results as Row[]).map(fileRow)})
    })

    /** What is inside the assets' files, across assets: e.g. every normal map (kind=texture&role=normal), with its asset */
    app.get('/api/v1/catalog/parts', async c => {
        const status = await statusFilter(c)
        const {sql, params, limit, countSql, countParams} = partsQuery(k => c.req.query(k), k => c.req.queries(k) ?? [], status)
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

    /**
     * The tags in use, with the number of assets that have each: an app or an agent builds its filters from these, and
     * learns the facets (`facets`: each facet's values, null for an open one whose value is any slug, like rig:).
     */
    app.get('/api/v1/catalog/tags', async c => {
        const status = await statusFilter(c)
        const {sql, params} = tagsQuery(k => c.req.query(k), status)
        const rows = (await c.env.PRIMARY_DB.prepare(sql).bind(...params).all()).results as {tag: string, n: number}[]
        return catalogJson(c, {items: rows, facets: FACET_VOCABULARY})
    })

    app.get('/api/v1/catalog/summary', async c => {
        const db = c.env.PRIMARY_DB
        const [named, ...counts] = await db.batch([db.prepare('SELECT source, label, url, note FROM threepipe_asset_sources'), ...SUMMARY_SQL.map(s => db.prepare(s))])
        const [kinds, sources, statuses] = counts
            .map(r => Object.fromEntries((r.results as {k: string, n: number}[]).filter(x => x.n > 0).map(x => [x.k, x.n])))
        const total = Object.values(kinds).reduce((a, b) => a + b, 0)
        const names = new Map((named.results as {source: string, label: string, url: string | null, note: string | null}[]).map(({source, ...x}) => [source, x]))
        const source_info = Object.fromEntries(Object.keys(sources).map(s => [s, names.get(s) ?? {label: s}]))
        return catalogJson(c, {total, kinds, sources, statuses, source_info})
    })

    app.post('/api/v1/catalog/assets', async c => {
        const by = await requireCatalogWriter(c)
        const body = await jsonBody<{assets: unknown[]}>(c)
        if (!Array.isArray(body.assets) || !body.assets.length || body.assets.length > WRITE_MAX) throw bad(`assets: 1 to ${WRITE_MAX}`)
        // the files of the whole write, before any asset is checked (a sequence has up to FRAMES_MAX)
        const fileCount = body.assets.reduce((n: number, a) => n + (isObject(a) && Array.isArray(a.files) ? a.files.length : 0), 0)
        if (fileCount > FILES_PER_WRITE) throw bad(`assets: ${fileCount} files in one write, at most ${FILES_PER_WRITE}: split it into several writes (fewer assets in each; a long sequence in one of its own)`)
        // a generator's files: in a generator folder on the files host (none locally: there the files are on this origin)
        const folders = c.env.FILES_HOST ? GENERATOR_FOLDERS.map(id => `https://${c.env.FILES_HOST}/a/${id}/`) : undefined
        const assets = body.assets.map((a, i) => checkAsset(a, i, folders))
        const keys = assets.map(a => a.key)
        if (new Set(keys).size !== keys.length) throw bad('assets: an asset twice')
        const db = c.env.PRIMARY_DB
        // a link goes to an asset of this request or one already written (one read, of the keys not in this request: their
        // kind and rig: tags, for an animation's preview_on link)
        const targets = [...new Set(assets.flatMap(a => a.links?.map(l => l.asset) ?? []).filter(k => !keys.includes(k)))]
        const rigsOf = (tags: string[]) => tags.filter(t => t.startsWith('rig:'))
        const known = new Map(assets.map(a => [a.key, {kind: a.row.kind as string, rigs: rigsOf(a.tags)}]))
        // one read: the link targets not in this request (kind, rig tags), and the preview_on links already stored from or to an
        // asset of this request (an animation written without `links` keeps its link; a model's rig may change under one)
        const RIGS = (alias: string) => `(SELECT json_group_array(tag) FROM threepipe_asset_tags WHERE asset = ${alias}.key AND tag >= 'rig:' AND tag < 'rig;')`
        const [targetRows, storedRows] = await db.batch([
            db.prepare(`SELECT key, kind, ${RIGS('a')} AS rigs FROM threepipe_assets a WHERE key IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(targets)),
            db.prepare(`SELECT l.from_asset, l.to_asset, f.kind AS from_kind, t.kind AS to_kind, ${RIGS('f')} AS from_rigs, ${RIGS('t')} AS to_rigs FROM threepipe_asset_links l
                    JOIN threepipe_assets f ON f.key = l.from_asset JOIN threepipe_assets t ON t.key = l.to_asset
                    WHERE l.relation = 'preview_on' AND (l.from_asset IN (SELECT value FROM json_each(?1)) OR l.to_asset IN (SELECT value FROM json_each(?1)))`)
                .bind(JSON.stringify(keys)),
        ])
        for (const r of targetRows.results as {key: string, kind: string, rigs: string}[]) known.set(r.key, {kind: r.kind, rigs: JSON.parse(r.rigs || '[]')})
        const missing = targets.filter(k => !known.has(k))
        if (missing.length) throw bad(`links: no asset ${missing.slice(0, 5).join(', ')}${missing.length > 5 ? ` (and ${missing.length - 5} more)` : ''}: write it first, or in the same request`)
        // every preview_on link as it will be after this write: the ones sent, and the stored ones this write keeps (from an
        // asset written without `links`, or not written), each end with its rig tags after the write
        const byKey = new Map(assets.map(a => [a.key, a]))
        const previews: {from: string, to: string, fromKind: string, toKind: string, fromRigs: string[], toRigs: string[]}[] = []
        for (const a of assets) for (const l of a.links ?? []) if (l.relation === 'preview_on') {
            const to = known.get(l.asset)!
            previews.push({from: a.key, to: l.asset, fromKind: a.row.kind as string, toKind: to.kind, fromRigs: rigsOf(a.tags), toRigs: to.rigs})
        }
        for (const r of storedRows.results as {from_asset: string, to_asset: string, from_kind: string, to_kind: string, from_rigs: string, to_rigs: string}[]) {
            const from = byKey.get(r.from_asset), to = byKey.get(r.to_asset)
            if (from?.links) continue // its links are replaced: checked above
            previews.push({from: r.from_asset, to: r.to_asset, fromKind: (from?.row.kind as string) ?? r.from_kind, toKind: (to?.row.kind as string) ?? r.to_kind,
                fromRigs: from ? rigsOf(from.tags) : JSON.parse(r.from_rigs || '[]'), toRigs: to ? rigsOf(to.tags) : JSON.parse(r.to_rigs || '[]')})
        }
        for (const p of previews) {
            // a stored link kept by a write that makes its asset another kind too: preview_on is an animation's
            if (p.fromKind !== 'animation') throw bad(`links: preview_on comes from an animation, ${p.from} would be a ${p.fromKind}: send its links without it`)
            if (p.toKind !== 'model') throw bad(`links: preview_on goes to a model, ${p.to} is a ${p.toKind}`)
            if (!p.fromRigs.some(t => p.toRigs.includes(t))) throw bad(`links: ${p.from} is previewed on ${p.to}, which would have no rig: tag of it (${p.fromRigs.join(', ') || 'none'} / ${p.toRigs.join(', ') || 'none'}): send the link again, or keep the rig tags`)
        }
        // a licence of the table (src/catalogSources.ts) says itself what it allows
        const terms = new Map((await db.prepare('SELECT license, commercial, attribution FROM threepipe_asset_licenses WHERE license IN (SELECT value FROM json_each(?))')
            .bind(JSON.stringify([...new Set(assets.map(a => a.row.license).filter(Boolean))])).all<{license: string, commercial: number | null, attribution: number}>()).results.map(l => [l.license, l]))
        for (const a of assets) { const t = terms.get(a.row.license as string); if (t) { a.row.commercial = t.commercial; a.row.attribution = t.attribution } }
        const statements = writeStatements(db, assets)
        if (statements.length > STATEMENTS_MAX) throw bad(`assets: too many files, tags and links for one request (${statements.length} statements, at most ${STATEMENTS_MAX}): send fewer assets`)
        await db.batch(statements)
        auditCatalog(c, by, 'write', keys)
        return c.json({written: assets.length, files: assets.reduce((n, a) => n + a.files.length, 0), tags: assets.reduce((n, a) => n + a.tags.length, 0),
            parts: assets.reduce((n, a) => n + a.parts.length, 0), links: assets.reduce((n, a) => n + (a.links?.length ?? 0), 0)})
    })

    /**
     * Removes an asset: its row, files, tags and parts, and its links both ways (one D1 batch, a transaction). The admin
     * token, staff or admins (an owner's own assets later); purges nothing, like a write: POST /api/v1/catalog/purge after.
     */
    app.delete('/api/v1/catalog/assets/:source/:name', async c => {
        const by = await requireCatalogWriter(c)
        const {source, name, key} = assetParams(c)
        const db = c.env.PRIMARY_DB
        const [asset, files, tags, parts, links] = await db.batch([
            db.prepare('DELETE FROM threepipe_assets WHERE source = ? AND name = ?').bind(source, name),
            db.prepare('DELETE FROM threepipe_asset_files WHERE asset = ?').bind(key),
            db.prepare('DELETE FROM threepipe_asset_tags WHERE asset = ?').bind(key),
            db.prepare('DELETE FROM threepipe_asset_parts WHERE asset = ?').bind(key),
            db.prepare('DELETE FROM threepipe_asset_links WHERE from_asset = ? OR to_asset = ?').bind(key, key),
            // its votes and use stay: they are history, and count again if it comes back
            db.prepare('DELETE FROM threepipe_asset_scores WHERE asset = ?').bind(key),
        ])
        if (!asset.meta.changes) throw new HTTPException(404, {message: 'no such asset'})
        auditCatalog(c, by, 'delete', [key])
        return c.json({deleted: key, files: files.meta.changes, tags: tags.meta.changes, parts: parts.meta.changes, links: links.meta.changes})
    })
}


/* ---------- writing (the admin token, staff or admins) ---------- */

const WRITE_MAX = 100 // assets in one request
// statements in one D1 batch: D1 counts a batch as one query, but runs it as one call that must end in 30 s (D1 limits);
// 900 statements keep a write well inside that
const STATEMENTS_MAX = 900
const D1_PARAMS = 100 // bound parameters in one statement
const PARTS_MAX = 500 // parts of one asset
const LINKS_MAX = 500 // links from one asset (an asset reads up to 500 each way)
const ASSET_COLUMNS = ['kind', 'source', 'name', 'label', 'tags', 'license', 'authors', 'source_url', 'url', 'thumb_url', 'video_url',
    'size', 'triangles', 'poly', 'metadata', 'key', 'status', 'owner', 'commercial', 'attribution', 'files_main'] as const
const FILE_COLUMNS = ['asset', ...FILE] as const
/**
 * The files of one write at most, checked before the assets are: a file row has FILE_COLUMNS and its id as bound
 * parameters, so an INSERT takes 5 of them (D1_PARAMS 100), and 800 such statements leave 100 of STATEMENTS_MAX for the
 * asset rows, deletes, tags, parts and links: 4,000 files (four sequences of 1,000 frames, or 100 assets of 40 files)
 */
const FILES_PER_WRITE = (STATEMENTS_MAX - 100) * Math.floor(D1_PARAMS / (FILE_COLUMNS.length + 1))

interface FileIn {format: string, is_default: number, [k: string]: unknown}
interface PartIn {kind: string, name: string, [k: string]: unknown}
interface LinkIn {relation: string, asset: string}
interface AssetIn {key: string, id?: string, row: Record<typeof ASSET_COLUMNS[number], unknown>, created?: string, files: FileIn[], tags: string[], parts: PartIn[],
    /** undefined: its links stay as they are; a list: they are replaced */
    links?: LinkIn[]}

const str = (v: unknown, max: number) => typeof v === 'string' && v.length > 0 && v.length <= max
const optStr = (v: unknown, max: number) => v === undefined || v === null || str(v, max)
const optInt = (v: unknown) => v === undefined || v === null || Number.isSafeInteger(v)
const optUrl = (v: unknown) => v === undefined || v === null || httpUrl(v)
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const nul = (v: unknown) => v === undefined ? null : v

/**
 * One asset of a write, checked; `key`, `files_main`, the tags rows and a file's `metadata.view` come from it here. `id` (optional): the id of a new
 * row (a copy of the catalog keeps its ids); a row already there keeps its own. Tags are normalised (normTag) and each
 * kept once; every URL is an absolute http(s) URL; the licence an SPDX expression.
 */
function checkAsset(a: unknown, i: number, generatorFolders?: string[]): AssetIn {
    const at = (msg: string) => bad(`assets[${i}]: ${msg}`)
    if (!isObject(a)) throw at('an object')
    if (!KINDS.includes(a.kind as string)) throw at(`kind: one of ${KINDS.join(', ')}`)
    if (typeof a.source !== 'string' || !SOURCE.test(a.source)) throw at('source: a slug (who made it: threepipe, poly-haven, ...)')
    if ('set_name' in a) throw at('set_name: it is `source` now')
    if (a.id !== undefined && !(typeof a.id === 'string' && /^[A-Za-z0-9_-]{8,40}$/.test(a.id))) throw at('id: an id like the ones this API gives')
    if (typeof a.name !== 'string' || !NAME.test(a.name)) throw at('name: a slug')
    if (!str(a.label, 500)) throw at('label is needed')
    if (!httpUrl(a.url)) throw at('url: an http(s) URL')
    for (const k of ['source_url', 'thumb_url', 'video_url'] as const) if (!optUrl(a[k])) throw at(`${k}: an http(s) URL`)
    if (a.license !== undefined && a.license !== null && !spdxLicense(a.license)) throw at('license: an SPDX expression (CC-BY-4.0, MIT OR Apache-2.0, LicenseRef-...), or null when not known')
    if (!optStr(a.poly, 20)) throw at('poly: text')
    for (const k of ['size', 'triangles'] as const) if (!optInt(a[k])) throw at(`${k}: an integer`)
    const status = a.status ?? 'ok'
    if (!STATUSES.includes(status as string)) throw at(`status: one of ${STATUSES.join(', ')}`)
    if (a.owner !== undefined && a.owner !== null && !(typeof a.owner === 'string' && /^[A-Za-z0-9_-]{8,40}$/.test(a.owner))) throw at('owner: a user id, or null (staff)')
    if (![0, 1, null, undefined].includes(a.commercial as number)) throw at('commercial: 1, 0 or null')
    if (![0, 1].includes(a.attribution as number)) throw at('attribution: 1 or 0')
    const tagsIn = a.tags ?? []
    if (!Array.isArray(tagsIn) || tagsIn.length > 200 || tagsIn.some(t => typeof t !== 'string')) throw at('tags: up to 200 strings')
    // as stored and searched (trimmed, lower case); the same tag twice is kept once
    const tags = [...new Set((tagsIn as string[]).map(normTag))]
    for (const t of tags) { const p = tagProblem(t); if (p) throw at(`tags: ${p}`) }
    const authors = authorsProblem(a.authors)
    if (authors) throw at(authors)
    if (a.metadata !== undefined && a.metadata !== null && !isObject(a.metadata)) throw at('metadata: an object')
    if (isObject(a.metadata) && 'files' in a.metadata) throw at('metadata.files: the files go in `files`')
    const metaUrl = metadataUrlProblem(a.metadata)
    if (metaUrl) throw at(`${metaUrl}: an http(s) URL`)
    if (isObject(a.metadata) && 'preview_model' in a.metadata) throw at('metadata.preview_model: the model is a preview_on link now (links: [{relation: \'preview_on\', asset}])')
    const generator = generatorProblem(isObject(a.metadata) ? a.metadata.generator : undefined, generatorFolders)
    if (generator) throw at(generator)
    const resource = resourceProblem(a.kind, isObject(a.metadata) ? a.metadata.resource : undefined)
    if (resource) throw at(resource)
    if (a.created !== undefined && !(typeof a.created === 'string' && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(a.created))) throw at('created: YYYY-MM-DD HH:MM:SS')
    const filesIn = a.files ?? []
    // an image sequence has a file per frame: up to FRAMES_MAX
    const filesMax = a.kind === 'image' && isObject(a.metadata) && isObject(a.metadata.frames) ? FRAMES_MAX : 100
    if (!Array.isArray(filesIn) || !filesIn.length || filesIn.length > filesMax) throw at(`files: 1 to ${filesMax}${filesMax === 100 ? ` (an image sequence: ${FRAMES_MAX})` : ''}, one of them the default (is_default: true, its url the asset's url)`)
    const checked = filesIn.map((f, j) => checkFile(f, (msg: string) => at(`files[${j}]: ${msg}`)))
    // an image's and a file's formats, a sequence's frames in the order sent (scripts/sample-assets/kind-files.mjs)
    const kindFiles = kindFilesProblem(a.kind, checked, a.metadata)
    if (kindFiles) throw at(kindFiles)
    // the default first, the rest in their order: the files are read back in the order they were written
    const files = [...checked.filter(f => f.is_default), ...checked.filter(f => !f.is_default)]
    const defaults = files.filter(f => f.is_default)
    if (defaults.length !== 1) throw at('files: exactly one default (is_default: true)')
    if (defaults[0].url !== a.url) throw at('files: the default file is the asset\'s url')
    const partsIn = a.parts ?? []
    if (!Array.isArray(partsIn) || partsIn.length > PARTS_MAX) throw at(`parts: up to ${PARTS_MAX}`)
    const parts = partsIn.map((p, j) => checkPart(p, (msg: string) => at(`parts[${j}]: ${msg}`)))
    const key = `${a.source}/${a.name}`
    let links: LinkIn[] | undefined
    if (a.links !== undefined) {
        if (!Array.isArray(a.links) || a.links.length > LINKS_MAX) throw at(`links: up to ${LINKS_MAX} {relation, asset}`)
        links = a.links.map((l, j) => {
            if (!isObject(l) || Object.keys(l).some(k => k !== 'relation' && k !== 'asset')) throw at(`links[${j}]: {relation, asset}`)
            if (!RELATIONS.includes(l.relation as string)) throw at(`links[${j}].relation: one of ${RELATIONS.join(', ')}`)
            const [s, n, ...rest] = typeof l.asset === 'string' ? l.asset.split('/') : []
            if (rest.length || !SOURCE.test(s ?? '') || !NAME.test(n ?? '')) throw at(`links[${j}].asset: a key, <source>/<name>`)
            if (l.asset === key) throw at(`links[${j}]: a link to itself`)
            return {relation: l.relation as string, asset: l.asset as string}
        })
        if (new Set(links.map(l => l.relation + ' ' + l.asset)).size !== links.length) throw at('links: a link twice')
    }
    // an animation plays on a model with its skeleton: its rig: tag, and one preview_on link to the model its preview uses
    // (that model has the same rig: tag, checked with the write) when its links are sent; only an animation has one
    const previewOn = links?.filter(l => l.relation === 'preview_on') ?? []
    if (a.kind === 'animation') {
        if (!tags.some(t => t.startsWith('rig:'))) throw at('tags: an animation has its skeleton\'s rig: tag (rig:<id>, as its models have)')
        if (links && previewOn.length !== 1) throw at('links: an animation has one preview_on link, to the model its preview plays on')
    } else if (previewOn.length) throw at('links: preview_on is an animation\'s link to the model it plays on')
    const json = (v: unknown) => v === undefined || v === null ? null : JSON.stringify(v)
    // a file's metadata.view: how a browser shows it (text, markdown, pdf, video, audio) or download, from its format; a
    // view sent (a copy of the catalog, written before FILE_VIEWS changed) is replaced
    const metadata = a.kind === 'file' ? {...isObject(a.metadata) ? a.metadata : {}, view: fileView(defaults[0].format)} : a.metadata
    const row = {
        kind: a.kind, source: a.source, name: a.name, label: a.label, tags: JSON.stringify(tags), license: nul(a.license), authors: json(a.authors),
        source_url: nul(a.source_url), url: a.url, thumb_url: nul(a.thumb_url), video_url: nul(a.video_url), size: nul(a.size), triangles: nul(a.triangles),
        poly: nul(a.poly), metadata: json(metadata), key, status, owner: nul(a.owner), commercial: nul(a.commercial), attribution: a.attribution,
        files_main: json(filesMain(files)),
    }
    return {key, id: a.id as string | undefined, row, created: a.created as string | undefined, files, tags, parts, links}
}

function checkPart(p: unknown, at: (msg: string) => HTTPException): PartIn {
    if (!isObject(p)) throw at('an object')
    if (!(PART_KINDS as readonly string[]).includes(p.kind as string)) throw at(`kind: one of ${PART_KINDS.join(', ')}`)
    if (!str(p.name, 500)) throw at('name is needed')
    if (!optStr(p.role, 40)) throw at('role: text')
    if (!optUrl(p.thumb_url)) throw at('thumb_url: an http(s) URL')
    for (const k of ['width', 'height'] as const) if (!optInt(p[k])) throw at(`${k}: an integer`)
    if (p.metadata !== undefined && p.metadata !== null && !isObject(p.metadata)) throw at('metadata: an object')
    const metaUrl = metadataUrlProblem(p.metadata)
    if (metaUrl) throw at(`${metaUrl}: an http(s) URL`)
    const extra = Object.keys(p).filter(k => !PART.includes(k) || k === 'asset')
    if (extra.length) throw at(`unknown fields ${extra.join(', ')} (anything else goes in metadata)`)
    return {...p, kind: p.kind as string, name: p.name as string}
}

function checkFile(f: unknown, at: (msg: string) => HTTPException): FileIn {
    if (!isObject(f)) throw at('an object')
    if (typeof f.format !== 'string' || !FORMAT.test(f.format)) throw at('format: the extension of the loader that opens it (glb, hdr, exr, zip, ...), lower case')
    if (f.variant !== undefined && f.variant !== null && !(typeof f.variant === 'string' && VARIANT.test(f.variant))) throw at('variant: a lower-case slug (draco, ktx2, webp, ...)')
    for (const k of ['version', 'resolution', 'load_as', 'maps', 'normal_convention'] as const) if (!optStr(f[k], 40)) throw at(`${k}: text, at most 40 characters`)
    if (!optStr(f.label, 500)) throw at('label: text')
    if (!optUrl(f.url)) throw at('url: an http(s) URL')
    for (const k of ['lod', 'size', 'triangles', 'width', 'height'] as const) if (!optInt(f[k])) throw at(`${k}: an integer`)
    if (f.map_urls !== undefined && f.map_urls !== null && !(isObject(f.map_urls) && Object.values(f.map_urls).every(u => httpUrl(u)))) throw at('map_urls: an object of http(s) URLs')
    if (f.metadata !== undefined && f.metadata !== null && !isObject(f.metadata)) throw at('metadata: an object')
    const metaUrl = metadataUrlProblem(f.metadata)
    if (metaUrl) throw at(`${metaUrl}: an http(s) URL`)
    if (!f.url && !isObject(f.map_urls)) throw at('a url or map_urls')
    const known = new Set([...FILE, 'is_default'])
    const extra = Object.keys(f).filter(k => !known.has(k))
    if (extra.length) throw at(`unknown fields ${extra.join(', ')} (anything else goes in metadata)`)
    if (f.is_default !== undefined && typeof f.is_default !== 'boolean') throw at('is_default: true or false')
    return {...f, format: f.format, is_default: f.is_default ? 1 : 0}
}

/** '1k' → 1024, '1.5k' → 1536, '2048' → 2048; anything else after them */
const pixels = (r: unknown) => {
    const m = /^(\d+(?:\.\d+)?)(k?)$/i.exec(String(r ?? ''))
    return m ? Number(m[1]) * (m[2] ? 1024 : 1) : Infinity
}

/**
 * Every resolution of the default file's format (the same format, variant, version, load_as, maps and lod), smallest
 * first: [{resolution, size, url, format, load_as?}] (format: what an app passes as fileExtension when the url doesn't
 * say). The default file alone when it has no resolution; null without a default file.
 */
export function filesMain(files: FileIn[]) {
    const def = files.find(f => f.is_default)
    if (!def) return null
    const same = (k: string) => (f: FileIn) => (f[k] ?? null) === (def[k] ?? null)
    const group = def.resolution == null ? [def]
        : files.filter(f => f.url && f.resolution != null && ['format', 'variant', 'version', 'load_as', 'maps', 'lod'].every(k => same(k)(f)))
    // one file per resolution, the default first
    const seen = new Set<unknown>()
    return [def, ...group.filter(f => f !== def)].filter(f => !seen.has(f.resolution) && !!seen.add(f.resolution))
        .sort((a, b) => pixels(a.resolution) - pixels(b.resolution))
        .map(f => ({resolution: f.resolution ?? null, size: f.size ?? null, url: f.url, format: f.format, ...f.load_as ? {load_as: f.load_as} : {}}))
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
 * name updated: its id and created stay), then its files, tags and parts replaced, and its outgoing links when sent.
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
        if (a.links) {
            out.push(db.prepare('DELETE FROM threepipe_asset_links WHERE from_asset = ?').bind(a.key))
            out.push(...inserts(db, 'threepipe_asset_links', ['from_asset', 'relation', 'to_asset'], a.links.map(l => [a.key, l.relation, l.asset])))
        }
    }
    return out
}
