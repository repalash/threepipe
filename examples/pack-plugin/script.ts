import {
    _testFinish, _testStart, BufferAttribute, Color, DirectionalLight2, HemisphereLight2, IObject3D, ITexture, LinearSRGBColorSpace,
    LoadingScreenPlugin, Mesh, PhysicalMaterial, PlaneGeometry, RepeatWrapping, RuntimeGeneratorPlugin, SRGBColorSpace,
    ThreeViewer, Vector3,
} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {PackPlugin} from '@threepipe/plugin-packs'

// Two packs: a kit of wood (packs/forest-wood) and a look (packs/painted). A sealed folder never changes, so neither does the
// scene when a newer version comes out.
const FOREST_WOOD = 'https://files.threepipe.org/a/58b695df259e031c/'
const PAINTED = 'https://files.threepipe.org/a/95174d8802a72962/'

// The ground: two banks and the bed of a stream between them
const bank = (x: number, z: number) => {
    const d = Math.abs(x + 0.35 * Math.sin(z * 0.8)), t = Math.min(1, Math.max(0, (d - 0.7) / 1.3))
    return -1.15 * (1 - t * t * (3 - 2 * t)) + 0.05 * Math.sin(x * 1.7 + z) * t + 0.04 * Math.sin(z * 2.3 - x) * t
}

async function makeGround(viewer: ThreeViewer) {
    const geometry = new PlaneGeometry(26, 20, 208, 120).rotateX(-Math.PI / 2), p = geometry.attributes.position, uv = geometry.attributes.uv, shade = new Float32Array(p.count * 3)
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i), y = bank(x, z), wet = Math.min(1, Math.max(0, -y * 1.1))
        p.setY(i, y)
        uv.setXY(i, x / 2.2, z / 2.2)
        shade.set([1 - 0.5 * wet, 1 - 0.5 * wet, 1 - 0.45 * wet], i * 3)
    }
    geometry.setAttribute('color', new BufferAttribute(shade, 3))
    geometry.computeVertexNormals()
    const material = new PhysicalMaterial({name: 'Forest floor', roughness: 1, metalness: 0, vertexColors: true, color: '#b3ba9e'})
    // its role: the look dresses it too, though it is of no pack
    material.userData.role = 'ground'
    const texture = async(kind: string, colorSpace: any) => {
        const t = await viewer.load<ITexture>(`https://files.threepipe.org/p/ssgi-worlds/ph/forrest_ground_01_${kind}_1k.jpg`) // Poly Haven, CC0
        if (t) Object.assign(t, {wrapS: RepeatWrapping, wrapT: RepeatWrapping, colorSpace, anisotropy: 8, needsUpdate: true})
        return t ?? null
    }
    const [map, normalMap] = await Promise.all([texture('diff', SRGBColorSpace), texture('nor_gl', LinearSRGBColorSpace)])
    Object.assign(material, {map, normalMap})
    const ground = new Mesh(geometry, material)
    ground.name = 'Ground'
    ground.receiveShadow = true
    return ground as any as IObject3D
}

async function init() {
    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        renderScale: 'auto',
        msaa: true,
        plugins: [new LoadingScreenPlugin({preset: 'Enamel pin'})],
    })
    const packs = viewer.addPluginSync(PackPlugin), generators = viewer.getPlugin(RuntimeGeneratorPlugin)!

    // the generators of a pack are code: it runs only because this page says that it trusts who made it
    await packs.add(FOREST_WOOD, {trust: true})

    const [ground] = await Promise.all([makeGround(viewer), viewer.setEnvironmentMap('https://files.threepipe.org/p/ssgi-worlds/ph/mossy_forest_1k.hdr')]) // Poly Haven, CC0
    viewer.scene.addObject(ground)
    const water = new Mesh(new PlaneGeometry(5, 20), new PhysicalMaterial({name: 'Water', color: '#24302a', roughness: 0.06, metalness: 0, transparent: true, opacity: 0.82}))
    water.rotation.x = -Math.PI / 2
    water.position.y = -0.72
    viewer.scene.addObject(water as any)

    // things are made by their name, with settings and a seed
    const things: {object: IObject3D, seed: number}[] = []
    const put = async(name: string, params: Record<string, any>, seed: number, x: number, z: number, turn = 0, lift = 0) => {
        const object = await packs.make('forest-wood/' + name, {params, seed})
        object.position.set(x, bank(x, z) + lift, z)
        object.rotation.y = turn
        object.setDirty?.()
        things.push({object, seed})
        return object
    }
    const bridge = await put('log-bridge', {span: 3.9, thickness: 0.46, sag: 0.05, moss: 0.6}, 3, 0, 0, 0.06)
    bridge.position.y = 0
    await Promise.all([
        put('fallen-log', {length: 2.6, thickness: 0.5, moss: 0.7}, 2, -3.4, -2.3, 0.5, -0.06),
        put('fallen-log', {length: 1.5, thickness: 0.13, bend: 0.9, stubs: 5, moss: 0.3}, 8, 3.1, 1.9, -0.7, -0.01),
        put('fallen-log', {length: 3.4, thickness: 0.34, moss: 0.45}, 5, 4.4, -3.2, -0.35, -0.04),
        put('tree-root', {length: 2, thickness: 0.2, forks: 3}, 4, -3.3, 1.6, 0.35),
        put('tree-root', {length: 1.5, thickness: 0.14, arch: 0.6}, 6, 3.3, -1.5, -0.9),
    ])

    const sun = new DirectionalLight2(0xffffff, 1)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.bias = -0.0004
    sun.shadow.normalBias = 0.02
    Object.assign(sun.shadow.camera, {left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 30})
    const sky = new HemisphereLight2(0xffffff, 0xffffff, 1)
    viewer.scene.addObject(sun)
    viewer.scene.addObject(sky)

    // the light belongs to the look too. Here the page sets it
    const light = (painted: boolean) => {
        sun.color.set(painted ? '#fff3e2' : '#fff0d2')
        sun.intensity = painted ? 3.2 : 3.6
        sun.position.set(5, painted ? 9 : 6, 6)
        sun.lookAt(new Vector3())
        sky.color.set(painted ? '#dfe6ff' : '#c9dcd2')
        sky.groundColor.set(painted ? '#c9b8e0' : '#4c4a34')
        sky.intensity = painted ? 1.3 : 0.25
        viewer.scene.backgroundColor = new Color(painted ? '#bfe3ee' : '#b7c4b0')
        viewer.scene.environmentIntensity = painted ? 0.35 : 1
        water.material.color.set(painted ? '#4f9fb8' : '#24302a')
    }

    const camera = viewer.scene.mainCamera
    const wide = Math.min(1, window.innerWidth / window.innerHeight), far = wide < 1 ? 1.15 + 0.6 * (1 - wide) : 1
    camera.position.set(-2.6 * far, 2.1 * far, 5.6 * far)
    camera.target.set(wide < 1 ? 0.2 : 0.75, -0.3, 0)
    camera.setDirty()

    const buttons = [...document.querySelectorAll<HTMLButtonElement>('#bar button')], looks = buttons.filter(b => b.dataset.look)
    const busy = async(work: () => Promise<unknown>) => {
        buttons.forEach(b => b.disabled = true)
        await work().finally(() => buttons.forEach(b => b.disabled = false))
        viewer.renderManager.resetShadows()
        viewer.setDirty()
    }
    const show = async(look: string) => busy(async() => {
        // all there is to it: the same logs, in another look, by the roles of their materials
        await packs.setLook(look === 'painted' ? PAINTED : undefined)
        packs.dress(ground)
        light(look === 'painted')
        looks.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.look === look)))
    })
    looks.forEach(b => b.onclick = async() => show(b.dataset.look!))
    document.getElementById('again')!.onclick = async() => busy(async() => {
        // another seed, another log of the same kind; it keeps its look
        await Promise.all(things.map(async t => generators.regenerate(t.object, {seed: t.seed += 10})))
    })
    await show('own')

    // the settings of the bridge are in the panel: what it is built of after a change is in the look too
    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(window.innerWidth > 800))
    ui.appendChild(generators.generatorUi(bridge), {expanded: true})
}

_testStart()
init().finally(_testFinish)
