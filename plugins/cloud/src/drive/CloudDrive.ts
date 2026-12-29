import type {CloudAuth} from '../auth/CloudAuth'

/** One upload in the drive: a file, or a folder of files that belong together (a .gltf with its .bin and textures). */
export interface DriveItem {
    id: string
    name: string
    folder_id: string
    /** The file the item URL opens. */
    entry: string | null
    /** `private`: through signed URLs only; `link`: anyone with `url`. */
    visibility: 'private' | 'link'
    size: number
    files_count: number
    created: string
    updated: string
    /** The item URL (its entry). Opens for anyone when the visibility is `link`. */
    url: string
}

export interface DriveFolder {id: string, name: string, parent: string | null}

/** An error of the drive with the HTTP status the server answered (404: no such item, 413: the drive is full, …). */
export class CloudDriveError extends Error {
    constructor(message: string, readonly status: number) {
        super(message)
        this.name = 'CloudDriveError'
    }
}

/**
 * `cloud.drive`: the signed-in person's drive (services/cloud/src/drive.ts). An app's key reaches its own folder,
 * `Apps/<app>` in the person's drive (`cloud.auth.folder` is its id), and what is below it; without a `folder` option,
 * things go there. Names and folders are labels: renaming or moving never changes an item's URL.
 *
 * ```ts
 * const item = await cloud.drive.save('chair.glb', await viewer.exportScene())
 * await viewer.load(await cloud.drive.fileUrl(item.id))   // private: a signed URL, 1 hour
 * const link = await cloud.drive.share(item.id)            // anyone with the link
 * ```
 */
export class CloudDrive {
    constructor(private _endpoint: () => string, private _auth: CloudAuth) {}

    private async _fetch<T = any>(route: string, init: RequestInit = {}, as: 'json' | 'blob' = 'json'): Promise<T> {
        const res = await this._request(route, init)
        return (as === 'blob' ? res.blob() : res.json()) as Promise<T>
    }

    private async _request(route: string, init: RequestInit = {}): Promise<Response> {
        if (!this._auth.key) throw new Error('cloud.drive: not signed in (cloud.auth.signIn())')
        const res = await fetch(`${this._endpoint().replace(/\/+$/, '')}/api/v1/drive${route}`, {
            ...init, credentials: 'omit', headers: {...init.headers as Record<string, string>, authorization: `Bearer ${this._auth.key}`},
        })
        if (!res.ok) {
            const body = await res.json().catch(() => null) as {message?: string, error?: string} | null
            throw new CloudDriveError(`cloud.drive: ${body?.message ?? body?.error ?? `the server answered ${res.status}`}`, res.status)
        }
        return res
    }

    private _send<T = any>(method: string, route: string, body?: unknown) {
        return this._fetch<T>(route, {method, headers: {'content-type': 'application/json'}, body: JSON.stringify(body ?? {})})
    }

    /**
     * A file's bytes to a route that takes one file with PUT: one request up to 90 MB, a bigger file (up to 1 GB) in parts
     * of 50 MB (services/cloud/src/parts.ts): a start, the parts, then a complete with the same Content-Type; the answer
     * is the PUT's. A failed part upload is dropped.
     */
    private async _put<T = any>(route: string, blob: Blob): Promise<T> {
        if (blob.size <= CloudDrive.ONE_REQUEST_BYTES) return this._fetch<T>(route, {method: 'PUT', body: blob})
        const type: Record<string, string> = blob.type ? {'content-type': blob.type} : {}
        const at = route + (route.includes('?') ? '&' : '?')
        const started = await this._fetch<{upload?: string, part_size: number, part_count: number} & T>(`${at}upload=start&size=${blob.size}`, {method: 'PUT', headers: type})
        if (!started.upload) return started // nothing to send: the PUT's own answer
        const upload = `${at}upload=${encodeURIComponent(started.upload)}`
        try {
            const parts: {part: number, etag: string}[] = []
            for (let part = 1; part <= started.part_count; part++) {
                const bytes = blob.slice((part - 1) * started.part_size, part * started.part_size)
                parts.push({part, etag: (await this._fetch<{etag: string}>(`${upload}&part=${part}`, {method: 'PUT', body: bytes})).etag})
            }
            // the body as bytes: the only Content-Type is the file's, as on the start
            return await this._fetch<T>(`${upload}&complete`, {method: 'PUT', headers: type, body: new TextEncoder().encode(JSON.stringify({parts}))})
        } catch (e) {
            await this._fetch(upload, {method: 'DELETE'}).catch(() => undefined)
            throw e
        }
    }

    /** The most one upload request takes (the server's UPLOAD_MAX_BYTES); a bigger file goes up in parts, up to 1 GB. */
    static readonly ONE_REQUEST_BYTES = 90 * 1024 * 1024

    /** Saves a file as a new item (a free name like `chair (2).glb` when the name is taken); up to 1 GB (over 90 MB in parts). */
    save(name: string, blob: Blob, o: {folder?: string, visibility?: DriveItem['visibility']} = {}): Promise<DriveItem> {
        const q = new URLSearchParams({name, ...o.folder !== undefined ? {folder: o.folder} : {}, ...o.visibility ? {visibility: o.visibility} : {}})
        return this._put(`/files?${q}`, blob)
    }

    /** Saves files that belong together as one item; `entry` is the one its URL opens (default: the first). */
    async saveFolder(name: string, files: {path: string, blob: Blob}[], o: {folder?: string, entry?: string, visibility?: DriveItem['visibility']} = {}): Promise<DriveItem> {
        const item = await this._send<DriveItem>('POST', '/items', {name, folder: o.folder, entry: o.entry ?? files[0]?.path, visibility: o.visibility})
        try {
            for (const f of files) await this.write(item.id, f.path, f.blob)
        } catch (e) {
            // a folder saved in part is of no use, and one made shared would stay public: it goes
            await this.remove(item.id).catch(() => undefined)
            throw e
        }
        return this.item(item.id)
    }

    /**
     * Writes one file of an item, new or in place of the one at that path: how an app saves a document again without a new
     * item (its id, name, folder, visibility and links stay).
     *
     * `ifMatch` is the `etag` {@link readTagged} gave: when the file changed since, nothing is written and it throws a
     * {@link CloudDriveError} with the status 412. For a file of one request (up to 90 MB).
     */
    async write(id: string, path: string, blob: Blob, o: {ifMatch?: string} = {}): Promise<void> {
        const route = `/items/${encodeURIComponent(id)}/${path.split('/').map(encodeURIComponent).join('/')}`
        if (!o.ifMatch) await this._put(route, blob)
        else if (blob.size > CloudDrive.ONE_REQUEST_BYTES) throw new Error('cloud.drive: ifMatch takes a file of up to 90 MB')
        else await this._fetch(route, {method: 'PUT', body: blob, headers: {'if-match': o.ifMatch}})
    }

    /**
     * A folder's folders and items (default: the app's folder), and the path to it. With `usage: true` also the bytes in the
     * person's whole drive and what it holds; ask for it only to show it: the server adds up every file.
     */
    list(folder?: string, o: {usage?: boolean} = {}): Promise<{folder: DriveFolder, path: {id: string, name: string}[], folders: DriveFolder[], items: DriveItem[], usage?: {used: number, quota: number}}> {
        const q = new URLSearchParams({...folder !== undefined ? {folder} : {}, ...o.usage ? {usage: '1'} : {}}).toString()
        return this._fetch(q && '?' + q)
    }

    /** The folder or the item at a path of names, from the top of the drive (`/Apps/My editor/chair.glb`). */
    resolve(path: string): Promise<{folder?: DriveFolder, item?: DriveItem}> {
        return this._fetch(`/resolve?path=${encodeURIComponent(path)}`)
    }

    /** An item and its files. */
    item(id: string): Promise<DriveItem & {files: {path: string, size: number, content_type: string}[]}> {
        return this._fetch(`/items/${encodeURIComponent(id)}`)
    }

    /** Reads a file of an item (default: its entry). */
    async read(id: string, path?: string): Promise<Blob> {
        path ??= (await this.item(id)).entry ?? ''
        return this._fetch(`/items/${encodeURIComponent(id)}/${path.split('/').map(encodeURIComponent).join('/')}`, {}, 'blob')
    }

    /** Reads a file of an item with its version, for {@link write} with `ifMatch`. */
    async readTagged(id: string, path: string): Promise<{blob: Blob, etag?: string}> {
        const res = await this._request(`/items/${encodeURIComponent(id)}/${path.split('/').map(encodeURIComponent).join('/')}`)
        return {blob: await res.blob(), etag: res.headers.get('etag') ?? undefined}
    }

    rename(id: string, name: string): Promise<DriveItem> {
        return this._send('PATCH', `/items/${encodeURIComponent(id)}`, {name})
    }

    move(id: string, folder: string): Promise<DriveItem> {
        return this._send('PATCH', `/items/${encodeURIComponent(id)}`, {folder})
    }

    async remove(id: string): Promise<void> {
        await this._send('DELETE', `/items/${encodeURIComponent(id)}`)
    }

    /** Anyone with the item URL can open it; returns that URL. */
    async share(id: string): Promise<string> {
        return (await this._send<DriveItem>('PATCH', `/items/${encodeURIComponent(id)}`, {visibility: 'link'})).url
    }

    /** Private again: the item URL stops working for others. */
    async unshare(id: string): Promise<void> {
        await this._send('PATCH', `/items/${encodeURIComponent(id)}`, {visibility: 'private'})
    }

    /** The item under a new id: every URL of it given out before stops working. */
    newId(id: string): Promise<DriveItem> {
        return this._send('POST', `/items/${encodeURIComponent(id)}/new-id`)
    }

    /**
     * A URL to load a file of an item with (default: its entry), e.g. `viewer.load(url)`. For a private item it is signed
     * for the whole item, so the files it refers to by relative path load too; valid for `ttl` seconds (default 1 hour).
     */
    async fileUrl(id: string, path?: string, ttl?: number): Promise<string> {
        const item = await this.item(id)
        const file = (path ?? item.entry ?? '').split('/').map(encodeURIComponent).join('/')
        if (item.visibility === 'link') return item.url.slice(0, item.url.indexOf(`/${item.id}/`) + item.id.length + 2) + file
        const {url} = await this._send<{url: string}>('POST', `/items/${encodeURIComponent(id)}/sign`, {ttl})
        return url + file
    }

    /** A new folder (default: in the app's folder). */
    newFolder(name: string, parent?: string): Promise<DriveFolder> {
        return this._send('POST', '/folders', {name, parent})
    }
}
