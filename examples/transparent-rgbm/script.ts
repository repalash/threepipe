import {
    _testFinish,
    _testStart,
    BoxGeometry,
    ContactShadowGroundPlugin,
    LoadingScreenPlugin,
    Mesh,
    PhysicalMaterial,
    ThreeViewer,
    TorusKnotGeometry,
} from 'threepipe'
import {createExampleCard} from '../examples-utils/example-card.js'

// The same scene in two viewers: one with `rgbm: true` (the default, transparent objects go to their own 8-bit RGBM layer
// and are put over the opaque ones) and one with `rgbm: false` (half float targets, no separate layer).
// The two should look the same at any opacity.

const panelColors = ['#1fb5a5', '#f2a33a', '#e5577b']

async function createView(canvas: HTMLCanvasElement, rgbm: boolean) {
    const viewer = new ThreeViewer({
        canvas,
        rgbm,
        msaa: true,
        plugins: [new LoadingScreenPlugin({preset: 'Pearl'}), ContactShadowGroundPlugin],
    })
    // a large floor, so its edge stays out of view
    viewer.getPlugin(ContactShadowGroundPlugin)!.size = 30
    // the environment map as a soft background
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr', {setBackground: true})
    viewer.scene.backgroundBlurriness = 0.5

    // an opaque object behind the panels
    const knot = viewer.scene.addObject(new Mesh(
        new TorusKnotGeometry(0.55, 0.18, 220, 36),
        new PhysicalMaterial({color: '#f4efe6', roughness: 0.35, metalness: 0}),
    ))
    knot.position.set(0, 0.95, -0.9)

    // three tinted panels in front, transparent with the same opacity
    const panels = panelColors.map((color, i) => {
        const panel = viewer.scene.addObject(new Mesh(
            new BoxGeometry(0.85, 1.5, 0.03),
            new PhysicalMaterial({color, roughness: 0.15, metalness: 0, transparent: true, opacity: 0.5}),
        ))
        panel.position.set((i - 1) * 1.0, 0.95, 0.15)
        panel.rotation.y = (1 - i) * 0.25
        return panel
    })

    const camera = viewer.scene.mainCamera
    camera.position.set(0.5, 1.15, 4.2)
    camera.target.set(0, 0.85, 0)
    camera.setDirty()

    return {viewer, knot, panels}
}

async function init() {
    const [a, b] = await Promise.all([
        createView(document.getElementById('mcanvas') as HTMLCanvasElement, true),
        createView(document.getElementById('mcanvas2') as HTMLCanvasElement, false),
    ])

    // the left camera drives the right one, so both show the same view
    const camA = a.viewer.scene.mainCamera
    const camB = b.viewer.scene.mainCamera
    camB.setInteractions(false, 'transparent-rgbm-example')
    const syncCamera = () => {
        camB.position.copy(camA.position)
        camB.target.copy(camA.target)
        camB.setDirty()
    }
    camA.addEventListener('cameraUpdate', syncCamera)
    syncCamera()

    // the knot stands still in the tests, so their screenshot does not depend on how many frames ran before it
    const state = {opacity: 0.5, spin: !window.TESTING}
    const setOpacity = () => {
        for (const panel of [...a.panels, ...b.panels]) {
            panel.material.opacity = state.opacity
            panel.material.setDirty()
        }
    }
    // turn the knot slowly, the same in both views
    let angle = 0
    a.viewer.addEventListener('preFrame', (e) => {
        if (!state.spin) return
        angle += (e.deltaTime ?? 16) * 0.00025
        for (const knot of [a.knot, b.knot]) {
            knot.rotation.y = angle
            knot.setDirty?.()
        }
    })

    createExampleCard(a.viewer, {
        description: 'Tinted transparent panels in front of an opaque knot, with rgbm on (left, the default) and off (right). The two views should look the same at any opacity. Orbit the left view; the right one follows.',
        actions: [
            {type: 'slider', label: 'Opacity', bounds: [0, 1], stepSize: 0.01, property: [state, 'opacity'], onChange: setOpacity},
            {type: 'checkbox', label: 'Turn the knot', icon: 'rotate-3d', property: [state, 'spin']},
        ],
    })
}

_testStart()
init().finally(_testFinish)
