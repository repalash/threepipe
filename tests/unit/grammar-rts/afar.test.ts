/** Homes from afar: simpler, but the same homes; and drawn with their neighbours (examples/grammar-rts/items/afar.ts). */
import {describe, expect, test, vi} from 'vitest'
import {Box3, BoxGeometry, BufferGeometry, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, Vector3} from 'three'

vi.stubGlobal('window', globalThis)
const {Afar, boards, FROM, gathered, howFar, simpler} = await import('../../../examples/grammar-rts/items/afar.js')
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
        expect([10, FROM.light + 1, FROM.far + 1, FROM.off + 1].map(howFar)).toEqual(['near', 'light', 'far', 'off'])
    })
})

describe('many of them', () => {
    const one = (): {geometry: BufferGeometry, material: any}[] => [{geometry: new BoxGeometry(8, 5, 6), material: paint}], home = (id: number, x: number, z: number, key = 'k' + id) => ({id, x, z, key, place: new Matrix4().makeRotationY(id * Math.PI / 2).setPosition(x, 1, z), ready: true, pieces: () => one().map(p => ({...p, matrix: new Matrix4()}))})
    const from = (d: number) => { const c = new PerspectiveCamera(); c.position.set(0, d, 0); c.updateMatrixWorld(); return c }
    test('of one material they are one, each at its place', () => {
        const [g] = gathered([home(0, 10, 20), home(1, -30, 5)].flatMap(h => h.pieces().map(p => ({...p, matrix: h.place})))), b = box(g.geometry)
        expect(tris(g.geometry)).toBe(24)
        expect(b.min.toArray().map(v => +v.toFixed(3))).toEqual([-33, -1.5, 1])
        expect(b.max.toArray().map(v => +v.toFixed(3))).toEqual([14, 3.5, 23])
    })
    /** all that is to be made is made */
    const done = (a: InstanceType<typeof Afar>) => { let n = 0; while (a.step(50)) n++; return n }
    test('a square is drawn as one when it is made; until then, and near by, each is drawn by itself', () => {
        const a = new Afar(), all = [home(1, 10, 10), home(2, 30, 20), home(3, 90, 10)], see = (d: number) => [...a.draw(all, from(d) as any).drawn].sort(), shown = () => a.root.children.filter(c => c.visible).length
        expect(see(20)).toEqual([])
        expect(done(a)).toBe(0)
        expect([...a.draw(all, from(20) as any).own].sort()).toEqual([1, 2, 3])
        expect(see(150)).toEqual([])
        expect(done(a)).toBe(2)
        expect(see(150)).toEqual([1, 2, 3])
        expect(shown()).toBe(2)
        // (one of them changed: its square is made again, no other)
        const was = [...a.root.children]
        all[2] = home(3, 90, 10, 'other')
        expect(see(150)).toEqual([1, 2])
        expect(done(a)).toBe(1)
        expect(a.root.children.filter(c => was.includes(c)).length).toBe(1)
        // from farther off a larger square: till it is made the two that are there
        expect(see(400)).toEqual([1, 2, 3])
        expect(shown()).toBe(2)
        done(a)
        see(400)
        expect(shown()).toBe(1)
        // near again: all of it goes from sight at once
        expect(see(20)).toEqual([])
        expect(shown()).toBe(0)
    })
    test('a square stays till each in it can be drawn by itself', () => {
        const a = new Afar(), all = [home(1, 10, 10), home(2, 30, 20)]
        a.draw(all, from(150) as any)
        done(a)
        all[1].ready = false
        const {drawn, own} = a.draw(all, from(60) as any)
        expect([drawn.size, own.size]).toEqual([2, 2])
        all[1].ready = true
        expect(a.draw(all, from(60) as any).drawn.size).toBe(0)
    })
})
