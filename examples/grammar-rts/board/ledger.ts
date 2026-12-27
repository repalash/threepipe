import type {Item} from './items.js'

// How far along each piece is: the passes it went through (commits of its source, ledger.json: tools/ledger.mjs), how
// often agents looked at it, and how often you did. The page counts your looks: a piece near enough to judge, in the
// middle of the screen, for two seconds; once a visit. With your own link (#me=<key>, kept in this browser after) they
// are stored with the game's saves service, so agents can read them; without it, in this browser only.

interface Kind {src: string[], passes: number, /** releases made outside the repo */ outside?: number, note?: string, pieces: string[]}
interface LedgerFile {since: string, kinds: Record<string, Kind>, agents: Record<string, number>}
export interface Entry {passes: number, agents: number, you: number, note?: string}

const API = 'https://gablecrown.app.teenyapp.com/saves/', SLOT = 'board-views', KEY = 'gablecrown-board-me', LOCAL = 'gablecrown-board-views'
export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const read = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* no storage: this visit only */ } }

export class Ledger {
    private _file!: LedgerFile
    private _views: Record<string, number> = {}
    private _new: Record<string, number> = {}
    private _seen = new Set<string>()
    private _key: string | null = null
    private _timer = 0

    async load() {
        this._file = await (await fetch(new URL('./ledger.json', import.meta.url).href)).json()
        const m = /[#&]me=([A-Za-z0-9_-]{32,64})/.exec(location.hash)
        if (m) { write(KEY, m[1]); history.replaceState(null, '', location.pathname + location.search) }
        this._key = m?.[1] ?? read(KEY)
        if (this._key) this._views = await this._get().catch(e => { console.warn('ledger: your looks did not load', e); return {} })
        else this._views = JSON.parse(read(LOCAL) ?? '{}')
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') this._flush() })
        return this
    }

    /** whether your looks are kept for the agents to read */
    get shared() { return !!this._key }

    private async _call(what: string, body: object, keepalive = false) {
        return fetch(API + what, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({key: this._key, slot: SLOT, ...body}), keepalive})
    }

    private async _get(): Promise<Record<string, number>> {
        const r = await this._call('get', {})
        if (r.status === 404) return {}
        if (!r.ok) throw new Error(String(r.status))
        return JSON.parse((await r.json()).save.data)
    }

    of(id: string): Entry {
        const k = this._file.kinds[id.split('/')[0]]
        return {passes: (k?.passes ?? 0) + (k?.outside ?? 0), agents: this._file.agents[id] ?? 0, you: (this._views[id] ?? 0), note: k?.note}
    }

    /** how far along: finished (approved), advanced, worked on, or new */
    stage(id: string, item: Item): 'finished' | 'advanced' | 'worked on' | 'new' {
        const e = this.of(id)
        return item.final ? 'finished' : e.passes >= 6 ? 'advanced' : e.passes >= 3 ? 'worked on' : 'new'
    }

    /** you looked at a piece: once a visit */
    look(id: string): boolean {
        if (this._seen.has(id)) return false
        this._seen.add(id)
        this._views[id] = (this._views[id] ?? 0) + 1
        this._new[id] = 1
        clearTimeout(this._timer)
        this._timer = window.setTimeout(() => this._flush(), 6000)
        return true
    }

    private async _flush() {
        clearTimeout(this._timer)
        if (!this._key) return write(LOCAL, JSON.stringify(this._views))
        const add = this._new
        if (!Object.keys(add).length) return
        this._new = {}
        try {
            // (what another device counted meanwhile stays: the new looks are added to what is there)
            const have = await this._get()
            for (const [k, n] of Object.entries(add)) have[k] = (have[k] ?? 0) + n
            const r = await this._call('put', {name: 'Board: pieces looked at', version: '1', data: JSON.stringify(have)}, true)
            if (!r.ok) throw new Error(String(r.status))
            this._views = have
        } catch (e) {
            console.warn('ledger: your looks did not save', e)
            for (const [k, n] of Object.entries(add)) this._new[k] = (this._new[k] ?? 0) + n
        }
    }
}
