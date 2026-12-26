import {environmentUrl, sourceModelUrl} from './assets.js'
import {loadThreepipe} from '../load-scripts.js'

// The live scene of "Your first viewer" (website/guide/getting-started.md): the viewer its snippet makes, nothing
// more. Keep the two in step.
export async function createDocViewer(canvas) {
    await loadThreepipe()
    const {ThreeViewer} = window.threepipe
    const viewer = new ThreeViewer({canvas})
    let model
    return {
        modelUrl: sourceModelUrl,
        async load(url) {
            await viewer.setEnvironmentMap(environmentUrl)
            model = await viewer.load(url, {autoCenter: true, autoScale: true})
            if (!model) throw new Error('Cannot load ' + url)
        },
        setActive(active) {
            viewer.enabled = active
        },
        setLamp(lit) {
            const opal = model?.getObjectByName('Opal')
            if (!opal?.material) return
            opal.material.emissiveIntensity = lit ? 4.2 : 0
            opal.material.setDirty()
        },
        dispose() {
            viewer.dispose()
        },
    }
}
