// Codex's "Model grammars" project for Palash (https://files.threepipe.org/p/model-grammars/, its catalog.json: 1,037
// files) as lists/model-grammars.json, every file linked where it is:
//
//   - models: a mechanism family's GLBs (releases/<family>-NNN/Full|System|Simple.glb: its presets at complexity 100, 50
//     and 2, levels of detail 0-2) one row; a family's named presets (coaster's Basin, excavator's Digger, ...) rows of
//     their own, variant_of the family's; each Marigold release's ride, the Machine Lab and check models rows; the pier
//     kit's 52 game-ready models (pier-kit-001/models.json: name, category, description, animation) a row each. Their
//     clips are read from the GLBs (metadata.animations): mechanisms' node animations, not skeletal clips, so no
//     animation rows.
//   - pages: every editor and demo (each release's demo/, Machine Lab's 15 editors, the pier kit's browser, Orbit's
//     current demo, the collection and motion pages) and the project's index; each uses the rows of its release.
//   - images and files: one row per path in a family (releases/<family>-NNN/<path>), each release's copy a version.
//   - generators: the families' generator.js and Orbit's model-orbit.js export `generator` and `generate({params, seed,
//     provided})` (RuntimeGeneratorPlugin's contract): file rows for now, a pinned generator row later (TODO-generator.md:
//     GENERATOR_FOLDERS takes a/ folders only).
// The same bytes as a catalog row or a file of the vehicle grammar (lists/vehicle-grammar.json) are that row: `uses`.
// MIT; repalash the author, Codex (OpenAI) the tool; license_check unchecked with OpenAI's terms as evidence.
//
//   npm run assets -- model-grammars [--from <catalog.json>] [--kit <models.json>] [--cards <catalog cards.json>] [--vehicles <inventory.json>]
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {parseArgs} from 'node:util'

const here = import.meta.dirname
const LISTS = path.join(here, '../lists')
const ROOT = 'https://files.threepipe.org/p/model-grammars/'
const {values: args} = parseArgs({options: {
    from: {type: 'string', default: ROOT + 'catalog.json'},
    kit: {type: 'string', default: ROOT + 'releases/pier-kit-001/models.json'},
    vehicles: {type: 'string', default: ROOT + 'managed-vehicle-grammar/inventory.json'},
    cards: {type: 'string'},
    cache: {type: 'string', default: '/tmp/batches/model-grammars/cache'},
}})
const UA = {'user-agent': 'threepipe-asset-catalog (https://threepipe.org)'}
const read = async f => /^https?:/.test(f) ? (await fetch(f, {headers: UA})).json() : JSON.parse(fs.readFileSync(f, 'utf8'))
const cat = await read(args.from), kit = await read(args.kit), vehicles = await read(args.vehicles)
fs.mkdirSync(args.cache, {recursive: true})

const AUTHORS = [{name: 'repalash', role: 'author', kind: 'person', url: 'https://github.com/repalash'},
    {name: 'Codex (OpenAI)', role: 'tool', kind: 'ai', url: 'https://openai.com/codex'}]
const LICENSE_CHECK = {state: 'unchecked', candidates: ['MIT'], evidence: [
    {url: 'https://openai.com/policies/row-terms-of-use/', says: 'OpenAI Terms of Use, Ownership of content: "As between you and OpenAI, and to the extent permitted by applicable law, you (a) retain your ownership rights in Input and (b) own the Output."'},
], note: 'made with Codex in Palash\'s work: MIT, the owner\'s decision (2026-12-25); the tool\'s terms are the evidence. Third-party code and fonts in the demos keep their own licences (their license files)'}
const slug = s => String(s).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/-{2,}/g, '-').replace(/^[-.]+|[-.]+$/g, '')
const verOrder = (a, b) => a.localeCompare(b, 'en', {numeric: true})
const title = s => s.replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase())

// ---- the rows these bytes already are: the vehicle grammar's (its list), the catalog's (by size, then hashed) ----
const known = new Map()
const vlist = path.join(LISTS, 'vehicle-grammar.json')
if (fs.existsSync(vlist)) for (const a of JSON.parse(fs.readFileSync(vlist, 'utf8')).assets)
    for (const f of a.metadata?.vehicle_grammar?.files ?? (a.metadata?.vehicle_grammar?.sha256 ? [{sha256: a.metadata.vehicle_grammar.sha256}] : [])) known.set(f.sha256, `${a.source}/${a.name}`)
const cards = args.cards ? JSON.parse(fs.readFileSync(args.cards, 'utf8')) : []
const sizes = new Set(cat.assets.map(a => a.size)), shas = new Set(cat.assets.map(a => a.sha256))
for (const c of cards.filter(c => sizes.has(c.size) && c.url)) {
    const file = path.join(args.cache, 'card-' + crypto.createHash('sha256').update(c.url).digest('hex').slice(0, 16))
    if (!fs.existsSync(file)) {
        const r = await fetch(c.url, {headers: UA}).catch(() => undefined)
        fs.writeFileSync(file, r?.ok ? crypto.createHash('sha256').update(Buffer.from(await r.arrayBuffer())).digest('hex') : '')
    }
    const sha = fs.readFileSync(file, 'utf8')
    if (sha && shas.has(sha)) known.set(sha, c.key)
}

// ---- the assets: their family and release ----
const parse = a => {
    const m = /^releases\/(([a-z-]+?)-(\d{3}))\/(.*)$/.exec(a.path)
    return m ? {release: m[1], family: m[2], rel: m[4]} : {release: null, family: a.path.split('/')[0], rel: a.path}
}
const assets = cat.assets.map(a => ({...a, ...parse(a)}))
const names = new Set()
const nameFor = base => { let n = `model-grammars-${slug(base)}`.slice(0, 150); for (let i = 2; names.has(n); i++) n = `model-grammars-${slug(base)}-${i}`; names.add(n); return n }
const rows = [] // {entry, releases: Set, pageKey?}
const keyOfSha = new Map()
const sameUses = new Map() // release → catalog keys its files are
const meta = (a, extra) => ({license_check: LICENSE_CHECK, model_grammars: {path: a.path, release: a.release, kind: a.kind, sha256: a.sha256, uploaded: a.uploaded, ...extra}})
const familyInfo = Object.fromEntries((cat.families ?? []).map(f => [f.name?.toLowerCase(), f]))
const modelInfo = Object.fromEntries((cat.models ?? []).map(m => [m.release, m]))
const firstSeen = (a, key) => {
    if (known.has(a.sha256)) { (sameUses.get(a.release) ?? sameUses.set(a.release, new Set()).get(a.release)).add(known.get(a.sha256)); return false }
    if (keyOfSha.has(a.sha256)) return false
    keyOfSha.set(a.sha256, key)
    return true
}

// models: the pier kit's, by its manifest
const kitBy = Object.fromEntries(kit.map(k => [`releases/pier-kit-001/${k.url}`, k]))
const glbs = assets.filter(a => a.path.endsWith('.glb'))
for (const a of glbs.filter(x => kitBy[x.path])) {
    const k = kitBy[a.path]
    const name = nameFor(`pier-kit-${k.id}`), key = `threepipe/${name}`
    if (!firstSeen(a, key)) continue
    // the park game's own picture of it (Marigold's build menu: demo/pictures/<id>.webp, its latest release)
    const picture = assets.filter(x => x.path.endsWith(`/demo/pictures/${k.id}.webp`)).sort((x, y) => verOrder(y.release, x.release))[0]
    rows.push({releases: new Set([a.release]), entry: {source: 'threepipe', name, label: `${k.name} (Marigold Pier kit)`, kind: 'model', url: a.url, link: true, ...picture ? {cover: picture.url} : {},
        license: 'MIT', authors: AUTHORS, source_url: ROOT + 'releases/pier-kit-001/', tags: ['model-grammars', 'pier-kit', 'game-ready', slug(k.category ?? ''), slug(k.group ?? ''), ...k.seconds ? ['animated'] : []].filter(Boolean),
        metadata: meta(a, {kit: {id: k.id, category: k.category, group: k.group, description: k.description, footprint: k.w && k.h ? [k.w, k.h] : undefined,
            triangles: k.triangles, meshes: k.meshes, ...k.seconds ? {animation: {channels: k.channels, seconds: k.seconds, loop: true}} : {}}})}})
}
// models: a family's Full, System and Simple (its presets at complexity 100, 50, 2) one row, its named presets their own
const LOD = {Full: 0, System: 1, Simple: 2}
const famGroups = new Map()
for (const a of glbs.filter(x => !kitBy[x.path])) {
    const stem = path.basename(a.path, '.glb')
    const k = LOD[stem] !== undefined ? `${a.family}|levels` : `${a.family}|${stem}`
    if (!famGroups.has(k)) famGroups.set(k, [])
    famGroups.get(k).push(a)
}
const familyKey = new Map()
for (const [k, list] of [...famGroups].sort((x, y) => (x[0].endsWith('|levels') ? 0 : 1) - (y[0].endsWith('|levels') ? 0 : 1) || verOrder(x[0], y[0]))) {
    const [family, which] = k.split('|')
    const files = list.sort((x, y) => verOrder(y.release, x.release) || (LOD[path.basename(x.path, '.glb')] ?? 0) - (LOD[path.basename(y.path, '.glb')] ?? 0))
    const name = nameFor(which === 'levels' || which.toLowerCase() === family ? family : `${family}-${which}`), key = `threepipe/${name}`
    const kept = files.filter(a => firstSeen(a, key))
    if (!kept.length) continue
    const [main, ...rest] = kept
    if (which === 'levels') familyKey.set(family, key)
    const info = modelInfo[main.release] ?? familyInfo[family]
    const generatorFile = assets.find(x => x.release === main.release && /^(generator|model-[a-z]+)\.js$/.test(x.rel))
    // a family's Cycles render of its Full preset (demo/full.jpg) is the picture of its default file
    const render = which === 'levels' ? assets.find(x => x.release === main.release && x.rel === 'demo/full.jpg') : undefined
    rows.push({releases: new Set(kept.map(a => a.release)), entry: {source: 'threepipe', name,
        label: which === 'levels' ? `${info?.title ?? title(family)} (model grammar)` : `${title(which.replace(/-\d+$/, ''))} (${title(family)}, model grammar)`, kind: 'model', url: main.url, link: true, ...render ? {cover: render.url} : {},
        license: 'MIT', authors: AUTHORS, source_url: ROOT, tags: ['model-grammars', 'mechanism', 'procedural', family, ...which === 'levels' ? ['lods'] : []],
        default_file: {version: main.release, ...which === 'levels' ? {lod: LOD[path.basename(main.path, '.glb')]} : {}},
        alt_files: rest.map(a => ({format: 'glb', version: a.release, ...which === 'levels' ? {lod: LOD[path.basename(a.path, '.glb')]} : {}, url: a.url, size: a.size, label: `${a.release}: ${path.basename(a.path)}`})),
        ...which !== 'levels' && familyKey.has(family) ? {relations: [['variant_of', familyKey.get(family)]]} : {},
        metadata: meta(main, {files: kept.map(a => ({path: a.path, release: a.release, sha256: a.sha256})),
            ...which === 'levels' ? {levels: {Full: 'complexity 100', System: 'complexity 50', Simple: 'complexity 2'}} : {},
            ...generatorFile ? {generator_todo: {module: generatorFile.url, sha256: generatorFile.sha256, note: 'exports generator and generate({params, seed, provided}) (RuntimeGeneratorPlugin): a pinned generator row once its build is in an a/ folder of GENERATOR_FOLDERS; see scripts/sample-assets/vehicle-grammar/TODO-generator.md'}} : {}})}})
}

// pages: every editor and demo, and the project's index
const PAGES = assets.filter(a => a.path.endsWith('.html'))
const pageRows = []
for (const a of PAGES) {
    const editor = /^releases\/machine-lab-001\/([^/]+)\/index\.html$/.exec(a.path)?.[1]
    const label = editor ? `Machine Lab: ${title(editor)} editor` : a.path === 'orbit/index.html' ? 'Orbit (current demo)' : a.release ? `${title(a.family)} ${a.release.split('-').pop()}: ${/\/demo\//.test(a.path) ? 'demo' : a.family === 'pier-kit' ? 'kit browser' : 'page'}` : title(a.path)
    const name = nameFor(editor ? `machine-lab-${editor}` : a.release ? `${a.release}-${/\/demo\//.test(a.path) ? 'demo' : 'page'}` : a.path.replace(/\/index\.html$|\.html$/, ''))
    pageRows.push({a, editor, entry: {source: 'threepipe', name, label, kind: 'page', url: a.url.replace(/index\.html$/, ''), link: true, license: 'MIT', authors: AUTHORS,
        source_url: ROOT, tags: ['model-grammars', editor ? 'editor' : 'demo', ...editor || a.release && familyKey.has(a.family) ? [a.family === 'machine-lab' ? editor : a.family] : []], metadata: meta(a)}})
    keyOfSha.set(a.sha256, `threepipe/${name}`)
}

// images and files: one row per path in a family, each release's copy a version
const IMAGE = /\.(png|jpe?g|webp|gif|avif)$/i
const others = assets.filter(a => !a.path.endsWith('.glb') && !a.path.endsWith('.html'))
const byRel = new Map()
for (const a of others) {
    const k = `${a.family}|${a.rel}`
    if (!byRel.has(k)) byRel.set(k, [])
    byRel.get(k).push(a)
}
for (const [k, list] of [...byRel].sort((x, y) => verOrder(x[0], y[0]))) {
    const [family, rel] = k.split(/\|(.*)/s)
    const files = list.sort((x, y) => verOrder(y.release ?? '', x.release ?? ''))
    const image = IMAGE.test(rel)
    const ext = (/\.([A-Za-z0-9]{1,16})$/.exec(rel)?.[1] ?? 'txt').toLowerCase()
    const name = nameFor(`${family}-${rel.replace(/\.[^./]+$/, '')}${image ? '' : `.${ext}`}`), key = `threepipe/${name}`
    const kept = files.filter(a => firstSeen(a, key))
    if (!kept.length) continue
    const [main, ...rest] = kept
    const generator = /^(generator|model-[a-z]+)\.js$/.test(rel)
    const entry = {source: 'threepipe', name, label: `Model grammars: ${family === 'concepts' || family === 'orbit' ? '' : `${title(family)} `}${rel}`, kind: image ? 'image' : 'file', url: main.url, link: true,
        license: 'MIT', authors: AUTHORS, source_url: ROOT, tags: ['model-grammars', image ? 'image' : ext, ...generator ? ['generator'] : [], ...main.kind ? [slug(main.kind)] : []],
        default_file: main.release ? {version: main.release} : {},
        alt_files: rest.map(a => ({format: ext === 'jpeg' ? 'jpg' : ext, version: a.release, url: a.url, size: a.size, label: `${a.release}: ${a.path}`})),
        metadata: meta(main, {files: kept.map(a => ({path: a.path, release: a.release, sha256: a.sha256})),
            ...generator ? {generator_todo: 'a RuntimeGeneratorPlugin module (export generator, generate({params, seed, provided})): to be a pinned generator row, its build goes to an a/ folder listed in GENERATOR_FOLDERS (services/cloud/src/catalogRules.ts); see scripts/sample-assets/vehicle-grammar/TODO-generator.md'} : {}})}
    if (!image) Object.assign(entry, {fetch: false, format: ext, size: main.size})
    rows.push({releases: new Set(kept.map(a => a.release)), family, entry})
}

// each page uses the rows of its release (an editor: its family's models; the pier kit's browser: the kit)
for (const p of pageRows) {
    const {a, editor} = p
    let uses
    if (editor) uses = rows.filter(r => r.entry.kind === 'model' && r.entry.tags.includes(editor) || r.releases.has(a.release) && r.entry.url.includes(`/machine-lab-001/${editor}/`))
    else if (a.release) uses = rows.filter(r => r.releases.has(a.release) || (a.release === 'pier-kit-001' && r.entry.tags.includes('pier-kit')))
    else if (a.path === 'orbit/index.html') uses = rows.filter(r => r.family === 'orbit' || r.entry.tags.includes('orbit'))
    else uses = []
    const keys = [...new Set([...uses.map(r => `threepipe/${r.entry.name}`), ...sameUses.get(a.release) ?? []])].sort()
    if (keys.length > 500) throw new Error(`${p.entry.name}: ${keys.length} uses links (the Worker takes 500)`)
    if (keys.length) p.entry.relations = keys.map(k => ['uses', k])
}
// the project's index (with #park and the others): uses the models and the pages
const indexUses = [...rows.filter(r => r.entry.kind === 'model'), ...pageRows].map(r => `threepipe/${r.entry.name}`)
const index = {source: 'threepipe', name: nameFor('index'), label: `${cat.project} (Codex for Palash)`, kind: 'page', url: ROOT, link: true, license: 'MIT', authors: AUTHORS, source_url: ROOT,
    tags: ['model-grammars', 'gallery'], relations: indexUses.slice(0, 500).map(k => ['uses', k]),
    metadata: {license_check: LICENSE_CHECK, model_grammars: {catalog: 'catalog.json', inventory: 'inventory.csv', roadmap: 'roadmap.md', updated: cat.updated, groups: cat.groups, definitions: cat.definitions,
        families: (cat.families ?? []).map(f => ({id: f.id, name: f.name, group: f.group, status: f.status, variants: f.variants})), current: cat.current?.title}}}
if (indexUses.length > 500) throw new Error(`the index would use ${indexUses.length} rows (the Worker takes 500)`)

const all = [index, ...pageRows.map(p => p.entry), ...rows.map(r => r.entry)]
fs.writeFileSync(path.join(LISTS, 'model-grammars.json'), JSON.stringify({about: `Codex's Model grammars project for Palash (${ROOT}, catalog.json): mechanism families (their levels and releases one row), the pier kit's models, the editors and demos as pages, images and files per path (each release's copy a version); every file linked where it is. MIT. Generated by scripts/sample-assets/vehicle-grammar/model-grammars-list.mjs.`, assets: all}, null, 1) + '\n')
const count = l => Object.entries(l.reduce((m, a) => (m[a.kind] = (m[a.kind] ?? 0) + 1, m), {})).map(([k, v]) => `${k} ${v}`).join(', ')
console.log(`${all.length} rows (${count(all)}) of ${cat.assets.length} files; the same as other rows: ${[...new Set([...sameUses.values()].flatMap(s => [...s]))].join(', ') || 'none'}`)
