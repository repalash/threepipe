type FenceContext = Pick<WebGL2RenderingContext, 'fenceSync' | 'getSyncParameter' | 'deleteSync' | 'flush' | 'isContextLost'>
const SYNC_GPU_COMMANDS_COMPLETE = 0x9117, SYNC_STATUS = 0x9114, SIGNALED = 0x9119

/**
 * Counts the frames that the GPU has not finished yet, with a fence (`WebGLSync`) after each of them.
 *
 * WebGL calls only write commands to a queue, so a page can send frames faster than the GPU draws them. A browser lets
 * several wait (6 were seen in Chrome). With heavy frames that is a second or more of work, and all that changes in the
 * scene shows only after it. Used by {@link RenderManager.maxQueuedFrames}.
 */
export class FrameQueue {
    /**
     * After this time (ms) a frame goes on although the queue is full, as without a limit: a fence that a driver never
     * signals must not stop the viewer.
     */
    static MAX_WAIT = 1000

    private _fences: WebGLSync[] = []
    private _fullSince = -1

    /** @param _gl - without fences (WebGL 1, some contexts in Node.js) nothing is counted */
    constructor(private _gl?: Partial<FenceContext> | null) {}

    /** Frames that the GPU has not finished: the one that it draws now, and those that wait */
    get length(): number {
        const gl = this._gl as FenceContext, fences = this._fences
        if (fences.length && gl.isContextLost()) this.clear()
        // they finish in order
        while (fences.length && gl.getSyncParameter(fences[0], SYNC_STATUS) === SIGNALED) gl.deleteSync(fences.shift()!)
        return fences.length
    }

    /** Call after a frame was drawn */
    push(): void {
        if (typeof this._gl?.fenceSync !== 'function') return
        const gl = this._gl as FenceContext, fence = gl.isContextLost() ? null : gl.fenceSync(SYNC_GPU_COMMANDS_COMPLETE, 0)
        if (!fence) return
        this._fences.push(fence)
        gl.flush() // else the commands, and the fence, can stay in the browser
    }

    /**
     * Whether the next frame has to wait
     * @param max - the most frames in the queue, with the next one
     * @param time - now, in ms
     */
    isFull(max: number, time: number): boolean {
        if (!this._fences.length || this.length < Math.max(1, max)) {
            this._fullSince = -1
            return false
        }
        if (this._fullSince < 0) this._fullSince = time
        if (time - this._fullSince < FrameQueue.MAX_WAIT) return true
        this._fullSince = -1
        return false
    }

    clear(): void {
        for (const fence of this._fences) this._gl?.deleteSync?.(fence)
        this._fences.length = 0
        this._fullSince = -1
    }
}
