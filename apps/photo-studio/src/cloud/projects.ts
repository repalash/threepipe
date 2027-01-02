import {addCatalogModel} from './catalog-dialog'
import {catalogModel} from '../catalog'
import {pathOf, withPath} from '../files.js'
import {type Draft, dropDraft, hasStorage, keepDraft, keepFiles, pruneDrafts, readDraft, readFiles, type SavedAs} from './draft'
import {ChangedElsewhere, messageOf, type StudioDrive} from './drive'
import {type ModelRef, type Project, readProject, type StudioState, writeProject} from './project'
import {cleanName} from '../setup.js'
import type {Studio, StudioModel} from './studio'

/** The project of one model on screen. Another model is another project: its shots never replace a saved one's. */
export interface Doc {
    id: string
    name: string
    model: StudioModel
    state: StudioState
    /** `state` as text: what is on screen, what this device has, and what the drive has. */
    now: string
    kept: string
    sent: string | null
    saved: SavedAs | null
    /** The account that `saved` and the model's drive item are of. */
    account?: string
    /** Its picture on this device, and when this page last wrote or read its draft. */
    cover: Blob | null
    keptAt?: number
    /** Nothing was changed since it opened. */
    pristine: boolean
    filesKept: boolean
    /** Someone else saved it: autosave waits for the person's choice. */
    conflict: boolean
    /** The time before which autosave does not try again. */
    waitUntil: number
    /** When the drive last got its picture. */
    coverAt: number
}

/** How often the studio is read for changes, which this device then keeps. */
const LOOK_MS = 1500
/** Between two autosaves: each upload makes the server add up the person's files. */
const AUTOSAVE_MS = 20000
/** The picture in the Projects list is saved again at most this often, and on Save. */
const COVER_MS = 180000
/** After a failed save or upload. */
const RETRY_MS = 60000

export interface ProjectsHooks {
    /** The status may have changed. */
    changed(): void
    conflict(doc: Doc): void
    /** Whether opened models and exports go to the drive by themselves. */
    keepAll(): boolean
}

export type Status = 'busy' | 'bad' | 'saved' | ''

/**
 * The open projects: every change is kept on this device within seconds, and in the drive for a project saved there.
 */
export class Projects {
    /** The project on screen; none until the first model is there. */
    doc: Doc | null = null
    /** False when this page cannot keep anything (a sandboxed preview). */
    storage = true
    private _docs = new Map<StudioModel, Doc>()
    private _uploads = new Map<StudioModel, Promise<string>>()
    /** Models the person deleted from their account: not uploaded again until they save a project that needs one. */
    private _unwanted = new WeakSet<StudioModel>()
    private _opening = false
    private _saving: Promise<boolean> | null = null
    private _failure = ''

    constructor(private _studio: Studio, private _drive: StudioDrive, private _hooks: ProjectsHooks) {
        void hasStorage().then(can => { this.storage = can })
    }

    /** From here on, changes are the person's. */
    start() {
        this.look()
        void pruneDrafts()
        window.setInterval(() => void this._tick(), LOOK_MS)
        // what the last seconds changed, when the tab goes away
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) return
            if (this.doc) this.doc.waitUntil = 0
            void this._tick()
        })
        window.addEventListener('beforeunload', e => {
            const d = this.doc
            if (d && !d.pristine && !this.storage && d.sent !== d.now) e.preventDefault()
        })
    }

    status(): {text: string, state: Status} {
        const d = this.doc
        if (!d) return {text: '', state: ''}
        if (this._saving) return {text: 'Saving…', state: 'busy'}
        if (this._uploads.size) return {text: 'Uploading the model…', state: 'busy'}
        if (d.conflict) return {text: 'Changed elsewhere', state: 'bad'}
        if (this._failure) return {text: 'Not saved: ' + this._failure, state: 'bad'}
        if (d.saved) return d.sent === d.now ? {text: 'Saved', state: 'saved'} : {text: 'Saving soon', state: ''}
        if (d.pristine) return {text: '', state: ''}
        return this.storage ? {text: this._drive.auth.signedIn ? 'Not in your account yet' : 'On this device', state: ''} : {text: 'Not saved', state: 'bad'}
    }

    // ---- what is on screen ----

    /** Reads the studio: which model is on screen, and what changed. */
    look() {
        const state = this._studio.state()
        if (!state || this._opening) return
        const model = this._studio.subject(), now = JSON.stringify(state)
        if (this.doc?.model !== model) {
            const before = this.doc
            this.doc = this._docs.get(model) ?? this._newDoc(model, state, now)
            this._failure = ''
            if (before) this._leave(before)
        }
        const d = this.doc
        this._own(d)
        if (now !== d.now) {
            d.state = state
            d.now = now
            d.pristine = false
        }
        // the person's own model is work to keep, before any change to the photo
        if (model.files) d.pristine = false
    }

    private _newDoc(model: StudioModel, state: StudioState, now: string, more: Partial<Doc> = {}): Doc {
        const doc: Doc = {
            id: crypto.randomUUID(), name: model.title, model, state, now, kept: model.files ? '' : now, sent: null, saved: null,
            account: this._drive.auth.email, cover: null, pristine: true, filesKept: false, conflict: false, waitUntil: 0, coverAt: 0, ...more,
        }
        this._docs.set(model, doc)
        return doc
    }

    /** Signed in with another account: what the project has in the first one's drive is not this person's. */
    private _own(d: Doc) {
        const account = this._drive.auth.email
        if (!account || d.account === account) return
        if (d.account && (d.saved || d.model.drive)) {
            d.saved = d.sent = null
            d.model.drive = undefined
            d.kept = ''
        }
        d.account = account
    }

    /** The project on screen is the person's from now on, changed or not. */
    touch(): Promise<boolean> {
        this.look()
        const d = this.doc
        if (!d) return Promise.resolve(false)
        d.pristine = false
        return d.now !== d.kept || !d.keptAt ? this.keep(d) : Promise.resolve(true)
    }

    /** The picture of the project, if it is the one on screen. */
    private _pictureOf = (d: Doc, size?: number) => d === this.doc && d.model === this._studio.subject()
        ? this._studio.picture(size).catch(() => null) : Promise.resolve(null)

    /** Another model comes on screen: this project is kept and saved as it last was. */
    private _leave(d: Doc) {
        if (d.pristine) return
        if (d.now !== d.kept) void this.keep(d)
        if (this._canAutosave(d)) void this.save(d)
    }

    private _canAutosave = (d: Doc) => !!d.saved && d.now !== d.sent && !d.conflict && this._drive.auth.signedIn

    private async _tick() {
        this.look()
        const d = this.doc
        if (d && !d.pristine && this.storage && d.now !== d.kept) await this.keep(d)
        if (d && Date.now() > d.waitUntil) {
            if (d.model.files && !d.model.drive && !this._unwanted.has(d.model) && !this._uploads.size && this._drive.auth.signedIn && this._hooks.keepAll()) void this._upload(d)
            if (this._canAutosave(d) && !this._saving && !this._studio.busy()) void this.save(d)
        }
        this._hooks.changed()
    }

    private _refOf = (m: StudioModel): ModelRef => m.catalog ? {type: 'catalog', key: m.catalog, title: m.title}
        : m.files ? {type: 'file', title: m.title, ...m.drive ? {item: m.drive} : {}} : {type: 'sample', id: m.id}

    /** Keeps the project on this device. `then`: what to do after the page came back from signing in. */
    keep(d: Doc, then?: Draft['then']): Promise<boolean> {
        // one after the other: a write tells by the time of the last one whether another tab wrote meanwhile
        const kept = this._keeping.then(() => this._keep(d, then))
        this._keeping = kept.catch(() => undefined)
        return kept
    }
    private _keeping: Promise<unknown> = Promise.resolve()
    /** When what is being written is written. */
    kept = () => this._keeping

    private async _keep(d: Doc, then?: Draft['then']): Promise<boolean> {
        const now = d.now
        if (d.model.files && !d.filesKept) d.filesKept = this.storage = await keepFiles(d.id, d.model.files.map(f => ({path: pathOf(f), blob: f})))
        d.cover = await this._pictureOf(d, 320) ?? d.cover
        const draft: Draft = {
            id: d.id, project: writeProject(d.state, this._refOf(d.model), d.name), cover: d.cover, saved: d.saved, account: d.account,
            unsaved: d.sent !== d.now, updated: Date.now(), ...then ? {then} : {}, ...d.pristine ? {pristine: true} : {},
        }
        const kept = this.storage && await keepDraft(draft, d.keptAt)
        if (kept === 'taken') { // another tab works on it: this one goes on as a project of its own
            d.id = crypto.randomUUID()
            d.keptAt = undefined
            d.filesKept = false
            return this._keep(d, then)
        }
        this.storage = kept
        if (kept) {
            if (d.name === draft.project.name) d.kept = now
            d.keptAt = draft.updated
        }
        return kept
    }

    /** Deletes a project from this device. One that is open is kept again, with its model's files, once it changes. */
    async dropDraft(id: string) {
        await this._keeping
        await dropDraft(id)
        for (const d of this._docs.values()) if (d.id === id) {
            d.filesKept = false
            d.keptAt = undefined
        }
    }

    rename(d: Doc, name: string) {
        d.name = cleanName(name, d.name)
        d.kept = ''
        d.pristine = false
        if (d.saved) d.sent = null
        void this._tick()
        return d.name
    }

    // ---- the drive ----

    /** The model's item in the drive, uploaded once however many ask for it. */
    private _modelItem(m: StudioModel): Promise<string> {
        if (m.drive) return Promise.resolve(m.drive)
        this._unwanted.delete(m)
        let going = this._uploads.get(m)
        if (!going) this._uploads.set(m, going = this._drive.saveModel(m.title, m.files!).then(item => m.drive = item).finally(() => this._uploads.delete(m)))
        return going
    }

    private async _upload(d: Doc) {
        try {
            await this._modelItem(d.model)
            d.kept = '' // the draft names the drive's copy from now on
        } catch (e) {
            d.waitUntil = Date.now() + RETRY_MS
            this._studio.toast(d.model.title + ' is not in My models yet. ' + messageOf(e))
        }
        this._hooks.changed()
    }

    /** `copy`: as a new project. `told`: the person asked for it, so they are told how it went. */
    save(d: Doc, o: {copy?: boolean, told?: boolean} = {}): Promise<boolean> {
        if (this._saving) return this._saving.then(() => d.sent === d.now && !o.copy ? true : this.save(d, o))
        this._saving = this._save(d, o).finally(() => {
            this._saving = null
            this._hooks.changed()
        })
        this._hooks.changed()
        return this._saving
    }

    private async _save(d: Doc, o: {copy?: boolean, told?: boolean}): Promise<boolean> {
        try {
            this._own(d)
            if (d.model.files) await this._modelItem(d.model)
            const now = d.now, project = writeProject(d.state, this._refOf(d.model), d.name)
            const pictured = o.told || o.copy || !d.saved || Date.now() - d.coverAt > COVER_MS
            const cover = pictured ? await this._pictureOf(d) : null
            const revision = crypto.randomUUID()
            if (d.saved && !o.copy) {
                // on this device before it is sent: a reload before the answer must not take it for someone else's
                d.saved = {...d.saved, sending: [...d.saved.sending ?? [], revision]}
                await this.keep(d)
            }
            d.saved = await this._drive.saveProject(project, cover, o.copy ? null : d.saved, revision)
            d.sent = d.name === project.name ? now : null // renamed meanwhile: that is still to be saved
            d.conflict = false
            if (cover) d.coverAt = Date.now()
            d.waitUntil = Date.now() + AUTOSAVE_MS
            this._failure = ''
            await this.keep(d)
            if (o.told) this._studio.toast('Saved')
            return true
        } catch (e) {
            console.error(e)
            d.waitUntil = Date.now() + RETRY_MS
            if (e instanceof ChangedElsewhere) {
                d.conflict = true
                this._hooks.conflict(d)
                return false
            }
            const deleted = (e as {status?: number}).status === 404 && d.saved
            if (deleted) d.saved = null
            this._failure = deleted ? 'This project was deleted. Save to add it again.' : messageOf(e)
            if (deleted || o.told) this._studio.toast(this._failure)
            return false
        }
    }

    /** An item of the drive was deleted: nothing here names it any more. */
    forget(item: string) {
        for (const d of this._docs.values()) if (d.saved?.item === item) d.saved = d.sent = null
        for (const m of this._docs.keys()) if (m.drive === item) {
            m.drive = undefined
            this._unwanted.add(m)
        }
    }

    // ---- open ----

    private async _open(project: Project, more: Partial<Doc>, files?: File[]): Promise<boolean> {
        this.look()
        if (this.doc) this._leave(this.doc)
        this._opening = true
        try {
            const i = await this._modelOf(project.model, files)
            if (!await this._studio.open(i, project)) return false
            const state = this._studio.state()!, now = JSON.stringify(state)
            this.doc = this._newDoc(this._studio.subject(), state, now, {name: project.name, coverAt: Date.now(), ...more})
            this._failure = ''
            return true
        } finally {
            this._opening = false
            this._hooks.changed()
        }
    }

    private async _modelOf(ref: ModelRef, files?: File[]): Promise<number> {
        if (ref.type === 'sample') {
            const i = this._studio.sample(ref.id)
            if (i >= 0) return i
        } else if (ref.type === 'catalog') {
            const card = await catalogModel(ref.key)
            if (card) return addCatalogModel(this._studio, card)
        } else {
            if (!files?.length && ref.item) {
                if (!this._drive.auth.signedIn) throw new Error('Sign in to open this project: its model is in your account.')
                files = (await this._drive.readModel(ref.item)).files
            }
            if (files?.length) return this._studio.addModel({title: ref.title, files, drive: ref.item})
        }
        throw new Error('The model of this project is not available any more.')
    }

    async openSaved(item: string): Promise<boolean> {
        this.look()
        // it may be the very project on screen: its last changes go first, or they would look like someone else's
        if (this.doc && this._canAutosave(this.doc)) await this.save(this.doc)
        const {project, saved} = await this._drive.readProject(item)
        const opened = await this._open(project, {saved})
        if (opened) {
            this.doc!.sent = this.doc!.now
            void this.keep(this.doc!) // a reload comes back to it, changed or not
        }
        return opened
    }

    async openDraft(listed: Draft): Promise<boolean> {
        this.look()
        if (this.doc?.id === listed.id) return true // it is on screen, and newer there
        await this._saving
        const draft = await readDraft(listed.id) ?? listed
        // of another account: its drive items are not this person's
        const account = this._drive.auth.email
        if (account && draft.account && draft.account !== account) {
            draft.saved = null
            draft.unsaved = true
            if (draft.project.model.type === 'file') delete draft.project.model.item
        }
        const files = (await readFiles(draft.id))?.map(f => withPath(f.blob, f.path))
        const opened = await this._open(readProject(draft.project), {
            id: draft.id, saved: draft.saved, account: account ?? draft.account, cover: draft.cover, keptAt: draft.updated,
        }, files)
        if (!opened) return false
        const d = this.doc!
        d.kept = d.now
        d.filesKept = !!files
        d.pristine = !!draft.pristine
        if (!draft.unsaved) d.sent = d.now
        if (draft.pristine) await dropDraft(draft.id)
        else void this.keep(d) // now the last one: a reload comes back to it, changed or not
        return true
    }

    /** The model on screen as it first opens, as a new project. */
    async startNew() {
        this.look()
        const d = this.doc
        if (!d) return
        if (!d.pristine && d.now !== d.kept) await this.keep(d)
        if (this._canAutosave(d)) await this.save(d)
        this._docs.delete(d.model)
        this._opening = true
        this.doc = null
        try {
            await this._studio.fresh(d.model.catalog || d.model.files ? this._studio.addModel(d.model) : this._studio.sample(d.model.id))
        } finally { this._opening = false }
    }
}
