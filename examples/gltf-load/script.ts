import {
    _testFinish,
    _testStart,
    DropzonePlugin,
    GLTFAnimationPlugin,
    GLTFKHRMaterialVariantsPlugin,
    LoadingScreenPlugin,
    ThreeViewer,
} from 'threepipe'
import {createExampleCard} from '../examples-utils/example-card.js'
import {modelStats} from '../examples-utils/model-stats.js'
import {frame, setupStage} from '../examples-utils/stage.js'

async function init() {

    const viewer = new ThreeViewer({
        renderScale: 'auto',
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: true,
        dropzone: {
            allowedExtensions: ['gltf', 'glb', 'hdr', 'bin', 'png', 'jpeg', 'webp', 'jpg', 'exr'],
            addOptions: {
                disposeSceneObjects: true,
                autoSetEnvironment: true, // when hdr is dropped
            },
        },
        // the plugins for the glTF extensions this file uses: material variants, and its animation.
        // Add others for other extensions, like GLTFMeshOptDecodePlugin or KTX2LoadPlugin
        plugins: [new LoadingScreenPlugin({preset: 'Car paint', colors: ['#d81e2c', '#8f949c', '#2a2a2d']}), GLTFKHRMaterialVariantsPlugin, GLTFAnimationPlugin],
    })
    setupStage(viewer, {background: '#e6e2db'})

    const animation = viewer.getPlugin(GLTFAnimationPlugin)!
    animation.autoplayOnLoad = true
    const variants = viewer.getPlugin(GLTFKHRMaterialVariantsPlugin)!

    // A chronograph watch from the Khronos glTF sample assets (by Darmstadt Graphics Group, CC-BY 4.0): glass with
    // transmission, four material variants (KHR_materials_variants) and an animated second hand
    const loadStart = performance.now()
    await Promise.all([
        viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr'),
        viewer.load('https://samples.threepipe.org/khronos/ChronographWatch.glb', {autoCenter: true, autoScale: true}),
    ])
    const loadMs = Math.round(performance.now() - loadStart)

    viewer.scene.mainCamera.position.set(1.4, 1.2, 3.2)
    viewer.scene.mainCamera.target.set(0, 0, 0)
    viewer.scene.mainCamera.setDirty()
    frame(viewer, 1)

    const variantNames = () => Object.keys(variants.variants)
    const stats = modelStats(viewer)
    createExampleCard(viewer, {
        description: [
            'Loads a glTF 2.0 file (.gltf with its .bin and textures, or one .glb), the format threepipe saves too: a chronograph watch from the Khronos sample assets, with glass, an animated second hand and four colour variants.',
            'Pick a variant: the file holds the materials of all four (KHR_materials_variants). Drop a glTF/GLB file or an HDR environment on the page, or open one here.',
        ],
        actions: [
            {
                type: 'dropdown', label: 'Variant', icon: 'palette',
                children: [() => variantNames().map(label => ({label, value: label}))],
                getValue: () => variants.selectedVariant || variantNames()[0] || '',
                setValue: (v: string) => {
                    variants.selectedVariant = v
                    viewer.setDirty()
                },
            },
            {
                type: 'checkbox', label: 'Play', icon: 'play',
                getValue: () => animation.animationState === 'playing',
                setValue: (v: boolean) => v ? animation.playAnimation() : animation.pauseAnimation(),
            },
            {type: 'button', label: 'Open file…', icon: 'file-code', value: () => viewer.getPlugin(DropzonePlugin)?.promptForFile()},
            {type: 'monitor', label: 'Meshes', getValue: () => stats.meshes.toLocaleString()},
            {type: 'monitor', label: 'Triangles', getValue: () => stats.triangles.toLocaleString()},
            {type: 'monitor', label: 'Load time', getValue: () => `${loadMs} ms`},
        ],
    })

}

_testStart()
init().finally(_testFinish)
