import type {Project} from './project'

/** The drive item a project is saved as, and the revision last read or written there. */
export interface SavedAs {
    item: string
    revision: string
    /** The revisions of saves that were sent and not answered: the drive may have one of them, if the answer got lost. */
    sending?: string[]
}
/**
 * A project kept on this device: a reload, a crash or the trip to the sign-in page loses nothing. The person's own model is
 * kept apart ({@link keepFiles}), written once and not with every change.
 */
export interface Draft {
    id: string
    project: Project
    cover: Blob | null
    saved: SavedAs | null
    /** The account that `saved` and the model's drive item are of. */
    account?: string
    /** Changes the drive does not have yet, or never saved there. */
    unsaved: boolean
    updated: number
    /** Untouched: kept only for the trip to the sign-in page, never listed. */
    pristine?: boolean
    /** What the person asked for before they had to sign in. */
    then?: 'save' | 'projects' | 'preset'
}
export type ModelFiles = {path: string, blob: Blob}[]

/** Of the projects the drive has too, this many are kept on the device. One that is only here stays until the person deletes it. */
const SAVED_MAX = 12

const open = () => new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('photo-studio', 1)
    req.onupgradeneeded = () => {
        req.result.createObjectStore('drafts', {keyPath: 'id'})
        req.result.createObjectStore('files')
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
})

/** Whether this page can keep anything: a sandboxed preview cannot. */
export const hasStorage = () => open().then(db => { db.close(); return true }, () => false)

async function run<T>(stores: ('drafts' | 'files')[], mode: IDBTransactionMode, act: (tx: IDBTransaction) => IDBRequest<T>): Promise<T> {
    const db = await open()
    try {
        return await new Promise<T>((resolve, reject) => {
            const tx = db.transaction(stores, mode), req = act(tx)
            tx.oncomplete = () => resolve(req.result)
            tx.onerror = tx.onabort = () => reject(tx.error ?? req.error)
        })
    } finally {
        db.close()
    }
}

/**
 * Keeps the draft. `last` is the `updated` it had when this page last read or wrote it: when the one here is another, another tab
 * keeps its work under this id, and nothing is written (`taken`). False when this page has no storage (a sandboxed preview) or
 * it is full.
 */
export async function keepDraft(draft: Draft, last?: number): Promise<boolean | 'taken'> {
    try {
        let taken = false
        await run(['drafts'], 'readwrite', tx => {
            const store = tx.objectStore('drafts'), there = store.get(draft.id) as IDBRequest<Draft | undefined>
            there.onsuccess = () => {
                taken = !!there.result && there.result.updated !== last
                if (!taken) store.put(draft)
            }
            return there
        })
        return taken ? 'taken' : true
    } catch (e) {
        console.warn('Photo Studio: the project is not kept on this device', e)
        return false
    }
}

export async function keepFiles(id: string, files: ModelFiles): Promise<boolean> {
    try {
        await run(['files'], 'readwrite', tx => tx.objectStore('files').put(files, id))
        return true
    } catch (e) {
        console.warn('Photo Studio: the model is not kept on this device', e)
        return false
    }
}

export const readFiles = (id: string): Promise<ModelFiles | null> =>
    run<ModelFiles | undefined>(['files'], 'readonly', tx => tx.objectStore('files').get(id)).then(f => f ?? null, () => null)

export const readDraft = (id: string): Promise<Draft | null> =>
    run<Draft | undefined>(['drafts'], 'readonly', tx => tx.objectStore('drafts').get(id)).then(d => d ?? null, () => null)

/** Newest first. */
export const listDrafts = (): Promise<Draft[]> =>
    run<Draft[]>(['drafts'], 'readonly', tx => tx.objectStore('drafts').getAll()).then(all => all.sort((a, b) => b.updated - a.updated), () => [])

export const dropDraft = (id: string): Promise<void> => run(['drafts', 'files'], 'readwrite', tx => {
    tx.objectStore('files').delete(id)
    return tx.objectStore('drafts').delete(id)
}).then(() => undefined, () => undefined)

/** Drops the oldest drafts that hold nothing the drive does not have. */
export async function pruneDrafts(): Promise<void> {
    const saved = (await listDrafts()).filter(d => d.saved && !d.unsaved)
    for (const {id} of saved.slice(SAVED_MAX)) await dropDraft(id)
}
