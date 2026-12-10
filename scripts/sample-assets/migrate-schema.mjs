// Converts the catalog's rows of before 2026-12-10 (services/cloud/teenybase.ts of then: `set_name`, kinds hdri, scene and
// texture, the files in metadata.files, the status as a tag) to the catalog of 2026-12-10:
// - a kind is the viewer that shows the asset: hdri → environment; a scene → model with the tag `world`, or page when it is
//   a page (tag page); model, material stay.
// - `source` (who made it) instead of the set: threepipe's own sets (models, scenes, demos, minimal, tests) → threepipe;
//   the processed Poly Haven scans the worlds use (tag world-asset, from polyhaven.com) → poly-haven; others keep their
//   name. The tags keep threepipe's apart: demos get `demo`, minimal `minimal`, tests `test` (the models have theirs:
//   generator, world-asset, ...; the scenes get `world`). A name taken twice in a source gets the old set's name after it
//   (`<name>-<set>`), reported.
// - the embedded textures (kind texture, tag embedded: an image inside a model's file) are no assets now: each is a part
//   of every model that uses it (threepipe_asset_parts), one per material slot, and its `uses` links go.
// - the links name the assets by their new keys.
// - each row's metadata.files become rows of threepipe_asset_files, its tags rows of threepipe_asset_tags, the status
//   tags the `status` column, and the licence `commercial` and `attribution` (catalog-tables.mjs toAsset). Everything else
//   stays: previews (thumb_url, video_url, metadata.thumbnails, videos, screenshots), light, exposure, views, counts,
//   authors, the id and created. File and preview URLs don't change.
//
//   npm run assets:migrate-schema -- --export <dir>                      before the deploy: saves every row and link (reads only)
//   npm run assets:migrate-schema -- [--from <dir>] [--api <url>]        what it would do (reads only)
//   npm run assets:migrate-schema -- --from <dir> --api <url> --token-file <file> --apply [--purge]
//
// The deploy (services/cloud/README.md): --export the rows before it, deploy (it renames set_name to source and adds the
// columns and tables), then --from the export --apply. --apply writes every asset (a row already there under its source
// and name is updated, keeping its id and created; a new one gets the id and created of the row it comes from), deletes
// the rows it replaced (the old keys, the textures) with their files, tags and parts, replaces the links, and reads every
// asset back (GET /api/v1/catalog/assets/<source>/<name>) to compare. Running it again with the same export gives the
// same tables. Without --from it reads the tables of --api (with --apply, after saving them to --backup, default
// tmp/catalog-migrate-<time>/, the shape --from reads). --purge: purges the catalog's cached responses at the edge after.
// The admin token: ADMIN_SERVICE_TOKEN from the environment or --token-file (a .prod.vars or .dev.vars). Never printed.
// Reads without a token work only on a worker from before 2026-12-07, where the tables were public.
import fs from 'node:fs'
import path from 'node:path'
import {parseArgs} from 'node:util'
import {adminToken, purgeCatalog, selectAll, toAsset, writeAssets} from './catalog-tables.mjs'

/** threepipe's own sets before 2026-12-10, in the order they keep a name taken twice */
const OWN_SETS = ['models', 'scenes', 'demos', 'minimal', 'tests']
/** the tag a row of threepipe's sets gets, so the sets stay apart in source threepipe */
const SET_TAGS = {demos: 'demo', minimal: 'minimal', tests: 'test'}
const parse = (v, fallback) => v === null || v === undefined || v === '' ? fallback : typeof v === 'string' ? JSON.parse(v) : v

/**
 * The rows and links of before as rows of 2026-12-10 (still the older row shape toAsset reads, with `source` and `parts`),
 * the links by the new keys, and what changed.
 */
export function migrateRows(rows, links) {
    const problems = []
    const setOf = r => r.set_name ?? r.source
    const keyOf = r => `${setOf(r)}/${r.name}`
    const tagsOf = r => parse(r.tags, [])
    const byKey = new Map(rows.map(r => [keyOf(r), r]))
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
        if (tagsOf(r).includes('world-asset') && /^https:\/\/polyhaven\.com\//.test(r.source_url ?? '')) return 'poly-haven'
        return 'threepipe'
    }
    // names: a row keeps its name in its source unless another row has it; the row whose set is named like the source
    // keeps it first, then threepipe's sets in OWN_SETS order, then by name
    const rank = r => setOf(r) === sourceOf(r) ? -1 : OWN_SETS.indexOf(setOf(r))
    const assets = rows.filter(r => !isPart(r)).sort((a, b) => rank(a) - rank(b) || keyOf(a).localeCompare(keyOf(b)))
    const taken = new Set(), renamed = new Map(), collisions = []
    for (const r of assets) {
        const source = sourceOf(r)
        let name = r.name
        if (taken.has(`${source}/${name}`.toLowerCase())) {
            name = `${r.name}-${setOf(r)}`
            for (let i = 2; taken.has(`${source}/${name}`.toLowerCase()); i++) name = `${r.name}-${setOf(r)}-${i}`
            collisions.push(`${keyOf(r)} → ${source}/${name} (${source}/${r.name} is taken)`)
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
    const kindChanges = []
    const out = assets.map(r => {
        const [source, name] = renamed.get(keyOf(r)).split(/\/(.*)/s)
        let kind = r.kind, tags = tagsOf(r)
        if (kind === 'hdri') kind = 'environment'
        else if (kind === 'scene' && tags.includes('page')) { kind = 'page'; tags = tags.filter(t => t !== 'page') }
        else if (kind === 'scene') { kind = 'model'; if (!tags.includes('world')) tags = [...tags, 'world'] }
        else if (kind === 'texture') problems.push(`${keyOf(r)}: a texture that is not embedded stays a texture`)
        if (kind !== r.kind) kindChanges.push(`${r.kind} → ${kind}`)
        const setTag = SET_TAGS[setOf(r)]
        if (setTag && !tags.includes(setTag)) tags = [...tags, setTag]
        const rest = {...r}
        delete rest.set_name
        return {...rest, kind, source, name, tags: JSON.stringify(tags), parts: parts.get(`${source}/${name}`) ?? []}
    })
    // links: a model's uses of its textures are its parts now; the rest by the new keys
    const linksOut = [], seen = new Set()
    let dropped = 0, rewritten = 0, dangling = 0
    for (const l of links) {
        if (byKey.has(l.to_asset) && isPart(byKey.get(l.to_asset)) || byKey.has(l.from_asset) && isPart(byKey.get(l.from_asset))) { dropped++; continue }
        const from = renamed.get(l.from_asset), to = renamed.get(l.to_asset)
        if (!from || !to) { dangling++; problems.push(`link ${l.from_asset} ${l.relation} ${l.to_asset}: to or from an asset not in the rows (dropped)`); continue }
        if (from !== l.from_asset || to !== l.to_asset) rewritten++
        const k = `${from}|${l.relation}|${to}`
        if (seen.has(k)) continue
        seen.add(k)
        linksOut.push({id: l.id, from_asset: from, relation: l.relation, to_asset: to})
    }
    const moved = [...renamed].filter(([a, b]) => a !== b)
    return {rows: out, links: linksOut, problems, collisions, kindChanges, moved, partRows,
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
        apply: {type: 'boolean', default: false},
        purge: {type: 'boolean', default: false},
        backup: {type: 'string'},
    }})
    const token = adminToken(args['token-file'])
    const copy = !!args.from
    const save = (dir, rows, links) => {
        fs.mkdirSync(dir, {recursive: true})
        fs.writeFileSync(path.join(dir, 'assets.json'), JSON.stringify(rows))
        fs.writeFileSync(path.join(dir, 'links.json'), JSON.stringify(links))
    }

    const rows = copy ? JSON.parse(fs.readFileSync(path.join(args.from, 'assets.json'), 'utf8')) : await selectAll(args.api, 'threepipe_assets', {token})
    const links = copy ? JSON.parse(fs.readFileSync(path.join(args.from, 'links.json'), 'utf8')) : await selectAll(args.api, 'threepipe_asset_links', {token})
    console.log(`${rows.length} rows and ${links.length} links ${copy ? `from ${args.from}` : `in ${args.api}`}`)
    if (args.export) {
        save(args.export, rows, links)
        console.log(`saved to ${args.export} (assets.json, links.json); nothing written to the catalog`)
    }
    // rows written by POST /api/v1/catalog/assets (a key) are in the new shape: their files are in the files table, not here
    const converted = rows.filter(r => r.key)
    if (converted.length) throw new Error(`${converted.length} rows have a key already (written in the new shape, e.g. ${converted[0].key}): migrate from an export of the catalog of before (--from)`)

    const count = (list, f) => list.reduce((m, x) => { const k = String(f(x)); m[k] = (m[k] ?? 0) + 1; return m }, {})
    const m = migrateRows(rows, links)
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
    console.log(`embedded textures out of the asset list: ${m.texturesMoved} rows → ${m.partRows} parts of ${assets.filter(a => a.parts.length).length} models (${JSON.stringify(count(assets.flatMap(a => a.parts), p => p.role ?? 'none'))})`)
    console.log(`links: ${links.length} → ${m.links.length}: ${m.linksDropped} model-uses-texture links dropped (parts now), ${m.linksRewritten} rewritten to new keys, ${m.linksDangling} dangling dropped`)
    console.log(`files rows: ${files}; tags rows: ${tags} (${new Set(assets.flatMap(a => a.tags)).size} distinct)`)
    console.log(`status: ${JSON.stringify(count(assets, a => a.status))}; commercial: ${JSON.stringify(count(assets, a => a.commercial))}; attribution: ${JSON.stringify(count(assets, a => a.attribution))}`)
    console.log(`request bodies: ${(JSON.stringify(assets).length / 1e6).toFixed(1)} MB in all`)
    if (problems.length) console.log(`problems (nothing is written for these rows):\n  ${problems.join('\n  ')}`)
    if (!args.apply) {
        console.log('read only; nothing written (--apply writes)')
        process.exit(problems.length ? 1 : 0)
    }
    if (problems.length) throw new Error('not applied: fix the problems above first')
    if (!token) throw new Error('no ADMIN_SERVICE_TOKEN: set it in the environment or give --token-file')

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
    const target = await selectAll(args.api, 'threepipe_assets', {token, select: 'id,source,name'})
    const newKeys = new Set(assets.map(a => `${a.source}/${a.name}`)), newIds = new Map(assets.map(a => [a.id, `${a.source}/${a.name}`]))
    // a row whose id an asset takes under another key goes first (the asset is written with that id)
    const first = target.filter(t => newIds.has(t.id) && newIds.get(t.id) !== `${t.source}/${t.name}`)
    await deleteWhere('threepipe_assets', 'id', first.map(t => t.id))
    const failures = await writeAssets(args.api, token, assets)
    if (failures.length) throw new Error(`${failures.length} requests failed (nothing else deleted; run again):\n  ${failures.join('\n  ')}`)
    // the rows no asset replaced in place (old keys, textures), and the files, tags and parts of keys that are gone. Not
    // those deleted first: their ids are the new rows' now
    const leftover = target.filter(t => !newKeys.has(`${t.source}/${t.name}`) && !newIds.has(t.id))
    await deleteWhere('threepipe_assets', 'id', leftover.map(t => t.id))
    for (const table of ['threepipe_asset_files', 'threepipe_asset_tags', 'threepipe_asset_parts']) {
        const stale = [...new Set((await selectAll(args.api, table, {token, select: 'asset'})).map(r => r.asset))].filter(k => !newKeys.has(k))
        await deleteWhere(table, 'asset', stale)
    }
    // the links: all of them again, by the new keys
    await admin('threepipe_asset_links', 'delete', {where: 'id != \'\''})
    for (let i = 0; i < m.links.length; i += 24) await admin('threepipe_asset_links', 'insert', {values: m.links.slice(i, i + 24), or: 'REPLACE'})
    console.log(`${assets.length} assets written, ${first.length + leftover.length} old rows deleted, ${m.links.length} links in ${((Date.now() - start) / 1000).toFixed(1)} s`)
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
    // what differs, by field (a row already in the target under its key keeps its own id and created)
    const fields = count(wrong.flatMap(w => w.slice(w.indexOf(': ') + 2).split('; ').map(d => d.split(/[: (]/)[0])), x => x)
    console.log(`read back: ${assets.length - wrong.length} of ${assets.length} assets as written${wrong.length ? `; different: ${JSON.stringify(fields)}, e.g.\n  ${wrong.slice(0, 20).join('\n  ')}` : ''}`)
    console.log(`the table: ${after.length} rows (${after.filter(r => !r.key).length} without a key), ${ids} with the id of the row they come from`)
    process.exit(wrong.length || after.length !== assets.length ? 1 : 0)
}
