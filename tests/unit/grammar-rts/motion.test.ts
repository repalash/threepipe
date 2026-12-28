import {describe, expect, it} from 'vitest'
import {BoxGeometry, InstancedMesh, Matrix4, Mesh, Object3D, PhysicalMaterial, Vector3} from 'threepipe'
import {flagstone, Road, terrace, wallOf} from '../../../examples/grammar-rts/field/roads.js'
import {Ducks, Held} from '../../../examples/grammar-rts/motion/hand.js'
import {Coming, lightsIn} from '../../../examples/grammar-rts/motion/pieces.js'
import {dayAt, fallsAt, yearAt} from '../../../examples/grammar-rts/motion/year.js'

const flat = () => 0
describe('gablecrown: motion', () => {
    it('takes a thing into its pieces, what holds before what covers', () => {
        const o = new Object3D(), stone = new PhysicalMaterial(), slate = new PhysicalMaterial(), box = new BoxGeometry(1, 1, 1)
        stone.name = 'Stone'
        slate.name = 'Slate roof'
        const base = new InstancedMesh(box, stone, 3), roof = new Mesh(new BoxGeometry(3, 0.2, 1), slate)
        for (let k = 0; k < 3; k++) base.setMatrixAt(k, new Matrix4().setPosition(k, 0.5, 0))
        roof.position.set(1, 2, 0)
        o.add(base, roof)
        const c = new Coming(o)
        expect(c.pieces).toBe(4)
        expect(c.lands.map(l => l.when)).toEqual([...c.lands.map(l => l.when)].sort((a, b) => a - b))
        expect(c.lands[3].wide).toBeCloseTo(3)
        expect(c.between(-1, 2).length).toBe(4)
        // one more of it shares the shapes, and is as far as it is itself
        const again = new Coming(c)
        again.at(0.5)
        expect((again.root.children[0] as Mesh).geometry).toBe((c.root.children[0] as Mesh).geometry)
        expect([again.clock, c.clock]).toEqual([0.5, 0])
    })
    it('keeps what a material reads of its own (a sketch\'s lines)', () => {
        const m = new Mesh(new BoxGeometry(1, 1, 1), new PhysicalMaterial()), n = m.geometry.attributes.position.count
        m.geometry.setAttribute('edge', m.geometry.attributes.normal.clone())
        const made = (new Coming(m).root.children[0] as Mesh).geometry
        expect(made.attributes.edge.itemSize).toBe(3)
        expect(made.attributes.edge.count).toBeGreaterThanOrEqual(n)
    })
    it('comes after the hand, falls where it is let go, and stands', () => {
        const h = new Held(flat)
        let landed = 0
        h.take(0, 0)
        h.to(5, 0)
        for (let k = 0; k < 120; k++) h.step(1 / 60)
        expect(h.at[0]).toBeCloseTo(5, 1)
        expect(h.root.position.y).toBeGreaterThan(1)
        h.down(6, 1, () => landed++)
        for (let k = 0; k < 120; k++) h.step(1 / 60)
        expect(landed).toBe(1)
        expect(h.state).toBe('stands')
        expect(h.root.position.y).toBe(0)
        expect(h.at[0]).toBeCloseTo(6, 1)
    })
    it('what is under it draws in and comes back, unless something stays there', () => {
        const d = new Ducks(), a = new Object3D(), b = new Object3D(), box = {x: 0, z: 0, wide: 4, deep: 4}
        b.position.x = 20
        d.add(a, 1)
        d.add(b, 1)
        const run = () => { for (let k = 0; k < 120; k++) d.step(1 / 60) }
        d.under(box)
        run()
        expect(a.scale.y).toBeLessThan(0.3)
        expect(b.scale.y).toBe(1)
        d.under(null)
        run()
        expect(a.scale.y).toBeCloseTo(1, 1)
        d.stay(box)
        d.under(null)
        run()
        expect(a.visible).toBe(false)
    })
    it('fits a road\'s stones to each other: none lies on another, each lies once', () => {
        const inside = (p: [number, number], l: [number, number][]) => { let s = 0; return l.every(([x, z], k) => { const [u, w] = l[(k + 1) % l.length], c = (u - x) * (p[1] - z) - (w - z) * (p[0] - x); if (!s) s = Math.sign(c); return c * s > 0.002 }) }
        const all = [0, 1, 2, 3].flatMap(i => [0, 1, 2, 3].map(j => flagstone(i, j)))
        for (const a of all) for (const b of all) if (a !== b) for (const p of a.line) expect(inside(p, b.line)).toBe(false)
        const r = new Road(), first = r.lay(0, 0, 4, flat)
        expect(first.length).toBeGreaterThan(8)
        expect(r.lay(0, 0, 4, flat)).toEqual([])
        expect(r.lay(1.5, 0, 4, flat).every(o => !first.some(f => f.x === o.x && f.z === o.z))).toBe(true)
    })
    it('makes a terrace of a stroke, along one side a strip, walled from below', () => {
        expect(terrace([0, 0, 0.5, 0.5], flat)).toBeNull()
        const strip = terrace([0, 0, 8, 0], flat)!, t = terrace([0, 0, 6, -4], flat)!
        expect(strip.z1 - strip.z0).toBe(3)
        expect(t).toMatchObject({x0: 0, x1: 6, z0: -4, z1: 0})
        expect(t.level).toBeCloseTo(1.1)
        const w = wallOf(t, flat), low = w.filter(o => o.when < 0.2), high = w.filter(o => o.when > 0.9)
        expect(w.length).toBeGreaterThan(60)
        expect(Math.max(...low.map(o => o.y))).toBeLessThan(Math.min(...high.map(o => o.y)))
        // no hole at a corner: some stone reaches past it in every row
        const rows = new Map<number, number>()
        for (const o of w) for (const f of o.faces) for (const v of f.at as Vector3[]) if (v.x > 6.2 && v.z > 0.2) rows.set(o.y, 1)
        expect(rows.size).toBe(new Set(w.map(o => o.y)).size)
    })
    it('knows the ground it covers, and where light falls out of its windows', () => {
        const o = new Object3D(), glass = new PhysicalMaterial(), wall = new Mesh(new BoxGeometry(4, 3, 2).translate(0, 1.5, 0), new PhysicalMaterial()), pane = new Mesh(new BoxGeometry(1, 1, 0.1).translate(0, 1.5, 1.05), glass), other = new Mesh(new BoxGeometry(1, 1, 0.1).translate(0, 1.5, -1.05), glass)
        glass.name = 'Glass'
        o.add(wall, pane, other)
        const c = new Coming(o)
        expect([c.foot(0, 0), c.foot(1.9, 0.9), c.foot(2.5, 0), c.foot(0, 1.5)].map(Math.sign)).toEqual([1, 1, -1, -1])
        expect(lightsIn(o).map(l => Math.sign(l.z)).sort()).toEqual([-1, 1])
        expect(Math.min(...lightsIn(o).map(l => Math.abs(l.z)))).toBeGreaterThan(1.8)
    })
    it('a day and a year pass without a jump, and at eleven in summer all is as the table says', () => {
        const base = {height: 42, side: 221}, eleven = dayAt(11, base)
        expect(eleven).toMatchObject({height: 42, side: 221, strength: 1, low: 0, night: 0, lamps: 0})
        expect(yearAt(1.6)).toEqual({autumn: 0, snow: 0, bloom: 0})
        expect([yearAt(2.9).autumn, yearAt(3.5).snow, yearAt(0.8).bloom, dayAt(23, base).lamps]).toEqual([1, 1, 1, 1])
        // (nor where the year begins again: the ground turned white and green from one moment to the next there)
        expect(Math.abs(yearAt(3.999).snow - yearAt(0).snow)).toBeLessThan(0.02)
        let was = {...yearAt(0), ...fallsAt(0)} as Record<string, number>
        for (let s = 0.01; s <= 4.001; s += 0.01) { const now = {...yearAt(s), ...fallsAt(s)} as Record<string, number>; for (const k of Object.keys(now)) expect(Math.abs(now[k] - was[k]), k + ' ' + s).toBeLessThan(0.1); was = now }
        let last = dayAt(0, base)
        for (let h = 0.05; h <= 24.01; h += 0.05) {
            const now = dayAt(h, base)
            expect(Math.abs(now.lamps - last.lamps) + Math.abs(now.strength - last.strength), String(h)).toBeLessThan(0.2)
            // the sun gives way to the moon only when there is no light of either
            if (now.day !== last.day) expect(Math.max(now.strength, last.strength)).toBeLessThan(0.05)
            last = now
        }
    })
})
