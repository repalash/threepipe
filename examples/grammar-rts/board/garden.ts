import {type BufferGeometry, type Material, Matrix4, Mesh, Object3D} from 'threepipe'
import {buildScene, HOME} from '../looklab/scene.js'

// The look lab's cottage and garden (looklab/scene.ts) as pieces: all of its lot, and each thing of the garden, cut out of
// the scene by where they stand (its plants, boards and stones are a few large meshes).

/** x0, x1, z0, z1 in the lab's metres, and from how high up */
type Cut = [number, number, number, number, number?]
export const GARDEN: [name: string, cut: Cut, w: number, d: number, h: number][] = [
    ['Washing line', [26.7, 30.5, 20.7, 21.8, 0.02], 4.6, 2, 2], ['Kitchen bed', [19.6, 22.62, 19.5, 21.42], 3.8, 2.6, 0.6], ['Flower pot', [23.6, 24.5, 21.75, 22.65, 0.02], 1.8, 1.8, 1],
    ['Bench', [26.65, 28.35, 21.8, 22.3, 0.02], 2.6, 1.6, 0.8], ['Barrels', [20.6, 21.45, 23.0, 24.6], 1.9, 2.4, 0.9], ['Woodpile', [28.85, 30.25, 25.1, 26.55], 2.2, 2.2, 0.6],
    ['Fence', [18.3, 24.2, 18.35, 18.65, -0.2], 6.6, 1.6, 1.2], ['Round bush', [32.2, 34.2, 18.7, 20.7, 0.02], 2.8, 2.6, 1.6], ['Tall bush', [27.4, 28.55, 22.5, 23.4, 0.02], 1.8, 1.8, 1.5],
    ['Flowering bush', [31.9, 33.7, 21.7, 23.5, 0.02], 2.6, 2.6, 1.4],
]
/** the cottage's lot, to its fence */
export const LOT = 13.8

// (the garden's things and materials are there without waiting for the house: the game asks for no more)
const labs: {whole?: ReturnType<typeof buildScene>, garden?: ReturnType<typeof buildScene>, /** with its bushes: only when one of them is asked for */ planted?: ReturnType<typeof buildScene>} = {}
const made = (house = false) => { later(); return madeNow(house) }
const madeNow = (house: boolean) => labs.whole ?? (house ? labs.whole = lab(true) : labs.planted ?? (labs.garden ??= lab(false, false)))
const lab = async(house: boolean, planted = true) => buildScene(matchMedia('(pointer: coarse)').matches, house, planted).then(l => {
    l.density(1)
    l.clothes(1)
    l.root.updateMatrixWorld(true)
    return l
})

/** the garden, asked for before anything of it is */
export const gardenSoon = () => { gone = true; void made().catch(() => { /* (said when something of it is needed) */ }) }
/** the game takes its bench and its fence out of it and is done with it: the scene (over 100 MB) goes when nobody has asked for a while */
let gone = false, asked = 0
const later = () => { clearTimeout(asked); if (gone) asked = window.setTimeout(() => { const l = labs.garden; delete labs.garden; void l?.then(({root}) => root.traverse(o => { (o as Mesh).geometry?.dispose() })) }, matchMedia('(pointer: coarse)').matches ? 4000 : 25000) }

/** the triangles of a mesh whose middle is within the cut, about (cx, cz) */
function cutOut(mesh: Mesh, [x0, x1, z0, z1, y0 = -9]: Cut, cx: number, cz: number): Mesh | null {
    const g = mesh.geometry, p = g.attributes.position, m = mesh.matrixWorld.elements, n = g.index ? g.index.count : p.count, at = (i: number) => g.index ? g.index.getX(i) : i, keep: number[] = []
    for (let i = 0; i < n; i += 3) {
        const a = at(i), b = at(i + 1), c = at(i + 2), x = (p.getX(a) + p.getX(b) + p.getX(c)) / 3, y = (p.getY(a) + p.getY(b) + p.getY(c)) / 3, z = (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3
        const wx = m[0] * x + m[4] * y + m[8] * z + m[12], wy = m[1] * x + m[5] * y + m[9] * z + m[13], wz = m[2] * x + m[6] * y + m[10] * z + m[14]
        if (wx >= x0 && wx <= x1 && wz >= z0 && wz <= z1 && wy >= y0) keep.push(a, b, c)
    }
    if (!keep.length) return null
    // (its own vertices only: the scene's meshes are large)
    const out = g.clone() as BufferGeometry
    out.setIndex(keep)
    const small = out.toNonIndexed()
    // (leaves that are all whole are still known as leaves: items/afar.ts)
    const per = (g.userData.leaf as number | undefined ?? 0) / 3
    if (per && !g.index && keep.length % per === 0 && keep.every((v, k) => k % per === 0 || v === keep[k - 1] + 1)) small.userData.leaf = per * 3
    const o = new Mesh(small, mesh.material)
    o.name = mesh.name
    o.applyMatrix4(new Matrix4().makeTranslation(-cx, 0, -cz).multiply(mesh.matrixWorld))
    return o
}

/** the house, once `cottage` has moved it out of the scene: its materials are still asked for */
const moved: Mesh[] = []

/** A material of the scene, by its name or that of a mesh in it */
export async function sceneMaterial(name: string): Promise<Material | undefined> {
    let found: Material | undefined
    const look = (c: Object3D) => { const m = (c as Mesh).material as Material | undefined; if (m && (m.name === name || !found && c.name.toLowerCase() === name.toLowerCase())) found = m }
    ;(await made()).root.traverse(look)
    if (!found) (await made(true)).root.traverse(look)
    moved.forEach(look)
    return found
}

/** The cottage with all of its garden (its house, the batched meshes, is moved out of the scene: once a page) */
export async function cottage(): Promise<Object3D> {
    const {root} = await made(true), out = new Object3D(), h = LOT / 2 - 0.1
    const house: Mesh[] = []
    root.traverseVisible(c => {
        const m = c as Mesh
        if (!m.isMesh || /Figures|Stream|Lane bed/.test(m.name + (m.material as any).name)) return
        if ((m as any).isBatchedMesh) { house.push(m); return }
        const o = cutOut(m, [HOME.x - h, HOME.x + h, HOME.z - h, HOME.z + h], HOME.x, HOME.z)
        if (o) out.add(o)
    })
    // the house, the demo's own
    for (const m of house) {
        m.matrix.multiplyMatrices(new Matrix4().makeTranslation(-HOME.x, 0, -HOME.z), m.matrixWorld)
        m.matrixAutoUpdate = false
        out.add(m)
        moved.push(m)
    }
    return out
}

/** The fence, all the way round the plot */
export async function wholeFence(): Promise<Object3D> {
    const out = new Object3D(), r = LOT / 2 + 1
    ;(await made()).root.traverse(c => { if (c.name === 'Fence' && (c as Mesh).isMesh) { const o = cutOut(c as Mesh, [HOME.x - r, HOME.x + r, HOME.z - r, HOME.z + r], HOME.x, HOME.z); if (o) out.add(o) } })
    return out
}

/** One thing of the garden, without the plants and pots that stand by it (but for the plants and pots themselves) */
export async function gardenPiece(name: string, [x0, x1, z0, z1, y0]: Cut): Promise<Object3D> {
    if (/bush/i.test(name) && !labs.whole) labs.planted ??= lab(false)
    const {root} = await made(), out = new Object3D(), others = name === 'Round bush' ? /Hewn|Fence|Cloth|Washing|Blossom/ : /bush|pot/i.test(name) ? /Hewn|Fence|Cloth|Washing/ : name === 'Fence' ? /Clay|Glazed|Potted|Bush|^Blossom|Leaves|Branches|Cloth/ : /Clay|Glazed|Potted|Bush|^Blossom|Leaves|Branches/
    root.traverseVisible(c => {
        const m = c as Mesh
        if (!m.isMesh || (m as any).isBatchedMesh || /Figures|Stream|Lane|Lawn|Turf|Tufts|Flagstones|Bed leaves|Meadow blades|Wildflowers/.test(m.name + (m.material as any).name) || others.test(m.name || (m.material as any).name)) return
        const o = cutOut(m, [x0, x1, z0, z1, y0], (x0 + x1) / 2, (z0 + z1) / 2)
        if (o) out.add(o)
    })
    return out
}
