// The files page: a gallery of the upload folders on the files host (src/fileList.ts), for staff, with the session
// cookie. The URL hash is the open folder's path.
/* The s/, p/ and b/ folders come in one request; what is in each (a picture, the kinds, the size) is read in the background,
   the first in the list first, so the kind filter covers what is read. The a/ files come a page at a time, with theirs.
   NAMES ARE WRITTEN BY AGENTS AND PEOPLE: every one goes through esc(), the page binds events by data attributes, and an
   uploaded page runs only in a sandboxed frame of the files host, once asked for. */
'use strict'
const CONCURRENCY = 6
const ROWS = 60
const EDITOR = 'https://editor.threepipe.org/?m='
const EDITOR_FILES = /\.(?:glb|gltf)$/i
const SHOWN_IMAGES = /\.(?:png|jpe?g|webp|avif|gif|svg)$/i
const PANEL_IMAGE_BYTES = 4 * 1024 * 1024
const PANEL_ROWS = 200

const WHERE = {all: 'All', s: 'Shares', p: 'Pages', b: 'Builds', a: 'Assets'}
const ONE = {s: 'share', p: 'page', b: 'build', a: 'asset'}
const KINDS = {page: ['Web pages', 'globe'], model: ['3D models', 'cube'], image: ['Images', 'image'], video: ['Videos', 'play'], doc: ['Write-ups', 'file'], other: ['Other files', 'file']}

/* `linked`: folders opened by a link to this page that are in neither list (an asset not read yet).
   `rank`: each folder's place in the list (resort).
   `folders`: {path, owner, created, summary}; summary undefined: not read yet, null: nothing left in it, false: could not be read */
const S = {folders: null, rank: new Map(), linked: [], assets: [], assetsNext: '', assetsBusy: false, err: '', where: 'all', kind: '', q: '', sort: 'new', view: 'grid', rows: ROWS, open: '', files: null, filesNext: null, filesErr: '', live: false, shown: {}}

const {el, esc, icon, bytes, stamp, short} = UI
const api = (path, init) => UI.api('/api/v1/folders' + path, init, () => signOut())
const enc = p => p.split('/').map(encodeURIComponent).join('/')
const pathOf = s => { s = String(s || ''); return /^[sabp]\/./.test(s) && !s.split('/').some(p => !p || p === '.' || p === '..') ? s : '' }
/* the files host, from the page (src/page.ts): https://files.threepipe.org, locally /_files */
const FILES = document.querySelector('meta[name="files"]').content
const urlOf = (f, path) => FILES + '/' + enc(f.path + '/' + path)
/* what opens for a folder: a site by its folder, else the file */
const openUrl = f => urlOf(f, f.summary.entry).replace(/\/index\.html$/, '/')
const whereOf = f => f.path[0]
/* 's/x' → 'x', 'b/threepipe/pr-5' → 'threepipe / pr-5', a single a/ file by its name */
function titleOf(f) {
    const segs = f.path.split('/').slice(1)
    if (whereOf(f) === 'a' && f.summary) return (f.names || [f.summary.entry]).join(', ')
    return segs.join(' / ')
}
const dateOf = f => f.summary && f.summary.updated || (UI.when(f.created) || new Date(0)).toISOString()

/* ---------- reading ---------- */
function show(id) { for (const x of ['login', 'app']) el(x).hidden = x !== id }
const LINK_KEY = 'tp-cloud-files-link'
function signOut() {
    // the open folder is in the hash, which the sign-in does not bring back: kept in this tab for load()
    try { if (location.hash) sessionStorage.setItem(LINK_KEY, location.hash) } catch (e) { /* no storage: the gallery opens */ }
    show('login')
    UI.login(el('login'), {title: 'Sign in to see the files', text: 'What is on the files host: shares, pages, builds and assets. For threepipe staff.', redirect: '/files'})
}
let gen = 0
async function load() {
    const g = ++gen // a later Reload supersedes this one
    Object.assign(S, {folders: null, linked: [], err: '', assets: [], assetsNext: ''})
    broken.clear()
    render()
    let folders, err
    try {
        // every page (the search and the sorts need them all), newest first
        folders = []
        for (let next = ''; next !== null && g === gen;) {
            const j = await api(next ? '?after=' + encodeURIComponent(next) : '')
            folders.push(...(j.folders || []).filter(f => pathOf(f.path)))
            next = j.next ?? null
        }
    } catch (e) {
        if (e.message === 'signed out') return
        err = String(e.message || e)
    }
    if (g !== gen) return
    if (err === undefined) S.folders = folders; else S.err = err
    resort()
    try {
        const link = sessionStorage.getItem(LINK_KEY)
        sessionStorage.removeItem(LINK_KEY)
        if (link && !location.hash) history.replaceState(null, '', link)
    } catch (e) { /* no storage */ }
    show('app'); UI.side('files', '', false)
    if (S.where === 'a' && !S.err) loadAssets()
    render(); openFromHash()
    readSummaries(g)
}
async function readSummaries(g) {
    const todo = (S.folders || []).slice()
    let i = 0, last = 0
    const one = async f => {
        let summary = false
        try { summary = (await api('/summary/' + enc(f.path))).summary } catch (e) { if (e.message === 'signed out') { gen++; return } }
        if (g !== gen) return
        f.summary = summary
        if (S.open === f.path) drawPanel()
        if (Date.now() - last > 400) { last = Date.now(); render() }
    }
    await Promise.all(Array.from({length: CONCURRENCY}, async() => { while (i < todo.length && g === gen) await one(todo[i++]) }))
    // in order by what was read, once: a card that moves on each redraw is missed by a click
    if (g === gen) { resort(); render() }
}
async function loadAssets() {
    if (S.assetsBusy || S.assetsNext === null) return
    const g = gen
    S.assetsBusy = true; render()
    try {
        // a page can be all deleted files: on to the next one, or the button would seem to do nothing
        for (let found = 0, i = 0; !found && i < 20 && g === gen && S.assetsNext !== null; i++) {
            const j = await api('?prefix=a&after=' + encodeURIComponent(S.assetsNext))
            if (g !== gen) break
            found = j.folders.length
            S.assets.push(...j.folders.filter(f => pathOf(f.path))); S.assetsNext = j.next
        }
        resort()
    } catch (e) { if (e.message !== 'signed out') UI.toast('Could not read the assets: ' + e.message, true) }
    S.assetsBusy = false
    render()
    if (g !== gen && S.where === 'a') loadAssets()
}

/* ---------- the list ---------- */
const words = q => q.toLowerCase().split(/\s+/).filter(Boolean)
const source = () => S.where === 'a' ? S.assets : (S.folders || []).filter(f => S.where === 'all' || whereOf(f) === S.where)
function visible() {
    const ws = words(S.q)
    return source().filter(f => f.summary !== null && (!S.kind || f.summary && f.summary.kinds.includes(S.kind))
        && ws.every(w => (f.path + ' ' + (f.owner || '') + ' ' + (f.summary ? f.summary.entry : '') + ' ' + (f.names || []).join(' ')).toLowerCase().includes(w)))
        .sort((a, b) => S.rank.get(a.path) - S.rank.get(b.path))
}
/* the order of the list: when it is read, when the sort is changed, and when what is in the folders has been read */
function resort() {
    const by = {
        new: (a, b) => dateOf(b).localeCompare(dateOf(a)),
        old: (a, b) => dateOf(a).localeCompare(dateOf(b)),
        name: (a, b) => titleOf(a).localeCompare(titleOf(b), undefined, {numeric: true}),
        size: (a, b) => (b.summary ? b.summary.size : 0) - (a.summary ? a.summary.size : 0),
    }
    S.rank = new Map((S.folders || []).concat(S.assets).sort(by[S.sort] || by.new).map((f, i) => [f.path, i]))
}
const kindIcon = f => icon(f.summary ? KINDS[f.summary.entry_kind][1] : 'folder')
/* pictures that did not load (not an image, deleted meanwhile): the kind's icon shows in their place */
const broken = new Set()
const thumb = f => f.summary && f.summary.thumb && !broken.has(new URL(urlOf(f, f.summary.thumb), location.href).href) ? '<img loading="lazy" decoding="async" alt="" src="' + esc(urlOf(f, f.summary.thumb)) + '">' : ''
const count = s => s.files + (s.more ? '+' : '') + (s.files === 1 ? ' file' : ' files')
const sub = f => f.summary ? count(f.summary) + ' · ' + bytes(f.summary.size) : f.summary === false ? 'could not be read' : 'reading…'
const card = f => '<div class="fcard' + (S.open === f.path ? ' on' : '') + '" data-open="' + esc(f.path) + '" role="button" tabindex="0" title="' + esc(f.path) + '">'
    + '<div class="img">' + kindIcon(f) + thumb(f) + (S.where === 'all' ? '<span class="pill where">' + ONE[whereOf(f)] + '</span>' : '')
    + (f.summary ? '<a class="btn go" href="' + esc(openUrl(f)) + '" target="_blank" rel="noopener noreferrer" title="Open in a new tab" aria-label="Open in a new tab">' + icon('open') + '</a>' : '') + '</div>'
    + '<div><div class="t">' + esc(titleOf(f)) + '</div><div class="s">' + esc(sub(f)) + '</div>'
    + '<div class="s">' + esc(short(dateOf(f)) + (f.owner ? ' · @' + f.owner : '')) + '</div></div></div>'
const row = f => '<tr class="' + (S.open === f.path ? 'on' : '') + '" data-open="' + esc(f.path) + '" tabindex="0"><td><div class="name"><span class="ft">' + (thumb(f) || kindIcon(f)) + '</span>'
    + '<div><div class="t">' + esc(titleOf(f)) + '</div><div class="s">' + esc(f.path) + '</div></div></div></td>'
    + '<td class="hide-sm hide-panel">' + esc(f.summary ? f.summary.kinds.map(k => KINDS[k][0]).join(', ') : '') + '</td>'
    + '<td class="hide-sm hide-panel">' + esc(f.owner ? '@' + f.owner : '') + '</td><td class="hide-sm">' + esc(sub(f)) + '</td><td>' + esc(short(dateOf(f))) + '</td></tr>'

const seg = (name, options) => '<span class="seg">' + options.map(([v, label]) => '<button data-' + name + '="' + v + '">' + label + '</button>').join('') + '</span>'
function render() {
    // the controls are made once: a redraw while the folders are read would close an open menu and lose a click or the focus
    if (!el('list')) {
        el('main').innerHTML = '<div class="toolbar"><h1>Files</h1><span class="grow"></span>'
            + '<input data-q type="search" placeholder="Search names and owners" autocomplete="off" class="w200" value="' + esc(S.q) + '">'
            + '<span class="sel"><select data-sort aria-label="Sort"><option value="new">Newest</option><option value="old">Oldest</option><option value="name">Name</option><option value="size">Size</option></select></span>'
            + seg('view', [['grid', 'Gallery'], ['list', 'List']]) + '<button class="icon" data-reload title="Read the list again" aria-label="Reload">' + icon('refresh') + '</button></div>'
            + '<div class="toolbar tabs">' + seg('where', Object.entries(WHERE))
            + '<span class="sel"><select data-kind aria-label="Kind"><option value="">Every kind</option>' + Object.entries(KINDS).map(([k, [label]]) => '<option value="' + k + '">' + label + '</option>').join('') + '</select></span>'
            + '<span class="grow"></span><span class="status" id="fstatus" role="status"></span></div><div class="scroll" id="list"></div>'
    }
    for (const b of el('main').querySelectorAll('[data-view],[data-where]')) {
        const on = 'view' in b.dataset ? b.dataset.view === S.view : b.dataset.where === S.where
        b.classList.toggle('on', on); b.setAttribute('aria-pressed', on)
    }
    const all = source(), unread = all.filter(f => f.summary === undefined).length
    el('fstatus').textContent = unread ? 'reading what is in them: ' + (all.length - unread) + ' / ' + all.length : ''
    let h
    if (S.err) h = '<div class="empty"><span class="err">' + esc(S.err === 'the list of files is for staff' ? 'The list of files is for threepipe staff.' : 'Could not read the files: ' + S.err) + '</span></div>'
    else if (!S.folders || S.where === 'a' && S.assetsBusy && !S.assets.length) h = '<div class="empty"><span>Reading the list…</span></div>'
    else {
        const list = visible(), some = list.slice(0, S.rows)
        h = !list.length ? '<div class="empty"><span class="big">' + icon('search') + '</span><b>Nothing found</b><span>' + (unread && S.kind ? 'Still reading what is in the folders.' : 'No upload fits the search and the filters.') + '</span></div>'
            : '<p class="intro">' + list.length + (list.length === 1 ? ' upload' : ' uploads') + (S.where === 'a' && S.assetsNext !== null ? ' of the ones read so far' : '') + '</p>'
                + (S.view === 'grid' ? '<div class="cards">' + some.map(card).join('') + '</div>'
                    : '<table class="list"><colgroup><col><col class="w160 hide-sm hide-panel"><col class="w110 hide-sm hide-panel"><col class="w130 hide-sm"><col class="w130"></colgroup><thead><tr><th>Name</th><th class="hide-sm hide-panel">Kinds</th><th class="hide-sm hide-panel">Owner</th><th class="hide-sm">Files</th><th>Updated</th></tr></thead><tbody>' + some.map(row).join('') + '</tbody></table>')
                + (list.length > S.rows ? '<div class="more"><button data-more>Show ' + Math.min(ROWS, list.length - S.rows) + ' more of ' + (list.length - S.rows) + '</button></div>' : '')
        if (S.where === 'a' && S.assetsNext !== null) h += '<div class="more"><button data-more-assets' + (S.assetsBusy ? ' disabled' : '') + '>' + (S.assetsBusy ? 'Reading…' : 'Read more assets') + '</button></div>'
    }
    put(el('list'), h)
}
/* the new HTML, only where it changed: the pictures already there stay (a redraw while the folders are read would load
   and flash them again), and the focused card keeps its focus */
function put(target, h) {
    const next = document.createElement('div')
    next.innerHTML = h
    const old = new Map([...target.querySelectorAll('[data-open]')].map(x => [x.getAttribute('data-open'), x]))
    const focused = document.activeElement && document.activeElement.closest && document.activeElement.closest('#list [data-open]')
    for (const x of next.querySelectorAll('[data-open]')) {
        const o = old.get(x.getAttribute('data-open'))
        if (o && o.tagName === x.tagName && o.outerHTML === x.outerHTML) x.replaceWith(o)
    }
    const top = target.scrollTop
    target.replaceChildren(...next.childNodes)
    target.scrollTop = top
    if (focused && !focused.contains(document.activeElement)) {
        const again = [...target.querySelectorAll('[data-open]')].find(x => x.getAttribute('data-open') === focused.getAttribute('data-open'))
        if (again) again.focus({preventScroll: true})
    }
}

/* ---------- one folder, in the panel ---------- */
const find = p => (S.folders || []).concat(S.assets, S.linked).find(f => f.path === p)
const kv = (k, v) => v ? '<div class="kv"><b>' + esc(k) + '</b><span>' + esc(v) + '</span></div>' : ''
/* who made an upload (src/uploads.ts madeBy): the agent, the access link's name, the session (a link when it is one) */
const madeBy = b => {
    const s = b.session ? (/^https:\/\//.test(b.session) ? '<a href="' + esc(b.session) + '" target="_blank" rel="noopener noreferrer">' + esc(b.session) + '</a>' : esc(b.session)) : ''
    const v = [b.agent, b.link_name && 'link: ' + b.link_name].filter(Boolean).map(esc).concat(s ? [s] : []).join(' · ')
    return v ? '<div class="kv"><b>Made by</b><span>' + v + '</span></div>' : ''
}
/** Whether a URL is on this page's own origin (the files host is another one, but locally it is /_files here) */
const sameOrigin = url => { try { return new URL(url, location.href).origin === location.origin } catch (e) { return true } }
function stage(f) {
    const s = f.summary, url = openUrl(f)
    // its own origin for its scripts and storage (the files host), except a page on this page's origin (locally, /_files):
    // that one gets none, so it can't reach this page or its session
    if (S.live) return '<div class="stage"><iframe sandbox="allow-scripts allow-forms allow-popups allow-modals allow-downloads allow-pointer-lock' + (sameOrigin(url) ? '' : ' allow-same-origin') + '" allow="fullscreen" title="' + esc(titleOf(f)) + '" src="' + esc(url) + '"></iframe></div>'
    if (s.entry_kind === 'video') return '<div class="stage"><video controls preload="metadata" src="' + esc(url) + '"></video></div>'
    const button = s.entry_kind === 'page' ? '<button data-live>' + icon('play') + 'Run it here</button>' : ''
    return s.thumb ? '<div class="stage"><img alt="" src="' + esc(urlOf(f, s.thumb)) + '"></div>' + button : button
}
function drawPanel() {
    const f = S.open && find(S.open)
    if (!f) { el('panel').innerHTML = ''; return }
    const s = f.summary
    let h = '<div class="ph"><h2>' + esc(titleOf(f)) + '<span class="sub">' + esc(f.path) + '</span></h2><button class="icon" data-close title="Close" aria-label="Close">' + icon('x') + '</button></div>'
    if (s === undefined) h += '<div class="sec"><div class="sb pad muted">Reading the folder…</div></div>'
    else if (!s) h += '<div class="sec"><div class="sb pad muted">' + (s === null ? 'There are no files here: they were deleted, or never uploaded.' : 'The folder could not be read: reload the list to try again.') + '</div></div>'
    else {
        const url = openUrl(f)
        h += '<div class="sec"><div class="sb pad">' + stage(f) + '<div class="acts-row"><a class="btn primary" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + icon('open') + 'Open</a>'
            + (EDITOR_FILES.test(s.entry) ? '<a class="btn" href="' + esc(EDITOR + encodeURIComponent(new URL(url, location.href).href)) + '" target="_blank" rel="noopener noreferrer">' + icon('cube') + 'Open in the editor</a>' : '')
            + '<button data-copy="' + esc(new URL(url, location.href).href) + '">' + icon('copy') + 'Copy link</button></div>'
            + kv('Opens', s.entry) + kv('Files', count(s) + ', ' + bytes(s.size)) + kv('Updated', stamp(s.updated)) + kv('First upload', stamp(f.created)) + kv('Owner', f.owner && '@' + f.owner) + (s.by || []).map(madeBy).join('')
            + (f.path === 's/report' ? '<div class="note">The write-ups in it, with a search of their text: <a href="/findings">Findings</a>.</div>' : '') + '</div></div><div id="pfiles"></div>'
    }
    el('panel').innerHTML = h
    drawFiles()
}
/* the files alone: the part above them stays, so a page or a video that runs there goes on */
function drawFiles() {
    const box = el('pfiles')
    if (!box) return
    const shut = new Set([...box.querySelectorAll('details:not([open])')].map(x => x.dataset.sec))
    box.innerHTML = fileRows(shut)
}
function fileRows(shut) {
    // a failed read keeps what is listed, with the button to try again
    const err = S.filesErr ? '<div class="sec"><div class="sb pad"><span class="err">Could not read ' + (S.files ? 'more of ' : '') + 'the files: ' + esc(S.filesErr) + '</span></div></div>' : ''
    const more = label => '<div class="more"><button data-more-files>' + label + '</button></div>'
    if (!S.files && err) return err + more('Try again')
    if (!S.files) return '<div class="sec"><div class="sb pad muted">Reading the files…</div></div>'
    const isShot = x => SHOWN_IMAGES.test(x.path) && x.size <= PANEL_IMAGE_BYTES
    const shot = x => '<a href="' + esc(x.url) + '" target="_blank" rel="noopener noreferrer" title="' + esc(x.path) + '"><img loading="lazy" decoding="async" alt="' + esc(x.path) + '" src="' + esc(x.url) + '"></a>'
    const line = x => '<div class="frow">' + icon((KINDS[x.kind] || KINDS.other)[1]) + '<a href="' + esc(x.url) + '" target="_blank" rel="noopener noreferrer" title="' + esc(x.path) + '">' + esc(x.path) + '</a>' + (x.by && x.by.note ? '<span class="n note" title="' + esc(x.by.note) + '">' + esc(x.by.note) + '</span>' : '') + '<span class="n">' + esc(bytes(x.size)) + '</span></div>'
    /* a section shows PANEL_ROWS of its files, and as many more with each click */
    const sec = (id, title, list, body) => {
        const shown = S.shown[id] || PANEL_ROWS, left = list.length - shown
        return list.length ? '<details class="sec" data-sec="' + id + '"' + (shut.has(id) ? '' : ' open') + '><summary>' + title + ' <span class="n">' + list.length + '</span></summary><div class="sb">' + body(list.slice(0, shown))
            + (left > 0 ? '<button data-more-rows="' + id + '">Show ' + Math.min(PANEL_ROWS, left) + ' more of ' + left + '</button>' : '') + '</div></details>' : ''
    }
    return sec('shots', 'Images', S.files.filter(isShot), l => '<div class="shots">' + l.map(shot).join('') + '</div>')
        + sec('files', 'Files', S.files.filter(x => !isShot(x)), l => l.map(line).join(''))
        + err + (S.filesNext || err ? more(err ? 'Try again' : 'Read more files') : '')
}
let opening = 0
async function loadFiles(path, cursor) {
    const o = opening // the answer to an earlier opening of a folder is not for this one, the same folder or not
    let j, err = ''
    try { j = await api('/list/' + enc(path) + (cursor ? '?cursor=' + encodeURIComponent(cursor) : '')) } catch (e) {
        if (e.message === 'signed out') return
        err = String(e.message || e)
    }
    if (o !== opening) return
    if (j) { S.files = (cursor ? S.files : []).concat(j.files); S.filesNext = j.next }
    S.filesErr = err
    drawFiles()
}
function openFromHash() {
    opening++
    let p = ''
    try { p = pathOf(decodeURIComponent(location.hash.slice(1))) } catch (e) { /* a malformed %-escape: nothing open */ }
    if (p && !find(p)) { if (S.folders) S.linked.push({path: p, summary: undefined}); else p = '' }
    if (p !== S.open) Object.assign(S, {open: p, files: null, filesNext: null, filesErr: '', live: false, shown: {}})
    drawPanel(); render()
    const f = p && find(p)
    if (f) loadFiles(p)
    if (f && S.linked.includes(f) && f.summary === undefined)
        api('/summary/' + enc(p)).then(j => { f.summary = j.summary }, () => { f.summary = false }).then(() => { if (S.open === p) drawPanel() })
}

/* ---------- events: by data attributes, never a file name in a handler ---------- */
let qTimer = 0
const reset = o => { Object.assign(S, {rows: ROWS}, o); render() }
document.addEventListener('click', e => {
    if (e.target.closest('dialog') || e.target.closest('a[href]')) return
    const t = e.target.closest('[data-open],[data-close],[data-reload],[data-more],[data-more-assets],[data-more-files],[data-more-rows],[data-copy],[data-live],[data-where],[data-view]')
    if (!t) return
    const d = t.dataset
    if ('open' in d) location.hash = '#' + encodeURIComponent(d.open)
    else if ('close' in d) { history.replaceState(null, '', location.pathname); openFromHash() }
    else if ('reload' in d) load()
    else if ('more' in d) { S.rows += ROWS; render() }
    else if ('moreAssets' in d) loadAssets()
    else if ('moreFiles' in d) { t.disabled = true; loadFiles(S.open, S.filesNext) }
    else if ('moreRows' in d) { S.shown[d.moreRows] = (S.shown[d.moreRows] || PANEL_ROWS) + PANEL_ROWS; drawFiles() }
    else if ('live' in d) { S.live = true; drawPanel() }
    else if ('view' in d) reset({view: d.view === 'list' ? 'list' : 'grid'})
    else if ('where' in d) { reset({where: WHERE[d.where] ? d.where : 'all'}); if (S.where === 'a' && !S.assets.length) loadAssets() }
    else if ('copy' in d) navigator.clipboard.writeText(d.copy).then(() => UI.toast('Link copied'), () => UI.toast('Could not copy the link', true))
})
document.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[data-open]')) { e.preventDefault(); location.hash = '#' + encodeURIComponent(e.target.dataset.open) }
})
document.addEventListener('input', e => {
    if (!e.target.matches('[data-q]')) return
    clearTimeout(qTimer)
    qTimer = setTimeout(() => reset({q: String(e.target.value || '').slice(0, 200)}), 150)
})
document.addEventListener('change', e => {
    if (e.target.matches('[data-sort]')) { S.sort = e.target.value; resort(); reset({}) }
    else if (e.target.matches('[data-kind]')) reset({kind: KINDS[e.target.value] ? e.target.value : ''})
})
// `error` does not bubble: caught on the way down
document.addEventListener('error', e => {
    if (!e.target.matches || !e.target.matches('#list img')) return
    broken.add(e.target.src); render()
}, true)
window.addEventListener('hashchange', openFromHash)
window.addEventListener('DOMContentLoaded', load)
