import {
    _testFinish,
    _testStart,
    Box3,
    Color,
    DirectionalLight2,
    IObject3D,
    LoadingScreenPlugin,
    Mesh,
    PCFSoftShadowMap,
    PhysicalMaterial,
    PlaneGeometry,
    RuntimeGeneratorPlugin,
    SSAOPlugin,
    ThreeViewer,
    Vector3,
} from 'threepipe'

// Gablecrown's building preview: one grammar of generators/grammars side by side at several values of one parameter
// (by default its Age), the others fixed. For the game's grammar authors and for checking how a building changes.
// URL: ?g=rts-hall&vary=Age&values=0,1,2,3&Level=1&Wear=0.2&seed=3&yaw=30&dist=1
// (any other query parameter is a parameter of the module). window.__preview has the stats when it is done.

const here = import.meta.url
const GENERATORS = new URL('../../../generators/dist/', here).href

async function init() {
    const q = new URLSearchParams(location.search)
    const grammar = q.get('g') ?? 'house'
    const vary = q.get('vary') ?? 'Age'
    const values = (q.get('values') ?? '0,1,2,3').split(',').map(Number)
    const seed = Number(q.get('seed') ?? 1)
    const fixed: Record<string, number> = {}
    for (const [k, v] of q) if (!['g', 'vary', 'values', 'seed', 'yaw', 'dist', 'pitch'].includes(k) && v !== '' && !isNaN(Number(v))) fixed[k] = Number(v)

    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: true,
        renderScale: 'auto',
        plugins: [LoadingScreenPlugin, SSAOPlugin],
    })
    viewer.scene.setBackgroundColor('#cfd8e2')
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
    viewer.scene.environmentIntensity = 0.6
    const sun = viewer.scene.addObject(new DirectionalLight2(0xfff1dc, 3.4), {addToRoot: true})
    viewer.renderManager.renderer.shadowMap.type = PCFSoftShadowMap
    const ground = new Mesh(new PlaneGeometry(600, 600), new PhysicalMaterial({color: new Color('#8a9768'), roughness: 1}))
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -0.03
    ground.receiveShadow = true
    viewer.scene.addObject(ground, {addToRoot: true})

    const generators = viewer.addPluginSync(RuntimeGeneratorPlugin)
    generators.trustedUrls.push(GENERATORS)
    const url = GENERATORS + 'model-grammar-' + grammar + '.js'
    const info = await generators.module(url)
    const lot = [Number(fixed.width ?? info.generator.params.width?.default ?? 16), Number(fixed.depth ?? info.generator.params.depth?.default ?? 16)]
    const gap = Math.max(lot[0], 6) + 4
    const stats: {value: number, ms: number, draws: number, triangles: number, instances: number}[] = []
    const objects: IObject3D[] = []
    const infoEl = document.getElementById('info')!
    for (const [i, value] of values.entries()) {
        infoEl.textContent = `Building ${grammar} ${vary} ${value}…`
        const t0 = performance.now()
        const object = await viewer.load<IObject3D>(url, {fileExtension: 'tpgen', seed, params: {...fixed, [vary]: value}})
        if (!object) continue
        const ms = performance.now() - t0
        let draws = 0, triangles = 0, instances = 0
        object.traverse(o => {
            if (!o.isMesh) return
            o.castShadow = o.receiveShadow = true
            const n = (o as any).isInstancedMesh ? (o as any).count : 1
            const g = o.geometry!
            draws++
            instances += n
            triangles += (g.index ? g.index.count : g.attributes.position.count) / 3 * n
        })
        // the camera looks from −Z (the lots' fronts), so +X is on the left: the first value is drawn on the left
        object.position.x = -(i - (values.length - 1) / 2) * gap
        objects.push(object)
        stats.push({value, ms: Math.round(ms), draws, triangles, instances})
    }
    // the view: all of them, from the front-left (a lot's front is its −Z side), the sun from the left
    const box = new Box3()
    for (const o of objects) box.expandByObject(o)
    const size = box.getSize(new Vector3()), centre = box.getCenter(new Vector3())
    const yaw = Number(q.get('yaw') ?? 25) * Math.PI / 180, pitch = Number(q.get('pitch') ?? 32) * Math.PI / 180
    const dist = Math.max(size.x * 1.0, size.y * 2.4, 16) * Number(q.get('dist') ?? 1)
    const camera = viewer.scene.mainCamera
    camera.position.set(centre.x - Math.sin(yaw) * Math.cos(pitch) * dist, Math.sin(pitch) * dist + size.y * 0.3, centre.z - Math.cos(yaw) * Math.cos(pitch) * dist)
    camera.target.set(centre.x, size.y * 0.3, centre.z)
    camera.setDirty()
    sun.position.set(centre.x - 30, 40, centre.z - 25)
    sun.lookAt(centre.x, 0, centre.z)
    sun.castShadow = true
    sun.shadowMapSize.setScalar(4096)
    sun.shadowNear = 1
    sun.shadowFar = 160
    sun.shadowFrustum = Math.max(size.x, size.z) * 0.75 + 10
    sun.shadow.bias = -0.0004
    sun.shadow.normalBias = 0.04
    infoEl.innerHTML = `<b>${info.generator.label}</b> · seed ${seed} · ${Object.entries(fixed).map(([k, v]) => `${k} ${v}`).join(' · ') || 'defaults'}<br>` +
        stats.map(s => `${vary} ${s.value}: ${s.ms} ms, ${s.draws} draws, ${(s.triangles / 1000).toFixed(0)}k tris`).join('<br>')
    // a tag under each building
    const tags = stats.map(s => {
        const el = document.createElement('div')
        el.className = 'tag'
        el.textContent = `${vary} ${s.value}`
        document.body.appendChild(el)
        return el
    })
    viewer.addEventListener('postFrame', () => {
        const rect = viewer.canvas.getBoundingClientRect()
        objects.forEach((o, i) => {
            const p = new Vector3(o.position.x, -0.5, lot[1] / 2 + 1).project(camera)
            tags[i].style.left = (p.x + 1) / 2 * rect.width + 'px'
            tags[i].style.top = (1 - p.y) / 2 * rect.height + 'px'
        })
    })
    ;(window as any).__preview = {grammar, vary, values, stats, done: true}
    viewer.setDirty()
}

_testStart()
init().catch(e => {
    document.getElementById('info')!.textContent = String(e?.message ?? e)
    ;(window as any).__preview = {error: String(e?.message ?? e)}
    throw e
}).finally(_testFinish)
