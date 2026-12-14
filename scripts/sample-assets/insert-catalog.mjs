// Writes catalog.json (npm run assets:catalog, assets:render, a converted set) to the catalog: each asset's row, files,
// tags and parts (the textures in a model's file) in one D1 batch through POST /api/v1/catalog/assets (catalog-tables.mjs
// toAsset: the files out of metadata.files, the status from our markers, the tags normalised, commercial and attribution
// from the licence), then the links to `threepipe_asset_links`.
// Without --apply it only checks the set and says what it would do: every row as the Worker checks it (the contract of
// 2026-12-14: kinds, statuses, http(s) URLs, SPDX licences, author objects, normalised tags and facets, files a stable
// link can tell apart), the links (relations, both ends known, one preview_on per animation), and that every file is
// there. Upload the files first (README.md, Steps):
//
//   npm run assets:upload -- --out <out> --apply                 a/ folders (checked against their ids) and previews
//   npm run assets:insert -- --out <out> [--api <url>] [--token-file <file>] [--remote] [--apply] [--purge]
//
// The files: in --out (<out>/a/<id>/…, <out>/samples/…, <out>/p/samples/…) by default; --remote checks each URL on the
// web instead (a HEAD): every file of every asset (each of metadata.files and their map_urls), the previews and the
// parts' thumbnails, for a set uploaded from another machine. A link to an asset outside the set is looked up on --api
// with --remote, else it is a problem.
//
// Rerun after a change: a row with the same source and name is updated (its id and created stay), its files, tags and
// parts replaced; links are added (REPLACE). A request that fails writes none of its assets; the links of an asset
// not written are not written, and the run lists what is left to rerun.
// --purge: purges the catalog's cached responses at the edge once at the end (the edge cache's endpoint).
// The admin token: ADMIN_SERVICE_TOKEN from the environment or --token-file (a .prod.vars or .dev.vars). Never printed.
import fs from 'node:fs'
import path from 'node:path'
import {parseArgs} from 'node:util'
import {adminToken, linkProblems, purgeCatalog, toAsset, writeAssets, writeBatches} from './catalog-tables.mjs'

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
    return at && path.join(args.out, at[1], decodeURIComponent(url.slice(at[0].length).split(/[?#]/)[0]))
}

const catalog = JSON.parse(fs.readFileSync(path.join(args.out, 'catalog.json'), 'utf8'))
const problems = []
const assets = []
const urls = [] // [asset, url]: every file, preview and thumbnail of the set
const seen = new Set()
for (const row of catalog.rows) {
    const {id: key, asset, problems: p} = toAsset(row)
    if (seen.has(key)) problems.push(`${key}: twice`)
    seen.add(key)
    if (row.over_limit) problems.push(`${key}: over the upload limit`)
    for (const x of p) problems.push(`${key}: ${x}`)
    assets.push(asset)
    const m = asset.metadata ?? {}
    // a linked row's files are where they are already (not in --out): checked with --remote only
    const files = [asset.url, ...asset.files.flatMap(f => [f.url, ...Object.values(f.map_urls ?? {})])]
    for (const u of files) if (u) urls.push([key, u, !!row.linked])
    for (const u of [asset.thumb_url, asset.video_url, ...['screenshots', 'videos', 'thumbnails'].flatMap(k => Array.isArray(m[k]) ? m[k] : []).map(s => s?.url),
        ...asset.parts.map(x => x.thumb_url)]) if (u) urls.push([key, u, false])
}
// the links: relations, ends in the set (or on the server, with --remote), one preview_on per animation
const outside = new Set()
for (const l of catalog.links) {
    for (const x of linkProblems(l)) problems.push(x)
    for (const k of [l.from_asset, l.to_asset]) if (!seen.has(k)) outside.add(k)
}
for (const a of assets.filter(x => x.kind === 'animation')) {
    const n = catalog.links.filter(l => l.from_asset === `${a.source}/${a.name}` && l.relation === 'preview_on').length
    if (n !== 1) problems.push(`${a.source}/${a.name}: an animation needs one preview_on link (to the model its preview plays on), it has ${n}`)
}
if (outside.size) {
    if (!args.remote) for (const k of outside) problems.push(`a link names ${k}, which is not in this set (--remote looks it up on ${args.api})`)
    else await pool([...outside], 8, async k => {
        const [source, ...name] = k.split('/')
        const res = await fetch(`${args.api}/api/v1/catalog/assets/${encodeURIComponent(source)}/${encodeURIComponent(name.join('/'))}`).catch(e => ({ok: false, status: e?.cause?.code ?? 'network error'}))
        if (!res.ok) problems.push(`a link names ${k}: not in this set, and ${args.api} answers ${res.status}`)
    })
}

// the files: in --out, or (--remote) a HEAD on each URL; a failed request or a 429/5xx is asked again, 404/410 is an answer
async function pool(items, n, fn) {
    const queue = [...items]
    await Promise.all(Array.from({length: n}, async() => { while (queue.length) await fn(queue.shift()) }))
}
const missing = new Map() // url → what it answered
if (args.remote) {
    const check = async url => {
        let answer
        for (let attempt = 0; attempt < 4; attempt++) {
            if (attempt) await new Promise(r => setTimeout(r, 1000 * 2 ** attempt))
            const response = await fetch(url, {method: 'HEAD', redirect: 'follow'}).catch(e => ({ok: false, status: e?.cause?.code ?? 'network error'}))
            if (response.ok) return undefined
            answer = response.status
            if (answer === 404 || answer === 410) break
        }
        return answer
    }
    await pool([...new Set(urls.map(([, u]) => u))], 16, async url => {
        const answer = await check(url)
        if (answer !== undefined) missing.set(url, answer)
    })
    console.log(`checked ${new Set(urls.map(([, u]) => u)).size} URLs on the web, ${missing.size} missing`)
} else {
    let local = 0
    for (const [, url, linked] of urls) {
        const file = !linked && localOf(url)
        if (!file) continue
        local++
        if (!fs.existsSync(file)) missing.set(url, `not in ${args.out}`)
    }
    console.log(`checked ${local} files of ours in ${args.out} (others' URLs: --remote), ${missing.size} missing`)
}
for (const [key, url] of urls) if (missing.has(url)) problems.push(`${key}: ${url} answers ${missing.get(url)}`)

const count = (list, f) => list.reduce((m, x) => { const k = String(f(x)); m[k] = (m[k] ?? 0) + 1; return m }, {})
console.log(`${assets.length} assets (${JSON.stringify(count(assets, a => a.kind))}; status ${JSON.stringify(count(assets, a => a.status))}), ${catalog.links.length} links (${JSON.stringify(count(catalog.links, l => l.relation))})`)
console.log(`no thumbnail: ${assets.filter(a => !a.thumb_url && ['model', 'material', 'environment', 'animation'].includes(a.kind)).map(a => a.name).join(' ') || 'none'}`)
console.log(`no licence: ${assets.filter(a => !a.license).map(a => a.name).join(' ') || 'none'}`)
if (problems.length) {
    console.error(problems.slice(0, 60).join('\n'))
    console.error(`${problems.length} problems, nothing written`)
    process.exit(1)
}

const pick = (row, columns) => Object.fromEntries(columns.map(c => [c, row[c] ?? null]))
const LINKS_PER = Math.floor(D1_MAX_PARAMS / (LINK_COLUMNS.length + 1)) // + the id teenybase adds
const linkRequests = links => Array.from({length: Math.ceil(links.length / LINKS_PER)}, (_, i) => links.slice(i * LINKS_PER, (i + 1) * LINKS_PER).map(l => pick(l, LINK_COLUMNS)))
console.log(`${writeBatches(assets).length} asset requests (${assets.reduce((n, a) => n + a.files.length, 0)} files, ${assets.reduce((n, a) => n + a.tags.length, 0)} tags, ${assets.reduce((n, a) => n + a.parts.length, 0)} parts) and ${linkRequests(catalog.links).length} link requests, one D1 batch each, to ${args.api}`)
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
// the links of assets that were written: an end not written (in this set) leaves the link out, for the rerun
const notWritten = new Set(failed.flatMap(f => f.keys))
const links = catalog.links.filter(l => !notWritten.has(l.from_asset) && !notWritten.has(l.to_asset))
const linkFailures = []
await pool(linkRequests(links), AT_ONCE, async values => {
    const response = await fetch(`${args.api}/api/v1/table/threepipe_asset_links/insert`, {
        method: 'POST',
        headers: {authorization: `Bearer ${token}`, 'content-type': 'application/json'},
        body: JSON.stringify({values, or: 'REPLACE'}),
    }).catch(e => ({ok: false, status: e?.cause?.code ?? 'network error', text: async() => String(e)}))
    if (!response.ok) linkFailures.push({message: `links ${values[0].from_asset} (+${values.length - 1}): ${response.status} ${(await response.text()).slice(0, 300)}`, count: values.length})
})
const linksWritten = links.length - linkFailures.reduce((n, f) => n + f.count, 0)
console.log(`${assets.length - notWritten.size} of ${assets.length} assets and ${linksWritten} of ${catalog.links.length} links written in ${((Date.now() - start) / 1000).toFixed(1)} s`)
if (failed.length || linkFailures.length) {
    for (const f of [...failed, ...linkFailures]) console.error(f.message)
    console.error(`left to write (run again with the same --out; it replaces what is there): ${notWritten.size} assets${notWritten.size ? ` (${[...notWritten].slice(0, 10).join(', ')}${notWritten.size > 10 ? ', …' : ''})` : ''}, ${catalog.links.length - linksWritten} links`)
}
if (args.purge) console.log(await purgeCatalog(args.api, token))
process.exit(failed.length || linkFailures.length ? 1 : 0)
