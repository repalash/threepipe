// Converts the catalog's rows of before 2026-12-10 (services/cloud/teenybase.ts of then: `set_name`, kinds hdri, scene and
// texture, the files in metadata.files, the status as a tag) to the catalog of 2026-12-14 (the contract:
// tmp/cloud-catalog-review/fix-contract.md):
// - a kind is the viewer that shows the asset: hdri → environment; a scene → model with the tag `world`, or page when it is
//   a page (tag page); model, material stay.
// - `source` (who made it) instead of the set: threepipe's own sets (models, scenes, demos, minimal, tests) → threepipe;
//   the processed Poly Haven scans the worlds use (tag world-asset, from polyhaven.com) → poly-haven; the copies of
//   others' models in the samples bucket (bucket-models.mjs) → their maker, with licence and credit, a copy of an asset
//   the catalog has from its source `hidden` with a `variant_of` link to it; others keep their name. The tags keep
//   threepipe's apart: demos get `demo`, minimal `minimal`, tests `test` (the models have theirs: generator, world-asset,
//   ...; the scenes get `world`). A name taken twice in a source gets the old set's name after it (`<name>-<set>`), reported.
// - the embedded textures (kind texture, tag embedded: an image inside a model's file) are no assets now: each is a part
//   of every model that uses it (threepipe_asset_parts), one per material slot, and its `uses` links go.
// - the links name the assets by their new keys, their relations snake_case (CATALOG_RELATIONS).
// - each row's metadata.files become rows of threepipe_asset_files (`format` the file's extension, `variant` what tells
//   it from the plain file: catalog-tables.mjs fileShape; the variants lists/*.json give their files), its tags rows of
//   threepipe_asset_tags (trimmed, lower-case), the `status` column from our own markers only (metadata.broken / wip /
//   hidden; a source's tag `broken` stays a tag), and the licence `commercial` and `attribution` (toAsset). A licence
//   written as a note becomes an SPDX expression with the note in metadata.license_note. An environment whose default
//   is a zip (ambientCG) gets its single EXR as the default (the zip stays a file). Everything else stays: previews
//   (thumb_url, video_url, metadata.thumbnails, videos, screenshots), light, exposure, views, counts, authors, the id and
//   created. File and preview URLs don't change.
//
//   npm run assets -- migrate-schema --export <dir> --token-file <file>   before the deploy: saves every row and link (reads only)
//   npm run assets -- migrate-schema [--from <dir>] [--api <url>]        what it would do (reads only)
//   npm run assets -- migrate-schema --from <dir> --api <url> --token-file <file> --generators <a/ URL> --apply [--purge]
// --generators (with --generators-dir, its local copy, before the upload): the a/ folder of the generator modules' build
// (patch-generators --build); every procedural model's generator is pinned to it (url, sha256, chunks), as the Worker
// requires. Without it a row with a generator is a problem.
//   npm run assets -- migrate-schema --convert <catalog.json> --to <dir> [--from <export dir>] [--generators <a/ URL> [--generators-dir <copy>]]
//                                                                         rows built before 2026-12-10 (set_name) for assets -- insert
//
// The deploy (services/cloud/README.md): --export the rows right before it, with the token (an anonymous read can come
// from the edge cache), deploy (it renames set_name to source and adds the columns and tables), then --from the export
// --apply. Nothing may write the catalog in between: --apply refuses rows of the old shape that are not in the export.
// --apply writes every asset of the export (a row already there under its source and name is updated, keeping its id and
// created; a new one gets the id and created of the row it comes from), deletes the rows of the export it replaced (the
// old keys, the textures) and the files, tags, parts and links of keys of the export that no asset has now, writes the
// export's links by the new keys, and reads every asset back (GET /api/v1/catalog/assets/<source>/<name>) to compare.
// A rerun with the same export: the same tables for the export's assets and links; rows and links written since by
// other inserts (batch-2, Rocketbox, the viewer samples) are left as they are, but an asset of the export that an insert
// updated since is written back as the export has it: run those inserts again after a rerun (they replace in place).
// Without --from it reads the tables of --api (with --apply, after saving them to --backup, default
// tmp/catalog-migrate-<time>/, the shape --from reads). --purge: purges the catalog's cached responses at the edge after.
// The admin token: ADMIN_SERVICE_TOKEN from the environment or --token-file (a .prod.vars or .dev.vars). Never printed.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {parseArgs} from 'node:util'
import {toAuthors} from './authors.mjs'
import {BUCKET_FOLDER_TAGS, BUCKET_MODELS, bucketOldKey} from './bucket-models.mjs'
import {pinRow} from './generators.mjs'
import {adminToken, linkProblems, purgeCatalog, selectAll, singleFileDefault, spdxOf, toAsset, writeAssets} from './catalog-tables.mjs'

/** threepipe's own sets before 2026-12-10, in the order they keep a name taken twice */
const OWN_SETS = ['models', 'scenes', 'demos', 'minimal', 'tests']
/** the tag a row of threepipe's sets gets, so the sets stay apart in source threepipe */
const SET_TAGS = BUCKET_FOLDER_TAGS
const parse = (v, fallback) => v === null || v === undefined || v === '' ? fallback : typeof v === 'string' ? JSON.parse(v) : v
/** A relation of before as it is named now: snake_case (`plays-on` → plays_on) */
export const relationOf = r => String(r).trim().toLowerCase().replace(/[-\s]+/g, '_')

/** The variants lists/*.json give their files (`alt_files`: Blender's studio GLBs), by URL */
function listVariants() {
    const dir = path.join(import.meta.dirname, 'lists')
    const out = new Map()
    for (const list of fs.readdirSync(dir).filter(f => f.endsWith('.json'))) {
        for (const a of JSON.parse(fs.readFileSync(path.join(dir, list), 'utf8')).assets ?? []) for (const file of a.alt_files ?? []) if (file.variant) out.set(file.url, file.variant)
    }
    return out
}

/**
 * The rows and links of before as rows of 2026-12-14 (still the older row shape toAsset reads, with `source` and `parts`),
 * the links by the new keys, and what changed.
 */
export function migrateRows(rows, links) {
    const problems = []
    const setOf = r => r.set_name ?? r.source
    const keyOf = r => `${setOf(r)}/${r.name}`
    const tagsOf = r => parse(r.tags, [])
    const byKey = new Map(rows.map(r => [keyOf(r), r]))
    // the copies of others' models in the samples bucket, by their key of before
    const bucket = new Map(BUCKET_MODELS.map(b => [bucketOldKey(b.file), b]))
    const variants = listVariants()
    // the embedded textures: their users from the links (model uses texture)
    const isPart = r => r.kind === 'texture' && tagsOf(r).includes('embedded')
    const users = new Map()
    for (const l of links) if (l.relation === 'uses' && byKey.has(l.to_asset) && isPart(byKey.get(l.to_asset))) {
        const list = users.get(l.to_asset) ?? users.set(l.to_asset, []).get(l.to_asset)
        list.push(l.from_asset)
    }
    // the new source of a row: who made it
    const sourceOf = r => {
        const set = setOf(r)
        if (!OWN_SETS.includes(set)) return set
        const copy = bucket.get(keyOf(r))
        if (copy?.source) return copy.source
        if (tagsOf(r).includes('world-asset') && /^https:\/\/polyhaven\.com\//.test(r.source_url ?? '')) return 'poly-haven'
        return 'threepipe'
    }
    // names: a row keeps its name in its source unless another row has it; the row whose set is named like the source
    // keeps it first, then threepipe's sets in OWN_SETS order, then by name. A bucket copy can name itself.
    const rank = r => setOf(r) === sourceOf(r) ? -1 : OWN_SETS.indexOf(setOf(r))
    const assets = rows.filter(r => !isPart(r)).sort((a, b) => rank(a) - rank(b) || keyOf(a).localeCompare(keyOf(b)))
    const taken = new Set(), renamed = new Map(), collisions = []
    for (const r of assets) {
        const source = sourceOf(r)
        const wanted = bucket.get(keyOf(r))?.name ?? r.name
        let name = wanted
        if (taken.has(`${source}/${name}`.toLowerCase())) {
            name = `${wanted}-${setOf(r)}`
            for (let i = 2; taken.has(`${source}/${name}`.toLowerCase()); i++) name = `${wanted}-${setOf(r)}-${i}`
            collisions.push(`${keyOf(r)} → ${source}/${name} (${source}/${wanted} is taken)`)
        }
        taken.add(`${source}/${name}`.toLowerCase())
        renamed.set(keyOf(r), `${source}/${name}`)
    }
    // each texture a part of each model using it, a part per slot (its tags but `embedded`)
    const parts = new Map() // new model key → parts
    let partRows = 0
    for (const r of rows.filter(isPart)) {
        const by = users.get(keyOf(r)) ?? []
        if (!by.length) { problems.push(`${keyOf(r)}: an embedded texture no model uses (not migrated)`); continue }
        const m = parse(r.metadata, {}) ?? {}
        const roles = tagsOf(r).filter(t => t !== 'embedded')
        for (const user of by) {
            const to = renamed.get(user)
            if (!to) { problems.push(`${keyOf(r)}: used by ${user}, which is not an asset`); continue }
            const list = parts.get(to) ?? parts.set(to, []).get(to)
            for (const role of roles.length ? roles : ['extension']) { // no core slot: a material extension's texture
                list.push({kind: 'texture', name: r.label || r.name, ...role ? {role} : {}, ...m.width ? {width: m.width} : {}, ...m.height ? {height: m.height} : {},
                    ...r.thumb_url ? {thumb_url: r.thumb_url} : {}, metadata: {hash: r.name.replace(/^texture-/, ''), ...r.size ? {size: r.size} : {}}})
                partRows++
            }
        }
    }
    const kindChanges = [], copies = [], licences = [], defaults = [], textures = []
    const extraLinks = []
    const out = assets.map(r => {
        const [source, name] = renamed.get(keyOf(r)).split(/\/(.*)/s)
        let kind = r.kind, tags = tagsOf(r)
        if (kind === 'hdri') kind = 'environment'
        else if (kind === 'scene' && tags.includes('page')) { kind = 'page'; tags = tags.filter(t => t !== 'page') }
        else if (kind === 'scene') { kind = 'model'; if (!tags.includes('world')) tags = [...tags, 'world'] }
        // a texture of its own (not embedded in a model): `texture` is a kind of the catalog, so it stays one (reported)
        else if (kind === 'texture') textures.push(keyOf(r))
        if (kind !== r.kind) kindChanges.push(`${r.kind} → ${kind}`)
        const setTag = SET_TAGS[setOf(r)]
        if (setTag && !tags.includes(setTag)) tags = [...tags, setTag]
        const rest = {...r}
        delete rest.set_name
        let metadata = parse(r.metadata, {}) ?? {}
        // a bucket copy of others' model: who made it, and hidden when it copies an asset the catalog has from its source
        const copy = bucket.get(keyOf(r))
        if (copy) {
            for (const k of ['license', 'source_url']) if (copy[k] !== undefined && !rest[k]) rest[k] = copy[k]
            if (copy.authors && !parse(rest.authors, null)?.length) rest.authors = JSON.stringify(copy.authors)
            if (copy.license_note && !metadata.license_note) metadata = {...metadata, license_note: copy.license_note}
            if (copy.hidden) metadata = {...metadata, hidden: copy.hidden}
            if (copy.variant_of) extraLinks.push({from_asset: `${source}/${name}`, relation: 'variant_of', to_asset: copy.variant_of})
            if (copy.source || copy.hidden || copy.variant_of) copies.push(`${keyOf(r)} → ${source}/${name}${copy.hidden ? ' (hidden)' : ''}${copy.variant_of ? `, variant_of ${copy.variant_of}` : ''}`)
        }
        // authors written as plain names (catalogs of before 2026-12-05): as objects (authors.mjs); objects stay as they are
        const authors = parse(rest.authors, null)
        if (Array.isArray(authors) && authors.some(a => typeof a === 'string')) rest.authors = JSON.stringify(toAuthors(authors))
        // a licence written as a note: its SPDX expression, the note kept
        const spdx = spdxOf(rest.license)
        if (spdx.note) {
            if (spdx.license === undefined) problems.push(`${keyOf(r)}: licence ${rest.license} is no SPDX expression`)
            else { licences.push(`${keyOf(r)}: ${rest.license} → ${spdx.license}`); rest.license = spdx.license; metadata = {...metadata, license_note: metadata.license_note ?? spdx.note} }
        }
        // the variants a list gives its files (Blender's studio GLBs)
        if (Array.isArray(metadata.files)) metadata = {...metadata, files: metadata.files.map(f => !f.variant && variants.has(f.url) ? {...f, variant: variants.get(f.url)} : f)}
        // an environment's single HDR/EXR as its default where the default is a zip (ambientCG: F6)
        if (kind === 'environment' && Array.isArray(metadata.files)) {
            const files = singleFileDefault(metadata.files)
            if (files !== metadata.files) {
                const def = files[0]
                defaults.push(`${keyOf(r)}: ${def.format} ${def.resolution}`)
                rest.url = def.url
                rest.size = def.size ?? null
                metadata = {...metadata, files, ...def.width ? {width: def.width, height: def.height} : {}}
            }
        }
        return {...rest, kind, source, name, tags: JSON.stringify(tags), metadata: JSON.stringify(metadata), parts: parts.get(`${source}/${name}`) ?? []}
    })
    // links: a model's uses of its textures are its parts now; the rest by the new keys, relations snake_case
    const linksOut = [], seen = new Set(), dropIds = []
    let dropped = 0, rewritten = 0, dangling = 0
    for (const l of links) {
        if (byKey.has(l.to_asset) && isPart(byKey.get(l.to_asset)) || byKey.has(l.from_asset) && isPart(byKey.get(l.from_asset))) { dropped++; dropIds.push(l.id); continue }
        const from = renamed.get(l.from_asset), to = renamed.get(l.to_asset)
        if (!from || !to) { dangling++; dropIds.push(l.id); problems.push(`link ${l.from_asset} ${l.relation} ${l.to_asset}: to or from an asset not in the rows (dropped)`); continue }
        const relation = relationOf(l.relation)
        if (from !== l.from_asset || to !== l.to_asset || relation !== l.relation) rewritten++
        const k = `${from}|${relation}|${to}`
        if (seen.has(k)) { dropIds.push(l.id); continue }
        seen.add(k)
        linksOut.push({id: l.id, from_asset: from, relation, to_asset: to})
    }
    // the links the migration adds (a bucket copy's variant_of) get an id from what they link: the same on every run
    for (const l of extraLinks) {
        const k = `${l.from_asset}|${l.relation}|${l.to_asset}`
        if (seen.has(k)) continue
        seen.add(k)
        linksOut.push({id: crypto.createHash('sha256').update(k).digest('base64url').slice(0, 22), ...l})
    }
    const keys = new Set(out.map(r => `${r.source}/${r.name}`))
    for (const l of linksOut) problems.push(...linkProblems(l, keys))
    const moved = [...renamed].filter(([a, b]) => a !== b)
    return {rows: out, links: linksOut, problems, collisions, kindChanges, moved, partRows, copies, licences, defaults, textures, dropLinkIds: dropIds,
        texturesMoved: rows.filter(isPart).length, linksDropped: dropped, linksRewritten: rewritten, linksDangling: dangling}
}

/** JSON with sorted keys, to compare */
const canon = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(key => [key, x[key]])) : x)
/** What differs between an asset as written and as the API reads it back */
function differences(asset, read) {
    const out = []
    for (const k of ['kind', 'source', 'name', 'label', 'license', 'source_url', 'url', 'thumb_url', 'video_url', 'size', 'triangles', 'poly', 'status', 'commercial', 'attribution', 'created'])
        if (k in asset && canon(asset[k] ?? null) !== canon(read[k] ?? null)) out.push(`${k}: ${canon(asset[k])} → ${canon(read[k])}`)
    if (canon(asset.authors) !== canon(read.authors)) out.push('authors')
    if (canon(asset.metadata) !== canon(read.metadata ?? {})) out.push('metadata')
    if (canon([...asset.tags].sort()) !== canon(read.tags)) out.push('tags')
    if (canon(asset.files) !== canon(read.files)) out.push(`files (${asset.files.length} → ${read.files?.length})`)
    if (canon(asset.parts) !== canon(read.parts ?? [])) out.push(`parts (${asset.parts.length} → ${read.parts?.length})`)
    if (read.key !== `${asset.source}/${asset.name}`) out.push(`key ${read.key}`)
    return out
}

if (import.meta.url === `file://${process.argv[1]}`) await main()

async function main() {
    const {values: args} = parseArgs({options: {
        api: {type: 'string', default: 'https://cloud.threepipe.org'},
        'token-file': {type: 'string'},
        from: {type: 'string'},
        export: {type: 'string'},
        convert: {type: 'string'},
        to: {type: 'string'},
        apply: {type: 'boolean', default: false},
        purge: {type: 'boolean', default: false},
        backup: {type: 'string'},
        generators: {type: 'string'},
        'generators-dir': {type: 'string'},
    }})
    // the generator modules' build (an a/ folder URL, and its local copy before the upload): every row's generator is
    // pinned to it (sha256 and chunks); a row with a generator and no pin is refused, as the Worker refuses it
    const pins = args.generators ? {base: args.generators.endsWith('/') ? args.generators : args.generators + '/', dir: args['generators-dir']} : undefined
    if (args.convert) return convert(args.convert, args.to, args.from, pins)
    const token = adminToken(args['token-file'])
    const copy = !!args.from
    const save = (dir, rows, links) => {
        fs.mkdirSync(dir, {recursive: true})
        fs.writeFileSync(path.join(dir, 'assets.json'), JSON.stringify(rows))
        fs.writeFileSync(path.join(dir, 'links.json'), JSON.stringify(links))
        fs.writeFileSync(path.join(dir, 'export.json'), JSON.stringify({api: args.api, at: new Date().toISOString(), rows: rows.length, links: links.length}, null, 2))
    }
    // the export is the only copy of the rows the migration deletes: read with the token (an anonymous read of the table
    // API can be an edge-cached answer, and stale)
    if (args.export && !token) throw new Error('--export needs the admin token (--token-file): anonymous reads can come from the edge cache')

    const rows = copy ? JSON.parse(fs.readFileSync(path.join(args.from, 'assets.json'), 'utf8')) : await selectAll(args.api, 'threepipe_assets', {token})
    const links = copy ? JSON.parse(fs.readFileSync(path.join(args.from, 'links.json'), 'utf8')) : await selectAll(args.api, 'threepipe_asset_links', {token})
    console.log(`${rows.length} rows and ${links.length} links ${copy ? `from ${args.from}` : `in ${args.api}`}`)
    if (args.export) {
        save(args.export, rows, links)
        console.log(`saved to ${args.export} (assets.json, links.json, export.json); nothing written to the catalog. Keep it until the read-back after --apply passes`)
    }
    // rows written by POST /api/v1/catalog/assets (a key) are in the new shape: their files are in the files table, not here
    const converted = rows.filter(r => r.key)
    if (converted.length) throw new Error(`${converted.length} rows have a key already (written in the new shape, e.g. ${converted[0].key}): migrate from an export of the catalog of before (--from)`)

    const count = (list, f) => list.reduce((m, x) => { const k = String(f(x)); m[k] = (m[k] ?? 0) + 1; return m }, {})
    const m = migrateRows(rows, links)
    if (pins) m.rows = await Promise.all(m.rows.map(r => pinRow(r, pins)))
    const assets = [], problems = [...m.problems]
    for (const row of m.rows) {
        const {id, asset, problems: p} = toAsset(row, {keepCreated: true})
        if (p.length) problems.push(`${id}: ${p.join('; ')}`)
        else assets.push(asset)
    }
    const files = assets.reduce((n, a) => n + a.files.length, 0), tags = assets.reduce((n, a) => n + a.tags.length, 0)
    console.log(`kinds before: ${JSON.stringify(count(rows, r => r.kind))}`)
    console.log(`kinds after: ${JSON.stringify(count(assets, a => a.kind))} (${JSON.stringify(count(m.kindChanges, x => x))})`)
    console.log(`sets before: ${JSON.stringify(count(rows, r => r.set_name ?? r.source))}`)
    console.log(`sources after: ${JSON.stringify(count(assets, a => a.source))}`)
    console.log(`moved to another key: ${m.moved.length} (${JSON.stringify(count(m.moved, ([a, b]) => `${a.split('/')[0]} → ${b.split('/')[0]}`))})`)
    console.log(`name collisions: ${m.collisions.length}${m.collisions.length ? '\n  ' + m.collisions.join('\n  ') : ''}`)
    console.log(`bucket copies of others' models: ${m.copies.length}${m.copies.length ? '\n  ' + m.copies.join('\n  ') : ''}`)
    console.log(`licences from notes: ${m.licences.length}${m.licences.length ? '\n  ' + m.licences.join('\n  ') : ''}`)
    console.log(`textures of their own (not embedded), kept as textures: ${m.textures.length}${m.textures.length ? '\n  ' + m.textures.join('\n  ') : ''}`)
    console.log(`environments with a single file as the default (was a zip): ${m.defaults.length} (${JSON.stringify(count(m.defaults, d => d.split(': ')[1]))})`)
    console.log(`embedded textures out of the asset list: ${m.texturesMoved} rows → ${m.partRows} parts of ${assets.filter(a => a.parts.length).length} models (${JSON.stringify(count(assets.flatMap(a => a.parts), p => p.role ?? 'none'))})`)
    console.log(`links: ${links.length} → ${m.links.length}: ${m.linksDropped} model-uses-texture links dropped (parts now), ${m.linksRewritten} rewritten (keys, relation names), ${m.linksDangling} dangling dropped; relations ${JSON.stringify(count(m.links, l => l.relation))}`)
    console.log(`files rows: ${files} (${JSON.stringify(count(assets.flatMap(a => a.files), f => `${f.format}${f.variant ? '/' + f.variant : ''}`))}); tags rows: ${tags} (${new Set(assets.flatMap(a => a.tags)).size} distinct)`)
    console.log(`status: ${JSON.stringify(count(assets, a => a.status))}; commercial: ${JSON.stringify(count(assets, a => a.commercial))}; attribution: ${JSON.stringify(count(assets, a => a.attribution))}`)
    console.log(`generators: ${assets.filter(a => a.metadata.generator).length}${pins ? `, pinned to ${pins.base}` : ' (not pinned: --generators)'}`)
    console.log(`request bodies: ${(JSON.stringify(assets).length / 1e6).toFixed(1)} MB in all`)
    if (problems.length) console.log(`problems (nothing is written for these rows):\n  ${problems.join('\n  ')}`)
    if (!args.apply) {
        console.log('read only; nothing written (--apply writes)')
        process.exit(problems.length ? 1 : 0)
    }
    if (problems.length) throw new Error('not applied: fix the problems above first')
    if (!token) throw new Error('no token: ADMIN_SERVICE_TOKEN (environment or --token-file), or a staff key TP_CLOUD_KEY (environment or ~/.config/threepipe-cloud/.env)')

    if (!copy) {
        const backup = args.backup ?? path.join('tmp', `catalog-migrate-${new Date().toISOString().replace(/[:.]/g, '-')}`)
        save(backup, rows, links)
        console.log(`the rows and links as read: ${backup}`)
    }
    const admin = async(table, op, body) => {
        const res = await fetch(`${args.api}/api/v1/table/${table}/${op}`, {method: 'POST', headers: {authorization: `Bearer ${token}`, 'content-type': 'application/json'}, body: JSON.stringify(body)})
        if (!res.ok) throw new Error(`${table} ${op}: ${res.status} ${(await res.text()).slice(0, 300)}`)
        return res.json()
    }
    const q = s => JSON.stringify(s)
    // deletes by a list of values, in requests whose `where` stays under teenybase's 1,000 characters
    const deleteWhere = async(table, column, values) => {
        let parts = []
        const flush = async() => { if (parts.length) await admin(table, 'delete', {where: parts.join(' | ')}); parts = [] }
        for (const v of values) {
            const part = `${column} == ${q(v)}`
            if (parts.length && [...parts, part].join(' | ').length > 950) await flush()
            parts.push(part)
        }
        await flush()
    }
    const start = Date.now()
    // what is in the tables now (the deployed schema: `source`, the old values until this has run)
    const target = await selectAll(args.api, 'threepipe_assets', {token, select: 'id,source,name,key'})
    const exportIds = new Set(rows.map(r => r.id))
    const newKeys = new Set(assets.map(a => `${a.source}/${a.name}`)), newIds = new Map(assets.map(a => [a.id, `${a.source}/${a.name}`]))
    // the keys of the export that no asset has now (old set keys, textures): their files, tags, parts and links go
    const goneKeys = new Set(rows.map(r => `${r.set_name ?? r.source}/${r.name}`).filter(k => !newKeys.has(k)))
    // a row of the old shape (no key) that is not in the export was written after it: export again, nothing is deleted
    const unexported = target.filter(t => !t.key && !exportIds.has(t.id))
    if (unexported.length) throw new Error(`${unexported.length} rows of the old shape are not in the export (written after it, e.g. ${unexported[0].source}/${unexported[0].name}): export again; nothing written`)
    // a row whose id an asset takes under another key goes first (the asset is written with that id); only rows of the export
    const first = target.filter(t => newIds.has(t.id) && newIds.get(t.id) !== `${t.source}/${t.name}`)
    await deleteWhere('threepipe_assets', 'id', first.map(t => t.id))
    const failures = await writeAssets(args.api, token, assets)
    if (failures.length) throw new Error(`${failures.length} requests failed (nothing else deleted; run again):\n  ${failures.map(f => f.message).join('\n  ')}`)
    // the rows of the export no asset replaced in place (old keys, textures). Not those deleted first: their ids are the
    // new rows' now. Rows not from the export (inserts since the first run) stay.
    const leftover = target.filter(t => exportIds.has(t.id) && !newKeys.has(`${t.source}/${t.name}`) && !newIds.has(t.id))
    await deleteWhere('threepipe_assets', 'id', leftover.map(t => t.id))
    for (const table of ['threepipe_asset_files', 'threepipe_asset_tags', 'threepipe_asset_parts']) {
        const stale = [...new Set((await selectAll(args.api, table, {token, select: 'asset'})).map(r => r.asset))].filter(k => goneKeys.has(k))
        await deleteWhere(table, 'asset', stale)
    }
    // the links: the export's that are dropped (a texture's, a duplicate) and any to or from a key that is gone; then the
    // export's links by the new keys (REPLACE: the same id, or the same from, relation and to). Others' links stay.
    await deleteWhere('threepipe_asset_links', 'id', m.dropLinkIds)
    const staleLinks = (await selectAll(args.api, 'threepipe_asset_links', {token, select: 'id,from_asset,to_asset'})).filter(l => goneKeys.has(l.from_asset) || goneKeys.has(l.to_asset))
    await deleteWhere('threepipe_asset_links', 'id', staleLinks.map(l => l.id))
    for (let i = 0; i < m.links.length; i += 24) await admin('threepipe_asset_links', 'insert', {values: m.links.slice(i, i + 24), or: 'REPLACE'})
    console.log(`${assets.length} assets written, ${first.length + leftover.length} old rows deleted, the export's ${m.dropLinkIds.length} dropped links and ${staleLinks.length} links of gone keys removed, ${m.links.length} links written in ${((Date.now() - start) / 1000).toFixed(1)} s`)
    if (args.purge) console.log(await purgeCatalog(args.api, token))

    // every asset read back through the API and compared with what was written; the counts of the tables
    const queue = [...assets], wrong = []
    await Promise.all(Array.from({length: 8}, async() => {
        while (queue.length) {
            const a = queue.shift()
            const res = await fetch(`${args.api}/api/v1/catalog/assets/${encodeURIComponent(a.source)}/${encodeURIComponent(a.name)}`, {headers: {authorization: `Bearer ${token}`}})
            const d = res.ok ? differences(a, await res.json()) : [`HTTP ${res.status}`]
            if (d.length) wrong.push(`${a.source}/${a.name}: ${d.join('; ')}`)
        }
    }))
    const after = await selectAll(args.api, 'threepipe_assets', {token, select: 'id,source,name,key'})
    const ids = after.filter(r => newIds.get(r.id) === r.key).length
    const others = after.filter(r => !newIds.has(r.id) && !newKeys.has(r.key))
    // what differs, by field (a row already in the target under its key keeps its own id and created)
    const fields = count(wrong.flatMap(w => w.slice(w.indexOf(': ') + 2).split('; ').map(d => d.split(/[: (]/)[0])), x => x)
    console.log(`read back: ${assets.length - wrong.length} of ${assets.length} assets as written${wrong.length ? `; different: ${JSON.stringify(fields)}, e.g.\n  ${wrong.slice(0, 20).join('\n  ')}` : ''}`)
    console.log(`the table: ${after.length} rows (${after.filter(r => !r.key).length} without a key), ${ids} with the id of the row they come from, ${others.length} not from the export (inserts since, kept)`)
    process.exit(wrong.length || after.length - others.length !== assets.length ? 1 : 0)
}

/**
 * --convert: rows built before 2026-12-10 (catalog.json with `set_name`, kinds scene/hdri, links by the old keys) in the
 * shape assets -- insert takes, by the migration's own rules (migrateRows): written to <to>/catalog.json with the rows'
 * other fields (previews, linked) kept. A link to an asset outside the file is a problem: convert it with its rows.
 * --from <export>: an asset of the file that the export has too keeps the export's links from it (by their new keys) as
 * well as the file's: assets -- insert replaces an asset's links, so a gallery written again keeps linking every model
 * (batch-2's gallery: the 77 of the export and its 20 new ones).
 */
async function convert(file, to, from, pins) {
    if (!to) throw new Error('--convert <catalog.json> needs --to <dir>')
    const catalog = JSON.parse(fs.readFileSync(file, 'utf8'))
    let rows = catalog.rows
    const links = catalog.links ?? []
    if (from) {
        const exported = JSON.parse(fs.readFileSync(path.join(from, 'assets.json'), 'utf8'))
        const keys = new Set(rows.map(r => `${r.set_name ?? r.source}/${r.name}`))
        const theirs = JSON.parse(fs.readFileSync(path.join(from, 'links.json'), 'utf8')).filter(l => keys.has(l.from_asset))
        // the export's rows the links name, converted with the file's (their new keys), written only when the file has them
        const named = new Set(theirs.map(l => l.to_asset))
        const extra = exported.filter(r => named.has(`${r.set_name}/${r.name}`) && !keys.has(`${r.set_name}/${r.name}`))
        const all = migrateRows([...rows, ...extra], [...links, ...theirs])
        const extraKeys = new Set(extra.map(r => r.id))
        rows = all.rows.filter(r => !extraKeys.has(r.id))
        const m = {...all, rows: pins ? await Promise.all(rows.map(r => pinRow(r, pins))) : rows}
        console.log(`--from ${from}: ${theirs.length} links of the export from the file's assets kept (${extra.length} assets they name are in the catalog already)`)
        return writeConverted(catalog, m, file, to)
    }
    const m = migrateRows(rows, links)
    if (pins) m.rows = await Promise.all(m.rows.map(r => pinRow(r, pins)))
    return writeConverted(catalog, m, file, to)
}

function writeConverted(catalog, m, file, to) {
    const problems = [...m.problems]
    for (const row of m.rows) {
        const {id, problems: p} = toAsset(row)
        if (p.length) problems.push(`${id}: ${p.join('; ')}`)
    }
    console.log(`${catalog.rows.length} rows → ${m.rows.length} assets (${m.moved.length} re-keyed, ${m.kindChanges.length} kinds changed), ${m.links.length} links`)
    if (problems.length) {
        console.log(`problems, nothing written:\n  ${problems.join('\n  ')}`)
        process.exit(1)
    }
    fs.mkdirSync(to, {recursive: true})
    const rows = m.rows.map(r => ({...r, parts: r.parts?.length ? r.parts : undefined}))
    fs.writeFileSync(path.join(to, 'catalog.json'), JSON.stringify({rows, links: m.links.map(l => ({from_asset: l.from_asset, relation: l.relation, to_asset: l.to_asset})), failed: catalog.failed ?? [], converted_from: file}, null, 2))
    console.log(`written to ${path.join(to, 'catalog.json')}: npm run assets -- insert --out ${to} --remote`)
}
