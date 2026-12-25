// Where the game keeps its settings and saves: the page's localStorage when it may use it, else a Map for the visit.
// A page served sandboxed (an opaque origin: the files host serves pages so) throws a SecurityError at the mere
// read of `window.localStorage`, and a full or disabled storage throws on a write; both are caught here, once.

export interface KeyStore {
    getItem(key: string): string | null
    setItem(key: string, value: string): void
    removeItem(key: string): void
}

/** An in-memory store with the Storage methods the game uses */
export class MemoryStore implements KeyStore {
    private _m = new Map<string, string>()
    getItem(key: string) { return this._m.has(key) ? this._m.get(key)! : null }
    setItem(key: string, value: string) { this._m.set(key, String(value)) }
    removeItem(key: string) { this._m.delete(key) }
}

/**
 * The storage to use: `host.localStorage` if reading it, writing and removing a probe key all work, else a
 * MemoryStore (`persistent` false: saves last until the page is closed)
 */
export function openStore(host: {localStorage?: KeyStore} | undefined = typeof window === 'undefined' ? undefined : window as never): {store: KeyStore, persistent: boolean} {
    try {
        const ls = host?.localStorage
        if (ls) {
            const probe = '__gablecrown_probe__'
            ls.setItem(probe, '1')
            ls.removeItem(probe)
            return {store: ls, persistent: true}
        }
    } catch {
        // sandboxed, disabled or full: memory for this visit
    }
    return {store: new MemoryStore(), persistent: false}
}

const opened = openStore()
/** The game's store (opened once for the page) */
export const store: KeyStore = opened.store
/** Whether saves outlast the page */
export const persistent = opened.persistent

/** A value read as JSON, or `fallback` when missing or unreadable */
export function readJson<T>(key: string, fallback: T): T {
    try {
        const s = store.getItem(key)
        return s ? JSON.parse(s) as T : fallback
    } catch {
        return fallback
    }
}

/** A value written as JSON; false when the store refused it (full) */
export function writeJson(key: string, value: unknown): boolean {
    try {
        store.setItem(key, JSON.stringify(value))
        return true
    } catch (e) {
        console.warn('Gablecrown: could not store', key, e)
        return false
    }
}
