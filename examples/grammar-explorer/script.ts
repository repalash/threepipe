import {
    _testFinish,
    _testStart,
    BufferAttribute,
    BufferGeometry,
    BoxGeometry,
    Color,
    DirectionalLight2,
    InstancedMesh,
    LoadingScreenPlugin,
    Material,
    Mesh,
    MOUSE,
    Object3D,
    PhysicalMaterial,
    PlaneGeometry,
    Raycaster,
    SRGBColorSpace,
    ThreeViewer,
    TOUCH,
    Vector2,
    Vector3,
} from 'threepipe'
import type {LotGroup, LotJob, LotMesh, WorkerGrammar, WorkerReply} from './worker.js'

// An endless field of buildings from shape grammars (generators/grammars: CGA text, derived by the grammar engine of
// generators/lib/grammar, a port of symbios-shape and bevy_symbios_shape). Every lot is another variation: each of the
// grammar's parameters drifts over the plane as its own slow noise, so neighbours differ a little and walking anywhere
// moves through all of them at once; or two parameters are pinned to the axes for an exact sweep. Lots are derived in
// workers as the view moves, and drawn as one InstancedMesh per piece shape and material for all lots together.

const GRAMMARS = ['ruins', 'facade-street', 'parametric-hall', 'detailed-villa', 'medieval-castle', 'simple-building']
// import.meta.url through a const: the dev server rewrites `new URL('…', import.meta.url)` as an asset URL (and drops a
// folder's trailing slash); these are plain run-time URLs, the same in the dev server and the built example
const here = import.meta.url
const GRAMMAR_DIR = new URL('../../generators/grammars/', here).href
/** Pieces on screen at most: lots further away wait until the view comes closer */
const PIECE_BUDGET = 350_000

// The engine's grammar parsing and the parameters of a grammar module, loaded at run time (see worker.ts: tsc compiles
// the examples file by file and must not compile the built generators). Only what is used is typed here.
interface GeneratorParam {type: string, default: number, min?: number, max?: number, step?: number, label?: string}
interface Engine {
    parseGrammarText(text: string): {lot?: [number, number], root?: string, label?: string, stylePresets: Record<string, Record<string, number>>}
    grammarParams(grammar: unknown): Record<string, GeneratorParam>
}
interface RegistryData {materials?: Record<string, {color: string, roughness?: number, metalness?: number, opacity?: number}>, defaultMaterial?: {color: string, roughness?: number, metalness?: number, opacity?: number}}
interface Grammar {
    name: string, label: string, text: string, registry: RegistryData, root: string, lot: [number, number]
    /** the attrs, with their ranges (the lot's width and depth stay at the grammar's) */
    params: [string, GeneratorParam][]
}
/** A lot: its cell, grammar, parameters and seed, and once derived, its pieces in each pool */
interface Lot {key: string, i: number, j: number, grammar: string, attrs: Record<string, number>, seed: number, pieces?: number, pools?: string[]}

// ── Noise: smooth value noise over the plane, one field per parameter (its own offset), and a hash for seeds
function hash(i: number, j: number, k: number): number {
    let h = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263) ^ Math.imul(k | 0, 1274126177)
    h = Math.imul(h ^ (h >>> 13), 1103515245)
    return (h ^ (h >>> 16)) >>> 0
}
function valueNoise(x: number, y: number, k: number): number {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy)
    const v = (a: number, b: number) => hash(xi + a, yi + b, k) / 4294967296
    return (v(0, 0) * (1 - sx) + v(1, 0) * sx) * (1 - sy) + (v(0, 1) * (1 - sx) + v(1, 1) * sx) * sy
}
/** Two octaves, stretched to fill 0..1 better (value noise sits near the middle) */
function field(x: number, y: number, k: number): number {
    const n = (valueNoise(x, y, k) * 0.7 + valueNoise(x * 2.3 + 17, y * 2.3 - 5, k + 911) * 0.3 - 0.5) * 1.6 + 0.5
    return Math.min(1, Math.max(0, n))
}
/** 0 → 1 → 0 over 2 periods, continuous: an axis sweeps a parameter up and back down, forever */
const triangle = (x: number) => 1 - Math.abs(((x % 2) + 2) % 2 - 1)

/** What the page sends to a lot deriver, and gets back: a worker, or the page itself (where no worker can start) */
interface Deriver {postMessage(msg: unknown): void, onmessage: ((ev: MessageEvent<WorkerReply>) => void) | null}

/**
 * The lot derivers. Each is a module worker of worker.js, once it says it is ready (its engine loaded). A page with
 * an opaque origin may not run workers (the files host serves its pages sandboxed): Chromium refuses to start one,
 * Safari starts it and it never runs. Then (or when a worker reports an error, or says nothing for a while) one
 * deriver on the page itself, which runs the worker's code a lot per task, so the page stays responsive.
 */
async function startDerivers(url: string, count: number): Promise<Deriver[]> {
    let workers: Worker[] = []
    try {
        workers = Array.from({length: count}, () => new Worker(url, {type: 'module'}))
        const ready = await Promise.all(workers.map(w => new Promise<boolean>(resolve => {
            const timer = setTimeout(() => resolve(false), 8000)
            w.onmessage = (ev: MessageEvent) => { clearTimeout(timer); resolve(ev.data?.ready === true) }
            w.onerror = () => { clearTimeout(timer); resolve(false) }
        })))
        if (ready.every(Boolean)) {
            for (const w of workers) { w.onmessage = null; w.onerror = null }
            return workers
        }
        console.warn('grammar explorer: workers did not start; lots are derived on the page')
    } catch (e) {
        if ((e as Error).name !== 'SecurityError') throw e
    }
    for (const w of workers) w.terminate()
    const {handleMessage} = await import(url) as typeof import('./worker.js')
    const local: Deriver = {
        onmessage: null,
        postMessage(msg: any) {
            setTimeout(async() => {
                const out = await handleMessage(msg)
                if (out) local.onmessage?.({data: out.reply} as MessageEvent<WorkerReply>)
            }, 0)
        },
    }
    return [local]
}

async function init() {
    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: true,
        renderScale: 'auto',
        plugins: [LoadingScreenPlugin],
    })
    viewer.scene.setBackgroundColor('#dfe4ea')
    // a sun, so walls facing different ways shade apart (the environment alone lights them almost alike)
    const sun = new DirectionalLight2(0xfff4e6, 2.2)
    sun.position.set(0.55, 1, 0.35)
    viewer.scene.addObject(sun)
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')

    // ── The grammars: their text, registry and parameters
    const engine = await import(new URL('../../generators/dist/model-grammar.js', here).href).then(async m => ({
        ...await import(new URL('../../generators/dist/lib/grammar/index.js', here).href), ...m,
    })) as Engine
    const grammars = new Map<string, Grammar>()
    await Promise.all(GRAMMARS.map(async name => {
        const [text, registry] = await Promise.all([
            fetch(GRAMMAR_DIR + name + '.cga').then(r => r.text()),
            fetch(GRAMMAR_DIR + name + '.json').then(r => r.json()),
        ])
        const parsed = engine.parseGrammarText(text)
        const params = Object.entries(engine.grammarParams(parsed)).filter(([k]) => k !== 'width' && k !== 'depth')
        grammars.set(name, {name, label: parsed.label ?? name, text, registry, root: parsed.root ?? 'Lot', lot: parsed.lot ?? [16, 16], params})
    }))

    // ── Settings (the panel below changes them; a change starts the field over)
    const settings = {grammar: 'ruins', mode: 'fields' as 'fields' | 'axes', scale: 6, axisX: '', axisY: '', sweep: 8}
    let generation = 0
    const grammarList = () => settings.grammar === 'mix' ? GRAMMARS : [settings.grammar]
    /** A grammar's grid: its lot with a street around it (each grammar has its own: a castle's lot is 75 m, a house's 15) */
    const spacingOf = (name: string) => Math.max(...grammars.get(name)!.lot) * 1.25 + 4
    /** 'All, as districts': square districts of this size, each of one grammar (a coarse noise picks) */
    const DISTRICT = 260
    const districtGrammar = (dx: number, dz: number) => GRAMMARS[Math.min(GRAMMARS.length - 1, Math.floor(field(dx / 2.3 + 300, dz / 2.3 - 200, 77) * GRAMMARS.length))]
    /**
     * Whether a grammar's cell (i, j) is on the field: always with one grammar; with districts, when its district chose
     * this grammar and the whole cell is inside the district (so lots of neighbouring districts never overlap)
     */
    function cellOnField(name: string, i: number, j: number): boolean {
        if (settings.grammar !== 'mix') return true
        const s = spacingOf(name), x = i * s, z = j * s, dx = Math.floor(x / DISTRICT), dz = Math.floor(z / DISTRICT)
        if (districtGrammar(dx, dz) !== name) return false
        const fx = x - dx * DISTRICT, fz = z - dz * DISTRICT
        return fx >= s / 2 && fx <= DISTRICT - s / 2 && fz >= s / 2 && fz <= DISTRICT - s / 2
    }
    /** A cell's parameters: every attr from its noise field, or the two axis attrs from the cell's column and row */
    function attrsAt(g: Grammar, i: number, j: number): Record<string, number> {
        const out: Record<string, number> = {}
        g.params.forEach(([name, p], k) => {
            let t: number | undefined
            if (settings.mode === 'fields') t = field(i / settings.scale + k * 31.7, j / settings.scale - k * 17.3, 1000 + k)
            else if (name === settings.axisX) t = triangle(i / settings.sweep)
            else if (name === settings.axisY) t = triangle(j / settings.sweep)
            if (t === undefined || p.min === undefined || p.max === undefined) { out[name] = p.default; return }
            let v = p.min + t * (p.max - p.min)
            if (p.step) v = Math.round((v - p.min) / p.step) * p.step + p.min
            out[name] = Number(Math.min(p.max, Math.max(p.min, v)).toFixed(6))
        })
        return out
    }

    // ── Drawing: geometries by mesh key, materials by grammar and id, a pool (one InstancedMesh) per mesh and material
    const root = new Object3D()
    root.name = 'Grammar field'
    viewer.scene.addObject(root)
    const geometries = new Map<string, BufferGeometry>()
    const materials = new Map<string, Material>()
    interface Pool {mesh?: InstancedMesh, geometry: BufferGeometry, material: Material, parts: Map<string, Float32Array>, dirty: boolean}
    const pools = new Map<string, Pool>()
    function materialOf(grammar: string, group: LotGroup): Material {
        const key = grammar + '|' + group.material
        let m = materials.get(key)
        if (m) return m
        const reg = grammars.get(grammar)!.registry
        const data = group.color ? undefined : group.material === '(default)' ? reg.defaultMaterial : reg.materials?.[group.material]
        const mat = new PhysicalMaterial({roughness: data?.roughness ?? 0.8, metalness: data?.metalness ?? 0})
        if (data) mat.color.setStyle(data.color, SRGBColorSpace)
        else if (group.color) mat.color.setRGB(group.color[0], group.color[1], group.color[2], SRGBColorSpace)
        if (data?.opacity !== undefined && data.opacity < 1) { mat.transparent = true; mat.opacity = data.opacity }
        mat.name = group.material
        materials.set(key, m = mat as Material)
        return m
    }
    function geometryOf(m: LotMesh) {
        if (geometries.has(m.key)) return
        const g = new BufferGeometry()
        g.setAttribute('position', new BufferAttribute(m.positions, 3))
        g.setAttribute('normal', new BufferAttribute(m.normals, 3))
        g.setIndex(new BufferAttribute(m.indices, 1))
        geometries.set(m.key, g)
    }
    function addPart(poolKey: string, geometry: BufferGeometry, material: Material, lot: string, matrices: Float32Array) {
        let pool = pools.get(poolKey)
        if (!pool) pools.set(poolKey, pool = {geometry, material, parts: new Map(), dirty: true})
        pool.parts.set(lot, matrices)
        pool.dirty = true
    }
    /** Fills the dirty pools' instances from their lots' parts (a bigger InstancedMesh when it no longer fits) */
    function flush() {
        let changed = false
        for (const [key, pool] of pools) {
            if (!pool.dirty) continue
            pool.dirty = false
            changed = true
            let count = 0
            for (const m of pool.parts.values()) count += m.length / 16
            if (count === 0) {
                if (pool.mesh) { root.remove(pool.mesh); pool.mesh.dispose() }
                pools.delete(key)
                continue
            }
            if (!pool.mesh || pool.mesh.instanceMatrix.count < count) {
                if (pool.mesh) { root.remove(pool.mesh); pool.mesh.dispose() }
                pool.mesh = new InstancedMesh(pool.geometry, pool.material, Math.ceil(count * 1.5))
                pool.mesh.frustumCulled = false // its instances are all over the field
                root.add(pool.mesh)
            }
            const array = pool.mesh.instanceMatrix.array as Float32Array
            let o = 0
            for (const m of pool.parts.values()) { array.set(m, o); o += m.length }
            pool.mesh.count = count
            pool.mesh.instanceMatrix.needsUpdate = true
        }
        if (changed) viewer.setDirty()
    }

    // the ground, and a paved pad under each lot (a pool of its own)
    const ground = new Mesh(new PlaneGeometry(6000, 6000), new PhysicalMaterial({color: new Color('#c9cfc2'), roughness: 1}))
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -0.1
    root.add(ground)
    // the pads' tops stay below the grammars' floors (at 0) and the ground below the pads: no two surfaces share a plane
    const padGeometry = new BoxGeometry(1, 0.05, 1).translate(0.5, -0.04, 0.5)
    const padMaterial = new PhysicalMaterial({color: new Color('#b4b8ae'), roughness: 1})

    // ── Lots and workers
    const lots = new Map<string, Lot>()
    const queue: Lot[] = []
    const workers: {worker: Deriver, busy?: Lot}[] = []
    const grammarData: Record<string, WorkerGrammar> = Object.fromEntries([...grammars.values()].map(g => [g.name, {text: g.text, registry: g.registry, root: g.root}]))
    const workerCount = Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 4) - 1))
    let pieceTotal = 0, lotsDone = 0, msTotal = 0, firstDone = false
    // worker.js once built; the dev server serves this script and the worker as .ts
    const derivers = await startDerivers(new URL(/\.ts(\?|$)/.test(here) ? './worker.ts' : './worker.js', here).href, workerCount)
    for (const worker of derivers) {
        worker.postMessage({type: 'grammars', grammars: grammarData})
        const slot: {worker: Deriver, busy?: Lot} = {worker}
        worker.onmessage = (ev: MessageEvent<WorkerReply>) => {
            const lot = slot.busy
            slot.busy = undefined
            const reply = ev.data
            // a mesh comes once from each worker: keep it even when its lot is no longer wanted (later lots use it)
            if (!('error' in reply)) for (const m of reply.meshes) geometryOf(m)
            if (lot && lots.get(lot.key) === lot) {
                if ('error' in reply) console.warn('grammar explorer: lot', lot.key, reply.error)
                else placeLot(lot, reply)
            }
            pump()
        }
        workers.push(slot)
    }
    function placeLot(lot: Lot, reply: Extract<WorkerReply, {groups: LotGroup[]}>) {
        lot.pools = []
        for (const group of reply.groups) {
            const poolKey = lot.grammar + '|' + group.mesh + '|' + group.material
            addPart(poolKey, geometries.get(group.mesh)!, materialOf(lot.grammar, group), lot.key, group.matrices)
            lot.pools.push(poolKey)
        }
        const g = grammars.get(lot.grammar)!, [x, z] = corner(lot, g)
        const pad = new Float32Array(16)
        pad.set([g.lot[0] + 2, 0, 0, 0, 0, 1, 0, 0, 0, 0, g.lot[1] + 2, 0, x - 1, 0, z - 1, 1])
        addPart('(pads)', padGeometry, padMaterial, lot.key, pad)
        lot.pools.push('(pads)')
        lot.pieces = reply.pieces
        pieceTotal += reply.pieces
        lotsDone++
        msTotal += reply.ms
    }
    function dropLot(lot: Lot) {
        lots.delete(lot.key)
        for (const key of lot.pools ?? []) {
            const pool = pools.get(key)
            if (pool && pool.parts.delete(lot.key)) pool.dirty = true
        }
        if (lot.pieces) pieceTotal -= lot.pieces
    }
    /** The world position of a lot's corner: its lot centred in its cell */
    const corner = (lot: Lot, g: Grammar): [number, number] => [lot.i * spacingOf(g.name) - g.lot[0] / 2, lot.j * spacingOf(g.name) - g.lot[1] / 2]
    function pump() {
        for (const slot of workers) {
            if (slot.busy) continue
            const lot = queue.shift()
            if (!lot) return
            if (lots.get(lot.key) !== lot) continue
            const g = grammars.get(lot.grammar)!, [x, z] = corner(lot, g)
            const job: LotJob = {id: lot.key, grammar: lot.grammar, attrs: lot.attrs, seed: lot.seed, width: g.lot[0], depth: g.lot[1], x, z}
            slot.busy = lot
            slot.worker.postMessage({type: 'job', job})
        }
    }

    // ── Which lots the view needs: the lots around the point the camera looks at, as far out as the camera is far
    // (within the piece budget); further lots are dropped, the rest queued nearest first
    const camera = viewer.scene.mainCamera
    const controls = camera.controls as any
    let lastView = ''
    function update() {
        const target: Vector3 = controls?.target ?? new Vector3()
        const distance = camera.position.distanceTo(target)
        const built = [...lots.values()].filter(l => l.pieces)
        const average = built.length ? pieceTotal / built.length : 800
        const reference = grammarList().reduce((a, n) => a + spacingOf(n), 0) / grammarList().length
        // the reach: about the distance to the target, within the lots the piece budget allows (and 14 cells)
        const budgetReach = Math.sqrt(PIECE_BUDGET / Math.max(50, average)) / 2 * reference
        const reach = Math.max(reference * 1.5, Math.min(budgetReach, distance * 0.8 + reference, reference * 14))
        const step = reference / 2
        const view = `${generation}:${Math.round(target.x / step)},${Math.round(target.z / step)},${Math.round(reach / step)}`
        if (view !== lastView) {
            lastView = view
            const near = (lot: Lot) => {
                const s = spacingOf(lot.grammar)
                return Math.max(Math.abs(lot.i * s - target.x), Math.abs(lot.j * s - target.z))
            }
            for (const lot of [...lots.values()]) if (near(lot) > reach + spacingOf(lot.grammar)) dropLot(lot)
            queue.length = 0
            const wanted: [string, number, number, number][] = []
            for (const name of grammarList()) {
                const s = spacingOf(name), r = Math.ceil(reach / s), ci = Math.round(target.x / s), cj = Math.round(target.z / s)
                for (let i = ci - r; i <= ci + r; i++) for (let j = cj - r; j <= cj + r; j++) {
                    if (cellOnField(name, i, j)) wanted.push([name, i, j, (i * s - target.x) ** 2 + (j * s - target.z) ** 2])
                }
            }
            wanted.sort((a, b) => a[3] - b[3])
            for (const [grammar, i, j] of wanted) {
                const key = `${generation}|${grammar}|${i},${j}`
                let lot = lots.get(key)
                if (!lot) {
                    lot = {key, i, j, grammar, attrs: attrsAt(grammars.get(grammar)!, i, j), seed: hash(i, j, 7 + GRAMMARS.indexOf(grammar)) % 1000000}
                    lots.set(key, lot)
                }
                if (lot.pieces === undefined && !workers.some(w => w.busy === lot)) queue.push(lot)
            }
            pump()
        }
        flush()
        const pending = queue.length + workers.filter(w => w.busy).length
        stats.textContent = `${[...lots.values()].filter(l => l.pieces).length} lots · ${pieceTotal.toLocaleString()} pieces · ${pools.size} meshes` +
            (pending ? ` · ${pending} to build` : '') + (lotsDone ? ` · ${(msTotal / lotsDone).toFixed(1)} ms a lot` : '')
        if (!firstDone && !pending && lotsDone) { firstDone = true; resolveFirst() }
    }
    let resolveFirst = () => {}
    const first = new Promise<void>(r => resolveFirst = r)

    /** Starts the field over (new settings): every lot is derived again */
    function restart() {
        generation++
        for (const lot of [...lots.values()]) dropLot(lot)
        queue.length = 0
        lastView = ''
        refreshAxes()
    }

    // ── The camera: a map's controls (drag to pan, right-drag to turn, wheel to zoom), WASD or arrows to walk
    if (controls) {
        controls.mouseButtons = {LEFT: MOUSE.PAN, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.ROTATE}
        controls.touches = {ONE: TOUCH.PAN, TWO: TOUCH.DOLLY_ROTATE}
        controls.screenSpacePanning = false
        controls.maxPolarAngle = 1.32
        controls.minDistance = 8
        controls.maxDistance = 700
    }
    // near and far from the distance to the target, not from the scene's bounds: the ground is 6 km wide, and a near
    // plane of 0.1 m with the camera 500 m out leaves a 24-bit depth buffer about 17 cm there (the lot pads and floors,
    // centimetres apart, fought on a phone); at 2 % of the distance it is about 2 mm
    camera.autoNearFar = false
    const fitDepth = () => {
        const d = camera.position.distanceTo(camera.target)
        const near = Math.max(0.1, d * 0.02), far = Math.max(400, d * 6 + 600)
        if (Math.abs(camera.near - near) > near * 0.05 || Math.abs(camera.far - far) > far * 0.05) {
            camera.near = near
            camera.far = far
            camera.updateProjectionMatrix()
        }
    }
    camera.position.set(70, 75, 95)
    camera.target.set(0, 0, 0)
    camera.setDirty()
    const keys = new Set<string>()
    window.addEventListener('keydown', e => { if (!(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement)) keys.add(e.key.toLowerCase()) })
    window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()))
    viewer.addEventListener('preFrame', () => {
        const f = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0)
        const r = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0)
        if (f || r) {
            const forward = new Vector3().subVectors(camera.target, camera.position).setY(0).normalize()
            const right = new Vector3().crossVectors(forward, new Vector3(0, 1, 0))
            const step = camera.position.distanceTo(camera.target) * 0.012
            const move = forward.multiplyScalar(f * step).add(right.multiplyScalar(r * step))
            camera.position.add(move)
            camera.target.add(move)
            camera.setDirty()
        }
        fitDepth()
        update()
    })

    // ── Click a lot: what it is (its grammar, parameters and seed) and its recipe to copy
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
        const lot = [...lots.values()].find(l => {
            const g = grammars.get(l.grammar)!, [x, z] = corner(l, g)
            return hit.point.x >= x - 1 && hit.point.x <= x + g.lot[0] + 1 && hit.point.z >= z - 1 && hit.point.z <= z + g.lot[1] + 1
        })
        if (lot) showLot(lot)
    })

    // ── The panel
    const panel = document.createElement('div')
    panel.id = 'explorer-panel'
    panel.innerHTML = `
        <h1>Grammar explorer</h1>
        <p>Every lot is another variation of a shape grammar. Drag to move, right-drag to turn, scroll to zoom, WASD to walk. Click a lot for its recipe.</p>
        <label>Grammar <select id="ge-grammar">${GRAMMARS.map(n => `<option value="${n}">${grammars.get(n)!.label}</option>`).join('')}<option value="mix">All, as districts</option></select></label>
        <label>Variations <select id="ge-mode"><option value="fields">Every parameter drifts</option><option value="axes">Two parameters on the axes</option></select></label>
        <label id="ge-scale-row">Drift <input id="ge-scale" type="range" min="2" max="20" step="1"></label>
        <div id="ge-axes"><label>Across <select id="ge-x"></select></label><label>Along <select id="ge-y"></select></label></div>
        <div id="ge-stats"></div>`
    document.body.appendChild(panel)
    const info = document.createElement('div')
    info.id = 'explorer-info'
    document.body.appendChild(info)
    const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
    const stats = $<HTMLDivElement>('ge-stats')
    const grammarSelect = $<HTMLSelectElement>('ge-grammar'), modeSelect = $<HTMLSelectElement>('ge-mode'), scaleInput = $<HTMLInputElement>('ge-scale')
    const xSelect = $<HTMLSelectElement>('ge-x'), ySelect = $<HTMLSelectElement>('ge-y')
    grammarSelect.value = settings.grammar
    modeSelect.value = settings.mode
    scaleInput.value = String(settings.scale)
    function refreshAxes() {
        $<HTMLDivElement>('ge-axes').style.display = settings.mode === 'axes' ? '' : 'none'
        $<HTMLLabelElement>('ge-scale-row').style.display = settings.mode === 'fields' ? '' : 'none'
        const g = grammars.get(settings.grammar === 'mix' ? GRAMMARS[0] : settings.grammar)!
        const names = g.params.map(([n]) => n)
        if (!names.includes(settings.axisX)) settings.axisX = names[0] ?? ''
        if (!names.includes(settings.axisY)) settings.axisY = names[1] ?? names[0] ?? ''
        for (const [sel, value] of [[xSelect, settings.axisX], [ySelect, settings.axisY]] as const) {
            sel.innerHTML = g.params.map(([n, p]) => `<option value="${n}">${p.label ?? n}</option>`).join('')
            sel.value = value
        }
    }
    grammarSelect.onchange = () => { settings.grammar = grammarSelect.value; restart() }
    modeSelect.onchange = () => { settings.mode = modeSelect.value as 'fields' | 'axes'; restart() }
    scaleInput.oninput = () => { settings.scale = Number(scaleInput.value); restart() }
    xSelect.onchange = () => { settings.axisX = xSelect.value; restart() }
    ySelect.onchange = () => { settings.axisY = ySelect.value; restart() }
    refreshAxes()
    function showLot(lot: Lot) {
        const g = grammars.get(lot.grammar)!
        const recipe = {grammar: lot.grammar, params: {...lot.attrs, width: g.lot[0], depth: g.lot[1]}, seed: lot.seed}
        info.innerHTML = `<b>${g.label}</b> · seed ${lot.seed} · ${lot.pieces ?? '…'} pieces<br>` +
            g.params.map(([n, p]) => `${p.label ?? n} <b>${lot.attrs[n]}</b>`).join(' · ') +
            '<br><button id="ge-copy">Copy recipe</button> <span id="ge-copied"></span>'
        info.style.display = 'block'
        $<HTMLButtonElement>('ge-copy').onclick = async() => {
            await navigator.clipboard?.writeText(JSON.stringify(recipe, null, 2)).catch(() => undefined)
            $<HTMLSpanElement>('ge-copied').textContent = 'copied: load model-grammar-' + lot.grammar + '.js with these params and seed'
        }
    }

    update()
    // the test waits for the first view's lots (or a minute)
    await Promise.race([first, new Promise(r => setTimeout(r, 60000))])
}

_testStart()
init().finally(_testFinish)
