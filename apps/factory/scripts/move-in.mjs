#!/usr/bin/env node
// Moves the projects that lived in files before the factory had a database into it, once: Peaks, Age of Internet, Light Studio, the
// workflows (files.threepipe.org/p/game-graph/<name>.json) and Everytown's items. Reads the live files, writes through the factory's own routes,
// then reads everything back and compares it. Run again, it adds only what is not there yet, and compares.
//   TP_CLOUD_KEY=<the owner's key> node scripts/move-in.mjs [--close] [peaks ...]    FACTORY_API=http://localhost:8787/api/v1 for a local cloud
// --close: the old files lead to the factory from then on. Each is copied to before-move/ and replaced before it is moved, only as it
// was read, so that no agent writes into a file that nobody reads any more; the old page, agents.md and graph.mjs become the new ones.
import assert from 'node:assert/strict'
import fs from 'node:fs'

const API = process.env.FACTORY_API ?? 'https://cloud.threepipe.org/api/v1', KEY = process.env.TP_CLOUD_KEY, AS = 'Claude, moving in', FILES = process.env.FACTORY_FILES ?? 'https://files.threepipe.org/p'
const CLOSE = process.argv.includes('--close'), only = process.argv.slice(2).filter(a => !a.startsWith('--')), PAGE = 'https://factory.threepipe.org/'
if (!KEY) { console.error('TP_CLOUD_KEY: the key of who owns the projects'); process.exit(1) }
async function api(path, method = 'GET', body, quiet = []) {
    const r = await fetch(API + path, {method, headers: {authorization: 'Bearer ' + KEY, 'content-type': 'application/json'}, body: body && JSON.stringify(body)}), d = await r.json().catch(() => ({}))
    if (!r.ok && !quiet.includes(r.status)) throw new Error(`${method} ${path}: ${r.status} ${d.message ?? ''}`)
    return {...d, status: r.status}
}
const read = async url => { const r = await fetch(`${url}?fresh=${Date.now()}`, {cache: 'no-store'}); if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.json() }

const put = async(name, body, type, more = {}) => { const r = await fetch(`${API}/uploads/p/game-graph/${name}`, {method: 'PUT', headers: {authorization: 'Bearer ' + KEY, 'content-type': type, ...more}, body}); if (!r.ok) throw new Error(`${name}: ${r.status} ${(await r.text()).slice(0, 200)}`) }
/** The file as it is. Closing: from now on it says where the project went, and the copy has what was in it */
async function take(file, slug) {
    for (let i = 0; i < 5; i++) {
        const r = await fetch(`${FILES}/game-graph/${file}.json?fresh=${Date.now()}${i}`, {cache: 'no-store'}), d = await r.json()
        if (d.moved) return read(`${FILES}/game-graph/before-move/${file}.json`)
        if (!CLOSE) return d
        await put(`before-move/${file}.json`, JSON.stringify(d, null, 1), 'application/json')
        try {
            await put(`${file}.json`, JSON.stringify({moved: `${PAGE}?project=${slug}`, read: PAGE + 'agents.md'}, null, 1), 'application/json', {'if-match': r.headers.get('etag')})
            return d
        } catch (e) { if (!/: 412 /.test(e.message)) throw e } // somebody wrote meanwhile: read it again
    }
    throw new Error(`${file}.json keeps changing`)
}
/** The old addresses, which stand in old chats */
async function closePage() {
    const here = f => fs.readFileSync(new URL('../public/' + f, import.meta.url), 'utf8')
    await put('graph.mjs', here('graph.mjs'), 'text/javascript')
    await put('agents.md', here('agents.md').replace('\n', `\n\n**This moved to ${PAGE}agents.md.** A node "in …/p/game-graph/peaks.json" is now in the project \`peaks\`. Get the tool again: the old one no longer works.\n`), 'text/markdown')
    await put('index.html', `<!doctype html><meta charset="utf-8"><title>Threepipe factory</title><p>This moved to <a href="${PAGE}">factory.threepipe.org</a>.</p>
<script>const p = new URLSearchParams(location.search).get('game') ?? (location.hash.includes('node=') ? 'peaks' : ''); location.replace('${PAGE}' + (p ? '?project=' + encodeURIComponent(p) : '') + location.hash)</script>\n`, 'text/html')
    console.log('The old page, agents.md and graph.mjs lead to the new ones.')
}

/** A graph file as nodes of the factory. Pictures stood in a list of the file, and now stand where they are used. */
async function graph(file, slug = file, more = {}) {
    const d = await take(file, slug), named = l => l?.map(x => typeof x === 'object' && !x.by ? {...x, by: d.updated_by} : x)
    const shot = now => { if (!now?.shot) return now; const {shot: s, ...rest} = now, {w, h, date, ...p} = d.shots[s]; return {...rest, picture: {...p, w, h}, date} }
    const nodes = d.nodes.map(({versions, ...n}) => ({...n,
        ...n.id === d.game ? {id: slug, play: d.play, code: n.code ?? d.code, ...more} : n.in === d.game ? {in: slug} : {},
        // the goals of Peaks without a name are cut from the pictures that Palash gave
        ...n.goal ? {goal: {...n.goal, picture: d.pictures[n.goal.picture], by: n.goal.by ?? (file === 'peaks' ? 'Palash' : d.updated_by)}} : {}, ...n.now ? {now: shot(n.now)} : {},
        ...n.claim ? {claim: {...n.claim, by: n.claim.by ?? d.updated_by}} : {}, decided: named(n.decided), refs: named(n.refs), learned: named(n.learned), ...versions ? {versions: versions.map(shot)} : {}}))
    return {slug, name: more.name ?? d.name ?? 'Peaks', type: d.nodes.find(n => n.id === d.game).kind === 'app' ? 'app' : 'game', nodes}
}

// What agents can use, each described once. Codex's four are examples in open pull requests: the links are their previews
const PREVIEW = 'https://files.threepipe.org/b/threepipe', SHAPES = ['thing', 'part', 'stage'], TOOLS = [
    ['catalog', 'The catalog', 'Finding a model, a material, a sky or an animation that exists already, with its size and licence.', 'Judging whether it looks right in your scene. Put it there and look.', 'https://threepipe.org/guide/asset-catalog.html', ['thing', 'part', 'surface', 'scene', 'stage', 'look']],
    ['shared-list', 'The shared list', 'Seeing who already makes this kind of thing, in which project, and which version is the best so far.', 'Finding files of other people: that is the catalog.', 'https://files.threepipe.org/p/asset-inventory/board.html', ['thing', 'part', 'surface']],
    ['shape-grammars', 'Shape grammars', 'Things that repeat or come in many sizes: houses, fences, stairs, furniture. One recipe with settings and a seed.', 'One of a kind, and grown or soft shapes: roots, animals, cloth.', 'https://threepipe.org/guide/grammars.html', SHAPES],
    ['reference-fit', 'Reference fit', 'Finding the camera of a picture from a few points you mark on it and on the model, so that the model lies exactly over the picture.', 'Drawings whose perspective is not real, and saying whether something looks good.', PREVIEW + '/0f8fdf47f1412ea7a8d1fbc1aded7f63cd5cdac8/examples/reference-fit/index.html', [...SHAPES, 'scene'], 'Pull request 516, not merged yet'],
    ['generator-fit', 'Generator fit', 'Turning the settings of a generator by itself until its outline matches one or more pictures with known cameras.', 'A shape the generator cannot make. It says so, and then the generator needs the work.', PREVIEW + '/aa3b17133d903b61b547b6a9cdbf7e383617454f/examples/generator-fit/index.html', SHAPES, 'Pull request 519, not merged yet'],
    ['visual-validation', 'Visual validation', 'Showing where two renders from the same cameras differ, in outline, colour, depth and material: an old version and a new one, or a simpler one for far away.', 'Comparing with a drawn goal, which never fits pixel by pixel. No difference does not mean that it is good.', PREVIEW + '/c585704deb53f234b0f582874db1e82acce64b72/examples/visual-validation/index.html', [...SHAPES, 'surface', 'scene'], 'Pull request 506, not merged yet'],
    ['photo-cutout', 'Photo cut-out', 'Cutting one object out of a photo with a plain background, and finding its edges, in the browser.', 'Busy backgrounds and hard shadows. Its fitting works only for the toy camera of the example.', PREVIEW + '/7cfc11e942409dcc0eb297b1a4af8557aa46d7ab/examples/photo-fit/index.html', ['thing', 'part'], 'Pull request 517, not merged yet'],
].map(([id, name, says, not, url, kinds, status]) => ({id, kind: 'tool', name, says, not, url, for: kinds, status, learned: [], in: 'workflows'}))
async function workflows() {
    const g = await graph('ways', 'workflows', {name: 'Workflows', kind: 'app'}), model = g.nodes.find(n => n.id === 'model-from-picture')
    // a step says what has to be true. Which tool helps with it stands with the tool, once
    const plain = s => s.replace(': the example Reference fit (PR 516) finds the camera. Go on', '. Go on').replace(' (threepipe.org/guide/grammars.html)', '')
    assert.ok(model.steps.some(s => plain(s) !== s), 'the steps of model-from-picture changed: look at them')
    return {...g, nodes: [...g.nodes.map(n => n === model ? {...n, steps: n.steps.map(plain)} : n), ...TOOLS]}
}

// Everytown's own kinds, and where they go: [the branch, the group in it, what the group is, the kind here]
const KINDS = {
    place: ['world', 'places', 'Places', 'Where things stand.', 'stage'], thing: ['world', 'things', 'Things', 'What one sees in it.', 'thing'], general: ['world', 'general', 'General things', 'What the others are variants of.', 'thing'],
    part: ['world', 'parts', 'Parts', 'What things are made of.', 'part'], shape: ['world', 'shapes', 'Shapes', 'The simplest pieces.', 'part'], people: ['hero', 'people', 'People', 'Who lives there.', 'thing'],
    material: ['look', 'materials', 'Materials', 'The surfaces.', 'surface'], style: ['look', 'styles', 'Styles', 'How a town is built.', 'look'], light: ['look', 'light', 'Light', 'Sun, sky and lamps.', 'look'],
    rule: ['play', 'rules', 'Rules', 'What happens, and why.', 'rule'], technology: ['play', 'technologies', 'Technologies', 'What one learns.', 'rule'], age: ['play', 'ages', 'Ages', 'From a town to a city.', 'rule'], movement: ['play', 'movements', 'Movements', 'How people and things move.', 'action'],
    panel: ['screens', 'panels', 'Panels', 'What one reads and presses.', 'screen'], sound: ['sound', 'sounds', 'Sounds', 'What one hears.', 'sound'], game: ['running', 'the-game', 'The game', 'What one starts and saves.', 'system'],
}
const BRANCHES = [['idea', 'Idea', 'What is it, for whom, and how should it feel?'], ['look', 'Look', 'What do the light, the air and the surfaces look like?'], ['world', 'World', 'Where does it happen?'], ['hero', 'Hero', 'Who or what does one move?'],
    ['play', 'Play', 'What does one do, and why again?'], ['screens', 'Screens', 'What does one read and press?'], ['sound', 'Sound', 'What does one hear?'], ['running', 'Running', 'What has to work on every device?']].map(([id, name, says]) => ({id, name, says}))
async function everytown() {
    const home = 'https://files.threepipe.org/p/gablecrown', {version} = await read(`${home}/items/everytown.json`), base = `${home}/v/${version}/examples/grammar-rts/items`
    const {items} = await read(`${base}/items.json`), pictures = new Set(await read(`${base}/pictures/list.json`)), ids = new Set(items.map(i => i.id)), free = id => ids.has(id) ? id + '-group' : id, branch = id => ids.has(id) ? id + '-branch' : id
    const groups = Object.entries(KINDS).filter(([k]) => items.some(i => i.kind === k)).map(([, [up, id, name, says]]) => ({id: free(id), kind: 'group', name, says, in: branch(up)}))
    // an item has the name of a branch: the item keeps it, its own page is called that
    const branches = BRANCHES.filter(b => ids.has(b.id)).map(b => ({...b, id: branch(b.id), kind: 'branch', in: 'everytown'}))
    const nodes = items.map(({id, name, kind, stage, says, see, made, of, code, ...rest}) => {
        assert.ok(KINDS[kind], `a new kind of item: ${kind}`)
        const filled = see?.replace(/\{([\w-]+)\}/g, (all, k) => rest.set?.[k] ?? rest.settings?.[k]?.value ?? all)
        return {...rest, id, name, kind: KINDS[kind][4], says, in: of && of !== id ? of : free(KINDS[kind][1]), ...of ? {of} : {}, ...made ? {uses: [...new Set(made.map(m => m.item))].filter(m => m !== id), made} : {}, ...stage ? {state: stage} : {},
            page: `${home}/items/?item=${id}`, source: code, ...rest.from === 'none' || rest.from === 'later' ? {} : {now: {says: filled ?? '', ...pictures.has(id) ? {picture: `${base}/pictures/${id}.jpg`} : {}}}}
    })
    const top = {id: 'everytown', kind: 'game', name: 'Everytown', says: 'A small town that grows into a city.', page: `${home}/items/`, play: `${home}/items/?page=play`, now: {says: `Version ${version} can be played.`, picture: `${base}/pictures/cottage-plot.jpg`}}
    return {slug: 'everytown', name: 'Everytown', type: 'game', nodes: [top, ...branches, ...groups, ...nodes], keepBranches: true}
}

const clean = n => Object.fromEntries(Object.entries(n).filter(([, v]) => v !== undefined && v !== null))
async function move({slug, name, type, nodes, keepBranches}) {
    const top = nodes.find(n => n.id === slug), made = await api('/factory', 'POST', {slug, name, says: top.says, type, as: AS}, [409])
    {
        const fresh = made.status === 201, there = new Map((await api(`/factory/${slug}`)).nodes.map(n => [n.id, n.rev])), ids = new Set(nodes.map(n => n.id))
        const changes = nodes.map(({versions, ...n}) => { const {id, ...set} = clean({...n, ...versions ? {now: versions[0]} : {}}); delete set.now?.used; return {id, rev: there.get(id) ?? 0, set} }).filter(x => fresh || !x.rev)
        if (fresh && !keepBranches) for (const [id, rev] of there) if (!ids.has(id)) changes.push({id, rev, remove: true})
        // in parts below the largest body (1 MB), what others are in first
        const at = new Map(nodes.map(n => [n.id, n])), depth = id => { let d = 0; for (let x = at.get(id); x?.in && d < 50; x = at.get(x.in)) d++; return d }
        changes.sort((a, b) => !!a.remove - !!b.remove || depth(a.id) - depth(b.id))
        // `uses` may name a node of a later part: it is not checked. `in` is, and is there by then
        for (let i = 0; i < changes.length; i += 250) await api(`/factory/${slug}/nodes`, 'PUT', {nodes: changes.slice(i, i + 250), as: AS})
        for (const n of nodes.filter(x => x.versions && changes.some(c => c.id === x.id))) {
            for (const {v, by, used, ...x} of n.versions.slice(1)) await api(`/factory/${slug}/nodes/${n.id}/events`, 'POST', {type: 'version', ...x, used: used !== false, as: by ?? AS})
            const use = n.versions.find(x => x.used)
            if (use && use !== n.versions.findLast(x => x.used !== false)) await api(`/factory/${slug}/nodes/${n.id}/events`, 'POST', {type: 'use', v: use.v})
        }
    }
    // everything is there, as it was
    const now = new Map((await api(`/factory/${slug}`)).nodes.map(n => [n.id, n])), lost = []
    for (const {versions, ...n} of nodes) for (const [k, v] of Object.entries(clean(n))) {
        const is = now.get(n.id)?.[k], here = k === 'now' ? (({v: _, ...x}) => x)(is ?? {}) : is, want = k === 'now' ? (({v: _, used: __, date: ___, ...x}) => x)(v) : v
        if (k === 'now') delete here.date
        try { assert.deepEqual(here, want) } catch { lost.push(`${n.id}.${k}`) }
    }
    const tries = nodes.filter(n => n.versions).map(n => [n.id, n.versions.length, now.get(n.id)?.versions]).filter(([, a, b]) => a !== b), count = k => [nodes, [...now.values()]].map(l => l.reduce((s, n) => s + (n[k]?.length ?? 0), 0))
    console.log(`${slug}: ${made.status === 201 ? 'moved' : 'was there, completed'}. ${nodes.length} nodes before, ${now.size} now. Before and now: decided ${count('decided')}, references ${count('refs')}, lessons ${count('learned')}. ${lost.length || tries.length ? `DIFFERENT: ${[...lost, ...tries].slice(0, 20).join(', ')}` : 'All the same.'}`)
    return !lost.length && !tries.length
}

const ALL = {
    workflows, peaks: () => graph('peaks'), 'age-of-internet': () => graph('age-of-internet'), 'light-studio': () => graph('light-studio'), everytown,
}
let ok = true
await api('/factory') // the factory answers: only then is anything closed
for (const k of only.length ? only : Object.keys(ALL)) ok = await move(await ALL[k]()) && ok
if (CLOSE && ok) await closePage()
process.exit(ok ? 0 : 1)
