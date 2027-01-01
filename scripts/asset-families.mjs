// One list of what we make. A family is a thing (a garage door, an oak); the inventory (scripts/asset-inventory.mjs) has
// one entry for each, and every model we make is a version of one. Look here before making anything:
//
//   npm run assets:families -- find garage door             what there is: families, their models, who is on it
//   npm run assets:families -- claim garage-door --by <you> --where <PR or page>   say that you make it
//   npm run assets:families -- release garage-door --by <you>                      and that you don't any more
//   npm run assets:families -- add tree-root --under ground-details --name "Tree root" --by <you>   a thing that is missing
//   npm run assets:families -- submit <rows.json> --by <you> [--apply]             finished models, to be reviewed
//   npm run assets:families -- project <list.json> --by <you>                      a project's own list, item by item
//   npm run assets:families -- approve <model…> --by Palash --apply                only when Palash said so
//   npm run assets:families -- board                                               writes the page again
//
// submit: {rows: [...]}, catalog rows as scripts/sample-assets makes them (catalog.json), each with a `family`. They are
// written to the catalog with the status `pending`: staff see them, the public lists don't. Approved, they are `ok`.
// Without --apply, submit and approve only check and say what they would do.
// The page: https://files.threepipe.org/p/asset-inventory/board.html (every command that changes something writes it).
// The key: TP_CLOUD_KEY from the environment or ~/.config/threepipe-cloud/.env (staff, for submit and approve).
import fs from 'node:fs'
import path from 'node:path'
import {parseArgs} from 'node:util'
import {pathToFileURL} from 'node:url'
import {edit, fetchLive, findKey, put, readKey} from './asset-inventory.mjs'

/** Needs the repository's packages (npm install): loaded for submit and approve only, the other commands need none */
const tables = () => import('./sample-assets/catalog-tables.mjs')

const API = (process.env.TP_CLOUD_API || 'https://cloud.threepipe.org').replace(/\/+$/, '')
const SOURCE = 'threepipe'
const BOARD = 'https://files.threepipe.org/p/asset-inventory/board.html'

// ---- reading

/** The families of an inventory: id → {node, path: [names of its groups], in: id of its group} */
export function familiesOf(doc) {
    const out = new Map()
    const walk = (n, at, group) => n.children ? n.children.forEach(c => walk(c, [...at, n.name], n.id)) : out.set(n.id, {node: n, path: at, in: group})
    doc.library.forEach(n => walk(n, []))
    return out
}

/** Its groups: {id, name, in: id of the group around it} */
export function groupsOf(doc) {
    const out = [], walk = (n, group) => { if (n.children) { out.push({id: n.id, name: n.name, in: group}); n.children.forEach(c => walk(c, n.id)) } }
    doc.library.forEach(n => walk(n))
    return out
}

/**
 * Where each family stands, from the inventory and our catalog rows (`models`: {name, status, thumb_url?, label?}):
 * `catalog` (a model of it is listed), `review` (one waits for Palash), `making` (claimed, or made in a project that has
 * not handed it in), `wanted`. Worked out, never typed.
 */
export function stand(doc, models) {
    const byName = new Map(models.map(m => [m.name, m]))
    const projects = new Map()
    for (const p of doc.projects || []) {
        const made = p.made && new Set(p.made)
        for (const [item, family] of Object.entries(p.items)) {
            if (!projects.has(family)) projects.set(family, [])
            projects.get(family).push({project: p.id, item, made: !made || made.has(item)})
        }
    }
    return [...familiesOf(doc)].map(([id, {node, path: at}]) => {
        const own = (node.models || []).map(n => byName.get(n)).filter(Boolean)
        const elsewhere = projects.get(id) || []
        const state = own.some(m => ['ok', 'wip'].includes(m.status)) ? 'catalog' : own.some(m => m.status === 'pending') ? 'review'
            : node.claim || elsewhere.some(e => e.made) ? 'making' : 'wanted'
        return {id, name: node.name, path: at, state, variants: node.variants || [], claim: node.claim, models: own, projects: elsewhere}
    })
}

/** The families whose id, name, variants, models or project items have every word, the closest first */
export function find(stands, words) {
    const want = words.join(' ').toLowerCase().split(/[\s_-]+/).filter(Boolean).map(w => w.length > 3 ? w.replace(/s$/, '') : w)
    const has = (text, w) => text.toLowerCase().includes(w)
    return stands.map(s => {
        const name = s.id + ' ' + s.name, all = [name, ...s.variants, ...s.models.map(m => `${m.name} ${m.label ?? ''}`), ...s.projects.map(p => p.item)].join(' ')
        return {s, score: want.every(w => has(name, w)) ? 2 : want.every(w => has(all, w)) ? 1 : 0}
    }).filter(x => x.score).sort((a, b) => b.score - a.score || a.s.name.length - b.s.name.length).map(x => x.s)
}

const live = async() => JSON.parse(await fetchLive())

/** Our rows of the catalog; the ones that wait for review only with a key */
async function catalogModels(key) {
    const out = []
    for (const status of ['ok', 'wip', ...key ? ['pending'] : []]) {
        for (let cursor; ;) {
            const q = new URLSearchParams({source: SOURCE, kind: 'model', status, limit: '100', fresh: String(Date.now()), ...cursor ? {cursor} : {}})
            const res = await fetch(`${API}/api/v1/catalog/assets?${q}`, {headers: key ? {authorization: `Bearer ${key}`} : {}})
            if (!res.ok) throw new Error(`catalog ${status}: ${res.status} ${(await res.text()).slice(0, 200)}`)
            const page = await res.json()
            out.push(...page.items.map(({name, label, status: s, url, thumb_url, triangles}) => ({name, label, status: s, url, thumb_url, triangles})))
            if (!(cursor = page.next)) break
        }
    }
    return out
}

// ---- changing

const familyOr = (doc, id) => {
    const f = familiesOf(doc).get(id)
    if (!f) throw new Error(`no family "${id}": look with find, or add it`)
    return f.node
}

/** Puts a claim on a family; refuses when someone else has it */
export function claim(doc, id, {by, where, date}) {
    const node = familyOr(doc, id)
    if (node.claim && node.claim.by !== by) throw new Error(`${id} is claimed by ${node.claim.by} since ${node.claim.date} (${node.claim.where}): ask them, or take another`)
    node.claim = {by, where, date}
}

/** Takes a claim off: only its own, so nobody gets past someone else's by releasing it */
export function release(doc, id, by) {
    const node = familyOr(doc, id)
    if (!node.claim) throw new Error(`nobody has claimed ${id}`)
    if (node.claim.by !== by) throw new Error(`${id} is claimed by ${node.claim.by}: only they release it`)
    delete node.claim
}

/** A new family under a group; refuses an id, or a name, that is there already */
export function add(doc, {id, under, name, variants}) {
    const all = familiesOf(doc)
    const like = [...all.values()].find(f => f.node.id === id || f.node.name.toLowerCase() === name.toLowerCase())
    if (like) throw new Error(`there is ${like.node.id} (${like.node.name}) already`)
    const groups = new Map(), walk = n => { if (n.children) { groups.set(n.id, n); n.children.forEach(walk) } }
    doc.library.forEach(walk)
    if (!groups.has(under)) throw new Error(`no group "${under}". Groups: ${[...groups.keys()].join(' ')}`)
    groups.get(under).children.push({id, name, ...variants?.length ? {variants} : {}})
}

/** A project's own list, in place of its last one; where its pictures are stays when it is not said again */
export function setProject(doc, p) {
    const before = doc.projects?.find(x => x.id === p.id)
    doc.projects = [...(doc.projects || []).filter(x => x !== before), {...before?.picture ? {picture: before.picture} : {}, ...p}]
}

/** Links models to their families ([{name, family}]), and takes the claims of `by` on them off */
export function link(doc, rows, by) {
    const all = familiesOf(doc)
    for (const {name, family} of rows) {
        const node = familyOr(doc, family)
        for (const {node: other} of all.values()) if (other !== node && other.models?.includes(name)) other.models = other.models.filter(m => m !== name)
        node.models = [...new Set([...node.models || [], name])].sort()
        if (node.claim?.by === by) delete node.claim
    }
}

/** The row with the file at its url as the default one: the file list of a row (metadata.files) need not say it */
function withDefault(row) {
    let metadata = row.metadata ?? {}
    try { if (typeof metadata === 'string') metadata = JSON.parse(metadata) } catch { return row } // toAsset says it
    const files = metadata.files?.length ? metadata.files : [{format: row.url?.split(/[?#]/)[0].split('.').pop(), url: row.url, size: row.size, triangles: row.triangles}]
    return {...row, metadata: JSON.stringify({...metadata, files: files.map(({is_default: _, ...f}) => ({...f, default: f.url === row.url}))})}
}

/** The rows of a submission of `by` as catalog assets that wait for review, and what is wrong with them */
export async function pending(rows, families, by) {
    const {toAsset} = await tables()
    const problems = [], assets = [], seen = new Set()
    for (const {family, ...row} of rows) {
        const {asset, problems: p} = toAsset(withDefault({source: SOURCE, kind: 'model', ...row}))
        if (!family) p.push('no family: which thing is it? (find, or add)')
        else if (!families.has(family)) p.push(`no family "${family}"`)
        else {
            // one that is in the family already may be sent again, better, whoever makes another now
            const {claim: c, models} = families.get(family).node
            if (c && c.by !== by && !models?.includes(row.name)) p.push(`${family} is claimed by ${c.by} (${c.where}): ask them first`)
        }
        if (asset.source !== SOURCE) p.push(`source ${asset.source}: only our own models have a family`)
        if (asset.kind !== 'model') p.push(`is ${asset.kind}: only models have a family`)
        if (!row.thumb_url) p.push('no picture (thumb_url): it is reviewed by it')
        if (seen.has(row.name)) p.push('twice')
        seen.add(row.name)
        problems.push(...p.map(x => `${row.name}: ${x}`))
        assets.push({...asset, status: 'pending'})
    }
    return {assets, problems}
}

/**
 * Why a submission can't have the name of this catalog asset (undefined: there is none), or '': a write replaces the whole
 * row, whatever it is, so only a model that still waits for review may be sent again
 */
export function taken(asset) {
    if (!asset || asset.kind === 'model' && asset.status === 'pending') return ''
    return `the catalog has this name already (${asset.kind}, ${asset.status}): a new version needs another name`
}

/** One of our assets in the catalog, of any kind and status, or undefined */
async function inCatalog(name, key) {
    const res = await fetch(`${API}/api/v1/catalog/assets/${SOURCE}/${encodeURIComponent(name)}?fresh=${Date.now()}`, {headers: {authorization: `Bearer ${key}`}})
    if (res.status === 404) return undefined
    if (!res.ok) throw new Error(`catalog ${name}: ${res.status}`)
    return res.json()
}

/** A catalog asset as the API gives it, as the API takes it */
export function asWritten(a) {
    const {kind, source, name, label, license, source_url, url, thumb_url, video_url, size, triangles, poly, tags, authors, commercial, attribution, metadata, files, parts} = a
    return {kind, source, name, label, license, source_url, url, thumb_url, video_url, size, triangles, poly, tags, authors, commercial, attribution, metadata, files, parts}
}

// ---- the page

/**
 * Writes board.html, until it shows the newest list: two people can change the list at once, and the page of the slower
 * one must not stay over the page of the other. `read` gives the live list, `write` writes the page of one.
 */
export async function publishNewest(read, write) {
    for (let doc = await read(), i = 0; i < 6; i++) {
        await write(doc)
        const now = await read()
        if (now.revision === doc.revision) return
        doc = now
    }
}
const board = key => publishNewest(live, doc => writeBoard(doc, key))

/** The page: every family, where it stands and its pictures */
async function writeBoard(doc, key) {
    const stands = stand(doc, await catalogModels(key)), at = familiesOf(doc)
    const data = {
        revision: doc.revision, updated: doc.updated,
        projects: (doc.projects || []).map(({id, name, by, list, picture}) => ({id, name, by, list, picture})),
        outside: (doc.outside || []).reduce((n, o) => n + o.models.length, 0),
        groups: groupsOf(doc),
        games: (doc.genres || []).map(({id, name, about, needs, signature, games}) => ({id, name, about, needs, signature: signature || [], games: games.map(g => g.name)})),
        families: stands.map(({path: _, ...s}) => ({...s, in: at.get(s.id).in, uses: at.get(s.id).node.uses, models: s.models.map(m => ({n: m.name, l: m.label, s: m.status, t: m.thumb_url, u: m.url}))})),
    }
    const page = fs.readFileSync(path.join(import.meta.dirname, 'asset-families.html'), 'utf8')
        .replace('/*DATA*/null', () => JSON.stringify(data).replace(/</g, '\\u003c'))
    const res = await put(key, 'board.html', page, 'text/html; charset=utf-8')
    if (!res.ok) throw new Error(`board.html: ${res.status}`)
    const n = state => stands.filter(s => s.state === state).length
    await put(key, 'agents.md', fs.readFileSync(path.join(import.meta.dirname, 'asset-families.md'), 'utf8'), 'text/markdown; charset=utf-8')
    console.log(`${n('catalog')} in the catalog, ${n('review')} to review, ${n('making')} being made, ${n('wanted')} wanted: ${BOARD}`)
}

// ---- commands

const line = s => `${s.id.padEnd(24)} ${{catalog: 'in the catalog', review: 'to review', making: 'being made', wanted: 'wanted'}[s.state].padEnd(15)}${[
    s.claim && `claimed by ${s.claim.by}, ${s.claim.date}: ${s.claim.where}`,
    s.models.length && `${s.models.length} model${s.models.length > 1 ? 's' : ''}: ${s.models.slice(0, 4).map(m => m.name).join(', ')}${s.models.length > 4 ? ', …' : ''}`,
    ...s.projects.map(p => `${p.project}: ${p.item}${p.made ? '' : ' (planned)'}`),
].filter(Boolean).join(' · ')}`

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
    const {values: o, positionals: [command, ...rest]} = parseArgs({allowPositionals: true, options: {
        by: {type: 'string'}, where: {type: 'string'}, under: {type: 'string'}, name: {type: 'string'}, variants: {type: 'string'}, apply: {type: 'boolean', default: false},
    }})
    const need = (...names) => { for (const n of names) if (!o[n]) throw new Error(`${command} needs --${n}`) }
    const date = new Date().toISOString().slice(0, 10)
    const commands = {
        async find() {
            const key = findKey(), doc = await live(), models = await catalogModels(key)
            // without a key the catalog doesn't show what waits for review: the list still names it
            if (!key) {
                const seen = new Set(models.map(m => m.name))
                for (const {node} of familiesOf(doc).values()) for (const name of node.models || []) if (!seen.has(name)) models.push({name, status: 'pending'})
            }
            const hits = find(stand(doc, models), rest)
            console.log(hits.slice(0, 25).map(line).join('\n') || `nothing like "${rest.join(' ')}": add it, then claim it`)
            if (hits.length > 25) console.log(`and ${hits.length - 25} more`)
        },
        async claim() {
            need('by', 'where')
            await edit({by: o.by, note: `claimed: ${rest.join(', ')}`}, doc => rest.forEach(id => claim(doc, id, {by: o.by, where: o.where, date})))
            await board(readKey())
        },
        async release() {
            need('by')
            await edit({by: o.by, note: `released: ${rest.join(', ')}`}, doc => rest.forEach(id => release(doc, id, o.by)))
            await board(readKey())
        },
        async add() {
            need('by', 'under', 'name')
            await edit({by: o.by, note: `added: ${rest[0]}`}, doc => add(doc, {id: rest[0], under: o.under, name: o.name, variants: o.variants?.split(/,\s*/)}))
            await board(readKey())
        },
        async project() {
            need('by')
            const p = JSON.parse(fs.readFileSync(rest[0], 'utf8'))
            await edit({by: o.by, note: `the list of ${p.name}`}, doc => setProject(doc, p))
            await board(readKey())
        },
        async submit() {
            need('by')
            const key = readKey(), {rows} = JSON.parse(fs.readFileSync(rest[0], 'utf8')), doc = await live()
            const {purgeCatalog, writeAssets} = await tables()
            const {assets, problems} = await pending(rows, familiesOf(doc), o.by)
            const there = await Promise.all(assets.map(a => inCatalog(a.name, key)))
            assets.forEach((a, i) => { const t = taken(there[i]); if (t) problems.push(`${a.name}: ${t}`) })
            if (problems.length) throw new Error(problems.join('\n'))
            // the tag, once the cloud knows it
            const {facets} = await fetch(`${API}/api/v1/catalog/tags?limit=1`).then(r => r.json())
            if ('family' in facets) rows.forEach((r, i) => assets[i].tags.push('family:' + r.family))
            console.log(`${assets.length} models in ${new Set(rows.map(r => r.family)).size} families`)
            if (!o.apply) return console.log('checked; --apply writes them')
            const failures = await writeAssets(API, key, assets)
            const failed = new Set(failures.flatMap(f => f.keys))
            for (const f of failures) console.error(f.message)
            const written = rows.filter(r => !failed.has(`${SOURCE}/${r.name}`))
            await purgeCatalog(API, key)
            await edit({by: o.by, note: `${written.length} models to review`}, d => link(d, written, o.by))
            await board(key)
            if (failures.length) process.exitCode = 1
        },
        async approve() {
            need('by')
            const {purgeCatalog, writeAssets} = await tables()
            const key = readKey(), assets = []
            for (const name of rest) {
                const a = await inCatalog(name, key)
                if (a?.status !== 'pending') throw new Error(`${name}: ${a ? `is ${a.status}, not waiting for review` : 'not in the catalog'}`)
                assets.push({...asWritten(a), status: 'ok'})
            }
            if (!o.apply) return console.log(`would list ${rest.join(', ')}; --apply does`)
            const failures = await writeAssets(API, key, assets)
            if (failures.length) throw new Error(failures.map(f => f.message).join('\n'))
            await purgeCatalog(API, key)
            await edit({by: o.by, note: `approved: ${rest.join(', ')}`}, d => { for (const {node} of familiesOf(d).values()) if (node.models?.some(m => rest.includes(m))) node.status = 'done' })
            await board(key)
        },
        async board() { await board(readKey()) },
    }
    if (!commands[command]) {
        console.error(fs.readFileSync(import.meta.filename, 'utf8').split('\n').filter(l => l.startsWith('//')).slice(0, 19).map(l => l.slice(3)).join('\n'))
        process.exit(1)
    }
    await commands[command]().catch(e => { console.error(e.message); process.exit(1) })
}
