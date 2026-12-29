import {
    _testFinish, _testStart, AmbientLight2, BufferAttribute, BufferGeometry, Color, LineBasicMaterial, LineLoop, LoadingScreenPlugin, Mesh2, Object3D2, PhysicalMaterial,
    ProgressivePlugin, Quaternion, Raycaster, RectAreaLight2, SSAAPlugin, ThreeViewer, type UiObjectConfig, UndoManagerPlugin, Vector2, Vector3,
} from 'threepipe'
import {EyePlugin, IRIS_COLORS, SkinPlugin} from '@threepipe/plugin-human'
import {FACE_LINES, HeadCage, linesOfAge, type Pull, type SculptBrush, SculptHead, type SculptHit, type SculptState} from '@threepipe/plugin-character-creator'
import {AreaLightShadowPlugin, PortraitCameraPlugin, SoftboxPlugin} from '@threepipe/webgi-plugins'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'

// A head to sculpt. The mesh and how people differ: GNM Head by Google (Apache 2.0), subdivided twice
const MODEL = new URLSearchParams(location.search).get('model') ?? 'https://files.threepipe.org/a/343baaf7a9d364bc/'

const viewer = new ThreeViewer({
    canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    renderScale: 'auto',
    msaa: true,
    rgbm: false,
    tonemap: false,
    maxQueuedFrames: 2, // the clay does not lag behind the hand
    plugins: [LoadingScreenPlugin, new ProgressivePlugin(64), SSAAPlugin, UndoManagerPlugin, AreaLightShadowPlugin, SoftboxPlugin, EyePlugin, new SkinPlugin(1024), new PortraitCameraPlugin(1.85)],
})

const TOOLS: {brush: SculptBrush, label: string, hint: string}[] = [
    {brush: 'smart', label: 'Smart pull', hint: 'Drag a part of the face, like the nose or the jaw. It stays a real face'},
    {brush: 'grab', label: 'Clay pull', hint: 'Drag the clay where you like. Nothing holds you back'},
    {brush: 'build', label: 'Build', hint: 'Adds clay. With Alt it digs'},
    {brush: 'smooth', label: 'Smooth', hint: 'Evens the clay out. Shift does this with every tool'},
    {brush: 'crease', label: 'Crease', hint: 'Draw a fold or a scar. With Alt it makes a ridge'},
    {brush: 'lines', label: 'Lines of age', hint: 'Paint age on: wrinkles come only where they belong. With Alt they go'},
    {brush: 'erase', label: 'Erase', hint: 'Takes away what you sculpted and painted'},
]
const state = {tool: 'smart' as SculptBrush, radius: 14, strength: 0.6, symmetric: true, age: 24, seed: 0, look: 'Clay', open: 0.55}

async function init() {
    const model = await HeadCage.Load(MODEL), head = new SculptHead(model)
    const material = new PhysicalMaterial({name: 'head', color: '#8f8a85', roughness: 0.55}), mesh = new Mesh2(head.geometry as any, material as any)
    mesh.name = 'head'
    mesh.castShadow = mesh.receiveShadow = true
    mesh.userData.areaShadowMap = 1024
    const person = new Object3D2()
    person.name = 'person'
    person.add(mesh as any)
    viewer.scene.addObject(person)
    const eyes = model.info.eyes.map(({radius}) => {
        // the balls of this head model are larger than real ones. These have their front at the same place
        const eye = EyePlugin.CreateEye(0.86 * radius, {iris: IRIS_COLORS.hazel, scleraColor: '#a08c80'})
        person.add(eye as any)
        return eye
    })
    const camera = viewer.scene.mainCamera, look = new Vector3()
    const placeEyes = () => model.eyes(head.modes).forEach(({center, radius}, i) => {
        eyes[i].position.fromArray(center)
        eyes[i].position.y -= 0.07 * radius
        eyes[i].position.z += 0.12 * radius
        eyes[i].lookAt(look.copy(camera.position).multiplyScalar(2))
    })
    const update = () => {
        head.update()
        placeEyes()
        mesh.setDirty()
    }

    // light: a large lamp from the side, a weak one, and one from behind
    const lamp = (w: number, h: number, power: number, x: number, y: number, z: number) => {
        const l = new RectAreaLight2(new Color(0.96, 1, 1.05), power, w, h)
        l.position.set(x, y, z)
        l.lookAt(0, 0, 0)
        viewer.scene.addObject(l)
    }
    lamp(0.9, 1.4, 6.5, -0.75, 0.75, 0.85)
    lamp(2.4, 2.4, 0.5, 1.6, 0.3, 0.6)
    lamp(0.4, 1.4, 4.5, 0.95, 0.6, -0.95)
    viewer.scene.addObject(new AmbientLight2(new Color(0.11, 0.11, 0.11), 1))
    viewer.scene.backgroundColor = new Color('#16171a')
    const lens = viewer.getPlugin(PortraitCameraPlugin)!
    lens.aperture = 0
    lens.grain = 0
    ;(camera as any).fov = 16
    camera.autoNearFar = false
    camera.near = 0.05
    camera.far = 10
    // all of the head, also on a phone
    camera.target.set(innerWidth > 700 ? 0.03 : 0, 0.005, 0.01)
    camera.position.set(0.36, 0.05, 1.2).multiplyScalar(Math.max(1, 0.95 * innerHeight / innerWidth))
    camera.setDirty()

    // each step goes into the undo history as the state before and after it
    const history = viewer.getPlugin(UndoManagerPlugin)!
    history.limit = 60 // each stroke of clay is 3 MB
    const remember = (before: SculptState) => {
        const after = head.state, set = (s: SculptState) => {
            head.state = s
            placeEyes()
            mesh.setDirty()
            refresh()
        }
        history.undoManager?.record({undo: () => set(before), redo: () => set(after)})
        refresh()
    }

    const ring = new LineLoop(new BufferGeometry(), new LineBasicMaterial({color: '#8ea2ff', depthTest: false, transparent: true}))
    ring.geometry.setAttribute('position', new BufferAttribute(new Float32Array(Array.from({length: 48}, (_, i) => [Math.cos(i / 24 * Math.PI), Math.sin(i / 24 * Math.PI), 0]).flat()), 3))
    ring.renderOrder = 10
    ring.visible = false
    ring.frustumCulled = false
    ring.userData.areaShadow = false
    viewer.scene.addObject(ring as any)
    const caster = new Raycaster(), at = new Vector2(), out = new Vector3(0, 0, 1), turn = new Quaternion()
    const find = (e: PointerEvent) => {
        const r = viewer.canvas.getBoundingClientRect()
        caster.setFromCamera(at.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), camera as any)
        return head.hit(caster.ray)
    }
    const showRing = (hit?: SculptHit) => {
        const show = !!hit && state.tool !== 'smart'
        if (!show && !ring.visible) return
        ring.visible = show
        if (hit) {
            ring.position.copy(hit.point).addScaledVector(hit.normal, 5e-4)
            ring.quaternion.copy(turn.setFromUnitVectors(out, hit.normal))
            ring.scale.setScalar(state.radius / 1000)
        }
        viewer.setDirty()
    }

    let stroke: {before: SculptState, brush: SculptBrush, start: SculptHit, last: Vector3, move?: (m: Vector3) => void, pull?: Pull, invert: boolean} | undefined, waiting: PointerEvent | undefined
    const settings = (invert = false) => ({radius: state.radius / 1000, strength: state.strength, symmetric: state.symmetric, invert})
    const toHand = (e: PointerEvent, from: Vector3) => {
        // the hand moves in the plane of the picture, at the depth of what it holds
        find(e)
        const {origin, direction} = caster.ray, facing = camera.getWorldDirection(new Vector3())
        return origin.clone().addScaledVector(direction, from.clone().sub(origin).dot(facing) / direction.dot(facing)).sub(from)
    }
    const step = () => {
        const e = waiting
        waiting = undefined
        if (!e || !stroke) return
        if (stroke.pull) {
            const m = toHand(e, stroke.start.point)
            head.modes = stroke.pull(m.x, m.y, m.z)
            update()
        } else if (stroke.move) {
            stroke.move(toHand(e, stroke.start.point))
            mesh.setDirty()
        } else {
            const hit = find(e)
            if (!hit) return
            // dabs along the way, also when the hand is quick
            const gap = state.radius / 3000, way = hit.point.distanceTo(stroke.last)
            if (way < gap && stroke.brush !== 'build' && stroke.brush !== 'smooth') return
            const steps = Math.min(12, Math.max(1, Math.floor(way / gap))), from = stroke.last.clone()
            for (let i = 1; i <= steps; i++) {
                const p = from.clone().lerp(hit.point, i / steps), here = i === steps ? hit : head.hit(new Raycaster(caster.ray.origin, p.sub(caster.ray.origin).normalize()).ray)
                if (here) head.dab(stroke.brush as any, here, settings(stroke.invert))
            }
            stroke.last.copy(hit.point)
            showRing(hit)
            mesh.setDirty()
        }
    }
    const fingers = new Set<number>()
    const finish = () => {
        if (!stroke) return
        step()
        const {before} = stroke
        stroke = undefined
        camera.setInteractions(true, 'sculpt')
        remember(before)
    }
    viewer.canvas.addEventListener('pointerdown', e => {
        fingers.add(e.pointerId)
        // two fingers move the camera, also when the first one began to sculpt
        if (fingers.size > 1) return finish()
        if (e.button !== 0) return
        const hit = find(e)
        if (!hit) return // beside the head: the camera turns
        camera.setInteractions(false, 'sculpt')
        viewer.canvas.setPointerCapture(e.pointerId)
        const brush = e.shiftKey ? 'smooth' : state.tool
        stroke = {before: head.state, brush, start: hit, last: hit.point.clone(), invert: e.altKey}
        if (brush === 'smart') stroke.pull = head.pull(hit, state.symmetric)
        else if (brush === 'grab') stroke.move = head.grab(hit, settings())
        else {
            head.dab(brush, hit, settings(e.altKey))
            mesh.setDirty()
        }
    }, {capture: true})
    viewer.canvas.addEventListener('pointermove', e => {
        if (stroke) {
            if (!waiting) requestAnimationFrame(step)
            waiting = e
        } else if (e.pointerType === 'mouse' && !e.buttons) showRing(find(e))
    })
    for (const type of ['pointerup', 'pointercancel'] as const) {
        viewer.canvas.addEventListener(type, e => {
            fingers.delete(e.pointerId)
            finish()
        })
    }
    viewer.canvas.addEventListener('pointerleave', () => !stroke && showRing())

    const tools = document.getElementById('tools')!, hint = document.getElementById('hint')!, buttons: HTMLButtonElement[] = []
    const button = (label: string, run: () => void) => {
        const b = document.createElement('button')
        b.type = 'button'
        b.textContent = label
        b.onclick = run
        tools.append(b)
        return b
    }
    for (const t of TOOLS) {
        buttons.push(button(t.label, () => {
            state.tool = t.brush
            showRing()
            refresh()
        }))
    }
    tools.append(document.createElement('hr'))
    const undo = button('Undo', () => history.undo()), redo = button('Redo', () => history.redo())
    function refresh() {
        TOOLS.forEach((t, i) => buttons[i].setAttribute('aria-pressed', String(t.brush === state.tool)))
        hint.textContent = TOOLS.find(t => t.brush === state.tool)!.hint + '. Drag beside the head to turn it'
        undo.disabled = !history.undoManager?.canUndo()
        redo.disabled = !history.undoManager?.canRedo()
        panel.uiRefresh?.(true, 'postFrame')
    }

    // the panel changes numbers: one step in the history for each slider that is let go
    let changing: SculptState | undefined
    const change = (run: () => void) => (e?: {last?: boolean}) => {
        changing ??= head.state
        run()
        update()
        if (e?.last === false) return
        remember(changing)
        changing = undefined
    }
    const lines = Object.fromEntries(FACE_LINES.map(k => [k, 0])) as Record<typeof FACE_LINES[number], number>, muscles = Object.fromEntries(model.info.expressions.map(k => [k, 0]))
    // at rest the lids of this head hang a little: less than no squint opens them
    const setMuscles = () => { head.expressions = {...muscles, squint: muscles.squint - state.open} }
    setMuscles()
    const setLook = () => {
        const skin = state.look === 'Skin'
        material.wireframe = state.look === 'Mesh'
        material.color.set(skin ? '#a9745d' : '#8f8a85')
        material.roughness = skin ? 0.42 : 0.55
        if (skin) SkinPlugin.EnableSkin(material as any, {scatterDistance: [0.36, 0.125, 0.095]})
        else delete material.userData._skin
        material.needsUpdate = true
        material.setDirty()
    }
    const words = (k: string) => k.replace(/([A-Z])/g, ' $1').toLowerCase().replace(/^./, c => c.toUpperCase())
    const steps = {} as Record<string, number>
    let base = head.modes.slice()
    for (const k of model.info.sliders) steps[k] = 0
    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(innerWidth > 700))
    const panel: UiObjectConfig<any> = {
        type: 'folder', label: 'Head Sculpt', expanded: true, children: [
            {type: 'slider', label: 'Brush size (mm)', bounds: [3, 45], property: [state, 'radius']},
            {type: 'slider', label: 'Strength', bounds: [0.05, 1], property: [state, 'strength']},
            {type: 'checkbox', label: 'Both sides', property: [state, 'symmetric']},
            {type: 'dropdown', label: 'Look', children: ['Clay', 'Skin', 'Mesh'].map(label => ({label})), property: [state, 'look'], onChange: setLook},
            {type: 'button', label: 'Another person', value: change(() => {
                head.modes = SculptHead.RandomModes(model, ++state.seed, 0.95)
                base = head.modes.slice()
                for (const k in steps) steps[k] = 0
            })},
            {type: 'button', label: 'Remove all clay', value: change(() => head.clear())},
            {type: 'button', label: 'Save GLB', value: async() => viewer.export(person as any, {exportExt: 'glb'}).then(async b => b && viewer.exportBlob(b, 'head.glb'))},
            {type: 'folder', label: 'Age', expanded: true, children: [
                {type: 'slider', label: 'Age', bounds: [20, 95], stepSize: 1, property: [state, 'age'], onChange: change(() => {
                    head.lines = linesOfAge(state.age)
                    Object.assign(lines, head.lines)
                })},
                ...FACE_LINES.map(k => ({type: 'slider', label: words(k), bounds: [0, 1.5], property: [lines, k], onChange: change(() => head.lines = {...lines})})),
            ]},
            {type: 'folder', label: 'Expression', expanded: true, children: [{type: 'slider', label: 'Eyes open', bounds: [0, 1.2], property: [state, 'open'], onChange: change(setMuscles)}, ...model.info.expressions.filter(k => !['smile', 'pucker'].includes(k)).map(k => ({
                type: 'slider', label: words(k), bounds: [0, 1], property: [muscles, k], onChange: change(setMuscles),
            }))]},
            {type: 'folder', label: 'Shape', expanded: false, children: model.info.sliders.map(k => ({
                type: 'slider', label: words(k), bounds: [-3, 3], property: [steps, k], onChange: change(() => head.modes = model.slide(base, steps)),
            }))},
        ] as UiObjectConfig<any>[],
    }
    ui.appendChild(panel)
    update()
    refresh()
    ;(window as any).headSculpt = {head, model, state, viewer}
}

_testStart()
init().finally(_testFinish)
