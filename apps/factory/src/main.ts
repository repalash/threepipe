import {api, ApiError, auth, follow, type Provider, PROVIDERS, providers, signIn} from './cloud'
import {canWork, happen, load, look, me, N, project, refresh, top} from './graph'
import {$, E, href, many, toast, U} from './html'
import {act, AGENTS, apart, lines, one} from './node'
import {all, asking, begin, counts, course, create, decisions, filter, news, people, pick, projects, setting, start, ways} from './lists'

const q = new URLSearchParams(location.search)
// `game`: the name of the parameter before apps were in it; a node without a project: before there were several
const SLUG = q.get('project') ?? q.get('game') ?? (location.hash.includes('node=') ? 'peaks' : '')
const SECTIONS = ['games', 'start', 'ways', 'all', 'one', 'decisions', 'course', 'news', 'people']
let shown = '', lastNode = '', looking: ReturnType<typeof setTimeout>

const fail = (e: unknown) => toast(e instanceof ApiError && e.status === 409 && e.message.startsWith('changed by') ? 'Somebody changed it a moment ago. This is how it is now: try again.' : e instanceof ApiError ? e.message : 'threepipe cloud cannot be reached.')

// ---- who is here

function account() {
    $('who').innerHTML = auth.signedIn ? `<span class="muted">${E(auth.user)}</span><button class="plain" data-account="out">Sign out</button>` : '<button class="plain" data-account="in">Sign in</button>'
}
async function enter() {
    const list = await providers(), box = $('who')
    box.innerHTML = list.map(p => `<button class="plain" data-provider="${p}">Continue with ${PROVIDERS[p]}</button>`).join('')
}
/** The same page again, as the one who is signed in now */
async function again() {
    account()
    if (SLUG) await open_()
    show()
}

// ---- the address says what is shown

function tabs(): Record<string, string> {
    if (!SLUG) return {games: 'Projects', start: 'Start a project', ways: 'Workflows'}
    const all = [...N.values()]
    return {home: 'All projects', all: `Whole ${top().kind === 'app' ? 'app' : 'game'}`, one: 'One node', ...all.some(n => n.decided?.length || n.ask) ? {decisions: 'Decisions'} : {}, ...all.some(n => n.when !== undefined) || top().next?.length ? {course: 'Course'} : {}, news: 'What is new', ...me && project.role ? {people: 'People'} : {}}
}
function show(keep = false) {
    const h = new URLSearchParams(location.hash.slice(1)), n = SLUG ? N.get(h.get('node') ?? '') : undefined, t = tabs()
    const tab = SLUG ? n ? 'one' : ['decisions', 'course', 'news', 'people'].find(x => h.has(x) && t[x]) ?? 'all' : h.has('start') ? 'start' : h.has('ways') || h.has('way') ? 'ways' : 'games'
    $('tabs').innerHTML = Object.entries(t).map(([k, l]) => `<button data-tab="${k}" aria-pressed="${k === tab}">${l}</button>`).join('')
    for (const s of SECTIONS) $(s).hidden = s !== tab
    $('key').hidden = $('find').hidden = !['all', 'one'].includes(tab)
    if (SLUG) {
        $('title').textContent = project.name
        $('lead').textContent = top().says
        document.title = `${n && n !== top() ? n.name + ', ' : ''}${project.name}, Threepipe factory`
        $('note').innerHTML = `${many(N.size, 'node')}${project.graph === 'private' ? '. Private' : ''}.${U(top().play) ? ` <a href="${U(top().play)}" target="_blank" rel="noopener">Open it as it is</a>` : ''}`
    } else $('note').innerHTML = `<a href="${E(AGENTS)}" target="_blank" rel="noopener">How agents work with it</a>`
    shown = tab
    clearTimeout(looking)
    switch (tab) {
        case 'one':
            lastNode = n!.id
            one(n!)
            counts([...N.values()])
            // a look counts when the node was there to see for two seconds
            if (!keep && me && project.role) looking = setTimeout(() => { if (!document.hidden) look(n!).catch(() => {}) }, 2000)
            break
        case 'all':
            filter.only = h.get('show') ?? ''
            if (document.activeElement !== $('find')) $<HTMLInputElement>('find').value = h.get('q') ?? ''
            all()
            // the first visit: what changes from now on is new
            if (!keep && me && !me.first && project.role) look(top()).then(() => counts([...N.values()])).catch(() => {})
            break
        case 'decisions': decisions(h.get('decisions')); break
        case 'course': course(); break
        case 'news': news().catch(fail); break
        case 'people': people().catch(fail); break
        case 'start': start(); break
        case 'ways': ways(h.get('way')).catch(fail); break
        default: projects().catch(fail)
    }
}
function go(hash: string, replace = false) {
    history[replace ? 'replaceState' : 'pushState'](null, '', hash)
    show()
}
const listed = () => '#' + (new URLSearchParams(Object.entries({q: $<HTMLInputElement>('find').value, show: filter.only}).filter(([, v]) => v)).toString() || 'all')

/** Something the person does: its button waits, an error is said, and the page shows what is true afterwards */
async function doing(button: HTMLElement | null, f: () => Promise<unknown>) {
    button?.setAttribute('disabled', '')
    try {
        await f()
    } catch (e) {
        fail(e)
        if (SLUG && e instanceof ApiError && e.status === 409) await refresh().catch(() => {})
    }
    button?.removeAttribute('disabled')
}

document.addEventListener('click', e => {
    const at = e.target as HTMLElement, on = (s: string) => at.closest<HTMLElement>(s)
    const a = on('a[href^="#"]'), big = on('[data-big]'), copy = on('[data-copy]'), key = on('[data-s]'), tab = on('[data-tab]'), does = on('[data-do]'), provider = on('[data-provider]')
    if (a && !e.metaKey && !e.ctrlKey) {
        e.preventDefault()
        go(a.getAttribute('href')!)
        if (!location.hash.startsWith('#way=')) scrollTo(0, 0)
    } else if (big) {
        const p = JSON.parse(big.dataset.big!), b = document.querySelector<HTMLElement>('#big .box')!, d = $<HTMLDialogElement>('big'), at = p.at?.map(Number)
        d.querySelector('img')!.src = p.url
        $('bigname').textContent = p.title ?? ''
        b.hidden = !at
        if (at) Object.assign(b.style, {left: at[0] * 100 + '%', top: at[1] * 100 + '%', width: (at[2] - at[0]) * 100 + '%', height: (at[3] - at[1]) * 100 + '%'})
        d.showModal()
    } else if (copy) {
        const card = copy.closest('.card')!, say = card.querySelector('.done')!, box = card.querySelector<HTMLTextAreaElement>('.wish')!, wish = 'begin' in copy.dataset ? '' : box.value.trim(), n = shown === 'all' ? top() : N.get(lastNode)
        const text = 'begin' in copy.dataset ? begin() : copy.dataset.copy + (wish ? ` What the person wants: ${wish}` : '')
        void navigator.clipboard.writeText(text).then(() => true, () => false).then(async copied => {
            if (copied) say.textContent = 'Copied. Paste it into Claude, Codex or ChatGPT.'
            else say.innerHTML = `Paste this to an agent: <code>${E(text)}</code>`
            // what the person wants stays on the node, for whoever works on it next
            if (!wish || !n || !canWork() || 'begin' in copy.dataset) return
            await doing(null, async() => {
                await happen(n, {type: 'note', says: wish})
                box.value = ''
                if (!copied) return // the text to copy is still on the page
                show(true)
                toast('Copied, and kept as a note on this node. Paste it into Claude, Codex or ChatGPT.')
            })
        })
    } else if (key) {
        filter.only = filter.only === key.dataset.s ? '' : key.dataset.s!
        go(listed())
    } else if (tab) {
        const t = tab.dataset.tab!
        if (t === 'home') return void (location.href = './')
        go(t === 'one' ? href(N.get(lastNode) ?? [...N.values()].find(n => n.kind === 'scene') ?? top()) : '#' + t)
        scrollTo(0, 0)
    } else if (provider) void doing(provider, async() => { if (await signIn(provider.dataset.provider as Provider)) await again(); else account() })
    else if (on('[data-account=in]')) void enter()
    else if (on('[data-account=out]')) void doing(null, async() => { await auth.signOutEverywhere().catch(() => {}); await again() })
    else if (does) {
        const n = N.get(does.dataset.n ?? lastNode)
        if (n) void doing(does, () => act(does, n)).then(() => show(true))
    } else if (on('[data-more]')) void doing(on('[data-more]'), () => news(on('[data-more]')!.dataset.more))
    else if (on('[data-pick]')) pick()
    else if (on('[data-create]')) void doing(on('[data-create]'), create)
    else if (on('[data-set]')) void doing(on('[data-set]'), async() => { await setting(on('[data-set]')!.dataset.set!); await refresh(); show(true) })
    else if (on('[data-out]')) void doing(on('[data-out]'), async() => { await api(`/projects/${project.slug}/members/${encodeURIComponent(on('[data-out]')!.dataset.out!)}`, 'DELETE'); await people() })
    else if (at === $('big')) $<HTMLDialogElement>('big').close()
})
document.addEventListener('change', e => {
    if ((e.target as HTMLElement).id === 'newtype') return asking()
    const s = (e.target as HTMLElement).closest<HTMLSelectElement>('[data-role]')
    if (s) void doing(s, async() => { await api(`/projects/${project.slug}/members`, 'POST', {username: s.dataset.role, role: s.value}); toast('Saved.') })
})
document.addEventListener('submit', e => {
    const f = e.target as HTMLFormElement
    if (f.id !== 'addperson') return
    e.preventDefault()
    void doing(f.querySelector('button'), async() => { await api(`/projects/${project.slug}/members`, 'POST', Object.fromEntries(new FormData(f))); await people() })
})
let wait: ReturnType<typeof setTimeout>
$('find').oninput = () => { clearTimeout(wait); wait = setTimeout(() => go(listed(), true), 120) }
addEventListener('popstate', () => show())
new ResizeObserver(() => { lines(); apart() }).observe($('one'))

// ---- what others do meanwhile shows by itself, but not while somebody writes

const busy = () => !!document.querySelector('dialog[open]') || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName ?? '') || [...document.querySelectorAll<HTMLTextAreaElement>('#one .wish, #all .wish')].some(w => w.value)
let stale = false
async function others() {
    if (!SLUG || !N.size || document.hidden) return
    stale = (await refresh().catch(() => new Set())).size > 0 || stale
    if (!stale || busy()) return
    stale = false
    if (['all', 'one', 'decisions', 'course'].includes(shown)) show(true)
}
setInterval(others, 20_000)
document.addEventListener('visibilitychange', async() => {
    if (document.hidden) return
    if (await follow()) await again()
    else await others()
})
auth.onChange = () => void again()

// ---- the beginning

async function open_() {
    try {
        await load(SLUG)
    } catch (e) {
        for (const s of SECTIONS) $(s).hidden = true
        $('tabs').innerHTML = '<button data-tab="home">All projects</button>'
        $('key').hidden = $('find').hidden = true
        $('note').textContent = e instanceof ApiError && e.status === 404 ? auth.signedIn ? 'There is no such project, or you are not in it.' : 'There is no such project, or it is private. Sign in when you are in it.' : 'The project did not load. Try again in a minute.'
        throw e
    }
}
account()
if (SLUG) await open_().catch(() => {})
if (!SLUG || N.size) show()
void follow().then(changed => changed ? again().catch(() => {}) : undefined)
