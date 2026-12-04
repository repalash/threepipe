import {describe, expect, test, vi} from 'vitest'
import {EventDispatcher, Vector3} from 'three'
import {CanvasRecorderPlugin} from './CanvasRecorderPlugin'
import {ImageSequenceRecorder} from '../../utils/canvas-recorder/ImageSequenceRecorder'
import {DirectoryFrameSink} from '../../utils/canvas-recorder/DirectoryFrameSink'
import {ZipFrameSink} from '../../utils/canvas-recorder/ZipFrameSink'
import {unzipSync} from 'three/examples/jsm/libs/fflate.module.js'
import {FFMPEGRecorder} from '../../utils/canvas-recorder/FFMPEGRecorder'
import {CanvasMediaRecorder} from '../../utils/canvas-recorder/CanvasMediaRecorder'
import {CameraViewPlugin} from '../animation/CameraViewPlugin'
import {ProgressivePlugin} from '../pipeline/ProgressivePlugin'
import {PopmotionPlugin} from '../animation/PopmotionPlugin'

// a recorder that starts at once and stops with an empty blob
function fakeRecorder(plugin: CanvasRecorderPlugin) {
    let recording = false
    return {
        options: {stepMode: false},
        isRecording: () => recording,
        start: () => {
            recording = true
            plugin.dispatchEvent({type: 'start'})
        },
        stop: (cb: (b: Blob) => void) => {
            recording = false
            cb(new Blob([]))
            plugin.dispatchEvent({type: 'stop'})
        },
    }
}

function setup(plugins: Record<string, any> = {}) {
    const plugin = new CanvasRecorderPlugin() as any
    plugin.convergeMode = true
    const progressive = {maxFrameCount: 32, isConverged: (_postRender?: boolean) => true}
    const camera = Object.assign(new EventDispatcher(), {
        interactionsEnabled: true,
        target: new Vector3(),
        position: new Vector3(0, 0, 5),
        userData: {},
        setDirty: () => undefined,
        setInteractions: vi.fn(),
    })
    plugin._viewer = Object.assign(new EventDispatcher(), {
        enabled: true,
        renderEnabled: true,
        getPlugin: (t: string) => t === 'ProgressivePlugin' ? progressive : plugins[t],
        doOnce: async() => undefined,
        // as ThreeViewer.nextFrame, with the frame of doOnce('postFrame'), which the tests replace: false when the viewer
        // is disabled (also before the frame, at viewerDisabled)
        async nextFrame(this: any): Promise<boolean> {
            if (!this.enabled) return false
            return new Promise(resolve => {
                const stop = () => {
                    this.removeEventListener('viewerDisabled', stop)
                    resolve(false)
                }
                this.addEventListener('viewerDisabled', stop)
                this.doOnce('postFrame').then(() => {
                    this.removeEventListener('viewerDisabled', stop)
                    resolve(true)
                })
            })
        },
        setDirty: () => undefined,
        scene: {mainCamera: camera},
        dialog: {}, // a viewer always has one; its toast is optional
        console,
    })
    plugin._recorder = fakeRecorder(plugin)
    plugin.endPaddingMs = 0
    return {plugin, progressive, camera}
}

// the viewer of a CameraViewPlugin: enabled, with the events of ThreeViewer (viewerDisabled)
function viewsViewer(props: Record<string, any>): any {
    return Object.assign(new EventDispatcher(), {enabled: true, console}, props)
}

describe('CanvasRecorderPlugin', () => {
    test('record(): a failing action rejects, stops the recording and restores maxFrameCount', async() => {
        const {plugin, progressive} = setup()
        await expect(plugin.record(async() => {
            throw new Error('action failed')
        })).rejects.toThrow('action failed')
        expect(plugin.isRecording()).toBe(false)
        expect(progressive.maxFrameCount).toBe(32)
    })

    test('record(): a normal action resolves and restores maxFrameCount', async() => {
        const {plugin, progressive} = setup()
        let during = 0
        const blob = await plugin.record(async() => {
            during = progressive.maxFrameCount
        })
        expect(blob).toBeInstanceOf(Blob)
        expect(during).toBe(16)
        expect(progressive.maxFrameCount).toBe(32)
    })

    test('record(): rejects when the recording cannot start', async() => {
        const {plugin, progressive} = setup()
        plugin._recorder = undefined // no recorder: startRecording() returns false
        const action = vi.fn()
        await expect(Promise.race([
            plugin.record(action),
            new Promise((_, r) => setTimeout(() => r(new Error('hung')), 1000)),
        ])).rejects.toThrow('could not start')
        expect(action).not.toHaveBeenCalled()
        expect(progressive.maxFrameCount).toBe(32)
    })

    test('stopRecording(): a second call while the recording stops gets the same result', async() => {
        const {plugin} = setup()
        const stop = vi.spyOn(plugin._recorder, 'stop')
        plugin._recorder.start()
        const [a, b] = await Promise.all([plugin.stopRecording(), plugin.stopRecording()])
        expect(a).toBeInstanceOf(Blob)
        expect(b).toBe(a)
        expect(stop).toHaveBeenCalledTimes(1)
    })

    test('the default file name has the extension of the recorded format', async() => {
        const {plugin} = setup()
        const exportFile = vi.fn()
        let promptDefault = ''
        plugin._viewer.dialog = {prompt: async(_m: string, def: string) => (promptDefault = def, '')} // an empty name
        plugin._viewer.getPlugin = (t: string) => t === 'FileTransferPlugin' ? {exportFile} : undefined
        await plugin._downloadBlob(new Blob([]), 'webm')
        expect(promptDefault).toBe('recording.webm')
        expect(exportFile).toHaveBeenCalledWith(expect.any(Blob), 'recording.webm')
    })

    test('a cancelled save prompt after a recording (here a turntable) exports nothing', async() => {
        const popmotion = {animate: () => ({promise: Promise.resolve(), stop: () => undefined})}
        const {plugin} = setup({PopmotionPlugin: popmotion})
        const exportFile = vi.fn()
        const getPlugin = plugin._viewer.getPlugin
        plugin._viewer.getPlugin = (t: string) => t === 'FileTransferPlugin' ? {exportFile} : getPlugin(t)
        plugin._viewer.dialog = {prompt: async() => null} // the user cancels
        await plugin.download360Recording(1)
        expect(exportFile).not.toHaveBeenCalled()
    })

    test('no new recording while the last one still stops (an MP4 encodes)', () => {
        const {plugin} = setup()
        plugin._recorder.state = 'stopping'
        plugin._recorder.isRecording = () => false
        const start = vi.spyOn(plugin._recorder, 'start')
        expect(plugin.startRecording()).toBe(false)
        expect(start).not.toHaveBeenCalled()
    })

    test('a format change during a recording applies after it stops', async() => {
        const {plugin} = setup()
        const rec = plugin._recorder
        let state = 'stopped'
        Object.defineProperty(rec, 'state', {get: () => state})
        const start = rec.start
        rec.start = () => {
            state = 'recording'
            start()
        }
        const stop = rec.stop
        rec.stop = (cb: any) => {
            state = 'stopped'
            stop(cb)
        }
        const next = {setOptions: vi.fn()}
        plugin._getRecorder = vi.fn(() => next)
        plugin._viewer.renderManager = {composer: {}}
        rec.start()
        plugin.mimeType = 'image/png'
        expect(plugin._recorder).toBe(rec) // the running recording keeps its recorder
        expect(plugin._getRecorder).not.toHaveBeenCalled()
        await plugin.stopRecording()
        expect(plugin._getRecorder).toHaveBeenCalledWith('image')
        expect(plugin._recorder).toBe(next)
    })

    test('the running recording keeps its converge mode and frame rate; a change applies to the next one', async() => {
        const {plugin, progressive} = setup()
        Object.defineProperty(plugin._recorder, 'state', {get: () => plugin._recorder.isRecording() ? 'recording' : 'stopped'})
        plugin._getRecorder = vi.fn(() => ({setOptions: vi.fn()}))
        plugin.videoFrameRate = 30
        // the animation step that ProgressivePlugin gives while the recording runs
        const delta = () => ProgressivePlugin.prototype.postFrameConvergedRecordingDelta.call({
            _viewer: {getPlugin: () => plugin}, isConverged: () => true,
        } as any)
        let settings: any
        let step = -1
        await plugin.record(async() => {
            plugin.videoFrameRate = 60
            plugin.convergeMode = false
            settings = plugin.recordingSettings
            step = delta()
        })
        expect(settings).toEqual({convergeMode: true, videoFrameRate: 30})
        expect(step).toBeCloseTo(1 / 30)
        expect(progressive.maxFrameCount).toBe(32) // restored for the converge mode of the recording
        expect(plugin.recordingSettings).toBeUndefined()
    })

    test('record() rejects with the error of a failed recording', async() => {
        const {plugin} = setup()
        plugin._recorder.start = () => plugin.dispatchEvent({type: 'error', error: new Error('no folder')})
        await expect(plugin.record(async() => undefined)).rejects.toThrow('no folder')
    })

    test('Record GLTF Anim: a recording that fails to start turns the animation loop back on', async() => {
        const animPlugin = {loopAnimations: true, animations: [{}], playAnimation: vi.fn()}
        const {plugin} = setup({GLTFAnimation: animPlugin})
        // the start fails, e.g. the folder picker of an image sequence is cancelled
        plugin._recorder.start = () => plugin.dispatchEvent({type: 'error'})
        const button = plugin.uiConfig.children.find((c: any) => c.label === 'Record GLTF Anim')
        await expect(button.value()).rejects.toBeUndefined()
        expect(animPlugin.playAnimation).not.toHaveBeenCalled()
        expect(animPlugin.loopAnimations).toBe(true)
    })

    test('Record turntable + GLTF + VAnimation: a recording that fails stops the animations it started', async() => {
        const gltf = {animationState: 'stopped', playAnimation: vi.fn(), stopAnimation: vi.fn()}
        const animation = {animate: vi.fn(), stop: vi.fn()}
        const popmotion = {animate: () => ({promise: Promise.reject(new Error('the turn failed')), stop: () => undefined})}
        const {plugin} = setup({GLTFAnimation: gltf, AnimationObjectPlugin: {animation}, PopmotionPlugin: popmotion})
        const button = plugin.uiConfig.children.find((c: any) => c.label === 'Record turntable + GLTF + VAnimation')
        await expect(button.value()).rejects.toThrow('the turn failed')
        expect(gltf.playAnimation).toHaveBeenCalled()
        expect(gltf.stopAnimation).toHaveBeenCalled()
        expect(animation.stop).toHaveBeenCalled()
    })

    test('Record Camera Views + GLTF + VAnimation: a recording that fails stops the animations it started', async() => {
        const gltf = {animationState: 'stopped', playAnimation: vi.fn(), stopAnimation: vi.fn()}
        const animation = {animate: vi.fn(), stop: vi.fn()}
        const views = {recordAllViews: async(onStart: () => void) => {
            onStart()
            throw new Error('the views failed')
        }}
        const {plugin} = setup({GLTFAnimation: gltf, AnimationObjectPlugin: {animation}, CameraViews: views})
        const button = plugin.uiConfig.children.find((c: any) => c.label === 'Record Camera Views + GLTF + VAnimation')
        await expect(button.value()).rejects.toThrow('the views failed')
        expect(gltf.stopAnimation).toHaveBeenCalled()
        expect(animation.stop).toHaveBeenCalled()
    })

    test('recordCamera360 without PopmotionPlugin leaves the camera interactions alone', async() => {
        const {plugin, camera} = setup()
        const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
        expect(await plugin.recordCamera360(1)).toBeUndefined()
        expect(camera.setInteractions).not.toHaveBeenCalled()
        error.mockRestore()
    })

    test('recordCamera360: the end pose stays until the recording stops, then the camera goes back', async() => {
        const popmotion = {animate: (o: any) => {
            o.onUpdate(o.to)
            o.onComplete?.()
            return {promise: Promise.resolve(), stop: () => undefined}
        }}
        const {plugin, camera} = setup({PopmotionPlugin: popmotion})
        let atStop: number[] = []
        const stop = plugin._recorder.stop
        plugin._recorder.stop = (cb: any) => {
            atStop = camera.position.toArray().map((v: number) => +v.toFixed(5))
            stop(cb)
        }
        await plugin.recordCamera360(1, false, 90) // a quarter turn
        expect(atStop).toEqual([5, 0, 0]) // the end of the turn, not the start
        expect(camera.position.toArray().map((v: number) => +v.toFixed(5))).toEqual([0, 0, 5])
    })

    test('recordCamera360: a failing recording still gives the camera back', async() => {
        const popmotion = {animate: () => ({promise: Promise.reject(new Error('anim failed')), stop: () => undefined})}
        const {plugin, camera} = setup({PopmotionPlugin: popmotion})
        await expect(plugin.recordCamera360(1)).rejects.toThrow('anim failed')
        expect(camera.setInteractions).toHaveBeenLastCalledWith(true, CanvasRecorderPlugin.PluginType)
        expect(camera.position.toArray()).toEqual([0, 0, 5])
    })
})

/** An image sequence recorder that sends its frames to a list, for the tests */
function sequence(mimeType = 'image/png', toBlob?: any, sink: any = {}) {
    const names: string[] = []
    const canvas = {toBlob: toBlob ?? ((cb: (b: Blob) => void) => cb(new Blob(['x'])))} as any
    const rec = new ImageSequenceRecorder(canvas, {mimeType, frameSink: {write: ({name}: any) => void names.push(name), ...sink}}) as any
    rec._console = {log: () => undefined, error: () => undefined, warn: () => undefined}
    rec.start()
    return {rec, names}
}

describe('ImageSequenceRecorder', () => {
    test('overlapping captures get their own frame names', async() => {
        const callbacks: (() => void)[] = []
        const {rec, names} = sequence('image/png', (cb: (b: Blob) => void) => callbacks.push(() => cb(new Blob([]))))
        rec.requestFrame()
        rec.requestFrame() // before the first toBlob calls back
        callbacks.forEach(c => c())
        await new Promise(resolve => rec.stop(resolve))
        expect(names).toEqual(['frame_00001.png', 'frame_00002.png'])
    })
})

describe('ImageSequenceRecorder stop', () => {
    test('waits for a capture still running, writes it, then calls back without a blob', async() => {
        const callbacks: (() => void)[] = []
        const {rec, names} = sequence('image/png', (cb: (b: Blob) => void) => callbacks.push(() => cb(new Blob([]))))
        rec.requestFrame()
        rec.requestFrame()
        callbacks[0]() // the second capture is still running at stop
        const done = new Promise(resolve => rec.stop(resolve))
        let settled = false
        void done.then(() => settled = true)
        await new Promise(r => setTimeout(r, 0))
        expect(settled).toBe(false) // it waits for the second capture
        callbacks[1]()
        expect(await done).toBeUndefined()
        expect(names).toEqual(['frame_00001.png', 'frame_00002.png'])
        expect(rec.state).toBe('stopped')
    })

    test('the sink finishes after the last frame, before the stop calls back', async() => {
        const order: string[] = []
        const {rec} = sequence('image/png', undefined, {write: ({name}: any) => void order.push(name), finish: () => void order.push('finish')})
        rec.requestFrame()
        await new Promise(resolve => rec.stop(() => resolve(order.push('stopped'))))
        expect(order).toEqual(['frame_00001.png', 'finish', 'stopped'])
    })
})

describe('converge mode without ProgressivePlugin', () => {
    test('every frame is captured and shown', async() => {
        const plugin = new CanvasRecorderPlugin() as any
        plugin.convergeMode = true
        const composer = {renderToScreen: true}
        plugin._viewer = {getPlugin: () => undefined, renderManager: {composer}}
        const requestFrame = vi.fn()
        plugin._recorder = {isRecording: () => true, requestFrame}
        plugin._preRender()
        expect(composer.renderToScreen).toBe(true)
        plugin._postRender()
        await new Promise(r => setTimeout(r, 5))
        expect(requestFrame).toHaveBeenCalledTimes(1)
    })

    test('the frames follow the frame rate: the animations run on the wall clock then', () => {
        const plugin = new CanvasRecorderPlugin() as any
        plugin.convergeMode = true
        plugin._viewer = {getPlugin: () => undefined, renderManager: {composer: {renderToScreen: true}}}
        const requestFrame = vi.fn()
        plugin._recorder = {isRecording: () => true, requestFrame}
        let time = 1000
        const now = vi.spyOn(performance, 'now').mockImplementation(() => time)
        try {
            for (const t of [0, 16, 34]) { // renders at 60 Hz, a video at 30 fps
                time = 1000 + t
                plugin._postRender()
            }
            expect(requestFrame).toHaveBeenCalledTimes(2)
        } finally {
            now.mockRestore()
        }
    })
})

describe('ImageSequenceRecorder failures and names', () => {
    test('a failed finish still calls back, and the recorder ends in the error state', async() => {
        const {rec} = sequence('image/png', undefined, {finish: async() => {
            throw new Error('disk full')
        }})
        rec.requestFrame()
        const done = await Promise.race([
            new Promise(resolve => rec.stop(() => resolve('called back'))),
            new Promise(resolve => setTimeout(() => resolve('hung'), 1000)),
        ])
        expect(done).toBe('called back')
        expect(rec.state).toBe('error')
    })

    test('a failed write: stop still waits for the captures that run, and the sink does not finish', async() => {
        const callbacks: (() => void)[] = []
        const finish = vi.fn()
        const {rec} = sequence('image/png', (cb: (b: Blob) => void) => callbacks.push(() => cb(new Blob([]))), {write: async() => {
            throw new Error('disk full')
        }, finish})
        rec.requestFrame()
        rec.requestFrame()
        callbacks[0]()
        const done = new Promise(resolve => rec.stop(resolve))
        let settled = false
        void done.then(() => settled = true)
        await new Promise(r => setTimeout(r, 0))
        expect(settled).toBe(false) // the second capture still runs
        callbacks[1]()
        await done
        expect(rec.state).toBe('error')
        expect(finish).not.toHaveBeenCalled()
    })

    test('a capture without an image (a canvas of size 0) makes the stop end in the error state', async() => {
        const {rec} = sequence('image/png', (cb: (b: Blob | null) => void) => cb(null))
        rec.requestFrame()
        await new Promise(resolve => rec.stop(resolve))
        expect(rec.state).toBe('error')
    })

    test('WebP frames get the .webp extension', async() => {
        const {rec, names} = sequence('image/webp')
        rec.requestFrame()
        await new Promise(resolve => rec.stop(resolve))
        expect(names).toEqual(['frame_00001.webp'])
    })
})

describe('ImageSequenceRecorder start', () => {
    test('without showDirectoryPicker (Safari, Firefox), the default sink is a zip and the recording starts', () => {
        const rec = new ImageSequenceRecorder({} as any, {mimeType: 'image/png'}) as any
        rec._console = {error: () => undefined, warn: () => undefined}
        rec.start()
        expect(rec.state).toBe('recording')
        expect(rec._sink).toBeInstanceOf(ZipFrameSink)
    })

    test('with showDirectoryPicker, the default sink is a folder', () => {
        vi.stubGlobal('window', {showDirectoryPicker: async() => new Promise(() => undefined)})
        try {
            const rec = new ImageSequenceRecorder({} as any, {mimeType: 'image/png'}) as any
            rec.start()
            expect(rec.state).toBe('starting') // the picker is open
            expect(rec._sink).toBeInstanceOf(DirectoryFrameSink)
        } finally {
            vi.unstubAllGlobals()
        }
    })

    test('a sandboxed page (an opaque origin) cannot pick a folder: the default sink is a zip', () => {
        vi.stubGlobal('window', {showDirectoryPicker: async() => undefined, origin: 'null'})
        try {
            expect(DirectoryFrameSink.supported).toBe(false)
            const rec = new ImageSequenceRecorder({} as any, {mimeType: 'image/png'}) as any
            rec._console = {error: () => undefined, warn: () => undefined}
            rec.start()
            expect(rec._sink).toBeInstanceOf(ZipFrameSink)
            // a folder sink set from code fails there, and says the page is sandboxed
            expect(() => new DirectoryFrameSink().start()).toThrow('sandboxed')
        } finally {
            vi.unstubAllGlobals()
        }
    })

    test('a folder sink without showDirectoryPicker fails the start at once and says why', () => {
        const rec = new ImageSequenceRecorder({} as any, {mimeType: 'image/png', frameSink: new DirectoryFrameSink()}) as any
        rec._console = {error: () => undefined, warn: () => undefined}
        const errors: any[] = []
        rec.addEventListener('error', (e: any) => errors.push(e.error))
        rec.start()
        expect(rec.state).toBe('error')
        expect(errors).toHaveLength(1)
        expect(errors[0].message).toContain('can\'t save to a folder')
    })

    test('a dispose while the folder is picked ends the start in the error state; the recording does not start', async() => {
        let pick!: (dir: any) => void
        vi.stubGlobal('window', {showDirectoryPicker: async() => new Promise(r => pick = r)})
        try {
            const rec = new ImageSequenceRecorder({} as any, {mimeType: 'image/png'}) as any
            const states: string[] = []
            rec.addEventListener('recording', () => states.push('recording'))
            rec.addEventListener('error', () => states.push('error'))
            rec.start()
            expect(rec.state).toBe('starting')
            rec.dispose() // e.g. the plugin is removed while the picker is open
            pick({getDirectoryHandle: async() => ({})}) // the folder is picked after that
            await new Promise(r => setTimeout(r, 5))
            expect(rec.state).toBe('error')
            expect(states).toEqual(['error'])
        } finally {
            vi.unstubAllGlobals()
        }
    })

    test('a sink whose start fails ends the start in the error state', async() => {
        const {rec} = sequence('image/png', undefined, {start: async() => {
            throw new Error('cancelled')
        }})
        expect(rec.state).toBe('starting')
        await new Promise(r => setTimeout(r, 0))
        expect(rec.state).toBe('error')
    })
})

describe('ImageSequenceRecorder dispose', () => {
    test('a dispose after a failed recording lets the sink go', async() => {
        const dispose = vi.fn()
        const {rec} = sequence('image/png', undefined, {write: async() => {
            throw new Error('upload failed')
        }, dispose})
        rec.requestFrame()
        await new Promise(resolve => rec.stop(resolve))
        expect(rec.state).toBe('error')
        rec.dispose()
        expect(dispose).toHaveBeenCalledTimes(1)
    })

    test('a dispose during a recording whose write then fails lets the sink go once the stop ends', async() => {
        const dispose = vi.fn()
        let fail!: (e: Error) => void
        const {rec} = sequence('image/png', undefined, {write: async() => new Promise((_, reject) => fail = reject), dispose})
        rec.requestFrame()
        await new Promise(r => setTimeout(r, 0))
        rec.dispose() // e.g. the plugin is removed while a write is pending
        expect(dispose).not.toHaveBeenCalled()
        fail(new Error('upload failed'))
        await new Promise(r => setTimeout(r, 5))
        expect(rec.state).toBe('error')
        expect(dispose).toHaveBeenCalledTimes(1)
    })

    test('a start after a failed recording lets the failed sink go before the next sink', async() => {
        const dispose = vi.fn()
        const {rec} = sequence('image/png', undefined, {write: async() => {
            throw new Error('upload failed')
        }, dispose})
        rec.requestFrame()
        await new Promise(resolve => rec.stop(resolve))
        expect(rec.state).toBe('error')
        const nextDispose = vi.fn()
        rec.options.frameSink = {write: () => undefined, dispose: nextDispose} // the user picks another sink
        rec.start()
        expect(dispose).toHaveBeenCalledTimes(1)
        expect(rec.state).toBe('recording')
        rec.dispose()
        expect(dispose).toHaveBeenCalledTimes(1)
        expect(nextDispose).not.toHaveBeenCalled() // still recording: let go once its stop ends
    })

    test('a dispose after a recording that ended lets the sink go', async() => {
        const dispose = vi.fn()
        const {rec} = sequence('image/png', undefined, {dispose})
        rec.requestFrame()
        await new Promise(resolve => rec.stop(resolve))
        rec.dispose()
        expect(dispose).toHaveBeenCalledTimes(1)
    })
})

describe('DirectoryFrameSink', () => {
    test('writes each frame to a new folder inside the picked one', async() => {
        const files: Record<string, Blob> = {}
        const folder = {getFileHandle: async(name: string) => ({createWritable: async() => ({write: async(b: Blob) => void (files[name] = b), close: async() => undefined})})}
        let made = ''
        vi.stubGlobal('window', {showDirectoryPicker: async() => ({getDirectoryHandle: async(name: string) => (made = name, folder)})})
        try {
            const sink = new DirectoryFrameSink()
            await sink.start()
            const blob = new Blob(['x'])
            await sink.write({blob, index: 0, name: 'frame_00001.png', mimeType: 'image/png'})
            expect(made).toMatch(/^i-\d+$/)
            expect(Object.keys(files)).toEqual(['frame_00001.png'])
        } finally {
            vi.unstubAllGlobals()
        }
    })
})

describe('ZipFrameSink', () => {
    test('one zip of the frames, given to onZip', async() => {
        let zip!: File
        const sink = new ZipFrameSink('turntable', z => void (zip = z))
        sink.start()
        await sink.write({blob: new Blob(['a']), index: 0, name: 'frame_00001.png', mimeType: 'image/png'})
        await sink.write({blob: new Blob(['bb']), index: 1, name: 'frame_00002.png', mimeType: 'image/png'})
        await sink.finish()
        expect(zip.name).toBe('turntable.zip')
        const files = unzipSync(new Uint8Array(await zip.arrayBuffer()))
        expect(Object.keys(files)).toEqual(['frame_00001.png', 'frame_00002.png'])
        expect(new TextDecoder().decode(files['frame_00002.png'])).toBe('bb')
    })

    test('a new recording starts an empty zip', async() => {
        let zip!: File
        const sink = new ZipFrameSink('a', z => void (zip = z))
        sink.start()
        await sink.write({blob: new Blob(['a']), index: 0, name: 'frame_00001.png', mimeType: 'image/png'})
        sink.start()
        await sink.finish()
        expect(Object.keys(unzipSync(new Uint8Array(await zip.arrayBuffer())))).toEqual([])
    })
})

describe('FFMPEGRecorder stop', () => {
    test('encodes after every capture is in the worker, also when the captures overlap', async() => {
        const messages: string[] = []
        vi.stubGlobal('Worker', class {
            onmessage = null
            postMessage(m: any) {
                messages.push(m.type === 'image' ? 'image:' + m.file.name : m.type)
            }
        })
        try {
            const callbacks: (() => void)[] = []
            const canvas = {width: 4, height: 4, toBlob: (cb: (b: Blob) => void) => callbacks.push(() => cb(new Blob([])))} as any
            const rec = new FFMPEGRecorder(canvas, {mimeType: 'video/mp4'}) as any
            vi.spyOn(console, 'log').mockImplementation(() => undefined)
            vi.spyOn(console, 'warn').mockImplementation(() => undefined)
            vi.spyOn(console, 'time').mockImplementation(() => undefined)
            rec.start()
            rec.requestFrame()
            rec.requestFrame() // before the first toBlob calls back
            callbacks[0]()
            await new Promise(r => setTimeout(r, 0))
            rec.stop(() => undefined)
            await new Promise(r => setTimeout(r, 0))
            expect(messages).toEqual(['image:img000000.jpeg']) // waits for the second capture
            callbacks[1]()
            await new Promise(r => setTimeout(r, 0))
            expect(messages).toEqual(['image:img000000.jpeg', 'image:img000001.jpeg', 'run'])
        } finally {
            vi.unstubAllGlobals()
            vi.restoreAllMocks()
        }
    })

    test('an encode without output still calls back, and the recorder ends in the error state', async() => {
        vi.stubGlobal('Worker', class {
            onmessage: any = null
            postMessage() {
                return undefined
            }
        })
        try {
            const canvas = {width: 4, height: 4, toBlob: (cb: (b: Blob) => void) => cb(new Blob([]))} as any
            const rec = new FFMPEGRecorder(canvas, {mimeType: 'video/mp4'}) as any
            vi.spyOn(console, 'log').mockImplementation(() => undefined)
            vi.spyOn(console, 'error').mockImplementation(() => undefined)
            vi.spyOn(console, 'time').mockImplementation(() => undefined)
            rec.start()
            rec.requestFrame()
            await new Promise(r => setTimeout(r, 0))
            const done = new Promise(resolve => rec.stop(resolve))
            await new Promise(r => setTimeout(r, 0))
            rec.worker.onmessage({data: {type: 'exit', data: 1}})
            rec.worker.onmessage({data: {type: 'done', data: {MEMFS: []}}}) // ffmpeg wrote no file
            expect(await done).toBeUndefined()
            expect(rec.state).toBe('error')
        } finally {
            vi.unstubAllGlobals()
            vi.restoreAllMocks()
        }
    })
})

describe('CameraViewPlugin.recordAllViews', () => {
    test('a failing animation rejects, stops the recording and turns the view loop back on', async() => {
        const {plugin: recorder} = setup()
        const views = new CameraViewPlugin() as any
        views._viewer = viewsViewer({getPlugin: (t: string) => t === 'CanvasRecorder' ? recorder : undefined})
        views._cameraViews = [{}]
        views._animationLooping = true // the view loop itself does not run here
        views.viewLooping = true
        views.resetToFirstView = async() => {
            views._animationLooping = false // the loop ends after the view it animates
        }
        views.animateAllViews = async() => {
            expect(views.viewLooping).toBe(false)
            views._animationLooping = true // its own loop, so the loop that viewLooping turns on again does not run here
            throw new Error('anim failed')
        }
        await expect(views.recordAllViews(undefined, false)).rejects.toThrow('anim failed')
        expect(recorder.isRecording()).toBe(false)
        expect(views.viewLooping).toBe(true)
    })

    test('a view loop that runs ends before the recording animates the views, so every view is recorded', async() => {
        const {plugin: recorder} = setup()
        recorder.waitRecordingTime = async() => undefined
        const views = new CameraViewPlugin() as any
        views._viewer = viewsViewer({getPlugin: (t: string) => t === 'CanvasRecorder' ? recorder : undefined})
        views._cameraViews = [{name: 'a'}, {name: 'b'}]
        const recorded: string[] = []
        views.animateToView = async(v: any, duration?: number) => {
            if (recorder.isRecording()) recorded.push(v.name)
            await new Promise(r => setTimeout(r, duration ?? 0))
        }
        views.viewPauseTime = 200
        views.viewLooping = true // the loop animates a view, then pauses for 202 ms
        await new Promise(r => setTimeout(r, 20))
        expect(views.animationLooping).toBe(true)
        // the reset to the first view takes about 100 ms, less than the rest of the pause
        await views.recordAllViews(undefined, false)
        views.viewLooping = false // ends the loop that the record turned on again
        expect(recorded).toEqual(['b', 'a'])
    })

    test('a removal while the record waits for the view loop to end settles it without a recording', async() => {
        const {plugin: recorder} = setup()
        const record = vi.spyOn(recorder, 'record')
        const views = new CameraViewPlugin() as any
        const viewer = viewsViewer({getPlugin: (t: string) => t === 'CanvasRecorder' ? recorder : undefined})
        views._viewer = viewer
        views._cameraViews = [{}]
        views._animationLooping = true // a loop whose view never ends: a viewer dispose ends the animations
        views.resetToFirstView = async() => undefined
        const recording = views.recordAllViews(undefined, false)
        await new Promise(r => setTimeout(r, 5))
        views.onRemove(viewer)
        expect(await Promise.race([recording, new Promise(r => setTimeout(() => r('hung'), 100))])).toBeUndefined()
        expect(record).not.toHaveBeenCalled()
    })

    test('a removal stops the view animations and empties the view queue, so a recording loop ends', () => {
        const views = new CameraViewPlugin() as any
        const viewer = {removeEventListener: () => undefined}
        views._viewer = viewer
        const animation = {stop: vi.fn()}
        views._popAnimations = [animation]
        views._viewQueue = [{}, {}]
        views.onRemove(viewer)
        expect(animation.stop).toHaveBeenCalled()
        expect(views._popAnimations).toEqual([])
        expect(views._viewQueue).toEqual([])
    })

    test('a removal during the record leaves the view loop off, so the loop does not run on the removed plugin', async() => {
        vi.useFakeTimers()
        try {
            const {plugin: recorder} = setup()
            const views = new CameraViewPlugin() as any
            const viewer = viewsViewer({getPlugin: (t: string) => t === 'CanvasRecorder' ? recorder : undefined})
            views._viewer = viewer
            views._cameraViews = [{}, {}]
            views.animateToView = vi.fn(async() => undefined)
            views.resetToFirstView = async() => undefined
            views.viewPauseTime = 200
            views.viewLooping = true // the loop animates a view, then pauses for 202 ms
            await vi.advanceTimersByTimeAsync(20)
            const recording = views.recordAllViews(undefined, false) // waits for the loop to end
            await vi.advanceTimersByTimeAsync(20)
            views.onRemove(viewer)
            await vi.advanceTimersByTimeAsync(20)
            expect(await recording).toBeUndefined()
            expect(views.viewLooping).toBe(false)
            const calls = views.animateToView.mock.calls.length
            await vi.advanceTimersByTimeAsync(2000) // the pause ends: the loop sees viewLooping off and ends
            expect(views.animateToView).toHaveBeenCalledTimes(calls)
            expect(views.animationLooping).toBe(false)
            expect(vi.getTimerCount()).toBe(0)
        } finally {
            vi.useRealTimers()
        }
    })
})

describe('CanvasRecorderPlugin stop and remove', () => {
    test('a recorder that fails during the end padding: the stop resolves without a recording', async() => {
        const {plugin} = setup()
        const rec = plugin._recorder
        let state = 'stopped'
        Object.defineProperty(rec, 'state', {get: () => state})
        rec.start = () => state = 'recording'
        rec.isRecording = () => state === 'recording'
        rec.stop = (cb: any) => {
            if (state === 'error') return // as the recorders do: no callback in the error state
            state = 'stopped'
            cb(new Blob([]))
        }
        // converge mode: the padding waits for frames of the recording (postFrame)
        const viewer = Object.assign(new EventDispatcher(), plugin._viewer)
        plugin._viewer = viewer
        Object.assign(plugin._viewer.getPlugin('ProgressivePlugin'), {postFrameConvergedRecordingDelta: () => 1 / 30})
        plugin.endPaddingMs = 20
        rec.start()
        const stop = plugin.stopRecording()
        await new Promise(r => setTimeout(r, 5))
        state = 'error' // e.g. MediaRecorder fails during the padding
        viewer.dispatchEvent({type: 'postFrame'}) // the next animation loop
        const done = await Promise.race([stop, new Promise(r => setTimeout(() => r('hung'), 1000))])
        expect(done).toBeUndefined()
        expect(plugin._stopping).toBeUndefined()
    })

    // a viewer dispose removes the plugin and ends the animation loop: no frame comes after it
    function removable(plugins: Record<string, any> = {}) {
        const {plugin, progressive} = setup(plugins)
        const viewer = Object.assign(new EventDispatcher(), plugin._viewer, {
            renderManager: new EventDispatcher(),
            scene: Object.assign(new EventDispatcher(), plugin._viewer.scene),
        })
        plugin._viewer = viewer
        plugin._recorder.dispose = () => plugin._recorder.stop(() => undefined)
        return {plugin, progressive, viewer}
    }

    test('a removal during the converge-mode end padding settles the stop', async() => {
        const {plugin, progressive, viewer} = removable()
        Object.assign(progressive, {postFrameConvergedRecordingDelta: () => 1 / 30})
        plugin.endPaddingMs = 500 // 15 frames, which never come
        plugin._recorder.start()
        const stop = plugin.stopRecording()
        await new Promise(r => setTimeout(r, 5))
        viewer.dispatchEvent({type: 'postFrame'}) // one frame of the padding, then the viewer is disposed
        plugin.onRemove(viewer)
        expect(await Promise.race([stop, new Promise(r => setTimeout(() => r('hung'), 100))])).toBeUndefined()
        expect(plugin._stopping).toBeUndefined()
        expect(plugin._removalWaits.size).toBe(0)
        expect(viewer._listeners?.postFrame ?? []).toHaveLength(0)
    })

    test('a removal while the stop waits for the last pose to converge settles the stop', async() => {
        const {plugin, progressive, viewer} = removable()
        progressive.isConverged = () => false
        viewer.doOnce = async() => new Promise(() => undefined) // the frames never come
        plugin._recorder.start()
        const stop = plugin.stopRecording()
        await new Promise(r => setTimeout(r, 5))
        plugin.onRemove(viewer)
        expect(await Promise.race([stop, new Promise(r => setTimeout(() => r('hung'), 100))])).toBeUndefined()
        expect(plugin._removalWaits.size).toBe(0)
    })

    test('a removal while a turntable recording turns settles it, restores maxFrameCount, stops the turn and gives the camera back', async() => {
        // a viewer dispose ends the animation loop of PopmotionPlugin: the turn never ends
        let stopped = false
        let turn!: (v: number) => void
        const popmotion = {animate: (o: any) => {
            turn = (v: number) => {
                if (!stopped) o.onUpdate(v)
            }
            turn(o.to)
            return {promise: new Promise(() => undefined), stop: () => stopped = true}
        }}
        const {plugin, progressive, viewer} = removable({PopmotionPlugin: popmotion})
        const camera = viewer.scene.mainCamera
        const recording = plugin.recordCamera360(1, false, 90)
        await new Promise(r => setTimeout(r, 5))
        expect(plugin.isRecording()).toBe(true)
        expect(progressive.maxFrameCount).toBe(16)
        plugin.onRemove(viewer)
        expect(await Promise.race([recording, new Promise(r => setTimeout(() => r('hung'), 100))])).toBeUndefined()
        expect(progressive.maxFrameCount).toBe(32)
        expect(camera.setInteractions).toHaveBeenLastCalledWith(true, CanvasRecorderPlugin.PluginType)
        expect(camera.position.toArray()).toEqual([0, 0, 5])
        expect(plugin._removalWaits.size).toBe(0)
        // only the recorder is removed: PopmotionPlugin still runs, and a turn that was not stopped moves the camera again
        turn(Math.PI)
        expect(camera.position.toArray().map((v: number) => +v.toFixed(5))).toEqual([0, 0, 5])
    })

    test('a removal while the turntable waits for the camera interactions settles it and leaves the camera alone', async() => {
        const popmotion = {animate: vi.fn()}
        const {plugin, viewer} = removable({PopmotionPlugin: popmotion})
        const camera = viewer.scene.mainCamera
        camera.interactionsEnabled = false // another animation has them
        viewer.doOnce = async() => new Promise(() => undefined) // a viewer dispose: the frames never come
        const recording = plugin.recordCamera360(1)
        await new Promise(r => setTimeout(r, 5))
        plugin.onRemove(viewer)
        expect(await Promise.race([recording, new Promise(r => setTimeout(() => r('hung'), 100))])).toBeUndefined()
        expect(camera.setInteractions).not.toHaveBeenCalled()
        expect(popmotion.animate).not.toHaveBeenCalled()
        expect(plugin._removalWaits.size).toBe(0)
    })

    test('a removal of the recorder while the turntable waits for the camera interactions: the next frame does not read the viewer', async() => {
        const popmotion = {animate: vi.fn()}
        const {plugin, viewer} = removable({PopmotionPlugin: popmotion})
        const camera = viewer.scene.mainCamera
        camera.interactionsEnabled = false
        let frame!: () => void
        viewer.doOnce = async() => new Promise<void>(r => frame = r)
        const recording = plugin.recordCamera360(1)
        await new Promise(r => setTimeout(r, 5))
        plugin.onRemove(viewer)
        frame() // the viewer still runs
        expect(await Promise.race([recording, new Promise(r => setTimeout(() => r('hung'), 100))])).toBeUndefined()
        expect(camera.setInteractions).not.toHaveBeenCalled()
        expect(popmotion.animate).not.toHaveBeenCalled()
    })

    test('a removal before the recorder starts rejects record() without its action, also when the start event comes later', async() => {
        const {plugin, viewer} = removable()
        const rec = plugin._recorder
        rec.start = () => undefined // a recorder that starts later (e.g. one of a subclass)
        rec.dispose = () => undefined // and does not end the start when it is disposed
        const action = vi.fn()
        const recording = plugin.record(action)
        await new Promise(r => setTimeout(r, 5))
        plugin.onRemove(viewer)
        await expect(Promise.race([recording, new Promise((_, r) => setTimeout(() => r(new Error('hung')), 100))])).rejects.toBeUndefined()
        plugin.dispatchEvent({type: 'start'})
        expect(action).not.toHaveBeenCalled()
        expect(plugin._removalWaits.size).toBe(0)
    })

    test('a stop that a removal ends does not act on the recording of an add again, and maxFrameCount is restored at the removal', async() => {
        const {plugin, progressive, viewer} = removable()
        viewer.doOnce = async() => new Promise(() => undefined) // the stop waits for a frame that never comes
        const recording = plugin.record(async() => undefined)
        await new Promise(r => setTimeout(r, 5))
        expect(progressive.maxFrameCount).toBe(16)
        plugin.onRemove(viewer)
        expect(progressive.maxFrameCount).toBe(32) // before a recording of the next add reads it
        // added again in the same task, and a new recording starts
        plugin._viewer = viewer
        viewer.doOnce = async() => undefined
        const next = fakeRecorder(plugin)
        plugin._recorder = next
        expect(plugin.startRecording()).toBe(true)
        expect(await Promise.race([recording, new Promise(r => setTimeout(() => r('hung'), 100))])).toBeUndefined()
        expect(next.isRecording()).toBe(true) // the stop of the old recording did not stop it
        expect(plugin.recordingSettings).toBeDefined()
        expect(progressive.maxFrameCount).toBe(32)
    })

    // every wait of a recording that depends on frames, animations or recorder events ends at a removal (or a viewer
    // dispose): a frame, an animation or a recorder event that waits here never comes
    const never = async() => new Promise<any>(() => undefined)
    function views(record?: () => Promise<any>) {
        const {plugin: recorder} = setup()
        if (record) recorder.record = record
        const plugin = new CameraViewPlugin() as any
        const viewer = viewsViewer({getPlugin: (t: string) => t === 'CanvasRecorder' ? recorder : undefined})
        plugin._viewer = viewer
        plugin._cameraViews = [{}]
        plugin.resetToFirstView = async() => undefined
        return {plugin, remove: () => plugin.onRemove(viewer)}
    }
    const waits: [string, () => {run: () => Promise<any>, remove: () => void}][] = [
        ['record(): the start event', () => {
            const {plugin, viewer} = removable()
            plugin._recorder.start = () => undefined
            plugin._recorder.dispose = () => undefined
            return {run: () => plugin.record(vi.fn()), remove: () => plugin.onRemove(viewer)}
        }],
        ['record(): the action', () => {
            const {plugin, viewer} = removable()
            return {run: () => plugin.record(never), remove: () => plugin.onRemove(viewer)}
        }],
        ['stop: the next frame', () => {
            const {plugin, viewer} = removable()
            viewer.doOnce = never
            return {run: () => plugin.record(async() => undefined), remove: () => plugin.onRemove(viewer)}
        }],
        ['stop: the last pose converges', () => {
            const {plugin, progressive, viewer} = removable()
            progressive.isConverged = () => false
            let first = true
            viewer.doOnce = async() => first ? (first = false, undefined) : never()
            return {run: () => plugin.record(async() => undefined), remove: () => plugin.onRemove(viewer)}
        }],
        ['stop: the end padding (waitRecordingTime)', () => {
            const {plugin, progressive, viewer} = removable()
            Object.assign(progressive, {postFrameConvergedRecordingDelta: () => 1 / 30})
            plugin.endPaddingMs = 500
            return {run: () => plugin.record(async() => undefined), remove: () => plugin.onRemove(viewer)}
        }],
        ['stop: the recorder stop callback', () => {
            const {plugin, viewer} = removable()
            plugin._recorder.stop = () => undefined // a recorder that does not call back
            return {run: () => plugin.record(async() => undefined), remove: () => plugin.onRemove(viewer)}
        }],
        ['recordCamera360: the camera interactions', () => {
            const {plugin, viewer} = removable({PopmotionPlugin: {animate: vi.fn()}})
            viewer.scene.mainCamera.interactionsEnabled = false
            viewer.doOnce = never
            return {run: () => plugin.recordCamera360(1), remove: () => plugin.onRemove(viewer)}
        }],
        ['recordCamera360: the turn', () => {
            const {plugin, viewer} = removable({PopmotionPlugin: {animate: () => ({promise: never(), stop: () => undefined})}})
            return {run: () => plugin.recordCamera360(1), remove: () => plugin.onRemove(viewer)}
        }],
        ['recordAllViews: the reset to the first view', () => {
            const {plugin, remove} = views()
            plugin.resetToFirstView = never
            return {run: () => plugin.recordAllViews(undefined, false), remove}
        }],
        ['recordAllViews: the view loop that ran', () => {
            const {plugin, remove} = views()
            plugin._animationLooping = true
            return {run: () => plugin.recordAllViews(undefined, false), remove}
        }],
        ['recordAllViews: the recording', () => {
            const {plugin, remove} = views(never)
            return {run: () => plugin.recordAllViews(undefined, false), remove}
        }],
    ]
    test.each(waits)('a removal during the wait for %s settles the recording', async(_wait, make) => {
        const {run, remove} = make()
        const settled = run().then(() => 'settled', () => 'settled')
        await new Promise(r => setTimeout(r, 5))
        remove()
        expect(await Promise.race([settled, new Promise(r => setTimeout(() => r('hung'), 100))])).toBe('settled')
    })

    test('onRemove drops the disposed recorders, so an add makes new ones', () => {
        const {plugin} = setup()
        const dispose = vi.fn()
        plugin._recorders = {['ffmpeg.js']: {dispose}}
        plugin._recorder = plugin._recorders['ffmpeg.js']
        const listeners = {removeEventListener: () => undefined}
        plugin._viewer = {...listeners, renderManager: listeners, scene: listeners, console}
        plugin.onRemove(plugin._viewer)
        expect(dispose).toHaveBeenCalled()
        expect(plugin.recorder).toBeUndefined()
        expect(plugin._recorders).toEqual({})
    })
})

describe('recorder failure', () => {
    test('a recorder error hides the indicator and ends the dirty state of a real-time recording', () => {
        const {plugin} = setup()
        plugin._active = {convergeMode: false, videoFrameRate: 30} // a real-time recording
        plugin._viewer.canvas = {}
        plugin._recordIndicator = {style: {visibility: 'hidden'}}
        const rec = plugin._getRecorder('image')
        rec._console = {error: () => undefined, warn: () => undefined}
        rec.setState('recording')
        expect(plugin.dirty).toBe(true)
        expect(plugin._recordIndicator.style.visibility).toBe('visible')
        rec.setState('error', {error: new Error('the encoder failed')})
        expect(plugin.dirty).toBe(false)
        expect(plugin._recordIndicator.style.visibility).toBe('hidden')
    })

    function toasting() {
        const {plugin} = setup()
        const toast = vi.fn()
        plugin._viewer.canvas = {}
        plugin._viewer.container = {}
        plugin._viewer.dialog = {toast}
        const rec = plugin._getRecorder('image')
        rec._console = {error: () => undefined, warn: () => undefined}
        return {plugin, rec, toast}
    }

    test('a failed recording shows why in a toast', () => {
        const {plugin, rec, toast} = toasting()
        rec.options.frameSink = new DirectoryFrameSink() // no showDirectoryPicker here, as in Safari
        rec.start()
        expect(rec.state).toBe('error')
        expect(toast).toHaveBeenCalledTimes(1)
        expect(toast.mock.calls[0][0]).toContain('can\'t save to a folder')
        expect(toast.mock.calls[0][1]).toMatchObject({kind: 'error', container: plugin._viewer.container, source: 'CanvasRecorder'})
        expect(toast.mock.calls[0][1].error).toBeInstanceOf(Error)
    })

    test('the plugin\'s error event carries the error', () => {
        const {plugin, rec} = toasting()
        const errors: unknown[] = []
        plugin.addEventListener('error', (e: any) => errors.push(e.error))
        const error = new Error('upload failed')
        rec.setState('error', {error})
        expect(errors).toEqual([error])
    })

    test('the error of a MediaRecorder event shows its message', () => {
        const {rec, toast} = toasting()
        const error = new Error('the encoder failed')
        rec.setState('error', {error: {error}}) // an ErrorEvent holds the error
        expect(toast.mock.calls[0][0]).toBe('Canvas Recorder: the encoder failed')
        // the error of the toast is the one inside the event, for an app that wraps toast
        expect(toast.mock.calls[0][1].error).toBe(error)
    })

    test('no toast: a cancelled folder picker, a recorder let go, or toastErrors off', () => {
        const {plugin, rec, toast} = toasting()
        rec.setState('error', {error: new DOMException('The user aborted a request.', 'AbortError')})
        plugin.toastErrors = false
        rec.setState('error', {error: new Error('upload failed')})
        plugin.toastErrors = true
        rec.setState('starting')
        plugin._releaseRecorder(rec) // a removal: the dispose ends the start with an error
        expect(rec.state).toBe('error')
        expect(toast).not.toHaveBeenCalled()
    })
})

describe('record indicator', () => {
    test('a removal takes the indicator out of the page, so an add again has one indicator', () => {
        const parent = {
            children: [] as any[],
            appendChild(c: any) {
                this.children.push(c)
            },
        }
        vi.stubGlobal('document', {createElement: () => ({style: {}, remove(this: any) {
            parent.children.splice(parent.children.indexOf(this), 1)
        }})})
        try {
            const plugin = new CanvasRecorderPlugin() as any
            plugin.refreshRecorderOptions = () => undefined // no recorder (an MP4 recorder starts a worker)
            const listeners = {addEventListener: () => undefined, removeEventListener: () => undefined}
            const viewer = {...listeners, renderManager: listeners, scene: listeners, canvas: {parentElement: parent}, console}
            plugin.onAdded(viewer)
            const rec = plugin._getRecorder('image')
            plugin.onRemove(viewer)
            expect(parent.children).toHaveLength(0)
            // a recorder event after the removal (a recording that the dispose stops) finds no indicator
            expect(() => rec.setState('stopped')).not.toThrow()
            plugin.onAdded(viewer)
            expect(parent.children).toHaveLength(1)
        } finally {
            vi.unstubAllGlobals()
        }
    })

    // a plugin with a real-time recording on an image recorder, removed and added again; the old recorder sends its
    // events after its dispose (e.g. the native stop of a MediaRecorder, or the last writes of an image sequence)
    function addedAgain() {
        vi.stubGlobal('document', {createElement: () => ({style: {}, remove: () => undefined})})
        const plugin = new CanvasRecorderPlugin() as any
        plugin.refreshRecorderOptions = () => undefined // the recorders are set by the tests
        plugin.endPaddingMs = 0
        plugin.convergeMode = false
        const listeners = {addEventListener: () => undefined, removeEventListener: () => undefined}
        const viewer = {...listeners, renderManager: listeners, scene: listeners, canvas: {parentElement: null}, console,
            enabled: true, renderEnabled: true, getPlugin: () => undefined, nextFrame: async() => true, setDirty: () => undefined}
        plugin.onAdded(viewer)
        const old = plugin._getRecorder('image')
        old.dispose = () => undefined // its stopped event comes later
        plugin._recorder = old
        plugin._active = {convergeMode: false, videoFrameRate: 30}
        old.setState('recording')
        const dirtyBefore = plugin.dirty
        plugin.onRemove(viewer)
        plugin.onAdded(viewer)
        return {plugin, old, dirtyBefore}
    }

    test('a removal ends the state of the recording, also when the stopped event of its recorder comes later', () => {
        try {
            const {plugin, dirtyBefore} = addedAgain()
            expect(dirtyBefore).toBe(true)
            expect(plugin.dirty).toBe(false) // the viewer does not render every frame for a recording that ended
            expect(plugin.recordingSettings).toBeUndefined()
        } finally {
            vi.unstubAllGlobals()
        }
    })

    test.each(['starting', 'recording', 'paused', 'stopped', 'error', 'encode-progress'])(
        'the %s event of a recorder that a removal disposed does not reach the recording after an add again', (type) => {
            try {
                const {plugin, old} = addedAgain()
                // the new recording
                plugin._active = {convergeMode: false, videoFrameRate: 30}
                plugin.dirty = true
                plugin._showIndicator(true)
                const dispatch = vi.spyOn(plugin, 'dispatchEvent')
                old.dispatchEvent({type, progress: 1, frame: 1, totalFrames: 1})
                expect(dispatch).not.toHaveBeenCalled()
                expect(plugin.recordingSettings).toEqual({convergeMode: false, videoFrameRate: 30})
                expect(plugin.dirty).toBe(true)
                expect(plugin._recordIndicator.style.visibility).toBe('visible')
            } finally {
                vi.unstubAllGlobals()
            }
        })

    test('a queued stop of a recorder that a removal disposed does not stop the start of record() after an add again', async() => {
        try {
            const {plugin, old} = addedAgain()
            const rec = fakeRecorder(plugin)
            const start = rec.start
            rec.start = () => queueMicrotask(() => {
                old.setState('stopped') // the native stop of the old recorder comes during the start of the new one
                start()
            })
            plugin._recorder = rec
            const action = vi.fn(async() => undefined)
            const recording = plugin.record(action)
            expect(await Promise.race([recording, new Promise(r => setTimeout(() => r('hung'), 100))])).toBeInstanceOf(Blob)
            expect(action).toHaveBeenCalled()
        } finally {
            vi.unstubAllGlobals()
        }
    })

    test('a removal drops the deferred capture and the frame state, so the recording after an add again captures its first converged frame', async() => {
        vi.stubGlobal('document', {createElement: () => ({style: {}, remove: () => undefined})})
        try {
            const plugin = new CanvasRecorderPlugin() as any
            plugin.refreshRecorderOptions = () => undefined // the recorders are set below
            const progressive = {maxFrameCount: 32, isConverged: () => true}
            const listeners = {addEventListener: () => undefined, removeEventListener: () => undefined}
            const viewer = {...listeners, renderManager: listeners, scene: listeners, canvas: {parentElement: null}, console,
                enabled: true, renderEnabled: true, getPlugin: (t: string) => t === 'ProgressivePlugin' ? progressive : undefined, setDirty: () => undefined}
            const recorder = (requestFrame: () => void) => ({isRecording: () => true, requestFrame, dispose: () => undefined})
            plugin.onAdded(viewer)
            const oldFrames = vi.fn()
            plugin._recorder = recorder(oldFrames)
            plugin._postRender() // a converged render: its capture waits for a timeout, and the frame counts as captured
            plugin._uncapturedRender = true
            plugin._nextFrameTime = 1
            plugin._optionsPending = true
            plugin._stopping = Promise.resolve()
            plugin.onRemove(viewer)
            expect({
                pendingCapture: plugin._pendingCapture, pendingFrames: plugin._pendingFrames, capturedInFrame: plugin._capturedInFrame,
                uncapturedRender: plugin._uncapturedRender, rendered: plugin._rendered, nextFrameTime: plugin._nextFrameTime,
                optionsPending: plugin._optionsPending, stopping: plugin._stopping, active: plugin._active, dirty: plugin.dirty,
            }).toEqual({
                pendingCapture: undefined, pendingFrames: 0, capturedInFrame: false, uncapturedRender: false, rendered: false,
                nextFrameTime: 0, optionsPending: false, stopping: undefined, active: undefined, dirty: false,
            })
            plugin.onAdded(viewer)
            const frames = vi.fn()
            plugin._recorder = recorder(frames)
            await new Promise(r => setTimeout(r, 5)) // the timeout of the deferred capture passes
            expect(frames).not.toHaveBeenCalled()
            expect(oldFrames).not.toHaveBeenCalled()
            plugin._postRender() // the first converged render of the new recording
            await new Promise(r => setTimeout(r, 5))
            expect(frames).toHaveBeenCalledTimes(1)
        } finally {
            vi.unstubAllGlobals()
        }
    })
})

describe('converge mode hold', () => {
    test('each still loop of a converged scene adds one frame, as the animations step one frame per loop', () => {
        const {plugin, progressive} = setup() // converge mode, the scene is converged
        let shown = 0 // the frame that the canvas shows
        const captured: number[] = []
        plugin._recorder.requestFrame = () => captured.push(shown)
        plugin._recorder.start()
        plugin._viewer.renderManager = {composer: {renderToScreen: true}}
        const loop = (render: boolean) => {
            if (render) {
                plugin._preRender()
                shown++
                plugin._postRender()
            }
            plugin._postFrame()
            plugin._pendingCapture?.() // the timeout of the capture, after the listeners of the frame
        }
        loop(true) // a converged render
        loop(false) // a still loop: the hold
        loop(false)
        expect(captured).toEqual([1, 1, 1])
        progressive.isConverged = () => false
        loop(true) // a render that is not converged: no frame
        expect(captured).toEqual([1, 1, 1])
    })
})

describe('a recorder that still records a frame', () => {
    test('no frame is requested until it is ready, for a converged render or a still loop', () => {
        const {plugin} = setup() // converge mode, the scene is converged
        const requestFrame = vi.fn()
        let busy = true
        Object.assign(plugin._recorder, {requestFrame, isBusy: () => busy})
        plugin._recorder.start()
        plugin._viewer.renderManager = {composer: {renderToScreen: true}}
        plugin._preRender()
        plugin._postRender() // a converged render while busy: no capture
        plugin._postFrame()
        plugin._postFrame() // still loops while busy: no hold
        expect(plugin._pendingCapture).toBeUndefined()
        expect(requestFrame).not.toHaveBeenCalled()
        busy = false
        plugin._postFrame() // ready: the still scene (the converged pose) is captured
        plugin._pendingCapture?.()
        expect(requestFrame).toHaveBeenCalledTimes(1)
    })

    test('a still-loop capture waits for the other listeners of the frame, so the animations still step', () => {
        const {plugin} = setup() // converge mode, the scene is converged
        let busy = false
        Object.assign(plugin._recorder, {requestFrame: () => busy = true, isBusy: () => busy}) // a browser recorder
        plugin._recorder.start()
        plugin._postFrame() // a still loop
        expect(plugin.canRecordFrame()).toBe(true) // e.g. GLTFAnimationPlugin, a later postFrame listener: it steps
        plugin._pendingCapture?.() // the timeout, after the frame
        expect(busy).toBe(true)
        expect(plugin.canRecordFrame()).toBe(false) // the next frame waits for the recorder
    })
})

describe('recording time', () => {
    test('a converge-mode wait lasts its frames of the video, counted per frame (also several in one loop)', async() => {
        const {plugin, progressive} = setup()
        const viewer = Object.assign(new EventDispatcher(), plugin._viewer)
        plugin._viewer = viewer
        let delta = 1 / 30
        Object.assign(progressive, {postFrameConvergedRecordingDelta: () => delta})
        plugin._recorder.start()
        let done = false
        const wait = plugin.waitRecordingTime(200).then(() => done = true) // 6 frames at 30 fps
        const frame = () => viewer.dispatchEvent({type: 'postFrame'})
        frame()
        frame()
        delta = 0 // a render that is not converged: no step
        frame()
        delta = 1 / 30
        frame()
        frame()
        frame()
        await Promise.resolve()
        expect(done).toBe(false) // 5 steps
        frame()
        await wait
        expect(done).toBe(true)
    })

    test('a wait counts the still frames of a browser recorder, whose capture comes after the listeners', async() => {
        const {plugin, progressive} = setup()
        const viewer = Object.assign(new EventDispatcher(), plugin._viewer)
        plugin._viewer = viewer
        let busy = false
        Object.assign(plugin._recorder, {requestFrame: () => busy = true, isBusy: () => busy}) // a browser recorder
        Object.assign(progressive, {postFrameConvergedRecordingDelta: () => plugin.canRecordFrame() ? 1 / 30 : 0})
        viewer.addEventListener('postFrame', plugin._postFrame) // the recorder listens before the wait
        plugin._recorder.start()
        let done = false
        const wait = plugin.waitRecordingTime(100).then(() => done = true) // 3 frames at 30 fps
        const stillFrame = () => {
            viewer.dispatchEvent({type: 'postFrame'})
            plugin._pendingCapture?.() // the capture, at its timeout
            busy = false // the browser recorder ends the frame before the next one
        }
        stillFrame()
        stillFrame()
        await Promise.resolve()
        expect(done).toBe(false)
        stillFrame()
        await wait
        expect(done).toBe(true)
    })

    test('a slow frame sink does not count as a scene that does not converge', async() => {
        const {plugin, progressive} = setup()
        const viewer = Object.assign(new EventDispatcher(), plugin._viewer)
        plugin._viewer = viewer
        progressive.maxFrameCount = 4
        let writing = true // an upload of the frame before
        Object.assign(plugin._recorder, {isBusy: () => writing, isWriting: () => writing})
        Object.assign(progressive, {postFrameConvergedRecordingDelta: () => plugin.canRecordFrame() ? 1 / 30 : 0})
        plugin._recorder.start()
        let done = false
        const wait = plugin.waitRecordingTime(100).then(() => done = true) // 3 frames at 30 fps
        for (let i = 0; i < 12; i++) viewer.dispatchEvent({type: 'postFrame'}) // more than maxFrameCount + 2 while it writes
        writing = false
        for (let i = 0; i < 3; i++) viewer.dispatchEvent({type: 'postFrame'}) // the 3 steps
        await new Promise(r => setTimeout(r, 5))
        expect(done).toBe(true) // ended by its steps: no wait on the wall clock (100 ms)
        await wait
    })

    test('a scene that does not converge waits the rest of the time on the wall clock', async() => {
        const {plugin, progressive} = setup()
        const viewer = Object.assign(new EventDispatcher(), plugin._viewer)
        plugin._viewer = viewer
        progressive.maxFrameCount = 4
        Object.assign(progressive, {postFrameConvergedRecordingDelta: () => 0}) // e.g. a plugin that stays dirty
        plugin._recorder.start()
        let done = false
        const wait = plugin.waitRecordingTime(100).then(() => done = true) // 3 frames at 30 fps
        for (let i = 0; i < 6; i++) viewer.dispatchEvent({type: 'postFrame'}) // maxFrameCount + 2 frames without a step
        await Promise.resolve()
        expect(done).toBe(false)
        viewer.dispatchEvent({type: 'postFrame'}) // one more: it does not converge, the rest (100 ms) on the wall clock
        const result = await Promise.race([wait, new Promise(r => setTimeout(() => r('hung'), 1000))])
        expect(result).not.toBe('hung')
        expect(done).toBe(true)
    })

    test('a browser recorder that records a frame does not count as a scene that does not converge', async() => {
        const {plugin, progressive} = setup()
        const viewer = Object.assign(new EventDispatcher(), plugin._viewer)
        plugin._viewer = viewer
        progressive.maxFrameCount = 1 // the wall-clock fallback after 3 frames without a step
        let busy = false
        Object.assign(plugin._recorder, {isBusy: () => busy}) // a browser recorder
        Object.assign(progressive, {postFrameConvergedRecordingDelta: () => plugin.canRecordFrame() ? 1 / 30 : 0})
        let time = 1000
        const now = vi.spyOn(performance, 'now').mockImplementation(() => time)
        try {
            plugin._recorder.start()
            const wait = plugin.waitRecordingTime(100) // 3 frames at 30 fps
            const frame = () => viewer.dispatchEvent({type: 'postFrame'})
            frame() // a step
            busy = true // the frame records for a frame time of the video (33 ms), which fast loops pass in 5 frames
            for (let i = 0; i < 5; i++) {
                time += 7
                frame()
            }
            expect(plugin._removalWaits.size).toBe(1) // the wait still counts the frames
            busy = false
            frame() // a step
            // a recorder that stays busy for longer than two frame times of the video counts
            busy = true
            frame()
            time += 100
            for (let i = 0; i < 4; i++) frame()
            expect(plugin._removalWaits.size).toBe(0)
            plugin._recorder.stop(() => undefined) // the rest of the time on the wall clock ends with the recording
            await wait
        } finally {
            now.mockRestore()
        }
    })

    test('the pause between camera views waits for recording time while a recording runs', async() => {
        const views = new CameraViewPlugin() as any
        const waitRecordingTime = vi.fn(async() => {
            views.viewLooping = false // one view, then the loop ends
        })
        views._viewer = {getPlugin: (t: string) => t === 'CanvasRecorder' ? {isRecording: () => true, waitRecordingTime} : undefined}
        views._cameraViews = [{}]
        views.animateToView = async() => undefined
        views.viewPauseTime = 200
        views.viewLooping = true
        await views._animationLoop()
        expect(waitRecordingTime).toHaveBeenCalledWith(202)
    })
})

describe('converge mode stop', () => {
    // each postFrame renders one progressive frame; the converged frame is captured (in _postRender)
    function converging(maxFrameCount: number) {
        const {plugin, progressive} = setup()
        let frameCount = 0
        progressive.maxFrameCount = maxFrameCount
        progressive.isConverged = (postRender = false) => frameCount >= maxFrameCount - 1 + (postRender ? 1 : 0)
        const captured: number[] = []
        const rec = plugin._recorder
        rec.requestFrame = () => rec.isRecording() && captured.push(frameCount)
        plugin._viewer.doOnce = async() => {
            if (progressive.isConverged(true)) return // converged: nothing renders
            frameCount++
            plugin._postRender()
        }
        rec.start()
        return {plugin, captured}
    }

    test('the stop waits for the last pose to converge (16 samples in record())', async() => {
        const {plugin, captured} = converging(16)
        await plugin.stopRecording()
        expect(captured).toEqual([16])
    })

    test('the converged frame is captured before the recorder stops, also without end padding', async() => {
        const {plugin, captured} = converging(4)
        await plugin.stopRecording()
        expect(captured).toEqual([4])
    })

    test('the last frame of the end padding is captured before the recorder stops', async() => {
        const {plugin, progressive} = setup()
        const viewer = Object.assign(new EventDispatcher(), plugin._viewer)
        plugin._viewer = viewer
        Object.assign(progressive, {postFrameConvergedRecordingDelta: () => 1 / 30})
        viewer.addEventListener('postFrame', plugin._postFrame) // the recorder listens before the wait
        const rec = plugin._recorder
        let captured = 0
        rec.requestFrame = () => rec.isRecording() && captured++
        plugin.endPaddingMs = 34 // one frame at 30 fps
        rec.start()
        const stop = plugin.stopRecording()
        await new Promise(r => setTimeout(r, 5))
        viewer.dispatchEvent({type: 'postFrame'}) // a still loop: its capture waits for a timeout, the padding ends
        await stop
        expect(captured).toBe(1)
    })

    test('the last pose waits for the browser recorder for a frame time of the video, also when the loops are fast', async() => {
        const {plugin, captured} = converging(4)
        const rec = plugin._recorder
        let busy = true // the browser recorder records the frame of the pose before, for a frame time (33 ms at 30 fps)
        setTimeout(() => busy = false, 30)
        rec.isBusy = () => busy
        const doOnce = plugin._viewer.doOnce
        plugin._viewer.doOnce = async() => {
            await doOnce()
            await new Promise(r => setTimeout(r, 1)) // a fast loop (a high refresh rate): 6 loops end before the recorder
            plugin._postFrame()
            plugin._pendingCapture?.()
        }
        await plugin.stopRecording()
        expect(captured).toEqual([4])
    })

    test('the last pose waits for a slow frame sink, longer than the wait for a browser recorder', async() => {
        const {plugin, captured} = converging(4)
        const rec = plugin._recorder
        // the sink still writes the frame of the pose before (an upload) for 300 ms: far past maxFrameCount + 2 loops
        // and two frame times of the video (67 ms at 30 fps)
        const writesUntil = performance.now() + 300
        const writing = () => performance.now() < writesUntil
        Object.assign(rec, {isBusy: writing, isWriting: writing})
        plugin.endPaddingMs = 0
        const doOnce = plugin._viewer.doOnce
        plugin._viewer.doOnce = async() => {
            await doOnce()
            await new Promise(r => setTimeout(r, 5))
            plugin._postFrame()
            plugin._pendingCapture?.()
        }
        await plugin.stopRecording()
        expect(captured).toEqual([4]) // the final pose, once the sink is done
    })

    test('a last pose that converges while the browser recorder still records a frame is captured once it is ready', async() => {
        const {plugin, captured} = converging(4)
        const rec = plugin._recorder
        let busy = true // the browser recorder records the frame of the pose before
        let loops = 0
        rec.isBusy = () => busy
        const doOnce = plugin._viewer.doOnce
        plugin._viewer.doOnce = async() => {
            await doOnce() // renders until the pose converges (the converged render comes while busy)
            if (++loops > 5) busy = false // the recorder ends its frame
            plugin._postFrame() // the loop ends: a still loop captures when the recorder is ready
            plugin._pendingCapture?.()
        }
        await plugin.stopRecording()
        expect(captured).toEqual([4]) // the final pose, once
    })
})

describe('real-time recording (not converge mode)', () => {
    test('the frames follow the frame rate, not the render rate', () => {
        const {plugin} = setup()
        const rec = plugin._recorder
        rec.setOptions = () => undefined
        plugin._getRecorder = () => rec // keep the fake recorder when the options change
        plugin.convergeMode = false
        plugin.videoFrameRate = 30 // a frame every 33.3 ms
        const requestFrame = vi.fn()
        rec.requestFrame = requestFrame
        plugin.startRecording()
        let time = 1000
        const now = vi.spyOn(performance, 'now').mockImplementation(() => time)
        try {
            const render = (t: number) => {
                time = 1000 + t
                plugin._postRender()
                return requestFrame.mock.calls.length
            }
            expect(render(0)).toBe(1) // the first frame
            expect(render(16)).toBe(1) // a render at 60 Hz: no frame yet
            expect(render(34)).toBe(2)
            expect(render(134)).toBe(5) // a late render: the frames at 66.7, 100 and 133.3 ms
        } finally {
            now.mockRestore()
        }
    })
})

describe('converge mode with several frames in one loop', () => {
    test('each converged frame is captured before the next render', async() => {
        const {plugin} = setup()
        let shown = 0 // the frame that the canvas shows
        const captured: number[] = []
        plugin._recorder.requestFrame = () => captured.push(shown)
        plugin._recorder.start()
        plugin._viewer.renderManager = {composer: {renderToScreen: true}}
        for (const frame of [1, 2]) { // two frames in one animation loop (maxFramePerLoop 2), each with its postFrame
            plugin._preRender()
            shown = frame
            plugin._postRender()
            plugin._postFrame()
        }
        await new Promise(r => setTimeout(r, 10))
        expect(captured).toEqual([1, 2])
    })

    test('several converged renders in one frame (rendersPerFrame 2) capture one frame, as the animations step once', async() => {
        const {plugin} = setup() // converge mode, the scene is converged (e.g. ProgressivePlugin(1))
        let shown = 0 // the frame that the canvas shows
        const captured: number[] = []
        plugin._recorder.requestFrame = () => captured.push(shown)
        plugin._recorder.start()
        plugin._viewer.renderManager = {composer: {renderToScreen: true}}
        for (const step of [1, 2]) { // two animation steps
            for (const render of [0, 1]) { // the renders of the frame, before its postFrame
                plugin._preRender()
                shown = step * 10 + render
                plugin._postRender()
            }
            plugin._postFrame()
        }
        await new Promise(r => setTimeout(r, 10))
        expect(captured).toEqual([11, 21]) // the last render of each frame (the same pose)
    })

    test('a browser recorder: the capture of a frame with several renders still lets the animations step in it', () => {
        const {plugin} = setup() // converge mode, the scene is converged (e.g. ProgressivePlugin(1))
        let busy = false
        let pose = 0 // the pose of the animations
        let shown = -1 // the pose that the canvas shows
        const captured: number[] = []
        Object.assign(plugin._recorder, {requestFrame: () => {
            captured.push(shown)
            busy = true
        }, isBusy: () => busy}) // a browser recorder
        plugin._recorder.start()
        plugin._viewer.renderManager = {composer: {renderToScreen: true}}
        for (let loop = 0; loop < 3; loop++) {
            if (shown !== pose) for (let j = 0; j < 2; j++) { // the pose changed: two renders (rendersPerFrame 2)
                plugin._preRender()
                shown = pose
                plugin._postRender()
            }
            if (plugin.canRecordFrame()) pose++ // the animations step in postFrame (postFrameConvergedRecordingDelta)
            plugin._postFrame()
            plugin._pendingCapture?.() // the timeout of the capture, after the frame
            busy = false // the browser recorder ends the frame before the next loop
        }
        expect(captured).toEqual([0, 1, 2]) // each pose once
    })
})

describe('CameraViewPlugin.recordAllViews download', () => {
    test('the file name has the extension of the recorded format', async() => {
        const {plugin: recorder} = setup()
        recorder.record = async() => new Blob([], {type: 'video/webm;codecs=vp9'})
        const views = new CameraViewPlugin() as any
        let promptDefault = ''
        const exportFile = vi.fn()
        views._viewer = viewsViewer({
            getPlugin: (t: string) => t === 'CanvasRecorder' ? recorder : t === 'FileTransferPlugin' ? {exportFile} : undefined,
            dialog: {prompt: async(_m: string, def: string) => (promptDefault = def, '')},
        })
        views._cameraViews = [{}]
        views.resetToFirstView = async() => undefined
        await views.recordAllViews(undefined, true)
        expect(promptDefault).toBe('recording.webm')
        expect(exportFile).toHaveBeenCalledWith(expect.any(Blob), 'recording.webm')
    })

    test('a cancelled save prompt exports nothing', async() => {
        const {plugin: recorder} = setup()
        recorder.record = async() => new Blob([], {type: 'video/mp4'})
        const views = new CameraViewPlugin() as any
        const exportFile = vi.fn()
        views._viewer = viewsViewer({
            getPlugin: (t: string) => t === 'CanvasRecorder' ? recorder : t === 'FileTransferPlugin' ? {exportFile} : undefined,
            dialog: {prompt: async() => null},
        })
        views._cameraViews = [{}]
        views.resetToFirstView = async() => undefined
        await views.recordAllViews(undefined, true)
        expect(exportFile).not.toHaveBeenCalled()
    })
})

describe('FFMPEGRecorder image type', () => {
    test('a change of ffmpegOptions.imageType during a recording applies to the next one', async() => {
        const messages: string[] = []
        vi.stubGlobal('Worker', class {
            onmessage: any = null
            postMessage(m: any) {
                messages.push(m.type === 'image' ? m.file.name : m.arguments[m.arguments.indexOf('-i') + 1])
            }
        })
        try {
            const canvas = {width: 4, height: 4, toBlob: (cb: (b: Blob) => void) => cb(new Blob([]))} as any
            const rec = new FFMPEGRecorder(canvas, {mimeType: 'video/mp4'}) as any
            vi.spyOn(console, 'log').mockImplementation(() => undefined)
            vi.spyOn(console, 'time').mockImplementation(() => undefined)
            rec.start()
            rec.requestFrame()
            rec.ffmpegOptions.imageType = 'png' // in the advanced options, while it records
            rec.requestFrame()
            rec.stop(() => undefined)
            await new Promise(r => setTimeout(r, 0))
            expect(messages).toEqual(['img000000.jpeg', 'img000001.jpeg', 'img%06d.jpeg'])
        } finally {
            vi.unstubAllGlobals()
            vi.restoreAllMocks()
        }
    })
})

describe('FFMPEGRecorder worker failure', () => {
    test('a worker that fails while recording ends the recording; a later start ends in the error state', () => {
        vi.stubGlobal('Worker', class {
            onmessage: any = null
            onerror: any = null
            postMessage() {
                return undefined
            }
        })
        try {
            const canvas = {width: 4, height: 4, toBlob: (cb: (b: Blob) => void) => cb(new Blob([]))} as any
            const rec = new FFMPEGRecorder(canvas, {mimeType: 'video/mp4'}) as any
            vi.spyOn(console, 'error').mockImplementation(() => undefined)
            rec.start()
            rec.worker.onerror({message: 'failed to load the wasm'})
            expect(rec.state).toBe('error') // the plugin's stop then settles without a recording
            rec.start()
            expect(rec.state).toBe('error')
        } finally {
            vi.unstubAllGlobals()
            vi.restoreAllMocks()
        }
    })
})

describe('FFMPEGRecorder dispose', () => {
    test('ends the worker; an encode that runs settles its stop without a recording', async() => {
        const terminate = vi.fn()
        vi.stubGlobal('Worker', class {
            onmessage: any = null
            postMessage() {
                return undefined
            }
            terminate = terminate
        })
        try {
            const canvas = {width: 4, height: 4, toBlob: (cb: (b: Blob) => void) => cb(new Blob([]))} as any
            const rec = new FFMPEGRecorder(canvas, {mimeType: 'video/mp4'}) as any
            vi.spyOn(console, 'log').mockImplementation(() => undefined)
            vi.spyOn(console, 'error').mockImplementation(() => undefined)
            vi.spyOn(console, 'time').mockImplementation(() => undefined)
            rec.start()
            rec.requestFrame()
            const done = new Promise(resolve => rec.stop(resolve))
            rec.dispose() // while the stop waits for the encode
            expect(await done).toBeUndefined()
            expect(terminate).toHaveBeenCalledTimes(1)
        } finally {
            vi.unstubAllGlobals()
            vi.restoreAllMocks()
        }
    })
})

describe('CanvasMediaRecorder', () => {
    function fakeMediaRecorder() {
        return class {
            // eslint-disable-next-line @typescript-eslint/naming-convention
            static isTypeSupported = () => true
            onstart: any
            onstop: any
            onerror: any
            ondataavailable: any
            onresume: any
            start() {
                this.onstart?.(new Event('start'))
            }
            stop() {
                this.onstop?.(new Event('stop')) // no data chunk
            }
            pause() {
                return undefined
            }
            resume() {
                return undefined
            }
        }
    }

    test('a dispose before the native start ends the start in the error state and stops the native recorder', async() => {
        const mediaRecorder = class extends fakeMediaRecorder() {
            state = 'inactive'
            start() {
                this.state = 'recording'
                setTimeout(() => this.onstart?.(new Event('start')), 1) // the start event comes later
            }
            stop() {
                this.state = 'inactive'
                super.stop()
            }
        }
        vi.stubGlobal('window', {MediaRecorder: mediaRecorder})
        vi.stubGlobal('MediaRecorder', mediaRecorder)
        try {
            const track = {stop: vi.fn()}
            const canvas = {captureStream: () => ({getVideoTracks: () => [track]})} as any
            const rec = new CanvasMediaRecorder(canvas, {mimeType: 'auto'}) as any
            const states: string[] = []
            rec.addEventListener('recording', () => states.push('recording'))
            rec.addEventListener('error', () => states.push('error'))
            rec.start()
            const native = rec._recorder
            expect(rec.state).toBe('starting')
            rec.dispose() // e.g. the plugin is removed
            await new Promise(r => setTimeout(r, 10))
            expect(states).toEqual(['error'])
            expect(native.state).toBe('inactive')
            expect(track.stop).toHaveBeenCalled()
        } finally {
            vi.unstubAllGlobals()
        }
    })

    test('a native start that throws ends the start in the error state and stops the canvas capture', () => {
        const mediaRecorder = class extends fakeMediaRecorder() {
            start() {
                throw new DOMException('the stream cannot be recorded', 'NotSupportedError')
            }
        }
        vi.stubGlobal('window', {MediaRecorder: mediaRecorder})
        vi.stubGlobal('MediaRecorder', mediaRecorder)
        try {
            const track = {stop: vi.fn()}
            const canvas = {captureStream: () => ({getVideoTracks: () => [track]})} as any
            const rec = new CanvasMediaRecorder(canvas, {mimeType: 'auto'}) as any
            rec._console = {error: () => undefined, warn: () => undefined, log: () => undefined}
            rec.start()
            expect(rec.state).toBe('error')
            expect(track.stop).toHaveBeenCalled()
            expect(rec._recorder).toBeUndefined() // a new start makes a new recorder
        } finally {
            vi.unstubAllGlobals()
        }
    })

    test('a native error releases the failed recording before the error event, so a listener can start again at once', () => {
        const mediaRecorder = fakeMediaRecorder()
        vi.stubGlobal('window', {MediaRecorder: mediaRecorder})
        vi.stubGlobal('MediaRecorder', mediaRecorder)
        try {
            const tracks: {stop: any}[] = []
            const canvas = {captureStream: () => {
                const track = {stop: vi.fn()}
                tracks.push(track)
                return {getVideoTracks: () => [track]}
            }} as any
            const rec = new CanvasMediaRecorder(canvas, {mimeType: 'auto'}) as any
            rec._console = {error: () => undefined, warn: () => undefined, log: () => undefined}
            rec.start()
            const failed = rec._recorder
            let retried = false
            rec.addEventListener('error', () => { // e.g. an app that retries from the plugin's error event
                if (retried) return
                retried = true
                rec.start()
            })
            failed.onerror?.(new Event('error'))
            failed.onstop?.(new Event('stop')) // the browser stops the failed recorder after its error event
            expect(rec.state).toBe('recording')
            expect(rec._recorder).toBeDefined()
            expect(rec._recorder).not.toBe(failed)
            expect(tracks[0].stop).toHaveBeenCalled() // the canvas capture of the failed recording ends
            expect(tracks[1].stop).not.toHaveBeenCalled() // the capture of the new recording runs
        } finally {
            vi.unstubAllGlobals()
        }
    })

    test('step mode: the frame time of a failed recording does not end a step of the next one', async() => {
        const mediaRecorder = fakeMediaRecorder()
        vi.stubGlobal('window', {MediaRecorder: mediaRecorder})
        vi.stubGlobal('MediaRecorder', mediaRecorder)
        try {
            const canvas = {captureStream: () => ({getVideoTracks: () => [{stop: vi.fn(), requestFrame: vi.fn()}]})} as any
            const rec = new CanvasMediaRecorder(canvas, {mimeType: 'auto', frameRate: 100, stepMode: true}) as any // 10 ms per frame
            rec._console = {error: () => undefined, warn: () => undefined, log: () => undefined}
            rec.start()
            const failed = rec._recorder
            failed.resume = () => failed.onresume?.(new Event('resume'))
            rec.requestFrame() // a step: its frame time ends in 10 ms
            failed.onerror?.(new Event('error')) // the native recorder fails during the step
            rec.start() // a retry before the frame time ends
            const next = rec._recorder
            next.pause = vi.fn()
            next.resume = () => undefined // the resume event of the new step comes later
            rec.requestFrame()
            expect(rec.isBusy()).toBe(true)
            await new Promise(r => setTimeout(r, 30)) // the frame time of the failed step passes
            expect(rec.isBusy()).toBe(true) // the new step still waits for its resume
            expect(next.pause).not.toHaveBeenCalled()
        } finally {
            vi.unstubAllGlobals()
        }
    })

    test('without MediaRecorder, the start ends in the error state', () => {
        vi.stubGlobal('window', {})
        try {
            const rec = new CanvasMediaRecorder({} as any, {mimeType: 'auto'}) as any
            rec._console = {error: () => undefined, warn: () => undefined, log: () => undefined}
            rec.start()
            expect(rec.state).toBe('error')
        } finally {
            vi.unstubAllGlobals()
        }
    })

    test('step mode: frames requested during a frame time wait for it, and the stop waits for them', async() => {
        const mediaRecorder = fakeMediaRecorder()
        vi.stubGlobal('window', {MediaRecorder: mediaRecorder})
        vi.stubGlobal('MediaRecorder', mediaRecorder)
        try {
            const track = {stop: vi.fn(), requestFrame: vi.fn()}
            const canvas = {captureStream: () => ({getVideoTracks: () => [track]})} as any
            const rec = new CanvasMediaRecorder(canvas, {mimeType: 'auto', frameRate: 100, stepMode: true}) as any // 10 ms per frame
            rec.start()
            const events: string[] = []
            rec._recorder.resume = () => {
                events.push('resume')
                rec._recorder.onresume(new Event('resume'))
            }
            const stop = rec._recorder.stop.bind(rec._recorder)
            rec._recorder.stop = () => {
                events.push('stop')
                stop()
            }
            rec.requestFrame()
            rec.requestFrame()
            rec.requestFrame() // three frames in one frame time
            expect(events).toEqual(['resume'])
            await new Promise(resolve => rec.stop(resolve))
            expect(events).toEqual(['resume', 'resume', 'resume', 'stop']) // a frame time each, then the stop
            expect(track.requestFrame).toHaveBeenCalledTimes(3)
        } finally {
            vi.unstubAllGlobals()
        }
    })

    test('step mode: a dispose during a step settles the stop and drops the frames that wait', async() => {
        const mediaRecorder = fakeMediaRecorder()
        vi.stubGlobal('window', {MediaRecorder: mediaRecorder})
        vi.stubGlobal('MediaRecorder', mediaRecorder)
        try {
            const track = {stop: vi.fn(), requestFrame: vi.fn()}
            const canvas = {captureStream: () => ({getVideoTracks: () => [track]})} as any
            const rec = new CanvasMediaRecorder(canvas, {mimeType: 'auto', frameRate: 100, stepMode: true}) as any // 10 ms per frame
            rec.start()
            rec._recorder.resume = function(this: any) {
                this.onresume(new Event('resume'))
            }
            rec.requestFrame()
            rec.requestFrame() // waits for the first
            const stopped = new Promise(resolve => rec.stop(() => resolve('called back')))
            rec.dispose() // e.g. the plugin is removed
            expect(await Promise.race([stopped, new Promise(r => setTimeout(() => r('hung'), 100))])).toBe('called back')
            await new Promise(r => setTimeout(r, 30)) // the timer of the step ends without an error
            expect(track.requestFrame).toHaveBeenCalledTimes(1)
        } finally {
            vi.unstubAllGlobals()
        }
    })

    test('a stop without data still calls back, with no recording', async() => {
        const mediaRecorder = fakeMediaRecorder()
        vi.stubGlobal('window', {MediaRecorder: mediaRecorder})
        vi.stubGlobal('MediaRecorder', mediaRecorder)
        try {
            const track = {stop: vi.fn()}
            const canvas = {captureStream: () => ({getVideoTracks: () => [track]})} as any
            const rec = new CanvasMediaRecorder(canvas, {mimeType: 'auto'}) as any
            rec.start()
            expect(rec.state).toBe('recording')
            const done = await Promise.race([
                new Promise(resolve => rec.stop(() => resolve('called back'))),
                new Promise(resolve => setTimeout(() => resolve('hung'), 1000)),
            ])
            expect(done).toBe('called back')
            expect(rec.state).toBe('stopped')
            expect(track.stop).toHaveBeenCalledTimes(1) // the canvas capture ends with the recording
        } finally {
            vi.unstubAllGlobals()
        }
    })

    test('the first supported type is found without a probe of every other type', () => {
        const isTypeSupported = vi.fn((t: string) => t.startsWith('video/webm'))
        vi.stubGlobal('window', {MediaRecorder: {isTypeSupported}})
        vi.stubGlobal('MediaRecorder', {isTypeSupported})
        try {
            expect(CanvasMediaRecorder.GetSupportedMimeTypes([], ['h264'], true)).toBe('video/webm;codecs=h264')
            expect(isTypeSupported).toHaveBeenCalledTimes(1)
            isTypeSupported.mockClear()
            // the full list is the same as before
            const all = CanvasMediaRecorder.GetSupportedMimeTypes([], ['vp9', 'h264']) as string[]
            expect(all).toEqual([
                'video/webm;codecs=vp9', 'video/webm;codecs:vp9', 'video/webm;codecs=VP9', 'video/webm;codecs:VP9', 'video/webm',
                'video/webm;codecs=h264', 'video/webm;codecs:h264', 'video/webm;codecs=H264', 'video/webm;codecs:H264', 'video/webm',
            ])
            expect(isTypeSupported).toHaveBeenCalledTimes(40)
        } finally {
            vi.unstubAllGlobals()
        }
    })
})

// A disabled viewer (viewer.enabled false, also while the WebGL context is lost) sends no postFrame; with rendering paused
// or failed (renderEnabled false) postFrame comes but nothing renders. A wait for frames then never ended.
describe('a viewer that renders no frame', () => {
    const never = async() => new Promise<void>(() => undefined)
    const settles = async(p: Promise<unknown>) => Promise.race([p.then(() => 'settled', () => 'settled'), new Promise(r => setTimeout(() => r('hung'), 1000))])
    function disable(viewer: any) {
        viewer.enabled = false
        viewer.dispatchEvent({type: 'viewerDisabled'})
    }
    // setup() does not call onAdded: its viewerDisabled listener, as onAdded adds it
    function setupListening() {
        const r = setup()
        r.plugin._viewer.addEventListener('viewerDisabled', r.plugin._renderingStopped)
        return r
    }

    test('no recording starts on a disabled viewer or with rendering paused', async() => {
        for (const state of [{enabled: false}, {renderEnabled: false}]) {
            const {plugin} = setup()
            Object.assign(plugin._viewer, state)
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
            expect(plugin.startRecording()).toBe(false)
            expect(warn).toHaveBeenCalled()
            const action = vi.fn()
            await expect(plugin.record(action)).rejects.toThrow('could not start')
            expect(action).not.toHaveBeenCalled()
            warn.mockRestore()
        }
    })

    test('a stop that waits for a frame ends when the viewer is disabled, with the recording', async() => {
        const {plugin} = setup()
        plugin.endPaddingMs = 500
        plugin._viewer.doOnce = never // no frame comes
        expect(plugin.startRecording()).toBe(true)
        const stop = plugin.stopRecording()
        disable(plugin._viewer)
        await expect(stop).resolves.toBeInstanceOf(Blob)
        expect(plugin.isRecording()).toBe(false)
    })

    test('a stop after the viewer was disabled does not wait for frames or the end padding', async() => {
        const {plugin} = setupListening()
        plugin.endPaddingMs = 500
        expect(plugin.startRecording()).toBe(true)
        plugin._viewer.doOnce = never
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        disable(plugin._viewer)
        expect(warn).toHaveBeenCalledTimes(1)
        warn.mockRestore()
        const t = performance.now()
        await expect(plugin.stopRecording()).resolves.toBeInstanceOf(Blob)
        expect(performance.now() - t).toBeLessThan(400)
    })

    test('record(): the viewer disabled during the action ends the recording with what it recorded', async() => {
        const {plugin} = setupListening()
        plugin._viewer.doOnce = never
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        let started!: () => void
        const running = new Promise<void>(r => started = r)
        // an animation that steps with the frames: it does not end while no frame comes
        const rec = plugin.record(async() => {
            started()
            return never()
        })
        await running
        disable(plugin._viewer)
        expect(await settles(rec)).toBe('settled')
        await expect(rec).resolves.toBeInstanceOf(Blob)
        expect(plugin.isRecording()).toBe(false)
        warn.mockRestore()
    })

    test('record(): rendering paused or failed during the action ends the recording with what it recorded', async() => {
        const {plugin} = setup()
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        let started!: () => void
        const running = new Promise<void>(r => started = r)
        const rec = plugin.record(async() => {
            started()
            return never()
        })
        await running
        // a render error: the viewer sets renderEnabled false, and its loop still sends postFrame
        plugin._viewer.renderEnabled = false
        plugin._postFrame()
        await expect(rec).resolves.toBeInstanceOf(Blob)
        warn.mockRestore()
    })

    test('converge mode with rendering paused: no frame is captured and the animations do not step', () => {
        const {plugin} = setup()
        const requestFrame = vi.fn()
        plugin._recorder = {...fakeRecorder(plugin), requestFrame, isRecording: () => true}
        plugin._active = {convergeMode: true, videoFrameRate: 30}
        expect(plugin.canRecordFrame()).toBe(true)
        plugin._viewer.renderEnabled = false
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        plugin._postFrame() // a still loop of a converged scene would capture the last frame again
        warn.mockRestore()
        expect(plugin._pendingCapture).toBeUndefined()
        expect(plugin.canRecordFrame()).toBe(false)
        expect(requestFrame).not.toHaveBeenCalled()
    })

    test('the viewerDisabled listener is removed with the plugin', () => {
        const {plugin} = setup()
        const viewer = plugin._viewer
        Object.assign(viewer, {renderManager: new EventDispatcher(), scene: Object.assign(new EventDispatcher(), {mainCamera: viewer.scene.mainCamera}), canvas: {parentElement: null}})
        vi.stubGlobal('document', {createElement: () => ({style: {}, remove: () => undefined})})
        try {
            plugin.refreshRecorderOptions = () => undefined
            plugin._recorder.dispose = () => undefined
            plugin.onAdded(viewer)
            expect(viewer.hasEventListener('viewerDisabled', plugin._renderingStopped)).toBe(true)
            plugin.onRemove(viewer)
            expect(viewer.hasEventListener('viewerDisabled', plugin._renderingStopped)).toBe(false)
        } finally {
            vi.unstubAllGlobals()
        }
    })

    // a CameraViewPlugin on a viewer with the given recorder and PopmotionPlugin
    function cameraViews(popmotion?: any) {
        const {plugin: recorder, camera} = setup()
        const record = vi.spyOn(recorder, 'record')
        camera.userData = {autoLookAtTarget: true}
        const views = new CameraViewPlugin() as any
        const viewer = viewsViewer({
            getPlugin: (t: any) => t === 'CanvasRecorder' ? recorder : t === PopmotionPlugin ? popmotion : undefined,
            scene: {mainCamera: camera},
            setDirty: () => undefined,
        })
        views._viewer = viewer
        views._cameraViews = [{name: 'a'}]
        return {views, viewer, camera, record}
    }
    const viewerDisabledListeners = (viewer: any) => viewer._listeners?.viewerDisabled?.length ?? 0

    test('recordAllViews on a disabled viewer does not move the camera and does not record', async() => {
        const {views, viewer, record} = cameraViews()
        viewer.enabled = false
        const reset = vi.fn(async() => undefined)
        views.resetToFirstView = reset
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        expect(await settles(views.recordAllViews(undefined, false))).toBe('settled')
        expect(warn).toHaveBeenCalled()
        warn.mockRestore()
        expect(reset).not.toHaveBeenCalled()
        expect(record).not.toHaveBeenCalled()
    })

    test('recordAllViews: the viewer disabled during the reset to the first view stops it and gives the camera interactions back', async() => {
        // a camera animation that steps with the frames: it ends only when it is stopped
        const popmotion = {animateCameraAsync: async(_c: any, _v: any, _s: any, _o: any, animations: any[]) =>
            new Promise<void>(resolve => animations.push({stop: resolve}))}
        const {views, viewer, camera, record} = cameraViews(popmotion)
        const recording = views.recordAllViews(undefined, false)
        await new Promise(r => setTimeout(r, 5))
        expect(camera.setInteractions).toHaveBeenLastCalledWith(false, CameraViewPlugin.PluginType)
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        disable(viewer)
        expect(await settles(recording)).toBe('settled')
        expect(warn).toHaveBeenCalled()
        warn.mockRestore()
        await new Promise(r => setTimeout(r, 30)) // the end of the stopped view change (timeouts, no frames)
        expect(camera.setInteractions).toHaveBeenLastCalledWith(true, CameraViewPlugin.PluginType)
        expect(views._animating).toBe(false)
        expect(record).not.toHaveBeenCalled()
        expect(viewerDisabledListeners(viewer)).toBe(0)
    })

    test('recordAllViews: the viewer disabled while the record waits for the view loop to end settles it without a recording', async() => {
        const {views, viewer, record} = cameraViews()
        views._animationLooping = true // a loop whose view animation waits for frames
        views.resetToFirstView = async() => undefined
        const recording = views.recordAllViews(undefined, false)
        await new Promise(r => setTimeout(r, 5))
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        disable(viewer)
        expect(await settles(recording)).toBe('settled')
        warn.mockRestore()
        expect(record).not.toHaveBeenCalled()
        expect(viewerDisabledListeners(viewer)).toBe(0)
    })

    test('recordAllViews: a recording that ends early (rendering stopped) ends the view tour and gives the camera interactions back', async() => {
        // camera animations that step with the frames: each one ends only when it is stopped
        const popmotion = {animateCameraAsync: vi.fn(async(_c: any, _v: any, _s: any, _o: any, animations: any[]) =>
            new Promise<void>(resolve => animations.push({stop: resolve})))}
        const {views, camera, record} = cameraViews(popmotion)
        views._cameraViews = [{name: 'a'}, {name: 'b'}, {name: 'c'}]
        views.resetToFirstView = async() => undefined
        views.viewPauseTime = 0
        // record() resolves without waiting for the action, as it does when rendering stops during the recording
        record.mockImplementation(async(action: () => Promise<void>) => {
            void action()
            await new Promise(r => setTimeout(r, 5))
            return new Blob([])
        })
        await expect(views.recordAllViews(undefined, false)).resolves.toBeInstanceOf(Blob)
        expect(views.animationLooping).toBe(false)
        expect(views._animating).toBe(false)
        expect(camera.setInteractions).toHaveBeenLastCalledWith(true, CameraViewPlugin.PluginType)
        const calls = popmotion.animateCameraAsync.mock.calls.length
        expect(calls).toBe(1) // the first view only: the rest of the tour is not animated
        await new Promise(r => setTimeout(r, 30))
        expect(popmotion.animateCameraAsync).toHaveBeenCalledTimes(calls)
    })

    test('recordAllViews: a viewer disabled during the recording leaves the views to record()', async() => {
        const {views, viewer, record} = cameraViews()
        views.resetToFirstView = async() => undefined
        const stop = vi.fn()
        views._popAnimations = [{stop}]
        record.mockImplementation(async() => {
            expect(viewerDisabledListeners(viewer)).toBe(0) // record() ends its own waits on viewerDisabled
            return new Blob([])
        })
        await expect(views.recordAllViews(undefined, false)).resolves.toBeInstanceOf(Blob)
        expect(stop).not.toHaveBeenCalled()
    })
})

describe('ImageSequenceRecorder frame sink', () => {
    const quiet = {log: () => undefined, warn: () => undefined, error: () => undefined}
    const make = (frameSink: any, toBlob?: any) => {
        const rec = new ImageSequenceRecorder({toBlob: toBlob ?? ((cb: (b: Blob) => void) => cb(new Blob(['x'])))} as any, {mimeType: 'image/png', frameSink}) as any
        rec._console = quiet
        return rec
    }
    const stop = async(rec: any) => new Promise<void>(resolve => rec.stop(() => resolve()))

    test('starts with no folder picker', () => {
        const rec = make(() => undefined)
        rec.start()
        expect(rec.state).toBe('recording')
    })

    test('frames arrive one at a time and in order, also when the captures end out of order', async() => {
        const captures: ((b: Blob) => void)[] = []
        const seen: [number, string][] = []
        let running = 0, most = 0
        const rec = make(async({index, name}: any) => {
            most = Math.max(most, ++running)
            await Promise.resolve()
            seen.push([index, name])
            running--
        }, (cb: (b: Blob) => void) => captures.push(cb))
        rec.start()
        rec.requestFrame()
        rec.requestFrame()
        captures[1](new Blob(['b']))
        captures[0](new Blob(['a']))
        await stop(rec)
        expect(seen).toEqual([[0, 'frame_00001.png'], [1, 'frame_00002.png']])
        expect(most).toBe(1)
    })

    test('the next converged frame waits for the sink', async() => {
        let done!: () => void
        const rec = make(async() => new Promise<void>(r => done = r))
        rec.start()
        expect(rec.isBusy()).toBe(false)
        rec.requestFrame()
        expect(rec.isBusy()).toBe(true)
        await new Promise(r => setTimeout(r))
        done()
        await stop(rec)
        expect(rec.isBusy()).toBe(false)
    })

    test('a failure stops later frames, and the stop reports it', async() => {
        const sent: number[] = []
        const rec = make(({index}: any) => {
            sent.push(index)
            throw new Error('full')
        })
        const errors: any[] = []
        rec.addEventListener('error', (e: any) => errors.push(e))
        rec.start()
        rec.requestFrame()
        rec.requestFrame()
        await stop(rec)
        expect(sent).toEqual([0])
        expect(errors.length).toBe(1)
        expect(rec.state).toBe('error')
    })

    test('a sink set during a recording applies to the next one', async() => {
        const a: number[] = [], b: number[] = []
        const rec = make(({index}: any) => void a.push(index))
        rec.start()
        rec.setOptions({frameSink: ({index}: any) => void b.push(index)})
        rec.requestFrame()
        await stop(rec)
        expect([a, b]).toEqual([[0], []])
    })

    test('without a sink, the default sink is used: a zip where there is no folder picker', () => {
        const rec = make(undefined)
        rec.start()
        expect(rec.state).toBe('recording')
        expect(rec._sink).toBeInstanceOf(ZipFrameSink)
    })
})

describe('CanvasRecorderPlugin recorders', () => {
    const fake = () => {
        const rec = new ImageSequenceRecorder({toBlob: (cb: (b: Blob) => void) => cb(new Blob(['x']))} as any, {mimeType: 'video/x'}) as any
        rec.dispose = vi.fn()
        return rec
    }

    test('a registered recorder is used for its format only, and only made when needed', () => {
        const {plugin} = setup()
        plugin.mimeType = 'image/png' // a built-in recorder that needs no worker here
        const rec = fake()
        const factory = vi.fn(() => rec)
        const before = plugin._recorder
        expect(plugin.registerRecorder('x', factory, (m: string) => m === 'video/x')).toBe(true)
        expect(factory).not.toHaveBeenCalled()
        expect(plugin._recorder).toBe(before)
        plugin.mimeType = 'video/x'
        expect(plugin._recorder).toBe(rec)
        expect(factory).toHaveBeenCalledTimes(1)
        plugin.mimeType = 'image/png'
        expect(plugin._recorder).toBe(before)
    })

    test('by default it matches the mimeType equal to its name', () => {
        const {plugin} = setup()
        plugin.mimeType = 'image/png' // a built-in recorder that needs no worker here
        const rec = fake()
        plugin.registerRecorder('video/x', () => rec)
        plugin.mimeType = 'video/x'
        expect(plugin._recorder).toBe(rec)
    })

    test('it goes ahead of a built-in recorder, and the last one registered wins', () => {
        const {plugin} = setup()
        plugin.mimeType = 'image/png' // a built-in recorder that needs no worker here
        const a = fake(), b = fake()
        plugin.registerRecorder('a', () => a, (m: string) => m === 'image/png')
        expect(plugin._recorder).toBe(a)
        plugin.registerRecorder('b', () => b, (m: string) => m === 'image/png')
        expect(plugin._recorder).toBe(b)
    })

    test('registering a name again makes it the last registered, so it wins', () => {
        const {plugin} = setup()
        plugin.mimeType = 'image/png'
        const a = fake(), b = fake(), a2 = fake()
        plugin.registerRecorder('a', () => a, (m: string) => m === 'image/png')
        plugin.registerRecorder('b', () => b, (m: string) => m === 'image/png')
        expect(plugin._recorder).toBe(b)
        plugin.registerRecorder('a', () => a2, (m: string) => m === 'image/png')
        expect(plugin._recorder).toBe(a2)
    })

    test('registering a name again disposes the recorder it made', () => {
        const {plugin} = setup()
        plugin.mimeType = 'image/png' // a built-in recorder that needs no worker here
        const a = fake(), b = fake()
        plugin.registerRecorder('video/x', () => a)
        plugin.mimeType = 'video/x'
        plugin.registerRecorder('video/x', () => b)
        expect(a.dispose).toHaveBeenCalledTimes(1)
        expect(plugin._recorder).toBe(b)
    })

    test('unregistering goes back to the built-in recorder', () => {
        const {plugin} = setup()
        plugin.mimeType = 'image/png' // a built-in recorder that needs no worker here
        const before = plugin._recorder
        const a = fake()
        plugin.registerRecorder('a', () => a, (m: string) => m === 'image/png')
        expect(plugin.unregisterRecorder('a')).toBe(true)
        expect(a.dispose).toHaveBeenCalledTimes(1)
        expect(plugin._recorder).toBe(before)
        expect(plugin.unregisterRecorder('a')).toBe(false)
    })

    test('recorders do not change during a recording', () => {
        const {plugin} = setup()
        plugin.mimeType = 'image/png' // a built-in recorder that needs no worker here
        plugin._recorder.setState('recording')
        expect(plugin.registerRecorder('a', fake)).toBe(false)
        expect(plugin.unregisterRecorder('a')).toBe(false)
        plugin._recorder.setState('stopped')
    })

    test('a registered name like a built-in one does not replace the built-in recorder', () => {
        const {plugin} = setup()
        plugin.mimeType = 'image/png' // a built-in recorder that needs no worker here
        const builtIn = plugin._recorder
        builtIn.dispose = vi.fn()
        const rec = fake()
        const factory = vi.fn(() => rec)
        plugin.registerRecorder('image', factory, (m: string) => m === 'video/x')
        expect(builtIn.dispose).not.toHaveBeenCalled()
        plugin.mimeType = 'image/jpeg'
        expect(plugin._recorder).toBe(builtIn)
        expect(factory).not.toHaveBeenCalled()
        plugin.mimeType = 'video/x'
        expect(plugin._recorder).toBe(rec)
        plugin.unregisterRecorder('image')
        expect(builtIn.dispose).not.toHaveBeenCalled()
        expect(rec.dispose).toHaveBeenCalledTimes(1)
    })

    test('the UI lists a registered format with a label, and a format set from code', () => {
        const {plugin} = setup()
        plugin.mimeType = 'image/png'
        const options = () => plugin.uiConfig.children.find((c: any) => c?.label === 'Mime type').children[0]().map((o: any) => o.value)
        expect(options()).toEqual(['auto', 'image/png', 'image/jpeg', 'image/webp', 'video/mp4'])
        plugin.registerRecorder('webm', fake, (m: string) => m === 'video/webm', {label: 'WebM', mimeType: 'video/webm'})
        expect(options()).toContain('video/webm')
        plugin.registerRecorder('quiet', fake, (m: string) => m === 'video/quiet') // no label: not listed
        expect(options()).not.toContain('video/quiet')
        plugin.mimeType = 'video/quiet'
        expect(options()).toContain('video/quiet') // the current value always shows
    })

    test('without a folder picker (Safari, Firefox), the UI offers only a zip and shows it as the default', () => {
        const {plugin} = setup()
        plugin.mimeType = 'image/png'
        const item = plugin.uiConfig.children.find((c: any) => c?.label === 'Save frames to')
        expect(item.getValue()).toBe('zip')
        expect(item.children[0]().map((o: any) => o.value)).toEqual(['zip'])
    })

    test('the UI picks a folder or a zip for an image sequence, and shows a sink set from code', () => {
        vi.stubGlobal('window', {showDirectoryPicker: async() => undefined})
        try {
            folderOrZip()
        } finally {
            vi.unstubAllGlobals()
        }
    })

    function folderOrZip() {
        const {plugin} = setup()
        plugin.mimeType = 'image/png'
        const item = plugin.uiConfig.children.find((c: any) => c?.label === 'Save frames to')
        expect(item.getValue()).toBe('folder')
        item.setValue('zip')
        expect(plugin.frameSink).toBeInstanceOf(ZipFrameSink)
        expect(plugin._recorder.options.frameSink).toBe(plugin.frameSink)
        item.setValue('folder')
        expect(plugin.frameSink).toBeUndefined()
        plugin.frameSink = () => undefined
        expect(item.getValue()).toBe('custom')
        expect(item.children[0]().map((o: any) => o.value)).toEqual(['folder', 'zip', 'custom'])
        plugin.mimeType = 'video/x' // not an image sequence (a format with no worker here)
        expect(item.hidden()).toBe(true)
        plugin.frameSink = undefined
    }

    test('the frame sink reaches the recorder, and clearing it does too', () => {
        const {plugin} = setup()
        plugin.mimeType = 'image/png' // a built-in recorder that needs no worker here
        const sink = () => undefined
        plugin.frameSink = sink
        expect(plugin._recorder.options.frameSink).toBe(sink)
        plugin.frameSink = undefined
        expect(plugin._recorder.options.frameSink).toBeUndefined()
    })
})

describe('CanvasRecorderPlugin in a hidden tab', () => {
    test('a recording keeps rendering while the tab is hidden, until it stops', async() => {
        const {plugin} = setup()
        const keep = vi.fn(), stop = vi.fn()
        plugin._viewer.renderManager = Object.assign(plugin._viewer.renderManager ?? {}, {keepRenderingWhenHidden: keep, stopRenderingWhenHidden: stop})
        plugin.mimeType = 'image/png' // a real recorder, with the plugin's listeners on it
        const rec = plugin._recorder
        rec._console = {error: () => undefined, warn: () => undefined, log: () => undefined}
        rec.setState('recording')
        expect(keep).toHaveBeenCalledWith('CanvasRecorder')
        rec.setState('stopped')
        expect(stop).toHaveBeenCalledWith('CanvasRecorder')
        rec.setState('recording')
        rec.setState('error')
        expect(stop).toHaveBeenCalledTimes(2)
        rec.setState('recording')
        rec.setState('paused') // takes no frames: lets go of the clock
        expect(stop).toHaveBeenCalledTimes(3)
        rec.setState('recording') // resumed: holds it again
        expect(keep).toHaveBeenCalledTimes(4)
    })
})

