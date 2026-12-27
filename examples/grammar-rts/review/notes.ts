import type {Store} from '../board/store.js'

// Palash's notes on each piece, whether he calls it finished, and the files he attached. Kept in the store's slot
// `board-notes`; a file in slots of its own, `bf-<id>-<part>`, as base64 (a slot holds 1.5 MB). Agents read them with
// tools/ledger.mjs notes.

export interface Attached {id: string, name: string, type: string, size: number, parts: number, at: string}
export interface Note {text?: string, finished?: boolean, /** an item's stage (items/table.ts) */ stage?: string, files?: Attached[], at: string}
const SLOT = 'board-notes', PART = 1_050_000
export const MAX_FILE = 20 * 1024 * 1024

export class Notes {
    private _all: Record<string, Note> = {}
    private _changed = new Set<string>()
    private _timer = 0
    private _busy: Promise<void> = Promise.resolve()
    constructor(private _store: Store, private _status: (s: string) => void) {
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') this.flush() })
    }

    async load() { this._all = JSON.parse(await this._store.get(SLOT) ?? '{}'); return this }
    of(id: string): Note { return this._all[id] ?? {at: ''} }
    get shared() { return !!this._store.key }

    set(id: string, change: Partial<Note>) {
        this._all[id] = {...this._all[id], ...change, at: new Date().toISOString()}
        this._changed.add(id)
        this._status('Saving…')
        clearTimeout(this._timer)
        this._timer = window.setTimeout(() => this.flush(), 900)
    }

    /** writes what changed over what is stored now (another device may have written other pieces) */
    flush(): Promise<void> {
        clearTimeout(this._timer)
        return this._busy = this._busy.then(async() => {
            const ids = [...this._changed]
            if (!ids.length) return
            this._changed.clear()
            try {
                const have: Record<string, Note> = JSON.parse(await this._store.get(SLOT) ?? '{}')
                for (const id of ids) have[id] = this._all[id]
                await this._store.put(SLOT, JSON.stringify(have), 'Board: notes', true)
                for (const [id, n] of Object.entries(have)) if (!this._changed.has(id)) this._all[id] = n
                if (!this._changed.size) this._status(this.shared ? 'Saved' : 'Saved on this device only')
            } catch (e) {
                for (const id of ids) this._changed.add(id)
                this._status('Not saved: ' + (e as Error).message)
                this._timer = window.setTimeout(() => this.flush(), 8000)
            }
        })
    }

    async attach(id: string, file: File) {
        if (!this.shared) throw new Error('Open your own link to add files.')
        if (file.size > MAX_FILE) throw new Error(`${file.name} is too large (at most 20 MB).`)
        const bytes = new Uint8Array(await file.arrayBuffer()), key = Array.from(crypto.getRandomValues(new Uint8Array(6)), b => b.toString(36).padStart(2, '0')).join('').slice(0, 10), parts = Math.max(1, Math.ceil(bytes.length / PART))
        for (let i = 0; i < parts; i++) {
            this._status(`Uploading ${file.name}… ${Math.round(i / parts * 100)}%`)
            const slice = bytes.subarray(i * PART, (i + 1) * PART), text: string[] = []
            for (let k = 0; k < slice.length; k += 32768) text.push(String.fromCharCode(...slice.subarray(k, k + 32768)))
            await this._store.call('put', {slot: `bf-${key}-${i}`, data: btoa(text.join('')) || '==', name: file.name, version: '1'})
        }
        const a: Attached = {id: key, name: file.name, type: file.type, size: file.size, parts, at: new Date().toISOString()}
        this.set(id, {files: [...this.of(id).files ?? [], a]})
        await this.flush()
    }

    async open(a: Attached): Promise<File> {
        const parts: Uint8Array<ArrayBuffer>[] = []
        for (let i = 0; i < a.parts; i++) parts.push(Uint8Array.from(atob((await this._store.call('get', {slot: `bf-${a.id}-${i}`})).save.data), c => c.charCodeAt(0)))
        return new File(parts, a.name, {type: a.type})
    }

    async remove(id: string, a: Attached) {
        this.set(id, {files: (this.of(id).files ?? []).filter(f => f.id !== a.id)})
        await this.flush()
        for (let i = 0; i < a.parts; i++) await this._store.call('delete', {slot: `bf-${a.id}-${i}`})
    }
}
