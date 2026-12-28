/* The voting page of the catalog (/catalog/vote): two assets of a kind, a press on the better one, and the next two (src/votes.ts).
   What they are and who made them shows only after the vote. Every API string goes through esc(). */
/* global UI */
'use strict'
const {el, esc, toast} = UI
const KINDS = [['model', 'Models'], ['material', 'Materials'], ['environment', 'Environments'], ['texture', 'Textures'], ['image', 'Images']]
const KEYS = {ArrowLeft: 'a', ArrowRight: 'b', ArrowDown: 'bad', ' ': 'skip'}
const wanted = new URLSearchParams(location.search).get('kind')
let kind = KINDS.some(([k]) => k === wanted) ? wanted : 'model'
// voting for what you find better, or guessing which one most people pick, for points
const MODES = {
    vote: {name: 'Vote', title: 'Which one looks better?', text: 'Judge the look: shape, materials, detail. Your votes decide what the catalog shows first.'},
    guess: {name: 'Guess the favourite', title: 'Which one do most people pick?', text: 'Guess what others would choose. Each right guess in a row is worth one point more than the last.'},
}
let mode = new URLSearchParams(location.search).get('mode') === 'guess' ? 'guess' : 'vote', points = 0, streak = 0
// the pair shown, and the next one, asked for early so that it is there when the vote is given
let shown = null, next = null, busy = false, token = 0

/** The picture of an asset that loads: at 1024 px, else at 512; undefined when there is none */
async function pictureOf(x) {
    for (const src of new Set([big(x.thumb_url), x.thumb_url])) {
        const i = new Image()
        i.src = src
        if (await i.decode().then(() => true, () => false)) return src
    }
}
/** A pair whose two pictures are there, so neither has the longer look; another one when a picture is missing */
async function getPair(k, tries = 5) {
    const r = await fetch('/api/v1/catalog/pair?kind=' + k, {credentials: 'same-origin'})
    const j = await r.json().catch(() => ({}))
    if (r.status === 404 && /not open yet/.test(j.message)) throw new Error('Voting is not open to everyone yet: the threepipe team is trying it out.')
    if (!r.ok) throw new Error(j.message || 'HTTP ' + r.status)
    const pictures = await Promise.all(j.pair.map(pictureOf))
    if (pictures.includes(undefined)) {
        if (tries > 1) return getPair(k, tries - 1)
        throw new Error('The pictures did not load')
    }
    j.pair.forEach((x, n) => { x.picture = pictures[n] })
    return j
}
const big = u => u.replace('thumb-512.', 'thumb-1024.')
const side = (x, id) => '<button type="button" class="pick" data-vote="' + id + '" aria-label="' + (id === 'a' ? 'The left one' : 'The right one') + '">'
    + '<img src="' + esc(x.picture) + '" alt="">'
    + (x.video_url && !matchMedia('(prefers-reduced-motion: reduce)').matches ? '<video muted loop playsinline autoplay src="' + esc(x.video_url) + '"></video>' : '')
    + '<span class="key">' + (id === 'a' ? '←' : '→') + '</span></button>'
/** Shows a pair. Turntables only when both have one: a moving asset would win over a still one */
function show(p) {
    shown = p
    const videos = p.pair.every(x => x.video_url)
    el('pair').innerHTML = p.pair.map((x, i) => side(videos ? x : {...x, video_url: null}, i ? 'b' : 'a')).join('')
    el('pair').classList.remove('wait')
    count(p.voted)
}
const count = n => { el('count').textContent = n ? n + (n === 1 ? ' vote' : ' votes') + ' today' : 'Arrow keys work too: ← → for the better one, ↓ both bad, space to skip' }
const ask = k => { const p = getPair(k); p.catch(() => undefined); return p }

async function load() {
    const t = ++token
    shown = null; el('pair').classList.add('wait')
    try {
        const p = await (next || getPair(kind))
        if (t !== token) return
        next = null; show(p)
        next = ask(kind)
    } catch (e) {
        next = null
        if (t !== token) return
        el('pair').classList.remove('wait')
        el('pair').innerHTML = '<div class="empty"><b>' + esc(e.message) + '</b><br><button type="button" data-retry>Try again</button></div>'
    }
}
async function vote(winner) {
    if (!shown || busy) return
    busy = true
    const p = shown
    el('pair').querySelector('[data-vote="' + winner + '"]')?.classList.add('on')
    try {
        const r = await fetch('/api/v1/catalog/votes', {method: 'POST', credentials: 'same-origin', headers: {'content-type': 'application/json'}, body: JSON.stringify({ticket: p.ticket, winner, guess: mode === 'guess'})})
        const j = await r.json().catch(() => ({}))
        // an hour-old pair is not an error to show: the next one comes
        if (!r.ok && r.status !== 410) throw new Error(j.message || 'HTTP ' + r.status)
        const link = x => '<a href="/catalog?a=' + esc(encodeURIComponent(x.key)) + '" target="_blank" rel="noopener">' + esc(x.label) + '</a>'
        el('last').innerHTML = 'Last: ' + p.pair.map(link).join(' and ')
        if (mode === 'guess' && r.ok && (winner === 'a' || winner === 'b')) await reveal(winner, j.crowd)
        await load()
        if (r.ok) count(j.voted)
    } catch (e) {
        el('pair').querySelector('.on')?.classList.remove('on')
        toast(e.message, true)
    } finally { busy = false }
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
}
const writeUrl = () => history.replaceState(null, '', '/catalog/vote?kind=' + kind + (mode === 'guess' ? '&mode=guess' : ''))
function drawKinds() {
    el('kinds').innerHTML = KINDS.map(([k, label]) => '<button type="button" data-kind="' + k + '" aria-pressed="' + (k === kind) + '">' + label + '</button>').join('')
}
document.addEventListener('click', e => {
    const t = e.target.closest('[data-vote],[data-kind],[data-mode],[data-retry],[data-sign-in]')
    if (!t) return
    if (t.dataset.vote) vote(t.dataset.vote)
    else if (t.dataset.kind && t.dataset.kind !== kind) {
        kind = t.dataset.kind; next = null
        writeUrl(); drawKinds(); load()
    } else if (t.dataset.mode) {
        mode = t.dataset.mode; points = streak = 0
        writeUrl(); drawMode()
    } else if (t.hasAttribute('data-retry')) load()
    else if (t.hasAttribute('data-sign-in')) {
        e.preventDefault(); el('app').hidden = true; el('login').hidden = false
        UI.login(el('login'), {title: 'Sign in to threepipe cloud', text: 'Your votes count more when you are signed in.', redirect: location.pathname + location.search})
    }
})
document.addEventListener('keydown', e => {
    if (!KEYS[e.key] || e.repeat || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return
    // a focused button keeps its own space
    if (e.key === ' ' && e.target.closest('button, a, input, select, textarea')) return
    e.preventDefault(); vote(KEYS[e.key])
})
// a turntable covers its still once it plays
el('pair').addEventListener('playing', e => e.target.closest('.pick')?.classList.add('playing'), true)

drawMode(); drawKinds()
UI.side('vote', '', false, true)
load()
