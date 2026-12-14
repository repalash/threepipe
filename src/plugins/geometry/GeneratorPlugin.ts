import {Loader, Object3D} from 'three'
import {serialize} from 'ts-browser-helpers'
import {uiFolderContainer, UiObjectConfig, uiSlider, uiToggle} from 'uiconfig.js'
import {AViewerPluginEventMap, AViewerPluginSync, ThreeViewer} from '../../viewer'
import {ILoader, ImportAddOptions, Importer} from '../../assetmanager'
import {IObject3D, IObjectExtension} from '../../core/IObject'
import type {Object3DGeneratorPlugin} from '../extras/Object3DGeneratorPlugin'
import {FrameFadePlugin} from '../pipeline/FrameFadePlugin'
import {ProgressivePlugin} from '../pipeline/ProgressivePlugin'
import {PickingPlugin} from '../interaction/PickingPlugin'
// The app's threepipe, which generator modules use instead of bundling their own copy. A namespace import: it is read
// only when a module is imported, after the whole library has loaded, so the cycle with the index is fine.
import * as threepipe from '../../index'

/** A documented parameter of a generator */
export interface GeneratorParam {
    /** 'color': a '#rrggbb' string */
    type: 'number' | 'boolean' | 'string' | 'color'
    default: number | boolean | string
    min?: number
    max?: number
    step?: number
    /** The allowed values of a string parameter */
    options?: string[]
    doc: string
    /** The section of the panel: 'shape' (default), 'look' (colours, materials), 'detail' (level of detail) */
    group?: string
}

/** What a generator makes and its parameters: the `generator` export of a generator module */
export interface GeneratorInfo {
    name: string
    label: string
    kind: 'model' | 'scene'
    /** Changes when the output changes for the same parameters and seed */
    version: string
    doc?: string
    params: Record<string, GeneratorParam>
    /** The default seed */
    seed: number
    /** Named style presets of the same family: the parameter values each sets */
    presets?: Record<string, Record<string, any>>
}

/** What `generate` gets */
export interface GenerateContext {
    /** Every parameter of the generator, with its default when not given, clamped to its range */
    params: Record<string, any>
    seed: number
    viewer: ThreeViewer
    /** The packages of the app, {@link GeneratorPlugin.provided}: `provided.threepipe` is the app's threepipe */
    provided: Record<string, any>
}

/** What `generate` returns */
export interface GenerateResult {
    object: Object3D
    /** Frees what the result made (geometries, materials) and gives back what it changed in the viewer */
    dispose(): void
    /**
     * Advances what moves (wind, turning parts), in seconds. While a result has it, GeneratorPlugin calls it every frame
     * and keeps the viewer rendering, like GLTFAnimationPlugin.
     */
    update?(delta: number, time: number): void
    /**
     * Applies parameters without a new build (a scene's view or time of day): resolves true when it did, false when
     * they need a new build. GeneratorPlugin tries it first when the seed did not change.
     */
    setParams?(params: Record<string, any>): boolean | Promise<boolean>
    /** Named camera views (a scene's), the first is the opening view */
    views?: Record<string, () => void>
    /** Named times of day (a scene's) */
    times?: Record<string, () => void | Promise<void>>
    /** Credits of the assets it uses */
    credits?: string
}

/** A generator module: an ES module with these two exports */
export interface GeneratorModule {
    generator: GeneratorInfo
    generate(ctx: GenerateContext): Promise<GenerateResult>
}

/**
 * The recipe of a generated object, in `object.userData.generator`: enough to build it again. It is saved with the
 * object (glTF extras), next to the generated geometry.
 */
export interface GeneratorRecipe {
    /** The module's absolute URL */
    url: string
    name: string
    version: string
    params: Record<string, any>
    seed: number
}

export interface GeneratorImportOptions extends ImportAddOptions {
    /** Parameter values; the others take their defaults */
    params?: Record<string, any>
    /** The seed (the generator's default when not given) */
    seed?: number
}

export interface GeneratorPluginEventMap extends AViewerPluginEventMap {
    /** A generated object was built, or built again after a change */
    generate: {object: IObject3D, result: GenerateResult}
}

interface Live {
    module: GeneratorModule
    result?: GenerateResult
    /** The build that is running; changes made meanwhile give one more build after it, with the latest values */
    running?: Promise<void>
    again?: boolean
    /** The params and seed of the current result: a build with the same ones is skipped */
    built?: string
}

/** Marks the object a generator returned, under the generated object (saved in glTF extras) */
const OUTPUT_KEY = 'generatorOutput'

/**
 * GeneratorPlugin
 *
 * Loads procedural generators as live objects: an ES module builds an object from documented parameters and a seed,
 * and the object's panel has a control per parameter. A change builds it again.
 *
 * ```ts
 * viewer.addPluginSync(GeneratorPlugin)
 * const barrel = await viewer.load('https://files.threepipe.org/p/generators/v1/model-barrel.js', {
 *     fileExtension: 'tpgen', params: {staves: 18}, seed: 3,
 * })
 * ```
 *
 * The object keeps its recipe in `userData.generator` ({@link GeneratorRecipe}). A saved file keeps the generated
 * geometry, so any viewer opens it, and the recipe: with this plugin it is built again live when it loads.
 *
 * Importing a module runs its code. Only modules under {@link trustedUrls} run: by default the page's own origin and
 * threepipe's generators (`https://files.threepipe.org/p/generators/`).
 *
 * @category Plugins
 */
@uiFolderContainer('Generators')
export class GeneratorPlugin extends AViewerPluginSync<GeneratorPluginEventMap> {
    public static readonly PluginType = 'GeneratorPlugin'

    /**
     * The global object a built generator module reads its packages from (`globalThis.__threepipeGenerators.threepipe`):
     * the plugin puts {@link provided} there before it imports a module. Part of the module format, do not change.
     */
    static readonly PROVIDED_GLOBAL = '__threepipeGenerators'

    /** The URLs whose modules may run, besides the page's own origin: threepipe's generators */
    static DEFAULT_TRUSTED_URLS = ['https://files.threepipe.org/p/generators/']

    enabled = true

    /** Generated objects that move (their result has `update`) animate */
    @uiToggle() @serialize() animate = true

    /** Speed of that animation */
    @uiSlider('Animation speed', [0, 4], 0.01) @serialize() animationSpeed = 1

    /** A click on any part of a generated object selects the object (its panel has the parameters), not the part (PickingPlugin) */
    @uiToggle('Select whole object') @serialize() selectWholeObject = true

    /**
     * The packages a generator module uses from the app instead of bundling them: threepipe, and what the app adds,
     * like `'@threepipe/webgi-plugins'` for generators that use its effects
     * (`plugin.provided['@threepipe/webgi-plugins'] = await import('@threepipe/webgi-plugins')`).
     * A module reads them once, when it is first imported in the page.
     */
    provided: Record<string, any> = {threepipe}

    /**
     * Where generator modules may run from. Importing a module runs its code, and a loaded file can name any module in
     * its recipe, so only modules under these run. Each entry is a folder URL ending in `/` (every module under it),
     * an origin (`https://example.com`: every module on it) or the URL of one module. Only `http(s):` and `file:`
     * modules run, never `blob:` or `data:`.
     *
     * Default: the page's origin (its own files: the document's origin, so a sandboxed page, like one on a file host,
     * has none) and {@link GeneratorPlugin.DEFAULT_TRUSTED_URLS}. To run a module from
     * somewhere else, add its folder: `plugin.trustedUrls.push('https://example.com/generators/')`. Trust a folder
     * only when you trust everyone who can write to it (on a file host where anyone can upload, trust the one folder,
     * not the host).
     */
    trustedUrls: string[] = [...pageOrigin(), ...GeneratorPlugin.DEFAULT_TRUSTED_URLS]

    /**
     * Generators offered in the editor's Add menu (Object3DGeneratorPlugin, as `generator-<key>`): key to module URL.
     * Set before adding the plugin, or call {@link refreshAddMenu} after a change.
     */
    known: Record<string, string> = {}

    private _live = new Map<IObject3D, Live>()
    /**
     * Each object's Generator folder, refreshed after a build.
     * todo: refreshing the object's UI reaches an extension's folder with uiconfig.js > 0.5.2 (repalash/uiconfig.js#30,
     *  bug log T61): when threepipe depends on that release, refresh the object's uiConfig instead and remove this.
     */
    private _folders = new WeakMap<IObject3D, UiObjectConfig>()
    /** The module each folder shows the parameters of */
    private _folderModules = new WeakMap<UiObjectConfig, GeneratorModule>()
    private _modules = new Map<string, Promise<GeneratorModule>>()
    private _watched = new WeakSet<IObject3D>()
    /** Objects made by this plugin (load, create): their children before the first build are the app's, not saved output */
    private _made = new WeakSet<IObject3D>()
    /** Objects whose module is being imported: cancelled when the object is removed meanwhile */
    private _importing = new Map<IObject3D, {cancelled: boolean}>()

    private _importer = (() => {
        // eslint-disable-next-line @typescript-eslint/no-this-alias
        const plugin = this
        return new Importer(class GeneratorLoader extends Loader implements ILoader {
            importOptions?: GeneratorImportOptions
            async loadAsync(url: string) {
                return plugin.load(url, this.importOptions)
            }
        }, ['tpgen'], ['text/javascript+tpgen'], false)
    })()

    private _extension: IObjectExtension = {
        uuid: 'GeneratorPlugin',
        isCompatible: o => !!o.userData?.generator,
        getUiConfig: o => this._uiConfig(o),
    }

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        viewer.assetManager.importer.addImporter(this._importer)
        viewer.object3dManager.registerObjectExtension(this._extension)
        // as GeometryGeneratorPlugin: objects added anywhere (loaded files too) come through object3dManager
        viewer.object3dManager.getObjects().forEach(object => this._objectAdd({object}))
        viewer.object3dManager.addEventListener('objectAdd', this._objectAdd)
        viewer.object3dManager.addEventListener('objectRemove', this._objectRemove)
        viewer.forPlugin<Object3DGeneratorPlugin>('Object3DGeneratorPlugin', p => this.refreshAddMenu(p), p => p.removeObject3DGenerators('generator-'), this)
        viewer.addEventListener('postFrame', this._postFrame)
        viewer.forPlugin(PickingPlugin, p => p.addEventListener('hitObject', this._hitObject), p => p.removeEventListener('hitObject', this._hitObject), this)
    }

    onRemove(viewer: ThreeViewer) {
        viewer.removeEventListener('postFrame', this._postFrame)
        this._animating(false)
        viewer.object3dManager.removeEventListener('objectAdd', this._objectAdd)
        viewer.object3dManager.removeEventListener('objectRemove', this._objectRemove)
        viewer.object3dManager.unregisterObjectExtension(this._extension)
        viewer.assetManager.importer.removeImporter(this._importer)
        for (const o of [...this._live.keys(), ...this._importing.keys()]) this._release(o)
        super.onRemove(viewer)
    }

    /** Lists {@link known} in the editor's Add menu */
    refreshAddMenu(plugin = this._viewer?.getPlugin<Object3DGeneratorPlugin>('Object3DGeneratorPlugin')) {
        plugin?.addObject3DGenerators('generator-', Object.fromEntries(Object.entries(this.known).map(([key, url]) =>
            [key, (params: any) => this.create(url, params ?? {})])))
    }

    /** The absolute URL of a module (relative URLs are relative to the page) */
    resolveUrl(url: string) {
        return new URL(url, typeof location !== 'undefined' ? location.href : undefined).href
    }

    /** If a module at this URL may run: it is under one of {@link trustedUrls} */
    isTrusted(url: string) {
        let u: URL
        try {
            u = new URL(this.resolveUrl(url))
        } catch {
            return false
        }
        if (!['http:', 'https:', 'file:'].includes(u.protocol)) return false
        // an encoded slash could be read as a folder by the server, after this check
        if (/%2f|%5c/i.test(u.pathname)) return false
        const path = u.origin === 'null' ? u.href.replace(/[?#].*$/, '') : u.origin + u.pathname
        return this.trustedUrls.some(entry => {
            let t: URL
            try {
                t = new URL(entry)
            } catch {
                return false
            }
            if (t.protocol !== u.protocol) return false
            const base = t.origin === 'null' ? t.href.replace(/[?#].*$/, '') : t.origin + t.pathname
            // an origin parses as its root folder (`https://example.com` is `https://example.com/`)
            return base.endsWith('/') ? path.startsWith(base) : path === base
        })
    }

    /** The generator module at `url`, imported once. Rejects when it is not trusted ({@link trustedUrls}) or not a generator */
    async module(url: string): Promise<GeneratorModule> {
        if (!this.isTrusted(url)) throw new Error(`GeneratorPlugin: ${url} is not under a trusted URL (GeneratorPlugin.trustedUrls)`)
        const href = this.resolveUrl(url)
        let m = this._modules.get(href)
        if (!m) {
            // the module reads threepipe (and what else the app provides) from here, when it is first imported
            const g = globalThis as any
            g[GeneratorPlugin.PROVIDED_GLOBAL] = Object.assign(g[GeneratorPlugin.PROVIDED_GLOBAL] || {}, this.provided)
            m = import(/* @vite-ignore */ href).then((mod: any) => {
                const info = mod?.generator
                if (!info || typeof info.name !== 'string' || !info.params || typeof info.params !== 'object' || typeof mod.generate !== 'function')
                    throw new Error(`GeneratorPlugin: ${href} is not a generator module (exports generator and generate)`)
                return mod as GeneratorModule
            })
            m.catch(() => this._modules.get(href) === m && this._modules.delete(href))
            this._modules.set(href, m)
        }
        return m
    }

    /** Every parameter of the generator: the given value or its default, numbers clamped to their range */
    resolveParams(info: GeneratorInfo, params: Record<string, any> = {}) {
        const out: Record<string, any> = {}
        for (const [k, s] of Object.entries(info.params)) {
            let v = params[k] ?? s.default
            if (s.type === 'number') {
                v = Number(v)
                if (!Number.isFinite(v)) v = s.default
                if (s.min !== undefined) v = Math.max(s.min, v)
                if (s.max !== undefined) v = Math.min(s.max, v)
            } else if (s.type === 'boolean') v = !!v
            else if (s.type === 'color') v = typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : s.default
            else {
                v = String(v)
                if (s.options && !s.options.includes(v)) v = s.default
            }
            out[k] = v
        }
        return out
    }

    /** Builds the generator at `url` into a new object (what `viewer.load` returns for a `tpgen` file); not added to the scene */
    async load(url: string, options: GeneratorImportOptions = {}): Promise<IObject3D> {
        const module = await this.module(url)
        if (!this._viewer) throw new Error('GeneratorPlugin: removed from the viewer while ' + url + ' was imported')
        const info = module.generator
        const root = this._root(this.resolveUrl(url), info.label, info.name, options)
        const live: Live = {module}
        this._live.set(root, live)
        const recipe = root.userData.generator as GeneratorRecipe
        setParams(recipe, this.resolveParams(info, options.params))
        recipe.version = info.version
        recipe.seed = seedOf(options.seed, info.seed)
        try {
            await this._build(root, live)
        } catch (e) {
            this._release(root)
            throw e
        }
        return root
    }

    /** A new object for the generator at `url`, returned at once and built when the module has loaded (the editor's Add menu) */
    create(url: string, options: {params?: Record<string, any>, seed?: number} = {}): IObject3D {
        const root = this._root(this.resolveUrl(url), url.split('/').pop()!.replace(/\.js$/, ''), '', options)
        this.regenerate(root, {params: options.params}).catch(err => console.error('GeneratorPlugin: could not build', url, err))
        return root
    }

    private _root(url: string, label: string, name: string, options: {params?: Record<string, any>, seed?: number}) {
        const root = new Object3D() as IObject3D
        this._made.add(root)
        this._watch(root) // disposed before it is added to a scene (viewer.import), its result is released too
        root.name = label
        // no seed given: the generator's own, set when its module has loaded (seedOf)
        root.userData.generator = {url, name, version: '', params: {...options.params}, seed: options.seed} as GeneratorRecipe
        return root
    }

    /** Builds a generated object again, with changed parameters or seed (the others stay) */
    async regenerate(object: IObject3D, changes: {params?: Record<string, any>, seed?: number} = {}) {
        const recipe = object.userData.generator as GeneratorRecipe | undefined
        if (!recipe) return
        let live = this._live.get(object)
        if (!live) {
            let pending = this._importing.get(object)
            if (!pending) this._importing.set(object, pending = {cancelled: false})
            let module: GeneratorModule
            try {
                module = await this.module(recipe.url)
            } finally {
                if (this._importing.get(object) === pending) this._importing.delete(object)
            }
            // removed from the scene or disposed meanwhile, or the plugin was removed (added again, it builds the objects
            // in the scene then)
            if (pending.cancelled || !this._viewer) return
            live = this._live.get(object) // made meanwhile by another call
            if (!live) {
                live = {module}
                this._live.set(object, live)
                const info = module.generator
                if (!recipe.name) {
                    recipe.name = info.name
                    object.name = info.label
                }
                if (recipe.version && recipe.version !== info.version)
                    console.warn(`GeneratorPlugin: ${recipe.url} is version ${info.version}, the object was made with version ${recipe.version}`)
                recipe.version = info.version
                recipe.seed = seedOf(recipe.seed, info.seed)
                setParams(recipe, this.resolveParams(info, recipe.params))
            }
        }
        if (changes.params) setParams(recipe, this.resolveParams(live.module.generator, {...recipe.params, ...changes.params}))
        if (changes.seed !== undefined) recipe.seed = seedOf(changes.seed, recipe.seed)
        await this._build(object, live)
    }

    /**
     * Puts what moves back to its start: the objects whose result has `update` are built again (at rest) and the
     * animation time is 0. For a recording or a screenshot that starts from the same state every time.
     */
    async resetAnimation() {
        this._time = 0
        this._lastFrame = 0
        await Promise.all([...this._live].filter(([, l]) => l.result?.update).map(([o, l]) => {
            l.built = undefined // the same parameters: built anyway
            return this._build(o, l)
        }))
    }

    /** What the generator returned for a generated object (its views, times, credits), while it is live */
    resultOf(object: IObject3D): GenerateResult | undefined {
        return this._live.get(object)?.result
    }

    private async _build(root: IObject3D, live: Live): Promise<void> {
        // one build at a time per object. Changes while it runs (a dragged slider sends many) are folded into one more
        // build with the latest values, so a slow generator follows the slider instead of queueing a build per event
        if (live.running) {
            live.again = true
            return live.running
        }
        const run = (async() => {
            try {
                do {
                    live.again = false
                    await this._buildOnce(root, live)
                } while (live.again && this._live.get(root) === live)
            } finally {
                live.running = undefined
            }
        })()
        live.running = run
        return run
    }

    private async _buildOnce(root: IObject3D, live: Live) {
        const viewer = this._viewer
        if (!viewer) return
        const recipe = root.userData.generator as GeneratorRecipe
        // the values of this build: the recipe can change while it runs (then one more build follows, see _build)
        const params = {...recipe.params}, seed = recipe.seed
        // nothing changed since the last build (a panel refresh sends the controls' values back): no build
        const key = JSON.stringify([params, seed])
        if (live.result && live.built === key) return
        const current = () => this._live.get(root) === live && !!this._viewer // not released meanwhile
        // what the result can apply in place (a scene's view or time of day): no new build
        if (live.result?.setParams && live.built && JSON.parse(live.built)[1] === seed) {
            const applied = await live.result.setParams({...params})
            if (!current()) return
            if (applied) {
                live.built = key
                viewer.setDirty()
                this._refreshUi(root)
                return
            }
        }
        // the new result is made before the old one is disposed: a scene that stages the viewer keeps the app's state
        // saved once, and gives it back when the last one goes
        const result = await live.module.generate({params, seed, viewer, provided: this.provided})
        if (!current()) {
            result.dispose()
            return
        }
        if (live.result) {
            live.result.object.removeFromParent()
            live.result.dispose()
        } else {
            // a loaded object: its saved output gives way to the live one (a file from before the output was marked:
            // all its children; an object made here has none). Out of the scene, its geometries and materials are
            // disposed by object3dManager when nothing else uses them (a duplicate shares them with the original)
            const saved = root.children.filter(c => c.userData?.[OUTPUT_KEY])
            for (const c of saved.length || this._made.has(root) ? saved : [...root.children]) c.removeFromParent()
        }
        live.result = result
        live.built = key
        result.object.userData[OUTPUT_KEY] = true
        root.add(result.object)
        root.setDirty?.({refreshScene: true})
        this._refreshUi(root)
        this.dispatchEvent({type: 'generate', object: root, result})
    }

    /** The panel shows the current values (also after a change made in code), and the parameters of the module */
    private _refreshUi(root: IObject3D) {
        const folder = this._folders.get(root)
        const live = this._live.get(root)
        if (!folder) return
        if (live && this._folderModules.get(folder) !== live.module) this._fillFolder(root, folder)
        folder.uiRefresh?.(true, 'postFrame')
    }

    private _time = 0
    private _lastFrame = 0
    private _fadeDisabled = false

    /** Moves the generated objects that move, as GLTFAnimationPlugin does its clips: on postFrame, then setDirty for the next frame */
    private _postFrame = () => {
        const viewer = this._viewer
        const moving = viewer && this.animate && !this.isDisabled() ? [...this._live.values()].filter(l => l.result?.update) : []
        if (!viewer || !moving.length) {
            this._lastFrame = 0
            this._animating(false)
            return
        }
        const now = performance.now() / 1000
        // the wall time since the last frame, at most 0.1 s (after a pause or a hidden tab, no jump)
        let delta = this._lastFrame ? Math.min(now - this._lastFrame, 0.1) : 1 / 60
        this._lastFrame = now
        // a converge-mode video recording steps by its frame time (any frame rate), and waits while a frame converges:
        // nothing moves then, and the viewer is not set dirty (that would start the frame over and it would never converge)
        const d = viewer.getPlugin(ProgressivePlugin)?.postFrameConvergedRecordingDelta()
        if (d && d > 0) delta = d
        this._animating(true)
        if (d === 0) return
        delta *= this.animationSpeed
        if (delta === 0) return
        this._time += delta
        for (const l of moving) l.result!.update!(delta, this._time)
        // shadow maps are drawn only when the scene changes (RenderManager): what moved casts its shadow where it is now
        viewer.renderManager.resetShadows()
        viewer.setDirty()
    }

    /** No frame fade while something moves (it would blur the motion), as GLTFAnimationPlugin */
    private _animating(on: boolean) {
        if (on === this._fadeDisabled) return
        const fade = this._viewer?.getPlugin(FrameFadePlugin)
        if (on) fade?.disable(this)
        else fade?.enable(this)
        this._fadeDisabled = on
    }

    private _hitObject = (e: any) => {
        if (!this.selectWholeObject || this.isDisabled()) return
        const hit = e.intersects?.selectedObject as IObject3D | null | undefined
        if (!hit || e.intersects.selectedWidget) return
        let o: IObject3D | null = hit
        while (o && !o.userData?.generator) o = o.parent as IObject3D | null
        if (o && o !== hit) e.intersects.selectedObject = o
    }

    /** The object's result is released when the object is disposed */
    private _watch(o: IObject3D) {
        if (this._watched.has(o)) return
        this._watched.add(o)
        o.addEventListener('dispose', () => this._release(o))
    }

    private _release(o: IObject3D) {
        const pending = this._importing.get(o)
        if (pending) {
            pending.cancelled = true
            this._importing.delete(o)
        }
        const live = this._live.get(o)
        if (!live) return
        this._live.delete(o)
        live.result?.dispose()
    }

    /** An object with a recipe from a loaded file (or put back by an undo): built again when its module may run */
    private _objectAdd = (e: {object?: IObject3D}) => {
        const o = e.object
        const recipe = o?.userData?.generator as GeneratorRecipe | undefined
        if (!o || !recipe || typeof recipe.url !== 'string') return
        this._watch(o)
        if (this._live.has(o)) return // being built
        if (!this.isTrusted(recipe.url)) {
            console.warn(`GeneratorPlugin: ${recipe.url} is not under a trusted URL (GeneratorPlugin.trustedUrls): the saved geometry stays`)
            return
        }
        this.regenerate(o).catch(err => console.error('GeneratorPlugin: could not build', recipe.url, err))
    }

    /**
     * A generated object taken out of the scene (removeSceneModels, delete) gives its result back at once: a scene
     * restores the viewer. Put back (undo), it is built again (objectAdd).
     */
    private _objectRemove = (e: {object?: IObject3D}) => {
        const o = e.object
        if (o?.userData?.generator) this._release(o)
    }

    private _uiConfig(o: IObject3D): UiObjectConfig[] {
        const folder: UiObjectConfig = {type: 'folder', label: 'Generator', expanded: true, children: []}
        this._folders.set(o, folder)
        this._fillFolder(o, folder)
        return [folder]
    }

    /** The folder's controls, for the parameters of the object's module (none until the module has loaded) */
    private _fillFolder(o: IObject3D, folder: UiObjectConfig) {
        const recipe = o.userData.generator as GeneratorRecipe
        const live = this._live.get(o)
        const info = live?.module.generator
        if (live) this._folderModules.set(folder, live.module)
        const fail = (err: any) => console.error('GeneratorPlugin: could not build', recipe.url, err)
        const change = (changes: {params?: Record<string, any>, seed?: number}) => this.regenerate(o, changes).catch(fail)
        // a button that changes several values: one undo step (uiconfig records what a button returns)
        const undoable = (next: () => {params?: Record<string, any>, seed?: number}) => () => {
            const before = {params: {...recipe.params}, seed: recipe.seed}
            const after = next()
            change(after)
            return {undo: () => change(before), redo: () => change(after)}
        }
        const rows = new Map<string, UiObjectConfig>()
        for (const key of info ? Object.keys(info.params) : []) {
            const spec = info!.params[key]
            const base = {label: key, tooltip: spec.doc, property: [recipe.params, key] as [any, string], onChange: () => change({params: {[key]: recipe.params[key]}})}
            rows.set(key, spec.type === 'boolean' ? {...base, type: 'checkbox'} :
                spec.type === 'color' ? {...base, type: 'color'} :
                    spec.options ? {...base, type: 'dropdown', children: spec.options.map(v => ({label: v, value: v}))} :
                        spec.type === 'number' && spec.min !== undefined && spec.max !== undefined ? {...base, type: 'slider', bounds: [spec.min, spec.max], stepSize: spec.step} :
                            {...base, type: spec.type === 'number' ? 'number' : 'input'})
        }
        // the parameters in their sections: shape first, then the others (look, detail) in folders
        const groupOf = (key: string) => info?.params[key].group || 'shape'
        const groups = [...new Set(['shape', ...[...rows.keys()].map(groupOf)])]
        const sections = groups.flatMap((g): UiObjectConfig[] => {
            const children = [...rows].filter(([k]) => groupOf(k) === g).map(([, r]) => r)
            if (!children.length) return []
            return g === 'shape' ? children : [{type: 'folder', label: g[0].toUpperCase() + g.slice(1), expanded: g !== 'detail', children}]
        })
        const presets = info?.presets && Object.keys(info.presets).length ? info.presets : undefined
        const children: UiObjectConfig[] = [
            {type: 'input', label: 'Generator', property: [recipe, 'name'], readOnly: true},
            ...presets ? [{
                type: 'folder', label: 'Presets', expanded: false,
                children: Object.entries(presets).map(([name, values]) => ({type: 'button', label: name, value: undoable(() => ({params: {...values}}))})),
            }] : [],
            ...sections,
            {type: 'number', label: 'Seed', property: [recipe, 'seed'], stepSize: 1, onChange: (ev: any) => ev?.last !== false && change({seed: recipe.seed})},
            {type: 'button', label: 'New seed', value: undoable(() => ({seed: Math.floor(Math.random() * 1e6)}))},
            {type: 'button', label: 'Reset parameters', disabled: () => !this._live.get(o), value: undoable(() => {
                const i = this._live.get(o)?.module.generator
                return i ? {params: this.resolveParams(i, {}), seed: i.seed} : {}
            })},
        ]
        // in place: the folder may already be drawn
        ;(folder.children as UiObjectConfig[]).splice(0, Infinity, ...children)
    }
}

/** The parameters changed in place: the panel is bound to this object */
function setParams(recipe: GeneratorRecipe, params: Record<string, any>) {
    for (const k of Object.keys(recipe.params)) if (!(k in params)) delete recipe.params[k]
    Object.assign(recipe.params, params)
}

/**
 * The page's own origin as a trusted folder: the document's origin (`self.origin`), not the URL's (`location.origin`).
 * A sandboxed page (an opaque origin, `'null'`) has none: on a file host that serves pages sandboxed, the host's other
 * files are not the page's own.
 */
function pageOrigin(): string[] {
    const origin = (globalThis as any).origin
    return typeof origin === 'string' && /^https?:\/\/[^/]+$/.test(origin) ? [origin + '/'] : []
}

function seedOf(seed: any, fallback: number) {
    const s = Number(seed)
    return Number.isFinite(s) ? s : Number.isFinite(Number(fallback)) ? Number(fallback) : 1
}
