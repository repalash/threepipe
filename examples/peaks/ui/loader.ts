import type {ThreeViewer} from 'threepipe'

/**
 * The loading screen (its markup and style are in index.html, so it covers the page from the first paint, before
 * this script has loaded). It takes the stage's name and palette (sky, the backdrop's layers, the soil, an accent),
 * shows a progress bar fed by the asset manager's downloads within the game's own loading steps (the world, the
 * track, the shaders, a few warm-up frames), a controls tip, and fades out into the first frame of the game.
 * threepipe's LoadingScreenPlugin hides as soon as the files are in (before the shaders and the track): this one
 * stays until the game is ready to look at.
 */
export class Loader {
    readonly el = document.getElementById('pk-loader') as HTMLDivElement | null
    private _bar = this.el?.querySelector('.pk-bar i') as HTMLElement | null
    private _car = this.el?.querySelector('.pk-bar b') as HTMLElement | null
    private _status = this.el?.querySelector('.pk-status') as HTMLElement | null
    private _step = {from: 0, to: 0.1}
    private _shown = 0
    private _files = new Map<string, number>()
    visible = !!this.el

    constructor(readonly viewer: ThreeViewer) {
        const tip = this.el?.querySelector('.pk-tip')
        if (tip) {
            const touch = matchMedia('(pointer: coarse)').matches
            tip.innerHTML = touch
                ? 'Hold the <b>right pedal</b> for gas, the <b>left pedal</b> to brake.<br>In the air, gas lifts the nose and brake drops it.'
                : '<kbd>Right</kbd> / <kbd>D</kbd> gas &nbsp; <kbd>Left</kbd> / <kbd>A</kbd> brake &nbsp; <kbd>R</kbd> restart<br>In the air, gas lifts the nose and brake drops it.'
        }
        // downloads: each file's progress within the current step
        viewer.assetManager.addEventListener('processStateUpdate', () => {
            const ps = viewer.assetManager.processState
            for (const [k, v] of ps) this._files.set(k, Math.min(0.99, (v.progress ?? 0) / 100))
            for (const k of this._files.keys()) if (!ps.has(k)) this._files.set(k, 1)
            if (!this._files.size) return
            let sum = 0
            for (const f of this._files.values()) sum += f
            this._set(this._step.from + (this._step.to - this._step.from) * sum / this._files.size)
        })
    }

    /** Shows the loader for a stage: its name and its rule. */
    show(name: string, rule?: string) {
        if (!this.el) return
        this.el.classList.remove('gone')
        this.el.style.display = 'flex'
        this.visible = true
        this._shown = 0
        this._files.clear()
        this._set(0.02)
        const b = this.el.querySelector('.pk-biome')
        if (b) b.textContent = name
        const r = this.el.querySelector('.pk-rule')
        if (r) r.textContent = rule ?? ''
    }

    /** A loading step: its label and the share of the bar it spans (downloads during it move the bar within it). */
    begin(label: string, from: number, to: number) {
        this._step = {from, to}
        this._files.clear()
        if (this._status) this._status.textContent = label
        this._set(from)
    }

    private _set(f: number) {
        // the bar never runs backwards
        this._shown = Math.max(this._shown, Math.min(1, f))
        const w = (2 + 98 * this._shown).toFixed(1) + '%'
        if (this._bar) this._bar.style.width = w
        if (this._car) this._car.style.left = w
    }

    /**
     * The end of a load: shaders compiled (in parallel where the browser can), then a few frames rendered with the
     * game camera in place (the TAA and GI history settle), then the fade. `quick` skips the waits (a scripted film).
     */
    async finish(quick = false, warm?: (on: boolean) => void) {
        if (!this.visible || !this.el) return
        if (!quick) {
            this.begin('Compiling shaders', 0.86, 0.94)
            const r = this.viewer.renderManager.webglRenderer as any
            const cam = this.viewer.scene.mainCamera
            try {
                // (a hidden tab polls the parallel compile with throttled timers: compile at once there)
                // bounded: a parallel compile that never settles must not hold the loading screen
                if (r.compileAsync && document.visibilityState === 'visible') {
                    const done = await Promise.race([r.compileAsync(this.viewer.scene, cam).then(() => true), new Promise<boolean>(res => setTimeout(() => res(false), 8000))])
                    if (!done) r.compile(this.viewer.scene, cam)
                } else r.compile(this.viewer.scene, cam)
            } catch { /* the first frames compile what is left */ }
            this.begin('Warming up', 0.94, 1)
            // everything of the track drawn once, for the shaders of each pass, the textures and the buffers
            warm?.(true)
            await this._frames(3, 4000)
            warm?.(false)
            await this._frames(8, 4000)
        }
        this._set(1)
        this.visible = false
        this.el.classList.add('gone')
        setTimeout(() => { if (!this.visible && this.el) this.el.style.display = 'none' }, 800)
    }

    /** Waits for n rendered frames (or the timeout: a hidden tab renders none). */
    private _frames(n: number, ms: number) {
        return new Promise<void>(res => {
            let k = 0
            const done = () => {
                this.viewer.removeEventListener('postFrame', on)
                clearTimeout(t)
                res()
            }
            const on = () => {
                this._set(0.94 + 0.06 * ++k / n)
                if (k >= n) done()
            }
            const t = setTimeout(done, ms)
            this.viewer.addEventListener('postFrame', on)
        })
    }
}
