/* The account page: the apps the user connected (Sign in with threepipe, src/connect.ts) and the access links of their
   agents (src/access.ts), from /api/v1/access-links; revoking one stops its keys at once. Staff and admins also see the
   invites (src/invites.ts), make and revoke them. Names and app addresses are user input: every one goes through esc();
   events are bound by data attributes. Loaded as a module. */
'use strict'
const {el, esc, icon, toast, stamp, short, idOf} = UI
const S = {links: null, err: '', invites: null, invitesErr: ''}

const api = (path, init) => UI.api('/api/v1/access-links' + path, init, signedOut)
function signedOut() {
    el('app').hidden = true; el('login').hidden = false
    UI.login(el('login'), {title: 'Sign in to your account', text: 'The apps you connected to threepipe cloud, and the access links of your agents.', redirect: '/account'})
}

async function load() {
    try { S.links = (await api('')).links; S.err = ''; el('login').hidden = true; el('app').hidden = false }
    catch (e) { if (e.message === 'signed out') return; S.links = null; S.err = e.message }
    await UI.side('account', '')
    // invites: staff and admins only (the role from the side bar's /api/v1/me; members never ask)
    const u = UI.user()
    if (u && (u.role === 'staff' || u.role === 'admin')) {
        try { S.invites = (await UI.api('/api/v1/invites', undefined, signedOut)).invites; S.invitesErr = '' }
        catch (e) { if (e.message === 'signed out') return; S.invites = null; S.invitesErr = e.message }
    }
    render()
}
const when = s => s ? '<span title="' + esc(stamp(s)) + '">' + esc(short(s)) + '</span>' : '<span class="muted">Never</span>'
const revoke = l => '<button class="danger" data-revoke="' + esc(idOf(l.id)) + '">Revoke</button>'
function render() {
    if (!S.links) { el('list').innerHTML = S.err ? '<div class="empty"><p class="err">' + esc(S.err) + '</p></div>' : UI.wait('Loading your links'); return }
    const apps = S.links.filter(l => l.app), agents = S.links.filter(l => !l.app)
    const appRows = apps.map(l => '<tr><td><div class="name"><span class="ft">' + icon('grid') + '</span><div><div class="t">' + esc(l.app) + '</div>'
        + '<div class="s">' + (l.app_owner ? 'Served by @' + esc(l.app_owner) : 'On your computer') + '</div></div></div></td>'
        + '<td>' + (l.access === 'drive' ? '<span class="pill c-waiting_reporter">Whole drive</span>' : '<span class="pill">' + icon('folder') + esc(l.folder && l.folder.name || 'Its folder') + '</span>') + '</td>'
        + '<td class="hide-sm">' + when(l.created) + '</td><td class="hide-sm">' + when(l.last_used) + '</td><td class="right">' + revoke(l) + '</td></tr>').join('')
    const agentRows = agents.map(l => '<tr><td><div class="name"><span class="ft">' + icon('key') + '</span><div><div class="t">' + (l.name ? esc(l.name) : '<span class="muted">No name</span>') + '</div></div></div></td>'
        + '<td class="hide-sm">' + when(l.created) + '</td><td class="hide-sm">' + when(l.last_used) + '</td><td class="right">' + revoke(l) + '</td></tr>').join('')
    el('list').innerHTML = handleHtml() + '<h2 class="group-h">Connected apps</h2><p class="intro">Apps you allowed to use your drive with Sign in with threepipe. Revoking stops the app at once; its folder and files stay.</p>'
        + (apps.length ? '<table class="list"><colgroup><col><col class="w160"><col class="w110 hide-sm"><col class="w110 hide-sm"><col class="w96"></colgroup>'
            + '<thead><tr><th>App</th><th>Can use</th><th class="hide-sm">Allowed</th><th class="hide-sm">Last used</th><th></th></tr></thead><tbody>' + appRows + '</tbody></table>'
            : '<p class="intro muted">No apps yet.</p>')
        + '<h2 class="group-h">Access links</h2><p class="intro">For agents and scripts (Claude Code, CI): the link\'s agents.md says how to get a key that acts as you for 30 days. Revoking stops every key from that link.</p>'
        + (agents.length ? '<table class="list"><colgroup><col><col class="w110 hide-sm"><col class="w110 hide-sm"><col class="w96"></colgroup>'
            + '<thead><tr><th>Name</th><th class="hide-sm">Created</th><th class="hide-sm">Last used</th><th></th></tr></thead><tbody>' + agentRows + '</tbody></table>'
            : '<p class="intro muted">No access links yet.</p>')
        + invitesHtml()
}

/* an account made in one of our own apps (Photo Studio) has a random handle until its owner picks one (src/handle.ts) */
const handleHtml = () => !UI.user()?.handle_random ? '' : '<h2 class="group-h">Your handle</h2><p class="intro">You are <b>@' + esc(UI.user().username) + '</b>, a random name. You can pick your own once. Links you have shared keep working.</p>'
    + '<p class="intro"><button data-handle>Choose your handle</button></p>'

/* staff and admins: the invites, newest first */
function invitesHtml() {
    if (!S.invites && !S.invitesErr) return ''
    const now = Date.now()
    const state = i => i.revoked_at ? '<span class="pill">Revoked</span>' : i.expires_at && UI.when(i.expires_at) <= now ? '<span class="pill">Expired</span>'
        : i.used >= i.uses ? '<span class="pill">Used up</span>' : '<button class="danger" data-revoke-invite="' + esc(idOf(i.id)) + '">Revoke</button>'
    const rows = (S.invites || []).map(i => '<tr><td><div class="name"><span class="ft">' + icon('link') + '</span><div><div class="t">' + (i.note ? esc(i.note) : '<span class="muted">No note</span>') + '</div>'
        + '<div class="s">' + esc(UI.bytes(i.drive_quota)) + ' · by @' + esc(i.created_by || '?') + '</div></div></div></td>'
        + '<td>' + esc(i.used) + ' of ' + esc(i.uses) + '</td>'
        + '<td class="hide-sm">' + (i.expires_at ? when(i.expires_at) : '<span class="muted">Never</span>') + '</td><td class="hide-sm">' + when(i.created) + '</td><td class="right">' + state(i) + '</td></tr>').join('')
    return '<h2 class="group-h">Invites</h2><p class="intro">Staff and admins: a link that gives the people who sign in with it more drive space (never less than they have). Each account takes one sign-up of it.</p>'
        + '<p class="intro"><button data-new-invite>' + icon('plus') + 'New invite</button></p>'
        + (S.invitesErr ? '<p class="intro err">' + esc(S.invitesErr) + '</p>'
            : rows ? '<table class="list"><colgroup><col><col class="w96"><col class="w110 hide-sm"><col class="w110 hide-sm"><col class="w96"></colgroup>'
                + '<thead><tr><th>Invite</th><th>Sign-ups</th><th class="hide-sm">Expires</th><th class="hide-sm">Created</th><th></th></tr></thead><tbody>' + rows + '</tbody></table>'
                : '<p class="intro muted">No invites yet.</p>')
}

async function newInvite() {
    const num = (d, n) => { const v = d.querySelector('input[name="' + n + '"]').value.trim(); return v === '' ? null : Number(v) }
    const invite = await UI.dialog({title: 'New invite', ok: 'Create', text: 'Anyone with the link can sign up with it, as many times as it allows.',
        body: '<input name="note" autocomplete="off" placeholder="Who it is for" maxlength="100">'
            + '<label class="kv"><b>Sign-ups</b><input name="uses" type="number" min="1" step="1" value="1" required></label>'
            + '<label class="kv"><b>Expires in days</b><input name="days" type="number" min="1" step="1" placeholder="Never"></label>'
            + '<p class="err" data-err hidden></p>',
        result: (d, finish) => {
            const button = d.querySelector('button.primary'), cancel = d.querySelector('[data-cancel]'), err = d.querySelector('[data-err]')
            const wait = on => { d.toggleAttribute('data-busy', on); button.disabled = cancel.disabled = on }
            const days = num(d, 'days')
            const body = {note: d.querySelector('input[name="note"]').value.trim(), uses: num(d, 'uses'), ...days === null ? {} : {days}}
            wait(true); err.hidden = true
            UI.send('POST', '/api/v1/invites', body, signedOut).then(finish, e => {
                wait(false)
                if (e.message === 'signed out') return finish(null)
                err.textContent = 'Could not create the invite: ' + e.message
                err.hidden = false
            })
        }})
    if (!invite) return
    load()
    // the link is shown once: only its code's hash is stored
    await UI.dialog({title: 'Copy the invite link now', text: 'It is shown only once. Send it to the people it is for: they sign in with GitHub or Google on it.', ok: 'Done',
        body: '<div class="field"><input readonly value="' + esc(invite.url) + '"><button type="button" data-copy-new>' + icon('copy') + 'Copy</button></div>',
        mount: d => d.querySelector('[data-copy-new]').addEventListener('click', () => navigator.clipboard.writeText(invite.url).then(() => toast('Link copied'), e => toast(e.message, true)))})
}

async function newLink() {
    // the dialog stays open, its button busy, until the link exists (it closed at once before, and the link showed up
    // seconds later with nothing on the screen in between); an error shows in it. Cancel and Escape wait meanwhile: a
    // link created after a cancel could not be shown again (only its hash is stored)
    const link = await UI.dialog({title: 'New access link', input: true, value: '', placeholder: 'Name: laptop, CI, …', ok: 'Create',
        text: 'Anyone with the link can act as you; give it only to your own agents.', body: '<p class="err" data-err hidden></p>',
        result: (d, finish) => {
            const name = d.querySelector('input[name="v"]').value.trim()
            if (!name) return finish(null) // as before: no name, no link
            const button = d.querySelector('button.primary'), cancel = d.querySelector('[data-cancel]'), err = d.querySelector('[data-err]')
            const wait = on => { d.toggleAttribute('data-busy', on); button.disabled = cancel.disabled = on }
            wait(true)
            button.textContent = 'Creating…'
            err.hidden = true
            UI.send('POST', '/api/v1/access-links', {name}, signedOut).then(finish, e => {
                wait(false)
                if (e.message === 'signed out') return finish(null)
                button.textContent = 'Create'
                err.textContent = 'Could not create the link: ' + e.message
                err.hidden = false
            })
        }})
    if (!link) return
    load() // the list refreshes behind the next dialog
    // the link is shown once: only its hash is stored
    await UI.dialog({title: 'Copy the link now', text: 'It is shown only once. Give it to your agent: it reads the instructions there. In a .env file, keep it in quotes.', ok: 'Done',
        body: '<div class="field"><input readonly data-link value="' + esc(link.url) + '"><button type="button" data-copy-new>' + icon('copy') + 'Copy</button></div>',
        mount: d => d.querySelector('[data-copy-new]').addEventListener('click', () => navigator.clipboard.writeText(link.url).then(() => toast('Link copied'), e => toast(e.message, true)))})
}

document.addEventListener('click', async e => {
    if (e.target.closest('[data-handle]')) return UI.chooseHandle(el('login'), {next: '/account'})
    const t = e.target.closest('[data-new-link],[data-revoke],[data-new-invite],[data-revoke-invite]')
    if (!t || t.closest('dialog,#side')) return
    if (t.hasAttribute('data-new-link')) { newLink(); return }
    if (t.hasAttribute('data-new-invite')) { newInvite(); return }
    if (t.hasAttribute('data-revoke-invite')) {
        const inv = S.invites && S.invites.find(x => x.id === idOf(t.getAttribute('data-revoke-invite'))); if (!inv) return
        if (!await UI.confirm('Revoke ' + (inv.note || 'this invite') + '?', 'Nobody else can sign up with it. Those who did keep their space.', {ok: 'Revoke'})) return
        try { await UI.send('DELETE', '/api/v1/invites/' + encodeURIComponent(inv.id), null, signedOut); toast('Revoked') } catch (err) { if (err.message !== 'signed out') toast('Could not revoke: ' + err.message, true) }
        load()
        return
    }
    const l = S.links && S.links.find(x => x.id === idOf(t.getAttribute('data-revoke'))); if (!l) return
    if (!await UI.confirm('Revoke ' + (l.app || l.name || 'this link') + '?', l.app ? 'The app stops working with your drive now. Its folder and files stay; it can ask you again.' : 'Every key from this link stops working now.', {ok: 'Revoke'})) return
    try { await api('/' + encodeURIComponent(l.id), {method: 'DELETE'}); toast('Revoked') } catch (err) { if (err.message !== 'signed out') toast('Could not revoke: ' + err.message, true) }
    load()
})
document.querySelector('[data-new-link]').innerHTML = icon('plus') + 'New access link'
load()
