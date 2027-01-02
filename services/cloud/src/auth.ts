import type {Context} from 'hono'
import {getCookie} from 'hono/cookie'
import {HTTPException} from 'hono/http-exception'
import type {CloudEnv} from './env'
import type {UserLimits} from './limits'
import {HANDLE_FREE, HandlePending, isRandomHandle} from './handle'
import {limitApi} from './rateLimit'

export type Role = 'member' | 'staff' | 'admin'

export interface CloudUser {
    id: string
    username: string
    email: string
    role: Role
    /** a Google sign-up that has not picked its handle yet (src/handle.ts): only HANDLE_FREE routes */
    handlePending: boolean
    /** the handle is the random one of a sign-in from one of our own apps: they may still pick one, once (src/handle.ts) */
    handleRandom: boolean
    /** the user's own limits (user_limits), where an admin set them */
    limits: UserLimits
    /** id of the access link when the request uses an access key (src/access.ts) or an app key (src/connect.ts) */
    link?: string
    /** the access link's name (what it was made for: "codex website", "game agent") */
    linkName?: string
    /** app keys only: the app (`p/<name>`, `localhost:5173`, ...) */
    app?: string
    /** app keys only: the id of the drive folder the key may use (and below it), or `*` for the whole drive; nothing else */
    scope?: string
}

/**
 * The owner of an upload scope (`s/<slug>`, `b/<repo>/<ref>`, `p/<name>`, an a/ folder `a/<id>`) as read with the user, or
 * null when unclaimed. An a/ folder's row has its manifest (src/assetFolders.ts).
 */
export interface ScopeRow {owner: string, manifest?: string}

export const isStaff = (u: CloudUser) => u.role === 'staff' || u.role === 'admin'

/** Records when a link (an access link or an app grant) was last used, after the response. */
export const touchLink = (c: Context<CloudEnv>, id: string) =>
    c.executionCtx.waitUntil(c.env.PRIMARY_DB.prepare('UPDATE access_links SET last_used = ? WHERE id = ?').bind(new Date().toISOString(), id).run())

/** Whether the request carries a key (Authorization) or the session cookie. */
export function hasSession(c: Context<CloudEnv>): boolean {
    const name = c.get('$db').settings.authCookie?.name
    return !!(c.req.header('Authorization') || c.req.header('X-Authorization') || name && getCookie(c, name))
}

/**
 * The signed-in user of a request (teenybase session JWT, cookie, or access key), or a 401.
 * An access key carries `meta.link`: the link must still exist, so deleting the link revokes the key here.
 * The link row (not the JWT) says whether it is an app key and which folder it may use.
 * A session must still exist too ({@link sessionKey}), so signing out ends it.
 */
export async function requireUser(c: Context<CloudEnv>): Promise<CloudUser> {
    return (await requireUserAndScope(c)).user
}

/**
 * requireUser, and the owner of the upload scope `uploadScope` in the same D1 query (src/uploads.ts): one read per request.
 */
export async function requireUserAndScope(c: Context<CloudEnv>, uploadScope?: string): Promise<{user: CloudUser, scopeRow: ScopeRow | null}> {
    const cached = c.get('cloudUser')
    if (cached && !uploadScope) return {user: cached, scopeRow: null}
    const db = c.get('$db')
    await db.initAuth()
    const auth = db.auth
    if (!auth.uid || auth.cid !== 'users') throw new HTTPException(401, {message: 'sign in, or send an access key (Authorization: Bearer <key>)'})
    const link = typeof auth.meta?.link === 'string' ? auth.meta.link as string : undefined
    // one query: the user, its limits, (a key) its link and (an upload) the scope's owner
    const row = await c.env.PRIMARY_DB.prepare(`SELECT u.id, u.username, u.email, u.role, u.handle_set, l.drive_quota, l.projects, l.reports_daily,
                (SELECT 1 FROM _ddb_internal_kv WHERE key = ?4) AS session, a.id AS link_id, a.name AS link_name, a.app, a.scope, a.last_used, s.owner_id AS scope_owner, s.manifest AS scope_manifest
            FROM users u LEFT JOIN user_limits l ON l.user_id = u.id LEFT JOIN access_links a ON a.id = ?1 AND a.owner_id = u.id
                LEFT JOIN scopes s ON s.scope = ?3
            WHERE u.id = ?2`).bind(link ?? null, auth.uid, uploadScope ?? null, sessionKey(auth) ?? null)
        .first<{session: number | null, id: string, username: string, email: string, role: string | null, handle_set: string | null, link_id: string | null, link_name: string | null, app: string | null, scope: string | null,
            last_used: string | null, scope_owner: string | null, scope_manifest: string | null} & {[k in keyof UserLimits]: number | null}>()
    if (!row) throw new HTTPException(401, {message: 'unknown user'})
    if (link && !row.link_id) throw new HTTPException(401, {message: 'access link revoked'})
    if (!link && !row.session) throw new HTTPException(401, {message: 'signed out: sign in again'})
    // last used: written at most once a day per link, not on every request
    if (link && (!row.last_used || Date.parse(row.last_used) < Date.now() - 86_400_000)) touchLink(c, link)
    const scopeRow = row.scope_owner ? {owner: row.scope_owner, ...row.scope_manifest !== null ? {manifest: row.scope_manifest} : {}} : null
    if (cached) return {user: cached, scopeRow}
    const app = row.app ?? undefined, scope = row.scope ?? undefined
    // an admin sets role 'blocked' (admin panel or API) to stop an account; its files stay, owned by it (files.owner_id)
    if (row.role === 'blocked') throw new HTTPException(403, {message: 'this account is blocked'})
    const role: Role = row.role === 'admin' || row.role === 'staff' ? row.role : 'member'
    const limits: UserLimits = {}
    for (const k of ['drive_quota', 'projects', 'reports_daily'] as const) if (row[k] !== null) limits[k] = row[k]
    const user: CloudUser = {id: row.id, username: row.username, email: row.email, role, handlePending: !row.handle_set, handleRandom: !!row.handle_set && isRandomHandle(row.username), limits, link, ...row.link_name ? {linkName: row.link_name} : {}, app, scope}
    if (user.handlePending && !HANDLE_FREE.test(c.req.path)) throw new HandlePending()
    c.set('cloudUser', user)
    return {user, scopeRow}
}

/**
 * Where teenybase keeps the session of a sign-in (its key-value table), or undefined for an access or app key. Its sign-out
 * deletes the row, and nothing else does: the row's `expiry` is that of a refresh token, which we don't use, and the JWT's
 * own `exp` ends the session.
 */
const sessionKey = (auth: {uid?: string | null, sid?: string | null}) => auth.sid ? `@session_users${auth.uid}_${auth.sid}` : undefined

/** The page of each of our own apps that takes its key (OWN_APPS, src/connect.ts). */
export const ownPages = (c: Context<CloudEnv>) => (c.env.OWN_APPS || '').split(',').filter(p => p).map(p => new URL(p))

/** 403 for an app key outside the drive routes (they check the folder themselves, src/drive.ts). */
export function assertScope(user: CloudUser) {
    if (user.scope) throw new HTTPException(403, {message: 'an app key can only use the drive'})
}

/**
 * The factory's page (FACTORY_HOST, src/factory.ts) has an app key too. It is a person who pressed a button there, and may use the
 * routes of projects and the factory, which call this; the key of any other app is a 403.
 */
export function assertProjects(c: Context<CloudEnv>, user: CloudUser) {
    if (user.scope && !isFactoryPage(c, user)) throw new HTTPException(403, {message: 'an app key cannot use projects'})
}

const isFactoryPage = (c: Context<CloudEnv>, user: CloudUser) => ownPages(c).some(p => p.hostname === c.env.FACTORY_HOST && p.host === user.app)

/** Whether a person asks (a session, or the factory's page), not an agent with the key of its access link. The key says so, never the request. */
export const isPerson = (c: Context<CloudEnv>, user: CloudUser) => !user.link || isFactoryPage(c, user)

/** A key that acts as the user while the access link `linkId` exists (src/access.ts, src/connect.ts). */
export async function mintKey(c: Context<CloudEnv>, user: {id: string, email: string}, linkId: string, seconds: number): Promise<string> {
    const db = c.get('$db')
    const secret = await db.secretResolver.resolve('$JWT_SECRET_USERS')
    return db.jwt.createJwtToken({id: user.id, sub: user.email, cid: 'users', verified: true, meta: {link: linkId}}, secret, seconds)
}

/** Our routes: they call requireUser and check scopes themselves. Everything else under /api/ is teenybase. */
const OWN_ROUTES = /^\/api\/v1\/(uploads|access|access-links|connect|sign-out|drive|buckets|projects|me|handle|sign-in-options|catalog|assets|invites|findings|folders|factory)(\/|$)/
/**
 * teenybase's password accounts: local development only (DEV_LOGIN). Elsewhere accounts come from GitHub and Google,
 * which sign in to the account with the same email, so a password sign-up with someone's email would be waiting for them.
 */
const PASSWORD_ROUTES = /^\/api\/v1\/table\/users\/(insert|auth\/(sign-up|login-password|change-password|request-password-reset|confirm-password-reset))$/

/**
 * Runs before every route (teenybase's onRequest hook):
 * - CSRF: a request that changes something with the session cookie (no Authorization header) must come from this origin.
 *   The cookie is SameSite=Lax, and files.threepipe.org is the same site, so Lax alone does not stop it. Our own apps may
 *   sign the person out (src/connect.ts).
 * - A session that was signed out no longer works on teenybase's routes either (ours: requireUser).
 * - Password accounts only with DEV_LOGIN (PASSWORD_ROUTES).
 * - Access and app keys never use teenybase's own routes (one could set a password there and become a session that
 *   outlives its link): our routes are their API.
 * - Request rates (src/rateLimit.ts): logged, or a 429 in enforce mode.
 */
export async function guardRequest(c: Context<CloudEnv>): Promise<Response | undefined> {
    const url = new URL(c.req.url)
    if (!url.pathname.startsWith('/api/')) return
    if (PASSWORD_ROUTES.test(url.pathname) && c.env.DEV_LOGIN !== 'true') throw new HTTPException(404, {message: 'not found'})
    const db = c.get('$db')
    const header = !!(c.req.header('Authorization') || c.req.header('X-Authorization'))
    const cookieName = db.settings.authCookie?.name
    const cookie = !!cookieName && !!getCookie(c, cookieName)
    const origins = [url.origin, ...url.pathname === '/api/v1/sign-out' ? ownPages(c).map(p => p.origin) : []]
    if (!header && cookie && !['GET', 'HEAD', 'OPTIONS'].includes(c.req.method) && !origins.includes(c.req.header('origin') ?? ''))
        throw new HTTPException(403, {message: 'cross-origin request with the session cookie'})
    const limited = await limitApi(c)
    if (limited) return limited
    if (OWN_ROUTES.test(url.pathname) || !header && !cookie) return
    await db.initAuth()
    if (typeof db.auth?.meta?.link === 'string') throw new HTTPException(403, {message: 'a key works on /api/v1/uploads, /drive and the routes in its agents.md'})
    const session = db.auth?.cid === 'users' ? sessionKey(db.auth) : undefined
    if (session && !url.pathname.endsWith('/auth/logout') && !await c.env.PRIMARY_DB.prepare('SELECT 1 FROM _ddb_internal_kv WHERE key = ?').bind(session).first())
        throw new HTTPException(401, {message: 'signed out: sign in again'})
}
