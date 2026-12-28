import {
    ACESFilmicToneMapping, Color, DirectionalLight2, GBufferPlugin, GLTFMeshOptDecodePlugin, HemisphereLight2, PCFSoftShadowMap, ProgressivePlugin, RuntimeGeneratorPlugin, SSAAPlugin, SSAOPlugin,
    ThreeViewer, TonemapPlugin, Vector3,
} from 'threepipe'
import {BloomPlugin, DepthOfFieldPlugin} from '@threepipe/webgi-plugins'
import {curve, sharpBand} from '../looklab/picture.js'
import {STRENGTH, SUN} from '../looklab/style.js'

// The look lab's light, tone curve, glow and blur (looklab/script.ts), all of the look or none of it.

export type Made = Awaited<ReturnType<typeof makeViewer>>
export async function makeViewer(canvas: HTMLCanvasElement, phone: boolean, frames: number) {
    const viewer = new ThreeViewer({
        canvas, msaa: true, renderScale: Math.min(phone ? 1.5 : 2, devicePixelRatio),
        plugins: [GLTFMeshOptDecodePlugin, GBufferPlugin, SSAOPlugin, ProgressivePlugin, SSAAPlugin, BloomPlugin, DepthOfFieldPlugin],
    })
    viewer.renderManager.stableNoise = true
    viewer.renderManager.renderer.shadowMap.type = PCFSoftShadowMap
    // a phone or a tablet: images over 1024 px scaled down on upload (../script.ts: the 2k maps ran phones out of memory)
    const small = () => { const caps = viewer.renderManager.webglRenderer.capabilities; if (matchMedia('(pointer: coarse)').matches) caps.maxTextureSize = Math.min(1024, caps.maxTextureSize) }
    small()
    viewer.scene.setBackgroundColor('#abb9c5')
    viewer.addPluginSync(RuntimeGeneratorPlugin).trustedUrls.push(new URL('../../../generators/dist/', import.meta.url).href)
    const VENICE = 'https://samples.threepipe.org/minimal/venice_sunset_1k.hdr'
    void viewer.setEnvironmentMap(VENICE).catch(e => console.warn('environment', e))
    // (a tablet short of memory takes the graphics away and gives them back: three.js draws all pictures from their sources again, but the
    // sky's light was worked out on the card, and the size a picture may have is as large as the card's again)
    canvas.addEventListener('webglcontextrestored', () => {
        small()
        const was = viewer.scene.environment
        void viewer.assetManager.importer.importSingle(VENICE, {forceImport: true}).then(t => { if (t) { viewer.scene.environment = t as any; was?.dispose() } viewer.renderManager.resetShadows(); viewer.setDirty() }).catch((e: unknown) => console.warn('environment', e))
    })
    const ssao = viewer.getPlugin(SSAOPlugin)!, bloom = viewer.getPlugin(BloomPlugin)!, dof = viewer.getPlugin(DepthOfFieldPlugin)!, tonemap = viewer.getPlugin(TonemapPlugin)!
    viewer.getPlugin(ProgressivePlugin)!.maxFrameCount = frames
    tonemap.toneMapping = ACESFilmicToneMapping
    const tone = curve(viewer), band = sharpBand(dof as any)
    const sun = new DirectionalLight2('#fff3e2', 5), sky = new HemisphereLight2('#b4c0ff', '#a89cd8', 1.35)
    sun.castShadow = true
    sun.shadowMapSize.setScalar(phone ? 2048 : 4096)
    sun.shadowNear = 1
    sun.shadowFar = 160
    sun.shadow.bias = -0.0002
    sun.shadow.normalBias = 0.02
    viewer.scene.addObject(sun, {addToRoot: true})
    viewer.scene.addObject(sky, {addToRoot: true})

    /** the look, or the game as it was before it; the sharp part reaches `size` metres round the piece */
    const setLook = (on: boolean, centre: Vector3, size: number) => {
        const k = on ? 1 : 0, pick = <V>(a: V, b: V) => on ? b : a
        for (const s of Object.values(STRENGTH)) s.value = k
        sky.color.copy(new Color(pick('#d5e6ff', '#b4c0ff')))
        sky.groundColor.copy(new Color(pick('#c6ad90', '#a89cd8')))
        sky.intensity = pick(1.02, 1.35)
        viewer.scene.environmentIntensity = pick(0.3, 0.12)
        sun.color.copy(new Color(pick('#ffe4bf', '#fff3e2')))
        sun.intensity = pick(4.6, 5)
        SUN.value = (sun.color.r * 0.2126 + sun.color.g * 0.7152 + sun.color.b * 0.0722) * sun.intensity
        tone.value = k
        Object.assign(tonemap, {exposure: pick(1.05, 1.08), saturation: 0.95, contrast: 1.04})
        Object.assign(bloom.pass, {intensity: pick(0.1, 0.22), threshold: pick(1.6, 0.92)})
        Object.assign(ssao.pass!, {intensity: pick(0.45, 0.3), occlusionWorldRadius: 1.1, falloff: 1.3, numSamples: 11})
        dof.enabled = on && !made.light
        band.value = size * 1.25 + 0.8
        Object.assign(dof.pass, {depthRange: size * 0.7 + 0.8, nearBlurScale: 0.45, farBlurScale: 0.3})
        dof.setFocalPoint(centre, false)
        sun.position.copy(centre).addScaledVector(new Vector3(-0.6, 0.7, -0.52).normalize(), 80)
        sun.lookAt(centre)
        sun.shadowFrustum = size * 2.6 + 8
        viewer.renderManager.resetShadows()
        viewer.setDirty()
    }
    const made = {viewer, setLook, sun, sky, dof, /** how far each side of the focus stays sharp (metres); setLook sets it */ band, /** the largest shadow map for this device */ shadows: phone ? 2048 : 4096, /** a lighter picture: no blur (items/strength.ts) */ light: false}
    return made
}
