// Rewrites the authors of the rows already in the tables as {name, role, kind, url?, credit?} objects (authors.mjs),
// with the ai-generated / ai-assisted tags they give, keeping everything else of the rows. New builds write objects.
//
//   npm run assets -- migrate-authors [--api <url>] [--token-file <file>] [--apply]
//
// Run it when nothing else writes rows with the old shape (the render loops insert rows from their own catalogs).
import {parseArgs} from 'node:util'
import {aiTags, toAuthors} from './authors.mjs'
import {adminToken, readAssets, writeAssets} from './catalog-tables.mjs'

const {values: args} = parseArgs({options: {
    api: {type: 'string', default: 'https://cloud.threepipe.org'},
    'token-file': {type: 'string'},
    apply: {type: 'boolean', default: false},
}})
// the catalog tables are admin-only, reads too
const token = adminToken(args['token-file'])
if (!token) throw new Error('no token: ADMIN_SERVICE_TOKEN (environment or --token-file), or a staff key TP_CLOUD_KEY (environment or ~/.config/threepipe-cloud/.env)')

const rows = await readAssets(args.api, token)
const changed = [], kinds = {}
for (const asset of rows) {
    const before = asset.authors
    if (!Array.isArray(before) || !before.length) continue
    // a manifest's port_of was written into the authors as a plain string before ("mrdoob, Codevember 2026 / 18 /
    // Pendulum (MIT)", the amiens world): the person whose work it ports, their work as credit
    const port = before.findIndex(a => typeof a === 'string' && /^[^,()]+,\s*Codevember\b/.test(a))
    const authors = port < 0 ? toAuthors(before) : toAuthors(before.filter((_, i) => i !== port), {original: before[port].replace(/\s*\(MIT\)\s*$/, '')})
    for (const a of authors) kinds[`${a.role}/${a.kind}`] = (kinds[`${a.role}/${a.kind}`] ?? 0) + 1
    const tags = [...new Set([...asset.tags, ...aiTags(authors)])].sort()
    if (JSON.stringify(authors) === JSON.stringify(before) && JSON.stringify(tags) === JSON.stringify(asset.tags)) continue
    changed.push({...asset, authors, tags})
}
console.log(`${rows.length} assets; ${changed.length} get object authors; roles/kinds: ${JSON.stringify(kinds)}`)
for (const r of changed.slice(0, 3)) console.log(`  ${r.source}/${r.name}: ${JSON.stringify(r.authors)}`)
if (!args.apply) { console.log('checked; nothing written (--apply writes)'); process.exit(0) }
const failures = await writeAssets(args.api, token, changed)
console.log(failures.length ? `${failures.length} requests failed:\n${failures.map(f => f.message).join('\n')}` : `${changed.length} assets written`)
process.exit(failures.length ? 1 : 0)
