import {
    _testFinish,
    _testStart,
    IObject3D,
    LoadingScreenPlugin,
    PointerLockControls2,
    PointerLockControlsPlugin,
    ThreeViewer,
    Vector3,
} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {createExampleCard} from '../examples-utils/example-card.js'

async function init() {

    const viewer = new ThreeViewer({
        renderScale: 'auto',
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: true,
        plugins: [PointerLockControlsPlugin, LoadingScreenPlugin],
    })

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin())
    ui.appendChild(viewer.scene.mainCamera.uiConfig)

    // Sponza (Crytek), with its own sun and environment
    await viewer.load<IObject3D>('https://samples.threepipe.org/demos/sponza-ssgi-ssr.glb')

    const camera = viewer.scene.mainCamera
    // at eye height in the middle of the courtyard, looking along it (the floor is at y = -1.6)
    const start = {position: new Vector3(-9, 0, -0.4), target: new Vector3(0, 0.6, -0.4)}
    const toStart = () => {
        camera.position.copy(start.position)
        camera.target.copy(start.target)
        camera.lookAt(start.target)
        camera.setDirty()
    }
    toStart()
    camera.controlsMode = 'pointerLock'
    const controls = camera.controls as PointerLockControls2

    const overlayEl = document.getElementById('pointerLockOverlay') as HTMLDivElement
    controls.addEventListener('lock', () => overlayEl.style.display = 'none')
    controls.addEventListener('unlock', () => overlayEl.style.display = 'flex')

    // walking: the controls only turn the camera, the page moves it (W A S D or the arrows, Shift to run), only while
    // the pointer is locked, so typing in the card or the panel does not move it
    const settings = {walkSpeed: 3}
    const keys = new Set<string>()
    const walkKeys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'ShiftLeft', 'ShiftRight']
    window.addEventListener('keydown', (e) => {
        if (!controls.isLocked || !walkKeys.includes(e.code)) return
        keys.add(e.code)
        e.preventDefault()
    })
    window.addEventListener('keyup', (e) => keys.delete(e.code))
    controls.addEventListener('unlock', () => keys.clear())
    let lastTime = performance.now()
    viewer.addEventListener('preFrame', () => {
        const now = performance.now()
        const delta = Math.min(now - lastTime, 500) / 1000 // in seconds; a long pause (another tab) does not jump
        lastTime = now
        if (!controls.isLocked || !keys.size) return
        const has = (...codes: string[]) => codes.some(c => keys.has(c))
        const forward = Number(has('KeyW', 'ArrowUp')) - Number(has('KeyS', 'ArrowDown'))
        const right = Number(has('KeyD', 'ArrowRight')) - Number(has('KeyA', 'ArrowLeft'))
        if (!forward && !right) return
        const step = settings.walkSpeed * (has('ShiftLeft', 'ShiftRight') ? 2.5 : 1) * delta / Math.hypot(forward, right)
        controls.moveForward(forward * step)
        controls.moveRight(right * step)
        camera.setDirty()
    })

    const position = new Vector3()
    createExampleCard(viewer, {
        description: [
            'PointerLockControlsPlugin, in Sponza: the mouse turns the camera like in a first-person game.',
            'Click the canvas to lock the pointer, then move the mouse to look around. W A S D or the arrow keys walk, Shift runs. Esc unlocks the pointer.',
        ],
        actions: [
            {type: 'monitor', label: 'Pointer', getValue: () => controls.isLocked ? 'Locked: move the mouse to look' : 'Free: click the canvas'},
            {type: 'folder', label: 'Settings', children: [
                {type: 'slider', label: 'Mouse speed', bounds: [0.2, 3], stepSize: 0.1, property: [controls, 'pointerSpeed']},
                {type: 'slider', label: 'Walk speed', bounds: [0.5, 10], stepSize: 0.5, property: [settings, 'walkSpeed']},
            ]},
            {type: 'button', label: 'Back to the start', icon: 'rotate-ccw', value: toStart},
            {type: 'monitor', label: 'Position', getValue: () => {
                camera.getWorldPosition(position)
                return `${position.x.toFixed(1)}, ${position.y.toFixed(1)}, ${position.z.toFixed(1)}`
            }},
        ],
    })

}

_testStart()
init().finally(_testFinish)
