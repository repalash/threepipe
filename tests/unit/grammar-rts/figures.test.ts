/**
 * Gablecrown's period figures (view/figure-rig.ts, the Meadow port's clothes and joints): every kind builds within its
 * budget, every vertex names a joint, slot and item that exist, every clip bakes to finite rigid joint matrices, the
 * feet stay on the ground while walking and standing, and a fall ends lying on the ground.
 */
import {describe, expect, test} from 'vitest'
import {BufferAttribute, Vector3} from 'three'
import {bakeClips, buildFigure, CLIPS, FIGURE_KINDS, ITEM, JOINTS, posed, SLOT} from '../../../examples/grammar-rts/view/figure-rig.ts'

const visible = (kind: typeof FIGURE_KINDS[number], mask: number) => {
    const g = buildFigure(kind)
    const rig = g.attributes.aRig as BufferAttribute, idx = g.index!
    let n = 0
    for (let i = 0; i < idx.count; i += 3) {
        const it = rig.getZ(idx.getX(i))
        if (it === 0 || (mask >> (it - 1)) & 1) n++
    }
    return n
}

describe('the figures', () => {
    test.each(FIGURE_KINDS)('%s builds within budget, its attributes in range', kind => {
        const g = buildFigure(kind)
        const tris = g.index!.count / 3
        // all items included (the hidden ones collapse in the shader): under 6.5k; what one draws with its usual kit, under 4.5k
        expect(tris, kind).toBeLessThan(6500)
        expect(visible(kind, 0), kind).toBeLessThan(4500)
        const rig = g.attributes.aRig as BufferAttribute
        const items = new Set(Object.values(ITEM))
        for (let i = 0; i < rig.count; i++) {
            expect(rig.getX(i)).toBeGreaterThanOrEqual(0)
            expect(rig.getX(i)).toBeLessThan(JOINTS)
            expect(Object.values(SLOT)).toContain(rig.getY(i))
            if (rig.getZ(i)) expect(items.has(rig.getZ(i) as any)).toBe(true)
        }
        for (const k of ['position', 'normal', 'color']) for (const v of (g.attributes[k] as BufferAttribute).array) expect(Number.isFinite(v)).toBe(true)
    })

    test.each(FIGURE_KINDS)('%s far: under half the near figure', kind => {
        const near = buildFigure(kind).index!.count / 3, far = buildFigure(kind, true).index!.count / 3
        expect(far, kind).toBeLessThan(near * 0.55)
        expect(far, kind).toBeGreaterThan(near * 0.2)
    })

    test('items fit the mask (24 bits, exact in a float)', () => {
        for (const v of Object.values(ITEM)) { expect(v).toBeGreaterThan(0); expect(v).toBeLessThanOrEqual(24) }
        expect(new Set(Object.values(ITEM)).size).toBe(Object.values(ITEM).length)
    })

    test('every clip bakes finite rigid matrices', () => {
        const {clips, rows, data} = bakeClips()
        expect(clips.size).toBe(CLIPS.length)
        expect(data.length).toBe(rows * JOINTS * 12)
        const bad = data.findIndex(v => !Number.isFinite(v))
        const row = Math.floor(bad / (JOINTS * 12))
        expect(bad, bad < 0 ? '' : `${[...clips.values()].find(c => row >= c.start && row < c.start + c.frames)?.name} frame row ${row}, joint ${Math.floor(bad / 12) % JOINTS}`).toBe(-1)
        // each joint's 3×3 part a rotation (rigid: no scale)
        for (let o = 0; o < data.length; o += 12) {
            const det = data[o] * (data[o + 5] * data[o + 10] - data[o + 6] * data[o + 9]) - data[o + 1] * (data[o + 4] * data[o + 10] - data[o + 6] * data[o + 8]) + data[o + 2] * (data[o + 4] * data[o + 9] - data[o + 5] * data[o + 8])
            expect(Math.abs(det - 1)).toBeLessThan(1e-4)
        }
    })

    /** the lowest point of the soles in a pose */
    const soles = (clip: string, t: number) => {
        const c = CLIPS.find(x => x.name === clip)!
        const m = posed(c.pose(t))
        const y = (s: number) => new Vector3(s * 0.101, 0.005, 0.1).applyMatrix4(m[s < 0 ? 6 : 9]).y
        return Math.min(y(-1), y(1))
    }
    test.each(['idle', 'walk', 'guard', 'march', 'chop', 'hoe', 'strike', 'shoot'])('%s keeps a foot on the ground', clip => {
        const c = CLIPS.find(x => x.name === clip)!
        for (let f = 0; f <= 12; f++) {
            const y = soles(clip, f / 12 * c.duration)
            expect(y, `${clip} at ${f}/12`).toBeGreaterThan(-0.09)
            expect(y, `${clip} at ${f}/12`).toBeLessThan(0.09)
        }
    })

    test('a fall ends on the back, on the ground', () => {
        const c = CLIPS.find(x => x.name === 'die')!
        const m = posed(c.pose(c.duration))
        const head = new Vector3(0, 1.55, 0).applyMatrix4(m[3]), chest = new Vector3(0, 1.2, 0).applyMatrix4(m[1])
        expect(head.y).toBeLessThan(0.35)
        expect(head.y).toBeGreaterThan(-0.05)
        expect(chest.y).toBeLessThan(0.4)
    })
})
