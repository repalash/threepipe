// The findings page: the bug write-ups, plans and notes uploaded under s/report/ (src/findings.ts), for staff, with
// the session cookie. The URL hash is the open file's path.
/* The list is read once from /api/v1/findings; then the text of each text file is read in the background
   (/api/v1/findings/text/<path>; the browser keeps it and revalidates it by its ETag), so the search covers the
   file names, the titles and the whole text, in the page.
   THE FILES ARE WRITTEN BY AGENTS AND PEOPLE, and can quote user reports: every name and every line goes through
   esc() on render, the text is shown as text (never as HTML), and the page binds events by data attributes. */
'use strict'
const F_CONCURRENCY = 6
const F_ROWS = 300
const F_SNIPPET = 90
const S = {files: null, err: '', texts: new Map(), errors: new Map(), loaded: 0, loading: 0, failed: 0, q: '', sort: 'new', rows: F_ROWS, open: '', deleted: false}

const {el, esc, icon, stamp} = UI
const api = (path, init) => UI.api(path, init, () => signOut(''))

/* a path as the API gives it (no '..', no empty part), else '' */
const pathOf = s => { s = String(s || ''); return s && !s.split('/').some(p => !p || p === '.' || p === '..') ? s : '' }
const textUrl = p => '/api/v1/findings/text/' + p.split('/').map(encodeURIComponent).join('/')

/* ---------- what a file says about itself: its title (the first '# ' line) and its status ('**Status:** open, …') ---------- */
function info(f) {
    const t = S.texts.get(f.path)
    if (!t || t.info) return t ? t.info : {title: '', status: ''}
    const lines = t.text.split(/\r?\n/)
    const h = lines.find(l => /^#\s+\S/.test(l))
    const st = lines.find(l => /^\**status:?\**:?\s*/i.test(l.trim()))
    t.info = {
        title: h ? h.replace(/^#\s+/, '').trim().slice(0, 200) : '',
        // the first words: '**Status:** open, found …' → 'open'; '**done** / …' → 'done'; 'Open — design …' → 'Open'
        status: st ? (st.trim().replace(/^\**status:?\**:?\s*/i, '').replace(/[*_`]/g, '').split(/[,.;(/]|\s[—–-]\s/)[0] || '').trim().slice(0, 40) : '',
    }
    return t.info
}
/* the name without its folder and extension, words for dashes: 'too-many-shadow-lights-2026-11-27.md' → 'too many shadow lights 2026-11-27' */
const nameOf = p => p.split('/').pop().replace(/\.[a-z0-9]+$/i, '').replace(/-(?!\d)/g, ' ').replace(/(\D)-/g, '$1 ')
const folderOf = p => p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : ''
const statusCls = s => /^(open|new|confirmed)/i.test(s) ? 'c-new' : /^(fixed|done|closed|resolved)/i.test(s) ? 'c-closed' : /^(in progress|working|later)/i.test(s) ? 'c-in_progress' : ''

/* ---------- search: every word of the query, anywhere in the path, the title or the text ---------- */
const words = q => q.toLowerCase().split(/\s+/).filter(Boolean)
function matches(f, ws) {
    if (!ws.length) return true
    const t = S.texts.get(f.path)
    const hay = (f.path + '\n' + (t ? t.lower : '')).toLowerCase()
    return ws.every(w => hay.includes(w))
}
/* `s` with every word in <mark>, each piece escaped */
function marked(s, ws) {
    if (!ws.length) return esc(s)
    const re = new RegExp('(' + ws.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'gi')
    return String(s).split(re).map((part, i) => i % 2 ? '<mark>' + esc(part) + '</mark>' : esc(part)).join('')
}
/* the line around the first word found in the text */
function snippet(f, ws) {
    const t = S.texts.get(f.path)
    if (!t || !ws.length) return ''
    let at = -1
    for (const w of ws) { const i = t.lower.indexOf(w); if (i >= 0 && (at < 0 || i < at)) at = i }
    if (at < 0) return ''
    const from = Math.max(0, at - F_SNIPPET), to = Math.min(t.text.length, at + F_SNIPPET)
    return (from ? '…' : '') + t.text.slice(from, to).replace(/\s+/g, ' ') + (to < t.text.length ? '…' : '')
}

/* ---------- sign-in, the list, the texts ---------- */
function show(id) { for (const x of ['login', 'app']) el(x).hidden = x !== id }
function signOut(msg) {
    show('login')
    UI.login(el('login'), {title: 'Sign in to see findings', text: 'The bug write-ups, plans and notes under s/report/. For threepipe staff.', redirect: '/findings', message: msg})
}
let loadGen = 0
async function load() {
    // a later load (Reload, Show deleted) supersedes this one: its list is the one kept, this one's answer is dropped
    const gen = ++loadGen
    S.files = null; S.err = ''
    render()
    let files, err
    try {
        const j = await api('/api/v1/findings' + (S.deleted ? '?deleted=1' : ''))
        files = Array.isArray(j.files) ? j.files.filter(f => pathOf(f.path)) : []
    } catch (e) {
        if (String(e.message) === 'signed out') return
        err = String(e.message || e)
    }
    if (gen !== loadGen) return
    if (err === undefined) S.files = files; else S.err = err
    show('app'); UI.side('findings', '', false)
    render(); openFromHash()
    readTexts()
}
/* the text of every text file, F_CONCURRENCY at a time; the list and the open file draw again as they come. A file read
 * before is read again when its etag in the list changed (overwritten at the same path) */
let textsGen = 0
async function readTexts() {
    // a later reload supersedes this one: its reads (of newer versions, maybe) are the ones kept; this one's stop
    const gen = ++textsGen
    const todo = (S.files || []).filter(f => f.text && S.texts.get(f.path)?.etag !== f.etag)
    S.loading = todo.length; S.loaded = 0; S.failed = 0
    let i = 0, last = 0
    const one = async f => {
        let text, error
        try { text = await (await api(textUrl(f.path), {cache: 'no-cache'})).text() } catch (e) { error = String(e.message || e) }
        if (gen !== textsGen) return
        if (error === undefined) { S.texts.set(f.path, {text, lower: text.toLowerCase(), info: null, etag: f.etag}); S.errors.delete(f.path) }
        // the panel says why (a file over the size limit, ...); a text read before is of an older version (only files whose
        // etag changed are read again): dropped, so its title, status and search don't stand for the new one
        else { S.failed++; S.errors.set(f.path, error); S.texts.delete(f.path) }
        S.loaded++
        if (S.loaded === S.loading || Date.now() - last > 250) { last = Date.now(); render(); if (S.open === f.path) drawFile() }
    }
    await Promise.all(Array.from({length: Math.min(F_CONCURRENCY, todo.length)}, async() => { while (i < todo.length && gen === textsGen) await one(todo[i++]) }))
    if (gen !== textsGen) return
    render(); if (S.open) drawFile()
}

/* ---------- render ---------- */
/* how many words of the search are in the title or the path: those files first */
function nameHits(f, ws) {
    const hay = (info(f).title + '\n' + f.path).toLowerCase()
    return ws.reduce((n, w) => n + (hay.includes(w) ? 1 : 0), 0)
}
function sorted(list, ws) {
    const by = {
        new: (a, b) => b.uploaded.localeCompare(a.uploaded),
        old: (a, b) => a.uploaded.localeCompare(b.uploaded),
        name: (a, b) => a.path.localeCompare(b.path),
        size: (a, b) => b.size - a.size,
    }
    const order = by[S.sort] || by.new
    if (!ws.length) return list.slice().sort(order)
    const hits = new Map(list.map(f => [f, nameHits(f, ws)]))
    return list.slice().sort((a, b) => hits.get(b) - hits.get(a) || order(a, b))
}
function row(f, ws) {
    const inf = info(f), title = inf.title || nameOf(f.path), sn = snippet(f, ws), folder = folderOf(f.path)
    return '<tr class="' + (f.deleted ? 'gone ' : '') + (S.open === f.path ? 'on' : '') + '" data-open="' + esc(f.path) + '" data-finding-row>'
        + '<td><div class="name"><span class="ft">' + icon('file') + '</span><div><div class="t">' + marked(title, ws) + '</div>'
        + '<div class="s">' + marked(f.path, ws) + ' · ' + esc(stamp(f.uploaded)) + (f.deleted ? ' · deleted: ' + esc(f.deleted) : '') + '</div>'
        + (sn ? '<div class="s">' + marked(sn, ws) + '</div>' : '') + '</div></div></td>'
        + '<td class="hide-sm">' + (folder ? '<span class="pill">' + esc(folder) + '</span>' : '') + '</td>'
        + '<td>' + (inf.status ? '<span class="pill ' + statusCls(inf.status) + '">' + esc(inf.status) + '</span>' : '') + '</td>'
        + '<td class="hide-sm hide-panel">' + esc(UI.bytes(f.size)) + '</td></tr>'
}
function render() {
    if (!el('main')) return
    if (!el('list')) {
        el('main').innerHTML = '<div class="toolbar"><h1>Findings</h1><span class="grow"></span>'
            + '<input data-q type="search" placeholder="Search names, titles and text" autocomplete="off" class="w200" value="' + esc(S.q) + '">'
            + '<span class="sel"><select data-sort><option value="new">Newest</option><option value="old">Oldest</option><option value="name">Name</option><option value="size">Size</option></select></span>'
            + '<button class="icon" data-reload title="Read the list again" aria-label="Reload">' + icon('refresh') + '</button></div>'
            + '<div class="toolbar" id="fstate"></div><div class="scroll" id="list"></div>'
    }
    const ws = words(S.q)
    el('fstate').innerHTML = '<span class="muted">' + (S.files ? S.files.length + ' files' : '') + (S.loading && S.loaded < S.loading ? ' · reading the text ' + S.loaded + ' / ' + S.loading + ' (the search covers what is read)' : '')
        + (S.failed ? ' · ' + S.failed + ' could not be read' : '') + '</span><span class="grow"></span>'
        + '<label class="check"><input type="checkbox" data-deleted' + (S.deleted ? ' checked' : '') + '>Show deleted</label>'
    let h
    if (S.err) h = '<div class="empty"><span class="err">' + esc(S.err === 'findings are for staff' ? 'Findings are for threepipe staff.' : 'Could not read the findings: ' + S.err) + '</span></div>'
    else if (!S.files) h = '<div class="empty"><span>Reading the list…</span></div>'
    else {
        const list = sorted(S.files.filter(f => matches(f, ws)), ws)
        h = list.length
            ? '<table class="list"><colgroup><col><col class="w160 hide-sm"><col class="w110"><col class="w90 hide-sm hide-panel"></colgroup><thead><tr><th>Finding</th><th class="hide-sm">Folder</th><th>Status</th><th class="hide-sm hide-panel">Size</th></tr></thead><tbody>'
                + list.slice(0, S.rows).map(f => row(f, ws)).join('') + '</tbody></table>'
                + (list.length > S.rows ? '<div class="more"><button data-more>Show ' + Math.min(F_ROWS, list.length - S.rows) + ' more of ' + (list.length - S.rows) + '</button></div>' : '')
            : '<div class="empty"><span class="big">' + icon('search') + '</span><b>Nothing found</b><span>' + (ws.length ? 'No file has every word of the search.' : 'Upload a write-up to s/report/<name>.md and it shows up here.') + '</span></div>'
    }
    el('list').innerHTML = h + '<p class="intro">Files under s/report/ on the files host: public to anyone with the link. Their text is written by agents and people.</p>'
    if (el('panel').innerHTML) markRow()
}
function markRow() { for (const tr of document.querySelectorAll('[data-finding-row]')) tr.classList.toggle('on', tr.getAttribute('data-open') === S.open) }

/* ---------- one file, in the panel ---------- */
const kv = (k, v) => v === undefined || v === null || v === '' ? '' : '<div class="kv w"><b>' + esc(k) + '</b><span>' + esc(v) + '</span></div>'
function drawFile() {
    const f = S.files && S.files.find(x => x.path === S.open)
    if (!f) { el('panel').innerHTML = ''; markRow(); return }
    const inf = info(f), t = S.texts.get(f.path), ws = words(S.q)
    let h = '<div class="ph"><h2>' + esc(inf.title || nameOf(f.path)) + '<span class="sub">' + esc(f.path) + '</span></h2><button class="icon" data-close title="Close" aria-label="Close">' + icon('x') + '</button></div>'
    h += '<div class="sec"><div class="sb pad"><div class="acts-row">'
        + (f.deleted ? '' : '<a class="btn" href="' + esc(f.url) + '" target="_blank" rel="noopener noreferrer">' + icon('open') + 'Open</a><button data-copy="' + esc(f.url) + '">' + icon('copy') + 'Copy link</button>')
        + '</div>' + kv('Status', inf.status) + kv('Uploaded', stamp(f.uploaded)) + kv('Size', UI.bytes(f.size)) + kv('Deleted', f.deleted ? f.deleted + ' · ' + stamp(f.deleted_at) : '') + '</div></div>'
    if (f.deleted) h += '<div class="sec"><div class="sb pad muted">The file was deleted; its URL answers 410.</div></div>'
    else if (!f.text) h += '<div class="sec"><div class="sb pad muted">Not a text file: open it.</div></div>'
    else if (!t && S.errors.has(f.path)) h += '<div class="sec"><div class="sb pad"><p class="err">Could not read the text: ' + esc(S.errors.get(f.path)) + '</p><span class="muted">Open the file to read it.</span></div></div>'
    else if (!t) h += '<div class="sec"><div class="sb pad muted">Reading the text…</div></div>'
    else h += '<div class="sec"><div class="sb"><pre class="doc">' + marked(t.text, ws) + '</pre></div></div>'
    el('panel').innerHTML = h
    markRow()
    const m = el('panel').querySelector('mark'); if (m) m.scrollIntoView({block: 'center'})
}
function openFromHash() {
    const p = pathOf(decodeURIComponent(location.hash.slice(1)))
    S.open = p && S.files && S.files.some(f => f.path === p) ? p : ''
    drawFile()
}

/* ---------- events: by data attributes, never a file name in a handler ---------- */
let qTimer = 0
document.addEventListener('click', e => {
    const t = e.target.closest('[data-open],[data-close],[data-reload],[data-more],[data-copy]')
    if (!t || t.closest('dialog')) return
    if (t.hasAttribute('data-open')) location.hash = '#' + encodeURIComponent(t.getAttribute('data-open'))
    else if (t.hasAttribute('data-close')) { history.replaceState(null, '', location.pathname); S.open = ''; drawFile() }
    else if (t.hasAttribute('data-reload')) load()
    else if (t.hasAttribute('data-more')) { S.rows += F_ROWS; render() }
    else if (t.hasAttribute('data-copy')) navigator.clipboard.writeText(t.getAttribute('data-copy')).then(() => UI.toast('Link copied'), () => UI.toast('Could not copy the link', true))
})
document.addEventListener('input', e => {
    if (!e.target.matches('[data-q]')) return
    clearTimeout(qTimer)
    qTimer = setTimeout(() => { S.q = String(e.target.value || '').slice(0, 200); S.rows = F_ROWS; render(); if (S.open) drawFile() }, 150)
})
document.addEventListener('change', e => {
    const t = e.target
    if (t.matches('[data-sort]')) { S.sort = ['new', 'old', 'name', 'size'].includes(t.value) ? t.value : 'new'; render() }
    else if (t.matches('[data-deleted]')) { S.deleted = t.checked; load() }
})
window.addEventListener('hashchange', openFromHash)
window.addEventListener('DOMContentLoaded', load)
