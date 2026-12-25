import {
    _testFinish,
    _testStart,
    BufferGeometry,
    Color,
    DirectionalLight2,
    DoubleSide,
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
    Plane,
    PlaneGeometry,
    Raycaster,
    RuntimeGeneratorPlugin,
    SphereGeometry,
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
        status.textContent = 'Drag a face of the box, the wall top or the ridge'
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

    // ── The gizmo: the lot's line box, its four side faces (grab to drag), handles at the wall top and the ridge
    const gizmo = new Object3D()
    gizmo.name = 'Edit handles'
    viewer.scene.addObject(gizmo, {addToRoot: true})
    const lineMaterial = new LineBasicMaterial({color: '#ffffff', depthTest: false, transparent: true, opacity: 0.85})
    const box = new LineSegments(new BufferGeometry(), lineMaterial)
    box.renderOrder = 998
    gizmo.add(box)
    const faceMaterial = () => new MeshBasicMaterial({color: '#7fb4ff', transparent: true, opacity: 0.06, depthTest: false, side: DoubleSide})
    interface Handle {mesh: Mesh, param: string, axis: 'x' | 'y' | 'z', sign: number, label: string}
    const handles: Handle[] = []
    for (const [param, axis, sign] of [['width', 'x', 1], ['width', 'x', -1], ['depth', 'z', 1], ['depth', 'z', -1]] as const) {
        const face = new Mesh(new PlaneGeometry(1, 1), faceMaterial())
        if (axis === 'x') face.rotation.y = Math.PI / 2
        face.renderOrder = 997
        gizmo.add(face)
        handles.push({mesh: face, param, axis, sign, label: param === 'width' ? 'Width' : 'Depth'})
    }
    for (const [param, label] of [['WallH', 'Wall height'], ['RoofH', 'Roof height']] as const) {
        const knob = new Mesh(new SphereGeometry(0.45, 24, 16), new MeshBasicMaterial({color: '#ffb347', depthTest: false, transparent: true, opacity: 0.95}))
        knob.renderOrder = 999
        gizmo.add(knob)
        handles.push({mesh: knob, param, axis: 'y', sign: 1, label})
    }

    /** The lot's box and the handles at the current values */
    function updateGizmo() {
        const w = params.width ?? 14, d = params.depth ?? 12, wall = plinth + (params.WallH ?? 2.6), ridge = wall + (params.RoofH ?? 3.3)
        const x = w / 2, z = d / 2, y0 = 0, y1 = ridge
        const c = [[-x, y0, -z], [x, y0, -z], [x, y0, z], [-x, y0, z], [-x, y1, -z], [x, y1, -z], [x, y1, z], [-x, y1, z]]
        const e = [0, 1, 1, 2, 2, 3, 3, 0, 4, 5, 5, 6, 6, 7, 7, 4, 0, 4, 1, 5, 2, 6, 3, 7]
        box.geometry.setAttribute('position', new Float32BufferAttribute(e.flatMap(i => c[i]), 3))
        box.geometry.computeBoundingSphere()
        for (const h of handles) {
            if (h.axis === 'x') {
                h.mesh.position.set(h.sign * x, ridge / 2, 0)
                h.mesh.scale.set(d, ridge, 1)
            } else if (h.axis === 'z') {
                h.mesh.position.set(0, ridge / 2, h.sign * z)
                h.mesh.scale.set(w, ridge, 1)
            } else if (h.param === 'WallH') h.mesh.position.set(x, wall, z)
            else h.mesh.position.set(0, ridge, 0)
        }
        viewer.setDirty()
    }

    // ── Dragging
    const raycaster = new Raycaster(), pointer = new Vector2(), hit = new Vector3()
    const camera = viewer.scene.mainCamera
    const controls = camera.controls as any
    let drag: {handle: Handle, plane: Plane} | undefined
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
        // the knobs before the faces: they sit on the faces' edges
        const hits = raycaster.intersectObjects(handles.map(h => h.mesh), false)
        hits.sort((a, b) => Number((b.object as Mesh).geometry.type === 'SphereGeometry') - Number((a.object as Mesh).geometry.type === 'SphereGeometry'))
        return hits[0] && handles.find(h => h.mesh === hits[0].object)
    }
    function setHover(h?: Handle) {
        if (hover === h) return
        if (hover && hover.axis !== 'y') (hover.mesh.material as MeshBasicMaterial).opacity = 0.06
        hover = h
        if (hover && hover.axis !== 'y') (hover.mesh.material as MeshBasicMaterial).opacity = 0.22
        viewer.canvas.style.cursor = hover ? (hover.axis === 'y' ? 'ns-resize' : 'ew-resize') : ''
        viewer.setDirty()
    }
    viewer.canvas.addEventListener('pointerdown', e => {
        const h = handleAt(e)
        if (!h) return
        // a horizontal drag moves on the ground's plane at the handle; a vertical one on an upright plane facing the camera
        const point = h.mesh.getWorldPosition(new Vector3())
        let normal: Vector3
        if (h.axis === 'y') normal = new Vector3().subVectors(camera.position, point).setY(0).normalize()
        else normal = new Vector3(0, 1, 0)
        drag = {handle: h, plane: new Plane().setFromNormalAndCoplanarPoint(normal, point)}
        if (controls) controls.enabled = false
        viewer.canvas.setPointerCapture(e.pointerId)
        if (state.mode === 'boxes' && boxes && detailed) { boxes.visible = true; detailed.visible = false }
        e.preventDefault()
    })
    viewer.canvas.addEventListener('pointermove', e => {
        if (!drag) { setHover(handleAt(e)); return }
        pick(e)
        if (!raycaster.ray.intersectPlane(drag.plane, hit)) return
        const {param, axis} = drag.handle
        let v: number
        if (axis === 'x') v = 2 * Math.abs(hit.x)
        else if (axis === 'z') v = 2 * Math.abs(hit.z)
        else if (param === 'WallH') v = hit.y - plinth
        else v = hit.y - plinth - (params.WallH ?? 0)
        v = snap(param, v)
        label.style.display = 'block'
        label.style.left = e.clientX + 14 + 'px'
        label.style.top = e.clientY + 14 + 'px'
        label.textContent = `${drag.handle.label} ${v} m`
        if (v === params[param]) return
        params[param] = v
        updateGizmo()
        renderPills()
        if (state.mode === 'boxes') rebuildBoxes()
        else if (state.mode === 'detailed' && performance.now() - lastDetailed > 250) rebuildDetailed()
    })
    const endDrag = async() => {
        if (!drag) return
        drag = undefined
        label.style.display = 'none'
        if (controls) controls.enabled = true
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
        <p>Drag a side of the box for the width or depth, the orange knobs for the wall and roof heights, and the pills below for the rest.</p>
        <label>Grammar <select id="ge-grammar">${Object.entries(NAMES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
        <label>While dragging <select id="ge-mode"><option value="boxes">Derived boxes, live</option><option value="detailed">Detailed, a few times a second</option><option value="outline">Outline only</option></select></label>
        <div id="ge-pills"></div>
        <div id="ge-status"></div>`
    document.body.appendChild(panel)
    const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
    const status = $<HTMLDivElement>('ge-status'), pills = $<HTMLDivElement>('ge-pills')
    $<HTMLSelectElement>('ge-grammar').onchange = e => loadGrammar((e.target as HTMLSelectElement).value)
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

    camera.position.set(17, 12, 21)
    camera.target.set(0, 2, 0)
    camera.setDirty()
    await loadGrammar('cottage')
}

_testStart()
init().finally(_testFinish)
