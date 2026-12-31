/* Shared by the cloud pages (/ui.js, loaded before the page's own script; src/page.ts): escaping, sizes and dates, icons,
   the side bar, the sign-in card, dialogs instead of prompt/confirm, toasts, "Report a problem", and the light / dark switch. Every API string goes through
   esc(); events are bound by data attributes, never with an API string in a handler. Loaded in the head and not deferred, so the side
   bar (<cloud-nav>) is in the first paint: nothing here may need the body when it runs. */
'use strict'
// oxlint-disable-next-line no-unused-vars -- the global the other page scripts use
const UI = (() => {
    const THEME_KEY = 'tp-cloud-theme'
    const THEMES = ['auto', 'light', 'dark']
    const theme = () => { try { return THEMES.includes(localStorage.getItem(THEME_KEY)) ? localStorage.getItem(THEME_KEY) : 'auto' } catch (e) { return 'auto' } }
    const applyTheme = t => { if (t === 'auto') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', t) }
    let current = theme()
    applyTheme(current)

    const el = id => document.getElementById(id)
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]))
    /* binary units, like the quota (1 GB = 1024³ bytes, src/drive.ts) */
    const bytes = n => { n = Number(n) || 0; const k = 1024; return n < k ? n + ' B' : n < k ** 2 ? Math.round(n / k) + ' KB' : n < k ** 3 ? (n / k ** 2).toFixed(1) + ' MB' : +(n / k ** 3).toFixed(2) + ' GB' }
    /* a time from the API, ISO or SQLite's `YYYY-MM-DD HH:MM:SS` (UTC), as a Date; null when it is not one */
    const when = s => { s = String(s || ''); const t = Date.parse(/^\d{4}-\d\d-\d\d \d/.test(s) ? s.replace(' ', 'T') + 'Z' : s); return isNaN(t) ? null : new Date(t) }
    const stamp = s => { const d = when(s); return d ? d.toLocaleString() : '' }
    /* "Today 14:05", "Yesterday", "12 Oct", "12 Oct 2025": short dates for lists */
    function short(s) {
        const d = when(s); if (!d) return ''
        const now = new Date(), days = Math.round((new Date(now.toDateString()) - new Date(d.toDateString())) / 864e5)
        if (days === 0) return 'Today ' + d.toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})
        if (days === 1) return 'Yesterday'
        return d.toLocaleDateString([], d.getFullYear() === now.getFullYear() ? {day: 'numeric', month: 'short'} : {day: 'numeric', month: 'short', year: 'numeric'})
    }

    /* the page's recent errors, for "Report a problem": uncaught ones and the failures shown in toasts */
    const errors = []
    const logError = s => { errors.push(new Date().toISOString() + ' ' + String(s).slice(0, 500)); if (errors.length > 50) errors.shift() }
    window.addEventListener('error', e => logError('error: ' + (e.message || e.error)))
    window.addEventListener('unhandledrejection', e => logError('unhandled rejection: ' + (e.reason && e.reason.message || e.reason)))

    /* 16px line icons, drawn for this page */
    const ICONS = {
        cube: '<path d="M8 1.8 13.5 5v6L8 14.2 2.5 11V5z"/><path d="M2.5 5 8 8.2 13.5 5M8 8.2v6"/>',
        cloud: '<path d="M4.5 12.5a3 3 0 0 1-.4-6 4 4 0 0 1 7.7-.9 3 3 0 0 1 .7 6.9z"/>',
        inbox: '<path d="M2.5 3.5h11v7.5h-6l-3 2.5V11h-2z"/>',
        hash: '<path d="M6.5 2.5 5.5 13.5M10.5 2.5l-1 11M3 6h10.5M2.5 10H13"/>',
        folder: '<path d="M2 4.5c0-.8.7-1.5 1.5-1.5h3l1.5 1.5h4.5c.8 0 1.5.7 1.5 1.5v5.5c0 .8-.7 1.5-1.5 1.5h-9c-.8 0-1.5-.7-1.5-1.5z"/>',
        folderPlus: '<path d="M2 4.5c0-.8.7-1.5 1.5-1.5h3l1.5 1.5h4.5c.8 0 1.5.7 1.5 1.5v5.5c0 .8-.7 1.5-1.5 1.5h-9c-.8 0-1.5-.7-1.5-1.5z"/><path d="M8 7v4M6 9h4"/>',
        folderUp: '<path d="M2 4.5c0-.8.7-1.5 1.5-1.5h3l1.5 1.5h4.5c.8 0 1.5.7 1.5 1.5v5.5c0 .8-.7 1.5-1.5 1.5h-9c-.8 0-1.5-.7-1.5-1.5z"/><path d="M8 11.5V7M6 9l2-2 2 2"/>',
        file: '<path d="M4.5 2h4.5l3 3v8.5c0 .3-.2.5-.5.5h-7c-.3 0-.5-.2-.5-.5v-11c0-.3.2-.5.5-.5z"/><path d="M9 2v3h3"/>',
        upload: '<path d="M8 10.5V2.5M5 5.5l3-3 3 3M2.5 10v2.5c0 .6.4 1 1 1h9c.6 0 1-.4 1-1V10"/>',
        download: '<path d="M8 2.5v8M5 7.5l3 3 3-3M2.5 11v1.5c0 .6.4 1 1 1h9c.6 0 1-.4 1-1V11"/>',
        plus: '<path d="M8 3v10M3 8h10"/>',
        link: '<path d="M6.5 9.5l3-3M7 4.5l1-1a2.5 2.5 0 0 1 3.5 3.5l-1 1M9 11.5l-1 1A2.5 2.5 0 0 1 4.5 9l1-1"/>',
        // sharing, as each system draws it: Apple's box with an arrow, the three joined dots elsewhere
        share: /Mac|iPhone|iPad/.test(navigator.userAgent) ? '<path d="M8 9.5V1.8M5.2 4.4 8 1.6l2.8 2.8M5.5 6.5h-1c-.6 0-1 .4-1 1v5.6c0 .6.4 1 1 1h7c.6 0 1-.4 1-1V7.5c0-.6-.4-1-1-1h-1"/>'
            : '<circle cx="12" cy="3.5" r="1.75"/><circle cx="4" cy="8" r="1.75"/><circle cx="12" cy="12.5" r="1.75"/><path d="m5.6 7.1 4.8-2.7M5.6 8.9l4.8 2.7"/>',
        lock: '<rect x="3.5" y="7" width="9" height="6.5" rx="1"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/>',
        globe: '<circle cx="8" cy="8" r="5.5"/><path d="M2.5 8h11M8 2.5c1.7 1.8 1.7 9.2 0 11M8 2.5c-1.7 1.8-1.7 9.2 0 11"/>',
        open: '<path d="M9 2.5h4.5V7M13.5 2.5l-6 6M11.5 9.5v3c0 .6-.4 1-1 1h-7c-.6 0-1-.4-1-1v-7c0-.6.4-1 1-1h3"/>',
        copy: '<rect x="5.5" y="5.5" width="8" height="8" rx="1"/><path d="M10.5 5.5v-2c0-.6-.4-1-1-1h-6c-.6 0-1 .4-1 1v6c0 .6.4 1 1 1h2"/>',
        edit: '<path d="M10.5 2.5l3 3L6 13H3v-3z"/>',
        move: '<path d="M2 4.5c0-.8.7-1.5 1.5-1.5h3l1.5 1.5h4.5c.8 0 1.5.7 1.5 1.5v5.5c0 .8-.7 1.5-1.5 1.5h-9c-.8 0-1.5-.7-1.5-1.5z"/><path d="M5.5 9h5M9 7.5l1.5 1.5L9 10.5"/>',
        trash: '<path d="M2.5 4.5h11M6.5 4.5V3h3v1.5M4 4.5l.6 8.4c0 .3.3.6.6.6h5.6c.3 0 .6-.3.6-.6l.6-8.4"/>',
        x: '<path d="M4 4l8 8M12 4l-8 8"/>',
        refresh: '<path d="M13 8a5 5 0 1 1-1.5-3.5M13 2.5v3h-3"/>',
        play: '<path d="M5 3.2v9.6L12.8 8z"/>',
        pause: '<path d="M5.5 3.5v9M10.5 3.5v9"/>',
        search: '<circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5l3 3"/>',
        signout: '<path d="M6.5 13.5h-3a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1h3M10.5 11l3-3-3-3M13.5 8h-7"/>',
        theme: '<circle cx="8" cy="8" r="5.5"/><path d="M8 2.5v11a5.5 5.5 0 0 0 0-11z" fill="currentColor"/>',
        image: '<rect x="2.5" y="3" width="11" height="10" rx="1"/><circle cx="6" cy="6.5" r="1"/><path d="M13.5 10.5 10 7.5l-6 5.5"/>',
        flag: '<path d="M3.5 14V2.5M3.5 3h8.5l-2 3 2 3H3.5"/>',
        grid: '<rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1"/><rect x="9" y="2.5" width="4.5" height="4.5" rx="1"/><rect x="2.5" y="9" width="4.5" height="4.5" rx="1"/><rect x="9" y="9" width="4.5" height="4.5" rx="1"/>',
        settings: '<path d="M2.5 4.5h7M12.5 4.5h1M2.5 11.5h1M6.5 11.5h7"/><circle cx="11" cy="4.5" r="1.5"/><circle cx="5" cy="11.5" r="1.5"/>',
        shapes: '<circle cx="5" cy="5" r="2.5"/><rect x="9" y="2.5" width="5" height="5" rx="1"/><path d="M8 13.5 10.8 9l2.7 4.5zM2.5 9.5h5v4h-5z"/>',
        vote: '<rect x="2" y="4" width="5" height="8" rx="1"/><rect x="9" y="4" width="5" height="8" rx="1"/><path d="M10.2 8.2l1 1 1.6-2.2"/>',
        heart: '<path d="M8 13.2 3.2 8.4a3 3 0 0 1 4.3-4.2l.5.5.5-.5a3 3 0 0 1 4.3 4.2z"/>',
        key: '<circle cx="5.5" cy="10.5" r="3"/><path d="M7.7 8.3 13.5 2.5M11.5 4.5l1.5 1.5"/>',
        google: '<g transform="scale(.3333)" stroke="none"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></g>',
        github: '<path fill="currentColor" stroke="none" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"/>',
    }
    const icon = n => '<svg class="i" viewBox="0 0 16 16" aria-hidden="true">' + (ICONS[n] || '') + '</svg>'
    const brand = () => '<div class="brand"><img src="/favicon.svg" alt="" width="22" height="22"><span>threepipe cloud</span></div>'

    /* ---------- the signed-in user and their projects, for the side bar ---------- */
    let me = null, projects = null, page = ''
    async function getJson(path) {
        const r = await fetch(path, {credentials: 'same-origin'})
        if (!r.ok) throw new Error('HTTP ' + r.status)
        return r.json()
    }
    // the label is also the link's name: on a phone the bar shows the icons only
    const a = (href, ic, label, on, cls) => '<a href="' + esc(href) + '" class="' + (on ? 'on ' : '') + (cls || '') + '" aria-label="' + esc(label) + '" title="' + esc(label) + '">' + icon(ic) + '<span>' + esc(label) + '</span></a>'
    const themeButton = () => '<button class="icon" data-theme-next title="Theme: ' + esc(current) + '" aria-label="Theme">' + icon('theme') + '</button>'
    /** Whether this browser has signed in (a hint kept in localStorage, never the session): set it, or read it */
    function signedIn(value) {
        try {
            if (value === undefined) return localStorage.getItem('tp-cloud-signed-in') === '1'
            if (value) localStorage.setItem('tp-cloud-signed-in', '1'); else { localStorage.removeItem('tp-cloud-signed-in'); localStorage.removeItem(BAR_KEY) }
        } catch (e) { return true } // no storage: ask
    }
    /* a page's own part of the side bar, under the nav (the catalog's filters): kept across redraws of the bar */
    let section = null
    function sideSection(node) {
        section = node
        placeSection()
    }
    function placeSection() {
        const foot = el('side')?.querySelector('.side-foot')
        if (section && foot && section.nextSibling !== foot) foot.before(section)
    }
    /* What the bar last showed, kept in this browser: the next page draws it at once, before the API answers (its answer
       then replaces it). Names and the drive's use only, never the session; cleared on sign-out and by a 401 */
    const BAR_KEY = 'tp-cloud-bar'
    const savedBar = () => { try { const b = JSON.parse(localStorage.getItem(BAR_KEY) || 'null'); return b && b.me && Array.isArray(b.projects) && signedIn() ? b : null } catch (e) { return null } }
    const saveBar = () => { try { localStorage.setItem(BAR_KEY, JSON.stringify({me, projects})) } catch (e) { /* no storage: the bar waits for the API */ } }
    const isStaff = u => u.role === 'staff' || u.role === 'admin'
    /* The bar's html. `who`: the account, null when nobody is signed in, undefined while that is not known.
       A phone has the main pages in the bar, the open one with its name, and the rest (.side-more) in a menu under the avatar */
    function barHtml(who, projs, project) {
        const link = (id, href, ic, label, cls) => a(href, ic, label, page === id && !(id === 'reports' && project), cls)
        const main = link('catalog', '/catalog', 'shapes', 'Catalog') + link('vote', '/catalog/vote', 'vote', 'Vote') + link('drive', '/drive', 'cloud', 'Drive')
        if (!who) return brand() + '<div class="nav">' + main + '</div><div class="side-foot"><div class="me">'
            + (who === null ? '<a class="btn primary grow" href="/drive" data-sign-in>Sign in</a>' : '<span class="grow"></span>') + themeButton() + '</div></div>'
        const rest = (isStaff(who) ? [['files', '/files', 'image', 'Files'], ['findings', '/findings', 'search', 'Findings']] : []).concat([['account', '/account', 'grid', 'Apps & keys']])
        const here = rest.find(([id]) => id === page), d = who.drive || {}, pct = d.quota ? Math.min(100, Math.round(d.used / d.quota * 1000) / 10) : 0
        const initial = esc(String(who.username || '?').slice(0, 1))
        return brand() + '<div class="nav">' + main + link('reports', '/reports', 'inbox', 'Reports') + (here ? link(...here, 'only-sm') : '') + '</div>'
            + '<button type="button" class="side-toggle" data-side-more aria-expanded="false" aria-controls="side-more" aria-label="Account and more pages"><span class="avatar">' + initial + '</span></button>'
            + '<div class="side-more" id="side-more"><div class="nav">' + rest.map(r => link(...r)).join('') + '</div>'
            + (projs.length ? '<div class="nav"><div class="nav-h">Projects</div>' + projs.map(p => a('/reports#' + p.slug, 'hash', p.name || p.slug, page === 'reports' && project === p.slug, 'sub')).join('') + '</div>' : '')
            + '<div class="side-foot">'
            + (who.feedback ? '<div class="nav flat"><a data-report-problem role="button" tabindex="0" aria-label="Report a problem" title="Report a problem">' + icon('flag') + '<span>Report a problem</span></a></div>' : '')
            + (d.quota ? '<div class="usage">' + esc(bytes(d.used)) + ' of ' + esc(bytes(d.quota)) + ' used<div class="bar' + (pct >= 95 ? ' full' : '') + '"><i data-pct="' + pct + '"></i></div></div>' : '')
            + '<div class="me"><span class="avatar">' + initial + '</span><div class="who"><b>' + esc(who.name || who.username) + '</b><span>@' + esc(who.username) + (who.role && who.role !== 'member' ? ' · ' + esc(who.role) : '') + '</span></div>'
            + themeButton()
            + '<button class="icon" data-signout title="Sign out" aria-label="Sign out">' + icon('signout') + '</button></div></div></div>'
    }
    let drawn = ''
    /** Draws the bar, only when it differs from what it shows: an open menu and the page's own section stay */
    function drawBar(node, who, projs, project) {
        const html = barHtml(who, projs || [], project)
        if (html === drawn) return
        drawn = html
        node.innerHTML = html
        // the bar's width without an inline style attribute (the page's CSP has no 'unsafe-inline')
        const used = node.querySelector('.bar i'); if (used) used.style.width = used.dataset.pct + '%'
        placeSection()
    }
    /* The bar of every page, <cloud-nav id="side" page="drive">: an element, so it is drawn while the page is read, before the
       first paint. A page that waits for its API (#app hidden) shows at once too when this browser is signed in; if the session
       has ended, the API's 401 shows the sign-in card */
    customElements.define('cloud-nav', class extends HTMLElement {
        connectedCallback() {
            if (drawn) return
            page = this.getAttribute('page')
            const saved = savedBar()
            drawBar(this, saved ? saved.me : signedIn() ? undefined : null, saved?.projects, '')
            const app = this.closest('#app')
            if (saved && app) app.hidden = false
        }
    })
    /* The bar of `page` ('catalog' | 'vote' | 'drive' | 'reports' | 'files' | 'findings' | 'account') with the account as it is
       now; `project` is the open project's slug. Fresh data with `reload`. A page anyone can see (`open`) gets a bar without the
       account when nobody is signed in: the catalog, and the drive to sign in to */
    async function side(pageName, project, reload, open) {
        page = pageName
        if (reload) { me = null; projects = null }
        try {
            // an open page asks who is signed in only when this browser has signed in (signedIn): the session cookie is
            // HttpOnly, and everyone else would get a 401 on each visit
            if (open && !me && !signedIn()) throw new Error('not signed in here')
            // one request when nobody is signed in: the projects only after the account answers
            me = me || await getJson('/api/v1/me')
            signedIn(true)
            // a new account without a handle is signed in too, but may not ask for projects yet (src/handle.ts HANDLE_FREE)
            projects = projects || (me.handle_pending ? [] : await getJson('/api/v1/projects').then(j => j.projects || []))
        } catch (e) {
            me = null; projects = null
            // only the API's 401 is a sign-out: a request that failed, or that leaving the page cut off, says nothing
            // of the account, and the bar stays as this browser last knew it
            if (e.message === 'HTTP 401') signedIn(false)
            const saved = savedBar()
            if (saved) drawBar(el('side'), saved.me, saved.projects, project)
            else if (open) drawBar(el('side'), null)
            return
        }
        saveBar()
        drawBar(el('side'), me, projects, project)
    }
    const sideMenu = open => {
        const b = el('side')?.querySelector('[data-side-more]'); if (!b) return
        b.setAttribute('aria-expanded', open); el('side-more').classList.toggle('open', open)
    }
    // the phone's menu: its button opens and closes it; a press outside, a choice in it or Escape closes it
    document.addEventListener('click', e => {
        const b = e.target.closest('[data-side-more]')
        if (b) sideMenu(b.getAttribute('aria-expanded') !== 'true')
        else if (!e.target.closest('.side-more') || e.target.closest('.side-more a')) sideMenu(false)
    })
    document.addEventListener('keydown', e => { if (e.key === 'Escape') sideMenu(false) })
    // back to a page the browser kept: its menu is closed
    window.addEventListener('pagehide', () => sideMenu(false))

    /* ---------- scrolling ----------
       On a phone the page itself scrolls (ui.css), not a box in it: iOS sends a scroll at the end of a box to the page around it,
       which then pulls to refresh. An open panel takes the place of the list, and the list comes back where it was. */
    const phone = matchMedia('(max-width: 760px)')
    let listY = 0
    document.addEventListener('DOMContentLoaded', () => {
        const panel = el('panel'); if (!panel) return
        let shown = !!panel.firstChild
        // at each scroll, and at the press that may open the panel: its scroll event can still be on its way
        const keep = () => { if (!panel.firstChild) listY = window.scrollY }
        window.addEventListener('scroll', keep, {passive: true})
        document.addEventListener('click', keep, true)
        new MutationObserver(() => {
            if (shown === !!panel.firstChild) return
            shown = !shown
            if (phone.matches) window.scrollTo(0, shown ? 0 : listY)
        }).observe(panel, {childList: true})
    })
    /** The list back at its top, also when a panel is open over it */
    function listTop() {
        listY = 0
        if (el('scroll')) el('scroll').scrollTop = 0
        if (phone.matches && !el('panel')?.firstChild) window.scrollTo(0, 0)
    }

    /* ---------- sharing: the system's share sheet on a touch screen, else the link is copied ---------- */
    async function share(url, title) {
        if (navigator.share && matchMedia('(pointer: coarse)').matches) {
            try { await navigator.share({title, url}); return } catch (e) { if (e.name === 'AbortError') return } // closed without a choice
        }
        await navigator.clipboard.writeText(url).then(() => toast('Link copied'), () => toast('Could not copy', true))
    }

    /* ---------- the sign-in card ---------- */
    function login(target, {title, text, redirect, message}) {
        const to = encodeURIComponent(redirect)
        target.innerHTML = '<div class="card">' + brand() + '<h1>' + esc(title) + '</h1><p>' + esc(text) + '</p>'
            + (message ? '<p class="err">' + esc(message) + '</p>' : '')
            + '<div class="stack"><a class="btn dark lg" href="/api/v1/table/users/auth/oauth/github?redirect=' + to + '">' + icon('github') + 'Continue with GitHub</a>'
            + '<a class="btn lg" data-google hidden href="/api/v1/table/users/auth/oauth/google?redirect=' + to + '">' + icon('google') + 'Continue with Google</a>'
            + '<a class="btn lg" data-dev-login hidden href="/login?redirect=' + to + '">' + icon('key') + 'Local sign-in (development)</a></div></div>'
        // a sign-in started here: the open pages ask who is signed in when it comes back (side)
        target.querySelectorAll('.stack a').forEach(x => x.addEventListener('click', () => signedIn(true)))
        // the buttons of the providers this worker has (Google needs its OAuth app; the local sign-in is development only)
        getJson('/api/v1/sign-in-options').then(o => {
            const g = target.querySelector('[data-google]'), d = target.querySelector('[data-dev-login]')
            if (g) g.hidden = !o.google
            if (d) d.hidden = !o.dev
        }).catch(() => undefined)
    }

    /* ---------- "Choose your handle": a Google sign-up picks the name of its drive (src/handle.ts) ---------- */
    async function chooseHandle(target, {next} = {}) {
        let suggestion = '', random = false
        // a random handle (an account made in one of our own apps) is no suggestion
        try { const x = await getJson('/api/v1/me'); random = x.handle_random; suggestion = random ? '' : x.username || '' } catch (e) { /* the field stays empty */ }
        target.hidden = false
        const app = el('app'); if (app) app.hidden = true
        target.innerHTML = '<div class="card">' + brand() + '<h1>Choose your handle</h1>'
            + '<p>It is in the links to your files (<code>d/<b data-h-preview></b>/…</code>) and cannot change later.' + (random ? ' Links you have shared keep working.' : '') + '</p>'
            + '<form class="stack" data-handle-form><input class="lg" name="handle" autocomplete="username" spellcheck="false" required autofocus>'
            + '<p class="err" data-err hidden></p><button class="primary lg" type="submit">Continue</button>' + (random ? '<button class="lg" type="button" data-later>Not now</button>' : '') + '</form></div>'
        const input = target.querySelector('input'), preview = target.querySelector('[data-h-preview]'), err = target.querySelector('[data-err]')
        input.value = suggestion.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32)
        const show = () => { preview.textContent = input.value || 'handle' }
        input.addEventListener('input', show); show()
        target.querySelector('[data-later]')?.addEventListener('click', () => { target.hidden = true; if (app) app.hidden = false })
        target.querySelector('form').addEventListener('submit', async e => {
            e.preventDefault(); err.hidden = true
            const r = await fetch('/api/v1/handle', {method: 'POST', credentials: 'same-origin', headers: {'content-type': 'application/json'}, body: JSON.stringify({handle: input.value.trim()})})
            const j = await r.json().catch(() => ({}))
            if (!r.ok) { err.textContent = j.message || ('HTTP ' + r.status); err.hidden = false; return }
            // back to where the user was going: a page on this host only
            const to = next ? new URL(next, location.origin) : null // `/\\x` and `//x` resolve to another origin
            if (to && to.origin === location.origin) location.href = to.pathname + to.search + to.hash
            else location.reload()
        })
    }
    /* ---------- the pages' API calls: same origin, the session cookie ---------- */
    /**
     * JSON, or a blob for anything else. A 401 calls `signedOut` and a pending handle shows its card; both throw
     * 'signed out', which the pages do not show as an error. Any other refusal throws the server's message, with the
     * HTTP status as `status` (a failed connection has none).
     */
    async function api(path, init, signedOut) {
        const r = await fetch(path, {...init, credentials: 'same-origin'})
        if (r.status === 401) { signedIn(false); signedOut(); throw new Error('signed out') }
        const ct = r.headers.get('content-type') || ''
        if (!r.ok) {
            const j = ct.includes('json') ? await r.json().catch(() => ({})) : {}
            if (r.status === 403 && j.handle) {
                chooseHandle(el('login'), {next: new URLSearchParams(location.search).get('next') || ''})
                throw new Error('signed out')
            }
            throw Object.assign(new Error(j.message || j.error || ('HTTP ' + r.status)), {status: r.status})
        }
        return ct.includes('json') ? r.json() : r.blob()
    }
    /** `api` with a JSON body. */
    const send = (method, path, body, signedOut) =>
        api(path, {method, headers: body ? {'content-type': 'application/json'} : {}, body: body ? JSON.stringify(body) : undefined}, signedOut)
    /** An id from the API or the URL, safe in an attribute; '' when it is not one. */
    const idOf = s => /^[\w-]{1,64}$/.test(String(s || '')) ? String(s) : ''
    async function signOut() {
        await fetch('/api/v1/table/users/auth/logout', {method: 'POST', credentials: 'same-origin'}).catch(() => undefined)
        signedIn(false)
        location.reload()
    }

    /* ---------- dialogs: a promise of the input's value (prompt), true (confirm) or what `result(dialog, finish)` gives
       (custom: undefined keeps it open, then finish(value) closes it); null when cancelled. While the dialog has
       data-busy (a request it waits for), Cancel and Escape do nothing: the request's answer would be lost ---------- */
    function dialog({title, text, input, value, placeholder, ok, danger, body, mount, result}) {
        return new Promise(resolve => {
            const d = document.createElement('dialog')
            d.innerHTML = '<form method="dialog"><h2>' + esc(title) + '</h2>' + (text ? '<p>' + esc(text) + '</p>' : '')
                + (input ? '<input name="v" autocomplete="off" spellcheck="false" value="' + esc(value || '') + '" placeholder="' + esc(placeholder || '') + '">' : '')
                + (body || '')
                + '<div class="row"><button type="button" data-cancel>Cancel</button><button value="ok" class="' + (danger ? 'danger' : 'primary') + '">' + esc(ok || 'OK') + '</button></div></form>'
            document.body.appendChild(d)
            let done = false
            const finish = v => { if (done) return; done = true; d.close(); d.remove(); resolve(v) }
            const busy = () => d.hasAttribute('data-busy')
            d.querySelector('[data-cancel]').addEventListener('click', e => { e.preventDefault(); if (!busy()) finish(null) })
            d.addEventListener('cancel', e => { e.preventDefault(); if (!busy()) finish(null) })
            d.querySelector('form').addEventListener('submit', e => {
                e.preventDefault()
                if (result) { const v = result(d, finish); if (v !== undefined) finish(v); return }
                finish(input ? d.querySelector('input[name="v"]').value.trim() : true)
            })
            if (mount) mount(d)
            d.showModal()
            const first = d.querySelector('input'); if (first) { first.focus(); first.select() }
        })
    }
    const prompt = (title, value, o) => dialog({title, input: true, value, ok: 'Save', ...o}).then(v => v || null)
    const confirm = (title, text, o) => dialog({title, text, ok: 'Delete', danger: true, ...o}).then(v => v === true)

    function toast(msg, error) {
        let box = el('toasts')
        if (!box) { box = document.createElement('div'); box.id = 'toasts'; box.setAttribute('role', 'status'); document.body.appendChild(box) }
        const t = document.createElement('div')
        t.className = 'toast' + (error ? ' error' : ''); t.textContent = msg
        if (error) logError('shown: ' + msg)
        box.appendChild(t)
        setTimeout(() => t.remove(), error ? 6000 : 2500)
    }

    /* ---------- "Report a problem": a report of these pages to the threepipe project (src/page.ts FEEDBACK_PROJECT) ---------- */
    const TYPES = {bug: 'Bug', question: 'Question', idea: 'Idea', other: 'Other'}
    function reportProblem() {
        if (!me || !me.feedback) return
        let type = 'bug'
        const key = 'cloud-' + (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2))
        return dialog({title: 'Report a problem', ok: 'Send',
            body: '<div class="seg" data-types>' + Object.keys(TYPES).map(t => '<button type="button" data-type="' + t + '" class="' + (t === type ? 'on' : '') + '">' + TYPES[t] + '</button>').join('') + '</div>'
                + '<textarea data-text rows="5" maxlength="10000" placeholder="What happened, and what did you expect?"></textarea>'
                + (errors.length ? '<label class="check"><input type="checkbox" data-errors checked>Include the page\'s recent errors (' + errors.length + ')</label>' : '')
                + '<p>It goes to the threepipe team with the page address and your browser, as @' + esc(me.username) + '.</p><p class="err" data-err></p>',
            mount: d => d.querySelector('[data-types]').addEventListener('click', e => {
                const b = e.target.closest('[data-type]'); if (!b) return
                type = b.dataset.type
                for (const x of d.querySelectorAll('[data-type]')) x.classList.toggle('on', x === b)
            }),
            result: (d, finish) => {
                const text = d.querySelector('[data-text]').value.trim(), withErrors = d.querySelector('[data-errors]')?.checked
                if (!text) { d.querySelector('[data-err]').textContent = 'Write what happened first.'; return }
                const button = d.querySelector('button.primary'); button.disabled = true
                fetch('/api/v1/projects/' + encodeURIComponent(me.feedback) + '/reports', {method: 'POST', credentials: 'same-origin',
                    headers: {'content-type': 'application/json', 'Idempotency-Key': key},
                    body: JSON.stringify({type, surface: 'cloud-' + page, text, route: location.pathname, log: withErrors ? errors.slice() : [],
                        environment: {userAgent: navigator.userAgent, language: navigator.language, viewport: innerWidth + 'x' + innerHeight, theme: current}})})
                    .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || j.message || 'HTTP ' + r.status); return j })
                    .then(j => { finish(true); toast('Sent: report ' + j.id + '. Thank you.') },
                        e => { button.disabled = false; d.querySelector('[data-err]').textContent = 'Could not send: ' + e.message })
            }})
    }

    document.addEventListener('click', e => {
        const t = e.target.closest('[data-theme-next],[data-signout],[data-report-problem]')
        if (!t) return
        if (t.hasAttribute('data-signout')) { signOut(); return }
        if (t.hasAttribute('data-report-problem')) { reportProblem(); return }
        current = THEMES[(THEMES.indexOf(current) + 1) % THEMES.length]
        try { localStorage.setItem(THEME_KEY, current) } catch (err) { /* no storage: this page only */ }
        applyTheme(current); t.title = 'Theme: ' + current; toast('Theme: ' + current)
    })
    // Report a problem is a link-shaped button: Enter and Space open it too
    document.addEventListener('keydown', e => {
        if ((e.key === 'Enter' || e.key === ' ') && e.target.closest && e.target.closest('[data-report-problem]')) { e.preventDefault(); reportProblem() }
    })

    /** the signed-in user as the side bar read it (/api/v1/me), once side() is done; null before or signed out */
    const user = () => me
    return {el, esc, bytes, when, stamp, short, icon, idOf, api, send, side, sideSection, user, login, chooseHandle, dialog, prompt, confirm, toast, share, phone, listTop}
})()
