import {Loader, Object3D} from 'three'
import {UiObjectConfig} from 'uiconfig.js'
import {AViewerPluginSync, ThreeViewer} from '../../viewer'
import {ILoader, ImportAddOptions, Importer} from '../../assetmanager'
import {IObject3D, IObjectExtension} from '../../core/IObject'
import type {Object3DGeneratorPlugin} from '../extras/Object3DGeneratorPlugin'
import {FrameFadePlugin} from '../pipeline/FrameFadePlugin'
import {ProgressivePlugin} from '../pipeline/ProgressivePlugin'
import {UndoManagerPlugin} from '../interaction/UndoManagerPlugin'
import {PickingPlugin} from '../interaction/PickingPlugin'
// the app's threepipe, which generator modules read instead of bundling their own (a namespace import: read only when
// a module is imported, so the cycle with the index is fine)
import * as threepipe from '../../index'

/**
 * PROTOTYPE (2026-12-05). Plan: issues/open/catalog-generators-plan-2026-12-05.md.
 *
 * Loads procedural generators (props, worlds) as live objects: `viewer.load(url, {fileExtension: 'tpgen', params, seed})`.
 * A generator is an ES module that exports `generator` (what it makes and its documented parameters) and
 * `generate(ctx)`. The object gets a "Generator" panel in its UI (a control per parameter, the seed); a change builds
 * it again. Saved files keep the generated geometry (any viewer opens them) and the recipe in
 * `userData.generator` ({url, name, version, params, seed}); this plugin builds such objects again on load.
 *
 * Importing a module runs its code: only modules from {@link trustedOrigins} are run.
 */

export interface GeneratorParam {
    /** 'color': a '#rrggbb' string */
    type: 'number' | 'boolean' | 'string' | 'color'
    default: number | boolean | string
    min?: number
    max?: number
    step?: number
    /** the allowed values of a string parameter */
    options?: string[]
    doc: string
    /** the section of the panel: 'shape' (default), 'look' (colours, materials), 'detail' (level of detail) */
    group?: string
}

export interface GeneratorInfo {
    name: string
    label: string
    kind: 'model' | 'scene'
    /** bumped when the output changes for the same parameters and seed */
    version: string
    doc?: string
    params: Record<string, GeneratorParam>
    seed: number
    /** named style presets of the same family: parameter values a preset sets (very different things are separate generators) */
    presets?: Record<string, Record<string, any>>
}

export interface GenerateContext {
    params: Record<string, any>
    seed: number
    viewer: ThreeViewer
}

export interface GenerateResult {
    object: Object3D
    dispose(): void
    /**
     * Advances what moves (wind, turning parts), seconds. While a result has it, GeneratorPlugin calls it every frame and
     * keeps the viewer rendering (threepipe renders only when something is dirty), like GLTFAnimationPlugin.
     */
    update?(delta: number, time: number): void
    /**
     * Applies parameters without building again (a world's view, time of day, waves): resolves true when it did, false
     * when they need a new build. GeneratorPlugin tries it first.
     */
    setParams?(params: Record<string, any>): boolean | Promise<boolean>
    /** Named camera views (a world's), the first is the opening view */
    views?: Record<string, () => void>
    /** Named times of day (a world's) */
    times?: Record<string, () => void | Promise<void>>
    /** Credits of the assets it uses */
    credits?: string
}

export interface GeneratorModule {
    generator: GeneratorInfo
    generate(ctx: GenerateContext): Promise<GenerateResult>
}

/** What a generated object keeps in `userData.generator`, enough to build it again */
export interface GeneratorRecipe {
    url: string
    name: string
    version: string
    params: Record<string, any>
    seed: number
}

export interface GeneratorImportOptions extends ImportAddOptions {
    params?: Record<string, any>
    seed?: number
}

interface Live {
    module: GeneratorModule
    result?: GenerateResult
    /** the build that is running; changes made meanwhile give one more build after it, with the latest values */
    running?: Promise<void>
    again?: boolean
    /** the params and seed of the current result: a build with the same ones is skipped */
    built?: string
}

/**
 * @category Plugins
 */
export class GeneratorPlugin extends AViewerPluginSync {
    public static readonly PluginType = 'GeneratorPlugin'
    enabled = true
    toJSON: any = null

    /** Generated objects that move (their result has `update`) animate */
    animate = true
    /** Speed of that animation */
    animationSpeed = 1

    /**
     * The packages a generator module reads from the app instead of bundling them (its build lists them): threepipe,
     * and what the app adds, like `'@threepipe/webgi-plugins'` for worlds that use its effects
     * (`plugin.provided['@threepipe/webgi-plugins'] = await import('@threepipe/webgi-plugins')`).
     */
    provided: Record<string, any> = {threepipe}

    /** Origins whose generator modules may run. The page's own origin is added when the plugin is added. */
    trustedOrigins: string[] = ['https://files.threepipe.org']

    /**
     * Generators offered in the editor's Add menu (Object3DGeneratorPlugin, as `generator-<key>`): key to module URL.
     * Set before adding the plugin, or call {@link refreshAddMenu} after a change.
     */
    known: Record<string, string> = {}

    private _live = new Map<IObject3D, Live>()
    /** each object's Generator folder: refreshing the object's own UI does not reach an extension's folder */
    private _folders = new WeakMap<IObject3D, UiObjectConfig>()
    private _modules = new Map<string, Promise<GeneratorModule>>()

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
        getUiConfig: (o, refresh) => this._uiConfig(o, refresh),
    }

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        if (typeof location !== 'undefined' && !this.trustedOrigins.includes(location.origin)) this.trustedOrigins.push(location.origin)
        viewer.assetManager.importer.addImporter(this._importer)
        viewer.object3dManager.registerObjectExtension(this._extension)
        // as GeometryGeneratorPlugin: objects added anywhere (loaded files too) come through object3dManager
        viewer.object3dManager.getObjects().forEach(object => this._objectAdd({object}))
        viewer.object3dManager.addEventListener('objectAdd', this._objectAdd)
        viewer.object3dManager.addEventListener('objectRemove', this._objectRemove)
        viewer.forPlugin<Object3DGeneratorPlugin>('Object3DGeneratorPlugin', p => this.refreshAddMenu(p), p => p.removeObject3DGenerators('generator-'), this)
        viewer.addEventListener('postFrame', this._postFrame)
        // a click on any part of a generated object selects the object (its panel has the parameters), not the mesh
        viewer.forPlugin(PickingPlugin, p => p.addEventListener('hitObject', this._hitObject), p => p.removeEventListener('hitObject', this._hitObject), this)
    }

    private _hitObject = (e: any) => {
        const hit = e.intersects?.selectedObject as IObject3D | null | undefined
        if (!hit || e.intersects.selectedWidget) return
        let o: IObject3D | null = hit
        while (o && !o.userData?.generator) o = o.parent as IObject3D | null
        if (o && o !== hit) e.intersects.selectedObject = o
    }

    /** Lists {@link known} in the editor's Add menu */
    refreshAddMenu(plugin = this._viewer?.getPlugin<Object3DGeneratorPlugin>('Object3DGeneratorPlugin')) {
        plugin?.addObject3DGenerators('generator-', Object.fromEntries(Object.entries(this.known).map(([key, url]) => [key, (params: any) => this.create(url, params ?? {})])))
    }

    onRemove(viewer: ThreeViewer) {
        viewer.removeEventListener('postFrame', this._postFrame)
        this._animating(false)
        viewer.object3dManager.removeEventListener('objectAdd', this._objectAdd)
        viewer.object3dManager.removeEventListener('objectRemove', this._objectRemove)
        viewer.object3dManager.unregisterObjectExtension(this._extension)
        viewer.assetManager.importer.removeImporter(this._importer)
        for (const o of [...this._live.keys()]) this._release(o)
        super.onRemove(viewer)
    }

    /** If a module from this URL may run (its origin is in {@link trustedOrigins}) */
    isTrusted(url: string) {
        try {
            return this.trustedOrigins.includes(new URL(url, typeof location !== 'undefined' ? location.href : undefined).origin)
        } catch {
            return false
        }
    }

    /** The generator module at `url` (imported once) */
    async module(url: string): Promise<GeneratorModule> {
        if (!this.isTrusted(url)) throw new Error(`GeneratorPlugin: ${url} is not from a trusted origin (trustedOrigins)`)
        let m = this._modules.get(url)
        if (!m) {
            // the module reads threepipe (and the webgi plugins) from here, the app's own copies (a build step of the generators)
            const g = globalThis as any
            g.__threepipeGenerators = Object.assign(g.__threepipeGenerators || {}, this.provided)
            m = import(/* @vite-ignore */ url).then((mod: any) => {
                if (!mod?.generator?.params || typeof mod.generate !== 'function') throw new Error(`GeneratorPlugin: ${url} is not a generator (no generator or generate export)`)
                return mod as GeneratorModule
            })
            m.catch(() => this._modules.delete(url))
            this._modules.set(url, m)
        }
        return m
    }

    /** The parameters with their defaults, each clamped to its range */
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
            else if (s.options && !s.options.includes(v)) v = s.default
            out[k] = v
        }
        return out
    }

    /** Builds the generator at `url` into a new object (what `viewer.load` returns for a tpgen file) */
    async load(url: string, options: GeneratorImportOptions = {}): Promise<IObject3D> {
        const module = await this.module(url)
        const root = this._root(url, module.generator.label, module.generator.name, options)
        const live: Live = {module}
        this._live.set(root, live)
        setParams(root.userData.generator, this.resolveParams(module.generator, options.params))
        root.userData.generator.version = module.generator.version
        if (options.seed === undefined) root.userData.generator.seed = module.generator.seed ?? 1
        await this._build(root, live)
        return root
    }

    /** A new object for the generator at `url`, at once; it is built when the module has loaded (the editor's Add menu) */
    create(url: string, options: {params?: Record<string, any>, seed?: number} = {}): IObject3D {
        const root = this._root(url, url.split('/').pop()!.replace(/\.js$/, ''), '', options)
        this.regenerate(root, {params: options.params}).catch(err => console.error('GeneratorPlugin: could not build', url, err))
        return root
    }

    private _root(url: string, label: string, name: string, options: {params?: Record<string, any>, seed?: number}) {
        const root = new Object3D() as IObject3D
        root.name = label
        root.userData.generator = {url, name, version: '', params: {...options.params}, seed: options.seed ?? 1} as GeneratorRecipe
        return root
    }

    /** Builds a generated object again, after changing its parameters or seed */
    async regenerate(object: IObject3D, changes: {params?: Record<string, any>, seed?: number} = {}) {
        const recipe = object.userData.generator as GeneratorRecipe | undefined
        if (!recipe) return
        let live = this._live.get(object)
        if (!live) {
            live = {module: await this.module(recipe.url)}
            this._live.set(object, live)
            const info = live.module.generator
            if (!recipe.name) { recipe.name = info.name; object.name = info.label }
            if (recipe.version && recipe.version !== info.version) console.warn(`GeneratorPlugin: ${recipe.url} is version ${info.version}, the object was made with ${recipe.version}`)
            recipe.version = info.version
            setParams(recipe, this.resolveParams(info, recipe.params))
        }
        if (changes.params) setParams(recipe, this.resolveParams(live.module.generator, {...recipe.params, ...changes.params}))
        if (changes.seed !== undefined) recipe.seed = changes.seed
        await this._build(object, live)
    }

    private _build(root: IObject3D, live: Live): Promise<void> {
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
        if (!this._viewer) return
        const recipe = root.userData.generator as GeneratorRecipe
        // nothing changed since the last build (a panel refresh sends the controls' values back): no build
        const key = JSON.stringify([recipe.params, recipe.seed])
        if (live.result && live.built === key) return
        // what the result can apply in place (a world's view or time of day): no new build
        if (live.result?.setParams && live.built && JSON.parse(live.built)[1] === recipe.seed && await live.result.setParams({...recipe.params})) {
            if (this._live.get(root) !== live) return
            live.built = key
            this._viewer.setDirty()
            this._folders.get(root)?.uiRefresh?.(true, 'postFrame')
            return
        }
        // the new result is made before the old one is disposed: a world that stages the viewer keeps the app's state
        // saved once, and gives it back when the last world goes
        const result = await live.module.generate({params: {...recipe.params}, seed: recipe.seed, viewer: this._viewer})
        if (this._live.get(root) !== live) { result.dispose(); return } // released meanwhile
        if (live.result) {
            live.result.object.removeFromParent()
            live.result.dispose()
        } else {
            // a saved object: its stored geometry gives way to the live one
            for (const c of [...root.children]) { c.removeFromParent(); (c as IObject3D).dispose?.() }
        }
        live.result = result
        live.built = key
        root.add(result.object)
        root.setDirty?.({refreshScene: true})
        // the panel shows the values, also after a change made in code
        this._folders.get(root)?.uiRefresh?.(true, 'postFrame')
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
        let delta = this._lastFrame ? now - this._lastFrame : 1 / 60
        this._lastFrame = now
        // a converge-mode video recording steps by its frame time, and waits while a frame converges
        const d = viewer.getPlugin(ProgressivePlugin)?.postFrameConvergedRecordingDelta()
        if (d && d > 0) delta = d
        if (d === 0) delta = 0
        delta = Math.min(delta, 0.1) * this.animationSpeed
        this._time += delta
        for (const l of moving) l.result!.update!(delta, this._time)
        this._animating(true)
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

    /** What the generator returned for a generated object (its views, times, credits), while it is live */
    resultOf(object: IObject3D): GenerateResult | undefined {
        return this._live.get(object)?.result
    }

    private _release(o: IObject3D) {
        const live = this._live.get(o)
        if (!live) return
        this._live.delete(o)
        live.result?.dispose()
    }

    /** An object with a recipe (userData.generator) from a loaded file: built again when its module may run */
    private _objectAdd = (e: {object?: IObject3D}) => {
        const o = e.object
        const recipe = o?.userData?.generator as GeneratorRecipe | undefined
        if (!o || !recipe) return
        o.addEventListener('dispose', () => this._release(o))
        if (this._live.has(o) || !this.isTrusted(recipe.url)) return // being built, or the stored geometry stays
        this.regenerate(o).catch(err => console.error('GeneratorPlugin: could not build', recipe.url, err))
    }

    /**
     * A generated object taken out of the scene (removeSceneModels, delete) gives its result back at once: a world
     * restores the viewer. Put back (undo), it is built again (objectAdd).
     */
    private _objectRemove = (e: {object?: IObject3D}) => {
        const o = e.object
        if (o?.userData?.generator && this._live.has(o)) this._release(o)
    }

    private _uiConfig(o: IObject3D, refresh?: UiObjectConfig['uiRefresh']): UiObjectConfig[] {
        const recipe = o.userData.generator as GeneratorRecipe
        const live = () => this._live.get(o)
        const info = () => live()?.module.generator
        const change = (params?: Record<string, any>, seed?: number) => {
            this.regenerate(o, {params, seed}).then(() => refresh?.(true, 'postFrame')).catch(err => console.error(err))
        }
        // the buttons change several values at once: one undo step each (UndoManagerPlugin; the controls are recorded by the UI)
        const changeUndoable = (next: {params?: Record<string, any>, seed?: number}) => {
            const before = {params: {...recipe.params}, seed: recipe.seed}
            const apply = (st: {params?: Record<string, any>, seed?: number}) => this.regenerate(o, st).then(() => refresh?.(true, 'postFrame'))
            const undo = this._viewer?.getPlugin(UndoManagerPlugin)
            if (!undo?.undoManager) return void apply(next).catch(err => console.error(err))
            undo.performAction(undefined, () => ({action: () => apply(next), undo: () => apply(before), redo: () => apply(next)}), [], 'generator-' + o.uuid)
                .catch(err => console.error(err))
        }
        const params: UiObjectConfig[] = Object.keys(recipe.params).map(key => {
            const s = () => info()?.params[key]
            const spec = s()
            const base = {label: key, tooltip: spec?.doc, property: [recipe.params, key] as [any, string], onChange: () => change({[key]: recipe.params[key]})}
            if (spec?.type === 'boolean') return {...base, type: 'checkbox'}
            if (spec?.type === 'color') return {...base, type: 'color'}
            if (spec?.options) return {...base, type: 'dropdown', children: spec.options.map(v => ({label: v, value: v}))}
            if (spec?.type === 'number' && spec.min !== undefined && spec.max !== undefined) return {...base, type: 'slider', bounds: [spec.min, spec.max], stepSize: spec.step}
            return {...base, type: spec?.type === 'number' ? 'number' : 'input'}
        })
        // the parameters in their sections (shape first, then look and detail), and the style presets
        const groupOf = (key: string) => info()?.params[key]?.group || 'shape'
        const keys = Object.keys(recipe.params)
        const groups = [...new Set(['shape', ...keys.map(groupOf)])].filter(g => keys.some(k => groupOf(k) === g))
        const sections: UiObjectConfig[] = groups.map(g => {
            const rows = params.filter((_, i) => groupOf(keys[i]) === g)
            return g === 'shape' ? rows : [{type: 'folder', label: g[0].toUpperCase() + g.slice(1), expanded: g !== 'detail', children: rows}]
        }).flat()
        const presets = info()?.presets
        const presetState = {preset: ''}
        const presetUi: UiObjectConfig[] = presets && Object.keys(presets).length ? [{
            type: 'dropdown', label: 'Preset', property: [presetState, 'preset'],
            children: [{label: '(custom)', value: ''}, ...Object.keys(presets).map(n => ({label: n, value: n}))],
            onChange: () => {
                const p = presets[presetState.preset]
                if (p) changeUndoable({params: {...recipe.params, ...p}})
            },
        }] : []
        const folder: UiObjectConfig = {
            type: 'folder',
            label: 'Generator',
            expanded: true,
            children: [
                {type: 'input', label: 'Generator', property: [recipe, 'name'], readOnly: true},
                ...presetUi,
                ...sections,
                {type: 'number', label: 'Seed', property: [recipe, 'seed'], stepSize: 1, onChange: (ev: any) => { if (ev?.last !== false) change(undefined, recipe.seed) }},
                {type: 'button', label: 'New seed', value: () => changeUndoable({seed: Math.floor(Math.random() * 1e6)})},
                {type: 'button', label: 'Reset parameters', value: () => {
                    const i = info()
                    if (i) changeUndoable({params: this.resolveParams(i, {}), seed: i.seed})
                }},
            ],
        }
        this._folders.set(o, folder)
        return [folder]
    }
}

/** The parameters changed in place: the UI is bound to this object */
function setParams(recipe: GeneratorRecipe, params: Record<string, any>) {
    for (const k of Object.keys(recipe.params)) if (!(k in params)) delete recipe.params[k]
    Object.assign(recipe.params, params)
}
