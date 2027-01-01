// The asset inventory: what models to make, as a tree of assets plus the game genres that need them. It lives on
// threepipe cloud (one JSON file and Markdown pages rendered from it); anyone with the cloud key edits a local copy and
// pushes it back. A push is refused when the live file changed since it was pulled, so no edit is lost.
//
//   npm run assets:inventory -- pull [file]              live file -> file (default asset-inventory.json); merges local edits
//   npm run assets:inventory -- status [file]            has the live file changed since the pull? local edits?
//   npm run assets:inventory -- check [file]             validate (ids, references, fields); exit 1 on errors
//   npm run assets:inventory -- render [file] [--out d]  write the Markdown pages to d (default <file>-md/)
//   npm run assets:inventory -- push [file] --note "…"   check, compare with the live file, revision + 1, upload JSON and pages
//   Options: --by <name> (who edited, for the change log; default $USER), --create (first upload only), --dry-run
//   TP_INVENTORY_REMOTE=p/<other> works on another copy (to try the tool); TP_CLOUD_API and TP_FILES_URL another cloud
//   (a local worker: http://localhost:8787 and http://localhost:8787/_files); in a container whose network goes through a proxy, NODE_USE_ENV_PROXY=1
//
// Live: https://files.threepipe.org/p/asset-inventory/inventory.json and …/index.md (pages render in a browser).
// The pulled text is kept next to the file as <file>.base: push compares the live file's sha256 with it and writes
// only over that version (If-Match with its ETag: a push in between gets a 412 and writes nothing), and pull
// three-way merges local edits with the live file through `git merge-file` (conflicts are left as markers to fix).
// The file is written in one canonical layout (short objects on one line) so merges work line by line.
// The key: TP_CLOUD_KEY from the environment or ~/.config/threepipe-cloud/.env (see services/cloud/README.md).
//
// Format (format: "threepipe-asset-inventory/1"):
//   library: tree of nodes {id, name, note?, children?}. A node without children is an asset (a leaf) and may have
//            variants: [..] (types or looks of one family, later the model's style presets), status
//            ('idea' default, 'planned', 'wip', 'done'), models: [ids of procedural models that make it], procedural: {…}
//            (the model's design, added later). ids are lowercase-dashed and unique across the whole tree.
//            claim: {by, where, date}: who is making one now (scripts/asset-families.mjs claim).
//   outside: [{reason, models}]: catalog models that are no family (whole demo scenes, one game's working files).
//   projects: [{id, name, by, list, picture?, items: {<its own item id>: <family id>}, made?}]: what a project makes in a
//            list of its own, before it is in the catalog. made: the ids that exist (the others are its plans);
//            picture: the address of an item's picture, with {item} for its id.
//   genres:  {id, name, group, about, camera, styles, games: [{name, developer, year, v1?, early_access?}], pattern, needs: [node ids],
//            signature: [leaf ids]}. year: first release (early access counts); v1: the 1.0 year when later; early_access: still in it.
//            needs names whole branches or single assets; signature lists the assets that make the genre recognisable.
//   styles:  art styles genres use ({id, name, about, geometry, materials, games}); packs: reference asset packs.
//   How things are made (any node, group or asset; a group's values hold for its children unless they set their own):
//            method: [method ids], the first is the main one; how: one line (why that method, the hard parts);
//            refs: [reference ids]. An asset that places others (a forest, a city block) lists them in uses: [node ids].
//   methods: the method vocabulary ({id, name, about}). references: what to make things from ({id, name, kind, licence,
//            url, use, covers?, runtime?, status?}); kind: library, paper, spec, book, dataset, tool, asset-pack;
//            use: port, wrap, source (take the files as they are), reference, avoid. eras: style sets of a period or culture ({id, name, region?, period?, about,
//            refs?}) that keep a set of buildings, characters and props consistent.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {pathToFileURL} from 'node:url'

const FORMAT = 'threepipe-asset-inventory/1'
const REMOTE = process.env.TP_INVENTORY_REMOTE || 'p/asset-inventory'
const FILES = (process.env.TP_FILES_URL || 'https://files.threepipe.org').replace(/\/+$/, '')
const ENV_FILE = path.join(os.homedir(), '.config/threepipe-cloud/.env')
const STATUS = ['idea', 'planned', 'wip', 'done']
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const NODE_KEYS = new Set(['id', 'name', 'note', 'children', 'variants', 'status', 'models', 'procedural', 'method', 'how', 'refs', 'uses', 'claim'])
const REF_KINDS = ['library', 'paper', 'spec', 'book', 'dataset', 'tool', 'asset-pack']
const REF_USES = ['port', 'wrap', 'source', 'reference', 'avoid']
const GENRE_KEYS = new Set(['id', 'name', 'group', 'about', 'camera', 'styles', 'games', 'pattern', 'needs', 'signature', 'note'])

const args = process.argv.slice(2)
const flag = name => args.includes(name)
const option = name => args.includes(name) ? args[args.indexOf(name) + 1] : undefined
const VALUED = ['--note', '--by', '--out']
const positional = args.filter((a, i) => !a.startsWith('--') && !VALUED.includes(args[i - 1]))
const [command, fileArg] = positional
const file = path.resolve(fileArg || 'asset-inventory.json')
const baseFile = file + '.base'

// run as a script (the module also exports check, render and format)
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
    const commands = {pull, status, check: checkCommand, render: renderCommand, push}
    if (!commands[command]) usage(command ? `unknown command ${command}` : '')
    await commands[command]()
}

// ---- commands

async function pull() {
    const live = await fetchLive()
    if (!live) usage(`no live inventory at ${liveUrl('inventory.json')} (first upload: push --create)`)
    const base = read(baseFile)
    const local = read(file)
    if (local === undefined || local === base || local === live) {
        write(file, live)
        write(baseFile, live)
        return console.log(`pulled revision ${JSON.parse(live).revision} to ${rel(file)}`)
    }
    if (base === undefined) usage(`${rel(file)} has no ${rel(baseFile)}: move it away and pull, then copy your edits in`)
    if (base === live) return console.log(`live file unchanged since the pull (revision ${JSON.parse(live).revision}); your edits are kept`)
    // local edits and a newer live file: three-way merge into file
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'inventory-'))
    try {
        fs.writeFileSync(path.join(tmp, 'base'), base)
        fs.writeFileSync(path.join(tmp, 'live'), live)
        let conflicts = 0
        try {
            execFileSync('git', ['merge-file', '-L', 'local', '-L', 'base', '-L', 'live', file, path.join(tmp, 'base'), path.join(tmp, 'live')])
        } catch (e) {
            if (typeof e.status !== 'number' || e.status < 0 || e.status > 127) throw e
            conflicts = e.status
        }
        write(baseFile, live)
        const rev = JSON.parse(live).revision
        if (conflicts) {
            console.error(`merged revision ${rev} into ${rel(file)} with ${conflicts} conflict(s): fix the <<<<<<< markers, then check and push`)
            process.exit(1)
        }
        console.log(`merged revision ${rev} into ${rel(file)}; check, then push`)
    } finally {
        fs.rmSync(tmp, {recursive: true, force: true})
    }
}

async function status() {
    const base = read(baseFile), local = read(file)
    const live = await fetchLive()
    const rev = t => t ? JSON.parse(t).revision : '-'
    console.log(`live revision ${rev(live)}${live ? ` (${JSON.parse(live).updated} by ${JSON.parse(live).updated_by})` : ''}, pulled ${rev(base)}`)
    console.log(base === undefined ? 'not pulled' : live === base ? 'live file unchanged since the pull' : 'live file CHANGED since the pull: pull to merge before pushing')
    if (local !== undefined && base !== undefined) console.log(local === base ? 'no local edits' : 'local edits')
}

function checkCommand() {
    const doc = parse(readOrExit(file))
    const {errors, warnings, stats} = check(doc)
    for (const w of warnings) console.warn('warning: ' + w)
    for (const e of errors) console.error('error: ' + e)
    console.log(`${stats.groups} groups, ${stats.leaves} assets (${stats.done} done), ${doc.genres?.length ?? 0} genres, ${errors.length} errors, ${warnings.length} warnings`)
    if (errors.length) process.exit(1)
}

function renderCommand() {
    const doc = parse(readOrExit(file))
    const out = path.resolve(option('--out') || file.replace(/\.json$/, '') + '-md')
    const pages = render(doc)
    for (const [name, text] of Object.entries(pages)) write(path.join(out, name), text)
    console.log(`wrote ${Object.keys(pages).length} pages to ${rel(out)}`)
}

async function push() {
    const note = option('--note')
    if (!note) usage('give --note "what changed"')
    const text = readOrExit(file)
    const doc = parse(text)
    const {errors, warnings} = check(doc)
    for (const w of warnings) console.warn('warning: ' + w)
    if (errors.length) {
        for (const e of errors) console.error('error: ' + e)
        process.exit(1)
    }
    const base = read(baseFile)
    const {text: live, etag} = await fetchLive(true)
    if (!live) {
        if (!flag('--create') || base !== undefined) usage(`no live inventory at ${liveUrl('inventory.json')}${base !== undefined ? ', yet a base was pulled: is the URL right?' : ': pass --create for the first upload'}`)
    } else {
        if (base === undefined) usage(`not pulled: run pull first`)
        if (sha(live) !== sha(base)) {
            const l = JSON.parse(live)
            console.error(`the live file changed since your pull: revision ${l.revision} by ${l.updated_by} at ${l.updated}. Run pull (it merges your edits), check, then push again.`)
            process.exit(1)
        }
    }
    const prev = live ? JSON.parse(live) : undefined
    doc.revision = (prev?.revision ?? 0) + 1
    doc.updated = new Date().toISOString()
    doc.updated_by = option('--by') || process.env.USER || 'unknown'
    doc.changes = [{revision: doc.revision, date: doc.updated.slice(0, 10), by: doc.updated_by, note}, ...(doc.changes || [])].slice(0, 100)
    const out = format(doc)
    const pages = render(doc)
    if (flag('--dry-run')) return console.log(`dry run: would upload revision ${doc.revision} (${out.length} bytes) and ${Object.keys(pages).length} pages`)

    const key = readKey()
    // the JSON first, written only over the version compared above (If-Match; If-None-Match: * for the first): a push
    // between that read and this write gets a 412 here instead of being overwritten. Then the pages.
    if (live && !etag) throw new Error('the live file came without an ETag: cannot push safely')
    const res = await put(key, 'inventory.json', out, 'application/json', live ? {'if-match': etag} : {'if-none-match': '*'})
    if (res.status === 412) {
        console.error('someone pushed while you were pushing: nothing was written. Run pull (it merges your edits), check, then push again.')
        process.exit(1)
    }
    for (const [name, page] of Object.entries(pages)) await put(key, name, page, 'text/markdown; charset=utf-8')
    const after = await fetchLive()
    write(file, out)
    if (sha(after) !== sha(out)) {
        console.error(`uploaded revision ${doc.revision}, but the live file now differs: someone pushed at the same time. Run pull to merge.`)
        process.exit(1)
    }
    write(baseFile, out)
    console.log(`pushed revision ${doc.revision}: ${liveUrl('index.md')}`)
}

/**
 * Changes the live inventory in one step: reads it, lets `change(doc)` edit it, checks it and writes it only over the
 * version it read (If-Match). When someone wrote in between, it starts again from theirs, so no edit is lost. `change`
 * may return {note} (else `note` is the log's line), or false for no change. → the document as written.
 */
export async function edit({by, note}, change) {
    const key = readKey()
    for (let attempt = 0; attempt < 6; attempt++) {
        const {text, etag} = await fetchLive(true)
        if (!text || !etag) throw new Error('no live inventory, or it came without an ETag')
        const doc = JSON.parse(text)
        const result = await change(doc)
        if (result === false) return doc
        const {errors} = check(doc)
        if (errors.length) throw new Error(errors.slice(0, 20).join('\n'))
        doc.revision++
        doc.updated = new Date().toISOString()
        doc.updated_by = by
        doc.changes = [{revision: doc.revision, date: doc.updated.slice(0, 10), by, note: result?.note ?? note}, ...doc.changes || []].slice(0, 100)
        const res = await put(key, 'inventory.json', format(doc), 'application/json', {'if-match': etag})
        if (res.ok) return doc
        await new Promise(r => setTimeout(r, 500 + Math.random() * 1500))
    }
    throw new Error('the inventory kept changing while this wrote to it: nothing was written, run it again')
}

// ---- checks

/** Errors and warnings of a parsed inventory, and its counts */
export function check(doc) {
    const errors = [], warnings = []
    const stats = {groups: 0, leaves: 0, done: 0}
    if (doc.format !== FORMAT) errors.push(`format must be "${FORMAT}"`)
    if (!Number.isInteger(doc.revision) || doc.revision < 0) errors.push('revision must be a whole number')
    if (!Array.isArray(doc.library)) errors.push('library must be a list')
    const nodes = new Map()
    const methodIds = new Set()
    for (const m of doc.methods || []) {
        if (!ID.test(m.id ?? '') || methodIds.has(m.id)) errors.push(`methods: bad or repeated id "${m.id}"`)
        if (!m.name || !m.about) errors.push(`method ${m.id}: name and about needed`)
        methodIds.add(m.id)
    }
    const refIds = new Set()
    for (const r of doc.references || []) {
        const where = `reference ${r.id}`
        if (!ID.test(r.id ?? '') || refIds.has(r.id)) errors.push(`references: bad or repeated id "${r.id}"`)
        refIds.add(r.id)
        for (const k of ['name', 'licence', 'url']) if (!r[k]) errors.push(`${where}: ${k} missing`)
        if (!REF_KINDS.includes(r.kind)) errors.push(`${where}: kind must be one of ${REF_KINDS.join(', ')}`)
        if (!REF_USES.includes(r.use)) errors.push(`${where}: use must be one of ${REF_USES.join(', ')}`)
        if (r.url && !/^https?:\/\//.test(r.url)) errors.push(`${where}: url must be http(s)`)
    }
    const checkRefs = (where, refs) => {
        if (refs === undefined) return
        if (!Array.isArray(refs)) return errors.push(`${where}: refs must be a list of reference ids`)
        for (const r of refs) if (!refIds.has(r)) errors.push(`${where}: unknown reference "${r}"`)
    }
    const eraIds = new Set()
    for (const e of doc.eras || []) {
        if (!ID.test(e.id ?? '') || eraIds.has(e.id)) errors.push(`eras: bad or repeated id "${e.id}"`)
        eraIds.add(e.id)
        if (!e.name || !e.about) errors.push(`era ${e.id}: name and about needed`)
        checkRefs(`era ${e.id}`, e.refs)
    }
    const uses = []
    const visit = (node, trail) => {
        const where = [...trail, node?.id ?? '?'].join(' > ')
        if (!node || typeof node !== 'object') return errors.push(`${where}: not an object`)
        if (!ID.test(node.id ?? '')) errors.push(`${where}: id must be lowercase-dashed`)
        else if (nodes.has(node.id)) errors.push(`${where}: id "${node.id}" is also used at ${nodes.get(node.id).where}`)
        else nodes.set(node.id, {node, where})
        if (!node.name || typeof node.name !== 'string') errors.push(`${where}: name missing`)
        for (const k of Object.keys(node)) if (!NODE_KEYS.has(k) && !k.startsWith('x-')) warnings.push(`${where}: unknown field "${k}"`)
        if (node.method !== undefined) {
            if (!Array.isArray(node.method) || !node.method.length) errors.push(`${where}: method must be a non-empty list of method ids`)
            else for (const m of node.method) if (!methodIds.has(m)) errors.push(`${where}: unknown method "${m}"`)
        }
        if (node.how !== undefined && typeof node.how !== 'string') errors.push(`${where}: how must be text`)
        checkRefs(where, node.refs)
        if (node.uses !== undefined) {
            if (node.children !== undefined) errors.push(`${where}: uses is for assets, not groups`)
            else if (!Array.isArray(node.uses)) errors.push(`${where}: uses must be a list of node ids`)
            else uses.push([where, node.uses])
        }
        if (node.children !== undefined) {
            if (!Array.isArray(node.children) || !node.children.length) return errors.push(`${where}: children must be a non-empty list (leave it out for an asset)`)
            stats.groups++
            for (const k of ['variants', 'status', 'models', 'procedural']) if (node[k] !== undefined) errors.push(`${where}: ${k} is for assets, not groups`)
            for (const c of node.children) visit(c, [...trail, node.id])
            return
        }
        stats.leaves++
        if (node.variants !== undefined && !(Array.isArray(node.variants) && node.variants.every(v => typeof v === 'string' && v))) errors.push(`${where}: variants must be a list of names`)
        if (node.status !== undefined && !STATUS.includes(node.status)) errors.push(`${where}: status must be one of ${STATUS.join(', ')}`)
        if (node.models !== undefined && !(Array.isArray(node.models) && node.models.every(m => typeof m === 'string' && m))) errors.push(`${where}: models must be a list of model ids`)
        if (node.status === 'done') stats.done++
        if (node.status === 'done' && !node.models?.length) warnings.push(`${where}: done but no models listed`)
        if (node.procedural !== undefined && (typeof node.procedural !== 'object' || Array.isArray(node.procedural))) errors.push(`${where}: procedural must be an object`)
    }
    for (const n of doc.library || []) visit(n, [])
    const inFamily = new Map()
    for (const {node} of nodes.values()) for (const m of node.children ? [] : node.models || []) {
        if (inFamily.has(m)) errors.push(`asset ${node.id}: model ${m} is in ${inFamily.get(m)} too`)
        inFamily.set(m, node.id)
    }
    for (const o of doc.outside || []) {
        if (!o.reason || !Array.isArray(o.models)) errors.push('outside: each entry needs a reason and models')
        else for (const m of o.models) if (inFamily.has(m)) errors.push(`outside: ${m} is in ${inFamily.get(m)}`)
    }
    for (const p of doc.projects || []) {
        if (!ID.test(p.id ?? '') || !p.name || !p.items) errors.push(`projects: ${p.id}: needs id, name and items`)
        for (const [item, family] of Object.entries(p.items || {})) if (!nodes.has(family) || nodes.get(family).node.children) errors.push(`project ${p.id}: ${item} is in no family "${family}"`)
    }
    for (const [where, ids] of uses) for (const id of ids) if (!nodes.has(id)) errors.push(`${where}: uses unknown node "${id}"`)
    // every asset should know how it is made, from itself or a group above it
    const unmethodical = []
    const visitMethod = (node, inherited) => {
        const m = node.method ?? inherited
        if (node.children) node.children.forEach(c => visitMethod(c, m))
        else if (!m) unmethodical.push(node.id)
    }
    if (doc.methods?.length) for (const n of doc.library || []) visitMethod(n, undefined)
    if (unmethodical.length) warnings.push(`${unmethodical.length} assets have no method (first: ${unmethodical.slice(0, 5).join(', ')})`)
    const usedRefs = new Set([...(doc.eras || []).flatMap(e => e.refs || [])])
    const collect = n => { (n.refs || []).forEach(r => usedRefs.add(r)); (n.children || []).forEach(collect) }
    ;(doc.library || []).forEach(collect)
    for (const r of refIds) if (!usedRefs.has(r)) warnings.push(`reference ${r}: not used by any node or era`)

    const styleIds = new Set()
    for (const s of doc.styles || []) {
        if (!ID.test(s.id ?? '') || styleIds.has(s.id)) errors.push(`styles: bad or repeated id "${s.id}"`)
        styleIds.add(s.id)
    }
    const genreIds = new Set()
    for (const g of doc.genres || []) {
        const where = `genre ${g.id}`
        if (!ID.test(g.id ?? '') || genreIds.has(g.id)) errors.push(`${where}: bad or repeated id`)
        genreIds.add(g.id)
        for (const k of Object.keys(g)) if (!GENRE_KEYS.has(k) && !k.startsWith('x-')) warnings.push(`${where}: unknown field "${k}"`)
        for (const k of ['name', 'about', 'pattern']) if (!g[k]) errors.push(`${where}: ${k} missing`)
        for (const s of g.styles || []) if (!styleIds.has(s)) errors.push(`${where}: unknown style "${s}"`)
        if (!g.games?.length) errors.push(`${where}: no games`)
        for (const game of g.games || []) {
            if (!game.name || !game.developer || !Number.isInteger(game.year)) errors.push(`${where}: game ${JSON.stringify(game)} needs name, developer and year`)
            if (game.v1 !== undefined && !(Number.isInteger(game.v1) && game.v1 > game.year)) errors.push(`${where}: ${game.name}: v1 is the 1.0 year, after year`)
            if (game.early_access !== undefined && (game.early_access !== true || game.v1 !== undefined)) errors.push(`${where}: ${game.name}: early_access is true or left out, and not with v1`)
            for (const k of Object.keys(game)) if (!['name', 'developer', 'year', 'v1', 'early_access'].includes(k)) warnings.push(`${where}: ${game.name}: unknown field "${k}"`)
        }
        if (!g.needs?.length) errors.push(`${where}: needs is empty`)
        for (const id of g.needs || []) if (!nodes.has(id)) errors.push(`${where}: needs unknown node "${id}"`)
        for (const id of g.signature || []) {
            if (!nodes.has(id)) errors.push(`${where}: signature has unknown node "${id}"`)
            else if (nodes.get(id).node.children) errors.push(`${where}: signature "${id}" is a group, not an asset`)
        }
    }
    return {errors, warnings, stats}
}

// ---- pages

/** The Markdown pages: index.md (overview, priorities, the whole tree) and genres/<id>.md (what one genre needs) */
export function render(doc) {
    const leaves = [], parents = new Map()
    const walk = (node, parent) => {
        parents.set(node.id, parent)
        if (node.children) node.children.forEach(c => walk(c, node))
        else leaves.push(node)
    }
    doc.library.forEach(n => walk(n, undefined))
    const ancestry = id => {
        const out = []
        for (let n = parents.get(id); n; n = parents.get(n.id)) out.push(n.id)
        return out
    }
    const genresOf = new Map(leaves.map(l => {
        const ids = new Set([l.id, ...ancestry(l.id)])
        return [l.id, doc.genres.filter(g => g.needs.some(n => ids.has(n))).map(g => g.id)]
    }))
    // priority: per genre 4 when the asset is a signature asset, 3 when needs names it, 1 when it names its group, 0.5 a
    // wider branch (naming a whole group says less about each of its assets)
    const scoreOf = new Map(leaves.map(l => [l.id, doc.genres.reduce((sum, g) => {
        if (g.signature?.includes(l.id)) return sum + 4
        if (g.needs.includes(l.id)) return sum + 3
        const up = ancestry(l.id)
        if (g.needs.includes(up[0])) return sum + 1
        return sum + (up.slice(1).some(id => g.needs.includes(id)) ? 0.5 : 0)
    }, 0)]))
    const statusOf = n => n.status || 'idea'
    const mark = n => ({done: ' ✅', wip: ' 🚧', planned: ' 📌'})[statusOf(n)] || ''
    const nodeById = new Map()
    const index_ = n => { nodeById.set(n.id, n); (n.children || []).forEach(index_) }
    doc.library.forEach(index_)
    // the method an asset is made with: its own, or the nearest group's
    const methodOf = id => {
        for (let n = nodeById.get(id); n; n = parents.get(n.id)) if (n.method) return n.method
        return undefined
    }
    const refById = new Map((doc.references || []).map(r => [r.id, r]))
    const refLinks = refs => (refs || []).map(id => refById.get(id)).filter(Boolean).map(r => `[${r.name}](${r.url})`).join(', ')
    const methodTag = n => n.method ? ` \`[${n.method.join(' + ')}]\`` : ''
    const leafLine = (n, withCount) => {
        const bits = [`**${n.name}**${mark(n)} \`${n.id}\`${methodTag(n)}`]
        if (n.uses?.length) bits.push(`uses: ${n.uses.map(u => findName(doc, u)).join(', ')}`)
        if (n.how) bits.push(n.how)
        if (n.refs?.length) bits.push(`refs: ${refLinks(n.refs)}`)
        if (n.variants?.length) bits.push(n.variants.join(', '))
        if (n.models?.length) bits.push(`models: ${n.models.map(m => `\`${m}\``).join(' ')}`)
        if (withCount) bits.push(`${genresOf.get(n.id).length} genres, score ${scoreOf.get(n.id)}`)
        if (n.note) bits.push(`_${n.note}_`)
        return bits.join(' · ')
    }
    // a tree as nested bullets; keep(node) limits it to what a genre needs
    const tree = (nodes, depth, keep, withCount) => nodes.filter(keep).map(n => {
        const pad = '  '.repeat(depth)
        if (!n.children) return `${pad}- ${leafLine(n, withCount)}`
        const extra = [n.how, n.refs?.length ? `refs: ${refLinks(n.refs)}` : ''].filter(Boolean).join(' · ')
        return `${pad}- ${n.name}${methodTag(n)}${n.note ? ` _(${n.note})_` : ''}${extra ? ` — ${extra}` : ''}\n` + tree(n.children, depth + 1, keep, withCount)
    }).join('\n')
    const counts = l => {
        const done = l.filter(n => statusOf(n) === 'done').length
        return `${l.length} assets, ${done} done`
    }
    const head = `> threepipe asset inventory, revision ${doc.revision}, ${doc.updated?.slice(0, 10) ?? ''} by ${doc.updated_by ?? ''}. ` +
        `Source: [inventory.json](${liveUrl('inventory.json')}); edit with \`npm run assets:inventory\` (scripts/asset-inventory.mjs in threepipe).\n`
    const styleName = new Map((doc.styles || []).map(s => [s.id, s.name]))

    const index = [`# Asset inventory\n`, head, doc.about ? doc.about + '\n' : '',
        `${counts(leaves)}, in ${doc.library.length} top-level groups, for ${doc.genres.length} genres. ✅ done, 🚧 in progress, 📌 planned.\n`,
        doc.methods?.length ? `How each kind is made: [methods](methods.md) · what to make it from: [references](references.md)${doc.eras?.length ? ' · consistent style sets: [eras and cultures](eras.md)' : ''}.\n` : '',
        `## Genres\n`,
        '| Genre | Games | Look | Assets |', '|---|---|---|---|',
        ...doc.genres.map(g => {
            const mine = leaves.filter(l => genresOf.get(l.id).includes(g.id))
            return `| [${g.name}](genres/${g.id}.md) | ${g.games.map(x => x.name).join(', ')} | ${(g.styles || []).map(s => styleName.get(s)).join(', ')} | ${counts(mine)} |`
        }),
        `\n## Most needed, not done yet\n`, 'Make these first. Score: for each genre, 4 when it is one of its signature assets, 3 when the genre names the asset, 1 when it names the asset\'s group, 0.5 a wider branch.\n',
        '| Asset | Group | Score | Genres | Variants |', '|---|---|---|---|---|',
        ...leaves.filter(l => statusOf(l) !== 'done').sort((a, b) => scoreOf.get(b.id) - scoreOf.get(a.id) || genresOf.get(b.id).length - genresOf.get(a.id).length).slice(0, 80)
            .map(l => `| ${l.name} \`${l.id}\` | ${ancestry(l.id).reverse().map(id => findName(doc, id)).join(' › ')} | ${scoreOf.get(l.id)} | ${genresOf.get(l.id).length} | ${(l.variants || []).join(', ')} |`),
        `\n## Art styles\n`, '| Style | About | Geometry | Materials | Games |', '|---|---|---|---|---|',
        ...(doc.styles || []).map(s => `| ${s.name} \`${s.id}\` | ${s.about} | ${s.geometry} | ${s.materials} | ${(s.games || []).join(', ')} |`),
        (doc.packs?.length ? `\nReference asset packs with one consistent pattern: ${doc.packs.map(p => `**${p.name}** (${p.by}): ${p.about}`).join(' ')}\n` : ''),
        `\n## Library\n`,
        ...doc.library.map(top => `### ${top.name} \`${top.id}\`\n\n${counts(leaves.filter(l => ancestry(l.id).includes(top.id)))}\n\n${tree(top.children, 0, () => true, true)}\n`),
        `## Changes\n`, ...(doc.changes || []).slice(0, 20).map(c => `- r${c.revision} ${c.date} ${c.by}: ${c.note}`), '',
    ].join('\n')

    const pages = {'index.md': index}
    if (doc.methods?.length) {
        const byMethod = new Map(doc.methods.map(m => [m.id, []]))
        for (const l of leaves) {
            const m = methodOf(l.id)
            if (m) byMethod.get(m[0])?.push(l)
        }
        const without = leaves.filter(l => !methodOf(l.id))
        // the groups (and assets) that set a method themselves, per main method
        const setters = new Map(doc.methods.map(m => [m.id, []]))
        const walkSet = n => { if (n.method) setters.get(n.method[0])?.push(n); (n.children || []).forEach(walkSet) }
        doc.library.forEach(walkSet)
        pages['methods.md'] = [`# How each kind of asset is made\n`, head, `[Back to the inventory](index.md)\n`,
            '| Method | About | Assets |', '|---|---|---|',
            ...doc.methods.map(m => `| **${m.name}** \`${m.id}\` | ${m.about} | ${byMethod.get(m.id).length} |`),
            without.length ? `\n${without.length} assets have no method yet.\n` : '',
            ...doc.methods.map(m => [`\n## ${m.name}\n`, ...setters.get(m.id).map(n =>
                `- **${n.name}** \`${n.id}\`${n.method.length > 1 ? ` (also ${n.method.slice(1).join(', ')})` : ''}${n.children ? `, ${leaves.filter(l => ancestry(l.id).includes(n.id)).length} assets` : ''}${n.how ? `: ${n.how}` : ''}${n.refs?.length ? ` · ${refLinks(n.refs)}` : ''}`)].join('\n')),
            ''].join('\n')
        const usedBy = new Map()
        const walkRefs = n => { for (const r of n.refs || []) usedBy.set(r, [...(usedBy.get(r) || []), n.name]); (n.children || []).forEach(walkRefs) }
        doc.library.forEach(walkRefs)
        for (const e of doc.eras || []) for (const r of e.refs || []) usedBy.set(r, [...(usedBy.get(r) || []), e.name])
        const cell = v => String(v ?? '').replace(/\|/g, '\\|')
        pages['references.md'] = [`# References\n`, head, `[Back to the inventory](index.md)\n`,
            'Libraries, papers, specs, books and datasets to make assets from. Use: port (rewrite on our stack), wrap (call it), source (take its files as they are), reference (read for numbers or ideas), avoid (licence or quality).\n',
            ...REF_KINDS.map(k => {
                const rs = (doc.references || []).filter(r => r.kind === k)
                if (!rs.length) return ''
                return [`\n## ${k[0].toUpperCase() + k.slice(1)}s\n`, '| Reference | Licence | Use | Runtime | Status | Covers | Used by |', '|---|---|---|---|---|---|---|',
                    ...rs.map(r => `| [${cell(r.name)}](${r.url}) | ${cell(r.licence)} | ${r.use} | ${cell(r.runtime)} | ${cell(r.status)} | ${cell(r.covers)} | ${cell((usedBy.get(r.id) || []).join(', '))} |`)].join('\n')
            }), ''].join('\n')
        if (doc.eras?.length) pages['eras.md'] = [`# Eras and cultures\n`, head, `[Back to the inventory](index.md)\n`,
            'Style sets that keep a set of buildings, characters and props consistent, as strategy games do per civilisation.\n',
            '| Era or culture | Region | Period | About | References |', '|---|---|---|---|---|',
            ...doc.eras.map(e => `| **${cell(e.name)}** \`${e.id}\` | ${cell(e.region)} | ${cell(e.period)} | ${cell(e.about)} | ${refLinks(e.refs)} |`), ''].join('\n')
    }
    for (const g of doc.genres) {
        const needed = new Set(leaves.filter(l => genresOf.get(l.id).includes(g.id)).map(l => l.id))
        for (const id of [...needed]) for (const a of ancestry(id)) needed.add(a)
        pages[`genres/${g.id}.md`] = [`# ${g.name}\n`, head, `[All genres and the whole library](../index.md)\n`,
            g.about + '\n', `- **Camera:** ${g.camera}`, `- **Look:** ${(g.styles || []).map(s => styleName.get(s)).join(', ')}`,
            `- **Games:** ${g.games.map(x => `${x.name} (${x.developer}, ${x.year}${x.v1 ? `, 1.0 in ${x.v1}` : x.early_access ? ', in early access' : ''})`).join('; ')}`,
            `- **How its assets stay consistent:** ${g.pattern}`,
            `- **Signature assets:** ${(g.signature || []).map(id => findName(doc, id)).join(', ')}`,
            g.note ? `- **Note:** ${g.note}` : '',
            `\n## What it needs (${counts(leaves.filter(l => needed.has(l.id)))})\n`, tree(doc.library, 0, n => needed.has(n.id), false), ''].join('\n')
    }
    return pages
}

function findName(doc, id) {
    const stack = [...doc.library]
    while (stack.length) {
        const n = stack.pop()
        if (n.id === id) return n.name
        if (n.children) stack.push(...n.children)
    }
    return id
}

// ---- canonical layout: short values on one line, so a line-based merge sees one asset per line

/** JSON text in the inventory's one layout */
export function format(value) {
    return fmt(value, '') + '\n'
}

function fmt(v, indent) {
    const flat = JSON.stringify(v)
    if (v === null || typeof v !== 'object') return flat
    // an asset is always one line (until it has a procedural design); other values when they fit
    const asset = !Array.isArray(v) && v.id && !v.children && !v.procedural && !v.needs
    const holdsTree = (Array.isArray(v) ? v : Object.values(v)).some(x => x && typeof x === 'object' && (x.children || x.needs))
    if (asset || indent.length + flat.length <= 160 && !holdsTree) return flat
    const inner = indent + ' '
    if (Array.isArray(v)) return v.length ? `[\n${v.map(x => inner + fmt(x, inner)).join(',\n')}\n${indent}]` : '[]'
    const entries = Object.entries(v).filter(([, x]) => x !== undefined)
    return entries.length ? `{\n${entries.map(([k, x]) => `${inner}${JSON.stringify(k)}: ${fmt(x, inner)}`).join(',\n')}\n${indent}}` : '{}'
}

// ---- io

function liveUrl(name) {
    return `${FILES}/${REMOTE}/${name}`
}

/** The live JSON text, past the one-minute caches, or undefined when there is none; with withTag, {text, etag} */
export async function fetchLive(withTag = false) {
    const res = await fetch(`${liveUrl('inventory.json')}?fresh=${Date.now()}${crypto.randomBytes(4).toString('hex')}`, {headers: {'cache-control': 'no-cache'}})
    const gone = res.status === 404 || res.status === 410
    if (!gone && !res.ok) throw new Error(`GET inventory.json: HTTP ${res.status}`)
    const text = gone ? undefined : await res.text()
    return withTag ? {text, etag: res.headers.get('etag') ?? undefined} : text
}

/** PUT one file under REMOTE; a 412 (a condition in headers did not hold) is returned, other errors throw */
export async function put(key, name, body, type, headers = {}) {
    const api = (process.env.TP_CLOUD_API || readEnv().TP_CLOUD_API || 'https://cloud.threepipe.org').replace(/\/+$/, '')
    const url = `${api}/api/v1/uploads/${REMOTE}/${name.split('/').map(encodeURIComponent).join('/')}`
    for (let attempt = 0; ; attempt++) {
        const res = await fetch(url, {method: 'PUT', headers: {authorization: `Bearer ${key}`, 'content-type': type, ...headers}, body}).catch(e => ({ok: false, status: 0, text: async() => String(e)}))
        if (res.ok || res.status === 412) return res
        if ((res.status === 0 || res.status >= 500) && attempt < 2) continue
        throw new Error(`PUT ${name}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`)
    }
}

/** The key, or undefined: for what works without one */
export const findKey = () => process.env.TP_CLOUD_KEY || readEnv().TP_CLOUD_KEY || undefined

export function readKey() {
    const key = findKey()
    if (!key) usage(`no TP_CLOUD_KEY in the environment or ${ENV_FILE}`)
    return key
}

function readEnv() {
    const out = {}
    if (fs.existsSync(ENV_FILE)) {
        for (const line of fs.readFileSync(ENV_FILE, 'utf8').split('\n')) {
            const m = line.match(/^\s*(TP_CLOUD_\w+)\s*=\s*(.*?)\s*$/)
            if (m) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2')
        }
    }
    return out
}

function parse(text) {
    try {
        return JSON.parse(text)
    } catch (e) {
        console.error(`${rel(file)} is not valid JSON (merge conflict markers left?): ${e.message}`)
        process.exit(1)
    }
}

function read(f) {
    return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : undefined
}

function readOrExit(f) {
    const t = read(f)
    if (t === undefined) usage(`${rel(f)} not found: pull first`)
    return t
}

function write(f, text) {
    fs.mkdirSync(path.dirname(f), {recursive: true})
    fs.writeFileSync(f, text)
}

function sha(text) {
    return text === undefined ? undefined : crypto.createHash('sha256').update(text).digest('hex')
}

function rel(f) {
    return path.relative(process.cwd(), f) || f
}

function usage(message) {
    if (message) console.error(message + '\n')
    console.error(fs.readFileSync(import.meta.filename, 'utf8').split('\n').filter(l => l.startsWith('//')).slice(0, 13).map(l => l.slice(3)).join('\n'))
    process.exit(1)
}
