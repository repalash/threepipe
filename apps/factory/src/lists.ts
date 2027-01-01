import {api, auth, CLOUD} from './cloud'
import {canManage, canWork, isNew, type Line, me, type Node, N, parts, path, type Picture, project, state, top, type By} from './graph'
import {$, AS, askFor, away, chip, E, href, KIND, kindOf, line, many, marks, pic, said, STATE, toast, U, who} from './html'
import {AGENTS, did} from './node'

// ---- the whole project

export const filter = {only: ''}
const wordsOf = (n: Node) => [n.id, n.name, n.says, kindOf(n), n.now?.says].join(' ').toLowerCase()
export function counts(hit: Node[]) {
    const more = [['ask', 'Needs an answer', (n: Node) => n.ask], ...me?.first && project.role ? [['new', 'New for you', isNew]] : []] as [string, string, (n: Node) => boolean][]
    $('key').innerHTML = Object.entries(STATE).map(([s, l]) => `<button class="${s}" data-s="${s}" aria-pressed="${filter.only === s}"><span class="dot"></span>${l} <b>${hit.filter(n => state(n) === s).length}</b></button>`).join('')
        + more.map(([s, l, f]) => `<button data-s="${s}" aria-pressed="${filter.only === s}">${l} <b>${hit.filter(f).length}</b></button>`).join('')
}
export function all() {
    const w = $<HTMLInputElement>('find').value.toLowerCase().split(/\s+/).filter(Boolean), {only} = filter, hit = [...N.values()].filter(n => w.every(x => wordsOf(n).includes(x)))
    counts(hit)
    const fits = hit.filter(n => !only || (only === 'ask' ? n.ask : only === 'new' ? isNew(n) : state(n) === only)), show = new Set(fits)
    for (const n of fits) for (const p of path(n)) show.add(p)
    const inside = (n: Node) => parts(n).filter(k => show.has(k))
    const tree = (n: Node, first = false): string => `<li class="${first ? 'tree-li top' : ''}">${line(n)}${inside(n).length ? `<ul class="tree">${inside(n).map(k => tree(k)).join('')}</ul>` : ''}</li>`
    $('all').innerHTML = inside(top()).map(b => `<section class="panel"><h2><a href="${href(b)}">${E(b.name)}</a></h2><p>${E(b.says)}</p>${parts(b).length ? `<ul class="tree cols">${inside(b).map(k => tree(k, true)).join('')}</ul>` : '<p style="margin:0">Empty.</p>'}</section>`).join('')
        || '<section class="panel">Nothing like that in it.</section>'
}

// ---- what was decided, and by whom; what comes when; what happened

const as = (l: Line) => l.as ?? 'decided'
export function decisions(only: string | null) {
    const lines = [...N.values()].flatMap(n => (n.decided ?? []).map((l: Line) => ({n, l}))) as {n: Node, l: Line}[], asks = [...N.values()].filter(n => n.ask)
    const fits: Record<string, [string, (l: Line) => boolean]> = {decided: ['Decided', l => as(l) === 'decided'], agent: ['Filled in by an agent', l => l.who === 'agent' && as(l) === 'decided'], later: ['For later', l => as(l) === 'later'], dropped: ['Dropped', l => as(l) === 'dropped']}
    const now = only === 'open' || only && Object.hasOwn(fits, only) ? only : 'decided', by = new Map<Node, Map<Node, Line[]>>()
    for (const {n, l} of lines) if (fits[now]?.[1](l)) {
        const branch = path(n)[1] ?? n, ns = by.get(branch) ?? by.set(branch, new Map()).get(branch)!
        ns.set(n, [...ns.get(n) ?? [], l])
    }
    const tab = (k: string, l: string, c: number) => c ? `<a class="chip" href="#decisions=${k}" aria-current="${now === k}">${l} <b>${c}</b></a>` : ''
    const count = (k: string) => lines.filter(x => fits[k][1](x.l)).length
    $('decisions').innerHTML = `<section class="panel"><h2>What was decided</h2>${marks}<div class="row">${tab('decided', fits.decided[0], count('decided'))}${tab('agent', fits.agent[0], count('agent'))}${tab('open', 'Still open', asks.length)}${tab('later', AS.later, count('later'))}${tab('dropped', AS.dropped, count('dropped'))}</div></section>`
        + (now === 'open' ? `<section class="panel"><dl class="lines">${asks.map(n => `<dt><a href="${href(n)}">${E(n.name)}</a></dt><dd>${E(n.ask)}${canWork() ? ` <button class="small" data-do="answer" data-n="${E(n.id)}">Answer</button>` : ''}</dd>`).join('')}</dl></section>`
            : [...by].map(([b, ns]) => `<section class="panel"><h2><a href="${href(b)}">${E(b.name)}</a></h2><dl class="lines">${[...ns].map(([n, ls]) => `<dt><a href="${href(n)}">${E(n.name)}</a></dt><dd><ul>${ls.map(l => said(n, l, canWork())).join('')}</ul></dd>`).join('')}</dl></section>`).join(''))
}
export function course() {
    const at = [...N.values()].filter(n => n.when !== undefined).sort((a, b) => a.when - b.when), next = (top().next ?? []).map((i: string) => N.get(i)).filter(Boolean) as Node[]
    $('course').innerHTML = `${next.length ? `<section class="panel"><h2>Next</h2><p>In this order, one at a time.</p><ol class="steps">${next.map(n => `<li><a href="${href(n)}">${E(n.name)}</a>. ${E(n.says)}</li>`).join('')}</ol></section>` : ''}${at.length ? `<section class="panel"><h2>The course</h2><dl class="lines">${at.map(n => `<dt>${E(n.when)}</dt><dd>${chip(n)} <span>${E(n.says)}</span>${n.decided ? `<ul>${n.decided.filter((l: Line) => l.as !== 'dropped').map((l: Line) => said(n, l, false)).join('')}</ul>` : ''}</dd>`).join('')}</dl></section>` : ''}`
}
interface Happened {node: string, name: string | null, rev: number, at: number, by: By, type: string, fields?: string[], version?: {v: number}}
/** What happened, newest first: what was saved together is one line */
export async function news(before?: string) {
    const box = $('news'), slug = project.slug
    if (!before) box.innerHTML = '<section class="panel"><h2>What happened</h2><ul class="feed"></ul><div class="act"></div></section>'
    const {events, next} = await api<{events: Happened[], next: string | null}>(`/factory/${slug}/events${before ? `?before=${before}` : ''}`)
    if (slug !== project.slug) return
    const groups: Happened[][] = []
    for (const e of events) { const g = groups.at(-1); if (g?.[0].at === e.at && who(g[0].by) === who(e.by)) g.push(e); else groups.push([e]) }
    const name = (e: Happened) => N.has(e.node) ? `<a href="${href({id: e.node})}">${E(e.name)}</a>` : E(e.name ?? e.node)
    box.querySelector('.feed')!.insertAdjacentHTML('beforeend', groups.map(g => `<li><time>${E(new Date(g[0].at).toLocaleString(undefined, {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'}))}</time><span>${g.length > 1 ? `<b>${g.length} nodes</b>: ${g.slice(0, 6).map(name).join(', ')}${g.length > 6 ? ' and more' : ''}` : `<b>${name(g[0])}</b>: ${did(g[0])}`}<br><span class="muted">${E(who(g[0].by))}</span></span><span></span></li>`).join(''))
    box.querySelector('.act')!.innerHTML = next ? `<button data-more="${E(next)}">Earlier</button>` : ''
}

// ---- who is in the project

const ROLES = {reader: 'looks', member: 'works on everything', manager: 'also adds people'}
export async function people() {
    const box = $('people'), slug = project.slug, {members} = await api<{members: {username: string, role: string}[]}>(`/projects/${slug}/members`), may = canManage()
    if (slug !== project.slug) return
    const roles = (r: string) => Object.entries(ROLES).map(([k, l]) => `<option value="${k}"${k === r ? ' selected' : ''}>${k}: ${l}</option>`).join('')
    box.innerHTML = `<section class="panel"><h2>People</h2><p>Each works with their own agents. What an agent makes carries its name and that of its person.</p><ul class="feed">${members.map(m => `<li><b>${E(m.username)}</b><span>${m.role === 'owner' || !may ? E(m.role) : `<select class="field" data-role="${E(m.username)}" aria-label="What ${E(m.username)} may do">${roles(m.role)}</select>`}</span>${m.role !== 'owner' && may ? `<button class="small" data-out="${E(m.username)}">Take out</button>` : '<span></span>'}</li>`).join('')}</ul>
${may ? `<form class="form" id="addperson"><input class="field" name="username" placeholder="Their name on threepipe cloud" aria-label="Their name on threepipe cloud" autocomplete="off" required><select class="field" name="role" aria-label="What they may do">${roles('member')}</select><button class="plain">Add</button></form>` : ''}</section>
<section class="panel"><h2>Your agents</h2><p>Make an access link named after the agent, like Codex, and give it to the agent once. Delete the link, and the agent is out.</p><p style="margin:0"><a href="${CLOUD}/account" target="_blank" rel="noopener">Your access links</a></p></section>
${may ? `<section class="panel"><h2>The project</h2><p>${project.graph === 'public' ? 'Anyone with the link can look. Only the people above change it.' : 'Only the people above can see it. Its pictures are at addresses that nobody can guess.'}</p><div class="act"><button data-set="graph">${project.graph === 'public' ? 'Make it private' : 'Make it public'}</button><button data-set="name">Rename it</button>${project.role === 'owner' ? '<button class="danger" data-set="delete">Delete it</button>' : ''}</div></section>` : ''}`
}
export async function setting(what: string) {
    const url = `/factory/${project.slug}`
    if (what === 'graph') await api(url, 'PATCH', {graph: project.graph === 'public' ? 'private' : 'public'})
    else if (what === 'name') {
        const name = await askFor({title: 'A new name', value: project.name, button: 'Rename it', line: true})
        if (name) await api(url, 'PATCH', {name})
    } else {
        const name = await askFor({title: `Delete ${project.name}?`, says: `All its nodes, versions and pictures go, for everybody, and do not come back. Write "${project.slug}" to delete it.`, button: 'Delete it', line: true})
        if (name === undefined) return
        if (name !== project.slug) return toast('Nothing was deleted: the name was different.')
        await api(url, 'DELETE')
        location.href = './'
    }
}

// ---- all projects, and what they share

interface Home {projects: {slug: string, name: string, says?: string, kind?: string, graph: string, role: string | null, picture: string | Picture | null, nodes: number, made: number, final: number, at: number | null}[], shared: {target: string, project: string, node: string, name: string}[]}
export async function projects() {
    const {projects: list, shared} = await api<Home>('/factory'), names = new Map(list.map(p => [p.slug, p.name])), same = Map.groupBy(shared, s => s.target)
    $('games').innerHTML = `<section class="panel"><div class="grid games">${list.filter(p => p.slug !== 'workflows').map(p => { const u = U(pic(p.picture ?? undefined)?.url); return `<a class="ref" href="?project=${E(p.slug)}">${u ? `<img alt="" src="${u}">` : '<span class="crop" style="aspect-ratio:16/9;margin-bottom:5px"></span>'}<b>${E(p.name)}</b><br>${E(p.says)}<br><span class="muted">${many(p.nodes, 'node')}, ${p.made} made, ${p.final} final${p.graph === 'private' ? '. Private' : ''}</span></a>` }).join('')}</div>${list.length ? '' : '<p>No projects yet.</p>'}<div class="act"><button class="do" data-tab="start">Start a project</button></div></section>
${same.size ? `<section class="panel"><h2>What they share</h2><p>The same kind of thing in more than one project. Make it once, well.</p><div class="scroll"><table>${[...same].map(([f, l]) => `<tr><th><a href="https://files.threepipe.org/p/asset-inventory/board.html#id=${encodeURIComponent(f)}" target="_blank" rel="noopener">${E(f.replaceAll('-', ' '))}</a></th><td><div class="row">${l.map(s => `<a class="chip" href="${away(s.project, s.node)}">${E(s.name)}, ${E(names.get(s.project))}</a>`).join('')}</div></td></tr>`).join('')}</table></div></section>` : ''}`
}

// ---- how things are made: one list for all projects

export async function ways(id: string | null) {
    const nodes = await api<{nodes: Node[]}>('/factory/workflows').then(d => d.nodes, () => []), list = nodes.filter(w => w.kind === 'way')
    const from = (f: string) => { const [p, n = ''] = f.split('/'); return `<a href="${E(away(p, n))}">${E(p.replaceAll('-', ' '))}, ${E(n.replaceAll('-', ' '))}</a>` }
    $('ways').innerHTML = `<section class="panel"><h2>Workflows</h2><p>An agent gets the right one by itself, with the node. When it learns something, it writes it here, and every agent after it knows it, in every project.</p><div class="row">${list.map(w => `<a class="chip" href="#way=${E(w.id)}">${E(w.name)}</a>`).join('')}</div></section>${list.map(w => `<section class="panel" id="way-${E(w.id)}"><h2>${E(w.name)}</h2><p>${E(w.says)}${w.for?.length ? ` For: ${w.for.map((k: string) => E((Object.hasOwn(KIND, k) ? KIND[k] : k).replace(/^An? /, '').toLowerCase())).join(', ')}.` : ''}</p><ol class="steps">${(w.steps ?? []).map((t: string) => `<li>${E(t)}</li>`).join('')}</ol>${w.learned?.length ? `<h3 class="sub">Learned</h3><ul class="steps">${w.learned.map((l: any) => `<li>${E(l.says)}${l.from ? ` <span class="muted">${from(String(l.from))}</span>` : ''}</li>`).join('')}</ul>` : ''}</section>`).join('')}`
    if (id) document.getElementById('way-' + id)?.scrollIntoView()
}

// ---- the start of a project

const SLATE = [
    ['Idea', 'What is it, for whom, how should it feel?', 'One sentence. Everything else is held against it.'],
    ['Look', 'What does the light, the air and the lens look like?', 'One goal picture, drawn or made by an AI.'],
    ['World', 'Where does it happen?', 'One scene. More come when the first is final.'],
    ['Hero', 'Who or what does one move?', 'One thing, close up. It is in every picture.'],
    ['Play', 'What does one do, and why again?', 'One minute that is fun with grey boxes.'],
    ['Screens', 'What does one read and press?', 'The least one can do with.'],
    ['Sound', 'What does one hear?', 'The place, the hero, one reward.'],
    ['Running', 'What has to work on every device?', 'Comes ready with threepipe. One sets the devices.'],
]
const HAVE = [
    ['The engine', 'threepipe and its 24 plugins: light, shadows, reflections, lens, water, physics, loading, saving, and an editor in the browser.', 'https://threepipe.org'],
    ['Things', 'Over 24,000 models in the public catalog, with pictures, makers and licences.', 'https://cloud.threepipe.org/catalog?kind=model'],
    ['Surfaces and skies', '4,300 materials and 1,450 skies.', 'https://cloud.threepipe.org/catalog?kind=material'],
    ['Movement', '560 animations for people and animals.', 'https://cloud.threepipe.org/catalog?kind=animation'],
    ['What others make', '1,321 kinds of things, who makes which, and which projects need them.', 'https://files.threepipe.org/p/asset-inventory/board.html'],
    ['Generators', 'Houses, trees, textures and materials made by code, with sliders. A new one is a file that an agent writes.', 'https://threepipe.org/guide/grammars.html'],
    ['Every node of every project', 'Peaks’ moss or Age of Internet’s garage is a start for the next one’s.', './'],
]
const JUDGE = [
    ['A scene', 'Beside its goal picture, from the same place'],
    ['A thing, a part', 'Close up beside its cut of the goal picture, then from all sides, then in its scene'],
    ['A surface', 'The same, and that no repeat shows'],
    ['Look', 'All scenes before and after: better in one, worse in none'],
    ['An effect', 'A short film, frame by frame'],
    ['A rule', 'People play it. A robot checks that the road can still be finished'],
    ['A screen', 'A picture on a phone and on a computer, and every button pressed'],
    ['A sound', 'Someone listens, alone and with everything else'],
    ['Behind the scenes', 'A number, measured before and after'],
]

const val = (id: string) => $<HTMLInputElement>(id)?.value.trim() ?? ''
export const begin = () => {
    const app = val('newtype') === 'app' ? 'an app' : 'a game', name = val('newname') || '<name>', says = val('newsays') || '<one sentence>'
    return val('newage') === 'old' ? `Bring a project that exists already into Threepipe factory, as ${app}. Its name: ${name}. What it is: ${says} Where it is: <repository, folder or link>. First read ${AGENTS}, then follow the workflow "bring-in-project" in it. Show me the map before you fill it in.`
        : `Start ${app === 'an app' ? 'a new app' : 'a new game'} in Threepipe factory. Its name: ${name}. What it is: ${says} First read ${AGENTS} and do its part "A new project".`
}
/** Makes the empty project, and goes there */
export async function create() {
    const name = val('newname'), says = val('newsays')
    if (!name || !says) return toast('It needs a name and one sentence.')
    const slug = name.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^[^a-z]+|-+$/g, '').slice(0, 40)
    await api('/factory', 'POST', {slug, name, says, type: val('newtype'), graph: val('newgraph')})
    location.href = `?project=${slug}`
}
export function start() {
    const mine = auth.signedIn
    $('start').innerHTML = `<section class="panel"><h2>Your sentence</h2><p>It is all you need. ${mine ? '“Make it” makes the empty project. The other button makes a line for Claude, Codex or ChatGPT, and the agent makes the graph with you.' : 'The button makes a line for Claude, Codex or ChatGPT, and the agent makes the graph with you. Sign in to make the empty project here.'}</p>
<div class="new card none"><input id="newname" placeholder="Name" aria-label="Name of the project"><select id="newtype" aria-label="What it is"><option value="game">A game</option><option value="app">An app</option></select> <select id="newage" aria-label="Is there something already"><option value="new">New</option><option value="old">Exists already</option></select>${mine ? ' <select id="newgraph" aria-label="Who can see it"><option value="public">Anyone can look</option><option value="private">Private</option></select>' : ''}<textarea class="wish" id="newsays" rows="2" aria-label="One sentence" placeholder="One sentence: what does one do in it?"></textarea><div class="act">${mine ? '<button class="do" data-create>Make it</button>' : ''}<button class="${mine ? '' : 'do'}" data-begin data-copy="">${mine ? 'Have an agent start it' : 'Start it'}</button></div><p class="done" role="status"></p></div></section>
<section class="panel"><h2>Then, step by step</h2><ol class="steps"><li><b>An empty project.</b> The agent makes the graph with its empty branches: eight for a game, six for an app. It is on this page at once.</li><li><b>Goal pictures.</b> ChatGPT draws three or four moments of it. You choose the one that is right. It sets the style.</li><li><b>Everything one sees in them.</b> The agent writes each thing in the picture into the graph: the log, the light, the button. Its goal is cut out of the picture.</li><li><b>Grey boxes.</b> It is made to work with the simplest shapes. You use it, and change it until it is right.</li><li><b>One scene.</b> Agents improve its parts, each one node, until the scene looks like its picture.</li><li><b>The team looks.</b> Everything begins in scratch. Anyone moves to <i>not ready</i> what may be in it, and to <i>final</i> what is done. It says who did.</li><li><b>The next scene.</b> It is faster: half of its parts are there already.</li></ol></section>
<section class="panel"><h2>The eight branches of a game</h2><p>Each asks one question. An app has idea, look, screens and running too, and instead of the others: what it does, and what is in it.</p><div class="slate">${SLATE.map(([n, q, f]) => `<div><h3>${n}</h3><p>${q}</p><p>${f}</p></div>`).join('')}</div></section>
<section class="panel"><h2>What you already have</h2><p>Nothing is made that exists. An agent looks here first.</p><div class="scroll"><table>${HAVE.map(([n, t, u]) => `<tr><th><a href="${u}" target="_blank" rel="noopener">${n}</a></th><td>${t}</td></tr>`).join('')}</table></div></section>
<section class="panel"><h2>When you press “Improve this”</h2><p>The button copies a line. Paste it into Claude, Codex or ChatGPT. The agent then does this.</p><ol class="steps"><li>It reads the node: its goal, its references, how it looks now, what it is made of and what must not change.</li><li>It makes that one node better, by itself and close up, not in the whole project.</li><li>It puts the new one beside the old one and the goal. Another agent, which did not make it, says which is nearer.</li><li>It puts it back into its scene and looks again. If the scene got worse, the old one stays.</li><li>It writes down the new version and what is still missing, with a picture. The old version is kept.</li></ol></section>
<section class="panel"><h2>How each kind is judged</h2><p>“Better” means something else for a sound than for a stone.</p><div class="scroll"><table>${JUDGE.map(([n, t]) => `<tr><th>${n}</th><td>${t}</td></tr>`).join('')}</table></div></section>`
}
