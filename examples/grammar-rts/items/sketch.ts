import * as T from 'threepipe'
import {Box3, BoxGeometry, BufferGeometry, DodecahedronGeometry, Float32BufferAttribute, type InstancedMesh, Matrix4, Mesh, type Object3D, Vector3} from 'threepipe'
import {GENERATORS} from '../view/buildings.js'

// A thing as a sketch: its main shapes in paper and ink (generators/src/lib/grammar/sketch.ts has the style), so that in the game
// one sees at once what is final and what is not. Made from the thing itself, whatever it is built by: each solid piece of it
// (triangles that touch) is kept if it is a main one, what grows on it is a rounded clump. All of it one mesh: it costs less to
// draw than the thing.

interface Lib {sketchObject(tp: typeof T, o: Object3D): Object3D}
let lib: Lib | undefined
const coming = () => import(/* @vite-ignore */ GENERATORS + 'lib/grammar/index.js').then(l => { lib = l as Lib })
let ready: Promise<void> | undefined
export const sketches = () => ready ??= coming()
/** whether there can be sketches yet */
export const sketchesNow = () => !!lib

const GROWS = /^(leaf|leaves|bush|bloom|blossom|stems|moss|garden leaves)/i
const v = new Vector3(), m4 = new Matrix4(), at = new Matrix4()

/** What keeps its colour in a sketch: the cloth of whoever a thing belongs to, and what tells what can be gathered */
const COLOURED: [RegExp, string | null][] = [[/^(banner|flag cloth|hall cloth|engine pennant)/i, null], [/^berries/i, '#e0364f'], [/^ore/i, '#d98a6c'], [/^cropgreen|^crop$/i, '#a6cf6a'], [/^(crop|ears|grain)/i, '#f0cd6c']]
/** the player's colour, for what is in it (game.ts) */
export const team = {colour: '#4f8cf0'}
/** (a banner that is somebody else's: `Cloth #…`, items/older.ts) */
const CLOTH = /^cloth (#[0-9a-f]{6})/i
const papers = new Map<string, T.Material>()

/** The triangles of an object, by what they are of: solid, growing (each mesh of that by itself), or of a colour that stays */
function triangles(o: Object3D) {
    const solid: number[] = [], grown: Box3[] = [], coloured = new Map<string, number[]>()
    o.updateWorldMatrix(true, true)
    const back = new Matrix4().copy(o.matrixWorld).invert()
    const read = (g: BufferGeometry, m: Matrix4, start: number, count: number, out: (x: Vector3) => void) => { const p = g.attributes.position, ix = g.index; for (let k = start; k < start + count; k++) out(v.fromBufferAttribute(p, ix ? ix.getX(k) : k).applyMatrix4(m)) }
    o.traverse(c => {
        const mesh = c as Mesh & {isBatchedMesh?: boolean, _drawInfo?: {active: boolean, geometryIndex: number}[], getMatrixAt(i: number, m: Matrix4): Matrix4, getGeometryRangeAt?(i: number): {start: number, count: number}}
        if (!mesh.isMesh || c.userData.sketch) return
        const g = mesh.geometry, all = g.index?.count ?? g.attributes.position.count, grows = GROWS.test((mesh.material as T.Material).name), box = new Box3(), dyed = CLOTH.exec((mesh.material as T.Material).name)?.[1], keeps = dyed ? [CLOTH, dyed] as const : COLOURED.find(([r]) => r.test((mesh.material as T.Material).name)), into = keeps ? coloured.get(keeps[1] ?? team.colour) ?? [] : solid
        if (keeps) coloured.set(keeps[1] ?? team.colour, into)
        const put = grows ? (x: Vector3) => { box.expandByPoint(x) } : (x: Vector3) => { into.push(x.x, x.y, x.z) }, from = into.length
        m4.multiplyMatrices(back, mesh.matrixWorld)
        if (mesh.isBatchedMesh) mesh._drawInfo!.forEach((d, i) => { if (!d.active) return; const r = mesh.getGeometryRangeAt!(d.geometryIndex); mesh.getMatrixAt(i, at); read(g, at.premultiply(m4), r.start, r.count, put) })
        else if ((mesh as unknown as InstancedMesh).isInstancedMesh) for (let i = 0; i < (mesh as unknown as InstancedMesh).count; i++) { mesh.getMatrixAt(i, at); read(g, at.premultiply(m4), 0, all, put) }
        else read(g, m4, g.drawRange.start, Math.min(all, g.drawRange.count), put)
        if (grows && !box.isEmpty()) grown.push(box)
        // (a cloth is seen from both sides; paper has only one)
        if (/cloth|washing|banner|pennant/i.test((mesh.material as T.Material).name)) for (let k = from, end = into.length; k < end; k += 9) into.push(...into.slice(k, k + 3), ...into.slice(k + 6, k + 9), ...into.slice(k + 3, k + 6))
    })
    return {solid, grown, coloured}
}

/** The solid pieces: triangles joined by their corners. Those that are main shapes of a thing so large, as one list */
export function main(p: number[]): number[] {
    const n = p.length / 9, of = new Int32Array(n).map((_, k) => k), top = (k: number) => { while (of[k] !== k) k = of[k] = of[of[k]]; return k }, seen = new Map<number, number>()
    for (let t = 0; t < n; t++) for (let k = 0; k < 9; k += 3) {
        const key = (Math.round(p[t * 9 + k] * 500) * 40009 + Math.round(p[t * 9 + k + 1] * 500)) * 40009 + Math.round(p[t * 9 + k + 2] * 500), was = seen.get(key)
        if (was === undefined) seen.set(key, t); else of[top(t)] = top(was)
    }
    const boxes = new Map<number, Box3>(), whole = new Box3()
    for (let t = 0; t < n; t++) { const k = top(t); let b = boxes.get(k); if (!b) boxes.set(k, b = new Box3()); for (let q = 0; q < 9; q += 3) b.expandByPoint(v.fromArray(p, t * 9 + q)) }
    for (const b of boxes.values()) whole.union(b)
    // (the measure of sketchTerminals: a face of about a square metre on a building, less on a small thing; and posts)
    const s = whole.getSize(new Vector3())
    // (what lies flat, a path of a hundred slabs, is one sheet)
    if (s.y < Math.max(s.x, s.z) * 0.08) { const c = whole.getCenter(new Vector3()), g = new BoxGeometry(s.x, s.y, s.z).translate(c.x, c.y, c.z).toNonIndexed(); return [...g.attributes.position.array as Float32Array] }
    const size = Math.max(s.x, s.y, s.z), side = Math.min(0.35, size * 0.04), face = Math.min(1.1, (size * 0.1) ** 2), keep = new Set<number>()
    for (const [k, b] of boxes) { const d = b.getSize(v), high = d.y, [x, y] = [d.x, d.y, d.z].sort((q, w) => w - q); if (x * y >= face && y >= side || high === x && x >= size * 0.13 && y >= side * 0.4) keep.add(k) }
    const out: number[] = []
    for (let t = 0; t < n; t++) if (!keep.size || keep.has(top(t))) for (let k = 0; k < 9; k++) out.push(p[t * 9 + k])
    return out
}

/** A thing's sketch, at its place: one mesh, and one more for each colour it keeps. `green`: it is a plant, what grows on it is all of it */
export function sketchOf(o: Object3D, green: boolean): Object3D {
    const {solid, grown, coloured} = triangles(o), p = solid.length ? main(solid) : []
    if (green) for (const b of grown) {
        const s = b.getSize(new Vector3()), c = b.getCenter(new Vector3()), g = new DodecahedronGeometry(0.5).scale(s.x * 1.02, s.y * 1.02, s.z * 1.02).translate(c.x, c.y, c.z)
        p.push(...g.attributes.position.array as Float32Array)
        g.dispose()
    }
    const out = new T.Object3D()
    out.name = 'Sketch'
    out.userData.sketch = true
    for (const [colour, q] of [['', p], ...coloured] as [string, number[]][]) {
        if (!q.length) continue
        const g = new BufferGeometry()
        g.setAttribute('position', new Float32BufferAttribute(q, 3))
        const m = lib!.sketchObject(T, new Mesh(g)) as Mesh
        g.dispose()
        if (colour) m.material = tinted(m.material as T.PhysicalMaterial, colour) as T.PhysicalMaterial
        m.userData.sketch = true
        m.castShadow = m.receiveShadow = true
        out.add(m)
    }
    return out
}
/** the paper in a colour: the same ink on it */
export const sketchIn = (paper: T.PhysicalMaterial, colour: string) => tinted(paper, colour)
function tinted(paper: T.PhysicalMaterial, colour: string): T.Material {
    let m = papers.get(colour) as T.PhysicalMaterial | undefined
    if (!m) {
        papers.set(colour, m = new T.PhysicalMaterial({roughness: 1, metalness: 0}))
        m.name = 'Sketch ' + colour
        m.color.set(colour).multiplyScalar(0.75)
        m.emissive.set(colour)
        m.emissiveIntensity = 0.35
        m.userData.disposeOnIdle = false
        ;(m as unknown as T.IMaterial).registerMaterialExtensions?.((paper as unknown as T.IMaterial).materialExtensions ?? [])
    }
    return m
}
