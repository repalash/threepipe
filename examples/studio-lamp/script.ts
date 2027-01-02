import {_testFinish, _testStart, IObject3D, PhysicalMaterial, ThreeViewer, LoadingScreenPlugin} from 'threepipe'
import {BloomPlugin} from '@threepipe/webgi-plugins'

async function init() {
    const viewer = new ThreeViewer({
        canvas: document.querySelector('canvas')!,
        renderScale: 'auto',
        maxRenderScale: 1.5,
        rgbm: false,
        plugins: [new LoadingScreenPlugin({preset: 'Gold', colors: ['#d8281e', '#f2b04a', '#7a130d']}), BloomPlugin],
    })
    viewer.scene.backgroundColor = null
    // The homepage's studio light and lamp (website/.vitepress/theme/home/assets.js)
    await viewer.setEnvironmentMap('https://files.threepipe.org/a/db7d18dc4fac0e5a/studio.hdr')
    const lamp = await viewer.load<IObject3D>('https://files.threepipe.org/a/91c98bcdd5ad51e0/lamp.glb', {autoCenter: true, autoScale: true})
    if (!lamp) return

    const diffuser = lamp.getObjectByName('Opal')!.material as PhysicalMaterial
    const enamel = lamp.getObjectByName('Enamel')!.material as PhysicalMaterial
    const intensity = diffuser.emissiveIntensity
    const light = document.querySelector<HTMLInputElement>('#light')!
    const color = document.querySelector<HTMLInputElement>('#color')!
    color.defaultValue = '#' + enamel.color.getHexString()
    function update() {
        diffuser.emissiveIntensity = light.checked ? intensity : 0
        enamel.color.set(color.value)
        diffuser.setDirty()
        enamel.setDirty()
        viewer.setDirty()
    }
    light.oninput = color.oninput = update
    document.querySelector('form')!.onreset = () => requestAnimationFrame(update)
    update()
}

_testStart()
init().finally(_testFinish)
