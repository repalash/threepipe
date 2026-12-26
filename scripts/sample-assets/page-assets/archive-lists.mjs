// Palash's game asset archive (https://files.threepipe.org/p/game-assets-archive-2026-12-25/, its inventory.json): every
// file a catalog row, linked where the archive has it (its a/ files: nothing is copied), as two lists:
//
//   lists/game-assets-archive.json        the 3D rows: models (GLB, .blend), textures, environments, the material sets (a
//                                         threepipe material of their maps) and the material preset
//   lists/game-assets-archive-files.json  the kinds `image` (concept art, UI, reference sheets, renders; a render's frames
//                                         one row per sequence, the frames its files in order) and `file` (code, docs,
//                                         data, zips, video, audio), and the archive's own page row, which uses every row
//
// A file that is the same bytes (sha256) as a catalog row is that row: a `uses` link, not a row. Each project's page row
// (threepipe/peaks, threepipe/wreck-arena for Whiteout Arena, threepipe/motionbricks) uses its project's rows: the lists
// keep them as `page_relations`, which page-assets merges into the pages' lists (run it after this).
//
// Palash's decisions (2026-12-25): MIT; authors Palash and ChatGPT (OpenAI, a tool, ai); license_check unchecked with
// OpenAI's terms as evidence; the inventory's sources kept as provenance (no chatgpt.com URLs in public fields).
//
//   npm run assets -- game-assets-archive [--from <inventory.json>] [--cards <catalog cards.json>] [--same <same.json>]
//
// --same: {sha256: key} of catalog rows whose file is an archive file (found by size, then hashed); fetched when not given.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {parseArgs} from 'node:util'

const here = import.meta.dirname
const LISTS = path.join(here, '../lists')
const ARCHIVE = 'https://files.threepipe.org/p/game-assets-archive-2026-12-25/'
const {values: args} = parseArgs({options: {
    from: {type: 'string', default: ARCHIVE + 'inventory.json'},
    cards: {type: 'string'},
    // the matches of the first run (2026-12-25), committed: a rerun gives the rows the catalog has; `--same ''` finds them again
    same: {type: 'string', default: path.join(import.meta.dirname, 'archive-same.json')},
    api: {type: 'string', default: 'https://cloud.threepipe.org'},
}})
const UA = {'user-agent': 'threepipe-asset-catalog (https://threepipe.org)'}
const inv = /^https?:/.test(args.from) ? await (await fetch(args.from, {headers: UA})).json() : JSON.parse(fs.readFileSync(args.from, 'utf8'))
const DATE = '2026-12-25'

// ---- the catalog's rows, and those whose file is an archive file ----
async function cards() {
    if (args.cards) return JSON.parse(fs.readFileSync(args.cards, 'utf8'))
    const all = []
    for (const status of ['ok', 'wip', 'broken']) {
        let cursor = ''
        do {
            const page = await (await fetch(`${args.api}/api/v1/catalog/assets?status=${status}&limit=100${cursor ? '&cursor=' + cursor : ''}`, {headers: UA})).json()
            all.push(...page.items)
            cursor = page.next
        } while (cursor)
    }
    return all
}
// the catalog's other rows: this archive's own (tagged game-asset-archive) are what a rerun updates, so they neither take
// a name (keys) nor count as an existing copy (same), else a rerun renames them or makes them links to themselves
const catalog = (await cards()).filter(c => !c.tags?.includes('game-asset-archive'))
const keys = new Set(catalog.map(c => c.key))
let same = args.same ? JSON.parse(fs.readFileSync(args.same, 'utf8')) : undefined
if (!same) {
    same = {}
    const bySize = new Map(inv.assets.map(a => [a.size_bytes, a]))
    for (const c of catalog.filter(row => bySize.has(row.size))) {
        const r = await fetch(c.url, {headers: UA}).catch(() => undefined)
        if (!r?.ok) continue
        const sha = crypto.createHash('sha256').update(Buffer.from(await r.arrayBuffer())).digest('hex')
        if (inv.assets.some(a => a.sha256 === sha)) same[sha] = c.key
    }
}

// ---- rows ----
const slug = s => String(s).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/-{2,}/g, '-').replace(/^[-.]+|[-.]+$/g, '')
const PREFIX = {'whiteout-arena': 'whiteout', 'peaks': 'peaks-archive', 'motionbricks': 'motionbricks-archive', 'desert-highway': 'desert-highway', 'flatlands': 'flatlands'}
// the projects' page rows in the catalog (Whiteout Arena is the game published as Wreck Arena: its materials are the
// page's, M02 floor, M03 powder coat, teal facade, limestone, chalk concrete)
const PAGES = {'whiteout-arena': 'threepipe/wreck-arena', 'peaks': 'threepipe/peaks', 'motionbricks': 'threepipe/motionbricks'}
const AUTHORS = [
    {name: 'repalash', role: 'author', kind: 'person', url: 'https://github.com/repalash'},
    {name: 'ChatGPT (OpenAI)', role: 'tool', kind: 'ai', url: 'https://chatgpt.com'},
]
const LICENSE_CHECK = {state: 'unchecked', candidates: ['MIT'], evidence: [
    {url: 'https://openai.com/policies/row-terms-of-use/', says: 'OpenAI Terms of Use, Ownership of content: "As between you and OpenAI, and to the extent permitted by applicable law, you (a) retain your ownership rights in Input and (b) own the Output."'},
], note: `made with ChatGPT in Palash's game work: MIT, the owner's decision (${DATE}); the tool's terms are the evidence`}
/** what kind of row a file is: today's kinds for 3D, `image` and `file` (feat/catalog-image-file) for the rest */
const KIND = {'model': 'model', 'blender-scene': 'model', 'texture': 'texture', 'environment': 'environment', 'material-preset': 'material',
    'image': 'image', 'reference-sheet': 'image', 'ui-concept': 'image', 'material-sheet': 'image', 'render-frame': 'image',
    'source-code': 'file', 'documentation': 'file', 'data': 'file', 'archive': 'file', 'video': 'file', 'audio': 'file'}
const kindOf = a => a.extension === '.blend1' ? 'file' : KIND[a.kind] ?? 'file' // a .blend1 is Blender's backup of the .blend
/** the inventory's sources, as provenance: their types and ids, never a URL */
const provenance = a => a.sources.map(s => Object.fromEntries(Object.entries(s).filter(([k, v]) => !/url$/i.test(k) && v !== null && v !== undefined)))

const names = new Set()
const nameOf = (a, stem) => {
    const own = slug(stem ?? a.file_name.replace(/\.[^.]+$/, '')), prefix = PREFIX[a.project]
    // a file named for its project already (Whiteout_Arena.blend): not twice
    const base = (own.replace(/_/g, '-').startsWith(prefix.split('-')[0] + '-') ? own : `${prefix}-${own}`).slice(0, 140).replace(/[-.]+$/, '')
    // the same name twice (two versions of mint_hatch.glb): the second keeps its id
    const n = names.has(base) || keys.has(`threepipe/${base}`) ? `${base}-${a.id.slice(0, 8)}` : base
    names.add(n)
    return n
}
const meta = (a, extra = {}) => ({license_check: LICENSE_CHECK, project: a.project, archive: Object.fromEntries(Object.entries({
    id: a.id, sha256: a.sha256, kind: a.kind, roles: a.roles?.length ? a.roles : undefined, version_note: a.version_note, usage_note: a.usage_note,
    image: a.image, pbr: a.pbr, provenance: provenance(a)}).filter(([, v]) => v !== undefined)), ...extra})
const tagsOf = a => [...new Set(['game-asset-archive', a.project, ...(a.tags ?? []).map(t => slug(t)).filter(Boolean)])]
const common = a => ({source: 'threepipe', license: 'MIT', authors: AUTHORS, source_url: ARCHIVE, tags: tagsOf(a)})

const rows3d = [], rowsFiles = []
const keyOfId = new Map() // archive id → the row (or catalog row) it is
const projectUses = {} // page → keys
const use = (project, key) => { const p = PAGES[project]; if (p) (projectUses[p] ??= new Set()).add(key) }

for (const a of inv.assets) {
    if (a.kind === 'render-frame') continue // below, per sequence
    if (same[a.sha256]) { keyOfId.set(a.id, same[a.sha256]); use(a.project, same[a.sha256]); continue }
    const kind = kindOf(a)
    const name = nameOf(a)
    const key = `threepipe/${name}`
    keyOfId.set(a.id, key)
    use(a.project, key)
    // a file with no extension (Flatlands' `page` template): the format its MIME type names
    const ext = a.extension.slice(1).toLowerCase() || {'text/plain': 'txt', 'text/html': 'html', 'application/json': 'json'}[a.mime_type] || 'bin'
    const label = a.file_name.replace(/\.[^.]+$/, '')
    const entry = {...common(a), name, label, kind, url: a.url, link: true, metadata: meta(a)}
    // a file read only to show it (a .blend, a zip, a video): not fetched, its size the inventory's
    if (kind === 'file' || ext === 'blend') Object.assign(entry, {fetch: false, format: ext, size: a.size_bytes})
    ;(['model', 'texture', 'environment', 'material'].includes(kind) ? rows3d : rowsFiles).push(entry)
}

// a render's frames: one image row per sequence (its folder), the frames its files in order
const sequences = new Map()
for (const a of inv.assets.filter(x => x.kind === 'render-frame')) {
    const dir = path.posix.dirname(a.sources.find(s => s.path)?.path ?? 'frames/x')
    if (!sequences.has(dir)) sequences.set(dir, [])
    sequences.get(dir).push(a)
}
for (const [dir, frames] of sequences) {
    frames.sort((x, y) => x.file_name.localeCompare(y.file_name, 'en', {numeric: true}))
    const first = frames[0]
    const stem = dir.split('/')[0].replace(/-work$/, '') + '-frames'
    const name = nameOf(first, stem)
    const key = `threepipe/${name}`
    for (const f of frames) keyOfId.set(f.id, key)
    use(first.project, key)
    rowsFiles.push({...common(first), name, label: `${stem.replace(/-/g, ' ')} (${frames.length} frames)`, kind: 'image', link: true,
        tags: [...tagsOf(first), 'frames'],
        frames: frames.map(f => f.url), fps: 24,
        metadata: meta(first, {archive: {kind: 'render-frame', sequence: dir, frames: frames.length,
            members: frames.map(f => ({id: f.id, sha256: f.sha256, file: f.file_name}))}})})
}

// the material sets: a threepipe material of their maps (the first of each role the material has a slot for), the set's
// other maps its `uses`
const SLOT = {'base-color': 'color', normal: 'normal', roughness: 'roughness', height: 'height'}
for (const m of inv.material_sets) {
    const maps = {}
    for (const [role, list] of Object.entries(m.maps)) if (SLOT[role] && list[0] && !maps[SLOT[role]]) maps[SLOT[role]] = list[0].url
    // a set with no base colour map: its first surface texture is the colour
    if (!maps.color && m.maps['surface-texture']?.[0]) maps.color = m.maps['surface-texture'][0].url
    if (!Object.keys(maps).length) throw new Error(`${m.id}: no map with a slot`)
    const name = nameOf({project: m.project, id: crypto.createHash('sha256').update(m.id).digest('hex'), file_name: `${m.name} material`})
    const key = `threepipe/${name}`
    use(m.project, key)
    const uses = [...new Set([...m.asset_ids, ...m.preset_asset_ids ?? []].map(id => keyOfId.get(id)).filter(Boolean))]
    rows3d.push({source: 'threepipe', name, label: m.name, kind: 'material', license: 'MIT', authors: AUTHORS, source_url: ARCHIVE,
        tags: ['game-asset-archive', m.project, 'material-set'], url: maps.color ?? Object.values(maps)[0], link: true, maps,
        relations: uses.map(k => ['uses', k]),
        changes: `the set's maps as the archive has them; the material takes ${Object.entries(maps).map(([k, u]) => `${k} ${decodeURIComponent(u.split('/').pop())}`).join(', ')}${m.maps['surface-texture'] && !m.maps['base-color'] ? ' (its surface texture as the colour)' : ''}`,
        metadata: {license_check: LICENSE_CHECK, project: m.project, archive: {material_set: m.id, notes: m.notes, roles: Object.fromEntries(Object.entries(m.maps).map(([r, l]) => [r, l.map(x => x.asset_id)]))}}})
}

// the archive's page: uses every row, up to the Worker's 500 links from one asset; past that, what it shows (the 3D rows
// and the images) and not its files (code, docs, zips): those are said in its metadata. The files it couldn't publish are
// noted, not rows
const everyRow = [...new Set([...keyOfId.values(), ...rows3d.filter(r => r.maps).map(r => `threepipe/${r.name}`)])].sort()
const fileKeys = new Set(rowsFiles.filter(r => r.kind === 'file').map(r => `threepipe/${r.name}`))
const all = everyRow.length <= 500 ? everyRow : everyRow.filter(k => !fileKeys.has(k))
if (all.length > 500) throw new Error(`the archive page would use ${all.length} rows without its files: the Worker takes up to 500 links from one asset`)
rowsFiles.push({source: 'threepipe', name: 'game-assets-archive-2026-12-25', label: inv.title, kind: 'page', url: ARCHIVE, link: true, license: 'MIT', authors: AUTHORS,
    source_url: ARCHIVE, tags: ['game-asset-archive', 'archive', 'gallery', ...Object.keys(inv.projects)],
    relations: all.map(k => ['uses', k]),
    metadata: {license_check: LICENSE_CHECK, archive: {inventory: 'inventory.json', summary: inv.summary, notes: inv.notes,
        ...all.length < everyRow.length ? {uses_note: `its ${everyRow.length - all.length} file rows (code, docs, zips, video, audio) are not linked from the page: the Worker takes up to 500 links from one asset, and the page links what it shows`} : {},
        projects: Object.fromEntries(Object.entries(inv.projects).map(([k, p]) => [k, {label: p.label, description: p.description, notes: p.notes, preferred_packages: p.preferred_packages}])),
        unavailable_saved_files: inv.unavailable_saved_files.map(f => ({name: f.name, size_bytes: f.size_bytes, created_at: f.created_at, reason: f.reason,
            library_file_id: f.library_file_id, available_related_asset_ids: f.available_related_asset_ids}))}}})

const pageRelations = Object.fromEntries(Object.entries(projectUses).map(([p, s]) => [p, [...s].sort().map(k => ['uses', k])]))
const ABOUT = what => `Palash's game asset archive (${ARCHIVE}, inventory.json, ${DATE}): ${what}. Every file is linked where the archive has it (its a/ files); MIT, by repalash with ChatGPT (OpenAI) as the tool. Generated by scripts/sample-assets/page-assets/archive-lists.mjs: edit the inventory or the script, not this file.`
fs.writeFileSync(path.join(LISTS, 'game-assets-archive.json'), JSON.stringify({about: ABOUT('its 3D rows: models, .blend scenes, textures, environments, the material sets and preset'), page_relations: pageRelations, assets: rows3d}, null, 1) + '\n')
fs.writeFileSync(path.join(LISTS, 'game-assets-archive-files.json'), JSON.stringify({about: ABOUT('its images (a render\'s frames one row per sequence) and files, and the archive\'s page'), assets: rowsFiles}, null, 1) + '\n')
const count = l => Object.entries(l.reduce((m, r) => (m[r.kind] = (m[r.kind] ?? 0) + 1, m), {})).map(([k, v]) => `${k} ${v}`).join(', ')
console.log(`3D rows ${rows3d.length} (${count(rows3d)}); images and files ${rowsFiles.length} (${count(rowsFiles)}); the same as catalog rows ${Object.keys(same).length} (${Object.values(same).join(', ')}); page uses ${all.length}; project pages ${Object.entries(pageRelations).map(([p, l]) => `${p} ${l.length}`).join(', ')}`)
