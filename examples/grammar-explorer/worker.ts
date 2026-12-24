// Derives the lots of the grammar explorer off the main thread: the grammar engine of generators/lib/grammar (a port of
// symbios-shape and bevy_symbios_shape's meshing) is plain JavaScript with no three.js, so a worker runs it. For a lot
// it sends back its pieces grouped as the page draws them (one group per mesh and material, the groups buildObject
// makes), each piece as a matrix already placed on the lot, and the geometry of each mesh the page has not had yet.

// The engine is the built generators package, loaded at run time: the examples are compiled by tsc file by file, and a
// static import of a built .js file would make tsc compile (and try to overwrite) it. Only what is used is typed here.
interface Engine {
    parseGrammarText(text: string): unknown
    grammarInterpreter(grammar: unknown): {setAttr(name: string, value: number): void, seed: number | bigint, derive(scope: unknown, root: string): unknown}
    parseGrammarRegistry(json: unknown): {materials?: Record<string, unknown>, meshes?: Record<string, 'stretch' | 'round'>, roundSegments?: number, defaultMaterial?: unknown}
    scopeNew(position: number[], rotation: number[], size: number[]): unknown
    ShapeRegistry: new () => {
        registerStretchMesh(id: string): void, registerRoundMesh(id: string): void, setRoundSegments(n: number): void
        registerMaterial(id: string, material: string): void, defaultMaterial: string | undefined
    }
    ShapeMeshCache: new () => unknown
    spawnModel(model: unknown, registry: unknown, cache: unknown): {terminals: SpawnedTerminal[]}
}
interface MeshArrays {positions: Float32Array, normals: Float32Array, uvs: Float32Array, tangents: Float32Array, indices: Uint32Array}
interface MeshKey {profile: unknown, size_x_bits: number, size_y_bits: number, size_z_bits: number, stretch_uvs: boolean, round_segments: number}
interface SpawnedTerminal {
    transform: {translation: number[], rotation: number[], scale: number[]}
    meshKey: MeshKey
    mesh?: MeshArrays
    material?: {kind: 'registry', material: string} | {kind: 'fallback', meshId: string, color: {red: number, green: number, blue: number}}
}

/** A grammar as the page sends it: its CGA text and its registry (JSON) */
export interface WorkerGrammar {text: string, registry: unknown, root: string}
/** A lot to derive: the grammar, its attrs, seed and lot size, and where the lot's corner is in the world (x, z) */
export interface LotJob {id: string, grammar: string, attrs: Record<string, number>, seed: number, width: number, depth: number, x: number, z: number}
/** A group of a lot's pieces: one mesh (by its key) in one material, a matrix per piece */
export interface LotGroup {mesh: string, material: string, color?: [number, number, number], matrices: Float32Array}
/** A mesh's geometry, sent once per mesh key */
export interface LotMesh {key: string, positions: Float32Array, normals: Float32Array, uvs: Float32Array, indices: Uint32Array}
export type WorkerReply = {id: string, groups: LotGroup[], meshes: LotMesh[], pieces: number, ms: number} | {id: string, error: string}

// (import.meta.url through a const: the dev server would rewrite `new URL('…', import.meta.url)` as an asset URL)
const here = import.meta.url
const enginePromise = import(new URL('../../generators/dist/lib/grammar/index.js', here).href) as Promise<Engine>
const grammars = new Map<string, {grammar: unknown, registry: unknown, root: string}>()
const sent = new Set<string>()
let cache: unknown

/** The registry of a grammar's data for spawning: materials stand for their ids (the page makes the real ones) */
function registryOf(e: Engine, data: ReturnType<Engine['parseGrammarRegistry']>) {
    const r = new e.ShapeRegistry()
    for (const [id, mode] of Object.entries(data.meshes ?? {})) mode === 'stretch' ? r.registerStretchMesh(id) : r.registerRoundMesh(id)
    if (data.roundSegments !== undefined) r.setRoundSegments(data.roundSegments)
    for (const id of Object.keys(data.materials ?? {})) r.registerMaterial(id, id)
    if (data.defaultMaterial) r.defaultMaterial = '(default)'
    return r
}

/** The column-major matrix of a translation, a rotation (x, y, z, w) and a scale, as three.js's Matrix4.compose */
function compose(out: Float32Array, o: number, t: number[], q: number[], s: number[], dx: number, dz: number) {
    const [x, y, z, w] = q, x2 = x + x, y2 = y + y, z2 = z + z
    const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2
    const [sx, sy, sz] = s
    out[o] = (1 - (yy + zz)) * sx; out[o + 1] = (xy + wz) * sx; out[o + 2] = (xz - wy) * sx; out[o + 3] = 0
    out[o + 4] = (xy - wz) * sy; out[o + 5] = (1 - (xx + zz)) * sy; out[o + 6] = (yz + wx) * sy; out[o + 7] = 0
    out[o + 8] = (xz + wy) * sz; out[o + 9] = (yz - wx) * sz; out[o + 10] = (1 - (xx + yy)) * sz; out[o + 11] = 0
    out[o + 12] = t[0] + dx; out[o + 13] = t[1]; out[o + 14] = t[2] + dz; out[o + 15] = 1
}

/**
 * The mesh a piece is drawn with. A mesh of bevy_symbios_shape is the unit shape of its profile (the piece's transform
 * scales it to its size); its size only scales the UVs, so a texture tiles one unit per metre. That is why Bevy keys a
 * mesh by its size as well: with parameters that differ from lot to lot, every wall of another length would be another
 * mesh and another draw call. The explorer's materials are plain colours, without UVs to tile, so its meshes are keyed
 * by profile and round sections only: the same vertices and normals for every size (checked: they do not depend on it).
 */
function meshOf(t: SpawnedTerminal): {mesh: string, data: MeshArrays} {
    const k = t.meshKey
    return {mesh: JSON.stringify(k.profile) + ' ' + k.round_segments, data: t.mesh!}
}

/**
 * Handles a message of the page: the grammars (no reply), or a lot to derive (its reply and the buffers to transfer).
 * Exported for the page to call itself where it cannot start a worker (see script.ts).
 */
export async function handleMessage(msg: {type: 'grammars', grammars: Record<string, WorkerGrammar>} | {type: 'job', job: LotJob}): Promise<{reply: WorkerReply, transfer: ArrayBuffer[]} | undefined> {
    const e = await enginePromise
    if (msg.type === 'grammars') {
        for (const [name, g] of Object.entries(msg.grammars as Record<string, WorkerGrammar>)) {
            grammars.set(name, {grammar: e.parseGrammarText(g.text), registry: registryOf(e, e.parseGrammarRegistry(g.registry)), root: g.root})
        }
        cache = new e.ShapeMeshCache()
        return undefined
    }
    const job = msg.job
    const started = performance.now()
    try {
        const g = grammars.get(job.grammar)
        if (!g) throw new Error('no grammar ' + job.grammar)
        const interp = e.grammarInterpreter(g.grammar)
        for (const [k, v] of Object.entries(job.attrs)) interp.setAttr(k, v)
        interp.seed = job.seed
        const model = interp.derive(e.scopeNew([0, 0, 0], [0, 0, 0, 1], [job.width, 0, job.depth]), g.root)
        const spawned = e.spawnModel(model, g.registry, cache)
        // the pieces by mesh and material, in the order they first appear (as buildObject groups them)
        const byGroup = new Map<string, {mesh: string, material: string, color?: [number, number, number], list: SpawnedTerminal[]}>()
        const meshes: LotMesh[] = []
        for (const t of spawned.terminals) {
            if (!t.mesh || !t.material) continue // a registered scene: the explorer's grammars have none
            const {mesh, data} = meshOf(t)
            const m = t.material
            const material = m.kind === 'registry' ? m.material : '(fallback) ' + m.meshId
            const key = mesh + '|' + material
            let group = byGroup.get(key)
            if (!group) byGroup.set(key, group = {mesh, material, ...m.kind === 'fallback' ? {color: [m.color.red, m.color.green, m.color.blue] as [number, number, number]} : {}, list: []})
            group.list.push(t)
            if (!sent.has(mesh)) {
                sent.add(mesh)
                meshes.push({key: mesh, positions: data.positions.slice(), normals: data.normals.slice(), uvs: data.uvs.slice(), indices: data.indices.slice()})
            }
        }
        const groups: LotGroup[] = []
        for (const {mesh, material, color, list} of byGroup.values()) {
            const matrices = new Float32Array(list.length * 16)
            list.forEach((t, i) => compose(matrices, i * 16, t.transform.translation, t.transform.rotation, t.transform.scale, job.x, job.z))
            groups.push({mesh, material, ...color ? {color} : {}, matrices})
        }
        const transfer = [...groups.map(gr => gr.matrices.buffer), ...meshes.flatMap(m => [m.positions.buffer, m.normals.buffer, m.uvs.buffer, m.indices.buffer])] as ArrayBuffer[]
        return {reply: {id: job.id, groups, meshes, pieces: spawned.terminals.length, ms: performance.now() - started}, transfer}
    } catch (err) {
        return {reply: {id: job.id, error: String((err as Error)?.message ?? err)}, transfer: []}
    }
}

// in a worker: answer the page's messages (on the page itself, the module only exports handleMessage)
if (typeof (globalThis as any).WorkerGlobalScope !== 'undefined' && self instanceof (globalThis as any).WorkerGlobalScope) {
    self.onmessage = async(ev: MessageEvent) => {
        const out = await handleMessage(ev.data)
        if (out) (self as unknown as Worker).postMessage(out.reply, out.transfer)
    }
    // ready once the engine has loaded (the page falls back to deriving lots itself when a worker never says so)
    enginePromise.then(() => (self as unknown as Worker).postMessage({ready: true}), e => (self as unknown as Worker).postMessage({ready: false, error: String(e)}))
}
