// Merges the five research JSON files (veg, env, bld, chr, prp) into a pulled asset inventory:
// the method vocabulary, references (deduplicated by id and url), method/how/refs on nodes, a new top group of
// scene-scale composites, and eras. Usage: node merge.mjs <inventory.json> <tool.mjs>
// The tool (scripts/asset-inventory.mjs) supplies check() and the canonical format().
import fs from 'node:fs'
import path from 'node:path'
import {pathToFileURL} from 'node:url'

const [invFile, toolFile] = process.argv.slice(2)
const here = path.dirname(new URL(import.meta.url).pathname)
const {check, format} = await import(pathToFileURL(path.resolve(toolFile)).href)
const doc = JSON.parse(fs.readFileSync(invFile, 'utf8'))

const METHODS = [
    {id: 'generator', name: 'Generator', about: 'One parametric code generator makes the whole family; variants are its presets.'},
    {id: 'graph', name: 'Node graph', about: 'A geometry-nodes graph (Blender-style) makes the family; artists can edit the graph.'},
    {id: 'kit', name: 'Kit', about: 'Modular pieces on a shared grid plus assembly rules (walls, roads, dungeon tiles).'},
    {id: 'layout', name: 'Layout', about: 'A scene-scale composite that places other assets: scatter, L-systems, shape grammars, wave function collapse, ecosystem rules.'},
    {id: 'simulation', name: 'Simulation', about: 'The shape comes from a process: erosion, growth, cloth, fracture.'},
    {id: 'shader', name: 'Shader', about: 'Best as a runtime shader or volume, not a mesh: ocean surface, sky, clouds, fire.'},
    {id: 'one-off', name: 'One-off', about: 'A bespoke model with a few parameters: modelling commands, or image-to-3D such as TRELLIS.2.'},
    {id: 'rigged', name: 'Rigged', about: 'Needs a skeleton, skinning and animation: characters and animals.'},
    {id: 'source', name: 'Source', about: 'Better taken from an existing open-licence library or scan set than made.'},
]
const SCENE_GROUPS = {
    veg: {id: 'vegetation-scenes', name: 'Forests, fields and gardens'},
    env: {id: 'landscapes', name: 'Landscapes and water'},
    bld: {id: 'settlements', name: 'Settlements and built places'},
    chr: {id: 'populations', name: 'Crowds and populations'},
    prp: {id: 'furnished-places', name: 'Furnished rooms and lots'},
}

const nodes = new Map()
const index = (n, parent) => { nodes.set(n.id, n); (n.children || []).forEach(c => index(c, n)) }
doc.library.forEach(n => index(n))

const problems = []
const refs = new Map((doc.references || []).map(r => [r.id, r]))
const refByUrl = new Map([...refs.values()].map(r => [r.url.replace(/\/+$/, '').toLowerCase(), r.id]))
const rename = new Map() // a duplicate reference id (same url) -> the kept id
const eras = new Map((doc.eras || []).map(e => [e.id, e]))
const sceneGroups = []

for (const area of Object.keys(SCENE_GROUPS)) {
    const f = path.join(here, `${area}.json`)
    if (!fs.existsSync(f)) { problems.push(`${area}.json missing`); continue }
    const data = JSON.parse(fs.readFileSync(f, 'utf8'))
    for (const r of data.references || []) {
        const url = (r.url || '').replace(/\/+$/, '').toLowerCase()
        const same = refs.has(r.id) ? r.id : refByUrl.get(url)
        if (same) {
            if (refs.get(same).url.replace(/\/+$/, '').toLowerCase() !== url) problems.push(`${area}: reference id ${r.id} reused for another url (${r.url}); kept ${refs.get(same).url}`)
            rename.set(`${area}:${r.id}`, same)
            continue
        }
        const clean = {id: r.id, name: r.name, kind: r.kind, licence: r.licence, url: r.url, use: r.use}
        // asset packs are taken as files: their use is `source`, not `wrap`
        if (clean.kind === 'asset-pack' && clean.use === 'wrap') clean.use = 'source'
        // checked 2026-12-17: Quaternius pack pages (Ultimate Nature, Stylized Nature MegaKit, Universal Animation
        // Library, Ultimate Crops, Farm Buildings, Modular Ruins) each say "License CC0". The Quaternius Asset License
        // (quaternius.com/license.html) covers only assets released under it, so check the pack page, not the site page.
        if (/quaternius/i.test(r.id + r.url)) {
            clean.licence = 'CC0 (stated on each pack page; the Quaternius Asset License covers only assets released under it: check the pack page)'
            clean.use = clean.kind === 'asset-pack' ? 'source' : 'reference'
        }
        for (const k of ['runtime', 'status', 'covers']) if (r[k]) clean[k] = r[k]
        refs.set(r.id, clean)
        refByUrl.set(url, r.id)
    }
    const mapRefs = list => [...new Set((list || []).map(id => rename.get(`${area}:${id}`) ?? id))]
    for (const [id, g] of Object.entries(data.groups || {})) {
        const n = nodes.get(id)
        if (!n) { problems.push(`${area}: groups has unknown node ${id}`); continue }
        if (g.method?.length) n.method = g.method
        if (g.how) n.how = g.how
        if (g.refs?.length) n.refs = mapRefs(g.refs)
    }
    const scenes = []
    for (const s of data.scenes || []) {
        if (nodes.has(s.id)) { problems.push(`${area}: scene id ${s.id} already in the tree; skipped`); continue }
        const uses = (s.uses || []).filter(u => nodes.has(u))
        if (uses.length !== (s.uses || []).length) problems.push(`${area}: scene ${s.id} drops unknown uses ${(s.uses || []).filter(u => !nodes.has(u)).join(', ')}`)
        const node = {id: s.id, name: s.name}
        if (s.variants?.length) node.variants = s.variants
        node.method = s.method?.length ? s.method : ['layout']
        if (s.how) node.how = s.how
        if (uses.length) node.uses = uses
        if (s.refs?.length) node.refs = mapRefs(s.refs)
        nodes.set(s.id, node)
        scenes.push(node)
    }
    if (scenes.length) sceneGroups.push({...SCENE_GROUPS[area], method: ['layout'], children: scenes})
    for (const e of data.eras || []) {
        if (eras.has(e.id)) {
            // the same era seen from another area (buildings, then characters): keep both descriptions and all refs
            const kept = eras.get(e.id)
            if (e.about && !kept.about?.includes(e.about)) kept.about = kept.about ? `${kept.about} ${e.about}` : e.about
            if (e.refs?.length) kept.refs = [...new Set([...(kept.refs || []), ...mapRefs(e.refs)])]
            for (const k of ['region', 'period']) if (!kept[k] && e[k]) kept[k] = e[k]
            problems.push(`${area}: era ${e.id} combined with the earlier one`)
            continue
        }
        const clean = {id: e.id, name: e.name}
        for (const k of ['region', 'period', 'about']) if (e[k]) clean[k] = e[k]
        if (e.refs?.length) clean.refs = mapRefs(e.refs)
        eras.set(e.id, clean)
    }
}

doc.methods = METHODS
doc.references = [...refs.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id))
if (eras.size) doc.eras = [...eras.values()]
const top = doc.library.find(n => n.id === 'scenes')
if (top) top.children = sceneGroups
else if (sceneGroups.length) doc.library.push({id: 'scenes', name: 'Scene-scale composites', note: 'places that are made by placing other assets', method: ['layout'], children: sceneGroups})

const {errors, warnings, stats} = check(doc)
for (const p of problems) console.log('merge: ' + p)
for (const w of warnings) console.log('warning: ' + w)
for (const e of errors) console.log('error: ' + e)
console.log(`${stats.groups} groups, ${stats.leaves} assets, ${doc.references.length} references, ${eras.size} eras, ${errors.length} errors`)
if (!errors.length) fs.writeFileSync(invFile, format(doc))
