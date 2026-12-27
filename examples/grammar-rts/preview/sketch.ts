import {_testFinish, _testStart, AgXToneMapping, Box3, Color, DirectionalLight2, IObject3D, Mesh, PCFSoftShadowMap, PhysicalMaterial, PlaneGeometry, RuntimeGeneratorPlugin, ThreeViewer, TonemapPlugin, Vector3} from 'threepipe'
import {BUILDINGS, type BuildingType, lotOf} from '../sim/defs.js'

// Gablecrown's buildings on a small street, each drawn by how finished it is (generators/src/lib/grammar/sketch.ts):
// "Finished or sketch" shows the final ones as made and the others in paper and ink. ?show=auto|sketch|block|full

const GENERATORS = new URL('../../../generators/dist/', import.meta.url).href
const SHOWS = {auto: 'Finished or sketch', sketch: 'All sketches', block: 'All blocks', full: 'As built today'} as const
/** what stands where: rows from the front, each a building and its age */
const ROWS: [BuildingType, number][][] = [
    [['house', 0], ['house', 1], ['market', 1], ['smithy', 1]],
    [['granary', 0], ['hall', 1], ['barracks', 1], ['tower', 1]],
    [['lumber', 0], ['stable', 2], ['house', 2], ['workshop', 2]],
]

async function init() {
    const viewer = new ThreeViewer({canvas: document.getElementById('mcanvas') as HTMLCanvasElement, msaa: true, renderScale: 'auto'})
    viewer.scene.setBackgroundColor('#bfdcf5')
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
    viewer.scene.environmentIntensity = 1.1
    const tonemap = viewer.getPlugin(TonemapPlugin)!
    tonemap.toneMapping = AgXToneMapping
    tonemap.exposure = 1.35
    tonemap.saturation = 1.35
    const sun = viewer.scene.addObject(new DirectionalLight2(0xffffff, 3.2), {addToRoot: true})
    viewer.renderManager.renderer.shadowMap.type = PCFSoftShadowMap
    const ground = new Mesh(new PlaneGeometry(400, 400), new PhysicalMaterial({color: new Color('#a9c77f'), roughness: 1}))
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -0.03
    ground.receiveShadow = true
    viewer.scene.addObject(ground, {addToRoot: true})
    const generators = viewer.addPluginSync(RuntimeGeneratorPlugin)
    generators.trustedUrls.push(GENERATORS)

    const info = document.getElementById('info')!, modes = document.getElementById('modes')!
    const placed: {object: IObject3D, tag: HTMLElement, name: string, top: number}[] = []
    let z = 0
    for (const row of ROWS) {
        const lots = row.map(([t]) => lotOf(t)), deep = Math.max(...lots.map(l => l[1])), wide = lots.reduce((s, l) => s + l[0] + 3, -3)
        let x = wide / 2
        for (const [i, [type, age]] of row.entries()) {
            const [w, d] = lots[i], url = GENERATORS + 'model-grammar-' + BUILDINGS[type].grammar + '.js'
            const {generator} = await generators.module(url)
            const params: Record<string, number | string> = {width: w, depth: d, show: 'block'}
            if (generator.params.Age) params.Age = age
            const object = await viewer.load<IObject3D>(url, {fileExtension: 'tpgen', seed: 3 + i, params})
            if (!object) continue
            object.position.add(new Vector3(x - w / 2, 0, z + d / 2))
            x -= w + 3
            const tag = document.body.appendChild(document.createElement('div'))
            tag.className = 'tag'
            placed.push({object, tag, name: BUILDINGS[type].name, top: 8})
        }
        z += deep + 5
    }
    const camera = viewer.scene.mainCamera
    camera.position.set(20, 30, -30)
    camera.target.set(0, 0, z / 2 - 5)
    camera.setDirty()
    sun.position.set(40, 60, -30)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    Object.assign(sun.shadow.camera, {left: -50, right: 50, top: 50, bottom: -50, near: 1, far: 200})
    sun.shadow.camera.updateProjectionMatrix()
    sun.shadow.normalBias = 0.05

    const show = async(mode: keyof typeof SHOWS) => {
        for (const b of modes.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.show === mode))
        for (const p of placed) {
            await generators.regenerate(p.object, {params: {show: mode}})
            let drawn = mode as string
            p.object.traverse(o => {
                if (!o.isMesh) return
                o.castShadow = o.receiveShadow = true
                if (mode === 'auto') drawn = (o.material as any).name === 'Sketch' ? 'sketch' : 'full'
            })
            p.top = new Box3().setFromObject(p.object).max.y + 1.2
            p.tag.className = 'tag' + (drawn === 'full' ? '' : ' sketch')
            p.tag.textContent = p.name + (drawn === 'full' && mode === 'auto' ? ' · finished' : '')
        }
        const done = placed.filter(p => p.tag.textContent!.endsWith('finished')).length
        info.textContent = mode === 'auto' ? `${done} finished, ${placed.length - done} still sketches` : SHOWS[mode]
        viewer.setDirty()
        ;(window as any).__sketch = {mode, done, placed: placed.length}
    }
    for (const [k, label] of Object.entries(SHOWS)) {
        const b = modes.appendChild(document.createElement('button'))
        b.textContent = label
        b.dataset.show = k
        b.onclick = () => show(k as keyof typeof SHOWS)
    }
    const v = new Vector3()
    viewer.addEventListener('postFrame', () => {
        for (const p of placed) {
            v.copy(p.object.position).setY(p.top).project(camera as any)
            p.tag.style.left = (v.x + 1) / 2 * innerWidth + 'px'
            p.tag.style.top = (1 - v.y) / 2 * innerHeight + 'px'
            p.tag.style.display = v.z < 1 ? '' : 'none'
        }
    })
    await show((new URLSearchParams(location.search).get('show') ?? 'auto') as keyof typeof SHOWS)
}

_testStart()
init().finally(_testFinish)
