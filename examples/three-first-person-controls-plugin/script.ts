import {
    _testFinish,
    _testStart,
    FirstPersonControls2,
    IObject3D,
    LoadingScreenPlugin,
    ThreeFirstPersonControlsPlugin,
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
        plugins: [ThreeFirstPersonControlsPlugin, new LoadingScreenPlugin({preset: 'Paper', colors: ['#2f6f3f', '#28489e', '#b8342a']})],
    })

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin())
    ui.appendChild(viewer.scene.mainCamera.uiConfig)

    // Sponza (Crytek), with its own sun and environment
    await viewer.load<IObject3D>('https://samples.threepipe.org/demos/sponza-ssgi-ssr.glb')
    viewer.scene.environmentIntensity = 1 // the file has 0: it was made for SSGI, which lights the shade there

    const camera = viewer.scene.mainCamera
    // at eye height in the middle of the courtyard, looking along it (the floor is at y = -1.6)
    const start = {position: new Vector3(-9, 0, -0.4), target: new Vector3(0, 0.6, -0.4)}
    const controls = () => camera.controls instanceof FirstPersonControls2 ? camera.controls : undefined

    // the controls are made again each time the mode changes: the settings of the card are kept here
    const settings = {lookSpeed: 0.2, movementSpeed: 3, lookVertical: true}
    const applySettings = () => {
        const c = controls()
        if (c) Object.assign(c, settings)
    }
    const toStart = () => {
        camera.position.copy(start.position)
        camera.target.copy(start.target)
        camera.lookAt(start.target)
        controls()?.lookAt(start.target) // the controls keep their own look direction
        camera.setDirty()
    }
    // no controls until the overlay is clicked: the orbit controls of the scene (its limits keep the camera 2 to 3
    // units from the target) would pull the camera away from the start
    camera.controlsMode = ''
    toStart()

    const overlayEl = document.getElementById('firstPersonControlsOverlay') as HTMLDivElement
    const setFirstPerson = (on: boolean) => {
        // back in orbit controls, orbit around the point in front of the camera, so the view stays
        if (!on) camera.refreshTarget()
        camera.controlsMode = on ? 'threeFirstPerson' : 'orbit'
        applySettings()
        // the overlay only starts it: back in orbit it stays hidden, so the canvas can be dragged (the card turns it on again)
        if (on) overlayEl.style.display = 'none'
    }
    overlayEl.addEventListener('click', () => setFirstPerson(true))
    // the camera makes new controls each time its mode changes, also from the panel: they get the settings of the card
    viewer.addEventListener('preFrame', applySettings)

    const setting = <K extends keyof typeof settings>(key: K) => ({
        getValue: () => settings[key],
        setValue: (v: typeof settings[K]) => {
            settings[key] = v
            applySettings()
        },
    })
    const position = new Vector3()
    createExampleCard(viewer, {
        description: [
            'ThreeFirstPersonControlsPlugin (the FirstPersonControls of three.js), in Sponza.',
            'The camera turns towards the pointer: the further from the centre, the faster. Keep the pointer in the middle to look straight on.',
            'Hold the left button to walk forward and the right one to walk back. W A S D or the arrow keys walk too, R and F go up and down.',
        ],
        actions: [
            {type: 'checkbox', label: 'First person controls', icon: 'eye', getValue: () => camera.controlsMode === 'threeFirstPerson', setValue: setFirstPerson},
            {type: 'folder', label: 'Settings', children: [
                {type: 'slider', label: 'Look speed', bounds: [0.05, 0.6], stepSize: 0.01, ...setting('lookSpeed')},
                {type: 'slider', label: 'Walk speed', bounds: [0.5, 10], stepSize: 0.5, ...setting('movementSpeed')},
                {type: 'checkbox', label: 'Look up and down', icon: 'move-vertical', ...setting('lookVertical')},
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
