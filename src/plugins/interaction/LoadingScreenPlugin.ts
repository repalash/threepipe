import {createDiv, createStyles, escapeHtml, getOrCall, onChange, parseFileExtension, serialize, timeout} from 'ts-browser-helpers'
import styles from './LoadingScreenPlugin.css?inline'
import spinner1 from './loaders/spinner1.css?inline'
import {uiButton, uiDropdown, uiFolderContainer, uiInput, uiSlider, uiToggle} from 'uiconfig.js'
import {AAssetManagerProcessStatePlugin} from '../base/AAssetManagerProcessStatePlugin'
import {ThreeViewer} from '../../viewer'

interface FileRow {name: string, state: string, progress?: number | undefined}

/**
 * Loading Screen Plugin
 *
 * Shows a configurable loading screen overlay over the canvas.
 *
 * @category Plugins
 */
@uiFolderContainer('Loading Screen')
export class LoadingScreenPlugin extends AAssetManagerProcessStatePlugin {
    public static readonly PluginType = 'LoadingScreenPlugin'

    styles = styles

    spinners = [{
        styles: spinner1,
        html: '<span class="loader"></span>',
    }]
    refresh() {
        if (!this._viewer) return
        this._updateMainDiv(this._isPreviewing ? this._previewState : this._viewer.assetManager.processState, false)
    }

    @uiDropdown('Loader', ['Spinner 1'].map((v, i) => ({value: i, label: v})))
    @serialize() loader = 0

    @uiInput('Loading text header')
    @onChange(LoadingScreenPlugin.prototype.refresh)
    @serialize() loadingTextHeader = 'Loading Files'
    @uiInput('Error text header')
    @serialize() errorTextHeader = 'Error Loading Files'

    @uiToggle('Show file names')
    @onChange(LoadingScreenPlugin.prototype.refresh)
    @serialize() showFileNames = true

    /**
     * The most files listed by name. When more load at the same time, the list has a row per kind of file instead,
     * like `downloading: 500 textures - 26%` (see {@link fileKinds}). 0 always groups the files.
     * @default 8
     */
    @uiInput('Max file names')
    @onChange(LoadingScreenPlugin.prototype.refresh)
    @serialize() maxFileNames = 8

    /**
     * The name of each kind of file in a grouped list, by the mime type of the importer of the file: the whole type or
     * the part before the slash. `''` is for all other files.
     */
    fileKinds: Record<string, string> = {
        'image': 'textures',
        'model': 'models',
        'model/mtl': 'materials',
        'video': 'videos',
        '': 'files',
    }

    @uiToggle('Show process states')
    @onChange(LoadingScreenPlugin.prototype.refresh)
    @serialize() showProcessStates = true

    @uiToggle('Show progress')
    @onChange(LoadingScreenPlugin.prototype.refresh)
    @serialize() showProgress = true

    @uiToggle('Hide on only errors')
    @serialize() hideOnOnlyErrors = true
    @uiToggle('Hide on files load')
    @serialize() hideOnFilesLoad = true
    @uiToggle('Hide on scene object load')
    @serialize() hideOnSceneObjectLoad = false
    /**
     * Minimize when scene has objects
     * Note: also checks for scene.environment and doesnt minimize when environment is null or undefined
     * @default true
     */
    @uiToggle('Minimize on scene object load')
    @serialize() minimizeOnSceneObjectLoad = true

    @uiToggle('Show when files start loading')
    @serialize() showOnFilesLoading = true
    @uiToggle('Show when scene empty')
    @serialize() showOnSceneEmpty = true

    @uiInput('Hide delay (ms)')
    @serialize() hideDelay = 500

    @uiSlider('Background Opacity', [0, 1])
    @onChange(LoadingScreenPlugin.prototype.refresh)
    @serialize() backgroundOpacity = 0.5

    @uiSlider('Background Blur', [0, 100])
    @onChange(LoadingScreenPlugin.prototype.refresh)
    @serialize() backgroundBlur = 24

    @uiInput('Background Color')
    @onChange(LoadingScreenPlugin.prototype.refresh)
    @serialize() background = '#ffffff'

    @uiInput('Text Color')
    @onChange(LoadingScreenPlugin.prototype.refresh)
    @serialize() textColor = '#222222'

    /**
     * Default logo image shown during loading
     * @default 'https://threepipe.org/logo.svg'
     */
    static LS_DEFAULT_LOGO = 'https://threepipe.org/logo.svg'

    @uiInput('Logo Image')
    @onChange(LoadingScreenPlugin.prototype.refresh)
    @serialize() logoImage = LoadingScreenPlugin.LS_DEFAULT_LOGO

    private _isPreviewing = false
    private _previewState = new Map([['file.glb', {state: 'downloading', progress: 50}], ['environment.hdr', {state: 'adding'}]])

    @uiButton('Toggle preview')
    togglePreview() {
        this.maximize()
        this._isPreviewing = !this._isPreviewing
        this.refresh()
        if (this._isPreviewing)
            this.show()
        else
            this.hideWithDelay()
    }

    loadingElement = createDiv({classList: ['loadingScreenLoadingElement'], addToBody: false})
    filesElement = createDiv({classList: ['loadingScreenFilesElement'], addToBody: false})
    logoElement = createDiv({classList: ['loadingScreenLogoElement'], addToBody: false})

    constructor(container?: HTMLElement) {
        super('LoadingScreen', container)
        // const popupClose = createDiv({
        //     id: 'assetManagerLoadingScreenClose',
        //     addToBody: false,
        //     innerHTML: '&#10005',
        // })
        // popupClose.addEventListener('click', () => {
        //     this._mainDiv.style.display = 'none'
        // })
        // this._mainDiv.appendChild(popupClose)

        this._mainDiv.prepend(this.loadingElement)
        this._mainDiv.prepend(this.logoElement)
        this._mainDiv.appendChild(this.filesElement)
    }

    private _isHidden = false

    get visible() {
        return !this._isHidden
    }

    async hide() {
        this._isHidden = true
        this._mainDiv.style.opacity = '0'
        await timeout(502)
        if (this._isHidden) {
            this._mainDiv.style.display = 'none'
            this._showMainDiv()
        }
    }
    async hideWithDelay() {
        this._isHidden = true
        await timeout(this.hideDelay)
        if (!this._isHidden) return
        return this.hide()
    }
    show() {
        if (!this._isHidden) return
        this._isHidden = false
        this._showMainDiv()
        this._mainDiv.style.display = 'flex'
    }

    protected _showMainDiv() {
        // this._mainDiv.style.opacity = this.opacity.toString()
        this._mainDiv.style.opacity = '1'
    }
    @uiButton('Minimize')
    minimize() {
        this._mainDiv.classList.add('minimizedLoadingScreen')
        if (!this.showFileNames) this.loadingElement.style.display = 'block'
    }
    @uiButton('Maximize')
    maximize() {
        this._mainDiv.classList.remove('minimizedLoadingScreen')
        this.loadingElement.style.display = ''
    }

    private _temp = document.createElement('template')
    private _setHTML(elem: HTMLElement, html:string) {
        this._temp.innerHTML = html
        // Compare the parsed content instead of raw strings, as browsers might change html after setting.
        if (this._temp.innerHTML.trim() !== elem.innerHTML.trim()) elem.innerHTML = html
    }

    protected _fileKind(path: string) {
        const ext = parseFileExtension(path).toLowerCase()
        const importer = ext ? this._viewer?.assetManager.importer.importers.find(i => getOrCall(i.ext)?.includes(ext)) : undefined
        const mime = importer?.mime?.[0] ?? ''
        return this.fileKinds[mime] ?? this.fileKinds[mime.split('/')[0]] ?? this.fileKinds['']
    }

    // The files of the current load and their kind. A file leaves the process state when it is done, so the size and the
    // progress of a group need the files seen so far.
    private _batch = {state: undefined as unknown, files: new Map<string, string>(), grouped: false, idleSince: 0}

    private _updateBatch(processState: Map<string, {state: string}>) {
        const loading = [...processState].filter(([_, v]) => v.state !== 'error')
        const batch = this._batch
        // A load can have short gaps, for example between a glTF file and its textures. A longer one starts a new batch.
        const ended = loading.length > 0 && batch.idleSince > 0 && Date.now() - batch.idleSince > this.hideDelay
        if (batch.state !== processState || ended) {
            batch.state = processState
            batch.files.clear()
            batch.grouped = false
        }
        batch.idleSince = loading.length > 0 ? 0 : batch.idleSince || Date.now()
        for (const [path] of loading) if (!batch.files.has(path)) batch.files.set(path, this._fileKind(path))
        // stays grouped until the batch ends, so the list does not change its layout for the last files
        if (processState.size > this.maxFileNames) batch.grouped = true
        return batch
    }

    /** The rows of the file list: one per file, or one per kind of file when there are more than {@link maxFileNames}. */
    protected _getFileRows(processState: Map<string, {state: string, progress?: number|undefined}>): FileRow[] {
        const batch = this._updateBatch(processState)
        const row = (path: string, v = {state: 'done', progress: 100} as Omit<FileRow, 'name'>) => ({...v, name: (path || '').split('/').pop() || ''})
        if (!batch.grouped) return [...processState].map(([path, v]) => row(path, v))

        const groups = new Map<string, {kind: string, files: FileRow[]}>()
        const add = (key: string, kind: string, file: FileRow) => {
            if (!groups.has(key)) groups.set(key, {kind, files: []})
            groups.get(key)!.files.push(file)
        }
        batch.files.forEach((kind, path) => {
            const v = processState.get(path)
            add(kind, kind, row(path, v?.state === 'error' ? undefined : v)) // a failed file is done, and also in the error row
        })
        processState.forEach((v, path) => {
            const kind = batch.files.get(path) ?? this._fileKind(path)
            if (v.state === 'error') add('error ' + kind, kind, row(path, v))
        })
        return [...groups.values()].flatMap(({kind, files}) => {
            const active = files.find(f => f.state !== 'done')
            if (!active) return []
            if (files.length === 1) return [active]
            const progress = files.reduce((sum, f) => sum + (f.progress || 0), 0) / files.length
            return [{state: active.state, name: `${files.length} ${kind}`, progress: Math.floor(progress)}]
        })
    }

    protected _updateMainDiv(processState: Map<string, {state: string, progress?: number|undefined}>, updateVisibility = true) {
        if (!this._viewer) return
        if (!this._contentDiv) return
        if (!this.enabled) {
            this._mainDiv.style.display = 'none'
            return
        }
        if (this.showFileNames) {
            let text = ''
            // One element per row: on a narrow screen the name is truncated with an ellipsis, and the state and progress stay visible (see the css)
            this._getFileRows(processState).forEach(v => {
                text += '<div class="loadingScreenFileEntry">' +
                    (this.showProcessStates ? `<span class="loadingScreenFileState"><span class="loadingScreenProcessState">${escapeHtml(v.state)}</span>: </span>` : '') +
                    `<span class="loadingScreenFileName">${escapeHtml(v.name)}</span>` +
                    (this.showProgress && v.progress ? `<span class="loadingScreenFileProgress"> - ${v.progress.toFixed(0)}%</span>` : '') +
                    '</div>'
            })
            this._setHTML(this.filesElement, text)
        } else {
            this._setHTML(this.filesElement, '')
        }
        const errors = [...processState.values()].filter(v => v.state === 'error')
        if (errors.length > 0 && errors.length === processState.size && !this.hideOnOnlyErrors) {
            this._setHTML(this._contentDiv, escapeHtml(this.errorTextHeader))
        } else {
            this._setHTML(this._contentDiv, escapeHtml(this.loadingTextHeader))
        }
        this._setHTML(this.loadingElement, this.spinners[this.loader].html)
        this._mainDiv.style.setProperty('--b-opacity', this.backgroundOpacity.toString())
        this._mainDiv.style.setProperty('--b-background', this.background)
        this._mainDiv.style.setProperty('--b-blur', this.backgroundBlur + 'px')
        // ;(this._mainDiv.style as any).backdropFilter = `blur(${this.backgroundBlur}px)`
        this._mainDiv.style.color = this.textColor
        this._setHTML(this.logoElement, this.logoImage ? `<img class="loadingScreenLogoImage" src=${JSON.stringify(this.logoImage)}/>` : '')
        if (updateVisibility) {
            this._updateVisibility(processState, errors.length)
        }
    }

    protected _updateVisibility(processState: Map<string, {state: string, progress?: number|undefined}>, errors: number) {
        if (!this._viewer) return false
        if (this.hideOnFilesLoad && (processState.size === 0 ||
            errors === processState.size && this.hideOnOnlyErrors) && !this._isHidden) {
            this.hideDelay ? this.hideWithDelay() : this.hide()
            return true
        } else if (processState.size > 0 && this.showOnFilesLoading && this._isHidden) {
            const sceneObjects = this._viewer.scene.modelRoot.children
            if (sceneObjects.length > 0 && this.minimizeOnSceneObjectLoad && this._viewer.scene.environment) this.minimize()
            else this.maximize()
            this.show()
            return true
        }
        return false
    }

    // disables showOnSceneEmpty
    isEditor = false

    private _sceneUpdate = (e: any) => {
        if (!this._viewer) return
        if (!e.hierarchyChanged) return
        const sceneObjects = this._viewer.scene.modelRoot.children
        if (sceneObjects.length === 0 && this.showOnSceneEmpty && !this.isEditor) {
            this.show()
        }
        if (sceneObjects.length > 0) {
            // case - objects loaded, clear current scene, load loaded objects
            // load - process state 0, hide with delay. clear scene shows loading screen, loading current object doesnt change process state...
            const processState = this._viewer.assetManager.processState
            const errors = [...processState.values()].filter(v => v.state === 'error')
            if (!this._updateVisibility(processState, errors.length)) {
                if (this.hideOnSceneObjectLoad)
                    this.hideWithDelay()
                else if (this.minimizeOnSceneObjectLoad && this._viewer.scene.environment)
                    timeout(this.hideDelay + 300).then(() => this.minimize())
            }
        } else if (this.minimizeOnSceneObjectLoad)
            this.maximize()
    }

    stylesheet?: HTMLStyleElement
    stylesheetLoader?: HTMLStyleElement[]
    onAdded(viewer: ThreeViewer) {
        this.stylesheet = createStyles(this.styles, viewer.container)
        this.stylesheetLoader = this.spinners.map(s => createStyles(s.styles, viewer.container))

        viewer.scene.addEventListener('sceneUpdate', this._sceneUpdate)
        super.onAdded(viewer)
    }
    onRemove(viewer: ThreeViewer) {
        viewer.scene.removeEventListener('sceneUpdate', this._sceneUpdate)
        this.stylesheet?.remove()
        this.stylesheet = undefined
        this.stylesheetLoader?.forEach(s => s.remove())
        this.stylesheetLoader = undefined
        return super.onRemove(viewer)
    }
}

