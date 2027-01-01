import {Box3, Float32BufferAttribute, type LOD, Mesh, Object3D, type PhysicalMaterial, Vector3} from 'threepipe'
import {random, Tris} from '../looklab/plants.js'
import {board} from '../looklab/scene.js'
import {KIND} from '../looklab/style.js'
import {apples} from '../things/garden.js'
import {lives, shadowOf} from '../things/life.js'
import {group, paint} from './general.js'

// What stands on a farm beside the house (its plot's rules say where: plot.ts). The corn is the land's own (field.ts, `acres`).

const straw = () => paint('Straw', {kind: KIND.painted, clean: '#ecc65c'}, true)
/** a stack of hay about its pole: straw in layers, each hanging over the one below, combed down */
export function haystack(seed: number): Object3D {
    const t = new Tris(), r = random(seed), high = 1.9 + r() * 0.5, wide = 1.15 + r() * 0.2, round = (y: number) => wide * Math.sqrt(Math.max(0, 1 - (y / high) ** 2.1)) * (1 - 0.18 * (1 - Math.min(1, y / 0.35)))
    // (what is seen between the straws)
    const N = 18, M = 9
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
        const at = (a: number, b: number): [number, number, number] => { const y = b / M * high * 0.985, q = round(y) * 0.94, w = a / N * 6.2832; return [Math.cos(w) * q, y, Math.sin(w) * q] }, [a, b, c, d] = [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)], m = (i + 0.5) / N * 6.2832, n = new Vector3(Math.cos(m), 0.35 + j / M, Math.sin(m)).normalize().toArray(), k = 0.62 + 0.1 * r(), col: [number, number, number] = [k, k, k]
        t.tri(a, b, c, col, col, col, n)
        t.tri(a, c, d, col, col, col, n)
    }
    for (let i = 0; i < 620; i++) {
        const y = high * (0.04 + 0.96 * r() ** 0.8), w = r() * 6.2832, q = round(y), long = 0.34 + r() * 0.3, c = Math.cos(w), s = Math.sin(w), low = Math.max(0, y - long), ql = round(low) + 0.03 + r() * 0.07, turn = w + (r() - 0.5) * 0.3, side = 0.016 + r() * 0.014, k = 0.74 + r() * 0.42
        const n = new Vector3(c, 0.45, s).normalize().toArray(), a: [number, number, number] = [c * q - s * side, y, s * q + c * side], b: [number, number, number] = [c * q + s * side, y, s * q - c * side], e: [number, number, number] = [Math.cos(turn) * ql, low, Math.sin(turn) * ql]
        t.tri(a, b, e, [k, k, k], [k, k, k], [k * 0.86, k * 0.86, k * 0.86], n)
        t.tri(b, a, e, [k, k, k], [k, k, k], [k * 0.86, k * 0.86, k * 0.86], n)
    }
    // (bound at its top, about the pole)
    for (let i = 0; i < 46; i++) { const w = i / 46 * 6.2832, c = Math.cos(w), s = Math.sin(w), k = 0.8 + 0.3 * r(), n: [number, number, number] = [c * 0.4, 0.9, s * 0.4]; t.tri([c * 0.05, high + 0.2 + r() * 0.07, s * 0.05], [Math.cos(w + 0.09) * wide * 0.36, high * 0.9, Math.sin(w + 0.09) * wide * 0.36], [Math.cos(w - 0.09) * wide * 0.36, high * 0.9, Math.sin(w - 0.09) * wide * 0.36], [k, k, k], [k, k, k], [k, k, k], n) }
    const pole = new Tris()
    board(pole, r, new Vector3(0, high - 0.1, 0), new Vector3(0.03, high + 0.55, 0.02), 0.06, 0.06, new Vector3(1, 0, 0))
    return group(t.mesh('Haystack', straw()), pole.mesh('Pole', paint('Bed boards', {kind: KIND.painted, clean: '#b98558'}, true)))
}
type P = [number, number, number]
const KITCHEN: {leaf: P, rib: P, leaves: number, long: number, wide: number, up: number, curl: number}[] = [
    {leaf: [0.23, 0.44, 0.24], rib: [0.55, 0.66, 0.42], leaves: 13, long: 0.3, wide: 0.13, up: 0.72, curl: 0.10}, {leaf: [0.42, 0.62, 0.14], rib: [0.66, 0.78, 0.30], leaves: 15, long: 0.24, wide: 0.11, up: 0.95, curl: 0.05}, {leaf: [0.14, 0.40, 0.10], rib: [0.25, 0.52, 0.16], leaves: 12, long: 0.36, wide: 0.045, up: 1.6, curl: 0.12},
]
const GREENS: [string, string, string][] = [['#2c6b4a', '#5f9f63', '#1c4f47'], ['#558f22', '#9cc23c', '#33702f'], ['#246f28', '#5aa337', '#175430']]
/** it comes up out of the bed in spring, and is gone in winter */
function sown(m: Mesh): Mesh { const p = m.geometry.attributes.position, up = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) up[i * 2] = Math.max(0.001, p.getY(i) - 0.16); m.geometry.setAttribute('uv', new Float32BufferAttribute(up, 2)); m.customDepthMaterial = shadowOf(m.material as PhysicalMaterial); return m }
/** a bed of the kitchen garden: boards about turned earth, three rows of one kind (cabbage, lettuce, carrots) */
export function kitchenBed(kind: number): Object3D {
    const wood = new Tris(), soil = new Tris(), green = new Tris(), r = random(kind * 7 + 3), {leaf, rib, leaves, long, wide, up, curl} = KITCHEN[kind % 3], X = 1.6, Z = 0.95, V = (x: number, y: number, z: number) => new Vector3(x, y, z)
    for (const s of [-1, 1]) { board(wood, r, V(-X - 0.04, 0.13, s * Z), V(X + 0.04, 0.13, s * Z), 0.05, 0.26, V(0, 0, 1)); board(wood, r, V(s * X, 0.13, -Z), V(s * X, 0.13, Z), 0.05, 0.26, V(1, 0, 0)) }
    const N = 12
    for (let j = 0; j < 9; j++) for (let i = 0; i < N; i++) {
        const at = (a: number, b: number): P => { const x = (a / N * 2 - 1) * X, z = (b / 9 * 2 - 1) * Z; return [x, 0.17 + 0.05 * Math.cos(z * Math.PI * 3 / Z) + 0.02 * Math.sin(x * 11 + z * 5), z] }, k = 0.8 + 0.3 * r(), c: P = [k, k, k]
        soil.tri(at(i, j), at(i, j + 1), at(i + 1, j + 1), c, c, c, [0, 1, 0])
        soil.tri(at(i, j), at(i + 1, j + 1), at(i + 1, j), c, c, c, [0, 1, 0])
    }
    for (let j = 0; j < 3; j++) for (let i = 0; i < 7; i++) {
        const x = (i - 3) / 3.4 * X * 0.98 + (r() - 0.5) * 0.06, z = (j - 1) * Z * 0.62 + (r() - 0.5) * 0.05, size = 0.85 + 0.35 * r(), turn = r() * 6
        for (let k = 0; k < leaves; k++) {
            // (the inner ones stand, the outer ones lie)
            const inner = k / leaves, a = turn + k * 2.4, c = Math.cos(a), s = Math.sin(a), l = long * size * (1 - 0.45 * inner), w = wide * size * (1 - 0.3 * inner), rise = up * (0.35 + 0.9 * inner), tone = 0.72 + 0.4 * inner + 0.14 * r()
            const on = (t: number, side: number): P => [x + (c * t * l - s * side * w), 0.2 + t * l * rise - curl * size * t * t * (1.4 - inner), z + (s * t * l + c * side * w)], dim = (q: P, v: number): P => [q[0] * v, q[1] * v, q[2] * v]
            const n: P = [-c * 0.35, 0.92, -s * 0.35], base = on(0.02, 0), L = on(0.55, 1), R = on(0.55, -1), mid = on(0.6, 0), tip = on(1, 0)
            mid[1] -= 0.02
            for (const [p, q, e, cp, cq, ce] of [[base, L, mid, dim(rib, tone * 0.7), dim(leaf, tone), dim(rib, tone)], [base, mid, R, dim(rib, tone * 0.7), dim(rib, tone), dim(leaf, tone)], [L, tip, mid, dim(leaf, tone), dim(leaf, tone * 1.1), dim(rib, tone)], [mid, tip, R, dim(rib, tone), dim(leaf, tone * 1.1), dim(leaf, tone)]] as [P, P, P, P, P, P][]) green.tri(p, q, e, cp, cq, ce, n)
        }
    }
    return group(wood.mesh('Bed boards', paint('Bed boards', {kind: KIND.painted, clean: '#b98558'}, true)), soil.mesh('Turned earth', paint('Turned earth', {kind: KIND.painted, clean: '#7a5237'}, true)), sown(green.mesh('Kitchen garden', lives(paint('Kitchen greens ' + kind % 3, {kind: KIND.leaf, ref: 0.3, greens: GREENS[kind % 3]}, true)))))
}
/** a tree with the leaves it has from afar: there are many of them */
function light(tree: Object3D): Object3D {
    for (const c of [...tree.children]) { const l = c as LOD; if (l.isLOD) { l.removeFromParent(); const o = l.levels[l.levels.length - 1].object; o.visible = true; tree.add(o) } else light(c) }
    return tree
}
const trees = new WeakMap<Object3D, Object3D[]>()
/** a tree of the garden's kind with apples in it: one of a few, made once. The apples are there when they are ripe (things/life.ts) */
export function appleTree(of: Object3D, look: number): Object3D {
    let all = trees.get(of)
    if (!all) trees.set(of, all = [])
    const n = (look % 4 + 4) % 4
    return (all[n] ??= bearing(light(of.clone()), n + 1)).clone()
}
function bearing(tree: Object3D, seed: number): Object3D {
    const r = random(seed), o = new Object3D()
    o.add(tree)
    // (each on a leaf at the outside of the crown)
    let leaves: Mesh | null = null
    tree.updateMatrixWorld(true)
    tree.traverse(c => { const g = c as Mesh; if (g.isMesh && (!leaves || g.geometry.attributes.position.count > leaves.geometry.attributes.position.count)) leaves = g })
    if (!leaves) return o
    const on = leaves as Mesh, p = on.geometry.attributes.position, into = tree.matrixWorld.clone().invert().multiply(on.matrixWorld), v = new Vector3(), mid = new Vector3(), box = new Box3(), at: Vector3[] = []
    for (let k = 0; k < p.count; k += 3) box.expandByPoint(v.fromBufferAttribute(p, k).applyMatrix4(into))
    box.getCenter(mid)
    const half = box.getSize(new Vector3()).multiplyScalar(0.5)
    for (let tries = 0; at.length < 20 && tries < 900; tries++) {
        v.fromBufferAttribute(p, Math.floor(r() * p.count)).applyMatrix4(into)
        if (Math.hypot((v.x - mid.x) / half.x, (v.y - mid.y) / half.y, (v.z - mid.z) / half.z) < 0.72) continue
        at.push(v.clone().lerp(mid, -0.03).setY(v.y - 0.05))
    }
    for (const q of apples(at, seed)) { const f = new Mesh(q.geometry, q.material as PhysicalMaterial); f.name = 'Apples'; f.castShadow = f.receiveShadow = true; f.userData.__keepShadowDef = true; f.customDepthMaterial = shadowOf(q.material); o.add(f) }
    return o
}
/** the barn: the timber building with these numbers */
export const BARN = {plan: 'house', width: 9.5, depth: 6.2, floors: 1, height: 3.1, rise: 4.4, wealth: 0, age: 180, condition: 'new', progress: 1}
