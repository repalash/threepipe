import {onChange, serialize} from 'ts-browser-helpers'
import {uiFolderContainer, uiMonitor, uiSlider, uiToggle} from 'uiconfig.js'
import {type AViewerPluginEventMap, AViewerPluginSync, type ThreeViewer} from '../../viewer'
import {FrameBudget} from './FrameBudget'

export interface AdaptiveResolutionPluginEventMap extends AViewerPluginEventMap {
    /** Moving pictures have another resolution from now on: `scale` is the share of the full one */
    scaleChange: {scale: number}
}

/** ms without a change after which a picture stands still */
const REST = 200
/** ms: a longer gap is not a slow frame. The page was hidden, or nothing was drawn */
const GAP = 2000

/**
 * Lowers the resolution while a scene moves, on devices that are too slow for all of it, and draws still pictures in full. It goes by the
 * time between the frames that are really drawn, so there is nothing to choose for each device.
 *
 * - Fast devices never notice it: the resolution stays as it is.
 * - A lower resolution that does not help (the page works on something else, or a battery saver holds the frame rate) is taken back.
 * - Use it where still pictures get better over time, like with {@link ProgressivePlugin}. Set `maxQueuedFrames` of the viewer too (2 is
 *   good): else browsers take in frames faster than a slow GPU draws them, and the times say little.
 *
 * @category Plugins
 */
@uiFolderContainer('Adaptive Resolution')
export class AdaptiveResolutionPlugin extends AViewerPluginSync<AdaptiveResolutionPluginEventMap> {
    static readonly PluginType = 'AdaptiveResolutionPlugin'

    @uiToggle('Enabled') @serialize()
    @onChange(AdaptiveResolutionPlugin.prototype.reset)
        enabled = true

    /** Frames per second to reach while something moves */
    @uiSlider('Frame rate', [15, 60], 1) @serialize()
        targetFrameRate = 40

    /** The lowest render scale to go to. 1: one pixel of the canvas for each CSS pixel */
    @uiSlider('Lowest scale', [0.25, 2], 0.05) @serialize()
        minScale = 0.75

    /** Set this while the page works on something else than drawing, like when each step of a slider makes a mesh again: such frames do not count */
    busy = false

    /** Share of the full resolution that moving pictures have now */
    @uiMonitor('Scale in motion')
        scale = 1

    private _budget = new FrameBudget()
    /** The render scale for still pictures, and the one that was set here in place of it */
    private _full = 1
    private _set = 0
    private _time = 0
    private _lastMove = -Infinity
    private _lastDrawn = -Infinity
    /** Changes in a row, and whether the frame that is drawn now and the one before are such */
    private _moves = 0
    private _changed = false
    private _skip = 0

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        viewer.addEventListener('preFrame', this._preFrame)
        viewer.addEventListener('preRender', this._preRender)
        viewer.addEventListener('postRender', this._postRender)
    }

    onRemove(viewer: ThreeViewer) {
        this.reset()
        viewer.removeEventListener('preFrame', this._preFrame)
        viewer.removeEventListener('preRender', this._preRender)
        viewer.removeEventListener('postRender', this._postRender)
        super.onRemove(viewer)
    }

    /** Forgets what it found out, like after a large change of the scene */
    reset() {
        if (!this._budget) return // the constructor
        this._budget = new FrameBudget()
        this._moves = 0
        this._show()
        if (this._viewer) this._use(false)
    }

    private _show() {
        if (this.scale === this._budget.scale) return
        this.scale = this._budget.scale
        this.dispatchEvent({type: 'scaleChange', scale: this.scale})
        this.uiConfig?.uiRefresh?.(true, 'postFrame')
    }

    /** The resolution for a moving or for a still picture */
    private _use(moving: boolean) {
        const manager = this._viewer!.renderManager
        // somebody else changed it: that is the full one then
        if (!this._set || manager.renderScale !== this._set) this._full = manager.renderScale
        const scale = moving ? Math.min(this._full, Math.max(this.minScale, this._full * this.scale)) : this._full
        this._set = scale === this._full ? 0 : scale
        if (manager.renderScale === scale) return
        manager.renderScale = scale
        // the targets are made again, and the GPU still draws frames of the size before: those do not count
        this._skip = 2 + Math.min(manager.maxQueuedFrames, 3)
    }

    /** XR has its own resolution, and a recording should have all of it */
    private _rests() {
        const viewer = this._viewer!
        return this.isDisabled() || viewer.renderManager.webglRenderer.xr?.isPresenting || !!viewer.getPlugin<any>('CanvasRecorder')?.isRecording?.()
    }

    private _drawn = false
    // When nothing is drawn any more after the last change, there is no preRender. A slow frame alone is no rest: whether something moves
    // shows only with the next one
    private _preFrame = (e: {time?: number}) => {
        this._time = e.time ?? performance.now()
        const idle = !this._drawn
        this._drawn = false
        if (!idle || this._time - this._lastMove < REST) return
        this._rest()
        this._use(false)
    }

    /** The renderer begins again with another resolution: that must not count as a change that goes on from the last one */
    private _rest() {
        this._moves = 0
        this._changed = false
        this._budget.pause()
    }

    // Not in preFrame: what other listeners of it change comes to the renderer only after them
    private _preRender = () => {
        const now = this._time, since = now - this._lastMove, before = this._changed
        if (this._rests()) {
            this._changed = false
            return this._use(false)
        }
        // the next one of several renders in a frame (viewer.rendersPerFrame): what moved is still what moved
        if (before && since === 0) return
        // the renderer begins to count again with each change
        this._changed = this._viewer!.renderManager.frameCount === 0
        if (this._changed) {
            this._moves = since < REST || before && since < GAP ? this._moves + 1 : 1
            this._lastMove = now
            // one change alone is no motion: like a texture that arrives
            if (this._moves > 1) this._use(true)
        } else if (since >= REST) {
            this._rest()
            this._use(false)
        }
    }

    private _postRender = () => {
        const time = this._time - this._lastDrawn, counts = this._changed && this._moves > 2 && !this.busy && time > 0 && time < GAP
        this._lastDrawn = this._time
        this._drawn = true
        if (!this._changed) return
        if (this._skip > 0) this._skip--
        else if (counts && this._budget.add(time, this._time, 1000 / this.targetFrameRate, this.minScale / this._full)) this._show()
    }
}
