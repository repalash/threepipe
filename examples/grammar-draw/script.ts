import {
    _testFinish,
    _testStart,
    BufferGeometry,
    Color,
    DirectionalLight2,
    Float32BufferAttribute,
    type IObject3D,
    LineBasicMaterial,
    LineLoop,
    Line,
    LoadingScreenPlugin,
    Mesh,
    Object3D,
    PCFSoftShadowMap,
    PhysicalMaterial,
    PlaneGeometry,
    ProgressivePlugin,
    Raycaster,
    RuntimeGeneratorPlugin,
    Shape,
    ShapeGeometry,
    SSAAPlugin,
    SSAOPlugin,
    ThreeViewer,
    Vector2,
    Vector3,
} from 'threepipe'
import {type Island, openCells, outlineIsland, Outliner, type P2, PaintGrid} from './outline.js'
import {type Module, modules, ROAD_SPINE, type SpineOptions, spinePath, TRAIN_SPINE, WALL_SPINE} from './spine.js'

// Drawing with grammars: brush strokes on the ground become islands with clean outlines (outline.ts: a distance field,
// marching squares, a Viterbi snap to 8 directions, fillets), and the chosen family builds each island with its
// grammar (generators/grammars: a house, a cottage, a field; a yard is a fence round a lawn). Walls, roads and trains
// follow a stroke as a spine (spine.ts): the stroke is cut into modules and a module grammar runs on each in its
// tangent frame (draw-wall with posts at the corners, draw-road, draw-cart with wheels under each carriage).
// Raise adds a storey (a tier) to the part of an island under the brush; Pull drags what is under it; Erase cuts;
// Shuffle gives everything new seeds; undo and redo. The outline shows at once while drawing, the meshes as soon as
// they are built (only the islands a stroke touched are built again). The rendering converges at rest (progressive
// anti-aliasing and soft shadows from a jittered sun), and the design exports as one GLB.

const here = import.meta.url
const GENERATORS = new URL('../../generators/dist/', here).href

type Kind = 'island' | 'spine'
interface Family {id: string, label: string, icon: string, kind: Kind, module: string, spine?: SpineOptions, depth?: number}
const FAMILIES: Family[] = [
    {id: 'house', label: 'House', icon: '⌂', kind: 'island', module: 'draw-house'},
    {id: 'cottage', label: 'Cottage', icon: '⌂', kind: 'island', module: 'draw-house'},
    {id: 'field', label: 'Field', icon: '≋', kind: 'island', module: 'draw-field'},
    {id: 'yard', label: 'Yard', icon: '▢', kind: 'island', module: 'draw-wall'},
    {id: 'wall', label: 'Wall', icon: '▬', kind: 'spine', module: 'draw-wall', spine: WALL_SPINE, depth: 0.7},
    {id: 'road', label: 'Road', icon: '═', kind: 'spine', module: 'draw-road', spine: ROAD_SPINE, depth: 4},
    {id: 'train', label: 'Train', icon: '▭', kind: 'spine', module: 'draw-cart', spine: TRAIN_SPINE, depth: 2.4},
]
type Tool = 'view' | 'draw' | 'raise' | 'erase' | 'pull'

interface Spine {id: number, family: number, points: P2[], seed: number, level: number}
interface Snapshot {paint: Float32Array, fam: Uint8Array, level: Uint8Array, seed: Uint32Array, spines: Spine[]}

async function init() {
    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: false,
        renderScale: 'auto',
        plugins: [LoadingScreenPlugin, new ProgressivePlugin(48), SSAAPlugin, SSAOPlugin],
    })
    viewer.scene.setBackgroundColor('#c9d6e2')
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
    viewer.scene.environmentIntensity = 0.7
    // the loading screen covers the page's own load only: every edit after it loads pieces and materials, and even
    // its minimized indicator came up on each stroke (on a phone it covered the drawing). Edits show "building…" in
    // the status line instead
    viewer.getPlugin(LoadingScreenPlugin)!.enabled = false
    const sun = viewer.scene.addObject(new DirectionalLight2(0xfff1dc, 3.2), {addToRoot: true})
    const sunAt = new Vector3(-22, 30, 14)
    sun.position.copy(sunAt)
    sun.lookAt(0, 0, 0)
    sun.castShadow = true
    sun.shadowMapSize.setScalar(4096)
    sun.shadowNear = 1
    sun.shadowFar = 120
    sun.shadowFrustum = 50
    sun.shadow.bias = -0.0004
    sun.shadow.normalBias = 0.04
    viewer.renderManager.renderer.shadowMap.type = PCFSoftShadowMap
    const ground = new Mesh(new PlaneGeometry(400, 400), new PhysicalMaterial({color: new Color('#a7b58a'), roughness: 1}))
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -0.02
    ground.receiveShadow = true
    ground.userData.userSelectable = false
    viewer.scene.addObject(ground, {addToRoot: true})
    // the soft shadows that converge at rest: the sun moves a little within a disc on each progressive frame
    viewer.addEventListener('preFrame', () => {
        const f = viewer.renderManager.frameCount
        if (f <= 1) { sun.position.copy(sunAt); return }
        const a = f * 2.399963, r = Math.sqrt((f % 48) / 48) * 1.6
        sun.position.set(sunAt.x + Math.cos(a) * r, sunAt.y, sunAt.z + Math.sin(a) * r)
        sun.lookAt(0, 0, 0)
    })

    const generators = viewer.addPluginSync(RuntimeGeneratorPlugin)
    generators.trustedUrls.push(GENERATORS)

    const camera = viewer.scene.mainCamera
    camera.position.set(0, 34, 36)
    camera.target.set(0, 0, 0)
    camera.setDirty()
    // the left button draws (caught before the controls see it); the right orbits, the middle pans. The View tool gives
    // the left button and one finger to the controls: orbit and tilt (two fingers: their pinch and pan)
    const controls = camera.controls as unknown as {mouseButtons?: Record<string, number>} | undefined
    const setControls = (view: boolean) => {
        if (controls?.mouseButtons) controls.mouseButtons = {LEFT: view ? 0 : -1, MIDDLE: 2, RIGHT: 0}
        viewer.canvas.style.cursor = view ? 'grab' : ''
    }
    setControls(false)

    // ── The state: the painted ground and what each cell belongs to, the spines; history
    const grid = new PaintGrid(320, 320, 0.25)
    const fam = new Uint8Array(grid.w * grid.h), level = new Uint8Array(grid.w * grid.h), seed = new Uint32Array(grid.w * grid.h)
    let spines: Spine[] = []
    let spineId = 1
    const state = {family: 0, tool: 'draw' as Tool, brush: 1.4}
    const outliner = new Outliner()
    const undo: Snapshot[] = [], redo: Snapshot[] = []
    const snapshot = (): Snapshot => ({paint: grid.a.slice(), fam: fam.slice(), level: level.slice(), seed: seed.slice(), spines: spines.map(s => ({...s, points: s.points.slice()}))})
    const restore = (s: Snapshot) => { grid.a.set(s.paint); fam.set(s.fam); level.set(s.level); seed.set(s.seed); spines = s.spines.map(p => ({...p, points: p.points.slice()})) }
    const remember = () => { undo.push(snapshot()); if (undo.length > 60) undo.shift(); redo.length = 0; renderTools() }

    // ── The scene's groups: what is built (exported), the outlines (not)
    // (the design is the scene's model: with it in the model root the loading screen minimizes to a small indicator
    // for every load after the first, as its minimizeOnSceneObjectLoad does, instead of covering the scene)
    const built = new Object3D()
    built.name = 'Drawn design'
    viewer.scene.addObject(built)
    const overlay = new Object3D()
    overlay.name = 'Outlines'
    overlay.userData.userSelectable = false
    viewer.scene.addObject(overlay, {addToRoot: true})
    const lineMat = new LineBasicMaterial({color: '#1d2228', transparent: true, opacity: 0.4, depthTest: false})
    const strokeMat = new LineBasicMaterial({color: '#e0603a', depthTest: false})

    // ── Pointing at the ground
    const raycaster = new Raycaster(), ndc = new Vector2()
    const groundAt = (e: {clientX: number, clientY: number}): P2 | null => {
        const rect = viewer.canvas.getBoundingClientRect()
        ndc.set((e.clientX - rect.left) / rect.width * 2 - 1, -(e.clientY - rect.top) / rect.height * 2 + 1)
        raycaster.setFromCamera(ndc, camera as any)
        const r = raycaster.ray
        if (Math.abs(r.direction.y) < 1e-6) return null
        const t = -r.origin.y / r.direction.y
        if (t <= 0) return null
        return [r.origin.x + r.direction.x * t, r.origin.z + r.direction.z * t]
    }
    const cellOf = (p: P2) => {
        const x = Math.floor((p[0] - grid.x0) / grid.cell), z = Math.floor((p[1] - grid.z0) / grid.cell)
        return x >= 0 && z >= 0 && x < grid.w && z < grid.h ? z * grid.w + x : -1
    }

    // ── A stroke
    let stroke: {tool: Tool, family: number, seed: number, points: P2[], last: P2, cells: Set<number>, spine?: Spine, startLevel: Map<number, number>} | null = null
    let strokeLine: Line | null = null
    const cellsIn = (p: P2, r: number, f: (i: number) => void) => {
        const c = grid.cell
        for (let z = Math.floor((p[1] - r - grid.z0) / c); z <= Math.ceil((p[1] + r - grid.z0) / c); z++) for (let x = Math.floor((p[0] - r - grid.x0) / c); x <= Math.ceil((p[0] + r - grid.x0) / c); x++) {
            if (x < 0 || z < 0 || x >= grid.w || z >= grid.h) continue
            const cx = grid.x0 + (x + 0.5) * c, cz = grid.z0 + (z + 0.5) * c
            if (Math.hypot(cx - p[0], cz - p[1]) <= r) f(z * grid.w + x)
        }
    }
    const nearestSpine = (p: P2, r: number) => {
        let best: Spine | undefined, bd = r
        for (const s of spines) for (const q of s.points) { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < bd) { bd = d; best = s } }
        return best
    }

    function begin(p: P2) {
        remember()
        const f = FAMILIES[state.family]
        // a stroke that starts on an island extends it (its family, not the chosen one)
        const at = cellOf(p)
        const onIsland = at >= 0 && grid.a[at] > 0.5
        const family = state.tool === 'draw' && onIsland ? fam[at] : state.family
        stroke = {tool: state.tool, family, seed: onIsland ? seed[at] : 1 + Math.floor(Math.random() * 1e6), points: [p], last: p, cells: new Set(), startLevel: new Map()}
        if (state.tool === 'draw' && f.kind === 'spine' && !onIsland) {
            stroke.spine = {id: spineId++, family: state.family, points: [p], seed: 1 + Math.floor(Math.random() * 1e6), level: 0}
            spines.push(stroke.spine)
        }
        if (state.tool === 'draw' && !stroke.spine) paintTo(p, stroke.seed)
        move(p)
    }

    /** The brush from the stroke's last point to p: the cells it newly covers take the stroke's family and seed */
    function paintTo(p: P2, s: number) {
        const a = stroke!.last, r = state.brush + grid.cell, c = grid.cell
        const x0 = Math.max(0, Math.floor((Math.min(a[0], p[0]) - r - grid.x0) / c)), x1 = Math.min(grid.w - 1, Math.ceil((Math.max(a[0], p[0]) + r - grid.x0) / c))
        const z0 = Math.max(0, Math.floor((Math.min(a[1], p[1]) - r - grid.z0) / c)), z1 = Math.min(grid.h - 1, Math.ceil((Math.max(a[1], p[1]) + r - grid.z0) / c))
        const before = new Float32Array((x1 - x0 + 1) * (z1 - z0 + 1))
        for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) before[(z - z0) * (x1 - x0 + 1) + x - x0] = grid.a[z * grid.w + x]
        grid.stamp(a, p, state.brush)
        for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
            const i = z * grid.w + x
            if (grid.a[i] > 0.5 && before[(z - z0) * (x1 - x0 + 1) + x - x0] <= 0.5) { fam[i] = stroke!.family; seed[i] = s; level[i] = 0 }
        }
    }

    function move(p: P2) {
        if (!stroke) return
        const last = stroke.last
        if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.12 && stroke.points.length > 1) return
        if (stroke.tool === 'draw') {
            if (stroke.spine) stroke.spine.points.push(p)
            else paintTo(p, stroke.seed)
        } else if (stroke.tool === 'erase') {
            grid.stamp(last, p, state.brush, true)
            // spines: their points under the brush go, a spine broken in two where they did
            const next: Spine[] = []
            for (const s of spines) {
                let run: P2[] = []
                const runs: P2[][] = []
                for (const q of s.points) {
                    if (Math.hypot(q[0] - p[0], q[1] - p[1]) < state.brush) { if (run.length) runs.push(run); run = [] } else run.push(q)
                }
                if (run.length) runs.push(run)
                if (runs.length === 1 && runs[0].length === s.points.length) { next.push(s); continue }
                const pieces = runs.filter(r => r.length >= 2)
                for (let k = 0; k < pieces.length; k++) next.push({...s, id: k ? spineId++ : s.id, points: pieces[k]})
            }
            spines = next
        } else if (stroke.tool === 'raise') {
            // the brush swept from the last point (a quick swipe's points are far apart), each cell raised once a stroke
            const n = Math.max(1, Math.ceil(Math.hypot(p[0] - last[0], p[1] - last[1]) / (state.brush * 0.5)))
            const raised = stroke.cells
            const raise = (i: number) => {
                if (grid.a[i] <= 0.5 || raised.has(i)) return
                raised.add(i)
                level[i] = Math.min(3, level[i] + 1)
            }
            for (let k = stroke.points.length > 1 ? 1 : 0; k <= n; k++) cellsIn([last[0] + (p[0] - last[0]) * k / n, last[1] + (p[1] - last[1]) * k / n], state.brush, raise)
            const s = nearestSpine(p, state.brush)
            if (s && !stroke.startLevel.has(s.id)) { stroke.startLevel.set(s.id, s.level); s.level = Math.min(3, s.level + 1) }
        } else if (stroke.tool === 'pull') {
            const by: P2 = [p[0] - last[0], p[1] - last[1]]
            pullCells(last, by, state.brush * 2.2)
            for (const s of spines) s.points = s.points.map(q => {
                const d = Math.hypot(q[0] - last[0], q[1] - last[1]) / (state.brush * 2.2)
                if (d >= 1) return q
                const f = (1 - d * d) ** 2
                return [q[0] + by[0] * f, q[1] + by[1] * f] as P2
            })
        }
        stroke.points.push(p)
        stroke.last = p
        showStroke()
        scheduleOutline()
    }

    /** A pull of the cells' coverage and of what they belong to (nearest: a family, a level, a seed are not blended) */
    function pullCells(at: P2, by: P2, r: number) {
        const f0 = fam.slice(), l0 = level.slice(), s0 = seed.slice()
        grid.pull(at, by, r)
        const c = grid.cell
        cellsIn(at, r + Math.hypot(by[0], by[1]), i => {
            const x = i % grid.w, z = (i - x) / grid.w
            const px = grid.x0 + (x + 0.5) * c, pz = grid.z0 + (z + 0.5) * c
            const d = Math.hypot(px - at[0], pz - at[1]) / r
            if (d >= 1) return
            const f = (1 - d * d) ** 2
            const j = cellOf([px - by[0] * f, pz - by[1] * f])
            if (j >= 0) { fam[i] = f0[j]; level[i] = l0[j]; seed[i] = s0[j] }
        })
    }

    function end() {
        if (!stroke) return
        stroke = null
        if (strokeLine) { strokeLine.removeFromParent(); strokeLine.geometry.dispose(); strokeLine = null }
        strokeEndAt = performance.now()
        refresh(true)
    }

    function showStroke() {
        if (!stroke || stroke.tool !== 'draw' || !stroke.spine) return
        const pts = stroke.spine.points
        const g = new BufferGeometry()
        g.setAttribute('position', new Float32BufferAttribute(pts.flatMap(q => [q[0], 0.08, q[1]]), 3))
        if (strokeLine) { strokeLine.geometry.dispose(); strokeLine.geometry = g } else { strokeLine = new Line(g, strokeMat); strokeLine.renderOrder = 10; overlay.add(strokeLine) }
        viewer.setDirty()
    }

    // ── The pointer: the left button and one finger draw (caught on window before the controls), the other buttons go
    // to the controls. Two fingers move the view (touch, below); the View tool gives the left button and one finger to
    // the controls (orbit and tilt)
    const touches = new Map<number, {x: number, y: number}>()
    window.addEventListener('pointerdown', e => {
        if (e.target !== viewer.canvas || state.tool === 'view') return
        if (e.pointerType === 'touch') {
            e.stopPropagation()
            touches.set(e.pointerId, {x: e.clientX, y: e.clientY})
            if (touches.size === 2) { abortStroke(); startGesture(); return }
            if (touches.size > 2) return
        } else if (e.button !== 0 || e.shiftKey) return
        const p = groundAt(e)
        if (!p) return
        e.stopPropagation()
        viewer.canvas.setPointerCapture(e.pointerId)
        begin(p)
    }, {capture: true})
    viewer.canvas.addEventListener('pointermove', e => {
        if (touches.has(e.pointerId)) {
            touches.set(e.pointerId, {x: e.clientX, y: e.clientY})
            if (gesture) { moveGesture(); return }
        }
        if (stroke) { const p = groundAt(e); if (p) move(p) }
    })
    const up = (e: PointerEvent) => {
        if (touches.delete(e.pointerId) && gesture) { if (touches.size < 2) gesture = null; return }
        end()
    }
    viewer.canvas.addEventListener('pointerup', up)
    viewer.canvas.addEventListener('pointercancel', up)

    /** A second finger: the first one's stroke was the start of a gesture, not a drawing (what it drew is taken back) */
    function abortStroke() {
        if (!stroke) return
        stroke = null
        if (strokeLine) { strokeLine.removeFromParent(); strokeLine.geometry.dispose(); strokeLine = null }
        const before = undo.pop()
        if (before) restore(before)
        renderTools()
        refresh(true)
    }

    // ── Two fingers: the middle between them pans (the ground under it stays under it), the spread zooms, the twist
    // turns the view round its target
    let gesture: {d: number, a: number, mid: P2 | null} | null = null
    const pair = () => {
        const [a, b] = [...touches.values()]
        return {d: Math.hypot(b.x - a.x, b.y - a.y), a: Math.atan2(b.y - a.y, b.x - a.x), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2}
    }
    function startGesture() {
        const p = pair()
        gesture = {d: p.d, a: p.a, mid: groundAt({clientX: p.mx, clientY: p.my})}
    }
    const offset = new Vector3()
    function moveGesture() {
        if (!gesture || touches.size < 2) return
        const p = pair()
        offset.subVectors(camera.position, camera.target)
        // the spread: the distance to the target by the ratio (within reach)
        const dist = offset.length(), k = Math.min(Math.max(gesture.d / Math.max(1, p.d), 4 / dist), 400 / dist)
        offset.multiplyScalar(k)
        // the twist: round the vertical through the target
        offset.applyAxisAngle(new Vector3(0, 1, 0), p.a - gesture.a)
        camera.position.copy(camera.target).add(offset)
        camera.updateMatrixWorld()
        // the middle: the ground point it held back under it
        const now = groundAt({clientX: p.mx, clientY: p.my})
        if (gesture.mid && now) {
            const dx = gesture.mid[0] - now[0], dz = gesture.mid[1] - now[1]
            camera.position.x += dx; camera.position.z += dz
            camera.target.x += dx; camera.target.z += dz
        }
        camera.setDirty()
        camera.updateMatrixWorld()
        gesture = {d: p.d, a: p.a, mid: groundAt({clientX: p.mx, clientY: p.my})}
    }

    // ── Outlines (at once) and builds (as soon as they are ready)
    let outlineQueued = false
    let islands: Island[] = []
    let lastOutlineMs = 0
    function scheduleOutline() {
        if (outlineQueued) return
        outlineQueued = true
        requestAnimationFrame(() => { outlineQueued = false; refresh(false) })
    }

    /** One island in parts by level (the raised part a lot of its own, its storey higher) */
    function partsOf(is: Island): {island: Island, level: number}[] {
        const levels = new Set(is.cells.map(i => level[i]))
        if (levels.size === 1) return [{island: is, level: level[is.cells[0]]}]
        const out: {island: Island, level: number}[] = []
        const inIsland = new Set(is.cells)
        const seen = new Set<number>()
        for (const start of is.cells) {
            if (seen.has(start)) continue
            const L = level[start], comp: number[] = [], stack = [start]
            seen.add(start)
            while (stack.length) {
                const j = stack.pop()!
                comp.push(j)
                const x = j % grid.w
                for (const k of [x > 0 ? j - 1 : -1, x < grid.w - 1 ? j + 1 : -1, j - grid.w, j + grid.w]) {
                    if (k < 0 || seen.has(k) || !inIsland.has(k) || level[k] !== L) continue
                    seen.add(k)
                    stack.push(k)
                }
            }
            comp.sort((a, b) => a - b)
            if (comp.length * grid.cell * grid.cell < outliner.options.minArea) continue
            const part = outlineIsland(grid, comp, is.key + '/' + L + '/' + comp[0], outliner.options)
            if (part) out.push({island: part, level: L})
        }
        return out
    }

    const majority = (cells: number[], arr: Uint8Array | Uint32Array) => {
        const n = new Map<number, number>()
        for (const i of cells) n.set(arr[i], (n.get(arr[i]) ?? 0) + 1)
        return [...n.entries()].reduce((a, b) => b[1] > a[1] ? b : a)[0]
    }

    function refresh(final: boolean) {
        const t0 = performance.now()
        islands = outliner.islands(grid)
        lastOutlineMs = performance.now() - t0
        // the outlines and the spines' paths
        for (const c of [...overlay.children]) if (c !== strokeLine) { c.removeFromParent(); (c as Line).geometry?.dispose() }
        const wanted: Piece[] = []
        thin = {wings: 0, yards: 0, dropped: 0, none: 0, need: 0}
        for (const is of islands) {
            const family = majority(is.cells, fam), s = majority(is.cells, seed)
            const f = FAMILIES[family] ?? FAMILIES[0]
            for (const part of partsOf(is)) {
                overlay.add(loopLine(part.island.outline))
                if (f.id === 'house' || f.id === 'cottage') wanted.push(...housePieces(part.island, f, s, part.level))
                else wanted.push(...islandPieces(part.island, f, s, part.level))
            }
        }
        for (const sp of spines) {
            const f = FAMILIES[sp.family]
            if (sp.points.length < 2 || !f.spine) continue
            const {path, corners} = spinePath(sp.points, f.spine)
            if (path.length < 2) continue
            overlay.add(pathLine(path))
            wanted.push(...spinePieces(modules(path, corners, f.spine.module), f, sp.seed, sp.level))
        }
        viewer.setDirty()
        if (final || !building) sync(wanted)
        else pendingWanted = wanted
        renderStatus()
    }

    const loopLine = (p: P2[]) => {
        const g = new BufferGeometry()
        g.setAttribute('position', new Float32BufferAttribute(p.flatMap(q => [q[0], 0.06, q[1]]), 3))
        const l = new LineLoop(g, lineMat)
        l.renderOrder = 9
        return l
    }
    const pathLine = (p: P2[]) => {
        const g = new BufferGeometry()
        g.setAttribute('position', new Float32BufferAttribute(p.flatMap(q => [q[0], 0.06, q[1]]), 3))
        const l = new Line(g, lineMat)
        l.renderOrder = 9
        return l
    }

    // ── Pieces: what is to be built, each a grammar module with its params at a place (or an outline mesh)
    interface Piece {key: string, module?: string, params?: Record<string, number | string>, seed?: number, x: number, z: number, yaw: number, lawn?: P2[]}

    // ── A house on a drawn outline: rooms only where they fit
    // A house needs room for rooms: the parts of the outline narrower than that (a spike, an arm, a comb's teeth) gave
    // walls a storey high on a strip under a ridge, fins, and gable ends at every tip. The island in two by an opening
    // with a disc (outline.ts openCells): the body, as wide as the disc everywhere, is the house; each thin part that is
    // still wide enough for a low room is a wing a storey lower, the rest is yard (a lawn), and the bits too small for
    // either are left out. The info line says what was done
    // (the grammar's own floor: a piece of the lot under 2.4 m is yard; a little over it, for the snapping)
    const HOUSE_MIN = 2.6, WING_MIN = 2.6, YARD = 1.2
    let thin = {wings: 0, yards: 0, dropped: 0, none: 0, need: 0}
    function housePieces(is: Island, f: Family, s: number, lv: number): Piece[] {
        const yard = YARD
        const {body, thin: arms} = openCells(grid, is.cells, yard + HOUSE_MIN / 2)
        const out: Piece[] = []
        const minArea = outliner.options.minArea
        const outlineOf = (cells: number[], tag: string) => cells.length * grid.cell * grid.cell < minArea ? null : outlineIsland(grid, cells, is.key + tag + cells[0], outliner.options)
        for (const b of body) {
            const o = outlineOf(b, '/b')
            if (o) out.push(...islandPieces(o, f, s, lv))
        }
        if (!body.length) { thin.none++; thin.need = Math.max(thin.need, 2 * yard + HOUSE_MIN) }
        for (const a of arms) {
            // a wing: the arm's own opening with a narrower disc keeps most of it (a lower room, a narrow yard round it)
            const wing = openCells(grid, a, WING_MIN / 2)
            const kept = wing.body.reduce((n, c) => n + c.length, 0)
            if (body.length && kept > a.length * 0.6) {
                for (const w of wing.body) {
                    const o = outlineOf(joined(w, body, yard + 0.1), '/w')
                    if (o) { out.push(wingPiece(o, f, s, lv)); thin.wings++ }
                }
                for (const r of wing.thin) { const o = outlineOf(r, '/y'); if (o) { out.push({key: `${f.id}|${s}|${lv}|${o.key}|lawn`, x: 0, z: 0, yaw: 0, lawn: o.outline}); thin.yards++ } }
                continue
            }
            const o = outlineOf(a, '/y')
            if (o) { out.push({key: `${f.id}|${s}|${lv}|${o.key}|lawn`, x: 0, z: 0, yaw: 0, lawn: o.outline}); if (body.length) thin.yards++ } else thin.dropped++
        }
        return out
    }
    /**
     * A wing's cells grown into the house's body by `d` (its yard strip: the wing reaches the house's wall instead of
     * standing apart behind two yards): its end (the cells next to the body) swept straight on into the body, the way
     * from the end's middle to the middle of the body cells along it
     */
    function joined(wing: number[], bodies: number[][], d: number): number[] {
        const set = new Set(wing), inBody = new Set(bodies.flat()), w = grid.w
        const xy = (i: number) => [i % w, Math.floor(i / w)]
        const ends: number[] = [], along = new Set<number>()
        for (const i of wing) {
            const [x] = xy(i)
            const nb = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w].filter(j => inBody.has(j))
            if (nb.length) { ends.push(i); for (const j of nb) along.add(j) }
        }
        if (!ends.length) return wing
        let ex = 0, ez = 0, bx = 0, bz = 0
        for (const i of ends) { const [x, z] = xy(i); ex += x; ez += z }
        for (const j of along) { const [x, z] = xy(j); bx += x; bz += z }
        let dx = bx / along.size - ex / ends.length, dz = bz / along.size - ez / ends.length
        const l = Math.hypot(dx, dz)
        if (l < 1e-6) return wing
        dx /= l; dz /= l
        const steps = Math.ceil(d / grid.cell * 2)
        for (const i of ends) {
            const [x, z] = xy(i)
            for (let k = 1; k <= steps; k++) {
                const j = Math.round(z + dz * k / 2) * w + Math.round(x + dx * k / 2)
                if (inBody.has(j)) set.add(j)
            }
        }
        return [...set].sort((p, q) => p - q)
    }
    /**
     * A wing: the house's grammar a storey lower (three quarters of a storey), on the arm's outline grown into the
     * house's yard: no yard of its own, its walls on the painted edge and its end at the house's wall
     */
    function wingPiece(is: Island, f: Family, s: number, lv: number): Piece {
        const fp = footprintOf(is.outline)
        const cottage = f.id === 'cottage'
        return {key: `${f.id}|wing|${s}|${lv}|${is.key}`, module: 'draw-house', params: {footprint: fp, Storeys: 0.75 + lv, Yard: 0, ...cottage ? {Style: 1, Pitch: 50} : {}}, seed: s, x: 0, z: 0, yaw: 0}
    }

    function islandPieces(is: Island, f: Family, s: number, lv: number): Piece[] {
        const key = `${f.id}|${s}|${lv}|${is.key}`
        if (f.id === 'yard') {
            // a lawn the shape of the island, a low wall round it (posts at its corners)
            const out: Piece[] = [{key: key + '|lawn', x: 0, z: 0, yaw: 0, lawn: is.outline}]
            const ring = [...is.corners, is.corners[0]]
            const corners = ring.map((_, i) => i).slice(1, -1)
            for (const m of modules(ring, corners, 2)) out.push(modulePiece(key, m, 'draw-wall', {depth: 0.35, WallH: 0.8 + 0.5 * lv, PostA: m.first ? 1 : 0, PostB: m.corner || m.last ? 1 : 0}, s))
            return out
        }
        // the island's outline as the lot's footprint (world XZ: the module builds where the points are), its longest
        // edge first (the door's wall); the mm is enough
        const fp = footprintOf(is.outline)
        if (f.id === 'field') return [{key, module: 'draw-field', params: {footprint: fp, Growth: 0.25 + 0.25 * Math.min(3, lv)}, seed: s, x: 0, z: 0, yaw: 0}]
        if (f.id === 'house') return [{key, module: 'draw-house', params: {footprint: fp, Storeys: 1 + lv, Yard: YARD}, seed: s, x: 0, z: 0, yaw: 0}]
        // a cottage: the same on its outline, limewashed and thatched, lower and steeper (the cottage grammar's rectangles
        // do not survive being clipped to a drawn outline: its splits overrun the narrow pieces)
        return [{key, module: 'draw-house', params: {footprint: fp, Storeys: 1 + lv, Yard: YARD, Style: 1, Pitch: 50}, seed: s, x: 0, z: 0, yaw: 0}]
    }

    /** A polygon as a footprint param: its longest edge first, to the millimetre */
    function footprintOf(p: P2[]): string {
        let k = 0, best = -1
        for (let i = 0; i < p.length; i++) {
            const a = p[i], c = p[(i + 1) % p.length], l = Math.hypot(c[0] - a[0], c[1] - a[1])
            if (l > best + 1e-9) { best = l; k = i }
        }
        const q = [...p.slice(k), ...p.slice(0, k)]
        return JSON.stringify(q.map(([x, z]) => [Math.round(x * 1000) / 1000, Math.round(z * 1000) / 1000]))
    }

    function modulePiece(key: string, m: Module, module: string, params: Record<string, number>, s: number): Piece {
        const r = (v: number) => Math.round(v * 20) / 20
        return {key: `${key}|${m.index}|${r(m.x)},${r(m.z)},${r(m.yaw)}`, module, params: {width: Math.max(0.5, r(m.length)), ...params}, seed: s, x: m.x, z: m.z, yaw: m.yaw}
    }

    function spinePieces(ms: Module[], f: Family, s: number, lv: number): Piece[] {
        const key = `${f.id}|${s}|${lv}`
        return ms.map(m => {
            if (f.id === 'wall') return modulePiece(key, m, f.module, {depth: f.depth!, WallH: 1.5 + 0.8 * lv, PostA: m.first ? 1 : 0, PostB: m.corner || m.last ? 1 : 0}, s)
            if (f.id === 'train') return modulePiece(key, m, f.module, {depth: f.depth!, First: m.first ? 1 : 0}, s + m.index)
            return modulePiece(key, m, f.module, {depth: f.depth!}, s)
        })
    }

    // ── Building: the pieces not yet built, one module load at a time; equal modules cloned from a cache
    const live = new Map<string, Object3D>()
    const cache = new Map<string, Promise<IObject3D | undefined>>()
    let building = false, pendingWanted: Piece[] | null = null
    let strokeEndAt = 0, lastBuildMs = 0, lastBuilt = 0, madeSinceStroke = 0
    const buildTimes: number[] = []
    const lawnMat = new PhysicalMaterial({color: new Color('#7f9b55'), roughness: 1})

    async function sync(wanted: Piece[]) {
        if (building) { pendingWanted = wanted; return }
        building = true
        const keys = new Set(wanted.map(p => p.key))
        for (const [k, o] of live) if (!keys.has(k)) { o.removeFromParent(); live.delete(k) }
        let made = 0
        for (const p of wanted) {
            if (live.has(p.key)) continue
            if (pendingWanted) break
            const o = await make(p)
            if (!o) continue
            live.set(p.key, o)
            built.add(o)
            made++
            viewer.setDirty()
        }
        building = false
        madeSinceStroke += made
        // the time from the end of a stroke (or an action) until everything it changed is built
        if (!pendingWanted && strokeEndAt) { lastBuildMs = performance.now() - strokeEndAt; lastBuilt = madeSinceStroke; strokeEndAt = 0; madeSinceStroke = 0; buildTimes.push(lastBuildMs) }
        renderStatus()
        if (pendingWanted) { const w = pendingWanted; pendingWanted = null; sync(w) }
    }

    async function make(p: Piece): Promise<Object3D | undefined> {
        if (p.lawn) {
            const shape = new Shape(p.lawn.map(([x, z]) => new Vector2(x, -z)))
            const g = new ShapeGeometry(shape)
            g.rotateX(-Math.PI / 2)
            const m = new Mesh(g, lawnMat)
            m.position.y = 0.01
            m.receiveShadow = true
            return m
        }
        const ck = p.module + JSON.stringify(p.params) + '|' + p.seed
        let src = cache.get(ck)
        if (!src) {
            src = viewer.load<IObject3D>(GENERATORS + 'model-grammar-' + p.module + '.js', {fileExtension: 'tpgen', seed: p.seed, params: p.params}).then(o => {
                if (o) { o.removeFromParent(); o.traverse(c => { if ((c as any).isMesh) { c.castShadow = true; c.receiveShadow = true } }) }
                return o ?? undefined
            })
            cache.set(ck, src)
            if (cache.size > 400) cache.delete(cache.keys().next().value!)
        }
        const o = await src
        if (!o) return undefined
        const c = o.clone()
        c.position.set(p.x, 0, p.z)
        c.rotation.set(0, -p.yaw, 0)
        return c
    }

    // ── The bars
    const famBar = document.getElementById('gd-families')!, toolBar = document.getElementById('gd-tools')!, status = document.getElementById('gd-status')!
    function renderFamilies() {
        famBar.innerHTML = FAMILIES.map((f, i) => `<button data-f="${i}" class="${state.family === i ? 'on' : ''}" title="${f.kind === 'spine' ? 'Drawn along the stroke' : 'An island'}"><b>${f.icon}</b>${f.label}</button>`).join('')
        for (const b of famBar.querySelectorAll<HTMLButtonElement>('button')) b.onclick = () => { state.family = Number(b.dataset.f); if (state.tool !== 'draw') { state.tool = 'draw'; setControls(false) } renderFamilies(); renderTools() }
    }
    function renderTools() {
        const tools: [Tool, string, string][] = [['view', '⟲', 'View'], ['draw', '✎', 'Draw'], ['raise', '▲', 'Raise'], ['erase', '⌫', 'Erase'], ['pull', '✋', 'Pull']]
        toolBar.innerHTML = tools.map(([t, i, l]) => `<button data-t="${t}" class="${state.tool === t ? 'on' : ''}"><b>${i}</b>${l}</button>`).join('')
            + '<span class="sep"></span>'
            + `<button data-a="undo" ${undo.length ? '' : 'disabled'}><b>↶</b>Undo</button><button data-a="redo" ${redo.length ? '' : 'disabled'}><b>↷</b>Redo</button>`
            + '<button data-a="shuffle"><b>⚄</b>Shuffle</button><button data-a="clear"><b>✕</b>Clear</button><button data-a="glb"><b>⤓</b>GLB</button>'
            + `<span class="sep"></span><label>Brush <input id="gd-brush" type="range" min="0.5" max="4" step="0.1" value="${state.brush}"></label>`
        for (const b of toolBar.querySelectorAll<HTMLButtonElement>('button[data-t]')) b.onclick = () => { state.tool = b.dataset.t as Tool; setControls(state.tool === 'view'); renderTools() }
        for (const b of toolBar.querySelectorAll<HTMLButtonElement>('button[data-a]')) b.onclick = () => action(b.dataset.a!)
        const br = document.getElementById('gd-brush') as HTMLInputElement
        br.oninput = () => { state.brush = Number(br.value) }
    }
    function action(a: string) {
        if (a === 'undo' && undo.length) {
            redo.push(snapshot()); restore(undo.pop()!)
        } else if (a === 'redo' && redo.length) {
            undo.push(snapshot()); restore(redo.pop()!)
        } else if (a === 'shuffle') {
            remember()
            // a new seed for each island (all its cells) and each spine
            const map = new Map<number, number>()
            for (let i = 0; i < seed.length; i++) if (grid.a[i] > 0.5) { if (!map.has(seed[i])) map.set(seed[i], 1 + Math.floor(Math.random() * 1e6)); seed[i] = map.get(seed[i])! }
            for (const s of spines) s.seed = 1 + Math.floor(Math.random() * 1e6)
        } else if (a === 'clear') {
            remember(); grid.clear(); fam.fill(0); level.fill(0); seed.fill(0); spines = []
        } else if (a === 'glb') {
            exportGlb(); return
        }
        strokeEndAt = performance.now()
        renderTools()
        refresh(true)
    }
    async function exportGlb() {
        const blob = await viewer.export(built as unknown as IObject3D)
        if (!blob) return
        const a = document.createElement('a')
        a.href = URL.createObjectURL(blob)
        a.download = 'grammar-draw.glb'
        a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 2000)
    }
    const note = document.getElementById('gd-note')!
    function renderStatus() {
        const n = live.size
        // what the houses made of their thin parts
        const parts: string[] = []
        if (thin.none) parts.push(`${thin.none === 1 ? 'an island is' : thin.none + ' islands are'} too thin for a house: paint it at least ${thin.need.toFixed(1)} m across (it is a yard now)`)
        if (thin.wings) parts.push(`${thin.wings} thin part${thin.wings > 1 ? 's' : ''} became a lower wing`)
        if (thin.yards) parts.push(`${thin.yards} too thin for rooms became yard`)
        note.textContent = parts.length ? parts.join(' · ') + '.' : ''
        note.style.display = parts.length ? '' : 'none'
        status.textContent = `${islands.length} islands · ${spines.length} spines · ${n} pieces · outline ${lastOutlineMs.toFixed(1)} ms · last build ${lastBuildMs.toFixed(0)} ms (${lastBuilt} new)${building ? ' · building…' : ''}`
    }
    window.addEventListener('keydown', e => {
        const k = e.key.toLowerCase()
        if (!(e.ctrlKey || e.metaKey) || (k !== 'z' && k !== 'y')) return
        e.preventDefault()
        action(k === 'y' || e.shiftKey ? 'redo' : 'undo')
    })
    renderFamilies()
    renderTools()
    renderStatus()

    // ── The handle for tests: draw strokes in world coordinates, wait for the builds, the stats
    const api = {
        get state() { return state },
        get islands() { return islands },
        get spines() { return spines },
        get pieces() { return live.size },
        /** what is built: each piece's key (its family first) */
        get pieceKeys() { return [...live.keys()] },
        familyAt: (p: P2) => { const i = cellOf(p); return i >= 0 ? FAMILIES[fam[i]]?.id : undefined },
        get building() { return building || !!pendingWanted },
        stats: () => ({islands: islands.length, spines: spines.length, pieces: live.size, outlineMs: lastOutlineMs, buildMs: lastBuildMs, built: lastBuilt}),
        /** each stroke's time to built, ms */
        get buildTimes() { return buildTimes.slice() },
        /** a stroke through world points with a tool and a family (index or id) */
        stroke(points: P2[], o: {tool?: Tool, family?: number | string, brush?: number} = {}) {
            if (o.tool) state.tool = o.tool
            if (o.family !== undefined) state.family = typeof o.family === 'number' ? o.family : FAMILIES.findIndex(f => f.id === o.family)
            if (o.brush) state.brush = o.brush
            begin(points[0])
            for (const p of points.slice(1)) move(p)
            end()
        },
        action,
        async settled() {
            while (building || pendingWanted) await new Promise(r => setTimeout(r, 100))
            return api.stats()
        },
        exportGlb: async() => (await viewer.export(built as unknown as IObject3D))?.size ?? 0,
        /** the camera: its place and target, the target's distance, the azimuth and the tilt (radians) */
        camera: () => {
            const o = camera.position.clone().sub(camera.target)
            return {position: camera.position.toArray(), target: camera.target.toArray(), distance: o.length(), azimuth: Math.atan2(o.x, o.z), polar: Math.acos(o.y / o.length())}
        },
        /** the camera looking at a ground point from a distance (its turn and tilt as they are) */
        look: (x: number, z: number, distance: number) => {
            const o = camera.position.clone().sub(camera.target).setLength(distance)
            camera.target.set(x, 0, z)
            camera.position.copy(camera.target).add(o)
            camera.setDirty()
        },
        /** a world point's place on the screen (CSS px) */
        screenOf: (x: number, z: number) => {
            const v = new Vector3(x, 0, z).project(camera as any), r = viewer.canvas.getBoundingClientRect()
            return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]
        },
        /** the highest point of what is built over a box of the ground (world XZ, rays down every half metre), m: a fin's test */
        heightIn: (x0: number, z0: number, x1: number, z1: number) => {
            let top = 0
            const rc = new Raycaster(), down = new Vector3(0, -1, 0)
            built.updateMatrixWorld(true)
            for (let x = x0; x <= x1 + 1e-6; x += 0.5) for (let z = z0; z <= z1 + 1e-6; z += 0.5) {
                rc.set(new Vector3(x, 100, z), down)
                const hit = rc.intersectObject(built as any, true)[0]
                if (hit && hit.point.y > top) top = hit.point.y
            }
            return top
        },
        /** what the houses made of their thin parts in the last refresh */
        get thin() { return {...thin} },
    }
    ;(window as any).__draw = api
    refresh(true)
}


_testStart()
init().finally(_testFinish)
