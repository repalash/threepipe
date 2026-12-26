// Palash's share folders of the cottage and river-port work with ChatGPT and Codex (files.threepipe.org s/<folder>/),
// every file a catalog row linked where it is (nothing uploaded), as lists/share-<folder>.json:
//
//   s/cottage-study-1afa442b7   cottage studies, collages, concept and target images, a texture, its zip, its page
//   s/cottage-meadow-01         the Meadow Cottage editor (its page, editor and generator code), era images, textures, zips
//   s/meadow-eras-01            the river-port city (port.html and its views), study and port images, textures, zips
//
// Kinds: the folders' pages (index.html, port.html, port-views-*.html) page rows that use the folder's rows; pictures
// image rows, the textures (meadow, clover, reeds, thatch-basecolor, port-surfaces) texture rows; anything else (zips,
// code, data, notes, checks, the other html) file rows. The cottage generator (cottage.js) is a file row: a pinned
// generator needs its module in an a/ folder of GENERATOR_FOLDERS (services/cloud/src/catalogRules.ts), not s/.
// The same bytes (sha256) twice, in these folders or as a catalog row (the game asset archive's), are one row: the
// others' pages use it. Relations besides `uses`, only where the names say it: an image's `-open` view is variant_of its
// closed one, a JPEG copy of a PNG (the same name) variant_of the PNG.
//
// Marking as the game asset archive (Palash, 2026-12-25): MIT; repalash the author and the tool ChatGPT (OpenAI), or
// Codex (OpenAI) for s/meadow-eras-01 (uploaded through the access link "codex online"); license_check unchecked with
// OpenAI's terms as evidence.
//
//   npm run assets -- share-lists [--listings <dir of fl-<folder>.json>] [--src <download cache>] [--cards <cards.json>]
//
// --listings: the folders' file lists (GET /api/v1/folders/list/<folder>, staff: TP_CLOUD_KEY), fetched when not given.
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {parseArgs} from 'node:util'

const here = import.meta.dirname
const LISTS = path.join(here, '../lists')
const {values: args} = parseArgs({options: {
    listings: {type: 'string'},
    src: {type: 'string', default: '/tmp/batches/page-assets/src/shares'},
    cards: {type: 'string'},
    api: {type: 'string', default: 'https://cloud.threepipe.org'},
}})
const UA = {'user-agent': 'threepipe-asset-catalog (https://threepipe.org)'}
const FOLDERS = [
    {folder: 's/cottage-study-1afa442b7', prefix: 'cottage-study', label: 'Cottage study', tool: 'chatgpt', pages: ['index.html']},
    {folder: 's/cottage-meadow-01', prefix: 'meadow-cottage', label: 'Meadow Cottage editor', tool: 'chatgpt', pages: ['index.html']},
    {folder: 's/meadow-eras-01', prefix: 'meadow-eras', label: 'River port', tool: 'codex', pages: ['port.html', /^port-views-\d+\.html$/]},
]
const TEXTURES = new Set(['meadow.png', 'clover.png', 'reeds.png', 'thatch-basecolor.png', 'port-surfaces.png'])
const IMAGES = /\.(png|jpe?g|webp|avif|gif)$/i
const TOOLS = {
    chatgpt: {name: 'ChatGPT (OpenAI)', role: 'tool', kind: 'ai', url: 'https://chatgpt.com'},
    codex: {name: 'Codex (OpenAI)', role: 'tool', kind: 'ai', url: 'https://openai.com/codex'},
}
const LICENSE_CHECK = tool => ({state: 'unchecked', candidates: ['MIT'], evidence: [
    {url: 'https://openai.com/policies/row-terms-of-use/', says: 'OpenAI Terms of Use, Ownership of content: "As between you and OpenAI, and to the extent permitted by applicable law, you (a) retain your ownership rights in Input and (b) own the Output."'},
], note: `made with ${TOOLS[tool].name} in Palash's work: MIT, the owner's decision (2026-12-25); the tool's terms are the evidence`})

/** The key of ~/.config/threepipe-cloud/.env (never printed) */
const cloudKey = () => /^TP_CLOUD_KEY=(.*)$/m.exec(fs.readFileSync(path.join(os.homedir(), '.config/threepipe-cloud/.env'), 'utf8'))?.[1]?.replace(/["']/g, '').trim()
async function listing(folder) {
    const file = args.listings && path.join(args.listings, `fl-${folder.replace(/\//g, '_')}.json`)
    if (file && fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'))
    const files = []
    let next
    do {
        const r = await fetch(`${args.api}/api/v1/folders/list/${folder}${next ? `?cursor=${next}` : ''}`, {headers: {...UA, authorization: `Bearer ${cloudKey()}`}})
        if (!r.ok) throw new Error(`${folder}: the list answers ${r.status}`)
        const d = await r.json()
        files.push(...d.files)
        next = d.next
    } while (next)
    return files
}
/** A file's bytes, downloaded once to --src (to hash it; the build fetches the pictures again for their thumbnails) */
async function sha256Of(url, dest, size) {
    // a copy of another size is an older upload of the path (the folder changed): fetched again
    if (fs.existsSync(dest) && size !== undefined && fs.statSync(dest).size !== size) fs.rmSync(dest)
    if (!fs.existsSync(dest)) {
        const r = await fetch(url, {headers: UA})
        if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`)
        fs.mkdirSync(path.dirname(dest), {recursive: true})
        fs.writeFileSync(dest + '.part', Buffer.from(await r.arrayBuffer()))
        fs.renameSync(dest + '.part', dest)
    }
    return crypto.createHash('sha256').update(fs.readFileSync(dest)).digest('hex')
}

// the catalog rows these could be: the game asset archive's (its lists keep each file's sha256) and the catalog's of the
// same byte size (hashed)
const known = new Map() // sha256 → key
for (const f of ['game-assets-archive.json', 'game-assets-archive-files.json']) {
    const list = JSON.parse(fs.readFileSync(path.join(LISTS, f), 'utf8'))
    for (const a of list.assets) {
        if (a.metadata?.archive?.sha256) known.set(a.metadata.archive.sha256, `${a.source}/${a.name}`)
        for (const m of a.metadata?.archive?.members ?? []) known.set(m.sha256, `${a.source}/${a.name}`) // a sequence's frames
    }
}
const cards = args.cards ? JSON.parse(fs.readFileSync(args.cards, 'utf8')) : []

const slug = s => String(s).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/-{2,}/g, '-').replace(/^[-.]+|[-.]+$/g, '')
const firstBySha = new Map() // sha256 → key of the first row with those bytes
const sizes = new Set()
const lists = []
const counts = {rows: {}, sameAsCatalog: [], sameInShares: []}
for (const F of FOLDERS) {
    const files = (await listing(F.folder)).sort((a, b) => a.path.localeCompare(b.path, 'en', {numeric: true}))
    for (const f of files) sizes.add(f.size)
    const entries = [], uses = new Set(), byPath = new Map()
    const isPage = p => F.pages.some(x => typeof x === 'string' ? x === p : x.test(p))
    for (const f of files) {
        const sha = await sha256Of(f.url, path.join(args.src, F.folder, f.path), f.size)
        // a file is named with its extension (cottage.js and cottage.cga); a JPEG of a PNG of the same name with -jpg
        const fileLike = !isPage(f.path) && !IMAGES.test(f.path)
        const name = `${F.prefix}-${slug(fileLike ? f.path : f.path.replace(/\.[^.]+$/, ''))}${/\.jpe?g$/i.test(f.path) && files.some(g => g.path === f.path.replace(/\.jpe?g$/i, '.png')) ? '-jpg' : ''}`
        const key = `threepipe/${name}`
        // the same bytes as a row already: that row
        const same = known.get(sha) ?? firstBySha.get(sha)
        if (same && !isPage(f.path)) {
            (known.has(sha) ? counts.sameAsCatalog : counts.sameInShares).push(`${F.folder}/${f.path} = ${same}`)
            uses.add(same)
            byPath.set(f.path, same)
            continue
        }
        firstBySha.set(sha, key)
        byPath.set(f.path, key)
        const ext = path.extname(f.path).slice(1).toLowerCase()
        const kind = isPage(f.path) ? 'page' : TEXTURES.has(f.path) ? 'texture' : IMAGES.test(f.path) ? 'image' : 'file'
        counts.rows[kind] = (counts.rows[kind] ?? 0) + 1
        const generator = f.path === 'cottage.js'
        const entry = {source: 'threepipe', name, label: `${F.label}: ${f.path}`, kind, url: f.url, link: true, license: 'MIT',
            authors: [{name: 'repalash', role: 'author', kind: 'person', url: 'https://github.com/repalash'}, TOOLS[F.tool]],
            source_url: `https://files.threepipe.org/${F.folder}/`, tags: ['share', F.prefix, kind === 'file' ? ext : kind, ...generator ? ['generator'] : []],
            metadata: {license_check: LICENSE_CHECK(F.tool), share: {folder: F.folder, path: f.path, sha256: sha, uploaded: f.uploaded, ...f.by?.link_name ? {uploaded_through: f.by.link_name} : {}},
                ...generator ? {todo: 'a RuntimeGeneratorPlugin module (the Meadow Cottage generator): to be a pinned generator row, its build goes to an a/ folder listed in GENERATOR_FOLDERS (services/cloud/src/catalogRules.ts) and the row gets metadata.generator {url, sha256}; s/ is not one of them'} : {}}}
        // a file the build doesn't read: not fetched, its size the folder's (images, textures and pages are read for their previews)
        if (kind === 'file') Object.assign(entry, {fetch: false, format: ext, size: f.size})
        entries.push(entry)
        if (kind !== 'page') uses.add(key)
    }
    // relations the names say: `x-open.png` is the open view of `x.png`; `x.jpg` the JPEG of `x.png`
    for (const e of entries) {
        const p = e.metadata.share.path
        const of = p.replace(/-open(\.png)$/i, '$1') !== p ? p.replace(/-open(\.png)$/i, '$1') : /\.jpe?g$/i.test(p) ? p.replace(/\.jpe?g$/i, '.png') : undefined
        const target = of && byPath.get(of)
        if (target && target !== `threepipe/${e.name}`) e.relations = [['variant_of', target]]
    }
    // the folder's pages use its rows (and the rows of other folders its files are the same bytes as)
    for (const e of entries.filter(x => x.kind === 'page')) e.relations = [...e.relations ?? [], ...[...uses].sort().map(k => ['uses', k])]
    const file = `share-${F.folder.split('/')[1].replace(/-[0-9a-f]{9}$/, '')}.json`
    lists.push(file)
    fs.writeFileSync(path.join(LISTS, file), JSON.stringify({about: `Palash's share folder https://files.threepipe.org/${F.folder}/ (${F.label}), every file a row linked where it is. Generated by scripts/sample-assets/page-assets/share-lists.mjs: edit it, not this file.`, assets: entries}, null, 1) + '\n')
}
// the catalog's rows of the same size: hashed, to say which are the same bytes (none were, 2026-12-25: listed if any)
const sameSize = cards.filter(c => sizes.has(c.size) && c.url)
for (const c of sameSize) {
    const sha = await sha256Of(c.url, path.join(args.src, 'catalog', c.key.replace(/\//g, '__')))
    if (firstBySha.has(sha)) counts.sameAsCatalog.push(`${firstBySha.get(sha)} = ${c.key} (a catalog row: use it instead)`)
}
console.log(JSON.stringify({lists, ...counts, catalogRowsOfTheSameSize: sameSize.length}, null, 1))
