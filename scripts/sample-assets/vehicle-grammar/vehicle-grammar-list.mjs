// Palash's managed vehicle grammar (made with Codex; https://files.threepipe.org/p/model-grammars/managed-vehicle-grammar/,
// its inventory.json: 3,174 paths of 28 releases) as lists/vehicle-grammar.json, every file linked where it is:
//
//   - models: one row per vehicle, its levels of detail and variants its files, its releases' versions files too (the
//     files table's `version`, the release; the latest the default): the recovered 023 fixtures and the 024 demo
//     (<vehicle>-authored|traffic|distance), the standard set (NN-<vehicle>-road|traffic), the releases' vehicle-N and
//     preset-<name>, Arc's City and GT (-100|-50|-2, -Draft, -Studio, -seedN), Overland and Utility. The textures the
//     inventory extracted from the GLBs are those rows' parts (read from the GLB), their URLs in metadata.
//   - images and files: one row per path in a release (`releases/<r>/<path>`), each release's copy a version of it.
//   - pages: each release's page (index.html) and demo (demo/index.html), the downloads page (index.html), the editor
//     and the other entry points of 023 (studio, city, mounts, lot), the release pages at the top; each uses the rows of
//     its release (the downloads page the release bundles).
//   - not rows: the ZIP blocks and their tables, the `.sha256` lists and the snapshots assembled in the browser (pieces
//     of a ZIP: in the downloads page's metadata), the aliases (the same bytes at another path: in the row's metadata).
// The same bytes as a catalog row (sha256) are that row: a `uses` link from the pages.
//
// MIT; repalash the author, Codex (OpenAI) the tool; license_check unchecked with OpenAI's terms as evidence. The grammar
// builds vehicles at runtime (the editor's ?vehicle=&level=): a future generator row (TODO-generator.md, metadata.generator_todo).
//
//   npm run assets -- vehicle-grammar [--from <inventory.json>] [--cards <catalog cards.json>]
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {parseArgs} from 'node:util'

const here = import.meta.dirname
const LISTS = path.join(here, '../lists')
const ROOT = 'https://files.threepipe.org/p/model-grammars/managed-vehicle-grammar/'
const {values: args} = parseArgs({options: {
    from: {type: 'string', default: ROOT + 'inventory.json'},
    cards: {type: 'string'},
    cache: {type: 'string', default: '/tmp/batches/vehicle-grammar/cache'},
}})
const UA = {'user-agent': 'threepipe-asset-catalog (https://threepipe.org)'}
const inv = /^https?:/.test(args.from) ? await (await fetch(args.from, {headers: UA})).json() : JSON.parse(fs.readFileSync(args.from, 'utf8'))
fs.mkdirSync(args.cache, {recursive: true})

const AUTHORS = [{name: 'repalash', role: 'author', kind: 'person', url: 'https://github.com/repalash'},
    {name: 'Codex (OpenAI)', role: 'tool', kind: 'ai', url: 'https://openai.com/codex'}]
const LICENSE_CHECK = {state: 'unchecked', candidates: ['MIT'], evidence: [
    {url: 'https://openai.com/policies/row-terms-of-use/', says: 'OpenAI Terms of Use, Ownership of content: "As between you and OpenAI, and to the extent permitted by applicable law, you (a) retain your ownership rights in Input and (b) own the Output."'},
], note: 'made with Codex in Palash\'s work: MIT, the owner\'s decision (2026-12-25); the tool\'s terms are the evidence. Third-party code in the release sources keeps its own licence (the LICENSE-* files)'}
const slug = s => String(s).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/-{2,}/g, '-').replace(/^[-.]+|[-.]+$/g, '')
const token = s => slug(s).replace(/_/g, '-').replace(/[^a-z0-9.+-]/g, '-').slice(0, 40).replace(/[-.]+$/, '')
const verOrder = (a, b) => a.localeCompare(b, 'en', {numeric: true})

// ---- what isn't a row ----
const PIECES = new Set(['binary ZIP component', 'sha256'])
const isPiece = a => PIECES.has(a.type) || a.purpose === 'Exact historical ZIP assembled in browser' || a.purpose === 'Browser ZIP reconstruction table'
const isTexture = a => a.path.startsWith('textures/')
const pieces = inv.artifacts.filter(isPiece)
const aliases = inv.artifacts.filter(a => a.aliasOf)

// ---- the catalog's rows with these bytes (by size, then hashed) ----
const cards = args.cards ? JSON.parse(fs.readFileSync(args.cards, 'utf8')) : []
const bySize = new Set(inv.artifacts.map(a => a.bytes))
const catalogSha = new Map()
for (const c of cards.filter(c => bySize.has(c.size) && c.url)) {
    const file = path.join(args.cache, 'card-' + crypto.createHash('sha256').update(c.url).digest('hex').slice(0, 16))
    if (!fs.existsSync(file)) {
        const r = await fetch(c.url, {headers: UA}).catch(() => undefined)
        fs.writeFileSync(file, r?.ok ? crypto.createHash('sha256').update(Buffer.from(await r.arrayBuffer())).digest('hex') : '')
    }
    const sha = fs.readFileSync(file, 'utf8')
    if (sha && inv.artifacts.some(a => a.sha256 === sha)) catalogSha.set(sha, c.key) // only a catalog row with an inventory file's bytes
}

// ---- models: one row per vehicle ----
/** a GLB's group, level of detail and variant, by its path */
function glbOf(a) {
    const p = a.path, stem = path.basename(p, '.glb')
    let m
    if ((m = /^(recovered\/vehicles-023\/fixtures|releases\/vehicles-024\/source\/demo)\//.exec(p)) && (m = /^(.*)-(authored|traffic|distance)$/.exec(stem)))
        return {group: m[1], label: m[1], set: 'fixture', lod: {authored: 0, traffic: 1, distance: 2}[m[2]]}
    if (/^recovered\/vehicles-023\/standard\//.test(p) && (m = /^\d+-(.*)-(road|traffic)$/.exec(stem)))
        return {group: `standard-${m[1]}`, label: `${m[1]} (standard set)`, set: 'standard', lod: m[2] === 'road' ? 0 : 1}
    if ((m = /^(City|GT|Overland)-(100|50|2)$/.exec(stem))) return {group: `${m[1]}`, label: m[1], set: 'level', lod: {100: 0, 50: 1, 2: 2}[m[2]]}
    if ((m = /^(City|GT)-100-(Draft|Studio)$/.exec(stem))) return {group: m[1], label: m[1], set: 'level', lod: 0, variant: m[2].toLowerCase()}
    if ((m = /^(City|GT)-seed(\d+)$/.exec(stem))) return {group: m[1], label: m[1], set: 'level', lod: 0, variant: `seed-${m[2]}`}
    if ((m = /^(Utility)(-low)?$/.exec(stem))) return {group: m[1], label: m[1], set: 'level', lod: m[2] ? 1 : 0}
    return {group: stem, label: stem, set: 'release', lod: 0} // vehicle-N, preset-<name>, custom, bike-browser, semi-browser
}
// the textures extracted from each GLB (inventory.embeddedTextures: texture path → ['<glb path>#images/<i>'])
const texturesOf = new Map()
for (const [tex, uses] of Object.entries(inv.embeddedTextures ?? {})) for (const u of uses) {
    const [glb, slot] = u.split('#')
    const t = inv.artifacts.find(a => a.path === tex)
    if (!texturesOf.has(glb)) texturesOf.set(glb, [])
    texturesOf.get(glb).push({slot, url: t?.url ?? ROOT + tex, sha256: t?.sha256})
}

const rows = [] // {entry, releases: Set}
const rowOfSha = new Map() // sha256 → key (the first file with those bytes)
const keyOfPath = new Map()
const names = new Set()
const nameFor = base => { let n = `vehicle-grammar-${slug(base)}`.slice(0, 150); for (let i = 2; names.has(n); i++) n = `vehicle-grammar-${slug(base)}-${i}`; names.add(n); return n }
const sameAs = new Map() // key → catalog keys its bytes are (uses)

const canonical = inv.artifacts.filter(a => !a.aliasOf && !isPiece(a) && !isTexture(a))
const glbs = canonical.filter(a => a.type === 'glb')
const groups = new Map()
for (const a of glbs) {
    const g = glbOf(a)
    const k = `${g.set}|${g.group}`
    if (!groups.has(k)) groups.set(k, {...g, files: []})
    groups.get(k).files.push({a, ...g})
}
for (const [, g] of [...groups].sort((x, y) => verOrder(x[0], y[0]))) {
    // the latest release first; in it level 0, no variant: the default
    const files = g.files.sort((x, y) => verOrder(y.a.release, x.a.release) || x.lod - y.lod || (x.variant ? 1 : 0) - (y.variant ? 1 : 0))
    const seen = new Set(), kept = []
    for (const f of files) {
        if (seen.has(f.a.sha256)) continue // the same bytes in two releases: one file
        seen.add(f.a.sha256)
        if (catalogSha.has(f.a.sha256)) continue
        kept.push(f)
    }
    if (!kept.length) continue
    const name = nameFor(g.set === 'fixture' || g.set === 'release' ? g.group : g.group.startsWith('standard-') ? g.group : `${g.set === 'level' ? (['City', 'GT'].includes(g.group) ? 'arc-' : g.group === 'Overland' ? '' : 'overland-') : ''}${g.group}`)
    const key = `threepipe/${name}`
    const [main, ...rest] = kept
    for (const f of kept) { rowOfSha.set(f.a.sha256, key); keyOfPath.set(f.a.path, key) }
    const textures = kept.flatMap(f => (texturesOf.get(f.a.path) ?? []).map(t => ({glb: f.a.path, ...t})))
    rows.push({releases: new Set(kept.map(f => f.a.release)), entry: {
        source: 'threepipe', name, label: `Vehicle grammar: ${g.label}`, kind: 'model', url: main.a.url, link: true, license: 'MIT', authors: AUTHORS,
        source_url: ROOT, tags: ['vehicle-grammar', 'vehicle', 'procedural', g.set, ...g.set === 'fixture' || g.set === 'level' ? ['lods'] : []],
        default_file: {version: main.a.release, lod: main.lod, ...main.variant ? {variant: main.variant} : {}},
        alt_files: rest.map(f => ({format: 'glb', ...f.variant ? {variant: f.variant} : {}, version: f.a.release, lod: f.lod, url: f.a.url, size: f.a.bytes,
            label: `${f.a.release}: ${path.basename(f.a.path)}`})),
        metadata: {license_check: LICENSE_CHECK, vehicle_grammar: {set: g.set, version: main.a.release, lod: main.lod, ...main.variant ? {variant: main.variant} : {},
            files: kept.map(f => ({path: f.a.path, release: f.a.release, lod: f.lod, variant: f.variant, sha256: f.a.sha256, purpose: f.a.purpose})),
            ...textures.length ? {embedded_textures: textures} : {}}},
    }})
}

// ---- images and files: one row per path in a release ----
const relPath = p => p.replace(/^releases\/[^/]+\//, '')
// the pages: each release's entry and demo (inventory.releases), the downloads page, and 023's other entry points
const PAGE_URLS = new Map([[ROOT + 'index.html', {kind: 'downloads'}]])
for (const r of inv.releases) {
    PAGE_URLS.set(r.entry, {kind: 'release', release: r.version})
    if (r.demo !== r.entry) PAGE_URLS.set(r.demo, {kind: 'demo', release: r.version})
}
for (const [k, url] of Object.entries(inv.entryPoints)) if (/\.html(\?|#|$)/.test(url)) {
    const u = url.split(/[?#]/)[0]
    if (!PAGE_URLS.has(u)) PAGE_URLS.set(u, {kind: k, release: /releases\/([^/]+)\//.exec(u)?.[1]})
}
const PAGE_ENTRY = a => PAGE_URLS.has(a.url)
const IMAGE = /\.(png|jpe?g|webp|gif|avif)$/i
const others = canonical.filter(a => a.type !== 'glb' && !PAGE_ENTRY(a))
const byRel = new Map()
for (const a of others) {
    const k = a.path.startsWith('releases/') ? `r|${relPath(a.path)}` : `p|${a.path}`
    if (!byRel.has(k)) byRel.set(k, [])
    byRel.get(k).push(a)
}
for (const [k, list] of [...byRel].sort((x, y) => verOrder(x[0], y[0]))) {
    const files = list.sort((x, y) => verOrder(y.release, x.release))
    const seen = new Set(), kept = []
    for (const a of files) {
        if (seen.has(a.sha256) || rowOfSha.has(a.sha256)) { if (rowOfSha.has(a.sha256)) keyOfPath.set(a.path, rowOfSha.get(a.sha256)); continue }
        seen.add(a.sha256)
        if (catalogSha.has(a.sha256)) { keyOfPath.set(a.path, catalogSha.get(a.sha256)); continue }
        kept.push(a)
    }
    if (!kept.length) continue
    const rel = k.slice(2)
    const image = IMAGE.test(rel)
    const ext = (/\.([A-Za-z0-9]{1,16})$/.exec(rel)?.[1] ?? (list[0].type === 'text' ? 'txt' : list[0].type)).toLowerCase()
    const name = nameFor(rel.replace(/\.[^./]+$/, '') + (image ? '' : `.${ext}`))
    const key = `threepipe/${name}`
    for (const a of kept) { rowOfSha.set(a.sha256, key); keyOfPath.set(a.path, key) }
    const [main, ...rest] = kept
    const entry = {source: 'threepipe', name, label: `Vehicle grammar: ${rel}`, kind: image ? 'image' : 'file', url: main.url, link: true, license: 'MIT', authors: AUTHORS,
        source_url: ROOT, tags: ['vehicle-grammar', image ? 'image' : ext], default_file: {version: main.release},
        alt_files: rest.map(a => ({format: ext === 'jpeg' ? 'jpg' : ext, version: a.release, url: a.url, size: a.bytes, label: `${a.release}: ${a.path}`})),
        metadata: {license_check: LICENSE_CHECK, vehicle_grammar: {path: rel, version: main.release, purpose: main.purpose,
            files: kept.map(a => ({path: a.path, release: a.release, sha256: a.sha256}))}}}
    // a file the build doesn't read (code, data, zips): not fetched, its size the inventory's
    if (!image) Object.assign(entry, {fetch: false, format: ext, size: main.bytes})
    rows.push({releases: new Set(kept.map(a => a.release)), entry})
}
// aliases: the same bytes at another path, in the row of their bytes
for (const a of aliases) {
    const key = rowOfSha.get(a.sha256) ?? keyOfPath.get(a.aliasOf)
    const row = rows.find(r => `threepipe/${r.entry.name}` === key)
    if (row) (row.entry.metadata.vehicle_grammar.also_at ??= []).push(a.path)
    keyOfPath.set(a.path, key)
}

// ---- pages ----
const RELEASE = Object.fromEntries(inv.releases.map(r => [r.version, r]))
const pages = []
for (const [pageUrl, info] of PAGE_URLS) {
    const a = canonical.find(x => x.url === pageUrl) ?? inv.artifacts.find(x => x.url === pageUrl)
    if (!a) throw new Error(`no artifact for the page ${pageUrl}`)
    const rel = info.release ?? a.release
    const kind = info.kind === 'editor' || (info.kind === 'demo' && rel === 'vehicles-023') ? 'studio' : info.kind
    const label = kind === 'downloads' ? inv.title : kind === 'release' ? `Vehicle grammar ${rel}: ${RELEASE[rel]?.purpose ?? 'release'}` : kind === 'demo' ? `Vehicle grammar ${rel}: demo (${path.basename(a.path)})` :
        kind === 'studio' ? `Vehicle grammar ${rel}: the editor` : `Vehicle grammar ${rel}: ${kind} (${path.basename(a.path)})`
    const name = nameFor(kind === 'downloads' ? 'downloads' : `${rel}-${kind}`)
    // the editor opens a vehicle at a level (the entry point's query)
    const url = kind === 'studio' ? inv.entryPoints.editor : a.url
    const uses = kind === 'downloads'
        ? rows.filter(r => r.entry.kind === 'file' && /\.zip$/.test(r.entry.url) && !r.entry.url.includes('/releases/')).map(r => `threepipe/${r.entry.name}`)
        : rows.filter(r => r.releases.has(rel) && (kind === 'release' || r.entry.kind === 'model')).map(r => `threepipe/${r.entry.name}`)
    const same = [...new Set(inv.artifacts.filter(x => x.release === rel && catalogSha.has(x.sha256)).map(x => catalogSha.get(x.sha256)))]
    const all = [...new Set([...uses, ...kind === 'downloads' ? [] : same])].sort()
    if (all.length > 500) throw new Error(`${name}: ${all.length} uses links, the Worker takes up to 500`)
    const meta = {license_check: LICENSE_CHECK, vehicle_grammar: {path: a.path, release: rel, purpose: a.purpose, sha256: a.sha256, ...a.aliasOf ? {alias_of: a.aliasOf} : {}}}
    if (kind === 'downloads') Object.assign(meta.vehicle_grammar, {
        summary: inv.summary, notes: inv.notes, entry_points: inv.entryPoints, releases: inv.releases.map(r => ({version: r.version, purpose: r.purpose})),
        // the pieces of the ZIPs the page assembles (not rows): blocks, their tables, the snapshots, the hash lists
        zip_pieces: pieces.map(p => ({path: p.path, type: p.type, purpose: p.purpose, bytes: p.bytes, sha256: p.sha256}))})
    if (kind === 'studio') meta.generator_todo = 'The vehicle grammar builds each vehicle at runtime (the editor: ?vehicle=<id>&level=<0-100>): a future generator row (RuntimeGeneratorPlugin module) once its build is in an a/ folder of GENERATOR_FOLDERS; see scripts/sample-assets/vehicle-grammar/TODO-generator.md'
    pages.push({source: 'threepipe', name, label, kind: 'page', url, link: true, license: 'MIT', authors: AUTHORS, source_url: ROOT,
        tags: ['vehicle-grammar', kind === 'studio' ? 'editor' : kind], ...all.length ? {relations: all.map(k => ['uses', k])} : {}, metadata: meta})
}

const assets = [...pages, ...rows.map(r => r.entry)]
fs.writeFileSync(path.join(LISTS, 'vehicle-grammar.json'), JSON.stringify({about: `Palash's managed vehicle grammar (${ROOT}, inventory.json), made with Codex: one row per vehicle (its levels, variants and releases its files), per image and file path (its releases' copies its files), per page; every file linked where it is. MIT. Generated by scripts/sample-assets/vehicle-grammar/vehicle-grammar-list.mjs.`, assets}, null, 1) + '\n')
const count = l => Object.entries(l.reduce((m, a) => (m[a.kind] = (m[a.kind] ?? 0) + 1, m), {})).map(([k, v]) => `${k} ${v}`).join(', ')
console.log(`${assets.length} rows (${count(assets)}); not rows: ${pieces.length} ZIP pieces, ${aliases.length} aliases, ${inv.artifacts.filter(isTexture).length} extracted textures (parts); the same as catalog rows: ${catalogSha.size ? [...new Set([...catalogSha.values()])].join(', ') : 'none'}`)
