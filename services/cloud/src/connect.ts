import type {Context, Hono} from 'hono'
import {HTTPException} from 'hono/http-exception'
import type {CloudEnv} from './env'
import {apiOrigin, BUCKET, filesOrigin, prefixRange, randomCode, sha256Hex} from './env'
import {APP_KEY_SECONDS, OWN_APP_KEY_SECONDS} from './limits'
import {cardPage, esc, ICONS} from './page'
import {CloudUser, mintKey, ownPages, requireUser, touchLink} from './auth'
import {giveHandle, HandlePending} from './handle'
import {appFolder, appLabel, AppOwner, grantFolder} from './appFolders'

/**
 * "Sign in with threepipe" for apps hosted on the files host, our own apps on *.threepipe.org (the editor), or apps
 * running on localhost while being developed. Other domains: not yet.
 * No app registration: the app is identified by where it is served from, `s/<slug>`, `b/<repo>/<ref>`, `p/<name>`,
 * `d/<handle>/<app>` (owned by whoever uploaded there), `<name>.threepipe.org`, `localhost:<port>` or `<name>.localhost:<port>`.
 *
 *   GET  /api/v1/connect?return=<app page url>[&access=drive][&prompt=consent|none][&state=<random>][&provider=github|google]
 *        signed out → sign-in page; approved before → redirect back with a key; else → consent page
 *        with `provider` (the app has its own sign-in buttons) → straight to GitHub or Google, then the same
 *        with `prompt=none` → never a page: back with a key, or with `tp_cloud_error=login_required` or `consent_required`. For a
 *        hidden frame, in which an app asks whether the person is signed in here (plugins/cloud CloudAuth.follow)
 *   POST /api/v1/connect (the consent form)  → 303 to `<return>#tp_cloud_key=<key>&tp_cloud_user=<handle>&tp_cloud_folder=<folder>&tp_cloud_api=<api origin>[&tp_cloud_state=<state>]`
 *   POST /api/v1/sign-out (an own app, or this origin) → the person's session here ends, and with it that of every own app
 *
 * `state` comes back as it was sent: the app keeps it before it leaves and takes only a key that brings it back, so a
 * link with someone else's key in the fragment does not sign it in (plugins/cloud CloudAuth).
 *
 * The key works only on the drive routes, inside the app's folder (default; `Apps/<app>` in the user's drive, made on the
 * first approval; `tp_cloud_folder` is its id) or, with `access=drive`, the whole drive (`*`). The grant is an
 * `access_links` row (app, scope = the folder id or `*`); deleting it revokes the keys.
 * Denying redirects back with `#tp_cloud_error=denied`.
 *
 * Our own apps (the var OWN_APPS: for each, the one page that takes its key) are connected without the consent page, to their
 * own folder only, and without the handle card: their users need not know threepipe cloud. With `access=drive` or
 * `prompt=consent` they ask as any app. No other page of such a host gets a key at all, asked or not, and `state` is required.
 */
export function connectRoutes(app: Hono<CloudEnv>) {
    app.get('/api/v1/connect', async(c) => {
        const target = appTarget(c, c.req.query('return'), c.req.query('access'), c.req.query('state'))
        const own = isOwnApp(c, target)
        const silent = c.req.query('prompt') === 'none'
        const provider = c.req.query('provider')
        if (provider) return c.redirect(providerUrl(c, provider))
        let user: CloudUser
        try {
            user = await requireUser(c)
        } catch (e) {
            const signedOut = e instanceof HTTPException && e.status === 401
            if (silent && (signedOut || e instanceof HandlePending)) return c.redirect(errorUrl(target, 'login_required'))
            if (signedOut) return cardPage(c, signInPage(c, target), {wide: true})
            if (!(e instanceof HandlePending)) throw e
            // a new Google account picks its handle first (src/handle.ts), then comes back here
            if (!own) return c.redirect(`/account?next=${encodeURIComponent(new URL(c.req.url).pathname + new URL(c.req.url).search)}`)
            await giveHandle(c.env, c.get('$db').auth.uid!)
            user = await requireUser(c)
        }
        if (user.link) throw new HTTPException(403, {message: 'approve apps in the browser, signed in to threepipe cloud'})
        const owner = await appOwner(c, target)
        if (c.req.query('prompt') !== 'consent') {
            const grant = await findGrant(c, user, target, owner) ?? (own ? await makeGrant(c, user, target, owner) : undefined)
            if (grant) return redirectWithKey(c, target, user, grant.id, await grantFolder(c, user.id, grant.id))
        }
        if (silent) return c.redirect(errorUrl(target, 'consent_required'))
        return cardPage(c, consentPage(target, user, owner), {wide: true})
    })

    app.post('/api/v1/connect', async(c) => {
        // a form post with the session cookie: guardRequest (src/auth.ts) already checked it comes from this origin
        const form = await c.req.parseBody()
        const target = appTarget(c, form.return, form.access, form.state)
        const user = await requireUser(c)
        if (user.link) throw new HTTPException(403, {message: 'approve apps in the browser, signed in to threepipe cloud'})
        const owner = await appOwner(c, target)
        const grant = await findGrant(c, user, target, owner) ?? await makeGrant(c, user, target, owner)
        return redirectWithKey(c, target, user, grant.id, await grantFolder(c, user.id, grant.id), 303)
    })

    // teenybase's own sign-out, which takes a request of this origin only; guardRequest (src/auth.ts) checked who asks
    app.post('/api/v1/sign-out', c => app.fetch(new Request(new URL('/api/v1/table/users/auth/logout', c.req.url), {
        method: 'POST', headers: {origin: apiOrigin(c), cookie: c.req.header('cookie') ?? ''}}), c.env, c.executionCtx))
}

interface AppTarget {
    /** `p/<name>`, `d/<handle>/<app>`, `localhost:5173`, ... */
    app: string
    /** the files-host scope the app is served from (to find its owner); none for localhost */
    scope?: string
    /** the return URL without its fragment */
    returnUrl: string
    access: 'app' | 'drive'
    /** sent back as `tp_cloud_state` (see above) */
    state?: string
}

function appTarget(c: Context<CloudEnv>, ret: unknown, access: unknown, state?: unknown): AppTarget {
    if (typeof ret !== 'string' || !ret) throw new HTTPException(400, {message: 'return: the URL of the app page to come back to'})
    if (state !== undefined && state !== '' && (typeof state !== 'string' || !/^[\w-]{8,128}$/.test(state))) throw new HTTPException(400, {message: 'state: 8 to 128 letters, digits, _ and -'})
    if (access !== undefined && access !== '' && access !== 'app' && access !== 'drive') throw new HTTPException(400, {message: 'access is app (default) or drive'})
    const acc = access === 'drive' ? 'drive' : 'app'
    let u: URL
    try {
        u = new URL(ret)
    } catch {
        throw new HTTPException(400, {message: 'return is not a URL'})
    }
    u.hash = ''
    // user:password@ in a URL would hide its real host from a string check (Codex review): never an app page
    if (u.username || u.password) throw new HTTPException(400, {message: 'return must not carry a user name or password'})
    const returnUrl = u.href
    const files = filesOrigin(c.env, apiOrigin(c)) + '/'
    const filesUrl = new URL(files)
    let app: string, scope: string | undefined
    if (u.origin === filesUrl.origin && u.pathname.startsWith(filesUrl.pathname)) {
        let segs: string[]
        try {
            segs = decodeURIComponent(u.pathname.slice(filesUrl.pathname.length)).normalize('NFC').split('/')
        } catch {
            throw new HTTPException(400, {message: 'return is not a valid URL'})
        }
        const n = {s: 2, p: 2, b: 3, d: 3}[segs[0]]
        if (!n || segs.length <= n - 1 || segs.slice(0, n).some(s => !s || s.startsWith('.'))) throw new HTTPException(400, {message: 'return must be an app page under s/, p/, b/ or d/ on the files host'})
        app = scope = segs.slice(0, n).join('/')
    } else if (u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1')) {
        app = `localhost:${u.port || '80'}`
    } else if (u.protocol === 'https:' && (u.hostname === 'threepipe.org' || u.hostname.endsWith('.threepipe.org')) && u.origin !== apiOrigin(c)) {
        // our own apps (the editor, the website); user content is only on the files host, handled above
        app = u.host
    } else if ((u.protocol === 'http:' || u.protocol === 'https:') && u.hostname.endsWith('.localhost')) {
        // *.localhost always resolves to this machine (RFC 6761), e.g. a dev server behind a local proxy
        app = `${u.hostname}:${u.port || (u.protocol === 'https:' ? '443' : '80')}`
    } else {
        throw new HTTPException(400, {message: `return must be a page on ${files}, on threepipe.org or on localhost`})
    }
    const page = scope ? undefined : ownPages(c).find(p => p.host === u.host)
    if (page && returnUrl !== page.href) throw new HTTPException(400, {message: `return: ${u.host} takes its key at ${page.href} only`})
    // nobody is asked there, so the answer has to be one the page can check it asked for
    if (page && !state) throw new HTTPException(400, {message: `state: ${u.host} has to send one`})
    return {app, scope, returnUrl, access: acc, state: typeof state === 'string' && state ? state : undefined}
}

/**
 * The user who serves the app (who uploaded to its scope), or 400 for an unknown app. Localhost: none.
 * Grants are tied to this owner (findGrant): a share that changed hands when shares still expired keeps its old grants out.
 */
async function appOwner(c: Context<CloudEnv>, t: AppTarget): Promise<AppOwner> {
    if (!t.scope) return null
    const row = t.scope.startsWith('d/')
        ? await c.env.PRIMARY_DB.prepare(`SELECT u.id, u.username FROM files f JOIN users u ON u.id = f.owner_id
            WHERE f.bucket = ? AND f.path >= ? AND f.path < ? AND f.deleted_at IS NULL LIMIT 1`)
            .bind(BUCKET, ...prefixRange(t.scope + '/')).first<{id: string, username: string}>()
        : await c.env.PRIMARY_DB.prepare('SELECT u.id, u.username FROM scopes s JOIN users u ON u.id = s.owner_id WHERE s.scope = ?')
            .bind(t.scope).first<{id: string, username: string}>()
    if (!row) throw new HTTPException(400, {message: `no app at ${t.scope}`})
    return row
}

/** The grant for this app, served by this owner, with this access (the whole drive or the app's folder). */
async function findGrant(c: Context<CloudEnv>, user: CloudUser, t: AppTarget, owner: {id: string} | null): Promise<{id: string, scope: string} | undefined> {
    const row = await c.env.PRIMARY_DB.prepare(`SELECT id, scope FROM access_links WHERE owner_id = ? AND app = ? AND app_owner IS ? AND ${t.access === 'drive' ? 'scope = \'*\'' : 'scope != \'*\''}`)
        .bind(user.id, t.app, owner?.id ?? null).first<{id: string, scope: string}>()
    return row ?? undefined
}

/** Lets the app use its folder in the user's drive (or the whole drive): the row that deleting revokes. */
async function makeGrant(c: Context<CloudEnv>, user: CloudUser, t: AppTarget, owner: AppOwner): Promise<{id: string, scope: string}> {
    const grant = {id: crypto.randomUUID(), scope: t.access === 'drive' ? '*' : await appFolder(c, user.id, t.app, owner)}
    // code_hash is required and unique; app grants have no link to copy, so it is the hash of a code nobody keeps
    await c.env.PRIMARY_DB.prepare('INSERT INTO access_links (id, owner_id, name, code_hash, app, scope, app_owner) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(grant.id, user.id, `app ${t.app}`, await sha256Hex(randomCode()), t.app, grant.scope, owner?.id ?? null).run()
    return grant
}

/** Whether the app is one of ours: the key goes to its page, exactly. Never a page on the files host, which anyone can upload. */
const isOwnApp = (c: Context<CloudEnv>, t: AppTarget) => !t.scope && t.access === 'app' && ownPages(c).some(p => p.href === t.returnUrl)

/** Where `provider` signs in, coming back to this request without it. */
function providerUrl(c: Context<CloudEnv>, provider: string): string {
    const back = new URL(c.req.url)
    back.searchParams.delete('provider')
    const next = encodeURIComponent(back.pathname + back.search)
    if (provider === 'github' || provider === 'google' && c.env.GOOGLE_CLIENT_ID) return `/api/v1/table/users/auth/oauth/${provider}?redirect=${next}`
    if (provider === 'dev' && c.env.DEV_LOGIN === 'true') return `/login?redirect=${next}`
    throw new HTTPException(400, {message: 'provider: one of GET /api/v1/sign-in-options, or none for the sign-in page'})
}

async function redirectWithKey(c: Context<CloudEnv>, t: AppTarget, user: CloudUser, grant: string, folder: string, status: 302 | 303 = 302) {
    const key = await mintKey(c, user, grant, isOwnApp(c, t) ? OWN_APP_KEY_SECONDS : APP_KEY_SECONDS)
    touchLink(c, grant)
    const hash = new URLSearchParams({tp_cloud_key: key, tp_cloud_user: user.username, tp_cloud_folder: folder, tp_cloud_api: apiOrigin(c), ...t.state ? {tp_cloud_state: t.state} : {}})
    c.header('cache-control', 'no-store')
    c.header('referrer-policy', 'no-referrer')
    return c.redirect(`${t.returnUrl}#${hash}`, status)
}

/** Back to the app without a key (and with its state) */
const errorUrl = (t: AppTarget, error: 'denied' | 'login_required' | 'consent_required') => t.returnUrl + '#' + new URLSearchParams({tp_cloud_error: error, ...t.state ? {tp_cloud_state: t.state} : {}})

function signInPage(c: Context<CloudEnv>, t: AppTarget) {
    const github = providerUrl(c, 'github')
    const google = c.env.GOOGLE_CLIENT_ID ? `<a class="btn lg" href="${esc(providerUrl(c, 'google'))}">${ICONS.google}Continue with Google</a>` : ''
    const dev = c.env.DEV_LOGIN === 'true' ? `<a class="btn lg" href="${esc(providerUrl(c, 'dev'))}">Local sign-in (development)</a>` : ''
    return `<h1>Sign in to continue</h1>
<p><code>${esc(t.app)}</code> wants to use your threepipe cloud drive. Sign in first.</p>
<div class="stack"><a class="btn dark lg" href="${esc(github)}">${ICONS.github}Continue with GitHub</a>${google}${dev}
<a class="btn ghost lg" href="${esc(errorUrl(t, 'denied'))}">Cancel</a></div>`
}

function consentPage(t: AppTarget, user: CloudUser, owner: AppOwner) {
    const folder = t.access === 'drive' ? 'your whole drive' : `Apps/${appLabel(t.app, owner)}`
    const who = owner ? `served by <b>@${esc(owner.username)}</b> at <code>${esc(t.returnUrl)}</code>` : `running on your computer at <code>${esc(t.returnUrl)}</code>`
    const what = t.access === 'drive'
        ? '<b>All files in your drive</b>, including the files of other apps'
        : `The files in <b>${esc(folder)}</b>`
    return `<h1>Connect ${esc(t.app)}?</h1>
<p>The app ${who} wants to read, write, share and delete:</p>
<div class="scope${t.access === 'drive' ? ' all' : ''}">${ICONS.folder}<span>${what}</span></div>
<p>It cannot use anything else in your account. Remove access any time in <a href="/account">Apps &amp; keys</a>.</p>
<form method="post" action="/api/v1/connect"><input type="hidden" name="return" value="${esc(t.returnUrl)}"><input type="hidden" name="access" value="${t.access}">${t.state ? `<input type="hidden" name="state" value="${esc(t.state)}">` : ''}
<div class="row"><a class="btn lg" href="${esc(errorUrl(t, 'denied'))}">Cancel</a><button type="submit" class="primary lg">Allow</button></div></form>
<p class="foot">Signed in as @${esc(user.username)}</p>`
}
