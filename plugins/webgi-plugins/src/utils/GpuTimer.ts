/**
 * How long the graphics card works on a frame (`EXT_disjoint_timer_query_webgl2`: Chrome and Edge on computers, not
 * Safari). The answer comes a few frames later.
 */
export class GpuTimer {
    private _ext: {TIME_ELAPSED_EXT: number, GPU_DISJOINT_EXT: number} | null
    private _waiting: WebGLQuery[] = []
    private _free: WebGLQuery[] = []
    private _running?: WebGLQuery

    constructor(private _gl: WebGL2RenderingContext) {
        this._ext = _gl.getExtension('EXT_disjoint_timer_query_webgl2')
    }
    get supported() { return !!this._ext }

    begin(): void {
        // (only one can run at a time; more than a few waiting: the card is far behind, or never answers)
        if (!this._ext || this._running || this._waiting.length > 8) return
        const query = this._free.pop() ?? this._gl.createQuery()
        if (!query) return
        this._gl.beginQuery(this._ext.TIME_ELAPSED_EXT, query)
        this._running = query
    }
    end(): void {
        if (!this._ext || !this._running) return
        this._gl.endQuery(this._ext.TIME_ELAPSED_EXT)
        this._waiting.push(this._running)
        this._running = undefined
    }
    /** The time of the next frame that is done (ms), undefined if none is */
    poll(): number | undefined {
        const gl = this._gl, query = this._waiting[0]
        if (!this._ext || !query || !gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) return undefined
        this._free.push(this._waiting.shift()!)
        // (something else had the card meanwhile: the number means nothing)
        if (gl.getParameter(this._ext.GPU_DISJOINT_EXT)) return undefined
        return gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6
    }
    dispose(): void {
        this.end()
        for (const q of [...this._waiting, ...this._free]) this._gl.deleteQuery(q)
        this._waiting = []
        this._free = []
    }
}
