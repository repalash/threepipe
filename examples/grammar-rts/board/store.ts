// Palash's own data for the board and the review page (his looks, notes, files): kept with the game's saves service
// (cloud/), under his link's key (#me=<key>, kept in this browser after). Without a key, in this browser only.

const API = 'https://gablecrown.app.teenyapp.com/saves/', KEY = 'gablecrown-board-me'
const local = (slot: string) => 'gablecrown-' + slot
const read = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* no storage: this visit only */ } }

export class Store {
    readonly key: string | null
    constructor() {
        const m = /[#&]me=([A-Za-z0-9_-]{32,64})/.exec(location.hash)
        if (m) {
            write(KEY, m[1])
            // (a page that may keep nothing, as in the files host's sandbox: the key stays in its address)
            if (read(KEY) === m[1]) history.replaceState(null, '', location.pathname + location.search)
        }
        this.key = m?.[1] ?? read(KEY)
    }

    /** what a link to another of these pages needs at its end for the key to go along */
    get tail() { return this.key && read(KEY) !== this.key ? '#me=' + this.key : '' }

    async call(what: 'get' | 'put' | 'list' | 'delete', body: object, keepalive = false) {
        const r = await fetch(API + what, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({key: this.key, ...body}), keepalive})
        const j = await r.json().catch(() => ({}))
        if (!r.ok) throw Object.assign(new Error(j.error ?? 'The server answered ' + r.status), {status: r.status})
        return j
    }

    /** a slot's text, null when there is none yet */
    async get(slot: string): Promise<string | null> {
        if (!this.key) return read(local(slot))
        return this.call('get', {slot}).then(j => j.save.data as string, e => { if (e.status === 404) return null; throw e })
    }

    async put(slot: string, data: string, name: string, keepalive = false) {
        if (!this.key) return write(local(slot), data)
        // (a request that outlives the page may hold 64 kB)
        await this.call('put', {slot, data, name, version: '1'}, keepalive && data.length < 60000)
    }
}
