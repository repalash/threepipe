import {_testFinish, _testStart, Box3B, ContactShadowGroundPlugin, LoadingScreenPlugin, OrbitControls3, Sphere, ThreeViewer, UndoManagerPlugin} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {EditorCameraPlugin} from '@threepipe/plugin-tweakpane-editor'
import {createExampleCard} from '../examples-utils/example-card.js'

async function init() {

    const viewer = new ThreeViewer({
        renderScale: 'auto',
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: true,
        plugins: [LoadingScreenPlugin, UndoManagerPlugin, ContactShadowGroundPlugin],
    })

    // The start view (the scene's default camera) has the controls a visitor gets: damping and orbit limits.
    // The ground keeps it above the ground. The editor camera opts out (userData.disableGroundLimit).
    viewer.getPlugin(ContactShadowGroundPlugin)!.limitCameraAboveGround = true
    const startControls = viewer.scene.defaultCamera.controls as OrbitControls3
    startControls.enableDamping = true
    startControls.minDistance = 3
    startControls.maxDistance = 8
    startControls.minAzimuthAngle = -Math.PI / 3
    startControls.maxAzimuthAngle = Math.PI / 3

    // Edit looks through the editor camera: 1:1 with the pointer, no limits, never saved.
    // View looks through a preview of the start view, with its controls: a move there changes the start view as it
    // happens (syncStartView, on by default); with Sync off it is a preview, kept with Save. The C key switches Edit
    // and View. Ctrl+Z undoes a change to the start view.
    // In Edit, W A S D Q E fly the editor camera (Shift faster, Alt slower; with a selection, while the left button is
    // held), and the editor camera can be orthographic.
    const editorCamera = viewer.addPluginSync(EditorCameraPlugin)

    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')

    // scenes of three sizes, to try the fly speed units
    const scenes: Record<string, {url: string, radius?: number}> = {
        small: {url: 'https://samples.threepipe.org/demos/classic-watch.glb', radius: 0.25},
        medium: {url: 'https://samples.threepipe.org/minimal/DamagedHelmet/glTF/DamagedHelmet.gltf', radius: 2},
        large: {url: 'https://samples.threepipe.org/demos/sponza-ssgi-ssr.glb'},
    }
    const state = {scene: 'medium'}
    const loadScene = async() => {
        const {url, radius} = scenes[state.scene]
        // the size is set on the model root (also for a file that is marked as scaled), the real size else
        const root = viewer.scene.modelRoot
        root.scale.setScalar(1)
        await viewer.load(url, {autoCenter: true, clearSceneObjects: true})
        if (radius) {
            const r = new Box3B().expandByObject(root, false, true).getBoundingSphere(new Sphere()).radius
            if (r > 0) root.scale.setScalar(radius / r)
        }
        root.updateMatrixWorld(true)
        // the editor camera (the main camera in Edit) sees all of it
        if (editorCamera.editing) await viewer.fitToView(undefined, 1.2, 0)
    }
    await loadScene()

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin())
    ui.setupPluginUi(EditorCameraPlugin, {expanded: true})

    createExampleCard(viewer, {
        description: ['Edit with a free editor camera, or View through the start view that a visitor gets. With sync on, a move in View changes the start view. C switches, Ctrl+Z undoes.',
            'In Edit, W A S D Q E fly (Shift faster, Alt slower). Try each speed unit in a small and a large scene.'],
        actions: [
            {type: 'checkbox', label: 'Edit / View (C)', icon: 'square-pen', property: [editorCamera, 'editing']},
            {type: 'dropdown', label: 'Scene', property: [state, 'scene'], onChange: () => loadScene(), children: [
                {label: 'Small: a watch, 0.3 units', value: 'small'},
                {label: 'Medium: a helmet, 2.4 units', value: 'medium'},
                {label: 'Large: Sponza, 48 units', value: 'large'},
            ]},
            {type: 'folder', label: 'Editor camera', children: [
                {type: 'dropdown', label: 'Projection', property: [editorCamera, 'projection'], children: [
                    {label: 'Perspective', value: 'perspective'},
                    {label: 'Orthographic', value: 'orthographic'},
                ]},
                {type: 'dropdown', label: 'Fly speed by', property: [editorCamera, 'flySpeedUnit'], children: [
                    {label: 'Distance, in the size of the model', value: 'scene'},
                    {label: 'Distance to target', value: 'distance'},
                    {label: 'World units', value: 'world'},
                ]},
                {type: 'slider', label: 'Fly speed', property: [editorCamera, 'flySpeed'], bounds: [0.1, 4], stepSize: 0.1},
                {type: 'checkbox', label: 'Steady view (diagonal)', icon: 'move', property: [editorCamera, 'flySteady']},
            ]},
            {type: 'folder', label: 'Start view', children: [
                {type: 'button', label: 'Set start view to this view', icon: 'house', value: () => editorCamera.setStartViewFromEditor()},
                {type: 'button', label: 'Save start view (in View)', icon: 'save', value: () => editorCamera.saveStartView()},
                {type: 'checkbox', label: 'Sync start view on / off', icon: 'link', property: [editorCamera, 'syncStartView']},
            ]},
        ],
    })
}

_testStart()
init().finally(_testFinish)
