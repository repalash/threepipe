import {
    _testFinish,
    _testStart,
    Box3B,
    CameraView,
    CanvasTexture,
    Color,
    LoadingScreenPlugin,
    Raycaster,
    SRGBColorSpace,
    ThreeViewer,
    Vector2,
    Vector3,
} from 'threepipe'
import {GaussianSplattingPlugin, ISplatObject, setupSplatObject, spark} from '@threepipe/plugin-gaussian-splatting'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'

const {dyno} = spark

/** The splat, change the URL here to host it elsewhere: Spark sample, MIT License */
const PENGUIN_URL = 'https://sparkjs.dev/assets/splats/penguin.spz'

const REVEAL_SECONDS = 2.2
const RIPPLE_SECONDS = 2.5

const viewer = new ThreeViewer({
    canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    renderScale: 'auto',
    plugins: [LoadingScreenPlugin],
})
viewer.addPluginSync(GaussianSplattingPlugin)
viewer.scene.setBackgroundColor('#ffffff') // multiplies the background image
viewer.scene.background = gradientTexture('#2a3550', '#0b0c12')

// region effect: uniforms and the shader, a Spark world modifier (the splats in world space, after the object transform)

const uReveal = dyno.dynoFloat(0) // 0: hidden, 1: all shown, swept from the bottom up
const uMinY = dyno.dynoFloat(-1)
const uMaxY = dyno.dynoFloat(1)
const uRippleCenter = dyno.dynoVec3(new Vector3())
const uRippleTime = dyno.dynoFloat(1000) // seconds since the click
const uWave = dyno.dynoFloat(0) // time of the text wave, 0 when off

/**
 * The reveal sweep and the ripple, for each splat: `center`, `scales` and `rgba` of Spark's `Gsplat`.
 * @param wave - also wave along x (for the text)
 */
function effectModifier(wave: boolean) {
    return dyno.dynoBlock({gsplat: dyno.Gsplat}, {gsplat: dyno.Gsplat}, ({gsplat}) => {
        const d = new dyno.Dyno({
            inTypes: {gsplat: dyno.Gsplat, reveal: 'float', minY: 'float', maxY: 'float', rc: 'vec3', rt: 'float', wave: 'float'},
            outTypes: {gsplat: dyno.Gsplat},
            statements: ({inputs, outputs}) => dyno.unindentLines(`
                ${outputs.gsplat} = ${inputs.gsplat};
                vec3 p = ${inputs.gsplat}.center;

                // reveal: below the sweep the splats are shown, at it they grow and glow
                float h = clamp((p.y - ${inputs.minY}) / max(1e-5, ${inputs.maxY} - ${inputs.minY}), 0.0, 1.0);
                float sweep = ${inputs.reveal} * 1.25 - 0.1;
                float shown = smoothstep(sweep + 0.02, sweep - 0.06, h);
                float rim = exp(-pow((h - sweep) / 0.035, 2.0)) * step(${inputs.reveal}, 0.999);
                ${outputs.gsplat}.scales *= shown;
                ${outputs.gsplat}.rgba.rgb += vec3(0.35, 0.75, 1.0) * rim * 1.5;

                // ripple: a ring that grows from the click point, pushes the splats out and lights them
                float t = ${inputs.rt};
                float dist = distance(p, ${inputs.rc});
                // 0.5 units per second (the penguin is about 1.2 high), fading over the 2.5 seconds
                float ring = exp(-pow((dist - t * 0.5) / 0.08, 2.0)) * exp(-t * 0.9);
                vec3 dir = dist > 1e-5 ? (p - ${inputs.rc}) / dist : vec3(0.0, 1.0, 0.0);
                p += dir * ring * 0.06;
                ${outputs.gsplat}.rgba.rgb += vec3(1.0, 0.55, 0.85) * ring * 1.2;
                ${wave ? `p.y += sin(p.x * 6.0 - ${inputs.wave} * 3.0) * 0.04 * step(0.0001, ${inputs.wave});` : ''}

                ${outputs.gsplat}.center = p;
            `),
        })
        return {gsplat: d.apply({gsplat, reveal: uReveal, minY: uMinY, maxY: uMaxY, rc: uRippleCenter, rt: uRippleTime, wave: uWave}).gsplat}
    })
}

// endregion

const objects: ISplatObject[] = []
let revealStart = -1 // performance.now() of the start of the reveal, -1 when done
let rippleStart = -1
let waveTime = 0
const chkWave = document.getElementById('chk-wave') as HTMLInputElement
const statEffect = document.getElementById('stat-effect')!

/** Animate while an effect runs: update the uniforms, mark the splats changed, render the next frame; then stop */
viewer.addEventListener('preFrame', (e) => {
    const now = performance.now()
    let active = false
    if (revealStart >= 0) {
        const t = Math.min(1, (now - revealStart) / 1000 / REVEAL_SECONDS)
        uReveal.value = t
        if (t >= 1) revealStart = -1
        active = true
    }
    if (rippleStart >= 0) {
        const t = (now - rippleStart) / 1000
        uRippleTime.value = t
        if (t > RIPPLE_SECONDS) {
            rippleStart = -1
            uRippleTime.value = 1000
        }
        active = true
    }
    if (chkWave.checked) {
        waveTime += Math.min(0.05, (e.deltaTime ?? 16) / 1000)
        uWave.value = waveTime
        active = true
    } else if (uWave.value !== 0) {
        uWave.value = 0
        active = true
    }
    statEffect.textContent = [revealStart >= 0 && 'reveal', rippleStart >= 0 && 'ripple', chkWave.checked && 'wave'].filter(Boolean).join(', ') || 'none (idle)'
    if (!active) return
    // Spark generates the splats again when a splat object's version changes; setDirty renders the next frame too
    for (const o of objects) o.updateVersion()
    viewer.setDirty()
})

function replayReveal() {
    uReveal.value = 0
    revealStart = performance.now()
    viewer.setDirty()
}

// click: raycast the splats (Spark's raycast) and start a ripple at the hit
const raycaster = new Raycaster()
const pointer = new Vector2()
const canvas = viewer.canvas
let down: [number, number] | undefined
canvas.addEventListener('pointerdown', e => down = [e.clientX, e.clientY])
canvas.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return // a drag orbits
    const rect = canvas.getBoundingClientRect()
    pointer.set((e.clientX - rect.left) / rect.width * 2 - 1, -(e.clientY - rect.top) / rect.height * 2 + 1)
    raycaster.setFromCamera(pointer, viewer.scene.mainCamera)
    const hit = raycaster.intersectObjects(objects, false)[0]
    if (!hit) return
    uRippleCenter.value.copy(hit.point)
    rippleStart = performance.now()
    viewer.setDirty()
})
document.getElementById('btn-reveal')!.addEventListener('click', replayReveal)
chkWave.addEventListener('change', () => viewer.setDirty())
window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement) return
    if (e.key === 'r' || e.key === 'R') replayReveal()
})

async function init() {
    const penguin = await viewer.load<ISplatObject>(PENGUIN_URL, {autoCenter: true, autoScale: true, autoScaleRadius: 1})
    if (!penguin) return
    await penguin._loadingPromise
    penguin.position.y -= 0.25
    penguin.setDirty?.()

    // "threepipe" in splats, above the penguin
    // one splat per pixel of the text drawn in a canvas (`rgb` is the color of the splats)
    const text = setupSplatObject(spark.textSplats({text: 'threepipe', font: 'Arial, sans-serif', fontSize: 72, rgb: new Color('#9cc3ff')}))
    text.name = 'threepipe text'
    await text._loadingPromise // Spark initializes the splats of a SplatMesh made in code asynchronously
    text.computeBoundingBox!()
    const size = text.boundingBox!.getSize(new Vector3())
    text.scale.setScalar(1.6 / Math.max(1e-6, size.x))
    text.position.set(0, 1.05, 0)
    viewer.scene.addObject(text)

    objects.push(penguin, text)
    penguin.worldModifier = effectModifier(false)
    text.worldModifier = effectModifier(true)
    penguin.updateGenerator()
    text.updateGenerator()

    // the height range of the reveal: both objects, in world space
    const box = new Box3B().expandByObject(penguin, true, true).expandByObject(text, true, true)
    uMinY.value = box.min.y
    uMaxY.value = box.max.y

    const camera = viewer.scene.mainCamera
    const view = portraitView('Penguin', new Vector3(0, 0.3, 3.4), new Vector3(0, 0.2, 0))
    camera.position.copy(view.position)
    camera.target.copy(view.target)
    camera.setDirty()
    replayReveal()

    const ui = viewer.addPluginSync(TweakpaneUiPlugin)
    ui.setupPluginUi(GaussianSplattingPlugin)
}

/**
 * A radial gradient image, for the scene background
 */
function gradientTexture(inner: string, outer: string) {
    const c = document.createElement('canvas')
    c.width = c.height = 512
    const ctx = c.getContext('2d')!
    const g = ctx.createRadialGradient(256, 200, 0, 256, 256, 400)
    g.addColorStop(0, inner)
    g.addColorStop(1, outer)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 512, 512)
    const texture = new CanvasTexture(c)
    texture.colorSpace = SRGBColorSpace
    return texture
}

/**
 * A camera view that fits a portrait screen (a phone) too: the camera moves back so the subject fits the width, and
 * looks a little lower so the subject is above the card at the bottom of the page.
 */
function portraitView(name: string, position: Vector3, target: Vector3) {
    const aspect = viewer.canvas.clientWidth / Math.max(1, viewer.canvas.clientHeight)
    if (aspect < 1) {
        const k = Math.min(2.2, 1.15 / aspect)
        const offset = position.clone().sub(target)
        target = target.clone()
        target.y -= offset.length() * 0.12 * (k - 1)
        position = offset.multiplyScalar(k).add(target)
    }
    return new CameraView(name, position, target)
}

_testStart()
init().finally(_testFinish)
