import {describe, expect, it} from 'vitest'
import {EventDispatcher} from 'three'
import {AdaptiveResolutionPlugin} from './AdaptiveResolutionPlugin'
import {FrameBudget} from './FrameBudget'

/** A device: ms for a frame, from a part that does not change and one for all pixels. Its screen shows 60 a second */
const device = (fixed: number, pixels: number) => (scale: number) => Math.max(1, Math.ceil((fixed + pixels * scale * scale) / 16.67 - 1e-6)) * 16.67

/** Moves for some seconds. Gives the scale at the end, how often it changed, and the time for a frame at the end */
function move(b: FrameBudget, frame: (scale: number) => number, seconds: number, from = 0, budget = 25, lowest = 0) {
    let now = from, changes = 0
    while (now < from + 1000 * seconds) {
        const time = frame(b.scale)
        now += time
        if (b.add(time, now, budget, lowest)) changes++
    }
    return {scale: b.scale, changes, time: frame(b.scale), now}
}

describe('FrameBudget', () => {
    it('leaves a fast device alone', () => {
        expect(move(new FrameBudget(), device(3, 9), 60)).toMatchObject({scale: 1, changes: 0})
    })
    it('finds what fits on slow devices, within a second', () => {
        for (const [fixed, pixels] of [[4, 30], [8, 60], [5, 120], [2, 45]]) {
            const b = new FrameBudget(), frame = device(fixed, pixels), {time, scale} = move(b, frame, 1.2)
            expect(scale).toBeLessThan(1)
            expect(time).toBeLessThan(frame(1))
            expect(move(b, frame, 3, 1200).time).toBeLessThanOrEqual(34)
        }
    })
    it('does not go below the lowest scale', () => {
        expect(move(new FrameBudget(), device(5, 400), 20, 0, 25, 0.5).scale).toBe(0.5)
        expect(move(new FrameBudget(), device(5, 400), 20, 0, 25, 1).scale).toBe(1)
    })
    it('takes back what does not help: a battery saver at 30, or a page that is busy', () => {
        const b = new FrameBudget(), saver = () => 33.3, first = move(b, saver, 3)
        expect(first.scale).toBe(1)
        // and it tries less and less often
        const later = move(b, saver, 300, first.now)
        expect(later.scale).toBe(1)
        expect(later.changes).toBeLessThan(14)
    })
    it('does not go up and down all the time', () => {
        // fits at 0.65, but not at 0.8: at the screen both seem to have time left
        const {changes, scale} = move(new FrameBudget(), device(2, 34), 300)
        expect(scale).toBeLessThan(1)
        expect(changes).toBeLessThan(16)
    })
    it('goes up again when the scene gets lighter', () => {
        const b = new FrameBudget(), {now} = move(b, device(8, 80), 5)
        expect(b.scale).toBeLessThan(1)
        expect(move(b, device(2, 8), 120, now).scale).toBe(1)
    })
})

describe('AdaptiveResolutionPlugin', () => {
    /**
     * A viewer with only what the plugin asks for, on a device that takes `ms` for a frame at a scale. A change comes before the frame, like
     * from the pointer, or `inside` it, from another listener of preFrame: the renderer has it after them
     */
    function setup(ms: (scale: number) => number, inside = false) {
        const sizes: number[] = [], manager = {
            frameCount: 1, webglRenderer: {xr: {isPresenting: false}}, scale: 2,
            get renderScale() { return this.scale },
            set renderScale(v: number) {
                this.scale = v
                this.frameCount = 0
                sizes.push(v)
            },
        }
        const viewer = Object.assign(new EventDispatcher<any>(), {renderManager: manager, recording: false, getPlugin: (n: string) => n === 'CanvasRecorder' ? {isRecording: () => viewer.recording} : undefined}) as any
        const plugin = new AdaptiveResolutionPlugin()
        plugin.onAdded(viewer)
        let time = 0
        /** Frames for some ms, with a change in each or not */
        const run = (length: number, moves: boolean) => {
            for (const end = time + length; time < end; time += moves || manager.frameCount < 64 ? ms(manager.scale) : 16.67) {
                if (moves && !inside) manager.frameCount = 0
                viewer.dispatchEvent({type: 'preFrame', time})
                if (moves) manager.frameCount = 0
                if (manager.frameCount >= 64) continue
                viewer.dispatchEvent({type: 'preRender'})
                viewer.dispatchEvent({type: 'postRender'})
                manager.frameCount++
            }
        }
        return {viewer, plugin, manager, sizes, run}
    }
    const slow = (s: number) => 5 + 25 * s * s

    it.each([false, true])('is lower in motion, and full when it stands still (changes inside of the frame: %s)', inside => {
        const {plugin, manager, run} = setup(slow, inside), scales: number[] = []
        plugin.addEventListener('scaleChange', e => scales.push(e.scale))
        run(3000, true)
        expect(manager.scale).toBeLessThan(1.4)
        expect(manager.scale).toBeGreaterThanOrEqual(0.75)
        expect(scales.length).toBeGreaterThan(0)
        run(1500, false)
        expect(manager.scale).toBe(2)
        // it remembers for the next motion
        run(200, true)
        expect(manager.scale).toBeLessThan(1.4)
    })
    it('changes nothing on a fast device, or for single changes', () => {
        const fast = setup(s => 2 + 3 * s * s)
        for (let i = 0; i < 5; i++) {
            fast.run(1000, true)
            fast.run(1000, false)
        }
        expect(fast.sizes).toEqual([])
        const single = setup(slow)
        for (let i = 0; i < 20; i++) {
            single.run(1, true)
            single.run(900, false)
        }
        expect(single.sizes).toEqual([])
    })
    it('takes another scale of the viewer as the full one', () => {
        const {manager, run} = setup(slow)
        run(3000, true)
        manager.renderScale = 1.5
        run(500, true)
        run(1500, false)
        expect(manager.scale).toBe(1.5)
    })
    it('does not count frames while the page is busy, and rests in recordings', () => {
        const {plugin, viewer, sizes, run, manager} = setup(slow)
        plugin.busy = true
        run(3000, true)
        expect(sizes).toEqual([])
        plugin.busy = false
        run(3000, true)
        expect(manager.scale).toBeLessThan(2)
        viewer.recording = true
        run(100, true)
        expect(manager.scale).toBe(2)
    })
    it('gives the scale back when it is switched off or removed', () => {
        const a = setup(slow)
        a.run(3000, true)
        a.plugin.enabled = false
        expect(a.manager.scale).toBe(2)
        const b = setup(slow)
        b.run(3000, true)
        b.plugin.onRemove(b.viewer)
        expect(b.manager.scale).toBe(2)
    })
})
