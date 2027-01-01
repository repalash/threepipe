import {api, CLOUD} from './cloud'
import {below, canWork, happen, holds, leadOf, type Line, type Node, N, parts, path, type Picture, project, looks, me, save, state, top, usedIn, usesOf, done} from './graph'
import {$, AS, askFor, away, chip, crop, E, goalOf, href, kindOf, many, marks, nowOf, said, STATE, toast, U, when, who} from './html'

const CATALOG = CLOUD + '/api/v1/catalog/assets'
const SEEN = ['game', 'app', 'stage', 'scene', 'thing', 'part', 'surface', 'look', 'effect', 'screen']

// ---- the lines that go to an agent

const HERE = location.origin + location.pathname.replace(/[^/]*$/, '')
export const AGENTS = HERE + 'agents.md'
const what = () => `the ${top().kind === 'app' ? 'app' : 'game'} ${project.name}`
const place = (n: Node) => `First read ${AGENTS} and do what it says. The node is "${n.id}" in the project "${project.slug}".`
const command = (n: Node, deep = false) => `Improve ${deep ? 'everything in ' : ''}"${n.name}" in ${what()}. ${place(n)}`
const paint = (n: Node) => `Make a goal picture for "${n.name}" in ${what()}: how good it shall look when it is finished. ${place(n)} Its part "A goal picture" says how.`

/** The goal picture with the names of what is in it, each at its place: press one to open it */
function named(n: Node, all: Node[]) {
    const p = goalOf(n) ?? nowOf(n)
    if (!p?.w || !p.h) return ''
    const [x0, y0, x1, y1] = p.at ?? [0, 0, 1, 1], ratio = p.w * (x1 - x0) / (p.h * (y1 - y0))
    // a place the node gives itself, else the middle of the part's own cut of the same picture
    const where = (k: Node) => n.places && Object.hasOwn(n.places, k.id) ? [...n.places[k.id], ...n.places[k.id]] : n.goal && goalOf(k)?.url === p.url && !['look', 'rule', 'screen'].includes(k.kind) ? k.goal.at : undefined
    const here = all.filter(where).map(k => { const a = where(k); return {k, x: ((+a[0] + +a[2]) / 2 - x0) / (x1 - x0), y: ((+a[1] + +a[3]) / 2 - y0) / (y1 - y0)} }).filter(o => o.x > 0.02 && o.x < 0.98 && o.y > 0.02 && o.y < 0.98)
    return here.length < 2 ? '' : `<section class="panel"><h2>What is in the picture</h2><p>Press a name to open it.</p><div class="scroll"><div class="names" style="max-width:${Math.round(720 * ratio)}px">${crop(p, ratio, 'span')}${here.map(({k, x, y}) => `<a class="name ${state(k)}" href="${href(k)}" data-x="${x}" data-y="${y}" style="left:${x * 100}%;top:${y * 100}%"><span class="dot"></span>${E(k.name)}</a>`).join('')}</div></div></section>`
}
/** Names that lie on each other move apart, up or down */
export function apart() {
    const box = document.querySelector<HTMLElement>('.names')
    if (!box || $('one').hidden) return
    const W = box.clientWidth, H = box.clientHeight, put: {x: number, y: number, w: number, h: number}[] = []
    for (const a of [...box.querySelectorAll<HTMLElement>('.name')].sort((p, q) => +p.dataset.y! - +q.dataset.y!)) {
        const w = a.offsetWidth + 6, h = a.offsetHeight + 4, x = Math.min(W - w / 2, Math.max(w / 2, +a.dataset.x! * W)), y0 = Math.min(H - h / 2, Math.max(h / 2, +a.dataset.y! * H))
        const free = (y: number) => y >= h / 2 && y <= H - h / 2 && put.every(o => Math.abs(o.x - x) >= (o.w + w) / 2 || Math.abs(o.y - y) >= (o.h + h) / 2)
        let y = y0
        for (let d = 0; d < H && !free(y); d += 4) y = free(y0 + d) ? y0 + d : y0 - d
        a.hidden = !free(y)
        if (a.hidden) continue
        put.push({x, y, w, h})
        a.style.left = x + 'px'
        a.style.top = y + 'px'
    }
}
/** The lines from the node to what is beside it */
export function lines() {
    const s = document.querySelector('.stage'), svg = s?.querySelector('svg'), c = s?.querySelector('.card')
    if (!s || !svg || !c || $('one').hidden) return
    const o = s.getBoundingClientRect(), b = c.getBoundingClientRect(), y = b.top - o.top + b.height / 2
    svg.innerHTML = [...s.querySelectorAll('.side .row')].map(r => {
        const left = !!r.closest('.in'), q = r.getBoundingClientRect(), x1 = (left ? b.left : b.right) - o.left, x2 = (left ? q.right + 8 : q.left - 8) - o.left, y2 = q.top - o.top + Math.min(q.height / 2, 19), m = (x1 + x2) / 2
        return `<path d="M${x1} ${y}C${m} ${y} ${m} ${y2} ${x2} ${y2}"/>`
    }).join('')
}

// ---- what comes after the page is there

interface Detail {versions: {v: number, says: string, used?: boolean, picture?: string | Picture, model?: string, missing?: string[], with?: string[], by?: any, at: number, date?: string}[], history: {rev: number, at: number, type: string, by: any, fields?: string[], version?: {v: number}}[], way: Node | null, tools?: Node[]}
let asked = 0
const model = (m: string) => U(m) || (/^[\w-]+\/[\w.-]+$/.test(m) ? `https://cloud.threepipe.org/catalog?a=${encodeURIComponent(m)}` : '')

/** One change in words: what was done, not which fields */
export function did(e: {type: string, fields?: string[], version?: {v: number}}): string {
    const f = (e.fields ?? []).filter(x => x !== 'moved')
    if (e.type === 'added') return 'made it'
    if (e.type === 'removed') return 'took it out'
    if (f.includes('versions')) return `made version ${e.version?.v ?? ''}`
    const say: Record<string, string> = {state: 'moved it', now: 'changed what it is now', goal: 'chose the goal', claim: 'began or stopped working on it', decided: 'wrote a decision', refs: 'added a reference', notes: 'wrote a note', learned: 'added a lesson', steps: 'changed the steps', ask: 'asked or answered a question', uses: 'changed what it is made of', in: 'put it somewhere else'}
    return [...new Set(f.map(x => Object.hasOwn(say, x) ? say[x] : 'changed the text'))].join(', ')
}
async function rest(n: Node) {
    const mine = ++asked, here = () => mine === asked
    const mayWork = canWork()
    api<Detail>(`/factory/${project.slug}/nodes/${n.id}`).then(d => {
        if (!here()) return
        const list = d.versions.filter((v, i, all) => all.findIndex(x => x.v === v.v) === i)
        if (list.length) {
            $('versions').hidden = false
            $('versions').innerHTML = `<h2>${many(list.length, 'version')}</h2><p>Each is kept. One can go back to any of them.</p><div class="grid">${list.map(v => `<div class="ref">${crop(nowOf(n, v), 16 / 9)}<b>Version ${+v.v}</b>${n.now?.v === v.v ? ', in use' : ''}${v.model && model(v.model) ? `, <a href="${model(v.model)}" target="_blank" rel="noopener">model</a>` : ''}<br>${E(v.says)}${v.missing?.length ? `<br>Missing: ${[v.missing].flat().map(E).join(', ')}` : ''}${v.with?.length ? `<br>With: ${[v.with].flat().map(t => `<a href="./#way=${encodeURIComponent(t)}">${E(t.replaceAll('-', ' '))}</a>`).join(', ')}` : ''}<br><span class="muted">${E(who(v.by))}, ${when(v.date ?? v.at)}</span>${mayWork && n.now?.v !== v.v ? `<br><button class="small" data-do="use" data-v="${+v.v}">Use this one</button>` : ''}</div>`).join('')}</div>`
        }
        $('history').hidden = false
        $('history').innerHTML = `<h2>What happened</h2><p>Everything can be undone.</p><ul class="feed">${d.history.slice(0, 30).map((h, i) => `<li><time>${when(h.at)}</time><span>${E(who(h.by))} ${did(h)}</span>${mayWork && i ? `<button class="small" data-do="restore" data-rev="${+h.rev}">Back to this</button>` : '<span></span>'}</li>`).join('')}</ul>`
        if (d.way) {
            $('way').hidden = false
            $('way').innerHTML = `<h3>How it is made</h3><p><a href="./#way=${E(d.way.id)}">${E(d.way.name)}</a>, ${many(d.way.steps?.length ?? 0, 'step')}${d.way.learned?.length ? `, ${many(d.way.learned.length, 'lesson')}` : ''}</p>`
        }
        if (d.tools?.length) {
            $('tools').hidden = false
            $('tools').innerHTML = `<h3>Tools that may help</h3><p>${d.tools.map(t => `<a href="./#way=${E(t.id)}">${E(t.name)}</a>`).join(', ')}</p>`
        }
    }).catch(() => {})
    // what the public catalog knows of its model
    const key = n.now?.model
    if (key && !U(key)) fetch(`${CATALOG}/${key}`).then(r => r.ok ? r.json() : null).then(a => { if (a && here()) $('model').innerHTML = `<h3>Model</h3><p><a href="${model(key)}" target="_blank" rel="noopener">${E(a.label)}</a> in the catalog${a.triangles ? `, ${(+a.triangles).toLocaleString()} triangles` : ''}${a.license ? `, ${E(a.license)}` : ', licence not written down'}</p>` }).catch(() => {})
    // the same kind of thing in other projects: a start, or a better one
    if (n.family) api<{links: {project: string, project_name: string, node: string, name: string}[]}>(`/factory/links?type=family&target=${encodeURIComponent(n.family)}`).then(({links}) => {
        const list = links.filter(l => l.project !== project.slug)
        if (!here() || !list.length) return
        $('others').hidden = false
        $('others').querySelector('.row')!.innerHTML = list.map(l => `<a class="chip" href="${away(l.project, l.node)}">${E(l.name)}, ${E(l.project_name)}</a>`).join('')
    }).catch(() => {})
    refs(n, here, mayWork)
}
interface Ref {url: string, label: string, thumb_url?: string, key?: string, name?: string, i?: number}
async function refs(n: Node, here: () => boolean, mayWork: boolean) {
    const all = new Map<string, Ref>()
    // those named here, then all in the catalog that carry the project's tag and the node's
    const own = (n.refs ?? []).map((r: any, i: number): Promise<Ref[]> => r.url ? Promise.resolve([{url: r.url, label: r.says ?? who(r.by), key: r.url, i}]) : fetch(`${CATALOG}/threepipe/${encodeURIComponent(r)}`).then(x => x.json()).then(x => x.url ? [x] : []))
    const tagged = fetch(`${CATALOG}?tag=${encodeURIComponent(project.slug)}&tag=${encodeURIComponent(n.id)}&kind=image&limit=40`).then(x => x.json()).then(x => x.items)
    for (const list of await Promise.all([...own, tagged].map(p => p.catch(() => [])))) for (const r of list ?? []) if (U(r.url)) all.set(r.key ?? r.name, r)
    if (!here()) return
    $('refs').hidden = !all.size
    $('refs').querySelector('.grid')!.innerHTML = [...all.values()].map(r => `<div><a class="ref" href="${U(r.url)}" target="_blank" rel="noopener"><img loading="lazy" alt="" src="${U(r.thumb_url ?? r.url)}">${E(r.label)}</a>${mayWork && goalOf(n)?.url !== r.url ? `<button class="small" data-do="goal" data-url="${U(r.url)}">Make it the goal</button>` : ''}</div>`).join('')
}
/** Who looked how often, and how often it was improved */
function counters(n: Node) {
    const l = looks[n.id], people = Object.entries(l?.people ?? {}).sort(([, a], [, b]) => b.count - a.count).map(([u, x]) => `${E(u)} ${many(+x.count, 'time')}`)
    return `${n.now ? `<div><h3>Improved</h3><p>${n.versions > 1 ? many(n.versions - 1, 'time') : 'Not yet'}</p></div>` : ''}${project.role ? `<div><h3>Looked at</h3><p>${[...people, ...l?.agents ? [`agents ${many(+l.agents, 'time')}`] : []].join(', ') || 'Not yet'}</p></div>` : ''}`
}
/** What it is made of and nobody has looked at yet */
function waits(n: Node) {
    const open = [...parts(n), ...usesOf(n)].filter(k => !holds(k) && ['none', 'scratch'].includes(state(k))).length
    return ['none', 'scratch'].includes(state(n)) && open && !holds(n) ? `<div><h3>In it</h3><p>${many(open, 'part')} still in scratch</p></div>` : ''
}

export function one(n: Node) {
    const own = parts(n), uses = usesOf(n), used = usedIn(n).filter(x => x.id !== n.in), home = path(n), act = canWork()
    const by = Map.groupBy(uses, u => ['scene', 'stage'].includes(u.kind) ? 'scenes' : u.kind === 'surface' ? 'made of' : ['look', 'effect'].includes(u.kind) ? 'look' : ['rule', 'system'].includes(u.kind) ? 'rules' : u.kind === 'sound' ? 'sound' : 'things')
    const goal = goalOf(n), now = nowOf(n), inside = below(n).size, s = state(n)
    const row = (rel: string, list: Node[]) => list.length ? `<div class="row">${rel ? `<span class="rel">${rel}</span>` : ''}${list.map(chip).join('')}</div>` : ''
    const shown = (v: string[] | string) => { const l = [v].flat(); return l.length > 1 ? `<ul>${l.map(w => `<li>${E(w)}</li>`).join('')}</ul>` : `<p>${E(l[0])}</p>` }
    $('one').innerHTML = `<nav class="trail" aria-label="Where it is">${home.map(x => `<a href="${href(x)}">${E(x.name)}</a> <span>›</span>`).join(' ')} <b>${E(n.name)}</b></nav>
<div class="stage"><svg aria-hidden="true"></svg>
<div class="side in">${home.length || used.length ? '<h2>Points here</h2>' : ''}${row('part of', home.slice(-1))}${row('used in', used)}</div>
<article class="card ${s}"><div class="what"><span class="dot"></span>${E(kindOf(n))}${s === 'holds' ? `, ${done(n)} are made` : `, ${STATE[s].toLowerCase()}${n.moved ? `, by ${E(who(n.moved.by))}` : ''}`}${n.claim ? `. ${E(who(n.claim.by))} works on it` : ''}</div><h2>${E(n.name)}</h2><p>${E(n.says)}</p>
${goal || now ? `<div class="pair">${goal ? `<figure>${crop(goal)}<figcaption><b>Goal</b>${goal.name && goal.name !== n.name ? `, from ${E(goal.name)}` : ''}${n.goal.by ? `. Chosen by ${E(who(n.goal.by))}` : ''}</figcaption></figure>` : ''}${now ? `<figure>${crop(now)}<figcaption><b>Now</b></figcaption></figure>` : ''}</div>` : ''}
${act && s !== 'holds' ? `<div class="states" role="group" aria-label="Where it stands">${(['scratch', 'not-ready', 'final'] as const).map(x => `<button class="${x}" data-do="state" data-state="${x}" aria-pressed="${s === x}"><span class="dot"></span>${STATE[x]}</button>`).join('')}</div>` : ''}
<textarea class="wish" rows="1" aria-label="What should be better" placeholder="What should be better? (optional)"></textarea><div class="act"><button class="do" data-copy="${E(command(n))}">Improve this</button>${inside ? `<button data-copy="${E(command(n, true))}">Improve all ${inside} in it</button>` : ''}${!goal && SEEN.includes(n.kind) && s !== 'holds' ? `<button data-copy="${E(paint(n))}">Ask for a goal picture</button>` : ''}${act ? '<button data-do="picture">Add a picture</button><button data-do="note">Write a note</button>' : ''}</div><p class="done" role="status"></p></article>
<div class="side out">${own.length || uses.length ? '<h2>Leads to</h2>' : ''}${row('has', own)}${[...by].map(([k, l]) => row(k, l)).join('')}</div></div>
${named(n, [...own, ...uses])}
${n.ask ? `<section class="panel ask"><h2>Needs an answer</h2><p style="margin:0;color:inherit">${E(n.ask)}</p>${act ? '<div class="act"><button data-do="answer">Answer</button></div>' : ''}</section>` : ''}
${n.notes?.length ? `<section class="panel"><h2>Notes</h2><p>The next agent reads them.</p><ul class="feed">${n.notes.toReversed().map((l: any) => `<li><time>${when(l.date)}</time><span>${E(l.says)}<br><span class="muted">${E(who(l.by))}</span></span>${act ? `<button class="small" data-do="unnote" data-i="${n.notes.indexOf(l)}">Done</button>` : '<span></span>'}</li>`).join('')}</ul></section>` : ''}
${n.decided?.length ? `<section class="panel"><h2>Decided</h2>${marks}<ul class="bare">${n.decided.filter((l: Line) => (l.as ?? 'decided') === 'decided').map((l: Line) => said(n, l, act)).join('')}</ul>${(['later', 'dropped'] as const).map(k => { const l = n.decided.filter((x: Line) => x.as === k); return l.length ? `<h3 class="sub">${AS[k]}</h3><ul class="bare">${l.map((x: Line) => said(n, x, act)).join('')}</ul>` : '' }).join('')}</section>` : ''}
<section class="panel"><div class="facts">
${n.want?.length ? `<div><h3>Final when</h3>${shown(n.want)}</div>` : ''}
${SEEN.includes(n.kind) && !goal && s !== 'holds' ? '<div><h3>Goal picture</h3><p>None yet. An agent needs one to know how good it has to be.</p></div>' : ''}
${n.now?.model ? `<div id="model"><h3>Model</h3><p>${U(n.now.model) ? `<a href="${U(n.now.model)}" target="_blank" rel="noopener">Open it</a>` : E(n.now.model)}</p></div>` : ''}
${counters(n)}
${s === 'holds' ? '' : `<div><h3>Now</h3><p>${n.now ? E(n.now.says) || 'There is a first version.' : 'Nothing yet.'}</p></div>`}
${n.now?.missing?.length ? `<div><h3>Still missing</h3><ul>${[n.now.missing].flat().map(m => `<li>${E(m)}</li>`).join('')}</ul></div>` : ''}
${waits(n)}
${n.keep?.length ? `<div><h3>Must not change</h3>${shown(n.keep)}</div>` : ''}
${n.family ? `<div><h3>In the shared list</h3><p><a href="https://files.threepipe.org/p/asset-inventory/board.html#id=${encodeURIComponent(n.family)}" target="_blank" rel="noopener">What other projects have of it</a></p></div>` : ''}
<div id="way" hidden></div>
<div id="tools" hidden></div>
${leadOf(n) ? `<div><h3>Responsible</h3><p>${E(leadOf(n))}</p></div>` : ''}
${n.proposed ? '<div><h3>Where it comes from</h3><p>An agent’s idea. Nobody asked for it, and it is not made.</p></div>' : ''}
${['play', 'page', 'code'].filter(k => U(n[k])).map(k => `<div><h3>${{play: 'Open it', page: 'Its own page', code: 'Code'}[k]}</h3><p><a href="${U(n[k])}" target="_blank" rel="noopener">${E(new URL(n[k]).host)}</a></p></div>`).join('')}
<div><h3>Its ID</h3><p><code>${E(n.id)}</code></p></div></div></section>
<section class="panel" id="versions" hidden></section>
<section class="panel" id="others" hidden><h2>In other projects</h2><p>The same kind of thing. Take it, or make both better.</p><div class="row"></div></section>
<section class="panel" id="refs" hidden><h2>References</h2><p>They help, the goal decides.</p><div class="grid"></div></section>
<section class="panel" id="history" hidden></section>`
    lines()
    apart()
    rest(n)
}

// ---- what a member does on a node

const size = (src: string) => new Promise<{w: number, h: number}>((ok, no) => { const i = new Image(); i.onload = () => ok({w: i.naturalWidth, h: i.naturalHeight}); i.onerror = () => no(new Error('This picture cannot be read.')); i.src = src })
function file(): Promise<File | undefined> {
    const f = $<HTMLInputElement>('file')
    f.value = ''
    return new Promise(resolve => { f.onchange = () => resolve(f.files?.[0]); f.oncancel = () => resolve(undefined); f.click() })
}
/** A line of `decided` in another form */
const reline = (n: Node, i: number, l: Partial<Line>) => save(n, {decided: n.decided.map((x: Line, k: number) => { if (k !== i) return x; const {by: _, date: __, ...rest} = x; return {...rest, ...l} })})

/** A button with data-do. `n`: the node it is about. */
export async function act(b: HTMLElement, n: Node) {
    const d = b.dataset
    switch (d.do) {
        case 'state': return happen(n, {type: 'state', state: d.state})
        case 'use': return happen(n, {type: 'use', v: +d.v!})
        case 'restore': return happen(n, {type: 'restore', rev: +d.rev!})
        case 'note': { const says = await askFor({title: `A note on ${n.name}`, says: 'The next agent reads it before it starts.', button: 'Write it'}); if (says) await happen(n, {type: 'note', says}); return }
        case 'unnote': return save(n, {notes: n.notes.filter((_: unknown, i: number) => i !== +d.i!)})
        case 'yes': return reline(n, +d.i!, {who: 'person', name: me!.user})
        case 'reword': { const says = await askFor({title: 'What is right?', value: n.decided[+d.i!].says, button: 'Save it'}); if (says) await reline(n, +d.i!, {says, who: 'person', name: me!.user}); return }
        case 'answer': { const says = await askFor({title: n.ask, says: 'Your answer becomes a decision on this node.', button: 'Answer'}); if (says) await save(n, {ask: null, decided: [...n.decided ?? [], {says, who: 'person', name: me!.user, why: n.ask}]}); return }
        case 'goal': return save(n, {goal: {picture: {url: d.url, ...await size(d.url!), name: n.name}}})
        case 'picture': {
            const f = await file()
            if (!f) return
            toast('Sending the picture…')
            const local = URL.createObjectURL(f), wh = await size(local).finally(() => URL.revokeObjectURL(local)), {url} = await api<{url: string}>(`/factory/${project.slug}/files`, 'POST', f)
            await save(N.get(n.id)!, {refs: [...N.get(n.id)!.refs ?? [], {url, ...wh, says: f.name.replace(/\.\w+$/, '')}]})
            toast('It is with the references. “Make it the goal” is below it.')
        }
    }
}
