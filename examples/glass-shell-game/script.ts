import {
    _testFinish,
    _testStart,
    CanvasTexture,
    DirectionalLight2,
    GBufferPlugin,
    LatheGeometry,
    LoadingScreenPlugin,
    MathUtils,
    Mesh,
    PhysicalMaterial,
    PlaneGeometry,
    ProgressivePlugin,
    Raycaster,
    RepeatWrapping,
    SphereGeometry,
    SRGBColorSpace,
    SSAAPlugin,
    ThreeViewer,
    TransmissionPlugin,
    Vector2,
} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {createExampleCard} from '../examples-utils/example-card.js'

// A shell game with frosted glass cups: watch the ball, the cups shuffle, click the cup that has it. The ball shows
// through the rough glass as a blur (TransmissionPlugin, depth-aware blur: sharper where the ball is close to the
// wall); Frost sets how rough the cups are, so how hard the game is. Each round shuffles faster.
// Real size in metres: cups 11 cm high on a table.

const CUP_X = [-0.13, 0, 0.13] // the three places on the table
const CUP_HEIGHT = 0.11
const BALL_RADIUS = 0.024
const CUP_RIM = 0.046 // the radius of a cup at its rim, its widest

const game = {
    frost: 0.35,
    score: 0,
    round: 0,
    best: 0,
}

type Phase = 'idle' | 'busy' | 'guess'
let phase: Phase = 'idle'

async function init() {
    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: true,
        renderScale: 'auto',
        // GBufferPlugin: the depth of the opaque scene, for the depth-aware blur and the refraction models
        // ProgressivePlugin and SSAAPlugin: jittered frames that add up while the camera is still (sampled rough glass)
        plugins: [new LoadingScreenPlugin({preset: 'Pearl'}), GBufferPlugin, ProgressivePlugin, SSAAPlugin],
    })
    const transmission = viewer.addPluginSync(new TransmissionPlugin(true, {load: async() => import('three-mesh-bvh')}))

    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr', {setBackground: false})
    viewer.scene.envMapIntensity = 0.6
    viewer.scene.backgroundColor?.set(0x1d140f)

    // the table: green felt with a fine weave, something for the frosted glass to blur
    const table = new Mesh(new PlaneGeometry(4, 3), new PhysicalMaterial({map: feltTexture(), roughness: 0.9}))
    table.name = 'table'
    table.rotation.x = -Math.PI / 2
    table.receiveShadow = true
    viewer.scene.addObject(table, {autoScale: false, autoCenter: false})

    const sun = new DirectionalLight2(0xfff1e0, 2.5)
    sun.name = 'light'
    sun.position.set(0.4, 1, 0.6)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.camera.left = sun.shadow.camera.bottom = -0.4
    sun.shadow.camera.right = sun.shadow.camera.top = 0.4
    sun.shadow.camera.near = 0.1
    sun.shadow.camera.far = 3
    sun.shadow.bias = -0.0005
    sun.shadow.radius = 4
    viewer.scene.addObject(sun, {autoScale: false, autoCenter: false})

    const ball = new Mesh(new SphereGeometry(BALL_RADIUS, 48, 32), new PhysicalMaterial({color: 0xe8322a, roughness: 0.25, clearcoat: 1}))
    ball.name = 'ball'
    ball.castShadow = true
    ball.position.set(CUP_X[1], BALL_RADIUS, 0)
    viewer.scene.addObject(ball, {autoScale: false, autoCenter: false})

    // the cups, upside down: closed glass solids with 6 mm walls (the volume thickness), so the refraction is that of
    // a real wall; the same material for the three
    const cupMaterial = new PhysicalMaterial({
        color: 0xffffff,
        transmission: 1,
        roughness: game.frost,
        ior: 1.5,
        thickness: 0.006,
        metalness: 0,
    })
    cupMaterial.name = 'frosted glass'
    const cupGeometry = cupLathe()
    const cups = CUP_X.map((x, i) => {
        const cup = new Mesh(cupGeometry, cupMaterial)
        cup.name = 'cup ' + (i + 1)
        cup.position.set(x, 0, 0)
        cup.castShadow = false // three.js shadow maps are opaque: glass would cast a black shadow
        return viewer.scene.addObject(cup, {autoScale: false, autoCenter: false})
    })
    let ballCup = 1 // the cup the ball is under

    const camera = viewer.scene.mainCamera
    camera.fov = 32
    camera.target.set(0, 0.04, 0)
    // from the front and above, far enough that the three cups fit across the horizontal field of view (narrow on a
    // portrait canvas, a phone)
    const halfWidth = CUP_X[2] + CUP_RIM + 0.03 // the outer cups and a margin
    const vFov = MathUtils.degToRad(camera.fov)
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect)
    const distance = Math.max(0.68, halfWidth / Math.tan(hFov / 2))
    camera.position.set(0, 0.28, 0.62).normalize().multiplyScalar(distance).add(camera.target)
    camera.setDirty()
    const controls = camera.controls as any
    if (controls) {
        controls.minPolarAngle = 0.5
        controls.maxPolarAngle = 1.35
        controls.minAzimuthAngle = -0.7
        controls.maxAzimuthAngle = 0.7
        controls.minDistance = 0.35
        controls.maxDistance = Math.max(1.2, distance * 1.5)
    }

    // region Animation

    // runs `step(t)` for t from 0 to 1 over `seconds`, one step a frame
    function animate(seconds: number, step: (t: number) => void) {
        return new Promise<void>(resolve => {
            const start = performance.now()
            const frame = () => {
                const t = Math.min(1, (performance.now() - start) / (seconds * 1000))
                step(t)
                viewer.setDirty()
                if (t < 1) requestAnimationFrame(frame)
                else resolve()
            }
            requestAnimationFrame(frame)
        })
    }
    const ease = (t: number) => t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2
    const wait = async(seconds: number) => new Promise(resolve => setTimeout(resolve, seconds * 1000))

    async function lift(i: number, up: boolean) {
        const cup = cups[i]
        const from = cup.position.y, to = up ? 0.09 : 0
        await animate(0.35, t => {
            cup.position.y = from + (to - from) * ease(t)
            cup.setDirty?.()
        })
    }

    // two cups trade places along arcs, one passing in front of the other; the ball follows its cup
    async function swap(a: number, b: number, seconds: number) {
        const cupA = cups[a], cupB = cups[b]
        const xa = cupA.position.x, xb = cupB.position.x
        const depth = 0.07 + Math.abs(xa - xb) * 0.2
        await animate(seconds, t => {
            const e = ease(t), arc = Math.sin(Math.PI * e) * depth
            cupA.position.set(xa + (xb - xa) * e, 0, arc)
            cupB.position.set(xb + (xa - xb) * e, 0, -arc)
            cupA.setDirty?.()
            cupB.setDirty?.()
            const under = cups[ballCup]
            ball.position.set(under.position.x, BALL_RADIUS, under.position.z)
        })
        // the cups array follows the places on the table: cups[i] is at CUP_X[i]
        ;[cups[a], cups[b]] = [cups[b], cups[a]]
        if (ballCup === a) ballCup = b
        else if (ballCup === b) ballCup = a
    }

    // endregion

    // region Game

    async function play() {
        if (phase === 'busy') return
        phase = 'busy'
        game.round++
        status('Watch the ball…')
        // show where the ball is
        await lift(ballCup, true)
        await wait(0.6)
        await lift(ballCup, false)
        // shuffle: more and faster swaps each round
        const swaps = 5 + game.round * 2
        const seconds = Math.max(0.22, 0.6 - game.round * 0.05)
        for (let k = 0; k < swaps; k++) {
            const a = Math.floor(Math.random() * 3)
            const b = (a + 1 + Math.floor(Math.random() * 2)) % 3
            await swap(a, b, seconds)
        }
        phase = 'guess'
        status('Where is the ball? Click a cup.')
    }

    async function guess(i: number) {
        if (phase !== 'guess') return
        phase = 'busy'
        const right = i === ballCup
        await lift(i, true)
        if (!right) await lift(ballCup, true)
        if (right) {
            game.score++
            game.best = Math.max(game.best, game.score)
            status(`Found it! Round ${game.round + 1} is faster. Press Play.`)
        } else {
            status(`Missed: it was under the other cup. Score ${game.score}. Press Play to start again.`)
            game.score = 0
            game.round = 0
        }
        await wait(0.9)
        await Promise.all([lift(i, false), right ? Promise.resolve() : lift(ballCup, false)])
        phase = 'idle'
    }

    // a click (not a drag of the camera) on a cup
    const raycaster = new Raycaster()
    const down = new Vector2()
    const canvas = viewer.canvas
    canvas.addEventListener('pointerdown', e => down.set(e.clientX, e.clientY))
    canvas.addEventListener('pointerup', e => {
        if (down.distanceTo(new Vector2(e.clientX, e.clientY)) > 5) return
        const rect = canvas.getBoundingClientRect()
        const ndc = new Vector2((e.clientX - rect.left) / rect.width * 2 - 1, -(e.clientY - rect.top) / rect.height * 2 + 1)
        raycaster.setFromCamera(ndc, camera)
        const hit = raycaster.intersectObjects(cups, false)[0]
        if (hit) guess(cups.indexOf(hit.object as typeof cups[number]))
    })

    function setFrost() {
        cupMaterial.roughness = game.frost
        cupMaterial.setDirty()
    }

    // endregion

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(false))
    ui.setupPluginUi(TransmissionPlugin)

    const statusElement = document.createElement('div')
    statusElement.style.cssText = 'font-size: 13px; line-height: 1.45; font-weight: 500;'
    const status = (text: string) => statusElement.textContent = text
    status('Press Play, watch the ball under the frosted cups, then click the cup that has it.')

    createExampleCard(viewer, {
        description: [
            'A shell game with frosted glass cups. The ball shows through the rough glass as a blur, sharper where it is close to the wall.',
            'Frost sets how rough the cups are: more frost hides the ball, less is easier. Each round shuffles faster.',
        ],
        actions: [
            {type: 'button', label: 'Play', icon: 'play', value: async() => play()},
            {type: 'slider', label: 'Frost', property: [game, 'frost'], bounds: [0, 1], stepSize: 0.01, onChange: setFrost},
            {type: 'monitor', label: 'Score', getValue: () => String(game.score)},
            {type: 'monitor', label: 'Best', getValue: () => String(game.best)},
            {type: 'checkbox', label: 'Better glass', property: [transmission, 'enabled']},
        ],
        content: statusElement,
    })
}

/**
 * An upside-down cup as a closed solid, around the y axis: the profile walks the outer wall from the top (the base of
 * the cup) down to the rim, then the inner wall back up. Walls 6 mm, the top (the base) 10 mm.
 */
function cupLathe() {
    const wall = 0.006, base = 0.01, top = 0.034, rim = CUP_RIM
    const points = [
        [0, CUP_HEIGHT], [top - 0.004, CUP_HEIGHT], [top, CUP_HEIGHT - 0.004], // the base, rounded at its edge
        [rim, 0.003], [rim - 0.001, 0], [rim - wall + 0.001, 0], [rim - wall, 0.003], // outer wall, round rim
        [top - wall, CUP_HEIGHT - base], [0, CUP_HEIGHT - base], // inner wall, inner ceiling
    ].map(([r, y]) => new Vector2(r, y))
    // the profile runs from the axis back to the axis: three.js lathes it with the faces outwards when it is
    // reversed (the solid on the left of the walk)
    // LatheGeometry's own normals: smooth across its seam (computeVertexNormals would crease it, a line facing the
    // camera that the rough glass shows)
    return new LatheGeometry(points.reverse(), 96)
}

/** Green felt with a fine weave and a faint grid of lines, so the frosted glass has something to blur */
function feltTexture() {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 512
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#1f6a45'
    ctx.fillRect(0, 0, 512, 512)
    for (let y = 0; y < 512; y += 4) for (let x = 0; x < 512; x += 4) {
        ctx.fillStyle = (x + y) / 4 % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.07)'
        ctx.fillRect(x, y, 4, 4)
    }
    ctx.strokeStyle = 'rgba(240, 220, 160, 0.55)'
    ctx.lineWidth = 3
    for (let i = 0; i <= 512; i += 128) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke()
        ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke()
    }
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    texture.wrapS = texture.wrapT = RepeatWrapping
    texture.repeat.set(10, 7.5)
    texture.anisotropy = 8
    return texture
}

_testStart()
init().finally(_testFinish)
