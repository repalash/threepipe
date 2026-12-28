// Cloud saves (teenyapp.com project "gablecrown": its worker's /saves routes; the table keeps a hash of the key). No
// account: a random player key, made once and kept in the page's storage (a sandboxed page has none: there the key
// can be kept in the page's address, or shown and typed in on another device). Every call is a POST of JSON with the
// key; a failure comes back as words for the player.

import {persistent, store} from '../storage.js'

/** The saves service (?cloud=URL for a test service) */
export const CLOUD_URL = (typeof location !== 'undefined' && new URLSearchParams(location.search).get('cloud')) || 'https://gablecrown.app.teenyapp.com'
const KEY_STORE = 'gablecrown.cloudkey'
const KEY_RE = /^[A-Za-z0-9_-]{32,64}$/
/** The cloud slots the menus offer (the autosave's is "auto") */
export const CLOUD_SLOTS = ['c1', 'c2', 'c3']

export interface CloudSave {slot: string, name: string, version: string, size: number, updated: string, data?: string}

/** A new player key: 24 random bytes, base64url (32 characters) */
export function newKey(): string {
    const b = crypto.getRandomValues(new Uint8Array(24))
    return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** The key from the page's address (#savekey=…: a sandboxed page keeps nothing else between visits) */
function keyFromAddress(): string | null {
    const m = typeof location !== 'undefined' ? location.hash.match(/savekey=([A-Za-z0-9_-]{32,64})/) : null
    return m ? m[1] : null
}

/** the one the page was opened with (its address may change after) */
const opened = keyFromAddress()

/** The player's key, if there is one (stored, or in the address) */
export function cloudKey(): string | null {
    const k = store.getItem(KEY_STORE) ?? keyFromAddress() ?? opened
    return k && KEY_RE.test(k) ? k : null
}

/** The player's key, made now if there is none */
export function ensureKey(): string {
    let k = cloudKey()
    if (!k) { k = newKey(); store.setItem(KEY_STORE, k) }
    return k
}

/** Another device's key, typed or pasted in; false when it is not one */
export function useKey(k: string): boolean {
    const t = k.trim()
    if (!KEY_RE.test(t)) return false
    store.setItem(KEY_STORE, t)
    return true
}

/** Whether the key outlasts the page: in its storage, or in its address */
export const keyKept = () => persistent || !!keyFromAddress()

/** The key put in the page's address (so a bookmark or a reload keeps it, where the page cannot store it) */
export function keepKeyInAddress() {
    const k = cloudKey()
    if (!k) return
    const rest = location.hash.replace(/#?savekey=[A-Za-z0-9_-]*&?/, '').replace(/^#/, '')
    history.replaceState(null, '', '#savekey=' + k + (rest ? '&' + rest : ''))
}

/** A POST to the service: its JSON, or an Error in the player's words (offline, refused, a timeout) */
async function call<T>(route: string, body: object): Promise<T> {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('You are offline: cloud saves need the internet.')
    const ctl = new AbortController()
    const t = setTimeout(() => ctl.abort(), 20000)
    let res: Response
    try {
        res = await fetch(CLOUD_URL + route, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body), signal: ctl.signal})
    } catch (e) {
        throw new Error((e as Error).name === 'AbortError' ? 'The cloud did not answer in time: try again.' : 'Could not reach the cloud (offline, or blocked here).')
    } finally {
        clearTimeout(t)
    }
    let json: any = null
    try { json = await res.json() } catch { /* not JSON */ }
    if (!res.ok) throw new Error(json?.error ?? `The cloud refused (${res.status}).`)
    return json as T
}

export const cloudList = (key: string) => call<{saves: CloudSave[]}>('/saves/list', {key}).then(r => r.saves)
export const cloudGet = (key: string, slot: string) => call<{save: CloudSave}>('/saves/get', {key, slot}).then(r => r.save)
export const cloudPut = (key: string, slot: string, name: string, data: string, version: string) => call<{save: CloudSave}>('/saves/put', {key, slot, name, data, version}).then(r => r.save)
export const cloudDelete = (key: string, slot: string) => call<{ok: boolean}>('/saves/delete', {key, slot})
