/** Homes from afar: simpler, but the same homes (examples/grammar-rts/items/afar.ts). How so many are drawn: many.test.ts. */
import {describe, expect, test, vi} from 'vitest'
import {Box3, BoxGeometry, BufferAttribute, BufferGeometry, Matrix4, Mesh, MeshBasicMaterial, SphereGeometry, Vector3} from 'three'

vi.stubGlobal('window', globalThis)
const {boards, COARSE, coarser, FROM, gathered, howFar, simpler, sparser} = await import('../../../examples/grammar-rts/items/afar.js')
const {board} = await import('../../../examples/grammar-rts/looklab/scene.js')
const {bush, leafy, random, Tris} = await import('../../../examples/grammar-rts/looklab/plants.js')

const paint = new MeshBasicMaterial() as any, tris = (g: BufferGeometry) => (g.index?.count ?? g.attributes.position.count) / 3
const box = (g: BufferGeometry) => new Box3().setFromBufferAttribute(g.attributes.position as any)
/** how far the corners of two boxes are apart at most */
const off = (a: Box3, b: Box3) => Math.max(a.min.distanceTo(b.min), a.max.distanceTo(b.max))

describe('a home from afar', () => {
    test('boards are boxes where they lay, as long, as thick and in their colour', () => {
        const t = new Tris(), r = random(3)
        board(t, r, new Vector3(-4, 0.5, 0), new Vector3(4, 0.7, 1), 0.12, 0.11)
        board(t, r, new Vector3(2, 0, 0), new Vector3(2, 3, 0), 0.2, 0.2, new Vector3(1, 0, 0))
        const g = t.mesh('Fence', paint).geometry, s = boards(g)
        expect(tris(s)).toBe(24)
        expect(tris(g)).toBeGreaterThan(300)
        expect(off(box(g), box(s))).toBeLessThan(0.08)
        const mean = (q: BufferGeometry) => { const c = q.attributes.color; let n = 0; for (let k = 0; k < c.count; k++) n += c.getX(k); return n / c.count }
        expect(Math.abs(mean(s) - mean(g))).toBeLessThan(0.25)
        expect(Object.keys(s.attributes).sort()).toEqual(Object.keys(g.attributes).sort())
        // (each of its sides looks outward)
        const p = s.attributes.position, n = s.attributes.normal, a = new Vector3(), b = new Vector3(), c = new Vector3()
        for (let k = 0; k < p.count; k += 3) { a.fromBufferAttribute(p as any, k); b.fromBufferAttribute(p as any, k + 1).sub(a); c.fromBufferAttribute(p as any, k + 2).sub(a); expect(b.cross(c).normalize().dot(new Vector3().fromBufferAttribute(n as any, k))).toBeGreaterThan(0.99) }
    })
    test('what is no board stays as it is', () => {
        const g = new BoxGeometry(5, 4, 6, 3, 3, 3)
        expect(boards(g)).toBe(g)
    })
    test('a bush has fewer leaves the farther off, and is as large', () => {
        const t = new Tris()
        bush(t, new Tris(), random(5), 'round', 0, 0, 0, 0.8)
        const g = (leafy(t, 'Leaves', paint, undefined, [[0, 0.5, 0, 0.76]]).levels[0].object as Mesh).geometry, [light, far, away] = (['light', 'far', 'off'] as const).map(h => simpler(g, h))
        expect(simpler(g, 'near')).toBe(g)
        expect(tris(light)).toBeLessThan(tris(g) * 0.35)
        expect(tris(far)).toBeLessThan(tris(light))
        expect(tris(away)).toBeLessThan(tris(far) * 0.5)
        for (const s of [light, far, away]) expect(off(box(g), box(s))).toBeLessThan(0.5)
        // (made once)
        expect(simpler(g, 'far')).toBe(far)
    })
    test('it is simpler from where it is said to be', () => {
        expect([10, FROM.light + 1, FROM.far + 1, FROM.off + 1, FROM.dot + 1].map(howFar)).toEqual(['near', 'light', 'far', 'off', 'dot'])
    })
})

describe('many of them', () => {
    const one = (): {geometry: BufferGeometry, material: any}[] => [{geometry: new BoxGeometry(8, 5, 6), material: paint}], home = (id: number, x: number, z: number, key = 'k' + id) => ({id, x, z, key, place: new Matrix4().makeRotationY(id * Math.PI / 2).setPosition(x, 1, z), ready: true, pieces: () => one().map(p => ({...p, matrix: new Matrix4()}))})
    test('of one material they are one, each at its place', () => {
        const [g] = gathered([home(0, 10, 20), home(1, -30, 5)].flatMap(h => h.pieces().map(p => ({...p, matrix: h.place})))), b = box(g.geometry)
        expect(tris(g.geometry)).toBe(24)
        expect(b.min.toArray().map(v => +v.toFixed(3))).toEqual([-33, -1.5, 1])
        expect(b.max.toArray().map(v => +v.toFixed(3))).toEqual([14, 3.5, 23])
    })
})

describe('from farther still', () => {
    test('a roof of slates stays a roof: of each slate the face one sees', () => {
        const all = []
        for (let x = 0; x < 20; x++) for (let z = 0; z < 20; z++) all.push({geometry: new BoxGeometry(0.29, 0.02, 0.24), material: paint, matrix: new Matrix4().makeTranslation(x * 0.3, 4, z * 0.25)})
        // (boxes of twelve triangles each; what holds them up is below)
        all.push({geometry: new BoxGeometry(6, 0.1, 5), material: paint, matrix: new Matrix4().makeTranslation(3, 0, 2.5)})
        const g = gathered(all, true)[0].geometry, s = coarser(g, COARSE.far)
        const n = s.attributes.normal, p = s.attributes.position
        let up = 0
        for (let k = 0; k < n.count; k += 3) if (p.getY(k) > 3.9) { up++; expect(n.getY(k)).toBeGreaterThan(0.9) }
        expect(up).toBe(800)
        expect(tris(s)).toBeLessThan(tris(g) / 4)
    })
    test('a wall is as large as it was, with far fewer triangles', () => {
        const g = new BoxGeometry(8, 4, 0.3, 60, 30, 2), s = coarser(g, COARSE.off)
        expect(tris(s)).toBeLessThan(tris(g) / 8)
        expect(off(box(g), box(s))).toBeLessThan(0.02)
        expect(coarser(g, COARSE.off)).toBe(s)
    })
    test('in gardens too, and they still sink into the earth and close', () => {
        // eight leaves on feet at y = 0.5, eight balls of 0.05: two numbers a corner say what each does (things/life.ts)
        const leaf = (x: number) => { const g = new BufferGeometry(), at = [x, 0.5, 0, x + 0.1, 0.5, 0, x, 0.9, 0]; g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array([0.002, 0, 0.002, 0, 0.4, 0]), 2)); return g }
        const ball = (x: number) => { const g = new SphereGeometry(0.05, 6, 4).translate(x, 2, 0), u = g.attributes.uv; for (let k = 0; k < u.count; k++) u.setXY(k, 0, 0.05); return g }
        const g = gathered([...Array.from({length: 8}, (_, k) => leaf(k)), ...Array.from({length: 8}, (_, k) => ball(k))].map(geometry => ({geometry, material: paint, matrix: new Matrix4()})), true)[0].geometry
        const s = sparser(g, true), p = s.attributes.position, u = s.attributes.uv, n = s.attributes.normal
        expect(tris(s)).toBeLessThan(tris(g) / 3)
        const balls = new Map<number, Vector3[]>()
        for (let k = 0; k < p.count; k++) {
            if (u.getX(k)) { expect(u.getX(k)).toBeGreaterThan(0); expect(p.getY(k) - u.getX(k)).toBeLessThan(0.502); continue }
            const at = new Vector3().fromBufferAttribute(p, k), x = Math.round(at.x)
            balls.set(x, [...balls.get(x) ?? [], at.addScaledVector(new Vector3().fromBufferAttribute(n, k), -u.getY(k))])
        }
        // (of each sort one of four, though here they take turns by eights)
        expect(balls.size).toBe(2)
        for (const all of balls.values()) for (const a of all) expect(a.distanceTo(all[0])).toBeLessThan(0.02)
    })
    test('of blossoms one in four, twice as large', () => {
        const g = gathered(Array.from({length: 40}, (_, k) => ({geometry: new BoxGeometry(0.1, 0.1, 0.1), material: paint, matrix: new Matrix4().makeTranslation(k, 0, 0)})), true)[0].geometry, s = sparser(g), b = new Box3().setFromBufferAttribute(s.attributes.position as any)
        expect(tris(s)).toBe(tris(g) / 4)
        expect(b.max.y - b.min.y).toBeCloseTo(0.2)
    })
})
