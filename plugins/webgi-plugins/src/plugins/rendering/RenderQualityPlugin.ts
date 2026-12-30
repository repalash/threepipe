import {
    AViewerPluginEventMap, AViewerPluginSync, CascadedShadowsPlugin, Class, GBufferPlugin, HalfFloatType, IViewerPluginSync, onChange,
    ProgressivePlugin, serialize, SSAAPlugin, SSAOPlugin, ThreeViewer, uiDropdown, uiFolderContainer, uiMonitor, uiNumber, uiToggle, UnsignedByteType,
} from 'threepipe'
import {VelocityBufferPlugin} from '../buffer/VelocityBufferPlugin'
import {SSContactShadowsPlugin} from '../postprocessing/SSContactShadowsPlugin'
import {SSGIPlugin} from '../postprocessing/SSGIPlugin'
import {SSReflectionPlugin} from '../postprocessing/SSReflectionPlugin'
import {TemporalAAPlugin} from '../postprocessing/TemporalAAPlugin'
import {GpuTimer} from '../../utils/GpuTimer'
import {QualityGovernor} from '../../utils/QualityGovernor'

export type RenderQuality = 'low' | 'medium' | 'high' | 'ultra'

/** What a level of quality is made of */
export interface RenderQualitySettings {
    /** Pixels drawn for each CSS pixel, at the most: a screen with fewer gets its own number */
    pixelRatio: number
    /** Smooth edges, still and in motion */
    antialiasing: boolean
    /** Shadow maps of the sun, and the size of each */
    cascades: number
    shadowMapSize: number
    /** Light from around: `none` is the environment light alone, `ssao` darkens corners, `ssgi` also bounces light */
    ambient: 'none' | 'ssao' | 'ssgi-half' | 'ssgi'
    /** Small shadows where things touch, which shadow maps miss */
    contactShadows: boolean
    /** Things reflect in each other, not only the environment */
    reflections: boolean
}

export interface RenderQualityPluginEventMap extends AViewerPluginEventMap {
    /** The level or the resolution changed: by hand, or by `auto` */
    qualityChange: {level: RenderQuality, resolution: number}
}

/** The steps that `auto` takes: a level, and a part of its resolution. Resolution goes first, it changes without a hitch */
const RUNGS: [RenderQuality, number][] = [['low', 0.75], ['low', 1], ['medium', 0.75], ['medium', 1], ['high', 0.65], ['high', 0.8], ['high', 1], ['ultra', 0.8], ['ultra', 1]]

/**
 * Render Quality Plugin
 *
 * The best picture a machine can hold, with one plugin and nothing to set: smooth edges, a sun whose shadows fit the
 * scene, light in corners, bounced light and reflections. It adds the plugins these need, in the right order and set up
 * for each other, and with `quality = 'auto'` moves between the levels to hold {@link targetFps}.
 *
 * It does not change the look: tone mapping, bloom or depth of field are left to the app. A plugin that the app added by
 * itself is left as it is.
 *
 * @example
 * ```ts
 * const viewer = new ThreeViewer({canvas, plugins: [RenderQualityPlugin]})
 * viewer.getPlugin(RenderQualityPlugin)!.quality = 'high' // instead of 'auto'
 * ```
 * @category Plugins
 */
@uiFolderContainer('Render Quality')
export class RenderQualityPlugin extends AViewerPluginSync<RenderQualityPluginEventMap> {
    static readonly PluginType = 'RenderQualityPlugin'

    @uiToggle('Enabled')
    @serialize()
    @onChange(RenderQualityPlugin.prototype._refresh)
        enabled = true

    /** The level, or `auto` for the best that holds {@link targetFps} */
    @uiDropdown('Quality', ['auto', 'low', 'medium', 'high', 'ultra'])
    @serialize()
    @onChange(RenderQualityPlugin.prototype._qualityChanged)
        quality: RenderQuality | 'auto'

    /** Frames a second that `auto` holds */
    @uiNumber('Target FPS')
    @serialize()
    @onChange(RenderQualityPlugin.prototype._qualityChanged)
        targetFps = 60

    /** `auto` does not go above this level. On phones it stops at `medium` */
    @uiDropdown('Highest', ['low', 'medium', 'high', 'ultra'])
    @serialize()
    @onChange(RenderQualityPlugin.prototype._qualityChanged)
        maxQuality: RenderQuality = 'ultra'

    /**
     * What each level is made of. Change it, then call {@link refresh}.
     *
     * Chosen from measurements (iPad Pro, 1366x917 at 1.5 pixels, a street of 140k triangles): the frame alone 5.8 ms, smooth
     * edges +5.7, two more cascades +0.9, SSAO +1.1, contact shadows of 2 steps +0.6, bounced light at half size +7 and at full size +24,
     * reflections +16. So no level has the bounced light at full size: it looks much the same.
     */
    levels: Record<RenderQuality, RenderQualitySettings> = {
        low: {pixelRatio: 1.25, antialiasing: false, cascades: 1, shadowMapSize: 1024, ambient: 'none', contactShadows: false, reflections: false},
        medium: {pixelRatio: 1, antialiasing: true, cascades: 2, shadowMapSize: 2048, ambient: 'ssao', contactShadows: true, reflections: false},
        high: {pixelRatio: 1.5, antialiasing: true, cascades: 3, shadowMapSize: 2048, ambient: 'ssgi-half', contactShadows: true, reflections: false},
        ultra: {pixelRatio: 2, antialiasing: true, cascades: 3, shadowMapSize: 4096, ambient: 'ssgi-half', contactShadows: true, reflections: true},
    }

    /** The level that is on now */
    @uiMonitor('Level')
    get level(): RenderQuality { return this._level }
    /** The part of the level's resolution that is drawn now, 0 to 1 */
    @uiMonitor('Resolution')
    get resolution(): number { return this._resolution }

    private _level: RenderQuality = 'medium'
    private _resolution = 1
    private _governor?: QualityGovernor
    private _timer?: GpuTimer
    /** the plugins that this one added */
    private _own = new Map<string, IViewerPluginSync>()
    /** how the renderer was before */
    private _before?: {stableNoise: boolean, renderScale: number}

    constructor(quality: RenderQuality | 'auto' = 'auto') {
        super()
        this.quality = quality
    }

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        this._timer = new GpuTimer(viewer.renderManager.webglRenderer.getContext() as WebGL2RenderingContext)
        viewer.addEventListener('preRender', this._preRender)
        viewer.addEventListener('postRender', this._postRender)
        viewer.addEventListener('postFrame', this._postFrame)
        viewer.renderManager.addEventListener('resize', this._resized)
        // after the plugins that the app adds right with this one or after it: those are the app's own, and stay as they are
        queueMicrotask(() => {
            if (this._viewer !== viewer) return
            this._ready = true
            this._qualityChanged()
        })
    }
    private _ready = false

    onRemove(viewer: ThreeViewer) {
        viewer.removeEventListener('preRender', this._preRender)
        viewer.removeEventListener('postRender', this._postRender)
        viewer.removeEventListener('postFrame', this._postFrame)
        viewer.renderManager.removeEventListener('resize', this._resized)
        this._timer?.dispose()
        this._timer = undefined
        this._governor = undefined
        this._takeDown()
        this._ready = false
        super.onRemove(viewer)
    }

    /** Lay the current level on again, after a change of {@link levels} */
    refresh() { this._refresh() }

    /** on {@link enable} and {@link disable} */
    setDirty() { this._refresh() }

    private _qualityChanged() {
        if (!this._viewer || !this._ready) return
        if (this.quality === 'auto') {
            const phone = isPhone(), order: RenderQuality[] = ['low', 'medium', 'high', 'ultra']
            const most = order[Math.min(order.indexOf(this.maxQuality), phone ? 1 : 3)]
            const rungs = RUNGS.filter(([level]) => order.indexOf(level) <= order.indexOf(most)).length
            // it starts in the middle: a level too high shows as a stutter, one too low goes up within seconds
            this._governor = new QualityGovernor(rungs, Math.min(rungs - 1, phone ? 1 : 3), this.targetFps)
            this._set(...RUNGS[this._governor.rung])
        } else {
            this._governor = undefined
            this._set(this.quality, 1)
        }
    }

    private _set(level: RenderQuality, resolution: number) {
        const changed = level !== this._level || resolution !== this._resolution
        this._level = level
        this._resolution = resolution
        this._refresh()
        if (!changed) return
        this.dispatchEvent({type: 'qualityChange', level, resolution})
        this.uiConfig?.uiRefresh?.(true, 'postFrame')
    }

    protected _refresh() {
        const viewer = this._viewer
        if (!viewer || !this._ready) return
        if (this.isDisabled()) {
            this._takeDown()
            return
        }
        const manager = viewer.renderManager, s = this.levels[this._level]
        if (!this._before) this._before = {stableNoise: manager.stableNoise, renderScale: manager.renderScale}

        // the passes that others read, first; what is no longer needed goes last, in the other order
        const screen = s.antialiasing || s.ambient !== 'none' || s.contactShadows || s.reflections, history = s.antialiasing || s.ambient.startsWith('ssgi') || s.reflections
        const half = s.ambient === 'ssgi-half' ? 0.5 : 1
        // (another size of the bounced light is another plugin: its targets are made once)
        const gi = this._mine(SSGIPlugin)
        if (gi && gi.sizeMultiplier !== half) this._remove(SSGIPlugin)

        const wanted: [Class<IViewerPluginSync>, boolean, () => IViewerPluginSync][] = [
            [ProgressivePlugin, screen, () => new ProgressivePlugin()],
            [GBufferPlugin, screen, () => new GBufferPlugin()],
            [SSAAPlugin, screen, () => new SSAAPlugin()],
            // (8 bits a channel hold a fast motion to about a pixel only, which blurs)
            [VelocityBufferPlugin, history, () => new VelocityBufferPlugin(HalfFloatType)],
            [TemporalAAPlugin, s.antialiasing, () => new TemporalAAPlugin()],
            [SSAOPlugin, s.ambient === 'ssao', () => new SSAOPlugin(UnsignedByteType, 1)],
            [SSGIPlugin, s.ambient.startsWith('ssgi'), () => new SSGIPlugin(HalfFloatType, half)],
            [SSReflectionPlugin, s.reflections, () => new SSReflectionPlugin(false)],
            [SSContactShadowsPlugin, s.contactShadows, () => new SSContactShadowsPlugin()],
            [CascadedShadowsPlugin, true, () => this._makeShadows()],
        ]
        for (const [type, on] of [...wanted].reverse()) if (!on) this._remove(type)
        for (const [type, on, make] of wanted) if (on) this._add(type, make)

        const shadows = this._mine(CascadedShadowsPlugin)
        if (shadows) {
            shadows.lightParams = {cascades: s.cascades, shadowMapSize: s.shadowMapSize}
            shadows.refreshLights()
        }
        manager.stableNoise = true
        this._applyResolution()
        this._governor?.settle()
        viewer.setDirty()
    }

    /** A plugin that this one added, unless the app has put its own in its place, or removed it */
    private _mine<T extends IViewerPluginSync>(type: Class<T>): T | undefined {
        const plugin = this._own.get(pluginType(type)) as T | undefined
        return plugin && this._viewer?.getPlugin(type as any) === plugin as any ? plugin : undefined
    }
    /** Whether a plugin of the app needs one of this type, itself or through another plugin */
    private _isNeeded(type: Class<IViewerPluginSync>): boolean {
        const viewer = this._viewer!, own = new Set<unknown>(this._own.values()), seen = new Set<unknown>(), next = Object.values(viewer.plugins).filter(p => !own.has(p))
        for (let p = next.pop(); p; p = next.pop()) {
            if (seen.has(p)) continue
            seen.add(p)
            for (const d of p.dependencies ?? []) {
                if (pluginType(d as any) === pluginType(type)) return true
                const needed = viewer.getPlugin(d as any)
                if (needed) next.push(needed as any)
            }
        }
        return false
    }
    private _makeShadows() {
        const shadows = new CascadedShadowsPlugin()
        shadows.autoFit = true
        shadows.fade = true // or a shadow turns from sharp to soft at a line, where one map ends and the next begins
        return shadows
    }
    private _add(type: Class<IViewerPluginSync>, make: () => IViewerPluginSync) {
        const viewer = this._viewer!, id = pluginType(type)
        if (viewer.getPlugin(type)) return // the app's own, or here already
        const plugin = viewer.addPluginSync(make())
        // it comes back with this plugin's level, not by itself
        plugin.serializeWithViewer = false
        this._own.set(id, plugin)
        if (plugin instanceof SSAOPlugin && plugin.pass) plugin.pass.intensity = 0.6
        if (plugin instanceof SSContactShadowsPlugin) {
            plugin.tolerance = 0.5
            plugin.stepCount = 4
        }
    }

    private _remove(type: Class<IViewerPluginSync>) {
        const id = pluginType(type), plugin = this._mine(type)
        if (!plugin) {
            this._own.delete(id) // the app's own took its place
            return
        }
        // a plugin that the app added since can stand on it: then it stays
        if (this._isNeeded(type)) return
        this._own.delete(id)
        this._viewer!.removePluginSync(plugin)
    }

    private _takeDown() {
        const viewer = this._viewer
        if (!viewer) return
        for (const plugin of [...this._own.values()].reverse()) this._remove(plugin.constructor as unknown as Class<IViewerPluginSync>)
        if (this._before) {
            viewer.renderManager.stableNoise = this._before.stableNoise
            if (this._scaleIsMine()) viewer.renderManager.renderScale = this._before.renderScale
            this._before = undefined
        }
        viewer.setDirty()
    }

    private _applyResolution() {
        const manager = this._viewer!.renderManager, scale = Math.min(this.levels[this._level].pixelRatio, screenPixels()) * this._resolution
        this._scale = scale
        this._pixels = screenPixels()
        if (Math.abs(manager.renderScale - scale) > 1e-3) manager.renderScale = scale
    }
    /** the scale this plugin set last, and the pixels of the screen then */
    private _scale = 0
    private _pixels = 0
    /** Not while something else has set another one (a snapshot in a higher resolution, `viewer.setRenderSize`) */
    private _scaleIsMine() { return Math.abs(this._viewer!.renderManager.renderScale - this._scale) < 1e-3 }

    // ── the time of the frames ──

    private _drawn = false
    private _lastDrawn = false
    private _lastTime = 0

    private _resized = () => {
        if (this.isDisabled() || !this._before) return
        if (this._pixels !== screenPixels() && this._scaleIsMine()) this._applyResolution() // the window has moved to another screen
        this._governor?.settle()
    }
    private _preRender = () => {
        if (this.isDisabled()) return
        this._fitToScene()
        if (this._governor) this._timer?.begin()
    }
    private _postRender = () => {
        this._timer?.end()
        this._drawn = true
    }
    private _postFrame = () => {
        const now = performance.now(), interval = now - this._lastTime, both = this._drawn && this._lastDrawn
        this._lastTime = now
        this._lastDrawn = this._drawn
        this._drawn = false
        const gpu = this._timer?.poll()
        if (!this._governor || this.isDisabled() || !this._scaleIsMine()) return
        // (only frames right after each other say how long one takes; a long pause is a load or a hidden tab)
        if (!both) return
        if (interval > 1000) {
            this._governor.settle()
            return
        }
        const rung = this._governor.frame(interval, gpu)
        if (rung !== undefined) this._set(...RUNGS[rung])
    }

    /** What depends on how large the scene is, and on the sun it has */
    private _fitToScene() {
        const bounds = this._viewer!.scene.sceneBounds, size = bounds.isEmpty() ? 20 : bounds.max.distanceTo(bounds.min)
        const ssao = this._mine(SSAOPlugin)
        if (ssao?.pass) {
            // a metre, less in a scene that is small itself
            const radius = Math.min(1, size * 0.05)
            if (Math.abs(ssao.pass.occlusionWorldRadius - radius) > radius * 0.05) ssao.pass.occlusionWorldRadius = radius
        }
        const contact = this._mine(SSContactShadowsPlugin)
        if (contact) {
            const radius = Math.min(0.2, size * 0.01)
            if (Math.abs(contact.worldRadius - radius) > radius * 0.05) contact.worldRadius = radius
        }
    }
}

const pluginType = (type: Class<IViewerPluginSync>) => (type as unknown as {PluginType: string}).PluginType

const screenPixels = () => typeof devicePixelRatio === 'number' ? devicePixelRatio : 1

function isPhone(): boolean {
    if (typeof matchMedia !== 'function' || typeof screen === 'undefined') return false
    return matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820
}
