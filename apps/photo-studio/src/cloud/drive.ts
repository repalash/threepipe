import {CloudDrive, CloudDriveError, type DriveItem} from '@threepipe/plugin-cloud/drive/CloudDrive'
import {CLOUD} from '../endpoint'
import {mainFile, pathOf, withPath} from '../files.js'
import type {SavedAs} from './draft'
import {auth} from './session'
import {type LightingPreset, type Project, readPreset, readProject} from './project'

type FolderName = 'Projects' | 'Models' | 'Renders' | 'Presets'
const PROJECT = 'project.json', COVER = 'cover.jpg'

/** The project in the drive is not the one this page last read or wrote: another tab or device saved it. */
export class ChangedElsewhere extends Error {}

const json = (data: unknown) => new Blob([JSON.stringify(data)], {type: 'application/json'})
const sha = async(blob: Blob) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())), b => b.toString(16).padStart(2, '0')).join('')

/**
 * The studio's folder in the person's drive (`Apps/<this site>`), through Sign in with threepipe: `Projects/` (an item per
 * project: project.json and its cover), `Models/`, `Renders/` and `Presets/`.
 */
export class StudioDrive {
    readonly auth = auth
    readonly drive = new CloudDrive(() => CLOUD, auth)
    usage?: {used: number, quota: number}
    private _folders?: Promise<Map<string, string>>
    /** Whose they are. */
    private _foldersOf?: string

    async signOut() {
        this._folders = undefined
        this.usage = undefined
        if (self.origin === 'null') this.auth.signOut()
        else await this.auth.signOutEverywhere()
    }

    private async _readFolders() {
        const {folders} = await this.drive.list()
        return new Map(folders.map(f => [f.name, f.id]))
    }

    /** The id of a folder, made the first time something goes in it. */
    private async _folder(name: FolderName, make: true): Promise<string>
    private async _folder(name: FolderName, make?: boolean): Promise<string | undefined>
    private async _folder(name: FolderName, make = false) {
        if (this._foldersOf !== this.auth.email) this._folders = undefined
        this._foldersOf = this.auth.email
        this._folders ??= this._readFolders()
        let folders: Map<string, string>
        try {
            folders = await this._folders
        } catch (e) {
            this._folders = undefined // asked again next time
            throw e
        }
        if (!folders.has(name) && make) {
            try {
                folders.set(name, (await this.drive.newFolder(name)).id)
            } catch (e) {
                // another tab made it meanwhile
                if (!(e instanceof CloudDriveError) || e.status !== 409) throw e
                for (const [k, id] of await this._readFolders()) folders.set(k, id)
            }
        }
        return folders.get(name)
    }

    /** `usage`: also how full the drive is ({@link usage}), for the page that shows it: the server adds up every file. */
    async list(name: FolderName, usage = false): Promise<DriveItem[]> {
        const id = await this._folder(name)
        if (!id) return []
        const answer = await this.drive.list(id, {usage})
        if (usage) this.usage = answer.usage
        return answer.items.sort((a, b) => b.updated.localeCompare(a.updated))
    }

    // ---- projects ----

    /**
     * Saves the project as `revision`: a new item, or the item it was read from, unless someone saved there since
     * ({@link ChangedElsewhere}).
     */
    async saveProject(project: Project, cover: Blob | null, saved: SavedAs | null, revision: string): Promise<SavedAs> {
        const file = json({...project, revision})
        if (!saved) {
            const files = [{path: PROJECT, blob: file}, ...cover ? [{path: COVER, blob: cover}] : []]
            return {item: (await this.drive.saveFolder(project.name, files, {folder: await this._folder('Projects', true), entry: PROJECT})).id, revision}
        }
        const changed = () => new ChangedElsewhere('This project was changed in another tab or on another device.')
        const {blob, etag} = await this.drive.readTagged(saved.item, PROJECT)
        const there = JSON.parse(await blob.text()) as Partial<Project>
        if (there.revision !== saved.revision && !saved.sending?.includes(there.revision ?? '')) throw changed()
        try {
            await this.drive.write(saved.item, PROJECT, file, {ifMatch: etag})
        } catch (e) {
            // someone saved between the two requests
            throw e instanceof CloudDriveError && e.status === 412 ? changed() : e
        }
        // the project is saved now; its picture and its name in the list may fail and come with the next save
        if (cover) await this.drive.write(saved.item, COVER, cover).catch(e => console.warn('studio: cover not saved', e))
        if (there.name !== project.name) await this.drive.rename(saved.item, project.name).catch(e => console.warn('studio: item not renamed', e))
        return {item: saved.item, revision}
    }

    async readProject(item: string): Promise<{project: Project, saved: SavedAs}> {
        const project = readProject(JSON.parse(await (await this.drive.read(item, PROJECT)).text()))
        return {project, saved: {item, revision: project.revision ?? ''}}
    }

    cover = (item: string) => this.drive.read(item, COVER)

    // ---- models ----

    /** Saves the files of a model; the item that has the very same files, when there is one. */
    async saveModel(title: string, files: File[]): Promise<string> {
        const main = mainFile(files)
        if (!main) throw new Error('No model file to save')
        const size = files.reduce((n, f) => n + f.size, 0)
        for (const item of await this.list('Models'))
            if (item.size === size && item.files_count === files.length && await this._same(item.id, files)) return item.id
        const folder = await this._folder('Models', true)
        const ext = main.name.slice(main.name.lastIndexOf('.'))
        return files.length === 1
            ? (await this.drive.save(title + ext, main, {folder})).id
            : (await this.drive.saveFolder(title, files.map(f => ({path: pathOf(f), blob: f})), {folder, entry: pathOf(main)})).id
    }

    private async _same(item: string, files: File[]) {
        const there = (await this.drive.item(item)).files
        for (const f of files) {
            // one file: the drive may have named it after the model
            const other = there.find(t => t.path === pathOf(f)) ?? (files.length === 1 ? there[0] : undefined)
            if (!other || other.size !== f.size || await sha(await this.drive.read(item, other.path)) !== await sha(f)) return false
        }
        return true
    }

    async readModel(item: string): Promise<{title: string, files: File[]}> {
        const it = await this.drive.item(item)
        return {title: it.name.replace(/\.gl(b|tf)$/i, ''), files: await Promise.all(it.files.map(async f => withPath(await this.drive.read(item, f.path), f.path)))}
    }

    // ---- renders and presets ----

    async saveRender(name: string, blob: Blob) {
        return this.drive.save(name, blob, {folder: await this._folder('Renders', true)})
    }

    async savePreset(preset: LightingPreset) {
        return this.drive.save(preset.title + '.json', json(preset), {folder: await this._folder('Presets', true)})
    }

    async presets(): Promise<{item: string, preset: LightingPreset}[]> {
        const all = await Promise.all((await this.list('Presets')).map(async it => {
            try {
                return {item: it.id, preset: readPreset(JSON.parse(await (await this.drive.read(it.id)).text()))}
            } catch (e) {
                console.warn('studio: not a preset', it.name, e)
                return null
            }
        }))
        return all.filter(p => !!p)
    }
}

/** What to tell the person about an error of the drive. */
export function messageOf(e: unknown): string {
    if (e instanceof CloudDriveError) {
        if (e.status === 413) return 'Your storage is full. Delete projects, models or renders to make room.'
        if (e.status === 401) return 'Sign in again to save.'
        if (e.status === 429 || e.status === 503) return 'The server is busy. It will be tried again.'
        return e.message.replace(/^cloud\.drive: /, '')
    }
    if (e instanceof TypeError) return 'No connection. Check the internet.'
    return e instanceof Error ? e.message : String(e)
}
