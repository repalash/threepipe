// Writes catalog.json (npm run assets:catalog, assets:render) to the catalog: each asset's row, files, tags and parts (the
// textures in a model's file) in one D1 batch through POST /api/v1/catalog/assets (catalog-tables.mjs: the files out of
// metadata.files, the status out of the tags, commercial and attribution from the licence), and the links to
// `threepipe_asset_links`.
// Without --apply it only checks the catalog and says what it would do. Upload the files first:
//
//   npm run cloud:upload -- <out>/samples samples/           models, write-once
//   npm run cloud:upload -- <out>/p/samples p/samples/       thumbnails, videos, screenshots, can be redone
//   <out>/a/<id>/                                            a/ folders of the files host (rocketbox/upload-rocketbox.mjs)
//   npm run assets:insert -- --out <out> [--api <url>] [--token-file <file>] [--remote] [--apply] [--purge]
//
// --remote checks that each file answers on its URL (after the upload) instead of in --out, for a catalog.json whose
// files were made or uploaded on another machine (the previews rendered on the Mac).
//
// Rerun after a change: a row with the same source and name is updated (its id and created stay), its files and tags replaced.
// --purge: purges the catalog's cached responses at the edge once at the end (the edge cache's endpoint).
// The admin token: ADMIN_SERVICE_TOKEN from the environment or --token-file (a .prod.vars or .dev.vars). Never printed.
import fs from 'node:fs'
import path from 'node:path'
import {parseArgs} from 'node:util'
import {adminToken, CATALOG_KINDS, purgeCatalog, toAsset, writeAssets, writeBatches} from './catalog-tables.mjs'

const {values: args} = parseArgs({options: {
    out: {type: 'string', default: 'tmp/models'},
    api: {type: 'string', default: 'https://cloud.threepipe.org'},
    'token-file': {type: 'string'},
    apply: {type: 'boolean', default: false},
    remote: {type: 'boolean', default: false},
    purge: {type: 'boolean', default: false},
}})

const LINK_COLUMNS = ['from_asset', 'relation', 'to_asset']
const D1_MAX_PARAMS = 100 // bound parameters in one statement (Cloudflare's limit), one per column of each row
const AT_ONCE = 4

// our URLs and where the file is in --out
const LOCAL = [['https://samples.threepipe.org/', 'samples/'], ['https://files.threepipe.org/p/samples/', 'p/samples/'], ['https://files.threepipe.org/a/', 'a/']]
const localOf = url => {
    const at = LOCAL.find(([prefix]) => url.startsWith(prefix))
    return at && path.join(args.out, at[1], decodeURIComponent(url.slice(at[0].length)))
}

const catalog = JSON.parse(fs.readFileSync(path.join(args.out, 'catalog.json'), 'utf8'))
const problems = []
const remoteChecks = [] // [asset, url] for --remote
const seen = new Set()
for (const row of catalog.rows) {
    const asset = `${row.source}/${row.name}`
    if (seen.has(asset)) problems.push(`${asset}: twice`)
    seen.add(asset)
    if (row.over_limit) problems.push(`${asset}: over the upload limit`)
    if (!/^[A-Za-z0-9._-]+$/.test(row.name)) problems.push(`${asset}: the name is not a slug`)
    // json columns: JSON text, tags and authors an array, metadata an object
    for (const [column, shape] of [['tags', 'array'], ['authors', 'array'], ['metadata', 'object']]) {
        if (row[column] === null || row[column] === undefined) continue
        let value
        try { value = JSON.parse(row[column]) } catch { problems.push(`${asset}: ${column} is not JSON`); continue }
        if (shape === 'array' ? !Array.isArray(value) : typeof value !== 'object' || Array.isArray(value) || !value) problems.push(`${asset}: ${column} is not a JSON ${shape}`)
        // authors: {name, role, kind} objects (authors.mjs); plain names from catalogs built before 2026-12-05 pass too
        else if (column === 'authors') for (const a of value) {
            if (typeof a === 'string') continue
            if (!a?.name) problems.push(`${asset}: an author without a name`)
            else if (!['author', 'co-author', 'original', 'tool'].includes(a.role) || !['person', 'organisation', 'ai'].includes(a.kind)) problems.push(`${asset}: author ${a.name}: role ${a.role}, kind ${a.kind}`)
        }
    }
    if (!CATALOG_KINDS.includes(row.kind)) problems.push(`${asset}: kind ${row.kind} (one of ${CATALOG_KINDS.join(', ')})`)
    // a model already in the bucket is not in --out; its parts' thumbnails are
    const urls = [row.linked ? undefined : row.url, row.thumb_url, row.video_url, ...['screenshots', 'videos', 'thumbnails'].flatMap(k => JSON.parse(row.metadata ?? '{}')[k] ?? []).map(s => s.url),
        ...(row.parts ?? []).map(p => p.thumb_url)].filter(Boolean)
    for (const url of urls) {
        if (args.remote) {
            if (localOf(url)) remoteChecks.push([asset, url])
            continue
        }
        const file = localOf(url)
        if (file && !fs.existsSync(file)) problems.push(`${asset}: no file for ${url}`)
    }
}
for (const link of catalog.links) {
    for (const asset of [link.from_asset, link.to_asset]) if (!seen.has(asset)) problems.push(`link to an unknown asset: ${asset}`)
}
// --remote: each of our files answers on its URL (a HEAD; the CDN gives the size without the body)
if (remoteChecks.length) {
    const queue = [...new Set(remoteChecks.map(([, u]) => u))]
    const missing = new Map() // url → what it answered
    // a failed request or a 429/5xx under load is asked again (with a pause); 404 and 410 mean the file is not there
    const check = async url => {
        let answer
        for (let attempt = 0; attempt < 4; attempt++) {
            if (attempt) await new Promise(r => setTimeout(r, 1000 * 2 ** attempt))
            const response = await fetch(url, {method: 'HEAD'}).catch(e => ({ok: false, status: e?.cause?.code ?? 'network error'}))
            if (response.ok) return undefined
            answer = response.status
            if (answer === 404 || answer === 410) break
        }
        return answer
    }
    await Promise.all(Array.from({length: 16}, async() => {
        while (queue.length) {
            const url = queue.shift()
            const answer = await check(url)
            if (answer !== undefined) missing.set(url, answer)
        }
    }))
    for (const [asset, url] of remoteChecks) if (missing.has(url)) problems.push(`${asset}: ${url} answers ${missing.get(url)}`)
    console.log(`checked ${new Set(remoteChecks.map(([, u]) => u)).size} URLs on the CDN, ${missing.size} missing`)
}
const models = catalog.rows.filter(r => r.kind === 'model')
console.log(`${catalog.rows.length} assets (${models.length} models, ${catalog.rows.length - models.length} others), ${catalog.links.length} links`)
console.log(`no thumbnail: ${models.filter(r => !r.thumb_url).map(r => r.name).join(' ') || 'none'}`)
console.log(`no license: ${models.filter(r => !r.license).map(r => r.name).join(' ') || 'none'}`)
if (problems.length) {
    console.error(problems.slice(0, 40).join('\n'))
    console.error(`${problems.length} problems, nothing written`)
    process.exit(1)
}

// the assets as they are written (catalog-tables.mjs); a row that doesn't convert stops the run
const assets = []
for (const row of catalog.rows) {
    const {id, asset, problems: p} = toAsset(row)
    if (p.length) problems.push(`${id}: ${p.join('; ')}`)
    assets.push(asset)
}
if (problems.length) {
    console.error(problems.slice(0, 40).join('\n'))
    console.error(`${problems.length} problems, nothing written`)
    process.exit(1)
}
const pick = (row, columns) => Object.fromEntries(columns.map(c => [c, row[c] ?? null]))
const LINKS_PER = Math.floor(D1_MAX_PARAMS / (LINK_COLUMNS.length + 1)) // + the id teenybase adds
const linkBatches = Array.from({length: Math.ceil(catalog.links.length / LINKS_PER)}, (_, i) => catalog.links.slice(i * LINKS_PER, (i + 1) * LINKS_PER).map(l => pick(l, LINK_COLUMNS)))
const status = assets.reduce((m, a) => (m[a.status] = (m[a.status] ?? 0) + 1, m), {})
console.log(`${writeBatches(assets).length} asset requests (${assets.reduce((n, a) => n + a.files.length, 0)} files, ${assets.reduce((n, a) => n + a.tags.length, 0)} tags, ${assets.reduce((n, a) => n + a.parts.length, 0)} parts; status ${JSON.stringify(status)}) and ${linkBatches.length} link requests, one D1 batch each, to ${args.api}`)
if (!args.apply) {
    console.log('checked; nothing written (--apply writes)')
    process.exit(0)
}

const token = adminToken(args['token-file'])
if (!token) {
    console.error('no ADMIN_SERVICE_TOKEN: set it in the environment or give --token-file')
    process.exit(1)
}

const start = Date.now()
const failed = await writeAssets(args.api, token, assets, {atOnce: AT_ONCE})
const queue = [...linkBatches]
await Promise.all(Array.from({length: AT_ONCE}, async() => {
    while (queue.length) {
        const values = queue.shift()
        const response = await fetch(`${args.api}/api/v1/table/threepipe_asset_links/insert`, {
            method: 'POST',
            headers: {authorization: `Bearer ${token}`, 'content-type': 'application/json'},
            body: JSON.stringify({values, or: 'REPLACE'}),
        })
        if (!response.ok) failed.push(`links, ${values[0].from_asset}: ${response.status} ${(await response.text()).slice(0, 300)}`)
    }
}))
if (failed.length) console.error(failed.join('\n'))
console.log(`${assets.length} assets and ${catalog.links.length} links written in ${((Date.now() - start) / 1000).toFixed(1)} s${failed.length ? `; ${failed.length} requests failed` : ''}`)
if (args.purge) console.log(await purgeCatalog(args.api, token))
process.exit(failed.length ? 1 : 0)
