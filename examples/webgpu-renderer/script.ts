import {_testFinish, _testStart, ThreeViewer, WebGPURenderManager} from 'threepipe'

// Experimental: renders the same scene with the default WebGL render manager (left) and the WebGPU render manager (right).
async function init() {

    const webgpuViewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        // @ts-expect-error experimental, not in ThreeViewerOptions yet
        rmClass: WebGPURenderManager,
        tonemap: false, // tone mapping is done by WebGPURenderManager (renderer.toneMapping)
    })
    const webglViewer = new ThreeViewer({
        canvas: document.getElementById('webgl-canvas') as HTMLCanvasElement,
    })

    const renderManager = webgpuViewer.renderManager as any as WebGPURenderManager
    await renderManager.ready
    const label = document.getElementById('webgpu-label')
    if (label) label.textContent = `WebGPURenderer (${(renderManager.renderer?.backend as any)?.isWebGPUBackend ? 'WebGPU' : 'WebGL 2 fallback'})`

    syncCameras(webglViewer, webgpuViewer)

    for (const viewer of [webglViewer, webgpuViewer]) {
        await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr', {
            setBackground: true,
        })
        await viewer.load('https://samples.threepipe.org/minimal/DamagedHelmet/glTF/DamagedHelmet.gltf', {
            autoCenter: true,
            autoScale: true,
        })
    }

    Object.assign(window, {webglViewer, webgpuViewer})
}

// Orbiting either canvas moves both cameras.
function syncCameras(a: ThreeViewer, b: ThreeViewer) {
    let syncing = false
    const follow = (from: ThreeViewer, to: ThreeViewer) => from.scene.mainCamera.addEventListener('cameraUpdate', () => {
        if (syncing) return // the update below dispatches cameraUpdate on the other camera
        syncing = true
        const src = from.scene.mainCamera, dst = to.scene.mainCamera
        const controls = dst.controls as {stopDamping?: () => void} | undefined
        controls?.stopDamping?.() // otherwise leftover damping of the other canvas fights the copied pose
        dst.position.copy(src.position)
        dst.quaternion.copy(src.quaternion)
        dst.target.copy(src.target)
        const projectionChanged = dst.fov !== src.fov || dst.zoom !== src.zoom
        dst.fov = src.fov
        dst.zoom = src.zoom
        dst.setDirty(projectionChanged ? {change: 'projection'} : undefined)
        syncing = false
    })
    follow(a, b)
    follow(b, a)
}

_testStart()
init().finally(_testFinish)
