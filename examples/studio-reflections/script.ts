import {
    _testFinish, _testStart, DirectionalLight2, IObject3D, ThreeViewer, Vector3,
    LoadingScreenPlugin,
} from 'threepipe'
import {AdvancedGroundPlugin} from '@threepipe/webgi-plugins'

// Drag this value in the playground or use the slider under the car.
const roughness = 0.18

async function init() {
    const viewer = new ThreeViewer({
        canvas: document.querySelector('canvas')!,
        plugins: [new LoadingScreenPlugin({preset: 'Black glass', colors: ['#d5dade', '#8d979f', '#c0322a']})],
        renderScale: 'auto',
        maxRenderScale: 2,
        rgbm: false,
    })
    viewer.scene.backgroundColor = null
    const ground = viewer.addPluginSync(AdvancedGroundPlugin)
    ground.bakedShadows = true
    ground.shadowBaker!.maxFrameNumber = 32
    ground.groundReflection = true
    ground.physicalReflections = true
    ground.material!.color!.set(0x4e3424)
    ground.material!.transparent = true
    ground.material!.opacity = 0.96
    ground.material!.metalness = 0.3
    ground.size = 14

    const slider = document.querySelector<HTMLInputElement>('#roughness')!
    const reflect = document.querySelector<HTMLInputElement>('#reflect')!
    slider.defaultValue = String(roughness)
    function update() {
        ground.groundReflection = reflect.checked
        ground.material!.roughness = slider.valueAsNumber
        ground.material!.setDirty()
        document.querySelector('output')!.value = slider.valueAsNumber.toFixed(2)
        viewer.setDirty()
    }
    slider.oninput = reflect.oninput = update
    document.querySelector('form')!.onreset = () => {
        // Form values change after the reset event. Notify the playground too.
        requestAnimationFrame(() => slider.dispatchEvent(new Event('input', {bubbles: true})))
    }
    update()

    // The homepage's studio light and coupe (website/.vitepress/theme/home/assets.js)
    await viewer.setEnvironmentMap('https://files.threepipe.org/a/db7d18dc4fac0e5a/studio.hdr')
    const car = await viewer.load<IObject3D>('https://files.threepipe.org/a/91c98bcdd5ad51e0/coupe.glb')
    if (!car) return
    const camera = viewer.scene.mainCamera
    camera.fov = 28
    viewer.scene.environmentRotation.y = -0.34
    viewer.scene.environmentIntensity = 0.78
    const key = viewer.scene.addObject(new DirectionalLight2(0xffd3a2, 2.5))
    key.position.set(2, 5, 3)
    key.lookAt(0, 0, 0)
    key.castShadow = true
    key.shadowFrustum = 5
    key.shadow.normalBias = 0.004
    car.traverse(part => {
        if (part.isMesh) part.castShadow = true
    })

    camera.target.set(-0.17, 0.49, 0.17)
    const eye = new Vector3(0.88, 0.085, 1)
    function fit() {
        const distance = Math.max(5.8, 9.8 / camera.aspect)
        camera.position.copy(eye.setLength(distance)).add(camera.target)
        camera.lookAt(camera.target)
        camera.setDirty()
    }
    fit()
    viewer.renderManager.addEventListener('resize', fit)
}

_testStart()
init().finally(_testFinish)
