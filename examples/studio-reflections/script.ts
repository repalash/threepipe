import {
    _testFinish, _testStart, Box3, IObject3D, ThreeViewer, Vector3,
} from 'threepipe'
import {AdvancedGroundPlugin} from '@threepipe/webgi-plugins'

// Drag this value in the playground or use the slider under the car.
const roughness = 0.18

async function init() {
    const viewer = new ThreeViewer({
        canvas: document.querySelector('canvas')!,
        renderScale: 'auto',
        maxRenderScale: 1.5,
        rgbm: false,
    })
    viewer.scene.backgroundColor = null
    const ground = viewer.addPluginSync(AdvancedGroundPlugin)
    ground.bakedShadows = false
    ground.groundReflection = true
    ground.physicalReflections = false
    ground.material!.color.set(0x201b18)
    ground.material!.transparent = true
    ground.material!.opacity = 0.85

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

    const assets = 'https://files.threepipe.org/a/db7d18dc4fac0e5a/'
    await viewer.setEnvironmentMap(assets + 'studio.hdr')
    const car = await viewer.load<IObject3D>(assets + 'coupe.glb')
    if (!car) return
    const camera = viewer.scene.mainCamera
    camera.fov = 28
    const bounds = new Box3().setFromObject(car)
    bounds.getCenter(camera.target)
    const size = bounds.getSize(new Vector3())
    const eye = new Vector3(1.14, 0.23, 1)
    function fit() {
        const width = Math.hypot(size.x, size.z)
        const height = Math.max(width / camera.aspect, size.y + width * 0.25)
        const distance = 0.55 * height / Math.tan((camera.fov ?? 28) * Math.PI / 360) + size.z / 2
        camera.position.copy(eye.setLength(distance)).add(camera.target)
        camera.lookAt(camera.target)
        camera.setDirty()
    }
    fit()
    viewer.renderManager.addEventListener('resize', fit)
}

_testStart()
init().finally(_testFinish)
