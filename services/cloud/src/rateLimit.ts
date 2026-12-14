import type {Context} from 'hono'
import type {CloudEnv} from './env'
import {ipSender, redactLog} from './env'
import {hasSession} from './auth'

/**
 * Request rates, with Workers Rate Limiting bindings (wrangler.jsonc `ratelimits`: the limit per 60 s, counted in each
 * Cloudflare location, approximate: https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/).
 * Responses served from the edge cache never run the Worker, so they never count.
 *
 *   FILES_RL      the files host, and asset links (/api/v1/assets/...)     per IP (IPv6: its /64)
 *   PUBLIC_DB_RL  anonymous requests to /api/ (the table API, the catalog)   per IP
 *   USER_RL       signed-in requests to /api/ (cookie or key)               per user
 *   STAFF_RL      staff and admins, once USER_RL is used up (600 + 5400: 10x a member's)
 *   AUTH_RL       sign-in with GitHub/Google, POST /access/key, POST /invites/redeem   per IP, as well as the above
 *   REPORT_RL     POST /projects/<slug>/reports                             per user, or per IP, as well as the above
 *
 * The admin token (ADMIN_SERVICE_TOKEN, the admin panel) has no limit: the catalog scripts read thousands of rows with it.
 * RATE_LIMITS (wrangler.jsonc vars): `log` (default) writes a `rate_limit` log line for each request over a limit and lets
 * it through; `enforce` answers it with 429 and Retry-After.
 */
export type RateBinding = 'FILES_RL' | 'PUBLIC_DB_RL' | 'USER_RL' | 'STAFF_RL' | 'AUTH_RL' | 'REPORT_RL'

/** Every binding's period (wrangler.jsonc): what Retry-After says. */
const PERIOD_SECONDS = 60

/** Who an anonymous request is: its IP, the /64 of an IPv6 address. */
export const clientIp = (req: Request) => 'ip:' + ipSender(req.headers.get('cf-connecting-ip') || 'unknown')

/** Whether `key` is over the binding's limit. No binding, or a failing one, never stops a request. */
async function over(env: CloudflareBindings, binding: RateBinding, key: string): Promise<boolean> {
    const limiter = env[binding] as RateLimit | undefined
    if (!limiter) return false
    try {
        return !(await limiter.limit({key})).success
    } catch (e) {
        console.error(redactLog(JSON.stringify({rate_limit_error: binding, error: String(e)})))
        return false
    }
}

/**
 * Checks the limits in order. One over its limit is logged; in enforce mode the request gets a 429 (`no-store`: never
 * cached; CORS: a page sees the status), in log mode the next limits still count. Undefined: go on.
 */
export async function checkLimits(c: Context<CloudEnv>, checks: [RateBinding, string][], uid?: string): Promise<Response | undefined> {
    for (const check of checks) {
        let [binding] = check
        const key = check[1]
        if (!await over(c.env, binding, key)) continue
        // staff and admins: the rest of their 10x on STAFF_RL (the role is read only when USER_RL is used up)
        if (binding === 'USER_RL' && uid && await isStaffUser(c, uid)) {
            binding = 'STAFF_RL'
            if (!await over(c.env, binding, key)) continue
        }
        const enforce = (c.env.RATE_LIMITS as string) === 'enforce' // typed as the literal in wrangler.jsonc
        console.warn(redactLog(JSON.stringify({rate_limit: binding, mode: enforce ? 'enforce' : 'log', who: key.startsWith('ip:') ? 'ip' : key,
            method: c.req.method, path: c.req.path, ray: c.req.header('cf-ray')})))
        if (!enforce) continue // log mode: the other limits still count (and log)
        return c.json({message: 'too many requests: wait a minute and try again'}, 429, {
            'retry-after': String(PERIOD_SECONDS), 'cache-control': 'no-store', 'access-control-allow-origin': '*',
        })
    }
}

/** The role of a user, for STAFF_RL: one read when a user is over USER_RL, then kept 5 minutes in this isolate. */
const roles = new Map<string, {staff: boolean, at: number}>()
async function isStaffUser(c: Context<CloudEnv>, uid: string): Promise<boolean> {
    const known = roles.get(uid)
    if (known && known.at > Date.now() - 300_000) return known.staff
    const row = await c.env.PRIMARY_DB.prepare('SELECT role FROM users WHERE id = ?').bind(uid).first<{role: string | null}>()
    const staff = row?.role === 'staff' || row?.role === 'admin'
    if (roles.size > 10_000) roles.clear()
    roles.set(uid, {staff, at: Date.now()})
    return staff
}

const SIGN_IN = /^\/api\/v1\/table\/users\/auth\/oauth\//
const REPORT = /^\/api\/v1\/projects\/[^/]+\/reports$/
/** asset links (src/catalog.ts): apps load files through them, so they count as file requests, not database reads */
const ASSET_LINK = /^\/api\/v1\/assets\//
/** Routes that take a code (an access link's, an invite's): AUTH_RL per IP. */
const CODE_POSTS = ['/api/v1/access/key', '/api/v1/invites/redeem']

/**
 * The limits of a request to /api/ (from guardRequest, src/auth.ts): who it is from the session's JWT, no database read.
 * A key or a cookie that does not verify counts as anonymous (the route then answers 401).
 */
export async function limitApi(c: Context<CloudEnv>): Promise<Response | undefined> {
    const db = c.get('$db')
    if (hasSession(c)) await db.initAuth().catch(() => undefined)
    const auth = db.auth
    if (auth?.admin) return // the admin token or the admin panel
    const uid = auth?.uid && auth.cid === 'users' ? auth.uid : undefined
    const ip = clientIp(c.req.raw)
    const path = c.req.path, method = c.req.method
    const checks: [RateBinding, string][] = []
    if (SIGN_IN.test(path) || method === 'POST' && CODE_POSTS.includes(path)) checks.push(['AUTH_RL', ip])
    if (method === 'POST' && REPORT.test(path)) checks.push(['REPORT_RL', uid ? 'user:' + uid : ip])
    checks.push(uid ? ['USER_RL', 'user:' + uid] : ASSET_LINK.test(path) ? ['FILES_RL', ip] : ['PUBLIC_DB_RL', ip])
    return checkLimits(c, checks, uid)
}
