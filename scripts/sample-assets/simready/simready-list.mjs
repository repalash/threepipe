// NVIDIA SimReady Assets (https://huggingface.co/datasets/nvidia/simready-assets, CC-BY-4.0) as lists/simready.json:
// one model row per asset (its folder), the default file the root USD linked on Hugging Face and not fetched, NVIDIA's
// own render its cover; and one link row for the dataset, which every asset row is derived_from (it is taken from it).
// The rows are wip until threepipe has a GLB of each (PLAN.md): threepipe doesn't load USD with MDL materials.
//
//   npm run assets -- simready [--cache <dir>] [--limit N]
//
// It reads, per asset, three small JSON files of its package: .metadata/com.nvidia.simready.root_usds.json (the root
// USDs), com.nvidia.simready.packaging.json (its id, licence and hashes) and .metadata/com.nvidia.simready.packaging.bom.json
// (every file with its size: the physics payloads, MDL materials, textures, thumbnails), cached in --cache. Nothing else
// is downloaded here; the build fetches each cover (simready_usd/.thumbs/256x256/<root>.png, 1024 px square) for our
// thumbnails. Hugging Face asks scripts to go easy: two requests at a time, with a plain user agent, waiting out a 429.
import fs from 'node:fs'
import path from 'node:path'
import {parseArgs} from 'node:util'

const here = import.meta.dirname
const {values: args} = parseArgs({options: {
    cache: {type: 'string', default: '/tmp/batches/simready/meta'},
    limit: {type: 'string'},
}})
const UA = {'user-agent': 'threepipe-catalog'}
const REPO = 'https://huggingface.co/datasets/nvidia/simready-assets'
const RAW = `${REPO}/resolve/main`
const DATASET = 'nvidia/simready-assets'
fs.mkdirSync(args.cache, {recursive: true})

async function get(url, {json = true} = {}) {
    for (let i = 0; ; i++) {
        const r = await fetch(url, {headers: UA}).catch(e => ({ok: false, status: e.cause?.code ?? 'network'}))
        if (r.ok) return json ? r.json() : r
        if (r.status === 404) return undefined
        if (i >= 10) throw new Error(`${url}: ${r.status}`)
        // too many requests: as long as Hugging Face asks (Retry-After), else a minute
        const wait = r.status === 429 ? (parseInt(r.headers?.get('retry-after') ?? '') || 60) * 1000 : 2000 * 2 ** Math.min(i, 5)
        await new Promise(res => setTimeout(res, wait))
    }
}
/** a cached JSON file of an asset's package */
async function packageJson(folder, rel) {
    const file = path.join(args.cache, folder, rel.replace(/\//g, '__'))
    if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'))
    const v = await get(`${RAW}/${folder}/${rel}`) ?? null
    fs.mkdirSync(path.dirname(file), {recursive: true})
    fs.writeFileSync(file, JSON.stringify(v))
    return v
}

// the folders: the tree's top level, paged by its Link header
async function folders() {
    const file = path.join(args.cache, 'tree.json')
    if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'))
    const out = []
    let url = `https://huggingface.co/api/datasets/nvidia/simready-assets/tree/main`
    while (url) {
        const r = await get(url, {json: false})
        out.push(...(await r.json()).filter(x => x.type === 'directory').map(x => x.path))
        url = /<([^>]+)>;\s*rel="next"/i.exec(r.headers.get('link') ?? '')?.[1]
    }
    fs.writeFileSync(file, JSON.stringify(out))
    return out
}
async function pool(items, n, fn) {
    const queue = [...items], results = []
    await Promise.all(Array.from({length: n}, async() => { while (queue.length) { const x = queue.shift(); results.push(await fn(x)) } }))
    return results
}

const slug = s => String(s).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/-{2,}/g, '-').replace(/^[-.]+|[-.]+$/g, '')
const words = s => s.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim().toLowerCase()
/** "food_beverage_ginBottle_c01" → label "Beverage gin bottle (c01)", tags food */
function describe(folder) {
    const parts = folder.split('_')
    const variant = /^[a-z]\d{2,}$/i.test(parts.at(-1)) ? parts.pop() : undefined
    const category = slug(words(parts[0]))
    const rest = words(parts.slice(1).join(' ')) || words(parts[0])
    return {category, label: `${rest[0].toUpperCase()}${rest.slice(1)}${variant ? ` (${variant})` : ''}`}
}
const PHYSICS = {PhysX: 'physx', MuJoCo: 'mujoco', Newton: 'newton'}

const all = await folders()
const list = args.limit ? all.slice(0, parseInt(args.limit)) : all
let done = 0
const rows = (await pool(list, 2, async folder => {
    const [roots, pkg, bom] = [await packageJson(folder, '.metadata/com.nvidia.simready.root_usds.json'),
        await packageJson(folder, 'com.nvidia.simready.packaging.json'), await packageJson(folder, '.metadata/com.nvidia.simready.packaging.bom.json')]
    if (++done % 200 === 0) console.log(`  ${done} of ${list.length}`)
    return {folder, roots, pkg, bom}
})).sort((a, b) => a.folder.localeCompare(b.folder))

const problems = []
const assets = []
for (const {folder, roots, pkg, bom} of rows) {
    const items = bom?.items ?? []
    const size = rel => items.find(i => i.relative_path === rel)?.size
    const root = roots?.entries?.[0]
    if (!root) { problems.push(`${folder}: no root USD (root_usds.json)`); continue }
    const stem = path.basename(root)
    // NVIDIA's render: the square one of the root USD, else its 4:3 thumbnail
    const cover = [`${path.dirname(root)}/.thumbs/256x256/${stem}.png`, `${path.dirname(root)}/.thumbs/${stem.replace(/\.usda?$/, '')}_thumbnail.png`].find(size)
    const physics = [...new Set(items.map(i => /\/payloads\/(PhysX|MuJoCo|Newton)\//.exec(i.relative_path)?.[1]).filter(Boolean))].map(p => PHYSICS[p])
    const mdl = items.filter(i => i.relative_path.endsWith('.mdl')).length
    const textures = items.filter(i => /\/(Textures|source_assets)\/[^/]+\.(png|jpe?g|exr|tga|tiff?)$/i.test(i.relative_path)).length
    const {category, label} = describe(folder)
    const licence = pkg?.license
    if (licence && licence !== 'CC-BY-4.0') problems.push(`${folder}: its package says ${licence}`)
    assets.push({
        source: 'nvidia', name: slug(folder), label, kind: 'model', link: true, fetch: false,
        url: `${RAW}/${folder}/${root}`, format: path.extname(root).slice(1).toLowerCase(), ...size(root) ? {size: size(root)} : {},
        // the other root USDs of the package, linked where they are
        alt_files: (roots.entries.slice(1)).map((r, i) => ({format: path.extname(r).slice(1).toLowerCase(), variant: `root-${i + 2}`, url: `${RAW}/${folder}/${r}`, ...size(r) ? {size: size(r)} : {}, label: path.basename(r)})),
        ...cover ? {cover: `${RAW}/${folder}/${cover}`} : {},
        license: 'CC-BY-4.0', authors: [{name: 'NVIDIA', role: 'author', kind: 'organisation', url: 'https://huggingface.co/nvidia'}],
        source_url: `${REPO}/tree/main/${folder}`, tags: ['simready', 'usd', category, ...physics, ...mdl ? ['mdl'] : []],
        wip: 'USD/MDL: no threepipe copy yet', relations: [['derived_from', DATASET]],
        metadata: {
            license_check: {state: 'checked', candidates: ['CC-BY-4.0'], evidence: [
                {url: `${REPO}/blob/main/README.md`, says: 'front matter: "license: cc-by-4.0"'},
                {url: `${REPO}/blob/main/${folder}/.metadata/LICENSE.txt`, says: 'Attribution 4.0 International (the Creative Commons licence text)'},
                ...licence ? [{url: `${REPO}/blob/main/${folder}/com.nvidia.simready.packaging.json`, says: `"license": "${licence}"`}] : [],
            ], note: 'CC BY 4.0 for the dataset (its README) and the package (its LICENSE.txt and packaging.json): credit NVIDIA'},
            simready: {folder, package_id: pkg?.package_id, root_usds: roots.entries, physics, mdl_materials: mdl, textures,
                files: items.length, bytes: items.reduce((n, i) => n + (i.size ?? 0), 0), content_sha256: pkg?.content_hash?.sha256},
        },
    })
}
const dataset = {source: 'nvidia', name: 'simready-assets', label: 'NVIDIA SimReady Assets', kind: 'link', link: true, url: REPO, license: 'CC-BY-4.0',
    authors: [{name: 'NVIDIA', role: 'author', kind: 'organisation', url: 'https://huggingface.co/nvidia'}], source_url: REPO,
    tags: ['simready', 'usd', 'dataset'], thumb: 'https://cdn-thumbnails.huggingface.co/social-thumbnails/datasets/nvidia/simready-assets.png',
    metadata: {resource: {type: 'dataset'}, description: `${assets.length} simulation-ready 3D assets in OpenUSD with MDL materials and physics (PhysX, MuJoCo, Newton), each its own package with a conformance report and a bill of materials`,
        license_check: {state: 'checked', candidates: ['CC-BY-4.0'], evidence: [{url: `${REPO}/blob/main/README.md`, says: 'front matter: "license: cc-by-4.0"'}], note: 'the dataset\'s README; each package has its LICENSE.txt'}}}
fs.writeFileSync(path.join(here, '../lists/simready.json'), JSON.stringify({about: `NVIDIA SimReady Assets (${REPO}, CC BY 4.0, credit NVIDIA): one row per asset, linked where Hugging Face has it (the root USD, not fetched), NVIDIA's render its cover; the dataset a link row they are derived_from. wip until each has a GLB copy (scripts/sample-assets/simready/PLAN.md). Generated by scripts/sample-assets/simready/simready-list.mjs.`,
    assets: [dataset, ...assets]}, null, 1) + '\n')
const count = k => Object.entries(assets.reduce((m, a) => { for (const t of k(a)) m[t] = (m[t] ?? 0) + 1; return m }, {})).sort((a, b) => b[1] - a[1])
console.log(`${assets.length} assets of ${all.length} folders; covers ${assets.filter(a => a.cover).length}; physics ${JSON.stringify(Object.fromEntries(count(a => a.metadata.simready.physics)))}; several roots ${assets.filter(a => a.alt_files.length).length}`)
console.log(`categories ${count(a => [a.tags[2]]).length}: ${count(a => [a.tags[2]]).slice(0, 12).map(([k, v]) => `${k} ${v}`).join(', ')}`)
console.log('problems:', problems.length ? '\n  ' + problems.join('\n  ') : 'none')
