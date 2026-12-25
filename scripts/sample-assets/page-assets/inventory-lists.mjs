// The assets the catalog's pages use (https://files.threepipe.org/a/ebc3bde5/catalog-page-assets-inventory-2026-12-25.json: the researched
// inventory of 3,121 assets of the 61 page rows and of threepipe's own games) as lists of the lists group
// (lists/page-assets-*.json), and the pages' `uses` links in their own lists (web-pages.json, own-pages.json, the worlds
// page of procedural-scenes.json). Every asset of the inventory is a row or a link; nothing is left out:
//
//   - an exact copy of a catalog row (the inventory's `skip`, or a file a row already has): a `uses` link from its page;
//   - a file whose licence allows a copy (`copy_allowed`): copied to an a/ folder (a file already on threepipe's host is
//     linked where it is); else linked where its source has it, not fetched (`fetch: false`: we hold nothing of it);
//   - a restricted file we host for a game (Megascans, a Sketchfab Standard scan): a link row to its original, wip;
//   - a processed copy of a catalog row: derived_from it; of a third-party original that isn't a row: the original first
//     (page-assets-originals.json: a link row when we may hold no file of it), then derived_from it.
//
// Marking (Palash, 2026-12-25): the licence is the SPDX id or LicenseRef-unclear; metadata.license_check
// {state, candidates, evidence: [{url, says}], note} on every row; an unclear licence is wip "licence unclear: check
// before use"; a custom format wip "custom format: needs the game's own decoder"; Palash's own works MIT.
//
//   npm run assets -- page-assets [--from <inventory.json>] [--cards <catalog cards.json>] [--cache <dir>] [--exports <exports.json>] [--dry]
//
// --cards: the catalog's public cards (a dump of GET /api/v1/catalog/assets, every status); fetched when not given.
// --cache: lookups (Sketchfab's API for the originals' names and covers, GitHub blob hashes) are kept there.
// --exports: the code-built models' exports (page-assets/exports, exports.json: name, a/ URL, bytes, triangles).
// It writes the lists and prints per group the rows by verdict and licence, and the problems it found.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {parseArgs} from 'node:util'
import parseSpdx from 'spdx-expression-parse'
import {FACETS, OPEN_FACETS} from '../facets.mjs'

const here = import.meta.dirname
const ROOT = path.resolve(here, '../../..')
const LISTS = path.join(here, '../lists')
const {values: args} = parseArgs({options: {
    // the research inventory the lists are made from, a permanent a/ file (or a local copy)
    from: {type: 'string', default: 'https://files.threepipe.org/a/ebc3bde5/catalog-page-assets-inventory-2026-12-25.json'},
    cards: {type: 'string'},
    cache: {type: 'string', default: '/tmp/batches/page-assets/cache'},
    exports: {type: 'string'},
    api: {type: 'string', default: 'https://cloud.threepipe.org'},
    dry: {type: 'boolean', default: false},
}})
const DATE = '2026-12-25'
const FILES = 'https://files.threepipe.org'
const WIP = {
    unclear: 'licence unclear: check before use',
    custom: 'custom format: needs the game\'s own decoder',
    restricted: 'restricted: not for redistribution',
}
const OWNER_MIT = old => `owner's decision ${DATE}: MIT for all his works${old && old !== 'MIT' ? `; was ${old}` : ''}`

// ---- inputs ----

const inventory = /^https?:/.test(args.from) ? await (await fetch(args.from)).json() : JSON.parse(fs.readFileSync(args.from, 'utf8'))
fs.mkdirSync(args.cache, {recursive: true})
const UA = {'user-agent': 'threepipe-asset-catalog (https://threepipe.org)'}

async function catalogCards() {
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
const cards = await catalogCards()
const byKey = new Map(cards.map(c => [c.key, c]))
const keyOfUrl = new Map()
for (const c of cards) for (const u of [c.url, ...(c.files_main ?? []).map(f => f.url)]) if (u && !keyOfUrl.has(stripQuery(u))) keyOfUrl.set(stripQuery(u), c.key)
function stripQuery(u) { return u.split(/[?#]/)[0] }

/** A cached JSON lookup (Sketchfab's API, GitHub's): one request per URL, ever */
async function cachedJson(url, headers = {}) {
    const file = path.join(args.cache, crypto.createHash('sha256').update(url).digest('hex').slice(0, 20) + '.json')
    if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'))
    const r = await fetch(url, {headers: {...UA, ...headers}})
    const value = r.ok ? await r.json() : {error: r.status}
    fs.writeFileSync(file, JSON.stringify(value))
    return value
}
const GH_TOKEN = (() => {
    try { return /^GITHUB_TOKEN_THREEPIPE=(.*)$/m.exec(fs.readFileSync(path.join(ROOT, '.env.threepipe'), 'utf8'))?.[1]?.replace(/["']/g, '').trim() } catch { return undefined }
})()
const ghBlob = async(owner, repo, ref, file) => (await cachedJson(`https://api.github.com/repos/${owner}/${repo}/contents/${file}?ref=${ref}`, GH_TOKEN ? {authorization: `Bearer ${GH_TOKEN}`} : {}))?.sha

// ---- names ----

/** A slug for a name: lower case, [a-z0-9._-] */
const slug = s => String(s).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/%20/g, '-').replace(/[^a-z0-9._-]+/g, '-').replace(/-{2,}/g, '-').replace(/^[-.]+|[-.]+$/g, '')
const SLUG = /^[a-z0-9][a-z0-9._-]{0,79}$/

/**
 * Per page: the source of its assets' rows (the page's own, the maker), the prefix of their names (a short name of the
 * game: the source has several pages, or will), and the list it goes in. A page named as its source has no prefix.
 */
const PREFIX = {
    'abeto/igloo-inc': 'igloo', 'abeto/messenger': 'messenger', 'andersonmancini/project-endurance': 'endurance',
    'andersonmancini/webgi-tutorial-originals': 'webgi-tutorial', 'bkcore/hexgl': 'hexgl', 'brunosimon/bruno-simon-portfolio': 'folio-2025',
    'brunosimon/my-room-in-3d': 'my-room', 'dannylimanseta/tiny-skies': 'tiny-skies', 'darkroom/hublot': 'hublot',
    'dgreenheck/ez-tree': 'ez-tree', 'dgreenheck/simcity-clone': 'simcity', 'dgreenheck/tidewater': 'tidewater',
    'ell-dev/putt-day': 'putt-day', 'fm1/formula-minus-one': 'fm1', 'henryheffernan/henry-heffernan-portfolio': 'portfolio',
    'honzaap/slash-saber': 'slash-saber', 'ickack1/rogue-lith': 'rogue-lith', 'karts-com/karts-com': '',
    'kevinbliu/claude-of-tanks': 'tanks', 'kevintngo/pocketling': 'pocketling', 'kodub/polytrack': 'polytrack',
    'leocooout/a-game-about-capybaras-delivering-food': 'capybaras', 'leonxlnx/valle-morta': 'valle-morta',
    'levelsio/fly-pieter-com': 'fly', 'librecorsa/librecorsa': '', 'lusion/oryzo-ai': 'oryzo', 'mesh2motion/mesh2motion': '',
    'mrdoob/starter-kit-racing': 'starter-kit-racing', 'mrdoob/three-js-quake': 'quake', 'norio/k-enji-station-tokyo': 'tokyo',
    'openai/backroom-center-corrupted': 'backroom', 'openai/linea-gt': 'linea-gt', 'openai/paris-atlas': 'paris-atlas',
    'openai/velocity-loop': 'velocity-loop', 'pmndrs/racing-game': 'racing-game', 'pranshulchandhok/kinema': 'kinema',
    'sandromaglione/spirit-call': 'spirit-call', 'screen-toys/firewood-splitting-simulator': 'firewood', 'slowchaz/eyrie': 'eyrie',
    'songkeys/little-flock': 'little-flock', 'swift502/sketchbook': 'sketchbook', 'threejs/three-js-editor': 'editor',
    // threepipe's own: the names of the rows they have (wreck-*, mb-*); the worlds' v1 pack as its files are named
    'threepipe/miniature-worlds': '', 'threepipe/motionbricks-park': '', 'threepipe/motionbricks-playground': 'mb',
    'threepipe/peaks': 'peaks', 'threepipe/worlds': '', 'threepipe/wreck-arena': 'wreck',
}
/** The inventory's projects that aren't pages (page null): source, prefix, list, the project's home */
const PROJECTS = {
    'endless-drive': {source: 'threepipe', prefix: 'endless-drive', group: 'threepipe-endless-drive', own: true},
    'flatlands': {source: 'threejs', prefix: '', group: 'threepipe-flatlands'},
    'threepipe homepage (PR #436)': {source: 'threepipe', prefix: 'home', group: 'threepipe-homepage', own: true},
    'threepipe-device-mockup-codrops': {source: 'threepipe', prefix: 'device-mockup', group: 'threepipe-device-mockup'},
    'wreck-arena': {source: 'odinlovis', prefix: '', group: 'threepipe-wreck-arena'},
    // all rows already (props-set, kit-set v2, street-set v1): relicensed through their own lists (asset-factory-*.json)
    'asset-factory set 1 (props-set)': {source: 'threepipe', prefix: '', group: 'threepipe-asset-factory'},
    'asset-factory set 2 (kit-set v2)': {source: 'threepipe', prefix: '', group: 'threepipe-asset-factory'},
    'asset-factory set 3 (street-set v1)': {source: 'threepipe', prefix: '', group: 'threepipe-asset-factory'},
}
// Palash's own works (decision 2): every row of these pages and projects that he made (authors: repalash), MIT
const OWN_PAGES = new Set(['threepipe/miniature-worlds', 'threepipe/peaks', 'threepipe/wreck-arena', 'threepipe/motionbricks-park', 'threepipe/motionbricks-playground', 'threepipe/worlds'])
const isOwnWork = r => (OWN_PAGES.has(r.page) || PROJECTS[r.project]?.own) && r.authors.some(a => a.name === 'repalash' && a.role === 'author')

const ctxOf = r => {
    if (r.page) return {source: r.page.split('/')[0], prefix: PREFIX[r.page], group: r.page.replace('/', '-'), page: r.page}
    const p = PROJECTS[r.project]
    if (!p) throw new Error(`no project ${r.project}`)
    return {...p, page: null}
}

// file stems that say nothing alone: the folder above names them
const GENERIC = new Set(['model', 'scene', 'index', 'mesh', 'skeleton', 'base', 'diffuse', 'color', 'texture', 'main', 'default', 'visual', 'lod0', 'world', 'data', 'body', 'map'])

// ---- licences, authors, tags ----

const validSpdx = v => { try { parseSpdx(v); return true } catch { return false } }
const isHttp = u => typeof u === 'string' && /^https?:\/\/[^\s]+$/.test(u)
const normAuthors = list => (list ?? []).map(a => Object.fromEntries(Object.entries({name: a.name, role: a.role, kind: a.kind, url: isHttp(a.url) ? a.url : undefined, credit: a.credit}).filter(([, v]) => v)))
/** tags: plain or a known facet (a prefix outside the vocabulary becomes a plain tag of its value) */
const normTags = tags => [...new Set((tags ?? []).map(t => String(t).trim().toLowerCase()).filter(Boolean).map(t => {
    const i = t.indexOf(':')
    if (i < 0) return t
    const f = t.slice(0, i), v = t.slice(i + 1)
    if (OPEN_FACETS.includes(f) ? SLUG.test(v) : FACETS[f]?.includes(v)) return t
    return v
}))]
/** evidence as {url, says}: a reference that isn't a URL (a file of a private repo, a local plan) is `where` */
const normEvidence = ev => (ev ?? []).filter(e => !(e.url === 'url' && e.says === 'says')) // the research's placeholders (9 rows lost theirs)
    .map(e => isHttp(e.url) ? {url: e.url, says: e.says} : {...e.url ? {where: e.url} : {}, says: e.says})
/** A page's licence evidence (the first row of it that has some): for a row whose own evidence the research lost */
const pageEvidence = new Map()
for (const r of inventory) {
    const ev = normEvidence(r.license_check?.evidence)
    if (r.page && ev.length && !pageEvidence.has(r.page) && r.license === 'MIT') pageEvidence.set(r.page, ev)
}

/** The AI generator's terms (decision 3: an AI-made model in Palash's projects is MIT, the tool's terms as evidence) */
const AI_TERMS = {
    'ChatGPT (OpenAI)': {url: 'https://openai.com/policies/row-terms-of-use/', says: 'OpenAI Terms of Use, Content: "As between you and OpenAI, and to the extent permitted by applicable law, you (a) retain your ownership rights in Input and (b) own the Output."'},
}

// ---- formats ----

const extOf = u => {
    if (!u) return undefined
    let p
    try { p = decodeURIComponent(new URL(u).pathname) } catch { return undefined }
    const m = /\.([A-Za-z0-9]{1,10})$/.exec(p.split('/').pop() ?? '')
    const e = m?.[1]?.toLowerCase()
    return e && ({jpeg: 'jpg', htm: 'html', tif: 'tiff'}[e] ?? e)
}
// formats threepipe has no loader for (a game's own encoding), and files packed or sealed by their site
const CUSTOM = new Set(['track', 'lgt', 'buf', 'bsp', 'pak'])
const isCustom = r => CUSTOM.has(r.format) || r.format === 'bin.gz'
    || (r.format === 'drc' && /^abeto\//.test(r.page ?? ''))
    || (r.format === 'js' && r.page === 'bkcore/hexgl') // three.js's legacy JSON model (formatVersion 3), no loader since r99
    || (r.format === 'json' && r.page === 'threejs/three-js-editor') // the three.js editor's app.json (project, scripts)
    || (r.format === 'bin' && r.page === 'dgreenheck/tidewater')
const isPacked = r => /XOR-obfuscated|packed: no direct file|sealed|encrypted|content-hashed .*packs|offsets? in pack/i.test(r.notes ?? '')
// formats whose files open together (a glTF's .bin and images, an OBJ's .mtl): the files next to the main one are its parts
const MULTI = new Set(['gltf', 'obj', 'fbx', 'dae'])

/** Map roles of a material's images, by their names */
function mapRole(file) {
    const n = file.split('/').pop().toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/-[a-z0-9_-]{8}$/i, '')
    const has = re => re.test(n)
    if (has(/(^|[_-])(orm|arm)($|[_-])/)) return ['ao', 'roughness', 'metalness']
    if (has(/(^|[_-])arh($|[_-])/)) return ['ao', 'roughness']
    if (has(/(^|[_-])(albedo|basecolou?r|diffuse|col|color|colour|diff|d)($|[_-])/) || has(/basecolor/)) return ['color']
    if (has(/(^|[_-])(normal|nrm|nor|norm|n|normal_gl|nor_gl)($|[_-])/) || has(/normal/)) return ['normal']
    if (has(/rough/)) return ['roughness']
    if (has(/metal/)) return ['metalness']
    if (has(/(^|[_-])(ao|occlusion|ambientocclusion)($|[_-])/)) return ['ao']
    if (has(/(height|disp|displacement|bump)/)) return ['height']
    if (has(/(opacity|alpha|mask)/)) return ['opacity']
    if (has(/emiss|emit/)) return ['emissive']
    return []
}

// ---- the original of a copy (a third-party asset the catalog doesn't have) ----

/** Origins that are a maker's page, not one original: no row of their own (the note says so) */
const PROFILE = [/\/members\//, /patreon\.com\/cw\//, /boosty\.to\//, /^https?:\/\/[^/]+\/?$/, /^https?:\/\/sketchfab\.com\/[^/]+\/?$/]
const isProfile = u => !u || PROFILE.some(re => re.test(u))
/** The packs several copies come from: their own label and publisher (not the maker of the first copy) */
const PACKS = {
    'blender/demo-files': {label: 'Blender demo files', authors: [{name: 'Blender Foundation', role: 'author', kind: 'organisation', url: 'https://www.blender.org'}]},
    'mcguire/computer-graphics-archive': {label: 'McGuire Computer Graphics Archive', authors: [{name: 'Morgan McGuire', role: 'author', kind: 'person', url: 'https://casual-effects.com/data/'}]},
    'quaternius/universal-animation-library': {label: 'Universal Animation Library', authors: [{name: 'Quaternius', role: 'author', kind: 'person', url: 'https://quaternius.com'}]},
    'kenney/furniture-kit': {label: 'Furniture Kit', authors: [{name: 'Kenney', role: 'author', kind: 'organisation', url: 'https://kenney.nl'}]},
    'elbolilloduro/characters-psx': {label: 'PSX characters', authors: [{name: 'elbolilloduro', role: 'author', kind: 'person', url: 'https://elbolilloduro.itch.io'}]},
    'copernicus/copernicus-dem': {label: 'Copernicus DEM (global digital elevation model)', authors: [{name: 'European Space Agency (Copernicus)', role: 'author', kind: 'organisation', url: 'https://registry.opendata.aws/copernicus-dem/'}]},
    'cnig/centro-de-descargas': {label: 'CNIG download centre (Spain\'s national geographic data)', authors: [{name: 'Instituto Geográfico Nacional (CNIG)', role: 'author', kind: 'organisation', url: 'https://centrodedescargas.cnig.es/'}]},
    'carla-simulator/carla': {label: 'CARLA simulator (its maps and assets)', authors: [{name: 'CARLA Team (CVC, UAB)', role: 'author', kind: 'organisation', url: 'https://carla.org'}]},
    'intel/sponza': {label: 'Intel Sponza (2022)', authors: [{name: 'Intel', role: 'author', kind: 'organisation', url: 'https://www.intel.com'}]},
}
/** Short links, resolved (skfb.ly answers scripts with a page, not its redirect; resolved with curl, 2026-12-25) */
const SHORT_LINKS = {'https://skfb.ly/pKNCK': 'https://sketchfab.com/3d-models/am26-f1-25f1-2026-dlc-cbb8d4752e6d42b98b5a3eb23e4831a4'}
/** A third-party original's row: {source, name, label, kind: 'link', resource type} from its URL */
async function originRow(o) {
    let u = new URL(o.url)
    if (SHORT_LINKS[o.url]) u = new URL(SHORT_LINKS[o.url])
    const host = u.hostname.replace(/^www\./, '')
    const parts = u.pathname.split('/').filter(Boolean)
    const base = {kind: 'link', link: true, url: o.url, license: o.license, authors: [{name: o.maker ?? host, role: 'author', kind: /\b(studio|inc|llc|nvidia|intel|epic|amazon|blender|kenney|quaternius|nasa|ign|instituto|copernicus|esa|id software|carla|virtua|google|renderpeople|three\.js|mirada)\b/i.test(o.maker ?? '') ? 'organisation' : 'person'}], tags: ['original']}
    if (host === 'sketchfab.com' || host === 'skfb.ly') {
        const uid = /([0-9a-f]{32})\/?$/.exec(u.pathname)?.[1]
        const api = uid ? await cachedJson(`https://api.sketchfab.com/v3/models/${uid}`) : {}
        const thumbs = (api.thumbnails?.images ?? []).filter(i => i.width <= 1100).sort((a, b) => b.width - a.width)
        const name = slug(api.slug ?? (parts.at(-1)?.replace(/-?[0-9a-f]{32}$/, '') || api.name || uid))
        return {...base, source: 'sketchfab', name, label: api.name ?? o.maker, url: api.viewerUrl ?? o.url, source_url: api.viewerUrl ?? o.url,
            authors: api.user ? [{name: api.user.displayName || api.user.username, role: 'author', kind: 'person', url: api.user.profileUrl}] : base.authors,
            resource: 'asset-pack', thumb: thumbs[0]?.url, sketchfab: {uid, license: api.license?.slug, label: api.license?.label}}
    }
    if (host === 'fab.com') return {...base, source: 'megascans', resource: 'asset-pack'}
    if (host === 'overtake.gg') return {...base, source: 'overtake', name: slug(parts.at(-1).replace(/\.\d+$/, '')), resource: 'asset-pack'}
    if (host === 'poly.pizza') return {...base, source: 'poly-pizza', name: slug(parts.at(-1)), resource: 'asset-pack'}
    if (host === 'github.com') {
        const [owner, repo, kind, ref, ...file] = parts
        const stem = slug(file.at(-1)?.replace(/\.[^.]+$/, '') ?? repo)
        const raw = kind === 'blob' ? `https://raw.githubusercontent.com/${owner}/${repo}/${ref}/${file.join('/')}` : undefined
        // the makers' own repos, by the source they are in the catalog: three.js's example files, Kenney's starter kits
        if (owner === 'mrdoob' && repo === 'three.js') return {...base, source: 'threejs', name: stem, resource: 'repo', raw}
        if (owner === 'KenneyNL') return {...base, source: 'kenney', name: slug(`${repo.replace(/^Starter-Kit-/i, 'starter-kit-')}-${stem}`), resource: 'repo', raw, kit: slug(`kenney-${repo}`)}
        if (owner === 'NVlabs') return {...base, source: 'nvidia', name: slug(`${repo}-${stem}`), label: `${repo}: ${file.join('/')}`, resource: 'repo', raw}
        if (owner === 'id-Software') return {...base, source: 'id-software', name: slug(repo), label: `${repo} (id Software's source release)`, resource: 'repo'}
        if (kind === 'blob') return {...base, source: slug(owner), name: slug(`${repo}-${stem}`), resource: 'repo', raw}
        return {...base, source: slug(owner), name: slug(repo), resource: 'repo'}
    }
    if (host === 'developer.nvidia.com') return {...base, source: 'nvidia-orca', name: slug(parts.at(-1)), resource: 'asset-pack'}
    if (host === 'intel.com') return {...base, source: 'intel', name: 'sponza', resource: 'asset-pack'}
    if (host === 'casual-effects.com') return {...base, source: 'mcguire', name: 'computer-graphics-archive', resource: 'asset-pack'}
    if (host === 'blender.org') return {...base, source: 'blender', name: 'demo-files', resource: 'asset-pack'}
    if (host === 'svs.gsfc.nasa.gov') return {...base, source: 'nasa', name: `svs-${parts.at(-1)}`, label: `NASA Scientific Visualization Studio: ${parts.at(-1)}`, resource: 'dataset'}
    if (host === 'registry.opendata.aws') return {...base, source: 'copernicus', name: 'copernicus-dem', resource: 'dataset'}
    if (host === 'centrodedescargas.cnig.es') return {...base, source: 'cnig', name: 'centro-de-descargas', resource: 'dataset'}
    if (host === 'kenney.nl') return {...base, source: 'kenney', name: slug(parts.at(-1)), resource: 'asset-pack'}
    if (host === 'quaternius.com' || (host === 'opengameart.org' && /universal-animation-library$/.test(u.pathname)))
        return {...base, source: 'quaternius', name: 'universal-animation-library', resource: 'asset-pack', url: 'https://quaternius.com/packs/universalanimationlibrary.html'}
    if (host === 'elbolilloduro.itch.io') return {...base, source: 'elbolilloduro', name: slug(parts.at(-1)), resource: 'asset-pack'}
    if (host === 'simracerstr.net') return {...base, source: 'simracerstr', name: slug(`topic-${u.searchParams.get('t')}`), resource: 'asset-pack'}
    if (host === 'low-sun-five.vercel.app') return undefined // the asset itself (Wreck Arena's Low Sun coupe)
    return {...base, source: slug(host.split('.').slice(-2, -1)[0]), name: slug(parts.join('-') || host), resource: 'asset-pack'}
}

/** The external files a GLB names (images and buffers that aren't in it or data: URIs), from its JSON chunk (range reads, cached) */
async function glbUris(url) {
    const file = path.join(args.cache, 'glb-' + crypto.createHash('sha256').update(url).digest('hex').slice(0, 20) + '.json')
    if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'))
    let uris = []
    try {
        // a host that ignores the range sends the whole file (200, not 206): the chunk is read from it
        const first = await fetch(url, {headers: {...UA, range: 'bytes=0-19'}})
        const head = Buffer.from(await first.arrayBuffer())
        if (head.readUInt32LE(0) === 0x46546c67) {
            const length = head.readUInt32LE(12)
            const body = first.status === 206 ? Buffer.from(await (await fetch(url, {headers: {...UA, range: `bytes=20-${19 + length}`}})).arrayBuffer()) : head.subarray(20)
            const json = JSON.parse(body.subarray(0, length).toString('utf8'))
            uris = [...json.images ?? [], ...json.buffers ?? []].map(x => x.uri).filter(u => u && !/^data:/.test(u)).map(decodeURIComponent)
        }
    } catch { /* not a GLB we can read: none */ }
    fs.writeFileSync(file, JSON.stringify(uris))
    return uris
}

/** Whether a URL answers 404 or 410 (a HEAD, cached) */
async function gone(url) {
    const file = path.join(args.cache, 'head-' + crypto.createHash('sha256').update(url).digest('hex').slice(0, 20) + '.json')
    if (!fs.existsSync(file)) fs.writeFileSync(file, JSON.stringify((await fetch(url, {method: 'HEAD', headers: UA})).status))
    return [404, 410].includes(JSON.parse(fs.readFileSync(file, 'utf8')))
}

// ---- convert ----

const groups = new Map() // group → {entries: [], page, stats}
const originals = new Map() // key → entry
const uses = new Map() // page key → Set of keys
const problems = []
const names = new Map() // source/name → label (unique)
const addUse = (page, key, r) => { if (!page || r?.loaded_by_page === false) return; if (!uses.has(page)) uses.set(page, new Set()); uses.get(page).add(key) }
const group = g => { if (!groups.has(g)) groups.set(g, {entries: [], stats: {}}); return groups.get(g) }
const count = (g, k) => { const s = group(g).stats; s[k] = (s[k] ?? 0) + 1 }

/** The name of a row: the prefix and the file's stem (its folder too when the stem says nothing, or the name is taken) */
function nameOf(ctx, r) {
    const prefix = ctx.prefix ? ctx.prefix + '-' : ''
    let segs = []
    try { segs = decodeURIComponent(new URL(r.url).pathname).split('/').filter(Boolean) } catch { /* no url */ }
    const stem = (segs.at(-1) ?? slug(r.label)).replace(/(\.[A-Za-z0-9]+)+$/, '').replace(/-[0-9a-f]{8,16}$/i, '')
    const tries = []
    if ((!segs.length || /\.bin$/.test(segs.at(-1) ?? '')) && r.path) segs = r.path.split('/').filter(Boolean) // a pack: the file's own path
    let pstem = (segs.at(-1) ?? '').replace(/(\.[A-Za-z0-9]+)+$/, '')
    // a material is named by its set, not its first map (rusty_metal_02_albedo → rusty_metal_02); a cube map by its folder
    if (r.kind === 'material') pstem = pstem.replace(/[_-](albedo|basecolou?r|diffuse|diff|col|color|colour|normal|nrm|nor|nor_gl|normal_gl|orm|arm|arh|rough(ness)?|metal(ness)?|ao|height|disp)(-[A-Za-z0-9_-]{8})?$/i, '').replace(/^(normal|orm|albedo|color|basecolor)[_-]/i, '')
    if (/^(px|posx)$/i.test(pstem) && segs.length > 1) { pstem = segs.at(-2); segs = segs.slice(0, -1) }
    const s0 = slug(pstem || stem)
    if (!GENERIC.has(s0) && s0) tries.push(s0)
    for (let i = 2; i <= Math.min(4, segs.length); i++) tries.push(slug(segs.slice(-i).join('-').replace(/(\.[A-Za-z0-9]+)+$/, '')))
    tries.push(slug(r.label))
    for (const t of tries) {
        const n = (prefix + t).slice(0, 160).replace(/[-.]+$/, '')
        const key = `${ctx.source}/${n}`
        if (!names.has(key) && !(byKey.has(key))) return n
    }
    for (let i = 2; ; i++) {
        const n = `${prefix}${tries[0] ?? slug(r.label)}-${i}`
        if (!names.has(`${ctx.source}/${n}`) && !byKey.has(`${ctx.source}/${n}`)) return n
    }
}

/** An alt file of a row (linked where the source has it): its format, and a variant when the format is taken */
function altFiles(list, mainFormat, mainUrl) {
    const taken = new Set([`${mainFormat}|`])
    // a file once (a pack's members share its URL: the pack is one file), and at most 99 besides the default (the Worker
    // takes 100 files an asset; the inventory's metadata keeps the count)
    const seen = new Set(mainUrl ? [stripQuery(mainUrl)] : [])
    list = list.filter(f => !seen.has(stripQuery(f.url)) && seen.add(stripQuery(f.url))).slice(0, 99)
    // a variant is lower case letters, digits, dots and dashes (catalog-tables TOKEN)
    const token = v => v.replace(/_/g, '-').replace(/[^a-z0-9.+-]/g, '-').replace(/-{2,}/g, '-').replace(/^[^a-z0-9]+/, '').slice(0, 40).replace(/[-.]+$/, '')
    return list.map(f => {
        const format = (f.format && f.format !== 'bin.gz' ? f.format : extOf(f.url)) ?? 'bin'
        let variant
        if (taken.has(`${format}|`)) {
            const p = decodeURIComponent(new URL(f.url).pathname).split('/').filter(Boolean)
            for (let i = 1; i <= p.length; i++) {
                const v = token(slug(p.slice(-i).join('-').replace(/\.[A-Za-z0-9]+$/, '')))
                if (v && !taken.has(`${format}|${v}`)) { variant = v; break }
            }
            for (let i = 2; !variant; i++) if (!taken.has(`${format}|file-${i}`)) variant = `file-${i}`
        }
        taken.add(`${format}|${variant ?? ''}`)
        return {format, ...variant ? {variant} : {}, url: f.url, ...f.size ? {size: f.size} : {}, label: f.label ?? decodeURIComponent(f.url.split('/').pop().split('?')[0])}
    })
}

// the exports of the code-built models (page-assets/exports): their a/ URLs, by name
const exportsByName = new Map((args.exports && fs.existsSync(args.exports) ? JSON.parse(fs.readFileSync(args.exports, 'utf8')) : []).map(e => [e.name, e]))
const EXPORT_NAMES = {'Spring Falls tile': 'tile_falls', 'Peaks jeep': 'peaks-jeep', 'Peaks monster truck': 'peaks-monster-truck', 'Peaks dune buggy': 'peaks-dune-buggy', 'Peaks tractor': 'peaks-tractor',
    'Peaks barn and silo': 'peaks-barn-and-silo', 'Peaks mine headframe': 'peaks-mine-headframe', 'Peaks oil storage tank': 'peaks-oil-storage-tank',
    'Peaks stylised trees (round, pine, birch, cactus, acacia, cypress, dead snag)': 'peaks-stylised-trees', 'Peaks plank bridge': 'peaks-plank-bridge',
    'Peaks fences, hay bales, rock stacks, mine rails': 'peaks-fences-hay-rocks-rails', 'Peaks coin and fuel can': 'peaks-coin-and-fuel-can', 'SOMA wooden mannequin': 'soma-mannequin'}

const notImported = [] // what has no row, and why
const restrictedNote = r => `restricted (owner's decision ${DATE}): threepipe hosts a processed copy for its game at ${r.url}, not for redistribution and not offered here; this row links the original`

for (let r of inventory) {
    const ctx = ctxOf(r)
    const g = ctx.group
    count(g, `verdict:${r.verdict}`)
    // an exact copy of a catalog row: a `uses` link from its page
    const existing = r.verdict === 'skip' ? r.existing_key : r.url && keyOfUrl.get(stripQuery(r.url))
    if (existing) {
        if (!byKey.has(existing)) {
            const res = await fetch(`${args.api}/api/v1/catalog/assets/${existing}`, {headers: UA})
            if (!res.ok) problems.push(`${r.page ?? r.project}: ${r.label}: its catalog row ${existing} answers ${res.status}`)
        }
        addUse(ctx.page, existing, r)
        count(g, r.verdict === 'skip' ? 'uses:existing' : 'uses:existing-by-url')
        if (!ctx.page) notImported.push({group: g, label: r.label, why: `an exact copy of ${existing}; ${r.project} is not a page, so no uses link`})
        continue
    }
    if (!r.url && !r.needs_export) { problems.push(`${g}: ${r.label}: no url`); continue }

    const license = r.license
    if (!validSpdx(license)) problems.push(`${g}: ${r.label}: licence ${license} is not SPDX`)
    const own = isOwnWork(r)
    const authors = normAuthors(r.authors)
    const ai = authors.filter(a => a.kind === 'ai')
    const lc = {state: r.license_check.state === 'existing-row' ? 'unchecked' : r.license_check.state, candidates: r.license_check.candidates ?? [license],
        evidence: normEvidence(r.license_check.evidence), note: r.license_check.note ?? null}
    if (!lc.evidence.length && r.license_check.evidence?.length && pageEvidence.has(r.page)) {
        lc.evidence = pageEvidence.get(r.page)
        lc.note = [lc.note, "evidence: the repo's own licence statement (the research's evidence for this asset was lost)"].filter(Boolean).join('. ')
    }
    // decisions 2 and 3: his works MIT; an AI-made one keeps its check open with the tool's terms
    let finalLicense = license
    if (own) {
        finalLicense = license === 'MIT AND CC0-1.0' ? license : license === 'Apache-2.0' && r.page === 'threepipe/motionbricks-park' ? license : 'MIT'
        if (ai.length) {
            for (const a of ai) if (AI_TERMS[a.name] && !lc.evidence.some(e => e.url === AI_TERMS[a.name].url)) lc.evidence.push(AI_TERMS[a.name])
            lc.note = [lc.note, `AI-made (${ai.map(a => a.name).join(', ')}) in Palash's project: the project's licence, MIT (owner's decision ${DATE}); the tool's terms are the evidence`].filter(Boolean).join('. ')
        } else if (finalLicense === 'Apache-2.0') {
            lc.state = 'checked'
            lc.note = [lc.note, `owner's decision ${DATE}: Apache-2.0, NVIDIA's SOMA rig (motionbricks LICENSE, NVIDIA RIG ASSETS)`].filter(Boolean).join('. ')
        } else {
            lc.state = 'checked'
            lc.note = [lc.note, OWNER_MIT(license)].filter(Boolean).join('. ')
        }
    }
    const kind = r.kind === 'animation' && !/\/animations\//.test(r.url ?? '') ? 'model' : r.kind // a node animation, not a skeletal clip
    const format = r.format && r.format !== 'bin.gz' ? r.format : extOf(r.url) ?? r.format
    const wip = []
    if (finalLicense === 'LicenseRef-unclear') wip.push(WIP.unclear)
    const custom = isCustom(r) || isPacked(r)
    if (custom) wip.push(WIP.custom)
    const origin = r.origin && typeof r.origin === 'object' ? r.origin : null
    const metadata = {license_check: lc, ...ctx.page ? {page: ctx.page} : {project: r.project},
        ...origin ? {origin: Object.fromEntries(Object.entries({url: isHttp(origin.url) ? origin.url : null, maker: origin.maker, license: origin.license}).filter(([, v]) => v))} : {},
        inventory: Object.fromEntries(Object.entries({verdict: r.verdict, path: r.path, notes: r.notes, size: r.size, files: r.files?.length > 1 ? r.files.length : undefined}).filter(([, v]) => v !== undefined && v !== null))}
    if (isPacked(r)) metadata.packing = 'served packed or sealed by its site (the inventory notes say how); linked as it is, never unpacked or decrypted'
    const relations = []
    // the original: a catalog row, a row of this inventory (later pass), or a third-party original's own row
    if (origin?.existing_key && byKey.has(origin.existing_key)) relations.push(['derived_from', origin.existing_key])
    else if (origin?.existing_key) {
        const res = await fetch(`${args.api}/api/v1/catalog/assets/${origin.existing_key}`, {headers: UA})
        if (res.ok) relations.push(['derived_from', origin.existing_key])
        else problems.push(`${g}: ${r.label}: origin ${origin.existing_key} answers ${res.status}`)
    }

    // decision 1: a restricted file we host for a game: a link row to its original
    const restricted = /^LicenseRef-(Fab-Standard-License|Sketchfab-Free-Standard)$/.test(license) && r.url?.startsWith(FILES)
    if (restricted) {
        const o = await originRow(origin)
        const key = `${o.source}/${o.name ?? slug(r.label)}`
        const name = o.name ?? slug(r.label.replace(/\s*\(.*\)$/, ''))
        lc.state = 'checked'
        lc.note = [lc.note, restrictedNote(r)].filter(Boolean).join('. ')
        const entry = {source: o.source, name, label: r.label, kind: 'link', link: true, url: origin.url, license, authors,
            source_url: origin.url, tags: normTags(r.tags), wip: WIP.restricted, ...o.thumb ? {thumb: o.thumb} : {},
            metadata: {...metadata, resource: {type: 'asset-pack'}}}
        names.set(key, r.label)
        group(g).entries.push(entry)
        addUse(ctx.page, key, r)
        count(g, 'row:restricted-link')
        count(g, `licence:${license}|${lc.state}`)
        continue
    }

    // a third-party original not in the catalog: its own row first, then derived_from it
    if (origin && !origin.existing_key && !relations.length) {
        const inInventory = origin.url && /github\.com\/brunosimon\/folio-2025\/blob\//.test(origin.url) ? origin.url.replace(/^.*\/blob\/[^/]+\//, '') : undefined
        if (inInventory) metadata.origin_path = inInventory // resolved after the pass (the bruno-simon-portfolio row of that file)
        else if (isProfile(origin.url)) {
            lc.note = [lc.note, `original: ${origin.maker ?? 'unknown'}${origin.url ? ` (${origin.url})` : ''}, the maker's page, not one asset: no original row`].filter(Boolean).join('. ')
            count(g, 'origin:profile')
        } else {
            const o = await originRow(origin)
            const holdable = o?.raw && /^(CC0-1\.0|MIT|Apache-2\.0|CC-BY-[0-9.]+)$/.test(origin.license ?? '') && !/\.usda?$/.test(o.raw)
            // the same file as the original (git blob hashes of the two repos): the row is the original itself
            const copyRaw = /^https:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)\/(.+)$/.exec(r.url ?? '')
            const og = holdable && /github\.com\/([^/]+)\/([^/]+)\/blob\/([^/]+)\/(.+)$/.exec(origin.url)
            if (copyRaw && og && await ghBlob(copyRaw[1], copyRaw[2], copyRaw[3], copyRaw[4]) === await ghBlob(og[1], og[2], og[3], og[4])) {
                metadata.same_as_original = origin.url
                r = {...r, url: o.raw, files: [{url: o.raw, format: r.format, size: r.size}], ctxOverride: {source: o.source, name: o.name, kit: o.kit}}
                count(g, 'origin:identical')
            } else if (o?.source === 'threejs' && ctx.source === 'threejs') {
                // the row itself is three.js's file (flatlands loads it from three.js's examples)
            } else if (o) {
                o.name ??= slug(r.label.replace(/\s*\(.*\)$/, ''))
                const key = `${o.source}/${o.name}`
                if (!originals.has(key) && !byKey.has(key)) {
                    const olc = {state: 'unchecked', candidates: [origin.license], evidence: o.sketchfab?.license ? [{url: `https://api.sketchfab.com/v3/models/${o.sketchfab.uid}`, says: `license: ${o.sketchfab.label ?? o.sketchfab.license}`}] : [],
                        note: `the original of a copy in ${ctx.page ?? r.project} (${r.label})`}
                    const owip = origin.license === 'LicenseRef-unclear' ? WIP.unclear : undefined
                    if (!validSpdx(origin.license)) problems.push(`original ${key}: licence ${origin.license} is not SPDX`)
                    const label = PACKS[key]?.label ?? o.label ?? r.label.replace(/\s*\((Endless Drive|decimated|.*copy).*\)$/i, '')
                    // a file of a repo whose licence lets us hold it: a row of its own kind with the file copied; else a link
                    originals.set(key, holdable ? {source: o.source, name: o.name, label, kind: r.kind, url: o.raw, license: origin.license, authors: o.authors,
                        source_url: origin.url, tags: ['original', ...o.kit ? [`kit:${o.kit}`] : []], ...owip ? {wip: owip} : {}, metadata: {license_check: olc}} :
                        {source: o.source, name: o.name, label, kind: 'link', link: true, url: o.url, license: origin.license, authors: PACKS[key]?.authors ?? o.authors,
                            source_url: o.source_url ?? o.url, tags: ['original'], ...owip ? {wip: owip} : {}, ...o.thumb ? {thumb: o.thumb} : {}, metadata: {license_check: olc, resource: {type: o.resource}}})
                } else if (originals.has(key)) originals.get(key).metadata.license_check.note += `; ${ctx.page ?? r.project} (${r.label})`
                if (byKey.has(key) && !originals.has(key)) count(g, 'origin:existing-by-name')
                relations.push(['derived_from', key])
                count(g, 'origin:row')
            }
        }
    }

    const source = r.ctxOverride?.source ?? (r.needs_export ? 'threepipe' : ctx.source)
    const exportName = EXPORT_NAMES[r.label]
    const name = r.ctxOverride?.name ?? exportName ?? nameOf({...ctx, source}, r)
    if (r.ctxOverride?.kit) r.tags = [...r.tags, `kit:${r.ctxOverride.kit}`]
    const key = `${source}/${name}`
    names.set(key, r.label)
    const common = {source, name, label: r.label, kind, license: finalLicense, authors, source_url: r.url ?? undefined, tags: normTags(r.tags),
        ...wip.length ? {wip: wip.join('; ')} : {}, ...relations.length ? {relations} : {}, metadata}
    count(g, `licence:${finalLicense}|${lc.state}`)

    // a code-built model: its export (page-assets/exports), else nothing to import yet
    if (r.needs_export) {
        const e = exportsByName.get(exportName)
        if (!e) { notImported.push({group: g, key, label: r.label, why: 'code-built: no GLB export (yet)'}); count(g, 'row:not-exported'); continue }
        metadata.export = {source: e.source, notes: e.notes}
        const pageUrl = byKey.get(ctx.page)?.url
        group(g).entries.push({...common, url: e.url, link: true, source_url: pageUrl ?? e.url, tags: [...common.tags, 'exported'],
            changes: `exported to GLB from the game's code (${e.source?.file ?? ''}${e.source?.function ? ' ' + e.source.function : ''}${e.source?.commit ? ` at ${e.source.commit}` : ''})`})
        addUse(ctx.page, key, r)
        count(g, 'row:export')
        continue
    }

    // a repo's folder, not a file (LanternTown's parametric library: renders only): a link row to it
    if (/^https:\/\/github\.com\/[^/]+\/[^/]+\/tree\//.test(r.url)) {
        group(g).entries.push({...common, kind: 'link', link: true, url: r.url, metadata: {...metadata, resource: {type: 'repo'}}})
        addUse(ctx.page, key, r)
        count(g, 'row:link-repo')
        continue
    }
    const onOurHost = r.url.startsWith(FILES + '/')
    const files = (r.files?.length ? r.files : [{url: r.url, format, size: r.size}]).filter(f => f.url)
    const mainIndex = Math.max(0, files.findIndex(f => stripQuery(f.url) === stripQuery(r.url)))
    const main = files[mainIndex]
    // a file the inventory lists on our host that isn't there (Endless Drive's pine_tree_01.bake.glb: 404) is no file of the row
    const others = []
    for (const [i, f] of files.entries()) if (i !== mainIndex && !(f.url.startsWith(FILES + '/') && await gone(f.url))) others.push(f)
    const dirOf = u => stripQuery(u).replace(/[^/]*$/, '')
    const hold = r.copy_allowed && !isPacked(r) // a custom format we may hold is copied too (wip); a packed or sealed file never

    // a material of map images: a threepipe material file of them (copied maps, or the source's where they are)
    if (kind === 'material' && files.every(f => /^(jpg|png|webp|ktx2|avif)$/.test(f.format ?? extOf(f.url) ?? ''))) {
        const maps = {}, alt = []
        for (const f of files) {
            const roles = mapRole(f.url)
            if (dirOf(f.url) === dirOf(main.url) && roles.length && roles.every(k => !maps[k])) for (const k of roles) maps[k] = f.url
            else alt.push(f)
        }
        // a map named for nothing (civic-granite.webp next to civic-granite-finish.webp): the colour, when none is
        if (!maps.color) {
            const plain = alt.find(f => dirOf(f.url) === dirOf(main.url) && !mapRole(f.url).length)
            if (plain) { maps.color = plain.url; alt.splice(alt.indexOf(plain), 1) }
        }
        if (!Object.keys(maps).length) problems.push(`${g}: ${r.label}: no map role in ${files.map(f => f.url.split('/').pop()).join(', ')}`)
        const dx = /(_dx|nor_dx|normaldx)/i.test(maps.normal ?? '')
        group(g).entries.push({...common, url: main.url, maps, ...dx ? {normal_dx: true} : {}, ...hold && !onOurHost ? {} : {link: true},
            ...alt.length ? {alt_files: altFiles(alt, extOf(main.url), main.url)} : {}})
        addUse(ctx.page, key, r)
        count(g, hold && !onOurHost ? 'row:copy-maps' : 'row:link-maps')
        continue
    }

    if (hold && !onOurHost) {
        // copied: the files next to a glTF/OBJ are its parts; any other file of the asset is linked where it is
        const sidecars = MULTI.has(format) ? others.filter(f => stripQuery(f.url).startsWith(dirOf(main.url))) : []
        // a GLB whose images are files next to it (FM1's optimised props): those files, from its JSON chunk
        if (format === 'glb') for (const uri of await glbUris(main.url)) if (!sidecars.some(f => f.url.endsWith('/' + uri))) sidecars.push({url: new URL(uri, main.url).href})
        const alt = others.filter(f => !sidecars.includes(f))
        const entry = {...common, url: main.url, ...sidecars.length ? {files: sidecars.map(f => decodeURIComponent(stripQuery(f.url).slice(dirOf(main.url).length)))} : {},
            ...alt.length ? {other_files: altFiles(alt, extOf(main.url) ?? format, main.url)} : {}}
        if (kind === 'environment' && others.length === 5 && /\/px\.jpg$/.test(main.url)) {
            entry.wip = [entry.wip, 'a cube map of six images: the viewer shows one of them'].filter(Boolean).join('; ')
            entry.files = others.map(f => decodeURIComponent(stripQuery(f.url).slice(dirOf(main.url).length)))
            delete entry.other_files
        }
        group(g).entries.push(entry)
        addUse(ctx.page, key, r)
        count(g, 'row:copy')
        continue
    }
    // linked: on our host (read where it is), or the source's file, not fetched
    group(g).entries.push({...common, url: main.url, link: true, ...onOurHost ? {} : {fetch: false, format: format === 'bin.gz' ? 'gz' : (format ?? extOf(main.url)), ...r.size ? {size: r.size} : main.size ? {size: main.size} : {}},
        ...others.length ? {alt_files: altFiles(others, format, main.url)} : {}})
    addUse(ctx.page, key, r)
    count(g, onOurHost ? 'row:link-ours' : 'row:link')
}

// copies of an original that is a row of this inventory (by its path in the source repo)
const allEntries = [...groups.values()].flatMap(x => x.entries)
for (const e of allEntries) {
    const p = e.metadata?.origin_path
    if (!p) continue
    const target = allEntries.find(x => x.metadata?.inventory?.path === p && x !== e)
    if (target) (e.relations ??= []).push(['derived_from', `${target.source}/${target.name}`])
    else problems.push(`${e.source}/${e.name}: its original ${p} is no row`)
    delete e.metadata.origin_path
}

// animations: each plays on its rig's reference model (Mesh2Motion: assets/<rig>/model.glb), the rig a tag of both
for (const e of allEntries) {
    const m = /\/static\/assets\/([^/]+)\//.exec(e.url ?? '')
    if (!m || !/mesh2motion/.test(e.url)) continue
    e.tags = [...new Set([...e.tags, `rig:mesh2motion-${slug(m[1])}`])]
    if (e.kind === 'animation') {
        const model = allEntries.find(x => x.kind === 'model' && x.url?.endsWith(`/static/assets/${m[1]}/model.glb`))
        if (model) (e.relations ??= []).push(['preview_on', `${model.source}/${model.name}`])
        else problems.push(`${e.source}/${e.name}: no model of rig ${m[1]} to preview on`)
    }
}
for (const e of allEntries) if (e.kind === 'animation' && !(e.relations ?? []).some(([r]) => r === 'preview_on')) problems.push(`${e.source}/${e.name}: an animation with no model to preview on`)

// ---- write ----

const write = (file, list) => { if (!args.dry) fs.writeFileSync(path.join(LISTS, file), JSON.stringify(list, null, 1) + '\n') }
const ABOUT = g => `The assets of ${g} (https://files.threepipe.org/a/ebc3bde5/catalog-page-assets-inventory-2026-12-25.json, scripts/sample-assets/page-assets/inventory-lists.mjs): each a row, its licence the SPDX id or LicenseRef-unclear (wip), metadata.license_check on every row; copied to an a/ folder where the licence allows it, else linked where the source has it (fetch: false); the page uses them (its list's relations). Generated: edit the inventory or the script, not this file.`
const summary = []
for (const [g, {entries, stats}] of [...groups].sort()) {
    if (entries.length) write(`page-assets-${g}.json`, {about: ABOUT(g), assets: entries})
    summary.push({group: g, rows: entries.length, ...stats})
}
write('page-assets-originals.json', {about: `Third-party originals of copies the pages use, which the catalog had no row of (https://files.threepipe.org/a/ebc3bde5/catalog-page-assets-inventory-2026-12-25.json): link rows to where each is published (we hold no file of them), the copies derived_from them. Generated by scripts/sample-assets/page-assets/inventory-lists.mjs.`,
    assets: [...originals.values()].sort((a, b) => `${a.source}/${a.name}`.localeCompare(`${b.source}/${b.name}`))})

// the pages' uses links: in the lists their rows are built from (merged with the relations they have)
const pageRelations = {}
for (const [page, keys] of uses) pageRelations[page] = [...keys].sort().map(k => ['uses', k])
// other generated lists' uses links of the pages (`page_relations`: the game asset archive's projects), merged
for (const f of fs.readdirSync(LISTS).filter(n => n.endsWith('.json') && !n.startsWith('page-assets-'))) {
    const extra = JSON.parse(fs.readFileSync(path.join(LISTS, f), 'utf8')).page_relations
    for (const [page, rel] of Object.entries(extra ?? {})) {
        const have = new Set((pageRelations[page] ?? []).map(([r, k]) => `${r}|${k}`))
        pageRelations[page] = [...pageRelations[page] ?? [], ...rel.filter(([r, k]) => !have.has(`${r}|${k}`))]
    }
}
// as the list's `relations` by name (build-catalog adds them to the entry's own): this script owns that field, so a rerun
// replaces what it wrote and the entries' hand-written relations stay
for (const file of ['web-pages.json', 'own-pages.json', 'procedural-scenes.json']) {
    const list = JSON.parse(fs.readFileSync(path.join(LISTS, file), 'utf8'))
    // the entries' names, and the manifest's rows (procedural-scenes: the worlds page is its gallery)
    const keys = new Set(list.assets.filter(a => a.name).map(a => `${a.source ?? list.source}/${a.name}`))
    if (file === 'procedural-scenes.json') keys.add('threepipe/worlds')
    const relations = {}
    for (const key of Object.keys(pageRelations).filter(k => keys.has(k))) {
        const own = list.assets.find(a => `${a.source ?? list.source}/${a.name}` === key)?.relations ?? []
        const have = new Set(own.map(([r, k]) => `${r}|${k}`))
        relations[key.split('/')[1]] = pageRelations[key].filter(([r, k]) => !have.has(`${r}|${k}`))
        delete pageRelations[key]
    }
    list.relations = relations
    write(file, list)
}
for (const page of Object.keys(pageRelations)) problems.push(`page ${page}: no list entry to add its ${pageRelations[page].length} uses links to`)
for (const [page, keys] of uses) if (keys.size > 500) problems.push(`page ${page}: ${keys.size} uses links, the Worker takes up to 500 from one asset`)

const out = {summary, originals: originals.size, uses: Object.fromEntries([...uses].map(([p, k]) => [p, k.size])), notImported, problems}
fs.writeFileSync(path.join(args.cache, 'summary.json'), JSON.stringify(out, null, 1))
console.log(JSON.stringify({groups: summary.length, rows: summary.reduce((n, s) => n + s.rows, 0), originals: originals.size, uses: out.uses}, null, 0))
console.log('not imported:', notImported.length, '\nproblems:', problems.length ? '\n  ' + problems.join('\n  ') : 'none')
