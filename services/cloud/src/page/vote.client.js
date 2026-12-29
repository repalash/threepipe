/* The voting page of the catalog (/catalog/vote): two sets or two assets of a kind, a press on the better one, and the next two (src/votes.ts).
   What they are and who made them shows only after the vote. Every API string goes through esc(). */
/* global UI */
'use strict'
const {el, esc, toast, dialog} = UI
const KINDS = [['model', 'Models'], ['material', 'Materials'], ['environment', 'Environments'], ['texture', 'Textures'], ['image', 'Images']]
// each action by the arrows, by the left hand and by number; also on the buttons (vote.html, side())
const KEYS = {ArrowLeft: 'a', a: 'a', 1: 'a', ArrowRight: 'b', d: 'b', 2: 'b', ArrowDown: 'bad', s: 'bad', 3: 'bad', ' ': 'skip', ArrowUp: 'skip', w: 'skip', 4: 'skip', z: 'undo', Backspace: 'undo', f: 'zoom'}
const wanted = new URLSearchParams(location.search).get('kind')
let kind = KINDS.some(([k]) => k === wanted) ? wanted : 'model'
// voting for the better set, for the better asset, or guessing which one most people pick, for points
const MODES = {
    sets: {name: 'Sets', title: 'Which set looks better?', text: 'A few pictures of each. A vote here moves every asset of both sets, so start with these.'},
    vote: {name: 'One by one', title: 'Which one looks better?', text: 'Judge the look: shape, materials, detail. Your votes decide what the catalog shows first.'},
    guess: {name: 'Guess the favourite', title: 'Which one do most people pick?', text: 'Guess what others would choose. Each right guess in a row is worth one point more than the last.'},
}
const wantedMode = new URLSearchParams(location.search).get('mode')
let mode = MODES[wantedMode] ? wantedMode : 'sets', points = 0, streak = 0
// the pair shown; the next ones, asked for early so that they are there when the vote is given; those voted on, for undo
let shown = null, queue = [], past = [], busy = false, token = 0
const AHEAD = 3, PAST = 30

const big = u => u.replace('thumb-512.', 'thumb-1024.')
const loaded = (src, cors) => { const i = new Image(); if (cors) i.crossOrigin = 'anonymous'; i.src = src; i.alt = ''; return i.decode().then(() => i, () => undefined) }
/** The picture of an asset, cut to what it shows: at 1024 px, else at 512; undefined when there is none */
async function pictureOf(x, small) {
    const urls = small ? [x.thumb_url] : [...new Set([big(x.thumb_url), x.thumb_url])]
    for (const u of urls) { const i = await loaded(u, true); if (i) return cropped(i) }
    // a host that doesn't let a page read its pictures: shown whole
    const i = await loaded(x.thumb_url)
    return i && {node: i, fill: 1}
}
/**
 * A picture on a transparent ground cut to its content, as a building or a tree fills a tenth of its square; one with a
 * background stays whole. `fill`: how much of the square's side the content took.
 */
function cropped(i) {
    const w = i.naturalWidth, h = i.naturalHeight, scale = Math.min(1, 256 / Math.max(w, h)), sw = Math.max(1, Math.round(w * scale)), sh = Math.max(1, Math.round(h * scale))
    const c = document.createElement('canvas'); c.width = sw; c.height = sh
    const g = c.getContext('2d', {willReadFrequently: true}); g.drawImage(i, 0, 0, sw, sh)
    const {data} = g.getImageData(0, 0, sw, sh), alpha = (x, y) => data[(y * sw + x) * 4 + 3]
    if ([[0, 0], [sw - 1, 0], [0, sh - 1], [sw - 1, sh - 1]].some(([x, y]) => alpha(x, y) > 20)) return {node: i, fill: 1}
    let l = sw, t = sh, r = -1, b = -1
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) if (alpha(x, y) > 20) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y) }
    if (r < 0) return {node: i, fill: 1}
    const pad = Math.max(r - l, b - t) * 0.04 + 1, x0 = Math.max(0, l - pad) / sw * w, y0 = Math.max(0, t - pad) / sh * h, x1 = Math.min(sw, r + 1 + pad) / sw * w, y1 = Math.min(sh, b + 1 + pad) / sh * h
    const out = document.createElement('canvas'); out.width = Math.round(x1 - x0); out.height = Math.round(y1 - y0)
    out.getContext('2d').drawImage(i, x0, y0, x1 - x0, y1 - y0, 0, 0, out.width, out.height)
    return {node: out, fill: Math.max((r - l + 1) / sw, (b - t + 1) / sh)}
}
/** What to compare, its pictures loaded, so neither has the longer look; another one when a picture is missing */
async function getPair(k, m, tries = 5) {
    const r = await fetch('/api/v1/catalog/pair?kind=' + k + (m === 'sets' ? '&of=sets' : ''), {credentials: 'same-origin'})
    const j = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(j.message || 'HTTP ' + r.status)
    const cards = j.sets ? j.sets.map(x => x.cards) : j.pair.map(x => [x]), got = cards.map(() => [])
    const all = Promise.all(cards.flatMap((list, n) => list.map(async(x, at) => { const p = await pictureOf(x, !!j.sets); if (p) got[n].push({...x, ...p, at}) })))
    // a set is there with its six pictures, or with four of each when the rest take long
    const some = () => got.every(x => x.length >= 4)
    if (j.sets) await Promise.race([all, new Promise(done => { const timer = setInterval(() => { if (some()) { clearInterval(timer); done() } }, 1500); all.then(() => clearInterval(timer)) })])
    else await all
    const n = !j.sets ? 1 : got.every(x => x.length >= 6) ? 6 : 4
    if (got.some(x => x.length < n)) {
        if (tries > 1) return getPair(k, m, tries - 1)
        throw new Error('The pictures did not load')
    }
    j.sides = got.map(x => x.sort((a, b) => a.at - b.at).slice(0, n))
    return j
}
/** A set's name for people: `kit:kenney-city-kit` → Kenney city kit */
const setName = n => { const t = n.replace(/^(kit|source):/, '').replace(/-/g, ' '); return t ? t[0].toUpperCase() + t.slice(1) : n }
const side = (cards, id, video) => '<button type="button" class="pick' + (shown.sets ? ' set' + (cards.length < 6 ? ' four' : '') : '') + '" data-vote="' + id + '" aria-label="' + (id === 'a' ? 'The left one' : 'The right one') + '"><span class="see">'
    + cards.map(() => '<span class="pic"></span>').join('') + (video ? '<video muted loop playsinline autoplay src="' + esc(cards[0].video_url) + '"></video>' : '')
    + '</span><kbd>' + (id === 'a' ? '←' : '→') + '</kbd></button>'
/** Shows a pair. Turntables only when both have one: a moving asset would win over a still one */
function show(p) {
    shown = p; zoomed = false
    const videos = !p.sets && !matchMedia('(prefers-reduced-motion: reduce)').matches && p.sides.every(([x]) => x.video_url)
    el('pair').innerHTML = p.sides.map((cards, i) => side(cards, i ? 'b' : 'a', videos)).join('')
    const nodes = p.sides.flat().map(x => x.node)
    el('pair').querySelectorAll('.pic').forEach((x, i) => x.append(nodes[i]))
    // a turntable is framed as its still: larger by as much, less what a turn makes wider
    if (videos) el('pair').querySelectorAll('video').forEach((v, i) => { v.style.transform = 'scale(' + Math.max(1, 0.75 / p.sides[i][0].fill) + ')' })
    el('pair').classList.remove('wait')
    count(p.voted)
}
const count = n => { el('count').textContent = n ? n + (n === 1 ? ' vote' : ' votes') + ' today' : '' }
/* a closer look: the wheel over a picture, or F for both, then the pointer moves what is seen */
let zoomed = false
function zoom(pick, by, e) {
    const see = pick?.querySelector('.see'); if (!see) return
    const z = Math.max(1, Math.min(6, by)), box = pick.getBoundingClientRect()
    see.dataset.zoom = z
    if (e) see.style.transformOrigin = (e.clientX - box.left) / box.width * 100 + '% ' + (e.clientY - box.top) / box.height * 100 + '%'
    see.style.transform = z > 1 ? 'scale(' + z + ')' : ''
}
const zoomOf = pick => Number(pick.querySelector('.see')?.dataset.zoom || 1)
el('pair').addEventListener('wheel', e => { const p = e.target.closest('.pick'); if (p && !e.ctrlKey) { e.preventDefault(); zoom(p, zoomOf(p) * Math.exp(-e.deltaY / 300), e) } }, {passive: false})
el('pair').addEventListener('pointermove', e => { const p = e.target.closest('.pick'); if (p && zoomOf(p) > 1) zoom(p, zoomOf(p), e) })
const ask = () => { const p = getPair(kind, mode); p.catch(() => undefined); return p }
const fill = () => { while (queue.length < AHEAD) queue.push(ask()) }
function restart() { queue = []; past = []; load() }

async function load() {
    const t = ++token
    shown = null; el('pair').classList.add('wait')
    try {
        const p = await (queue.shift() || ask())
        if (t !== token) return
        show(p); fill()
    } catch (e) {
        if (t !== token) return
        queue = []
        el('pair').classList.remove('wait')
        el('pair').innerHTML = '<div class="empty"><b>' + esc(e.message) + '</b><br><button type="button" data-retry>Try again</button></div>'
    }
}
// one after the other: a vote changed with undo must arrive after the first one
let sending = Promise.resolve()
const send = (p, winner) => sending = sending.catch(() => undefined).then(async() => {
    const r = await fetch('/api/v1/catalog/votes', {method: 'POST', credentials: 'same-origin', headers: {'content-type': 'application/json'}, body: JSON.stringify({ticket: p.ticket, winner, guess: mode === 'guess'})})
    const j = await r.json().catch(() => ({}))
    // an hour-old pair is not an error to show: the next one comes
    if (!r.ok && r.status !== 410) throw new Error(j.message || 'HTTP ' + r.status)
    return r.ok ? j : {}
})
async function vote(winner) {
    if (!shown || busy) return
    const p = shown
    el('pair').querySelector('[data-vote="' + winner + '"]')?.classList.add('on')
    past.push(p); past.splice(0, past.length - PAST)
    const sent = send(p, winner)
    sent.then(j => { if (j.voted) { p.voted = j.voted; for (const x of queue) x.then(q => { q.voted = j.voted }, () => undefined); if (shown) { shown.voted = j.voted; count(j.voted) } } }, e => toast('That vote was not saved: ' + e.message, true))
    const link = x => '<a href="/catalog?a=' + esc(encodeURIComponent(x.key)) + '" target="_blank" rel="noopener">' + esc(x.label) + '</a>'
    const setLink = x => '<a href="/catalog?kind=' + kind + (x.name.startsWith('kit:') ? '&tag=' : '&source=') + esc(encodeURIComponent(x.name.replace(/^source:/, ''))) + '" target="_blank" rel="noopener">' + esc(setName(x.name)) + '</a>'
    el('last').innerHTML = 'Last: ' + (p.sets ? p.sets.map(setLink) : p.pair.map(link)).join(' and ')
    if (mode === 'guess' && (winner === 'a' || winner === 'b')) {
        busy = true
        try { await reveal(winner, (await sent).crowd) } catch (e) { /* told above */ } finally { busy = false }
    }
    // the next one is there already: the vote is saved behind it
    await load()
}
/** The pair before, to vote on again: a second vote replaces the first */
function undo() {
    if (busy || !past.length) return
    token++
    if (shown) queue.unshift(Promise.resolve(shown))
    show(past.pop())
}
function act(what) {
    if (what === 'undo') undo()
    else if (what === 'zoom') { zoomed = !zoomed; el('pair').querySelectorAll('.pick').forEach(p => zoom(p, zoomed ? 2.5 : 1)) } else vote(what)
}
/** How the crowd picks, on both, for a moment */
async function reveal(winner, crowd) {
    const note = (id, text) => { const x = el('pair').querySelector('[data-vote="' + id + '"]'); if (x) x.insertAdjacentHTML('beforeend', '<span class="crowd">' + esc(text) + '</span>') }
    if (crowd === undefined) { note(winner, 'One of the first to compare these: +1'); points++ } else {
        const right = crowd === 0.5 || (crowd > 0.5) === (winner === 'a')
        streak = right ? streak + 1 : 0
        points += streak
        note('a', Math.round(crowd * 100) + '%'); note('b', Math.round((1 - crowd) * 100) + '%')
        el('pair').querySelector('[data-vote="' + winner + '"]')?.classList.add(right ? 'right' : 'wrong')
    }
    drawPoints()
    await new Promise(r => setTimeout(r, 1100))
}
const drawPoints = () => { el('points').textContent = mode === 'guess' ? points + (points === 1 ? ' point' : ' points') + (streak > 1 ? ' · ' + streak + ' in a row' : '') : '' }
function drawMode() {
    el('title').textContent = MODES[mode].title; el('text').textContent = MODES[mode].text
    document.title = MODES[mode].title + ' · threepipe catalog'
    el('modes').innerHTML = Object.entries(MODES).map(([k, m]) => '<button type="button" data-mode="' + k + '" aria-pressed="' + (k === mode) + '">' + m.name + '</button>').join('') + '<span id="points"></span>'
    drawPoints()
    for (const x of document.querySelectorAll('[data-vote="skip"] span')) x.textContent = mode === 'sets' ? 'Skip' : "Can't compare"
}
/** The sets by their score, as of the last run */
async function showSets() {
    try {
        const r = await fetch('/api/v1/catalog/sets?kind=' + kind, {credentials: 'same-origin'}), j = await r.json()
        if (!r.ok) throw new Error(j.message)
        dialog({title: 'Sets, best first', ok: 'Close', body: '<div class="sets">' + j.sets.map((x, i) => '<div><b>' + (i + 1) + '</b><span>' + esc(setName(x.name)) + ' <small>' + x.assets.toLocaleString() + '</small></span><span>'
            + (x.votes ? (x.score > 0 ? '+' : '') + x.score.toFixed(2) + ' <small>' + x.votes + (x.votes === 1 ? ' vote' : ' votes') + '</small>' : '<small>no votes yet</small>') + '</span></div>').join('') + '</div>'
            + '<p>Ranked every night, and every three hours when there are new votes.</p>'})
    } catch (e) { toast(e.message, true) }
}
/** Ranks now, for staff */
async function rankNow(button) {
    button.disabled = true
    try {
        await sending.catch(() => undefined)
        const r = await fetch('/api/v1/catalog/score', {method: 'POST', credentials: 'same-origin', headers: {'content-type': 'application/json'}, body: '{}'}), j = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(j.message || 'HTTP ' + r.status)
        toast('Ranked: ' + j.ranked.toLocaleString() + ' of ' + j.assets.toLocaleString() + ' assets moved')
        queue = []; fill()
    } catch (e) { toast(e.message, true) } finally { button.disabled = false }
}
const writeUrl = () => history.replaceState(null, '', '/catalog/vote?kind=' + kind + (mode === 'sets' ? '' : '&mode=' + mode))
function drawKinds() {
    el('kinds').innerHTML = KINDS.map(([k, label]) => '<button type="button" data-kind="' + k + '" aria-pressed="' + (k === kind) + '">' + label + '</button>').join('')
}
document.addEventListener('click', e => {
    const t = e.target.closest('[data-vote],[data-kind],[data-mode],[data-act],[data-retry],[data-sign-in]')
    if (!t) return
    // a button left in focus would take the next space
    if (t.dataset.vote || t.dataset.act) t.blur()
    if (t.dataset.vote) vote(t.dataset.vote)
    else if (t.dataset.act === 'sets') showSets()
    else if (t.dataset.act === 'rank') rankNow(t)
    else if (t.dataset.act) act(t.dataset.act)
    else if (t.dataset.kind && t.dataset.kind !== kind) {
        kind = t.dataset.kind
        writeUrl(); drawKinds(); restart()
    } else if (t.dataset.mode && t.dataset.mode !== mode) {
        mode = t.dataset.mode; points = streak = 0
        writeUrl(); drawMode(); restart()
    } else if (t.hasAttribute('data-retry')) load()
    else if (t.hasAttribute('data-sign-in')) {
        e.preventDefault(); el('app').hidden = true; el('login').hidden = false
        UI.login(el('login'), {title: 'Sign in to threepipe cloud', text: 'Your votes count more when you are signed in.', redirect: location.pathname + location.search})
    }
})
document.addEventListener('keydown', e => {
    const what = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key]
    if (!what || e.repeat || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]') || el('app').hidden || e.target.closest('input, select, textarea')) return
    // a button reached with Tab keeps its own space
    if (e.key === ' ' && e.target.closest('button, a')) return
    e.preventDefault(); act(what)
})
// a turntable covers its still once it plays
el('pair').addEventListener('playing', e => e.target.closest('.pick')?.classList.add('playing'), true)

drawMode(); drawKinds()
UI.side('vote', '', false, true).then(() => { el('rank').hidden = !['staff', 'admin'].includes(UI.user()?.role) }, () => undefined)
load()
