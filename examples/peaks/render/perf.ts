import type {ThreeViewer} from 'threepipe'

/**
 * GPU time of every frame with EXT_disjoint_timer_query_webgl2 (between the viewer's preRender and postRender, so it
 * covers the shadow map, the G-buffer, SSGI, the main pass and the post passes), and the CPU frame interval.
 */
export class GpuTimer {
    readonly gpu: number[] = []
    readonly interval: number[] = []
    /** CPU time of the frame: from preFrame (the game update) to postRender (the draw calls submitted). */
    readonly cpu: number[] = []
    /** The game's own update (physics, streaming, visuals), part of cpu. */
    readonly update: number[] = []
    private _t0 = 0
    private _pending: WebGLQuery[] = []
    private _active: WebGLQuery | null = null
    private _last = 0
    private _el?: HTMLDivElement

    constructor(readonly viewer: ThreeViewer) {
        const gl = viewer.renderManager.webglRenderer.getContext() as WebGL2RenderingContext
        const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2')
        viewer.addEventListener('preFrame', () => { this._t0 = performance.now() })
        viewer.addEventListener('preRender', () => {
            const now = performance.now()
            if (this._last) this.interval.push(now - this._last)
            this._last = now
            if (this.interval.length > 3000) this.interval.shift()
            if (!ext || this._active) return
            this._active = gl.createQuery()!
            gl.beginQuery(ext.TIME_ELAPSED_EXT, this._active)
        })
        viewer.addEventListener('postRender', () => {
            if (this._t0) this.cpu.push(performance.now() - this._t0)
            if (this.cpu.length > 3000) this.cpu.shift()
            if (!ext || !this._active) return
            gl.endQuery(ext.TIME_ELAPSED_EXT)
            this._pending.push(this._active)
            this._active = null
            while (this._pending.length) {
                const q = this._pending[0]
                if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break
                this._pending.shift()
                const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6
                gl.deleteQuery(q)
                if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) this.gpu.push(ms)
                if (this.gpu.length > 3000) this.gpu.shift()
            }
            if (this._el) this._el.textContent = this.text()
        })
    }

    static stats(a: number[]) {
        if (!a.length) return {median: 0, p90: 0, n: 0}
        const s = [...a].sort((x, y) => x - y)
        return {median: +s[Math.floor(s.length / 2)].toFixed(2), p90: +s[Math.floor(s.length * 0.9)].toFixed(2), n: s.length}
    }

    stats() {
        return {gpu: GpuTimer.stats(this.gpu), cpu: GpuTimer.stats(this.cpu), update: GpuTimer.stats(this.update), interval: GpuTimer.stats(this.interval)}
    }

    reset() {
        this.gpu.length = 0
        this.interval.length = 0
        this.cpu.length = 0
        this.update.length = 0
    }

    text() {
        const s = this.stats()
        return `GPU ${s.gpu.median} ms (p90 ${s.gpu.p90}) | CPU ${s.cpu.median} ms | frame ${s.interval.median} ms`
    }

    overlay() {
        this._el = document.createElement('div')
        this._el.style.cssText = 'position:fixed;right:12px;bottom:6px;z-index:30;color:#fff;font:12px monospace;text-shadow:0 1px 2px #000;pointer-events:none'
        document.body.appendChild(this._el)
    }
}
