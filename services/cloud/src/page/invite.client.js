/* The invite page, /invite#<code> (src/invites.ts). The code is the fragment, so no request URL or log has it. Signed out:
   the sign-in buttons; the sign-in leaves the page and comes back to /invite without the fragment, so the code waits in
   sessionStorage (this tab only) meanwhile. Signed in: it redeems the invite (POST, same origin) and shows the drive's
   new quota. A Google sign-up picks its handle first (ui.client.js), then the page loads again and redeems. Loaded as a module. */
'use strict'
const {el, esc, icon, bytes} = UI
const KEY = 'tp-cloud-invite'
const store = {
    get: () => { try { return sessionStorage.getItem(KEY) || '' } catch (e) { return '' } },
    set: v => { try { sessionStorage.setItem(KEY, v) } catch (e) { /* no storage: the code works until the sign-in leaves the page */ } },
    clear: () => { try { sessionStorage.removeItem(KEY) } catch (e) { /* nothing kept */ } },
}

// the fragment: kept for the sign-in round trip, then taken out of the address bar (and the history)
const fromHash = location.hash.slice(1)
if (fromHash) { store.set(fromHash); history.replaceState(null, '', location.pathname + location.search) }
const code = fromHash || store.get()

/* `html`: escaped by the caller */
const card = (title, html, extra) => {
    el('login').hidden = false
    el('login').innerHTML = '<div class="card"><div class="brand"><span class="mark">' + icon('cube') + '</span><span>threepipe cloud</span></div>'
        + '<h1>' + esc(title) + '</h1><p>' + html + '</p>' + (extra || '') + '</div>'
}
const toDrive = '<div class="stack"><a class="btn primary lg" href="/drive">' + icon('cloud') + 'Open your drive</a></div>'

async function redeem() {
    card('Accepting your invite…', 'One moment.', UI.wait('', true))
    let r
    try { r = await UI.send('POST', '/api/v1/invites/redeem', {code}, signedOut) } catch (e) {
        if (e.message === 'signed out') return // the sign-in or "Choose your handle" card is on the page
        // unknown, revoked, expired or used up (or no code): it won't work later either
        if ([400, 404, 410].includes(e.status)) { store.clear(); card('This invite cannot be used', esc(e.message), toDrive); return }
        // anything else (no connection, a server error, too many requests): the code stays in this tab for another try
        card('The invite could not be accepted yet', esc(e.message) + '. It is kept in this tab: try again in a moment.',
            '<div class="stack"><button class="primary lg" data-retry>Try again</button></div>')
        el('login').querySelector('[data-retry]').addEventListener('click', redeem)
        return
    }
    store.clear()
    card(r.status === 'redeemed' ? 'Invite accepted' : 'You have used this invite already',
        'Your drive has <b>' + esc(bytes(r.drive && r.drive.quota)) + '</b> of space.', toDrive)
}

function signedOut() {
    UI.login(el('login'), {title: 'You are invited to threepipe cloud', redirect: '/invite',
        text: 'Sign in or sign up with GitHub or Google to accept it: your drive gets more space for your models, scenes and renders.'})
}

if (!code) card('No invite here', 'Open the whole link you were given: the part after # is the invite.', toDrive)
else redeem()
