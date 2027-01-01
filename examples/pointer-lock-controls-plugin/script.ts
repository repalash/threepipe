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
        plugins: [PointerLockControlsPlugin, new LoadingScreenPlugin({preset: 'White paper'})],
    })

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin())
    ui.appendChild(viewer.scene.mainCamera.uiConfig)

    // Sponza (Crytek), with its own sun and environment
    await viewer.load<IObject3D>('https://samples.threepipe.org/demos/sponza-ssgi-ssr.glb')
    viewer.scene.environmentIntensity = 1 // the file has 0: it was made for SSGI, which lights the shade there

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
    // the camera makes new controls each time its mode changes (also from the panel): always use the current ones
    const controls = () => camera.controls instanceof PointerLockControls2 ? camera.controls : undefined
    const isLocked = () => !!controls()?.isLocked

    // the overlay asks for a click while pointer lock is the mode and the pointer is free
    const overlayEl = document.getElementById('pointerLockOverlay') as HTMLDivElement
    const updateOverlay = () => overlayEl.style.display = controls() && !isLocked() ? 'flex' : 'none'

    // walking: the controls only turn the camera, the page moves it (W A S D or the arrows, Shift to run), only while
    // the pointer is locked, so typing in the card or the panel does not move it
    const settings = {walkSpeed: 3, mouseSpeed: 1}
    const keys = new Set<string>()
    const walkKeys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'ShiftLeft', 'ShiftRight']
    window.addEventListener('keydown', (e) => {
        if (!isLocked() || !walkKeys.includes(e.code)) return
        keys.add(e.code)
        e.preventDefault()
    })
    window.addEventListener('keyup', (e) => keys.delete(e.code))
    document.addEventListener('pointerlockchange', () => {
        if (!document.pointerLockElement) keys.clear()
    })
    let lastTime = performance.now()
    viewer.addEventListener('preFrame', () => {
        const now = performance.now()
        const delta = Math.min(now - lastTime, 500) / 1000 // in seconds; a long pause (another tab) does not jump
        lastTime = now
        updateOverlay()
        const c = controls()
        if (c) c.pointerSpeed = settings.mouseSpeed
        if (!c?.isLocked || !keys.size || !camera.canUserInteract) return // no walking during an animation
        const has = (...codes: string[]) => codes.some(code => keys.has(code))
        const forward = Number(has('KeyW', 'ArrowUp')) - Number(has('KeyS', 'ArrowDown'))
        const right = Number(has('KeyD', 'ArrowRight')) - Number(has('KeyA', 'ArrowLeft'))
        if (!forward && !right) return
        const step = settings.walkSpeed * (has('ShiftLeft', 'ShiftRight') ? 2.5 : 1) * delta / Math.hypot(forward, right)
        c.moveForward(forward * step)
        c.moveRight(right * step)
        camera.setDirty()
    })

    const position = new Vector3()
    createExampleCard(viewer, {
        description: [
            'PointerLockControlsPlugin, in Sponza: the mouse turns the camera like in a first-person game.',
            'Click the canvas to lock the pointer, then move the mouse to look around. W A S D or the arrow keys walk, Shift runs. Esc unlocks the pointer.',
        ],
        actions: [
            {type: 'monitor', label: 'Pointer', getValue: () => !controls() ? 'Pointer lock is off (Controls Mode)' : isLocked() ? 'Locked: move the mouse to look' : 'Free: click the canvas'},
            {type: 'folder', label: 'Settings', children: [
                {type: 'slider', label: 'Mouse speed', bounds: [0.2, 3], stepSize: 0.1, property: [settings, 'mouseSpeed']},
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
