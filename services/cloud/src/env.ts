import type {Context} from 'hono'
import type {$Env} from 'teenybase/worker'
import type {CloudUser} from './auth'

export type CloudEnv = $Env<CloudflareBindings, {cloudUser?: CloudUser}>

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

/** The /64 of an IPv6 address — one home or one server gets that much — or the IPv4 address. */
export function ipSender(ip: string): string {
    if (!ip.includes(':')) return ip
    const [head, tail = ''] = ip.split('::')
    const left = head ? head.split(':') : []
    const right = tail ? tail.split(':') : []
    const full = ip.includes('::') ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right] : left
    return full.slice(0, 4).map(g => g.toLowerCase().replace(/^0+(?=.)/, '')).join(':') + '::/64'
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
