import {describe, expect, it} from 'vitest'
import {EventDispatcher} from 'three'
import {AdaptiveResolutionPlugin} from './AdaptiveResolutionPlugin'
import {FrameBudget} from './FrameBudget'

/** ms that the GPU takes for a frame, at a share of the resolution and a time */
type Device = (scale: number, now: number) => number
const device = (fixed: number, pixels: number): Device => scale => fixed + pixels * scale * scale

/**
 * Moves for some ms, like a browser does it: frames come at the rate of the screen, and two of them wait for the GPU. So a frame tells
 * what the one two before it took. Gives the scale at the end, how often it changed, and the mean time of a frame in the last second
 */
function move(b: FrameBudget, gpu: Device, length: number, {from = 0, budget = 25, lowest = 0, screen = 1000 / 60, random = (): number => 0.5} = {}) {
    let now = from, last = from, changes = 0, skip = 0, free = from
    const done: number[] = [], times: [number, number][] = []
    for (; now < from + length; now += screen) {
        while (done.length && done[0] <= now) done.shift()
        if (done.length >= 2) continue
        // a bit more or less each time, and now and then a late one
        free = Math.max(free, now) + gpu(b.scale, now) * (0.85 + 0.3 * random()) + (random() > 0.98 ? 40 : 0)
        done.push(free)
        const time = now - last
        last = now
        times.push([now, time])
        if (time <= 0) continue
        if (skip > 0) skip--
        else if (b.add(time, now, budget, lowest)) {
            changes++
            skip = 4
        }
    }
    const end = times.filter(([t]) => t > now - 1000).map(([, t]) => t)
    return {scale: b.scale, changes, time: end.reduce((x, y) => x + y, 0) / end.length, now}
}
const numbers = (seed: number) => () => {
    seed = seed * 16807 % 2147483647
    return seed / 2147483647
}

describe('FrameBudget', () => {
    it('leaves a fast device alone', () => {
        expect(move(new FrameBudget(), device(3, 9), 60000)).toMatchObject({scale: 1, changes: 0})
    })
    it('finds what fits on slow devices, soon', () => {
        for (const [fixed, pixels] of [[4, 30], [8, 60], [5, 120], [2, 45]]) {
            const b = new FrameBudget(), {scale} = move(b, device(fixed, pixels), 2500)
            expect(scale).toBeLessThan(1)
            expect(move(b, device(fixed, pixels), 1500, {from: 2500}).time).toBeLessThan(30)
        }
    })
    it('does not go below the lowest scale', () => {
        expect(move(new FrameBudget(), device(5, 400), 20000, {lowest: 0.5}).scale).toBe(0.5)
        expect(move(new FrameBudget(), device(5, 400), 20000, {lowest: 1}).scale).toBe(1)
    })
    it('follows a load that a hand on a slider raises', () => {
        // the case that failed: each lower resolution looked no faster, as the load went up meanwhile
        for (const seconds of [0.3, 1, 2, 4, 8]) {
            for (const heavy of [60, 120, 250]) {
                const b = new FrameBudget(), gpu: Device = (scale, now) => 2 + heavy * Math.min(1, now / 1000 / seconds) ** 4 * scale * scale
                const {time, scale} = move(b, gpu, 1000 * seconds + 3500), label = `${heavy} ms in ${seconds} s`
                expect(scale, label).toBeLessThan(1)
                expect(time, label).toBeLessThan(Math.max(30, 1.3 * (2 + heavy * 0.16)))
            }
        }
    })
    it('finds it on any device, with loads that rise and frames that are not even', () => {
        for (let seed = 1; seed <= 400; seed++) {
            const r = numbers(seed * 7919), fixed = 1 + 12 * r(), pixels = 5 + 200 * r() ** 2, rise = 6 * r(), begin = r(), b = new FrameBudget()
            const gpu: Device = (scale, now) => fixed + pixels * (begin + (1 - begin) * Math.min(1, now / 1000 / rise)) * scale * scale
            const {time} = move(b, gpu, 1000 * rise + 6000, {random: r, screen: 1000 / [60, 120, 144][seed % 3]}), best = fixed + pixels * 0.16
            expect(time, `seed ${seed}: ${fixed.toFixed(0)} + ${pixels.toFixed(0)} ms, in ${rise.toFixed(1)} s, at ${b.scale}`).toBeLessThan(Math.max(33, 1.35 * best))
        }
    })
    it('takes back what does not help: a battery saver at 30, or a page that is busy', () => {
        const b = new FrameBudget(), saver: Device = () => 5, first = move(b, saver, 4000, {screen: 1000 / 30})
        expect(first.scale).toBe(1)
        // and it tries less and less often
        const later = move(b, saver, 300000, {from: first.now, screen: 1000 / 30})
        expect(later.scale).toBe(1)
        expect(later.changes).toBeLessThan(16)
        // a GPU whose time does not go with the pixels
        expect(move(new FrameBudget(), device(60, 1), 30000).scale).toBe(1)
    })
    it('does not go up and down all the time', () => {
        // fits at 0.65, but not at 0.8: at the screen both seem to have time left
        const {changes, scale} = move(new FrameBudget(), device(2, 42), 300000)
        expect(scale).toBeLessThan(1)
        expect(changes).toBeLessThan(18)
    })
    it('goes up again when the scene gets lighter, within some seconds', () => {
        for (const budget of [25, 1000 / 60]) {
            const b = new FrameBudget(), {now} = move(b, device(4, 80), 5000, {budget})
            expect(b.scale).toBeLessThan(1)
            expect(move(b, device(2, 6), 15000, {from: now, budget}).scale).toBe(1)
        }
    })
})

describe('AdaptiveResolutionPlugin', () => {
    /**
     * A viewer with only what the plugin asks for, on a device that takes `ms` for a frame at a scale. A change comes before the frame, like
     * from the pointer, or `inside` it, from another listener of preFrame: the renderer has it after them. A still picture gets `frames`
     */
    function setup(ms: (scale: number) => number, inside = false, frames = 64) {
        const sizes: number[] = [], manager = {
            frameCount: 1, maxQueuedFrames: 2, webglRenderer: {xr: {isPresenting: false}}, scale: 2,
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
            for (const end = time + length; time < end; time += moves || manager.frameCount < frames ? ms(manager.scale) : 16.67) {
                if (moves && !inside) manager.frameCount = 0
                viewer.dispatchEvent({type: 'preFrame', time})
                if (moves) manager.frameCount = 0
                if (manager.frameCount >= frames) continue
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
    // the last ones take longer than the time after which a picture stands still, also with the lowest resolution
    it.each([[20, 15, false], [20, 75, true], [20, 220, false], [240, 100, false], [240, 100, true], [400, 200, true]])('comes to rest when a frame takes %s ms and %s ms for its pixels (changes inside of the frame: %s)', (fixed, pixels, inside) => {
        const ms = (s: number) => fixed + pixels * s * s, {manager, sizes, run} = setup(ms, inside)
        run(60 * ms(2), true)
        expect(manager.scale).toBeLessThan(2)
        // it does not go to and fro in motion, or when it stands still
        const before = sizes.length
        run(20 * ms(2), true)
        expect(sizes.length - before).toBeLessThan(3)
        for (let i = 0; i < 3; i++) {
            sizes.length = 0
            run(6 * ms(2) + 1000, false)
            expect(manager.scale).toBe(2)
            expect(sizes).toEqual([2])
            run(5 * ms(2), true)
            expect(manager.scale).toBeLessThan(2)
        }
    })
    it('comes to rest where nothing more is drawn after the last change', () => {
        const {manager, run} = setup(s => 20 + 75 * s * s, false, 1)
        run(20000, true)
        expect(manager.scale).toBeLessThan(2)
        run(1500, false)
        expect(manager.scale).toBe(2)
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
