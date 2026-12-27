import type {Context} from 'hono'
import type {$Env} from 'teenybase/worker'
import type {CloudUser} from './auth'

export type CloudEnv = $Env<CloudflareBindings, {cloudUser?: CloudUser, /** a part upload's staging object (src/parts.ts), deleted after the request */ partsStaging?: string}>

/** sha256 of a string, lowercase hex */
export async function sha256Hex(s: string | ArrayBuffer): Promise<string> {
    const data = typeof s === 'string' ? new TextEncoder().encode(s) : s
    return hex(await crypto.subtle.digest('SHA-256', data))
}

export const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('')

export const base64url = (buf: ArrayBuffer | Uint8Array) =>
    btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

/** URL-safe random string of `bytes` random bytes */
export function randomCode(bytes = 24): string {
    return base64url(crypto.getRandomValues(new Uint8Array(bytes)))
}

/**
 * Who sent a request, for the rate limits (src/rateLimit.ts) and the report caps (src/reports.ts): an IPv4 address as it
 * is; an IPv6 address by its /64 (one home or one server gets that much), except the forms that carry one IPv4 client,
 * keyed like that IPv4 address (their /64 would put every such client under one key):
 * - IPv4-mapped `::ffff:a.b.c.d` (also written `::ffff:0102:0304`), SIIT `::ffff:0:a.b.c.d`, IPv4-compatible `::a.b.c.d`
 *   (not `::` or `::1`: an address in 0.0.0.0/8 is no client);
 * - NAT64 `64:ff9b::a.b.c.d` (RFC 6052 well-known prefix);
 * - Teredo `2001:0::/32` (RFC 4380): the client's public IPv4, inverted, in the last 32 bits (the /64 is the Teredo server's).
 * - 6to4 `2002::/16` (RFC 3056): the site's IPv4 in bits 16-47; that IPv4 has the whole /48 (65,536 /64s).
 * Local-use NAT64 `64:ff9b:1::/48` (RFC 8215): the operator picks the prefix length (/48 to /96), so where the IPv4
 * address sits is not known; the whole address is the key (one per IPv4 client of the translator).
 * Upper case and a zone id (`%eth0`) don't change the key. Anything that does not parse is its own key, as it is.
 */
export function ipSender(ip: string): string {
    ip = ip.trim().toLowerCase().replace(/%.*$/, '')
    if (!ip.includes(':')) return ip
    const g = ipv6Groups(ip)
    if (!g) return ip
    const v4 = (hi: number, lo: number) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`
    const zero = (from: number, to: number) => g.slice(from, to).every(x => x === 0)
    if (zero(0, 5) && (g[5] === 0xffff || g[5] === 0 && g[6] >> 8 !== 0)) return v4(g[6], g[7])
    if (zero(0, 4) && g[4] === 0xffff && g[5] === 0) return v4(g[6], g[7])
    if (g[0] === 0x64 && g[1] === 0xff9b && zero(2, 6)) return v4(g[6], g[7])
    if (g[0] === 0x64 && g[1] === 0xff9b && g[2] === 1) return g.map(x => x.toString(16)).join(':')
    if (g[0] === 0x2001 && g[1] === 0) return v4(g[6] ^ 0xffff, g[7] ^ 0xffff)
    if (g[0] === 0x2002) return v4(g[1], g[2])
    return g.slice(0, 4).map(x => x.toString(16)).join(':') + '::/64'
}

/**
 * The sender (ipSender) of a request, from `cf-connecting-ip`. Cloudflare sets that header on every request it passes
 * to the Worker (a Worker's subrequest from another zone gets 2a06:98c0:3600::103), and `teeny dev` (miniflare) sets
 * it from the socket. Without it (a test calling the Worker directly) the sender is `unknown`: one key shared by all such
 * requests, so a missing header never escapes a limit.
 */
export const requestSender = (req: Request) => ipSender(req.headers.get('cf-connecting-ip') || 'unknown')

/** The eight 16-bit groups of an IPv6 address in lower case (`::` and a dotted IPv4 tail expanded), or null. */
function ipv6Groups(ip: string): number[] | null {
    if (ip.slice(0, ip.lastIndexOf(':')).includes('.')) return null // a dotted IPv4 part only at the end
    const halves = ip.split('::')
    if (halves.length > 2) return null
    const groups = (s: string): number[] | null => {
        const out: number[] = []
        for (const seg of s ? s.split(':') : []) {
            if (/^[0-9a-f]{1,4}$/.test(seg)) out.push(parseInt(seg, 16))
            else if (/^\d{1,3}(\.\d{1,3}){3}$/.test(seg) && seg.split('.').every(o => +o <= 255)) {
                const [a, b, c, d] = seg.split('.').map(Number)
                out.push(a << 8 | b, c << 8 | d)
            } else return null
        }
        return out
    }
    const left = groups(halves[0]), right = halves.length === 2 ? groups(halves[1]) : []
    if (!left || !right) return null
    const fill = 8 - left.length - right.length
    if (halves.length === 2 ? fill < 1 : fill !== 0) return null
    return [...left, ...Array(fill).fill(0), ...right]
}

/** The request's JSON body, or `{}` when there is none (every field is then checked as missing). */
export const jsonBody = <T>(c: Context<CloudEnv>) => c.req.json<T>().catch(() => ({} as Partial<T>))

/** HMAC-SHA256 of `data` with `secret`. */
export async function hmacSha256(secret: string, data: string): Promise<ArrayBuffer> {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign'])
    return crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data))
}

/** This API's origin (https://cloud.threepipe.org). */
export const apiOrigin = (c: Context<CloudEnv>) => new URL(c.req.url).origin

/** The origin files are served from: FILES_HOST, or `<api origin>/_files` when it is not set (local dev). */
export function filesOrigin(env: CloudflareBindings, origin: string): string {
    return env.FILES_HOST ? `https://${env.FILES_HOST}` : `${origin}/_files`
}

/** The bucket name of drive files in the `files` table (src/buckets.ts registers `samples` and `e2e`). */
export const BUCKET = 'cloud'

/**
 * Relative path segments, any language, NFC-normalized (macOS sends decomposed accents: `café` would be two keys).
 * Not allowed: empty, `.`, `..` and dotfile parts; control and invisible format characters (a right-to-left override
 * makes `exe.png` read `gnp.exe`); `\ ? # %`, which break URLs. R2 takes keys up to 1024 bytes; a part up to 255.
 */
export function cleanSegments(path: string): string[] | null {
    if (!path) return null
    path = path.normalize('NFC')
    if (new TextEncoder().encode(path).length > 1000) return null
    const segs = path.split('/')
    if (segs.some(s => !s || s.startsWith('.') || new TextEncoder().encode(s).length > 255 || /[\p{Cc}\p{Cf}\\?#%]/u.test(s))) return null
    return segs
}

/** The public URL of a key: each part percent-encoded (spaces, other languages). */
export const keyUrl = (origin: string, key: string) => `${origin}/${key.split('/').map(encodeURIComponent).join('/')}`

/** The URL of a key on the files host. */
export const fileUrl = (c: Context<CloudEnv>, key: string) => keyUrl(filesOrigin(c.env, apiOrigin(c)), key)

/**
 * `[from, to)` of the paths that start with `prefix`, for `path >= ? AND path < ?`. Unlike LIKE, a range uses the
 * (bucket, path) index, so it reads only the matching rows.
 */
export function prefixRange(prefix: string): [string, string] {
    return [prefix, prefix.slice(0, -1) + String.fromCharCode(prefix.charCodeAt(prefix.length - 1) + 1)]
}

/**
 * Something a person has to fix: one JSON console.error line with `"alert": "[cloud] <what>"`, in Workers Logs and the
 * logpush bucket (wrangler.jsonc). Search for `[cloud]` to see what broke since the last look.
 */
export function logError(what: string, data: Record<string, unknown> = {}) {
    console.error(redactLog(JSON.stringify({alert: `[cloud] ${what}`, ...data})))
}

/**
 * Credentials in a URL, an access code (src/access.ts), an invite code (/invite#<code>, src/invites.ts) and a signed drive URL's
 * signature (src/drive.ts): logs show them as `…`.
 * An access link is /api/v1/access/agents.md#<code> (before: /api/v1/access/<code>/…); the code after # never reaches the Worker
 * in a request, but a link pasted into a field that is logged (logError) would. The same pattern as reports.ts redactTokens.
 */
export const redactLog = (line: string) => line
    .replace(/(\/api\/v1\/access\/(?:agents\.md#)?)[\w-]{16,}/g, '$1…')
    .replace(/(\/invite#)[\w-]{16,}/g, '$1…')
    .replace(/(\/t\/)\d+\.[\w-]{16,}/g, '$1…')

/** D1's errors that a retry may get past (https://developers.cloudflare.com/d1/observability/debug-d1/#error-list) */
const D1_TRANSIENT = /D1 DB is overloaded|D1 DB reset because|caused object to be reset|Network connection lost|transient issue on remote node|Replica disconnected/i

/**
 * Whether an error is one of D1's that passes (D1_TRANSIENT): our own query's (D1's message), or teenybase's D1Error (its
 * message is "SQL Error"; D1's is in errorMessage, the original error in cause). Never an HTTP error (hono's HTTPException,
 * teenybase's HTTPError: they have a status), whose message can hold what a user sent (a file name).
 */
export function d1Transient(e: unknown): boolean {
    const err = e as {status?: unknown, message?: unknown, errorMessage?: unknown, cause?: {message?: unknown, errorMessage?: unknown}} | null | undefined
    if (!err) return false
    const transient = (m: unknown) => typeof m === 'string' && D1_TRANSIENT.test(m)
    // an error with a status (an HTTP error, teenybase's ProcessError): only its cause, the D1 error it wraps (its own
    // message can hold what a user sent, a file name); teenybase's several D1 errors at once are such a ProcessError. The
    // cause is the raw D1 error (its message), or a teenybase D1Error ("SQL Error", D1's message in errorMessage)
    if (err.status !== undefined) return transient(err.cause?.message) || transient(err.cause?.errorMessage)
    return [err.message, err.errorMessage, err.cause?.message].some(transient)
}
