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

    // keep both cameras in sync
    webglViewer.scene.mainCamera.addEventListener('cameraUpdate', () => {
        const from = webglViewer.scene.mainCamera, to = webgpuViewer.scene.mainCamera
        to.position.copy(from.position)
        to.target.copy(from.target)
        to.setDirty()
    })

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

_testStart()
init().finally(_testFinish)
