import {createDiv, createStyles, escapeHtml, getOrCall, onChange, parseFileExtension, serialize, timeout} from 'ts-browser-helpers'
import styles from './LoadingScreenPlugin.css?inline'
import {LoadingScreenLoader, loadingScreenLoaders, LogoPreset, logoPresets} from './loaders'
import {closestLogoPreset, logoSvg} from './loaders/logo'
import {uiButton, uiDropdown, uiFolderContainer, uiInput, uiSlider, uiToggle} from 'uiconfig.js'
import {AAssetManagerProcessStatePlugin} from '../base/AAssetManagerProcessStatePlugin'
import {ThreeViewer} from '../../viewer'
import {Color} from 'three'

/** The settings of the {@link LoadingScreenPlugin} that can be passed to its constructor. */
export type LoadingScreenPluginOptions = Partial<Pick<LoadingScreenPlugin, 'preset' | 'colors' | 'presetFromBackground' | 'logoMode' | 'loader' | 'logoImage' | 'background' | 'textColor' |
    'backgroundOpacity' | 'backgroundBlur' | 'loadingTextHeader' | 'errorTextHeader' | 'showFileNames' | 'showProcessStates' | 'showProgress' | 'maxFileNames' | 'minimizeOnSceneObjectLoad'>>

// what these settings are when nobody changed them: the preset gives them then
const defaultBackground = '#ffffff', defaultText = '#222222', defaultOpacity = 0.5, defaultLogo = 'https://threepipe.org/logo.svg'

interface FileRow {name: string, state: string, progress?: number | undefined, group?: boolean}

/**
 * Loading Screen Plugin
 *
 * Shows a configurable loading screen overlay over the canvas.
 *
 * The logo on it fills with the progress. Its look is a preset, chosen for the background of the scene, or set one with
 * optional changes:
 *
 * ```typescript
 * new ThreeViewer({plugins: [new LoadingScreenPlugin({preset: 'Sticker', colors: ['#0b3dff', '#2f7bff', '#0a2bb8']})]})
 * ```
 *
 * @category Plugins
 */
@uiFolderContainer('Loading Screen')
export class LoadingScreenPlugin extends AAssetManagerProcessStatePlugin {
    public static readonly PluginType = 'LoadingScreenPlugin'

    styles = styles

    private static _instances = 0
    /** @internal Another number for each loading screen on the page */
    readonly instance = LoadingScreenPlugin._instances++

    /**
     * The loaders to choose from with {@link loader}. Add one with {@link addLoader}.
     */
    spinners: LoadingScreenLoader[] = [...loadingScreenLoaders]

    /**
     * Add a loader, or replace the one with the same name, and show it.
     *
     * ```typescript
     * loadingScreen.addLoader({
     *     name: 'Rocket',
     *     html: '<div class="rocket">🚀</div>',
     *     styles: '.rocket { transform: translateY(calc(var(--loading-progress) * -100px)) }',
     * })
     * ```
     */
    addLoader(loader: LoadingScreenLoader, select = true) {
        this.spinners = [...this.spinners.filter(s => s.name !== loader.name), loader]
        if (select) this.loader = loader.name
        this.uiConfig?.uiRefresh?.(true, 'postFrame')
        this.refresh()
    }

    refresh() {
        if (!this._viewer) return
        this._updateMainDiv(this._isPreviewing ? this._previewState : this._viewer.assetManager.processState, false)
    }

    /**
     * The name of the loader, one of {@link spinners}. (Files saved by 0.8 and before have the index 0, when there was one loader: they show the first one.)
     */
    @uiDropdown('Loader', undefined, (that: LoadingScreenPlugin) => ({children: () => that.spinners.map(s => ({label: s.name, value: s.name}))}))
    @onChange(LoadingScreenPlugin.prototype.refresh)
    @serialize() loader: string | number = 'Logo'

    /**
     * The look of the logo, and with it the background and the text: a name in {@link logoPresets}. Empty is automatic, see {@link presetFromBackground}.
     */
    @uiDropdown('Preset', undefined, {children: [{label: 'Automatic', value: ''}, ...Object.keys(logoPresets).map(value => ({label: value, value}))]})
    @onChange(LoadingScreenPlugin.prototype.refresh)
    @serialize() preset = ''

    /**
     * Without a {@link preset}, use the one that fits the background color of the scene. When off, it is the first preset, on white.
     */
    @uiToggle('Preset from background')
    @onChange(LoadingScreenPlugin.prototype.refresh)
    @serialize() presetFromBackground = true

    /**
     * Other colors for the preset, one to three, as hex or any css color.
     */
    @onChange(LoadingScreenPlugin.prototype.refresh)
    @serialize() colors: string[] = []

    /**
     * Show the logo in 3D, or in 2D as an svg. `auto` is 3D, unless the user asked for less motion. The svg is always first:
     * 3D starts when the load goes on for longer than 0.4 seconds and the page is idle, so it does not make the load longer.
     */
    @uiDropdown('Logo mode', ['auto', '3d', '2d'].map(value => ({label: value, value})))
    @onChange(LoadingScreenPlugin.prototype.refresh)
    @serialize() logoMode: 'auto' | '3d' | '2d' = 'auto'

    get is3D() {
        return this.logoMode === '3d' || this.logoMode === 'auto' && !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    }

    private _look?: LogoPreset
    /** The preset that is used now, with {@link colors}, {@link background} and {@link textColor} when they are set. */
    get look(): LogoPreset {
        return this._look ??= this._getLook()
    }

    private _getLook(): LogoPreset {
        const scene = this.presetFromBackground ? this._viewer?.scene.backgroundColor : undefined
        const set = this.background !== defaultBackground ? this.background : undefined
        let background = set ?? (scene ? '#' + scene.getHexString() : defaultBackground)
        let preset = logoPresets[this.preset]
        if (preset) background = set ?? preset.background
        else preset = logoPresets[this.presetFromBackground ? closestLogoPreset('#' + new Color(background).getHexString()) : Object.keys(logoPresets)[0]]
        return {...preset, background, colors: this.colors.length ? this.colors : preset.colors, text: this.textColor !== defaultText ? this.textColor : preset.text}
    }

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
     * like `+ 500 textures … 26% downloading` (see {@link fileKinds}). 0 always groups the files.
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
     * Minimize when the scene has objects: what loads then shows in a small box in the corner, and the scene stays visible.
     * During the first load it waits for `scene.environment` too, as a scene can be black without it.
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
    @serialize() backgroundOpacity = defaultOpacity

    @uiSlider('Background Blur', [0, 100])
    @onChange(LoadingScreenPlugin.prototype.refresh)
    @serialize() backgroundBlur = 24

    @uiInput('Background Color')
    @onChange(LoadingScreenPlugin.prototype.refresh)
    @serialize() background = defaultBackground

    @uiInput('Text Color')
    @onChange(LoadingScreenPlugin.prototype.refresh)
    @serialize() textColor = defaultText

    /**
     * Default logo image shown during loading. The threepipe logo is not loaded from this url, it is drawn: see {@link preset}.
     * With any other image, the loader is the progress bar unless you set another {@link loader}.
     * @default 'https://threepipe.org/logo.svg'
     */
    static LS_DEFAULT_LOGO = defaultLogo

    @uiInput('Logo Image')
    @onChange(LoadingScreenPlugin.prototype.refresh)
    @serialize() logoImage = LoadingScreenPlugin.LS_DEFAULT_LOGO

    private _isPreviewing = false
    private _previewState = new Map<string, {state: string, progress?: number}>()
    private _previewTimer?: ReturnType<typeof setInterval>

    /**
     * Show the loading screen with a made-up load that runs in a loop, to try the settings and the loaders.
     */
    @uiButton('Toggle preview')
    togglePreview() {
        this.maximize()
        this._isPreviewing = !this._isPreviewing
        clearInterval(this._previewTimer)
        if (this._isPreviewing) {
            let progress = 0
            const step = () => {
                // stays a moment at the end, then starts again
                progress = progress >= 120 ? 0 : progress + 2
                this._previewState = progress ? this._previewState : new Map()
                this._previewState.set('environment.hdr', {state: progress < 50 ? 'downloading' : 'processing', progress: Math.min(progress * 2, 100)})
                this._previewState.set('file.glb', {state: progress < 100 ? 'downloading' : 'processing', progress: Math.min(progress, 100)})
                this.refresh()
            }
            step()
            this._previewTimer = setInterval(step, 100)
            this.show()
        } else {
            this.refresh()
            this.hideWithDelay()
        }
    }

    loadingElement = createDiv({classList: ['loadingScreenLoadingElement'], addToBody: false})
    filesElement = createDiv({classList: ['loadingScreenFilesElement'], addToBody: false})
    logoElement = createDiv({classList: ['loadingScreenLogoElement'], addToBody: false})

    /**
     * @param options - settings like the {@link preset}, or the element to add it to
     * @param container - the element to add it to, by default the container of the viewer
     */
    constructor(options: LoadingScreenPluginOptions | HTMLElement = {}, container?: HTMLElement) {
        const element = 'nodeType' in options ? options : container
        super('LoadingScreen', element)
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
        for (const [k, v] of [['role', 'progressbar'], ['aria-valuemin', '0'], ['aria-valuemax', '100']]) this._mainDiv.setAttribute(k, v)
        if (options !== element) Object.assign(this, options)
    }

    private _isHidden = false
    // since it came on the screen there was nothing in the scene, or that was loaded since
    private _isFirstLoad = true
    // a scene was there without the loading screen over it
    private _wasSeen = false

    get visible() {
        return !this._isHidden
    }

    async hide() {
        this._isHidden = true
        this._mainDiv.style.opacity = '0'
        this._mainDiv.classList.add('hidingLoadingScreen')
        await timeout(502)
        if (this._isHidden) {
            this._mainDiv.style.display = 'none'
            this._showMainDiv()
            this._stop()
            this._wasSeen = !!this._viewer?.scene.modelRoot?.children.length
        }
    }
    async hideWithDelay() {
        this._isHidden = true
        await timeout(this.hideDelay)
        if (!this._isHidden) return
        return this.hide()
    }
    show() {
        // a disabled loading screen stays hidden: the scene's hierarchy updates (showOnSceneEmpty, a load after the
        // scene was cleared) call show() directly, which skipped the check _updateMainDiv makes
        if (!this.enabled) return
        if (!this._isHidden) return
        this._isHidden = false
        this._isFirstLoad = !this._viewer?.scene.modelRoot?.children.length
        this._updateBackground()
        this._mainDiv.classList.remove('loadingScreenDone')
        this._showMainDiv()
        this._mainDiv.style.display = 'flex'
        this._start()
    }

    protected _showMainDiv() {
        // this._mainDiv.style.opacity = this.opacity.toString()
        this._mainDiv.style.opacity = '1'
        this._mainDiv.classList.remove('hidingLoadingScreen')
    }
    /** It is a small box in the corner, see {@link minimize} */
    get isMinimized() {
        return this._mainDiv.classList.contains('minimizedLoadingScreen')
    }
    @uiButton('Minimize')
    minimize() {
        this._setMinimized(true)
        if (!this.showFileNames) this.loadingElement.style.display = 'block'
    }
    @uiButton('Maximize')
    maximize() {
        this._setMinimized(false)
        this.loadingElement.style.display = ''
    }

    private _setMinimized(minimized: boolean) {
        if (minimized === this.isMinimized) return
        this._mainDiv.classList.toggle('minimizedLoadingScreen', minimized)
        // a loader can be another one in the small box: the logo has no 3D there
        if (!this._stopLoader) return
        this._stop()
        this._start()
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
    private _batch = {state: undefined as unknown, files: new Map<string, string>(), run: new Set<string>(), grouped: false, idleSince: 0}

    private _progress = 0
    /**
     * The progress of the current load, 0 to 1: the mean of its files, each counted the same. It is 1 when nothing is left
     * to load, and starts again with the next file. It can go back when a file brings more files (a glTF and its textures).
     * The css of the loading screen has it in `--loading-progress`.
     */
    get progress() {
        return this._progress
    }

    private _updateBatch(processState: Map<string, {state: string, progress?: number|undefined}>) {
        const loading = [...processState].filter(([_, v]) => v.state !== 'error')
        const batch = this._batch
        // A load can have short gaps, for example between a glTF file and its textures. A longer one starts a new batch.
        const ended = loading.length > 0 && batch.idleSince > 0 && Date.now() - batch.idleSince > this.hideDelay
        if (batch.state !== processState || ended) {
            batch.state = processState
            batch.files.clear()
            batch.run.clear()
            batch.grouped = false
        }
        if (batch.idleSince && loading.length > 0) batch.run.clear()
        batch.idleSince = loading.length > 0 ? 0 : batch.idleSince || Date.now()
        for (const [path] of loading) {
            if (!batch.files.has(path)) batch.files.set(path, this._fileKind(path))
            batch.run.add(path)
        }
        // done and failed files count as 1, a file that is downloaded and still processed too
        const left = loading.reduce((sum, [_, v]) => sum + (v.state === 'processing' ? 0 : 1 - (v.progress || 0) / 100), 0)
        this._progress = batch.run.size ? 1 - left / batch.run.size : 0
        // stays grouped until the batch ends, so the list does not change its layout for the last files
        if (processState.size > this.maxFileNames) batch.grouped = true
    }

    /** The rows of the file list: one per file, or one per kind of file when there are more than {@link maxFileNames}. */
    protected _getFileRows(processState: Map<string, {state: string, progress?: number|undefined}>): FileRow[] {
        const batch = this._batch
        const row = (path: string, v = {state: 'done', progress: 100} as Omit<FileRow, 'name'>) => ({...v, name: (path || '').replace(/[?#].*$/, '').split('/').pop() || ''})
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
        const files: FileRow[] = [], grouped: FileRow[] = [], failed: FileRow[] = []
        groups.forEach(({kind, files: all}) => {
            const active = all.find(f => f.state !== 'done')
            if (!active) return
            const progress = Math.floor(all.reduce((sum, f) => sum + (f.progress || 0), 0) / all.length)
            const list = active.state === 'error' ? failed : all.length === 1 ? files : grouped
            list.push(all.length === 1 ? active : {state: active.state, name: `${all.length} ${kind}`, progress, group: true})
        })
        // like a tree: the files by name, then the groups that they bring, as a glTF file and `+ 500 textures`
        return [...files, ...grouped, ...failed].map(({group, ...v}) => group && files.length ? {...v, name: '+ ' + v.name} : v)
    }

    private _loader?: LoadingScreenLoader
    private _loaderHTML = ''
    private _stopLoader?: () => void
    private _start() {
        if (!this._isHidden && !this._stopLoader) this._stopLoader = this._loader?.start?.(this.loadingElement, this)
    }
    private _stop() {
        this._stopLoader?.()
        this._stopLoader = undefined
    }

    // it is the threepipe logo, which is drawn, and not an image
    private get _isOwnLogo() {
        return this.logoImage === defaultLogo
    }
    protected _updateLoader(text: string) {
        const byName = (name: string | number) => this.spinners.find(s => s.name === name)
        let loader = byName(this.loader) ?? this.spinners[this.loader as number] ?? this.spinners[0]
        // the logo of the app, or none, in place of the threepipe one: also for an index in an older file
        if (loader.name === 'Logo' && !this._isOwnLogo) loader = byName('Progress bar') ?? loader
        if (loader !== this._loader) {
            this._stop()
            this._loader = loader
            if (this.stylesheetLoader) this.stylesheetLoader.textContent = loader.styles ?? ''
        }
        // compared with the html that was set: update() can change the element
        const html = typeof loader.html === 'function' ? loader.html(text, this) : loader.html
        if (html !== this._loaderHTML) {
            this._stop()
            this.loadingElement.innerHTML = this._loaderHTML = html
        }
        this._mainDiv.style.setProperty('--loading-progress', this._progress.toFixed(4))
        this._mainDiv.setAttribute('aria-valuenow', Math.floor(this._progress * 100).toString())
        this._mainDiv.setAttribute('aria-label', text)
        loader.update?.(this.loadingElement, this._progress)
        this._start()
    }

    protected _updateMainDiv(processState: Map<string, {state: string, progress?: number|undefined}>, updateVisibility = true) {
        if (!this._viewer) return
        if (!this._contentDiv) return
        if (!this.enabled) {
            // (also during a load. It shows again when it is enabled before that ends)
            this._mainDiv.style.display = 'none'
            this._isHidden = true
            this._stop()
            return
        }
        this._mainDiv.classList.toggle('loadingScreenDone', !processState.size && this.hideOnFilesLoad)
        this._updateBatch(processState)
        this._look = undefined
        if (this.showFileNames) {
            let text = ''
            // The name on the left and the status on the right. A long name is truncated with an ellipsis, the status stays visible (see the css)
            this._getFileRows(processState).forEach(v => {
                // the state is last: it stays at the right edge when the progress shows
                // (100% of the download: what comes after it has no number)
                const status = (this.showProgress && v.progress && !(v.state === 'processing' && v.progress >= 100) ? `<span class="loadingScreenFileProgress">${v.progress.toFixed(0)}%</span>` : '') +
                    (this.showProcessStates ? `<span class="loadingScreenProcessState">${escapeHtml(v.state)}</span>` : '')
                text += `<div class="loadingScreenFileEntry"><span class="loadingScreenFileName">${escapeHtml(v.name)}</span>` +
                    (status ? `<span class="loadingScreenFileStatus">${status}</span>` : '') + '</div>'
            })
            this._setHTML(this.filesElement, text)
        } else {
            this._setHTML(this.filesElement, '')
        }
        const errors = [...processState.values()].filter(v => v.state === 'error')
        const onlyErrors = errors.length > 0 && errors.length === processState.size && !this.hideOnOnlyErrors
        const header = onlyErrors ? this.errorTextHeader : this.loadingTextHeader
        this._setHTML(this._contentDiv, escapeHtml(header))
        this._updateLoader(header)
        this._updateBackground()
        // ;(this._mainDiv.style as any).backdropFilter = `blur(${this.backgroundBlur}px)`
        this._mainDiv.style.color = this._isOwnLogo ? this.look.text : this.textColor
        // the logo is the loader, or an image over it
        this._setHTML(this.logoElement, this._loader?.name === 'Logo' ? '' : this._isOwnLogo ? logoSvg(this.look.colors, this.instance) : this.logoImage ? `<img class="loadingScreenLogoImage" src=${JSON.stringify(this.logoImage)}/>` : '')
        if (updateVisibility) {
            this._updateVisibility(processState, errors.length)
        }
    }

    private _updateBackground() {
        // It covers a scene that is still being made: a model that is there before the end would be a dark blur behind the
        // logo. And a preset always covers it: its background can be far from the one of the scene, and half of each fits neither
        const covers = this._isOwnLogo && this.backgroundOpacity === defaultOpacity && (this._isFirstLoad || !!logoPresets[this.preset])
        const opacity = covers ? 1 : this.backgroundOpacity
        this._mainDiv.style.setProperty('--b-opacity', opacity.toString())
        this._mainDiv.style.setProperty('--b-background', this._isOwnLogo ? this.look.background : this.background)
        this._mainDiv.style.setProperty('--b-blur', this.backgroundBlur + 'px')
    }

    protected _updateVisibility(processState: Map<string, {state: string, progress?: number|undefined}>, errors: number) {
        if (!this._viewer) return false
        // (files that failed stay in the process state: alone they do not bring it back, or it would come on every change of the scene)
        const nothingLoads = processState.size === 0 || errors === processState.size && this.hideOnOnlyErrors
        if (this.hideOnFilesLoad && nothingLoads && !this._isHidden) {
            this.hideDelay ? this.hideWithDelay() : this.hide()
            return true
        } else if (!nothingLoads && this.showOnFilesLoading && this._isHidden) {
            const sceneObjects = this._viewer.scene.modelRoot.children
            // (a scene without an environment is still being made, until it was seen once)
            if (sceneObjects.length > 0 && this.minimizeOnSceneObjectLoad && (this._viewer.scene.environment || this._wasSeen)) this.minimize()
            else this.maximize()
            this.show()
            return true
        }
        return false
    }

    protected _onProcessStateUpdate() {
        if (!this._isPreviewing) super._onProcessStateUpdate()
    }

    // disables showOnSceneEmpty
    isEditor = false

    // the look can be from the background of the scene
    private _backgroundChanged = () => this.refresh()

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
                    timeout(this.hideDelay + 300).then(() => this._isHidden || this._isPreviewing || this.minimize()) // when all is loaded it fades out as it is
            }
        } else if (this.minimizeOnSceneObjectLoad)
            this.maximize()
    }

    stylesheet?: HTMLStyleElement
    stylesheetLoader?: HTMLStyleElement
    onAdded(viewer: ThreeViewer) {
        this.stylesheet = createStyles(this.styles, viewer.container)
        this._loader = undefined
        this.stylesheetLoader = createStyles('', viewer.container) // of the selected loader, see _updateLoader

        viewer.scene.addEventListener('sceneUpdate', this._sceneUpdate)
        viewer.scene.addEventListener('backgroundChanged', this._backgroundChanged)
        super.onAdded(viewer)
    }
    onRemove(viewer: ThreeViewer) {
        viewer.scene.removeEventListener('sceneUpdate', this._sceneUpdate)
        viewer.scene.removeEventListener('backgroundChanged', this._backgroundChanged)
        clearInterval(this._previewTimer)
        this._isPreviewing = false
        this._stop()
        this.stylesheet?.remove()
        this.stylesheet = undefined
        this.stylesheetLoader?.remove()
        this.stylesheetLoader = undefined
        return super.onRemove(viewer)
    }
}

