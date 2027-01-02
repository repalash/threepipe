import {
    _testFinish, _testStart,
    CameraView,
    CameraViewPlugin,
    CanvasRecorderPlugin,
    DirectoryFrameSink,
    FileTransferPlugin,
    LoadingScreenPlugin,
    Mesh,
    PhysicalMaterial,
    PopmotionPlugin,
    ProgressivePlugin,
    ThreeViewer,
    TorusKnotGeometry,
    Vector3,
} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {createExampleCard} from '../examples-utils/example-card.js'

async function init() {

    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        renderScale: 'auto',
        plugins: [new LoadingScreenPlugin({preset: 'Blue'}), ProgressivePlugin, PopmotionPlugin, FileTransferPlugin, CameraViewPlugin],
    })

    // Records the canvas to MP4 (ffmpeg.js), WebM/MP4 (MediaRecorder, mimeType 'auto') or an image sequence.
    // In converge mode, a frame is captured after the ProgressivePlugin converges and the animations step 1/videoFrameRate per frame.
    const recorder = viewer.addPluginSync(CanvasRecorderPlugin)
    const popmotion = viewer.getPlugin(PopmotionPlugin)!

    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')

    const mesh = viewer.scene.addObject(new Mesh(
        new TorusKnotGeometry(0.6, 0.2, 128, 32),
        new PhysicalMaterial({color: 0x4488ff, roughness: 0.2, metalness: 0.5}),
    ))

    const cameraViews = viewer.getPlugin(CameraViewPlugin)!
    cameraViews.addView(new CameraView('front', new Vector3(0, 0, 5), new Vector3(0, 0, 0)))
    cameraViews.addView(new CameraView('top', new Vector3(0, 5, 0.01), new Vector3(0, 0, 0)))

    // rotates the mesh once in `duration` ms
    const spin = async(duration: number) => popmotion.animateAsync({
        from: 0,
        to: Math.PI * 2,
        duration,
        onUpdate: (v) => {
            mesh.rotation.y = v
            mesh.setDirty?.()
        },
    })

    createExampleCard(viewer, {
        description: 'Records the canvas to a video (CanvasRecorderPlugin): MP4 frame by frame after the render converges, or the browser\'s real-time recorder. The file downloads when the recording ends.',
        actions: [
            {type: 'button', label: 'Record turntable (MP4, converge mode)', icon: 'rotate-3d', value: async() => {
                recorder.mimeType = 'video/mp4'
                recorder.convergeMode = true
                await recorder.download360Recording(2) // 2 seconds, prompts for the file name
            }},
            {type: 'button', label: 'Record animation (MP4, converge mode)', icon: 'film', value: async() => {
                recorder.mimeType = 'video/mp4'
                recorder.convergeMode = true
                const blob = await recorder.record(async() => spin(2000))
                if (blob) await viewer.exportBlob(blob, 'animation.mp4')
            }},
            {type: 'button', label: 'Record animation (auto video, real time)', icon: 'video', value: async() => {
                recorder.mimeType = 'auto' // MediaRecorder, the browser picks the format
                recorder.convergeMode = false
                const blob = await recorder.record(async() => spin(2000))
                if (blob) await viewer.exportBlob(blob, 'animation.' + (blob.type.split(';')[0].split('/').pop() || 'webm'))
            }},
            {type: 'button', label: 'Record camera views (MP4, converge mode)', icon: 'clapperboard', value: async() => {
                recorder.mimeType = 'video/mp4'
                recorder.convergeMode = true
                await cameraViews.recordAllViews() // prompts for the file name
            }},
            // a folder the user picks: only in Chromium, on a page that isn't sandboxed. Elsewhere (Safari, Firefox, this
            // preview's sandboxed page) the recording fails, and the plugin's toast says why (recorder.toastErrors)
            {type: 'button', label: 'Record PNG frames to a folder', icon: 'images', value: async() => {
                const sink = recorder.frameSink
                recorder.mimeType = 'image/png'
                recorder.convergeMode = true
                recorder.frameSink = new DirectoryFrameSink()
                try {
                    await recorder.record(async() => spin(1000))
                } catch (e) {
                    console.warn('Canvas recorder example: no recording', e)
                } finally {
                    recorder.frameSink = sink
                }
            }},
        ],
    })

    const ui = viewer.addPluginSync(TweakpaneUiPlugin)
    ui.setupPluginUi(CanvasRecorderPlugin, {expanded: true})
    ui.setupPluginUi(CameraViewPlugin)

}

_testStart()
init().finally(_testFinish)
