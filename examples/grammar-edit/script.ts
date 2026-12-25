import {
    _testFinish,
    _testStart,
    BufferGeometry,
    Color,
    ConeGeometry,
    CylinderGeometry,
    DirectionalLight2,
    Float32BufferAttribute,
    IObject3D,
    LineBasicMaterial,
    LineSegments,
    LoadingScreenPlugin,
    Mesh,
    MeshBasicMaterial,
    Object3D,
    PCFSoftShadowMap,
    PhysicalMaterial,
    PlaneGeometry,
    Raycaster,
    RuntimeGeneratorPlugin,
    SSAOPlugin,
    ThreeViewer,
    Vector2,
    Vector3,
} from 'threepipe'

// A grammar building edited in place, without sliders: a line box round its lot, whose side faces drag out to change
// the width and depth, handles at the top of the walls and on the ridge for their heights, and drag pills for the
// parameters that have no size (wear, grass). Each value snaps to its parameter's step within its range. While
// dragging, the house shows one of three ways (to try which feels best): the grammar's derived boxes, rebuilt each
// move (a derivation is a few milliseconds); the detailed house, rebuilt a few times a second; or the outline only.
// On release the detailed house is built.

// import.meta.url through a const: the dev server rewrites `new URL('…', import.meta.url)` as an asset URL
const here = import.meta.url
const GENERATORS = new URL('../../generators/dist/', here).href
const GRAMMARS = new URL('../../generators/grammars/', here).href
const NAMES: Record<string, string> = {cottage: 'Cottage', house: 'House family'}
type LiveMode = 'boxes' | 'detailed' | 'outline'

interface Param {type: string, default: number, min?: number, max?: number, step?: number, label?: string}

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
    // a DirectionalLight2 shines along its own rotation: aimed with lookAt
    const sun = viewer.scene.addObject(new DirectionalLight2(0xfff1dc, 3.4), {addToRoot: true})
    sun.position.set(-16, 18, 9)
    sun.lookAt(0, 0, 0)
    sun.castShadow = true
    sun.shadowMapSize.setScalar(4096)
    sun.shadowNear = 1
    sun.shadowFar = 90
    sun.shadowFrustum = 26
    sun.shadow.bias = -0.0004
    sun.shadow.normalBias = 0.03
    viewer.renderManager.renderer.shadowMap.type = PCFSoftShadowMap
    const ground = new Mesh(new PlaneGeometry(300, 300), new PhysicalMaterial({color: new Color('#8a9768'), roughness: 1}))
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -0.03
    ground.receiveShadow = true
    viewer.scene.addObject(ground, {addToRoot: true})

    const generators = viewer.addPluginSync(RuntimeGeneratorPlugin)
    generators.trustedUrls.push(GENERATORS)

    const state = {grammar: 'cottage', mode: 'boxes' as LiveMode, seed: 7}
    let params: Record<string, number> = {}
    let specs: Record<string, Param> = {}
    let text = '', plinth = 0.55
    let detailed: IObject3D | undefined, boxes: IObject3D | undefined
    const shadows = (o: IObject3D) => o.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true } })

    /** The grammar text with its attr lines set to the current values (the generic module keeps a text's own attrs) */
    const textWith = (values: Record<string, number>) => text.replace(/^attr\s+(\w+)\s*=\s*[^\n]+$/gm, (line, name) => name in values ? `attr ${name} = ${values[name]}` : line)
    const snap = (name: string, v: number) => {
        const p = specs[name]
        if (!p) return v
        if (p.step) v = Math.round((v - (p.min ?? 0)) / p.step) * p.step + (p.min ?? 0)
        return Number(Math.min(p.max ?? Infinity, Math.max(p.min ?? -Infinity, v)).toFixed(4))
    }

    async function loadGrammar(name: string) {
        state.grammar = name
        if (detailed) detailed.removeFromParent()
        if (boxes) boxes.removeFromParent()
        status.textContent = 'Building…'
        const url = GENERATORS + 'model-grammar-' + name + '.js'
        const info = await generators.module(url)
        specs = info.generator.params as unknown as Record<string, Param>
        params = Object.fromEntries(Object.entries(specs).filter(([, p]) => p.type === 'number').map(([k, p]) => [k, p.default]))
        state.seed = info.generator.seed ?? 1
        text = await fetch(GRAMMARS + name + '.cga').then(r => r.text())
        plinth = Number(/^const\s+Plinth\s*=\s*([\d.]+)/m.exec(text)?.[1] ?? 0.55)
        detailed = await viewer.load<IObject3D>(url, {fileExtension: 'tpgen', seed: state.seed, params}) ?? undefined
        if (detailed) shadows(detailed)
        // the derived boxes: the same grammar through the generic module, without a registry (no pieces, no materials)
        boxes = await viewer.load<IObject3D>(GENERATORS + 'model-grammar.js', {
            fileExtension: 'tpgen', seed: state.seed,
            params: {grammar: textWith(params), registry: '{}', root: 'Lot', width: params.width, depth: params.depth},
        }) ?? undefined
        if (boxes) { shadows(boxes); boxes.visible = false }
        updateGizmo()
        renderPills()
        status.textContent = 'Pull an arrow to change the house'
    }

    // ── Rebuilds: the boxes on every move (skipping moves while one runs), the detailed house throttled or on release
    let boxesBusy = false, boxesAgain = false, detailedBusy = false, lastDetailed = 0
    async function rebuildBoxes() {
        if (!boxes) return
        if (boxesBusy) { boxesAgain = true; return }
        boxesBusy = true
        do {
            boxesAgain = false
            await generators.regenerate(boxes, {params: {grammar: textWith(params), width: params.width, depth: params.depth}})
            shadows(boxes)
        } while (boxesAgain)
        boxesBusy = false
    }
    async function rebuildDetailed() {
        if (!detailed || detailedBusy) return
        detailedBusy = true
        const t0 = performance.now()
        await generators.regenerate(detailed, {params})
        shadows(detailed)
        lastDetailed = performance.now()
        detailedBusy = false
        status.textContent = `Rebuilt in ${Math.round(performance.now() - t0)} ms`
    }

    // ── The gizmo: a faint line box round the lot, and push-pull arrows: one on each side face (width, depth) and
    // upright ones at the wall top and on the ridge (their heights). Only the arrows are grabbed (a drag anywhere else
    // turns the camera); they keep their size on screen and draw on top of the house
    const gizmo = new Object3D()
    gizmo.name = 'Edit handles'
    viewer.scene.addObject(gizmo, {addToRoot: true})
    const lineMaterial = new LineBasicMaterial({color: '#ffffff', depthTest: false, transparent: true, opacity: 0.35})
    const box = new LineSegments(new BufferGeometry(), lineMaterial)
    box.renderOrder = 998
    gizmo.add(box)
    interface Handle {arrow: Object3D, grab: Mesh, material: MeshBasicMaterial, param: string, dir: Vector3, double: boolean, label: string}
    const handles: Handle[] = []
    // an arrow along +Y, 1 unit long at scale 1: a shaft, a cone, and a fatter invisible cylinder to grab
    const shaftGeometry = new CylinderGeometry(0.045, 0.045, 0.7, 12).translate(0, 0.35, 0)
    const headGeometry = new ConeGeometry(0.15, 0.3, 20).translate(0, 0.85, 0)
    const grabGeometry = new CylinderGeometry(0.2, 0.2, 1.05, 8).translate(0, 0.5, 0)
    const grabMaterial = new MeshBasicMaterial({visible: false})
    const UP = new Vector3(0, 1, 0)
    for (const [param, dir, color, label] of [
        ['width', [1, 0, 0], '#5aa9ff', 'Width'], ['width', [-1, 0, 0], '#5aa9ff', 'Width'],
        ['depth', [0, 0, 1], '#6fd38a', 'Depth'], ['depth', [0, 0, -1], '#6fd38a', 'Depth'],
        ['WallH', [0, 1, 0], '#ffb347', 'Wall height'], ['RoofH', [0, 1, 0], '#ff8a5a', 'Roof height'],
    ] as const) {
        const material = new MeshBasicMaterial({color, depthTest: false, transparent: true, opacity: 0.9})
        const arrow = new Object3D()
        const shaft = new Mesh(shaftGeometry, material), head = new Mesh(headGeometry, material), grab = new Mesh(grabGeometry, grabMaterial)
        for (const m of [shaft, head]) m.renderOrder = 999
        arrow.add(shaft, head, grab)
        const d = new Vector3(...dir)
        arrow.quaternion.setFromUnitVectors(UP, d)
        gizmo.add(arrow)
        handles.push({arrow, grab, material, param, dir: d, double: param === 'width' || param === 'depth', label})
    }

    /** The lot's box and the arrows at the current values */
    function updateGizmo() {
        const w = params.width ?? 14, d = params.depth ?? 12, wall = plinth + (params.WallH ?? 2.6), ridge = wall + (params.RoofH ?? 3.3)
        const x = w / 2, z = d / 2, y0 = 0, y1 = ridge, mid = Math.min(wall, plinth + 1.2)
        const c = [[-x, y0, -z], [x, y0, -z], [x, y0, z], [-x, y0, z], [-x, y1, -z], [x, y1, -z], [x, y1, z], [-x, y1, z]]
        const e = [0, 1, 1, 2, 2, 3, 3, 0, 4, 5, 5, 6, 6, 7, 7, 4, 0, 4, 1, 5, 2, 6, 3, 7]
        box.geometry.setAttribute('position', new Float32BufferAttribute(e.flatMap(i => c[i]), 3))
        box.geometry.computeBoundingSphere()
        for (const h of handles) {
            if (h.param === 'width') h.arrow.position.set(h.dir.x * x, mid, 0)
            else if (h.param === 'depth') h.arrow.position.set(0, mid, h.dir.z * z)
            else if (h.param === 'WallH') h.arrow.position.set(x * 0.55, wall, z)
            else h.arrow.position.set(0, ridge, 0)
        }
        viewer.setDirty()
    }

    // ── Dragging: along the arrow as it appears on screen; the drag's pixels become metres by the arrow's own
    // projected length, the same from any angle
    const raycaster = new Raycaster(), pointer = new Vector2()
    const camera = viewer.scene.mainCamera
    /** the arrows' size on screen: their scale follows their distance from the camera */
    const ARROW = 0.11
    viewer.addEventListener('preFrame', () => {
        for (const h of handles) h.arrow.scale.setScalar(camera.position.distanceTo(h.arrow.position) * ARROW * (h === hover || h === drag?.handle ? 1.25 : 1))
    })
    let drag: {handle: Handle, start: [number, number], from: number, screenDir: [number, number], pxPerMetre: number} | undefined
    let hover: Handle | undefined
    const label = document.createElement('div')
    label.id = 'edit-label'
    document.body.appendChild(label)
    function pick(e: PointerEvent) {
        const rect = viewer.canvas.getBoundingClientRect()
        pointer.set((e.clientX - rect.left) / rect.width * 2 - 1, -(e.clientY - rect.top) / rect.height * 2 + 1)
        raycaster.setFromCamera(pointer, camera)
    }
    function handleAt(e: PointerEvent): Handle | undefined {
        pick(e)
        const hit = raycaster.intersectObjects(handles.map(h => h.grab), false)[0]
        return hit && handles.find(h => h.grab === hit.object)
    }
    /** a world point's position on the canvas, in pixels */
    function toScreen(v: Vector3): [number, number] {
        const rect = viewer.canvas.getBoundingClientRect(), q = v.clone().project(camera)
        return [(q.x + 1) / 2 * rect.width, (1 - q.y) / 2 * rect.height]
    }
    function setHover(h?: Handle) {
        if (hover === h) return
        hover = h
        for (const x of handles) x.material.opacity = x === hover ? 1 : 0.9
        lineMaterial.opacity = hover ? 0.85 : 0.35
        viewer.canvas.style.cursor = hover ? 'grab' : ''
        viewer.setDirty()
    }
    // the arrow's pointerdown is caught on the way down (capture, on window) and stopped there, so the camera's controls
    // never start a gesture with it: disabling them mid-gesture left them counting a pointer that had gone (on a touch
    // screen, later one-finger drags then panned and zoomed: the target moved)
    window.addEventListener('pointerdown', e => {
        if (e.target !== viewer.canvas) return
        const h = handleAt(e)
        if (!h) return
        e.stopPropagation()
        const a = toScreen(h.arrow.position), b = toScreen(h.arrow.position.clone().add(h.dir))
        const sx = b[0] - a[0], sy = b[1] - a[1], len = Math.hypot(sx, sy) || 1
        drag = {handle: h, start: [e.clientX, e.clientY], from: params[h.param], screenDir: [sx / len, sy / len], pxPerMetre: len}
        viewer.canvas.setPointerCapture(e.pointerId)
        viewer.canvas.style.cursor = 'grabbing'
        lineMaterial.opacity = 0.9
        if (state.mode === 'boxes' && boxes && detailed) { boxes.visible = true; detailed.visible = false }
        e.preventDefault()
    }, {capture: true})
    viewer.canvas.addEventListener('pointermove', e => {
        if (!drag) { setHover(handleAt(e)); return }
        const {handle, start, from, screenDir, pxPerMetre} = drag
        const metres = ((e.clientX - start[0]) * screenDir[0] + (e.clientY - start[1]) * screenDir[1]) / pxPerMetre
        // a side face moves by the drag, the opposite one mirrors it: the width or depth grows by twice the drag
        const v = snap(handle.param, from + metres * (handle.double ? 2 : 1))
        label.style.display = 'block'
        label.style.left = e.clientX + 16 + 'px'
        label.style.top = e.clientY + 16 + 'px'
        const p = specs[handle.param]
        label.textContent = `${handle.label} ${v} m` + (p?.min !== undefined ? `  (${p.min}–${p.max})` : '')
        if (v === params[handle.param]) return
        params[handle.param] = v
        updateGizmo()
        renderPills()
        if (state.mode === 'boxes') rebuildBoxes()
        else if (state.mode === 'detailed' && performance.now() - lastDetailed > 250) rebuildDetailed()
    })
    const endDrag = async() => {
        if (!drag) return
        drag = undefined
        label.style.display = 'none'
        viewer.canvas.style.cursor = ''
        lineMaterial.opacity = 0.35
        await rebuildDetailed()
        if (boxes && detailed) { boxes.visible = false; detailed.visible = true }
        viewer.setDirty()
    }
    viewer.canvas.addEventListener('pointerup', endDrag)
    viewer.canvas.addEventListener('pointercancel', endDrag)

    // ── The panel: the grammar, the live view while dragging, and drag pills for the parameters with no size
    const panel = document.createElement('div')
    panel.id = 'edit-panel'
    panel.innerHTML = `
        <h1>Edit by dragging</h1>
        <p>Pull the arrows: blue for the width, green for the depth, orange for the wall and roof heights. Drag anywhere else to turn the view; the pills below set the rest.</p>
        <label>Grammar <select id="ge-grammar">${Object.entries(NAMES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
        <label>While dragging <select id="ge-mode"><option value="boxes">Derived boxes, live</option><option value="detailed">Detailed, a few times a second</option><option value="outline">Outline only</option></select></label>
        <div id="ge-pills"></div>
        <button id="ge-reset">Reset view</button>
        <div id="ge-status"></div>`
    document.body.appendChild(panel)
    const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
    const status = $<HTMLDivElement>('ge-status'), pills = $<HTMLDivElement>('ge-pills')
    $<HTMLSelectElement>('ge-grammar').onchange = e => loadGrammar((e.target as HTMLSelectElement).value)
    // the view turns round the house and zooms, without panning: a right-drag or a two-finger drag panned the target
    // away from the house, and turning then circled an empty spot
    const orbit = camera.controls as {enablePan?: boolean} | undefined
    if (orbit) orbit.enablePan = false
    const resetView = () => {
        camera.position.set(17, 12, 21)
        camera.target.set(0, 2, 0)
        camera.setDirty()
    }
    $<HTMLButtonElement>('ge-reset').onclick = resetView
    $<HTMLSelectElement>('ge-mode').onchange = e => { state.mode = (e.target as HTMLSelectElement).value as LiveMode }
    const spatial = new Set(['width', 'depth', 'WallH', 'RoofH'])
    /** A pill per parameter without a handle: drag it left or right (a 200 px drag spans its range) */
    function renderPills() {
        const names = Object.keys(params).filter(k => !spatial.has(k))
        pills.innerHTML = names.map(k => `<span class="pill" data-k="${k}">${specs[k]?.label ?? k} <b>${params[k]}</b> ⇆</span>`).join('')
        for (const el of pills.querySelectorAll<HTMLSpanElement>('.pill')) bindPill(el)
    }
    function bindPill(el: HTMLSpanElement) {
        el.onpointerdown = (e: PointerEvent) => {
            const k = el.dataset.k!, p = specs[k], start = e.clientX, from = params[k]
            el.setPointerCapture(e.pointerId)
            el.onpointermove = (m: PointerEvent) => {
                const v = snap(k, from + (m.clientX - start) / 200 * ((p.max ?? 1) - (p.min ?? 0)))
                if (v === params[k]) return
                params[k] = v
                el.querySelector('b')!.textContent = String(v)
                if (state.mode === 'detailed' && performance.now() - lastDetailed > 250) rebuildDetailed()
            }
            el.onpointerup = () => { el.onpointermove = null; rebuildDetailed() }
        }
    }

    resetView()
    await loadGrammar('cottage')
}

_testStart()
init().finally(_testFinish)
