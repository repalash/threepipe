import {AssetExporterPlugin, AViewerPluginSync, IObject3D, uiButton, uiFolderContainer, uiInput} from 'threepipe'

/**
 * Transfr Share Plugin
 * A sample plugin that provides helpers to export and upload scene to a server and get a shareable link.
 * It uses the options from the {@link AssetExporterPlugin} to export the scene or object, and can be configured using it's ui.
 *
 * Uses the free service [transfr.one](https://transfr.one/) by default which deletes the files after 7 days,
 * but the url can be changed to a custom backend or a self-hosted version of transfr.
 * A file larger than {@link maxSingleUploadBytes} is sent in parts (transfr's multipart upload), and joined into one
 * file with one link.
 *
 * Note: since the uploaded files are publicly accessible by anyone by default, it is recommended to encrypt the file using the exporter options or use a secure backend.
 */
@uiFolderContainer('Share Link')
export class TransfrSharePlugin extends AViewerPluginSync {
    public static readonly PluginType = 'TransfrSharePlugin'

    toJSON: any = null
    enabled = true

    dependencies = [AssetExporterPlugin]

    @uiInput('Server URL')
        serverUrl = 'https://transfr.one/scene.glb'
    @uiInput()
        queryParam = 'm'
    @uiInput()
        pageUrl = window.location.href
    // @uiInput()
    rawSuffix = '?raw'
    processStateKey = 'transfr.one/scene.glb'
    /**
     * Largest file sent in one request. A larger file is sent in parts. transfr.one takes up to 100 MB (100000000
     * bytes) in one request; Cloudflare refuses a larger request body.
     */
    maxSingleUploadBytes = 100_000_000
    /**
     * How many times a part that failed (a network error or a server error) is sent again before the upload fails.
     */
    partRetries = 2

    baseUrls: Record<string, string> = {
        'editor': '',
        'viewer': '',
    }

    async exportObject(model?: IObject3D) {
        const exporter = this._viewer?.getPlugin(AssetExporterPlugin)
        if (!this._viewer) throw new Error('TransfrSharePlugin: AssetExporter not found')
        return model ?
            this._viewer.export(model, exporter?.exportOptions ?? {format: 'glb'}) :
            this._viewer.exportScene(exporter?.exportOptions ?? {})
    }

    /**
     * Export and get the link  of the 3d model or scene
     * @param model
     */
    async getLink(model?: IObject3D) {
        const obj = await this.exportObject(model)
        if (!obj) {
            throw new Error('Failed to export object or scene')
        }
        return await this.uploadFile(obj) + this.rawSuffix
    }

    /**
     * Uploads a file to {@link serverUrl} and returns its link (without {@link rawSuffix}). A file larger than
     * {@link maxSingleUploadBytes} is sent in parts, with its progress in the asset manager's process state.
     * Throws with the server's message when the upload fails, e.g. when the file is too large.
     * @param file - the file to upload
     */
    async uploadFile(file: Blob): Promise<string> {
        const path = this.processStateKey
        this._viewer?.assetManager.setProcessState(path, {state: 'Uploading'})
        try {
            const text = file.size > this.maxSingleUploadBytes ?
                await this._uploadInParts(file, (progress)=>this._viewer?.assetManager.setProcessState(path, {state: 'Uploading', progress})) :
                await this._send('PUT', this.serverUrl, file)
            const link = text.trim()
            try {
                new URL(link)
            } catch (e) {
                throw new Error('Invalid URL ' + link)
            }
            return link
        } finally {
            this._viewer?.assetManager.setProcessState(path, undefined)
        }
    }

    /**
     * transfr's multipart upload: start with the size, send each part of `part_size` bytes (the last one shorter),
     * then complete with every part's number and etag. Replies the same as a single upload.
     * @param file - the file
     * @param onProgress - called with the percent of the file sent, after each part
     */
    private async _uploadInParts(file: Blob, onProgress?: (progress: number)=>void): Promise<string> {
        const url = new URL(this.serverUrl)
        url.search = 'uploads&size=' + file.size
        const started = JSON.parse(await this._send('POST', url.href, undefined, {'Accept': 'application/json'})) as {
            ['upload_url']: string, ['part_size']: number, ['part_count']: number
        }
        const parts: {part: number, etag: string}[] = []
        for (let part = 1; part <= started.part_count; part++) {
            const start = (part - 1) * started.part_size
            const end = Math.min(start + started.part_size, file.size)
            parts.push(await this._uploadPart(started.upload_url + '&part=' + part, file.slice(start, end)))
            onProgress?.(end / file.size * 100)
        }
        return this._send('POST', started.upload_url + '&complete', JSON.stringify({parts}), {'Content-Type': 'application/json'})
    }

    /**
     * Sends one part of a multipart upload. A part can be sent again under the same number, so a brief network drop
     * or a server error does not lose the parts already sent: it is retried {@link partRetries} times.
     */
    private async _uploadPart(url: string, piece: Blob): Promise<{part: number, etag: string}> {
        for (let attempt = 0; ; attempt++) {
            try {
                const reply = JSON.parse(await this._send('PUT', url, piece))
                return {part: reply.part, etag: reply.etag}
            } catch (e: any) {
                if (attempt >= this.partRetries || e?.status && e.status < 500) throw e
            }
        }
    }

    /**
     * Sends a request and returns the reply as text. Throws an error with the server's message and `status` when the
     * reply is not 200.
     */
    private async _send(method: string, url: string, body?: BodyInit, headers?: Record<string, string>): Promise<string> {
        const res = await fetch(url, {method, body, headers})
        const text = await res.text()
        if (res.status !== 200) {
            let message = text.trim()
            try {
                message = JSON.parse(message).error ?? message
            } catch (e) { /* a plain text reply */ }
            throw Object.assign(new Error('Failed to upload file: ' + (message || res.status)), {status: res.status})
        }
        return text
    }
    private _exporting = false

    /**
     * Upload the scene and copy the link to clipboard along with the base url and query param if provided
     * @param base
     * @param param
     */
    async shareLink(base?: string|URL, param?: string) {
        if (this._exporting) return null
        this._exporting = true
        let link = await this.getLink().catch(e=>{
            this._viewer?.console.error(e)
            this._viewer?.dialog.alert('Error: Failed to share scene: \n' + e.message)
            return null
        })

        if (link) {
            if (base) {
                const url = typeof base === 'string' ?
                    new URL(this.baseUrls[base] ?? base) : base
                url.searchParams.set(param || this.queryParam || 'm', link)
                link = url.href
            }
            let copied = false
            try {
                if (window && window.navigator && navigator.clipboard) {
                    await navigator.clipboard.writeText(link)
                    copied = true
                }
            } catch (e) {
                console.error('Failed to copy link', e)
            }
            this._viewer?.dialog.alert('Link' + (copied ? ' Copied' : '') + ': ' + link + '\n\nNote: File will be deleted in 7 days')
        }
        this._exporting = false
        return link
    }

    @uiButton('Share editor link', (t: TransfrSharePlugin)=>({hidden: ()=>!t.baseUrls.editor}))
    async shareEditorLink() {
        return this.shareLink(this.baseUrls.editor, this.queryParam)
    }
    @uiButton('Share viewer link', (t: TransfrSharePlugin)=>({hidden: ()=>!t.baseUrls.viewer}))
    async shareViewerLink() {
        return this.shareLink(this.baseUrls.viewer, this.queryParam)
    }
    @uiButton('Share page link', (t: TransfrSharePlugin)=>({hidden: ()=>!t.pageUrl}))
    async sharePageLink() {
        return this.shareLink(this.pageUrl, this.queryParam)
    }
    @uiButton('Share glb link')
    async shareGlb() {
        return this.shareLink()
    }
}
