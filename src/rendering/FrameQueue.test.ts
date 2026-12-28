import {beforeEach, describe, expect, test, vi} from 'vitest'
import {FrameQueue} from './FrameQueue'

/** A GPU that finishes frames when told to */
function fakeGl() {
    const done = new Set<object>(), gl = {
        lost: false,
        fences: [] as object[],
        fenceSync: vi.fn(() => {
            const fence = {}
            gl.fences.push(fence)
            return fence
        }),
        getSyncParameter: vi.fn((fence: object) => done.has(fence) ? 0x9119 : 0x9118),
        deleteSync: vi.fn(), flush: vi.fn(), isContextLost: () => gl.lost,
        finish: (n = 1) => gl.fences.splice(0, n).forEach(f => done.add(f)),
    }
    return gl
}

describe('FrameQueue', () => {
    let gl: ReturnType<typeof fakeGl>, queue: FrameQueue
    beforeEach(() => {
        gl = fakeGl()
        queue = new FrameQueue(gl as any)
    })

    test('counts the frames that the GPU has not finished', () => {
        expect(queue.length).toBe(0)
        queue.push()
        queue.push()
        expect(queue.length).toBe(2)
        expect(gl.flush).toHaveBeenCalledTimes(2)
        gl.finish()
        expect(queue.length).toBe(1)
        gl.finish()
        expect(queue.length).toBe(0)
        expect(gl.deleteSync).toHaveBeenCalledTimes(2)
    })

    test('is full when the next frame would be one too many', () => {
        queue.push()
        expect(queue.isFull(2, 0)).toBe(false)
        expect(queue.isFull(1, 0)).toBe(true)
        queue.push()
        expect(queue.isFull(2, 16)).toBe(true)
        gl.finish()
        expect(queue.isFull(2, 32)).toBe(false)
        // less than 1 would never draw
        gl.finish()
        expect(queue.isFull(0, 48)).toBe(false)
    })

    test('does not wait forever for a fence that is never signaled', () => {
        queue.push()
        expect(queue.isFull(1, 100)).toBe(true)
        expect(queue.isFull(1, 100 + FrameQueue.MAX_WAIT - 1)).toBe(true)
        expect(queue.isFull(1, 100 + FrameQueue.MAX_WAIT)).toBe(false)
        // the wait starts again after that frame
        queue.push()
        expect(queue.isFull(1, 1200)).toBe(true)
    })

    test('a lost context has no frames', () => {
        queue.push()
        gl.lost = true
        expect(queue.isFull(1, 0)).toBe(false)
        queue.push()
        expect(queue.length).toBe(0)
    })

    test('after a lost and restored context nothing waits for the fences of the old one', () => {
        // both between two frames, as in a hidden tab: nobody asked while it was lost
        queue.push()
        queue.push()
        gl.lost = true
        queue.clear()
        gl.lost = false
        expect(queue.isFull(1, 0)).toBe(false)
        queue.push()
        expect(queue.length).toBe(1)
        gl.finish(3)
        expect(queue.length).toBe(0)
    })

    test('without fences nothing waits (WebGL 1, some contexts in Node.js)', () => {
        for (const none of [undefined, null, {}]) {
            const q = new FrameQueue(none)
            q.push()
            expect(q.isFull(1, 0)).toBe(false)
            q.clear()
        }
    })
})

describe('RenderManager.maxQueuedFrames', () => {
    async function manager(maxQueuedFrames?: number) {
        const {RenderManager} = await import('../index') // through the package, as the circular imports need
        const gl = fakeGl(), events: {deltaTime: number, time: number}[] = []
        const m = {
            _lastTime: 0, frameWaitTime: 0, _totalFrameCount: 0, _renderer: {}, maxQueuedFrames, _frameQueue: new FrameQueue(gl as any), draws: true,
            dispatchEvent: (e: any) => {
                events.push({deltaTime: e.deltaTime, time: e.time})
                if (m.draws) m._totalFrameCount++
            },
        }
        return {gl, m, events, loop: (time: number, frame?: any) => RenderManager.prototype.animationLoop.call(m as any, time, frame)}
    }

    test('a frame that waits sends nothing, and its time goes to the next one', async() => {
        const {gl, loop, events} = await manager(2)
        loop(16)
        loop(32)
        loop(48) // two frames are not finished
        loop(64)
        expect(events.map(e => e.time)).toEqual([16, 32])
        gl.finish()
        loop(80)
        expect(events.map(e => e.time)).toEqual([16, 32, 80])
        expect(events.map(e => e.deltaTime)).toEqual([16, 16, 48])
    })

    test('ticks that draw nothing never wait', async() => {
        const {m, gl, loop, events} = await manager(1)
        m.draws = false
        for (let t = 16; t <= 80; t += 16) loop(t)
        expect(events.length).toBe(5)
        expect(gl.fenceSync).not.toHaveBeenCalled()
    })

    test('WebXR frames always go on', async() => {
        const {loop, events, gl} = await manager(1)
        for (let t = 16; t <= 80; t += 16) loop(t, {})
        expect(events.length).toBe(5)
        expect(gl.fenceSync).not.toHaveBeenCalled()
    })

    test('Infinity uses no fences', async() => {
        const {loop, events, gl} = await manager(Infinity)
        for (let t = 16; t <= 80; t += 16) loop(t)
        expect(events.length).toBe(5)
        expect(gl.fenceSync).not.toHaveBeenCalled()
    })
})
