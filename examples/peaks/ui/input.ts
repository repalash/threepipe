import {isFullscreen, toggleFullscreen} from './hud.js'

/**
 * Pedals: keyboard (Right / D / W = gas, Left / A / S = brake, R = restart) and two touch pedals (bottom left
 * brake, bottom right gas), as in Prime Peaks. `override` lets a script drive (window.peaks.drive).
 */
export class Controls {
    gas = false
    brake = false
    private _keys = new Set<string>()
    private _touch = {gas: new Set<number>(), brake: new Set<number>()}
    override: {gas: boolean, brake: boolean} | null = null
    onRestart?: () => void
    onPause?: () => void
    onAny?: () => void
    private _triedFullscreen = false

    constructor() {
        addEventListener('keydown', (e) => {
            // typing in a field (the editor's name) is not driving
            if ((e.target as HTMLElement)?.closest?.('input, select, textarea')) return
            if (e.repeat) return
            const k = e.key.toLowerCase()
            if (k === 'r') this.onRestart?.()
            if (k === 'p' || k === 'escape') this.onPause?.()
            this._keys.add(k)
            if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' '].includes(k)) e.preventDefault()
            this.onAny?.()
            this._refresh()
        })
        addEventListener('keyup', (e) => {
            this._keys.delete(e.key.toLowerCase())
            this._refresh()
        })
        // no page zoom, scroll or bounce on touch screens (pinch, double tap, rubber band)
        for (const t of ['gesturestart', 'gesturechange', 'dblclick'] as const) addEventListener(t, (e) => e.preventDefault(), {passive: false} as any)
        addEventListener('touchmove', (e) => { if ((e.target as HTMLElement)?.closest?.('.pk-panel ul, .pk-panel.pk-menu')) return; e.preventDefault() }, {passive: false})
        // no long-press callout, magnifier or text selection anywhere in the game (iOS shows them on a held touch):
        // the context menu and selection are never wanted; a touch that starts on the canvas does nothing by default
        for (const t of ['contextmenu', 'selectstart'] as const) addEventListener(t, (e) => e.preventDefault())
        document.getElementById('mcanvas')?.addEventListener('touchstart', (e) => e.preventDefault(), {passive: false})
        addEventListener('blur', () => {
            this._keys.clear()
            this._refresh()
        })
    }

    /** Wire a pedal element to touch / mouse. */
    pedal(el: HTMLElement, which: 'gas' | 'brake') {
        const set = this._touch[which]
        const down = (e: PointerEvent) => {
            e.preventDefault()
            // the first pedal touch on a touch screen also goes full screen (hides the browser bars on iPad)
            if (e.pointerType === 'touch' && !this._triedFullscreen) {
                this._triedFullscreen = true
                if (!isFullscreen()) toggleFullscreen(false)
            }
            set.add(e.pointerId)
            el.setPointerCapture?.(e.pointerId)
            this.onAny?.()
            this._refresh()
        }
        const up = (e: PointerEvent) => {
            set.delete(e.pointerId)
            this._refresh()
        }
        // a held pedal: the touch's own default (callout, magnifier, selection, double-tap zoom) never starts; the
        // pointer events above still fire (they come before the touch events)
        el.addEventListener('touchstart', (e) => e.preventDefault(), {passive: false})
        el.addEventListener('contextmenu', (e) => e.preventDefault())
        el.addEventListener('pointerdown', down)
        el.addEventListener('pointerup', up)
        el.addEventListener('pointercancel', up)
        el.addEventListener('lostpointercapture', up)
    }

    private _refresh() {
        const k = this._keys
        this.gas = k.has('arrowright') || k.has('d') || k.has('w') || k.has('arrowup') || this._touch.gas.size > 0
        this.brake = k.has('arrowleft') || k.has('a') || k.has('s') || k.has('arrowdown') || this._touch.brake.size > 0
    }

    get input() {
        return this.override ?? {gas: this.gas, brake: this.brake}
    }
}
