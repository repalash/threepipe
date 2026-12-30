import type {Hono} from 'hono'
import type {SignInHook} from 'teenybase/worker'
import {HTTPException} from 'hono/http-exception'
import {requireUser} from './auth'
import {CloudEnv, jsonBody} from './env'

/**
 * The handle (`users.username`) is in the drive's URLs (`d/<handle>/…`), so it is picked once, by the user:
 * - GitHub gives its login: it is the handle (in lower case) of an account the GitHub sign-in made, when it is not
 *   reserved or taken in another case; else the user chooses one, as below. A password account (local development)
 *   named it at sign-up: `handle_set` is written when they sign in.
 * - A Google sign-up has no username (teenybase makes one from the email). Until the user picks one (`handle_set`
 *   empty), every route but these answers 403 `{handle: true}` and the pages show "Choose your handle":
 *
 *   GET  /api/v1/me                    → … `handle_pending: true`, `username` (the suggestion); `handle_random: true` (below)
 *   POST /api/v1/handle {handle}       → the handle is set (only while it is pending, or random)
 *   GET  /api/v1/sign-in-options       → {google, dev}: the buttons of the sign-in cards
 *
 * Someone who signs in from one of our own apps (OWN_APPS, src/connect.ts) came to use that app, not threepipe cloud: they are
 * not asked, and get a handle made of random letters ({@link giveHandle}), which says nothing about them in a shared link. They may
 * pick their own once, on the account page: a handle of that form is always one we gave ({@link isRandomHandle}). What they saved until then stays at its URLs: each drive
 * item keeps the handle it was made under (`drive_items.handle`), and nobody else can take a `user-…` handle.
 */

const HANDLE = /^[a-z][a-z0-9_-]{2,31}$/
/** Names that would look like ours: anything starting with threepipe, and a few exact ones; and the random ones, whose old links must not become another's. */
const RESERVED = /^(threepipe.*|user-.*|admin|staff|root|api|www|cloud|files|support|help|null|undefined)$/

/** Routes a user whose handle is pending may use: a vote or a like shows no name (catalog/assets: the list of
 * their likes; what else asks for a user there is for staff). */
export const HANDLE_FREE = /^\/api\/v1\/(me|handle|sign-in-options|catalog\/(pair|sets|votes|choices|likes(\/[^/]+\/[^/]+)?|assets))$/

/** The 403 of a user whose handle is pending; the pages show "Choose your handle" on it. */
export class HandlePending extends HTTPException {
    constructor() {
        super(403, {res: Response.json({code: 403, message: 'choose your handle first (POST /api/v1/handle)', handle: true}, {status: 403})})
    }
}

/**
 * teenybase's sign-in hook (db.onSignIn, src/index.ts): a password sign-up or sign-in (local development) keeps the
 * handle typed at sign-up; an account a GitHub sign-in made takes the GitHub login, under the rules of /handle (lower
 * case, not reserved, not taken in another case). Anyone else (Google, a login that does not fit) picks one on the card.
 */
export const setHandleOnSignIn = (env: CloudflareBindings): SignInHook<CloudEnv> => async({provider, created, user, external}) => {
    const db = env.PRIMARY_DB, now = new Date().toISOString()
    if (provider === 'password') {
        await db.prepare('UPDATE users SET handle_set = ? WHERE id = ? AND handle_set IS NULL').bind(now, user.id).run()
        return
    }
    if (provider !== 'github' || !created) return
    const handle = String(external?.username ?? '').toLowerCase()
    if (!HANDLE.test(handle) || RESERVED.test(handle)) return
    try {
        // not taken in another case (the unique index only sees the exact case)
        await db.prepare(`UPDATE users SET username = ?1, handle_set = ?2 WHERE id = ?3 AND handle_set IS NULL
                AND NOT EXISTS (SELECT 1 FROM users WHERE lower(username) = ?1 AND id != ?3)`).bind(handle, now, user.id).run()
    } catch (e) {
        if (!/UNIQUE/.test(String(e))) throw e // taken meanwhile: the user picks one
    }
}

const RANDOM_LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789'
const RANDOM = new RegExp(`^user-[${RANDOM_LETTERS}]{8}$`)
/** Whether a handle is one {@link giveHandle} made: nobody can pick a `user-…` one (RESERVED). */
export const isRandomHandle = (handle: string) => RANDOM.test(handle)

/** Sets a random handle (`user-k3x9q2mf`) for a user who has none yet. */
export async function giveHandle(env: CloudflareBindings, userId: string) {
    for (let attempt = 0; attempt < 3; attempt++) {
        const handle = 'user-' + Array.from(crypto.getRandomValues(new Uint8Array(8)), b => RANDOM_LETTERS[b % RANDOM_LETTERS.length]).join('')
        try {
            await env.PRIMARY_DB.prepare('UPDATE users SET username = ?, handle_set = ? WHERE id = ? AND handle_set IS NULL')
                .bind(handle, new Date().toISOString(), userId).run()
            return
        } catch (e) {
            if (!/UNIQUE/.test(String(e))) throw e
        }
    }
    throw new Error('no free handle')
}

export function handleRoutes(app: Hono<CloudEnv>) {
    app.get('/api/v1/sign-in-options', c => c.json({google: !!c.env.GOOGLE_CLIENT_ID, dev: c.env.DEV_LOGIN === 'true'}))

    app.post('/api/v1/handle', async c => {
        const user = await requireUser(c)
        if (user.scope || user.link) throw new HTTPException(403, {message: 'sign in on the page to choose your handle'})
        if (!user.handlePending && !user.handleRandom) throw new HTTPException(409, {message: 'your handle is set; it cannot change'})
        const body = await jsonBody<{handle?: string}>(c)
        const handle = String(body.handle ?? '').trim()
        if (!HANDLE.test(handle)) throw new HTTPException(400, {message: '3 to 32 lower-case letters, digits, - or _, starting with a letter'})
        if (RESERVED.test(handle)) throw new HTTPException(400, {message: `${handle} is reserved`})
        const taken = await c.env.PRIMARY_DB.prepare('SELECT 1 FROM users WHERE lower(username) = ? AND id != ?').bind(handle, user.id).first()
        if (taken) throw new HTTPException(409, {message: `${handle} is taken`})
        try {
            const db = c.env.PRIMARY_DB
            const [, r] = await db.batch([
                // items from before their handle was stored stay under the random one
                db.prepare('UPDATE drive_items SET handle = ?2 WHERE owner_id = ?1 AND handle IS NULL AND EXISTS (SELECT 1 FROM users WHERE id = ?1 AND username = ?2)').bind(user.id, user.username),
                db.prepare('UPDATE users SET username = ?, handle_set = ? WHERE id = ? AND username = ?').bind(handle, new Date().toISOString(), user.id, user.username),
            ])
            if (!r.meta.changes) throw new HTTPException(409, {message: 'your handle is set; it cannot change'})
        } catch (e) {
            if (/UNIQUE/.test(String(e))) throw new HTTPException(409, {message: `${handle} is taken`})
            throw e
        }
        return c.json({username: handle})
    })
}

