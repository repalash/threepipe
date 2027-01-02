#!/usr/bin/env node
// Reads and changes a project of Threepipe factory. Needs Node 20 and nothing else. How to work with it: agents.md, beside this file.
// node graph.mjs <project> new | show [node] | claim | release | version | use | state | note | learned | decide | confirm | reference | goal | edit <node> ... | fill <nodes.json> | remove <node> | restore <node> <rev>
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const API = process.env.FACTORY_API ?? 'https://cloud.threepipe.org/api/v1', PAGE = process.env.FACTORY_PAGE ?? 'https://factory.threepipe.org/'
const COMMANDS = 'new, show, claim, release, version, use, state, note, learned, decide, confirm, reference, goal, edit, fill, remove or restore'
const STATES = ['scratch', 'not-ready', 'final'], WHO = ['person', 'agent'], AS = ['decided', 'later', 'dropped']
const fail = m => { console.error(m); process.exit(1) }
const words = [], opt = {}
for (let a = process.argv.slice(2), i = 0; i < a.length; i++) if (a[i].startsWith('--')) { const k = a[i].slice(2); opt[k] = a[i + 1] !== undefined && !a[i + 1].startsWith('--') ? a[++i] : true } else words.push(a[i])
const [first, what = 'show', id, third] = words, text = k => typeof opt[k] === 'string' ? opt[k] : undefined
if (!first) fail('node graph.mjs <project> ' + COMMANDS)
const project = first === 'ways' ? 'workflows' : first, as = text('by')

function key() {
    if (process.env.TP_CLOUD_KEY) return process.env.TP_CLOUD_KEY
    const f = path.join(os.homedir(), '.config/threepipe-cloud/.env'), m = fs.existsSync(f) && fs.readFileSync(f, 'utf8').match(/^\s*TP_CLOUD_KEY\s*=\s*['"]?([^'"\s]+)/m)
    return m ? m[1] : undefined
}
/** One request. `quiet`: statuses that are returned, not an end */
async function api(p, method = 'GET', body = undefined, type = undefined, quiet = []) {
    let k = key()
    if (method !== 'GET' && !k) fail('No TP_CLOUD_KEY in the environment or in ~/.config/threepipe-cloud/.env. The person gives you an access link; its agents.md says how to get the key.')
    for (let i = 0; ; i++) {
        const r = await fetch(API + p, {method, headers: {...k ? {authorization: 'Bearer ' + k} : {}, ...body ? {'content-type': type ?? 'application/json'} : {}}, body: type ? body : body && JSON.stringify(body)}).catch(e => fail(`threepipe cloud cannot be reached: ${e.cause?.message ?? e.message}`))
        if (r.status === 503 && i < 4) { await new Promise(s => setTimeout(s, 1000 * (i + 1))); continue }
        // a key that no longer works: a public project can be read without one
        if (r.status === 401 && method === 'GET' && k) { k = undefined; continue }
        const d = await r.json().catch(() => ({}))
        if (!r.ok && !quiet.includes(r.status)) fail(d.message ?? `threepipe cloud answered ${r.status}`)
        return {...d, status: r.status}
    }
}
const at = (n, p = project) => `/factory/${p}/nodes/${encodeURIComponent(n)}`
const page = (p, n) => p === 'workflows' ? `${PAGE}#way=${n}` : `${PAGE}?project=${p}${n && n !== p ? `#node=${n}` : ''}`
const said = s => console.log(`${s}. ${page(project, id)}`)
const who = by => !by ? '' : typeof by === 'string' ? by : by.agent ? `${by.as ?? by.agent} (an agent of ${by.user})` : by.user
const need = () => id ?? fail(`${what} <node>`)
const happen = (event, n = need()) => api(at(n) + '/events', 'POST', {...event, as})
/** Changes fields of a node as it is now; again when somebody else saved it in between. `f` returns the fields, or nothing to stop. */
async function change(f, n = need(), missing = false) {
    for (let i = 0; i < 8; i++) {
        const d = await api(at(n), 'GET', undefined, undefined, missing ? [404] : []), node = d.node ?? {id: n, rev: 0}, set = await f(node)
        const r = await api(`/factory/${project}/nodes`, 'PUT', {nodes: [{id: n, rev: node.rev, set}], as}, undefined, [409])
        if (r.status !== 409) return r.nodes[0]
        await new Promise(s => setTimeout(s, 100 + Math.random() * 400))
    }
    fail('Others kept changing it. Nothing was saved, run it again.')
}
const TYPES = {'.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.png': 'image/png', '.avif': 'image/avif', '.gif': 'image/gif'}
/** A picture from here goes to the cloud; one that is on the web stays where it is. Its address */
async function picture(file) {
    if (/^https?:\/\//.test(file)) return file
    const type = TYPES[path.extname(file).toLowerCase()] ?? fail('A picture is jpg, webp, png, avif or gif')
    return (await api(`/factory/${project}/files`, 'POST', fs.readFileSync(file), type)).url
}
const json = file => { try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch (e) { fail(`${file}: ${e.message}`) } }
const mine = n => { if (n.claim && !opt.force && (n.claim.by?.as ?? n.claim.by) !== as) fail(`${who(n.claim.by)} works on ${n.id} since ${n.claim.date?.slice(0, 10)}${n.claim.where ? `, ${n.claim.where}` : ''}. Take another node.`) }
const line = () => ({...text('why') ? {why: text('why')} : {}})

const run = {
    async show() {
        if (!id) {
            const {project: p, nodes} = await api(`/factory/${project}`), seen = new Set()
            const go = (up, d) => { for (const n of nodes.filter(x => x.in === up && !seen.has(x.id))) { seen.add(n.id); console.log(`${'  '.repeat(d)}${n.id}  ${n.name}${n.now ? n.state ? `  (${n.state})` : '' : '  (nothing yet)'}${n.claim ? `  (${who(n.claim.by)})` : ''}`); go(n.id, d + 1) } }
            console.log(`${p.name}, ${nodes.length} nodes. You are ${p.role ? `its ${p.role}` : 'not in it: you can read it'}.`)
            return go(project, 0)
        }
        const d = await api(at(id)), n = d.node, {nodes} = await api(`/factory/${project}`)
        const cut = (p, a) => p && {picture: p.url ?? p, ...a && p.w ? {cut_pixels: {left: Math.round(a[0] * p.w), top: Math.round(a[1] * p.h), width: Math.round((a[2] - a[0]) * p.w), height: Math.round((a[3] - a[1]) * p.h)}} : {}}
        const tagged = await fetch(`https://cloud.threepipe.org/api/v1/catalog/assets?tag=${project}&tag=${id}&kind=image&limit=40`).then(r => r.json()).then(r => r.items.map(x => x.url), () => [])
        const other = n.family ? (await api(`/factory/links?type=family&target=${encodeURIComponent(n.family)}`)).links.filter(l => l.project !== project).map(l => `${l.project}/${l.node}`) : []
        const lines = l => l?.map(x => ({...x, by: who(x.by)}))
        console.log(JSON.stringify({...n, changed: undefined, moved: undefined, goal: n.goal && {...cut(n.goal.picture, n.goal.at), chosen_by: who(n.goal.by)}, now: n.now && {...n.now, ...cut(n.now.picture, n.now.at)}, claim: n.claim && {...n.claim, by: who(n.claim.by)},
            decided: lines(n.decided), notes: lines(n.notes), refs: undefined, references: [...(n.refs ?? []).map(r => r.url ? {...r, by: who(r.by)} : `https://cloud.threepipe.org/api/v1/catalog/assets/threepipe/${r}`), ...tagged],
            tried: d.versions.length > 1 ? d.versions.map(v => ({...v, by: who(v.by), at: undefined})) : undefined, has: nodes.filter(x => x.in === id).map(x => x.id), used_in: d.used_in, in_other_projects: other.length ? other : undefined,
            ...d.way && d.way.id !== id ? {way: {id: d.way.id, steps: d.way.steps, learned: d.way.learned?.map(l => l.says)}} : {},
            tools_that_may_help: d.tools?.length ? d.tools.map(t => ({id: t.id, name: t.name, good_for: t.says, not_for: t.not, where: t.url, code: t.code, status: t.status, ...t.learned?.length ? {learned: t.learned.map(l => l.says)} : {}})) : undefined}, null, 1))
        if (key()) await api(at(id) + '/events', 'POST', {type: 'look'}, undefined, [401, 403])
    },
    async claim() {
        if (!as) fail('Say who you are: --by "Claude, Peaks"')
        await change(n => { mine(n); return {claim: {...text('where') ? {where: text('where')} : {}, date: new Date().toISOString()}} })
        said(`${id} claimed`)
    },
    async release() { await change(n => { mine(n); return {claim: null} }); said(`${id} released`) },
    async version() {
        if (!text('says') || !text('picture')) fail('A version needs --picture <file.jpg|webp|png> and --says "what is new". --missing "a; b" says what is still not like the goal.')
        mine((await api(at(need()))).node)
        const r = await happen({type: 'version', says: text('says'), picture: await picture(text('picture')), ...text('model') ? {model: text('model')} : {}, ...text('where') ? {where: text('where')} : {},
            ...text('missing') ? {missing: text('missing').split(';').map(s => s.trim()).filter(Boolean)} : {}, ...text('with') ? {with: text('with').split(/[,;]/).map(s => s.trim()).filter(Boolean)} : {}, ...opt.worse ? {used: false} : {}})
        said(`${id}: version ${r.nodes[0].versions}${opt.worse ? ', tried and not used' : ''}`)
    },
    async use() { await happen({type: 'use', v: Number(third)}); said(`${id}: back to version ${third}`) },
    async state() {
        if (!STATES.includes(third)) fail(`state <node> ${STATES.join('|')} [--with-parts]`)
        if (!opt['with-parts']) { await happen({type: 'state', state: third}); return said(`${id}: ${third}`) }
        // all that is made in it too, at once
        for (let i = 0; i < 8; i++) {
            const {nodes} = await api(`/factory/${project}`), by = new Map(nodes.map(n => [n.id, n])), todo = [by.get(need()) ?? fail(`no node ${id}`)], seen = new Set()
            for (let x; (x = todo.pop());) if (!seen.has(x)) { seen.add(x); todo.push(...nodes.filter(k => k.in === x.id), ...(x.uses ?? []).map(u => by.get(u)).filter(Boolean)) }
            const list = [...seen].filter(n => n.id === id || n.now)
            const r = await api(`/factory/${project}/nodes`, 'PUT', {nodes: list.map(n => ({id: n.id, rev: n.rev, set: {state: third}})), as}, undefined, [409])
            if (r.status !== 409) return said(`${id}${list.length > 1 ? ` and ${list.length - 1} in it` : ''}: ${third}`)
        }
        fail('Others kept changing it. Nothing was saved, run it again.')
    },
    async note() { await happen({type: 'note', says: text('says') ?? fail('note <node> --says "what the next one should know"')}); said(`${id}: a note`) },
    async decide() {
        // one line of what was decided about a node, and who decided it: a person, or an agent that filled it in
        if (!text('says') || !WHO.includes(opt.who) || opt.as && !AS.includes(opt.as)) fail('decide <node> --says "..." --who person|agent [--name <the person>] [--as decided|later|dropped] [--why "..."]')
        await change(n => ({decided: [...n.decided ?? [], {says: text('says'), who: opt.who, ...text('name') ? {name: text('name')} : {}, ...opt.as && opt.as !== 'decided' ? {as: opt.as} : {}, ...line()}]}))
        said(`${id}: ${opt.who === 'person' ? 'decided' : 'assumed'}`)
    },
    async confirm() {
        // a person said yes to a line that an agent filled in: its number, from 1
        await change(n => ({decided: (n.decided?.[third - 1] ? n.decided : fail(`${id} has ${n.decided?.length ?? 0} lines`)).map((l, i) => { if (i !== third - 1) return l; return {...l, by: undefined, date: undefined, who: 'person', ...text('name') ? {name: text('name')} : {}} })}))
        said(`${id}: line ${third} confirmed`)
    },
    async learned() {
        // what this work taught goes to the workflow, or with --tool to a tool, for every project and every agent after you
        const r = await happen({type: 'lesson', says: text('says') ?? fail('learned <node> --says "what would have saved you an hour, in one or two sentences" [--tool <id>]'), ...text('tool') ? {tool: text('tool')} : {}})
        console.log(`${r.nodes[0].id}: learned from ${project}/${id}. ${page('workflows', r.nodes[0].id)}`)
    },
    async forget() {
        // a lesson that was wrong, or that is a step by now: its number, from 1
        if (project !== 'workflows' || !(third > 0)) fail('node graph.mjs workflows forget <workflow> <number of the lesson>')
        await change(n => ({learned: (n.learned?.[third - 1] ? n.learned : fail(`${id} has ${n.learned?.length ?? 0} lessons`)).filter((_, i) => i !== third - 1)}))
        said(`${id}: lesson ${third} taken out`)
    },
    async reference() {
        if (!text('picture')) fail('reference <node> --picture <file or https address> --says "what to look at in it"')
        await api(at(need()))
        const url = await picture(text('picture'))
        await change(n => ({refs: [...n.refs ?? [], {url, ...text('says') ? {says: text('says')} : {}}]}))
        said(`${id}: a reference`)
    },
    async goal() {
        // the picture that decides. --cut: the part of it that shows this node
        if (!text('picture') || !+opt.width || !+opt.height) fail('goal <node> --picture <file or https address> --width <pixels> --height <pixels> [--cut left,top,right,bottom (0 to 1)]')
        const cut = text('cut')?.split(',').map(Number)
        if (cut && !(cut.length === 4 && cut.every(v => v >= 0 && v <= 1) && cut[0] < cut[2] && cut[1] < cut[3])) fail('--cut left,top,right,bottom, from 0 to 1')
        await api(at(need()))
        const url = await picture(text('picture'))
        await change(n => ({goal: {picture: {url, w: +opt.width, h: +opt.height, name: n.name}, ...cut ? {at: cut} : {}}}))
        said(`${id}: a goal picture`)
    },
    async edit() {
        const patch = json(third ?? fail('edit <node> <patch.json>'))
        const r = await change(n => { if (n.rev) mine(n); return patch.steps && n.steps ? {...patch, older: [{steps: n.steps, date: new Date().toISOString().slice(0, 10), by: as}, ...n.older ?? []].slice(0, 10)} : patch }, need(), true)
        said(`${id} ${r.rev === 1 ? 'added' : 'changed'}`)
    },
    async fill() {
        // many nodes at once: [{id, kind, name, says, in, ...}, ...]. A field you send replaces the old one; the others stay
        const list = json(id ?? fail('fill <nodes.json>'))
        for (let i = 0; i < 8; i++) {
            const {nodes} = await api(`/factory/${project}`), rev = new Map(nodes.map(n => [n.id, n.rev]))
            const r = await api(`/factory/${project}/nodes`, 'PUT', {nodes: list.map(({id: node, ...set}) => ({id: node, rev: rev.get(node) ?? 0, set})), as}, undefined, [409])
            if (r.status !== 409) return console.log(`${list.length} nodes. ${page(project)}`)
        }
        fail('Others kept changing them. Nothing was saved, run it again.')
    },
    async remove() {
        const {node} = await api(at(need()))
        mine(node)
        await api(`/factory/${project}/nodes`, 'PUT', {nodes: [{id, rev: node.rev, remove: true}], as})
        console.log(`${id} taken out. Back: node graph.mjs ${project} restore ${id} ${node.rev}`)
    },
    async restore() { await happen({type: 'restore', rev: Number(third)}); said(`${id}: as it was after change ${third}`) },
    async new() {
        if (!text('name') || !text('says')) fail('new --type game|app --name "Age of Internet" --says "one sentence" [--look "..."] [--minute "..."] [--for "..."] [--limits "..."] [--private] --by "you"')
        // what the person answered to the first questions; the others stay open on their branches
        const answers = Object.fromEntries([['look', 'look'], ['minute', opt.type === 'app' ? 'actions' : 'play'], ['for', 'running'], ['limits', 'idea']].filter(([k]) => text(k)).map(([k, branch]) => [branch, text(k)]))
        await api('/factory', 'POST', {slug: project, name: text('name'), says: text('says'), type: opt.type ?? 'game', graph: opt.private ? 'private' : 'public', answers, as})
        console.log(`An empty ${opt.type ?? 'game'}: ${page(project)}`)
    },
}
await (run[what] ?? (() => fail(COMMANDS)))()
