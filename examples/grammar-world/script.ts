import {
    _testFinish,
    _testStart,
    Color,
    DirectionalLight2,
    IObject3D,
    LoadingScreenPlugin,
    Mesh,
    PCFSoftShadowMap,
    PhysicalMaterial,
    PlaneGeometry,
    Raycaster,
    RuntimeGeneratorPlugin,
    SSAOPlugin,
    ThreeViewer,
    Vector2,
} from 'threepipe'

// Variations of a shape grammar's building, side by side: each lot is the same generator module (a grammar of
// generators/grammars, built by RuntimeGeneratorPlugin with its detailed pieces and catalog materials) at another seed,
// and with "Vary sliders", other values of its parameters too, each within the module's own range. Shuffle for more.

// import.meta.url through a const: the dev server rewrites `new URL('…', import.meta.url)` as an asset URL
const here = import.meta.url
const GENERATORS = new URL('../../generators/dist/', here).href
const MODULES: Record<string, string> = {
    'cottage': 'Cottage (first age)',
    'house': 'House family (first age)',
}
const COLUMNS = 3, ROWS = 3

async function init() {
    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: true,
        renderScale: 'auto',
        plugins: [LoadingScreenPlugin, SSAOPlugin],
    })
    viewer.scene.setBackgroundColor('#cfd8e2')
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
    viewer.scene.environmentIntensity = 0.6

    // the sun: a DirectionalLight2 shines along its own rotation, so it is aimed with lookAt (its position alone
    // doesn't aim it); soft shadows over the whole grid
    const sun = viewer.scene.addObject(new DirectionalLight2(0xfff1dc, 3.5), {addToRoot: true})
    sun.position.set(-30, 32, 14)
    sun.lookAt(0, 0, 0)
    sun.castShadow = true
    sun.shadowMapSize.setScalar(4096)
    sun.shadowNear = 1
    sun.shadowFar = 140
    sun.shadowFrustum = 46
    sun.shadow.bias = -0.0004
    sun.shadow.normalBias = 0.04
    viewer.renderManager.renderer.shadowMap.type = PCFSoftShadowMap

    const ground = new Mesh(new PlaneGeometry(400, 400), new PhysicalMaterial({color: new Color('#8a9768'), roughness: 1}))
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -0.03
    ground.receiveShadow = true
    viewer.scene.addObject(ground, {addToRoot: true})

    const generators = viewer.addPluginSync(RuntimeGeneratorPlugin)
    // a page on a file host has no origin of its own to trust: the generators' folder is trusted here
    generators.trustedUrls.push(GENERATORS)

    // the modules this build has (generators/dist/grammars.json lists the grammars built)
    const built: string[] = await fetch(GENERATORS + 'grammars.json').then(r => r.json()).then(j => Array.isArray(j) ? j : Object.keys(j)).catch(() => [])
    const names = Object.keys(MODULES).filter(n => built.length === 0 || built.some(b => String(b).includes(n)))

    const settings = {grammar: names[0] ?? 'cottage', vary: false, round: 0}
    let lots: {object: IObject3D, seed: number, params: Record<string, any>}[] = []

    /** A seed and, with "Vary sliders", parameter values drawn within each of the module's ranges */
    async function variation(url: string, i: number) {
        const seed = 1 + settings.round * COLUMNS * ROWS + i
        const params: Record<string, any> = {}
        if (settings.vary) {
            const info = await generators.module(url)
            // a small seeded random, so a round is the same each time
            let s = (seed * 2654435761) >>> 0
            const rand = () => ((s = (s + 0x6D2B79F5) >>> 0, ((s ^ (s >>> 15)) >>> 0) / 4294967296))
            for (const [k, p] of Object.entries(info.generator.params)) {
                if (p.type !== 'number' || p.min === undefined || p.max === undefined) continue
                let v = p.min + rand() * (p.max - p.min)
                if (p.step) v = Math.round((v - p.min) / p.step) * p.step + p.min
                params[k] = Number(v.toFixed(4))
            }
        }
        return {seed, params}
    }

    async function build() {
        for (const l of lots) l.object.removeFromParent()
        lots = []
        status.textContent = 'Building…'
        const url = GENERATORS + 'model-grammar-' + settings.grammar + '.js'
        const t0 = performance.now()
        for (let i = 0; i < COLUMNS * ROWS; i++) {
            const {seed, params} = await variation(url, i)
            const object = await viewer.load<IObject3D>(url, {fileExtension: 'tpgen', seed, params})
            if (!object) continue
            object.traverse(o => {
                if ((o as Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true }
            })
            object.position.x += (i % COLUMNS - (COLUMNS - 1) / 2) * 28
            object.position.z += (Math.floor(i / COLUMNS) - (ROWS - 1) / 2) * 22
            lots.push({object, seed, params})
            status.textContent = `Building ${i + 1} of ${COLUMNS * ROWS}…`
        }
        status.textContent = `${lots.length} variations in ${((performance.now() - t0) / 1000).toFixed(1)} s · click one for its seed and parameters`
        viewer.setDirty()
    }

    const camera = viewer.scene.mainCamera
    camera.position.set(46, 52, 62)
    camera.target.set(0, 0, 0)
    camera.setDirty()

    // ── The panel
    const panel = document.createElement('div')
    panel.id = 'world-panel'
    panel.innerHTML = `
        <h1>Grammar variations</h1>
        <label>Grammar <select id="gw-grammar">${names.map(n => `<option value="${n}">${MODULES[n]}</option>`).join('')}</select></label>
        <label><span>Vary sliders</span> <input id="gw-vary" type="checkbox"></label>
        <button id="gw-shuffle">Shuffle</button>
        <div id="gw-status"></div>
        <div id="gw-info"></div>`
    document.body.appendChild(panel)
    const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
    const status = $<HTMLDivElement>('gw-status'), info = $<HTMLDivElement>('gw-info')
    $<HTMLSelectElement>('gw-grammar').onchange = e => { settings.grammar = (e.target as HTMLSelectElement).value; settings.round = 0; build() }
    $<HTMLInputElement>('gw-vary').onchange = e => { settings.vary = (e.target as HTMLInputElement).checked; build() }
    $<HTMLButtonElement>('gw-shuffle').onclick = () => { settings.round++; build() }

    // click a lot: its seed and parameters
    const raycaster = new Raycaster(), pointer = new Vector2()
    let down: [number, number] | undefined
    viewer.canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY] })
    viewer.canvas.addEventListener('pointerup', e => {
        if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return
        const rect = viewer.canvas.getBoundingClientRect()
        pointer.set((e.clientX - rect.left) / rect.width * 2 - 1, -(e.clientY - rect.top) / rect.height * 2 + 1)
        raycaster.setFromCamera(pointer, camera)
        const hit = raycaster.intersectObject(ground)[0]
        if (!hit) return
        const lot = lots.reduce((a, b) => a.object.position.distanceTo(hit.point) < b.object.position.distanceTo(hit.point) ? a : b)
        const values = Object.entries(lot.params).map(([k, v]) => `${k} ${v}`).join(' · ')
        info.innerHTML = `seed <b>${lot.seed}</b>${values ? ' · ' + values : ' · default sliders'}`
    })

    await build()
}

_testStart()
init().finally(_testFinish)
