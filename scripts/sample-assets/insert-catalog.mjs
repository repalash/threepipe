// Writes catalog.json (npm run assets -- catalog, assets -- render, a converted set) to the catalog: each asset's row, files,
// tags, parts (the textures in a model's file) and outgoing links in one D1 batch through POST /api/v1/catalog/assets
// (catalog-tables.mjs toAsset: the files out of metadata.files, the status from our markers, the tags normalised,
// commercial and attribution from the licence; withLinks: its links, the targets written first).
// Without --apply it only checks the set and says what it would do: every row as the Worker checks it (the contract of
// 2026-12-14: kinds, statuses, http(s) URLs, SPDX licences, author objects, normalised tags and facets, files a stable
// link can tell apart), the links (relations, both ends known, one preview_on per animation), and that every file is
// there. Upload the files first (README.md, Steps):
//
//   npm run assets -- upload --out <out> --apply                 a/ folders (checked against their ids) and previews
//   npm run assets -- insert --out <out> [--api <url>] [--token-file <file>] [--remote] [--apply] [--purge]
//
// The files: in --out (<out>/a/<id>/…, <out>/samples/…, <out>/p/samples/…) by default; --remote checks each URL on the
// web instead (a HEAD): every file of every asset (each of metadata.files and their map_urls), the previews and the
// parts' thumbnails, for a set uploaded from another machine. A link to an asset outside the set is looked up on --api
// with --remote, else it is a problem.
//
// Rerun after a change: a row with the same source and name is updated (its id and created stay), its files, tags, parts
// and outgoing links replaced. A request that fails writes none of its assets and links (one D1 batch), a link to an
// asset that isn't written fails its request, and the run lists what is left to rerun.
// A link row's page (kind link: a store, a forum, a vendor's site) that answers 401, 403 or 429 to the HEAD (a bot wall) is
// counted as there: people open it, no app loads it; files and previews are never let off.
// --host-limit N (with --remote): at most N requests at once to one host, for a host that limits scripts (Hugging Face).
// --purge: purges the catalog's cached responses at the edge once at the end (the edge cache's endpoint).
// The admin token: ADMIN_SERVICE_TOKEN from the environment or --token-file (a .prod.vars or .dev.vars). Never printed.
import fs from 'node:fs'
import path from 'node:path'
import {parseArgs} from 'node:util'
import {adminToken, linkProblems, purgeCatalog, toAsset, withLinks, writeAssets, writeBatches} from './catalog-tables.mjs'

const {values: args} = parseArgs({options: {
    out: {type: 'string', default: 'tmp/models'},
    api: {type: 'string', default: 'https://cloud.threepipe.org'},
    'token-file': {type: 'string'},
    apply: {type: 'boolean', default: false},
    remote: {type: 'boolean', default: false},
    // --remote: at most this many HEADs at once to one host (a host that limits scripts: Hugging Face answers a burst with 429)
    'host-limit': {type: 'string'},
    purge: {type: 'boolean', default: false},
}})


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
const pages = new Set() // the link rows' pages (their url and default file)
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
    // a link's page (a store, a forum, a vendor's site) is opened by people, not loaded by an app: one that refuses scripts
    // (401, 403, 429: a bot wall) is there; only a page that is gone (404, 410) or doesn't answer is a problem
    if (asset.kind === 'link') pages.add(asset.url)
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
    // one host's requests at most --host-limit at a time (the others go on meanwhile)
    const limit = args['host-limit'] ? parseInt(args['host-limit']) : Infinity, busy = new Map()
    const slot = async host => { while ((busy.get(host) ?? 0) >= limit) await new Promise(r => setTimeout(r, 50)); busy.set(host, (busy.get(host) ?? 0) + 1) }
    const check = async url => {
        const host = new URL(url).hostname
        await slot(host)
        try { return await checkOnce(url) } finally { busy.set(host, busy.get(host) - 1) }
    }
    const checkOnce = async url => {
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
    // no HTTP answer at all (a connect timeout: a burst of requests from one machine can get them): asked again at the
    // end, a few at a time, before it counts as missing
    const unanswered = [...missing].filter(([, answer]) => typeof answer !== 'number').map(([url]) => url)
    if (unanswered.length) {
        console.log(`${unanswered.length} URLs gave no answer; asking them again, 4 at a time`)
        await pool(unanswered, 4, async url => {
            const answer = await check(url)
            if (answer === undefined) missing.delete(url)
            else missing.set(url, answer)
        })
    }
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
const REFUSED = new Set([401, 403, 429])
const refused = [...missing].filter(([url, answer]) => pages.has(url) && REFUSED.has(answer))
for (const [url] of refused) missing.delete(url)
if (refused.length) console.log(`${refused.length} link pages refuse scripts (${[...new Set(refused.map(([u]) => new URL(u).hostname))].join(', ')}): there for people, not counted as missing`)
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

const written = withLinks(assets, catalog.links)
console.log(`${writeBatches(written).length} requests (${assets.reduce((n, a) => n + a.files.length, 0)} files, ${assets.reduce((n, a) => n + a.tags.length, 0)} tags, ${assets.reduce((n, a) => n + a.parts.length, 0)} parts, ${catalog.links.length} links), one D1 batch each, to ${args.api}`)
if (!args.apply) {
    console.log('checked; nothing written (--apply writes)')
    process.exit(0)
}

const token = adminToken(args['token-file'], {staff: true})
if (!token) {
    console.error('no token: ADMIN_SERVICE_TOKEN (environment or --token-file), or a staff key TP_CLOUD_KEY (environment or ~/.config/threepipe-cloud/.env)')
    process.exit(1)
}

const start = Date.now()
// in order: a request's links go to assets of earlier requests (or its own); one at a time, so the order holds
const failed = await writeAssets(args.api, token, written, {atOnce: 1})
const notWritten = new Set(failed.flatMap(f => f.keys))
const linksLeft = catalog.links.filter(l => notWritten.has(l.from_asset)).length
console.log(`${assets.length - notWritten.size} of ${assets.length} assets and ${catalog.links.length - linksLeft} of ${catalog.links.length} links written in ${((Date.now() - start) / 1000).toFixed(1)} s`)
if (failed.length) {
    for (const f of failed) console.error(f.message)
    console.error(`left to write (run again with the same --out; it replaces what is there): ${notWritten.size} assets (${[...notWritten].slice(0, 10).join(', ')}${notWritten.size > 10 ? ', …' : ''}) and their ${linksLeft} links`)
}
if (args.purge) console.log(await purgeCatalog(args.api, token))
process.exit(failed.length ? 1 : 0)
