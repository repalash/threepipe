import type {Context, Hono} from 'hono'
import type {CloudEnv} from './env'
import {apiOrigin, filesOrigin} from './env'
import {assertScope, requireUser} from './auth'
import {driveUsage} from './drive'
import {driveQuota} from './limits'
import UI_CSS from './page/ui.css'
import UI_SCRIPT from './page/ui.client.js'
import DRIVE from './page/drive.html'
import DRIVE_SCRIPT from './page/drive.client.js'
import REPORTS from './page/reports.html'
import REPORTS_SCRIPT from './page/reports.client.js'
import FINDINGS from './page/findings.html'
import FINDINGS_SCRIPT from './page/findings.client.js'
import FILES from './page/files.html'
import FILES_SCRIPT from './page/files.client.js'
import FILES_CSS from './page/files.css'
import ACCOUNT from './page/account.html'
import ACCOUNT_SCRIPT from './page/account.client.js'
import INVITE from './page/invite.html'
import INVITE_SCRIPT from './page/invite.client.js'
import FAVICON from './page/favicon.svg' // the threepipe logo (website/public/logo.svg)
import LOADER from './page/loader.svg'
import LOGO_OUTLINE from './page/logo-outline.svg'

/** The project the pages' own "Report a problem" goes to (made by staff; the button shows once it exists). */
export const FEEDBACK_PROJECT = 'threepipe'

const HEADERS = {
    'cache-control': 'no-cache',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'x-frame-options': 'DENY',
    'content-security-policy': 'default-src \'none\'; script-src \'self\'; style-src \'self\'; img-src \'self\' blob:; connect-src \'self\'; base-uri \'none\'; form-action \'none\'; frame-ancestors \'none\'',
}
const html = {'content-type': 'text/html; charset=utf-8', ...HEADERS}
const js = {'content-type': 'text/javascript; charset=utf-8', ...HEADERS}
const css = {'content-type': 'text/css; charset=utf-8', ...HEADERS}
// a picture with a <style> of its own (loader.svg): opened as a page it has to run it
const svg = {'content-type': 'image/svg+xml', 'x-content-type-options': 'nosniff', 'content-security-policy': 'default-src \'none\'; style-src \'unsafe-inline\''}

export const sha256 = async(text: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
const etags = new Map<string, Promise<string>>()
/** A strong ETag of a text, once per text and Worker instance (the pages and scripts change only with a deploy) */
export const etagOf = (text: string) => {
    let e = etags.get(text)
    if (!e) etags.set(text, e = sha256(text).then(h => '"' + [...h.slice(0, 12)].map(b => b.toString(16).padStart(2, '0')).join('') + '"'))
    return e
}

/**
 * A page or one of its scripts: `no-cache` (a browser asks again on each visit) with an ETag, so the answer is a 304
 * without the body when it has not changed.
 */
export async function revalidated(c: Context<CloudEnv>, body: string, headers: Record<string, string>, etag?: string) {
    etag ??= await etagOf(body)
    const h = {...headers, 'cache-control': 'no-cache', etag}
    const sent = c.req.header('if-none-match')
    if (sent && sent.split(',').some(t => t.trim().replace(/^W\//, '') === etag)) return c.body(null, 304, h)
    return c.body(body, 200, h)
}

/**
 * The pages on the API host, with the session cookie: the drive (src/drive.ts), the reports of your projects
 * (src/projects.ts), the findings (staff, src/findings.ts), the files (staff, src/fileList.ts), the account (connected apps and access links, src/access.ts;
 * staff also see the invites) and an invite's page (src/invites.ts). One look for all of them, also the server-rendered cards (the consent page,
 * src/connect.ts, and the local sign-in, src/devLogin.ts): /ui.css, the clean colour mode of @threepipe/plugin-tweakpane.
 */
export function pageRoutes(app: Hono<CloudEnv>) {
    app.get('/ui.css', c => revalidated(c, UI_CSS, css))
    app.get('/ui.js', c => revalidated(c, UI_SCRIPT, js))
    app.get('/favicon.svg', c => c.body(FAVICON, 200, {'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=86400', 'x-content-type-options': 'nosniff'}))
    app.get('/loader.svg', c => revalidated(c, LOADER, svg)) // the loading state (ui.client.js wait)
    app.get('/logo-outline.svg', c => revalidated(c, LOGO_OUTLINE, svg)) // a picture that is not there yet
    app.get('/favicon.ico', c => c.redirect('/favicon.svg', 301)) // what a browser asks for on a page without an icon link (the API's JSON)
    app.get('/drive', c => c.body(DRIVE, 200, html))
    app.get('/drive/page.js', c => c.body(DRIVE_SCRIPT, 200, js))
    app.get('/reports', c => c.body(REPORTS, 200, html))
    app.get('/reports/page.js', c => c.body(REPORTS_SCRIPT, 200, js))
    app.get('/findings', c => c.body(FINDINGS, 200, html))
    app.get('/findings/page.js', c => c.body(FINDINGS_SCRIPT, 200, js))
    // the files page shows pictures, videos and (in a sandboxed frame) pages from the files host; locally that is this origin
    app.get('/files', c => {
        const files = filesOrigin(c.env, apiOrigin(c)), from = c.env.FILES_HOST ? files : '\'self\''
        return c.body(FILES.replace('<meta name="files" content="">', () => `<meta name="files" content="${files}">`), 200, {...html,
            'content-security-policy': HEADERS['content-security-policy'].replace('img-src \'self\'', () => `img-src 'self'${c.env.FILES_HOST ? ' ' + files : ''}`)
                + `; media-src ${from}; frame-src ${from}`})
    })
    app.get('/files/page.js', c => revalidated(c, FILES_SCRIPT, js))
    app.get('/files/page.css', c => revalidated(c, FILES_CSS, css))
    app.get('/', c => c.redirect('/drive', 302))
    app.get('/account', c => c.body(ACCOUNT, 200, html))
    app.get('/account/page.js', c => c.body(ACCOUNT_SCRIPT, 200, js))
    app.get('/invite', c => c.body(INVITE, 200, html)) // /invite#<code> (src/invites.ts)
    app.get('/invite/page.js', c => c.body(INVITE_SCRIPT, 200, js))

    /** The signed-in user, for the pages' side bar: handle, name, role, the drive's use of its quota, where feedback goes. */
    app.get('/api/v1/me', async c => {
        const user = await requireUser(c)
        assertScope(user)
        const [row, feedback, {used}] = await Promise.all([
            c.env.PRIMARY_DB.prepare('SELECT name FROM users WHERE id = ?').bind(user.id).first<{name: string | null}>(),
            c.env.PRIMARY_DB.prepare('SELECT 1 FROM projects WHERE slug = ?').bind(FEEDBACK_PROJECT).first(),
            driveUsage(c, user.id),
        ])
        return c.json({username: user.username, handle_pending: user.handlePending, handle_random: user.handleRandom, name: row?.name || user.username, role: user.role,
            drive: {used, quota: driveQuota(user)}, feedback: feedback ? FEEDBACK_PROJECT : null})
    })
}

// ---- server-rendered cards ----

export const esc = (s: string) => s.replace(/[&<>"']/g, ch => `&#${ch.charCodeAt(0)};`)

const icon = (paths: string) => `<svg class="i" viewBox="0 0 16 16" aria-hidden="true">${paths}</svg>`
/** The few icons of the cards (the pages draw theirs in ui.client.js). */
export const ICONS = {
    cube: icon('<path d="M8 1.8 13.5 5v6L8 14.2 2.5 11V5z"/><path d="M2.5 5 8 8.2 13.5 5M8 8.2v6"/>'),
    folder: icon('<path d="M2 4.5c0-.8.7-1.5 1.5-1.5h3l1.5 1.5h4.5c.8 0 1.5.7 1.5 1.5v5.5c0 .8-.7 1.5-1.5 1.5h-9c-.8 0-1.5-.7-1.5-1.5z"/>'),
    google: icon('<g transform="scale(.3333)" stroke="none"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></g>'),
    github: icon('<path fill="currentColor" stroke="none" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"/>'),
}

/**
 * A page with one card in the middle (`body` is HTML: escape what goes in it). No scripts; styles from /ui.css only.
 * Referrer same-origin, not no-referrer: with no-referrer the browser sends `Origin: null` on a form post, and
 * guardRequest rejects it. `formAction` limits where its form may post (none: the consent form redirects to the app,
 * and Chrome applies form-action to that redirect too).
 */
export function cardPage(c: Context<CloudEnv>, body: string, o: {wide?: boolean, formAction?: string} = {}) {
    return c.html(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>threepipe cloud</title><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/ui.css"></head>
<body><div class="center"><div class="card${o.wide ? ' wide' : ''}"><div class="brand"><span class="mark">${ICONS.cube}</span>threepipe cloud</div>${body}</div></div></body></html>`, 200, {
        'cache-control': 'no-store',
        'x-frame-options': 'DENY',
        'content-security-policy': `default-src 'none'; style-src 'self'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'${o.formAction ? `; form-action ${o.formAction}` : ''}`,
        'referrer-policy': 'same-origin',
    })
}
