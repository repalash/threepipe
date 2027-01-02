/**
 * How the shape grammar example moves (examples/shape-grammar): solid things, by the rules a builder's yard has. Every
 * step of every story is gone through, sixty places a second.
 */
import {readFileSync} from 'node:fs'
import {describe, expect, test} from 'vitest'
import * as grammar from '../../../generators/src/lib/grammar/index.js'
import {derivation, type Derivation} from '../../../examples/shape-grammar/blocks.js'
import {build, standing} from '../../../examples/shape-grammar/build.js'
import {extent, type Pose, poseOf} from '../../../examples/shape-grammar/motion.js'
import {COTTAGE, ROCKET, RUINS, type Step} from '../../../examples/shape-grammar/stories.js'

function tree(name: string, params: Record<string, number>): Derivation {
    const g = grammar.parseGrammarText(readFileSync(new URL(`../../../generators/grammars/${name}.cga`, import.meta.url), 'utf8')), i = grammar.grammarInterpreter(g), [w, d] = g.lot!
    i.seed = g.seed!
    i.traces = []
    for (const [k, v] of Object.entries(params)) i.setAttr(k, v)
    return derivation(i.derive(grammar.scopeNew([-w / 2, 0, -d / 2], [0, 0, 0, 1], [w, 0, d]), g.root!) as any, i.traces as any)
}
const STORIES: [string, Step[], Derivation, number][] = [
    ...Object.entries(RUINS).map(([plan, steps]): [string, Step[], Derivation, number] => [`ruins ${plan}`, steps, tree('ruins', {Plan: +plan, Decay: 0}), 1]),
    ['cottage', COTTAGE, tree('cottage', {}), -1],
    ['rocket', ROCKET, tree('rocket', {}), 1],
]
const bottom = (o: Pose) => o.p.y - extent(o).y, top = (o: Pose) => o.p.y + extent(o).y

describe.each(STORIES)('%s', (_name, steps, of, side) => {
    const doing = steps.map((step, k) => step.years || step.carve || step.grow || step.fly ? null : build(of, steps, k, side))

    test('each step does something, and is over in four and a half seconds', () => {
        doing.forEach((d, k) => { if (d) { expect(d.bodies.length + d.marks.length, steps[k].say).toBeGreaterThan(0); expect(d.end, steps[k].say).toBeGreaterThan(0.3); expect(d.end, steps[k].say).toBeLessThan(4.5) } })
        doing.forEach((d, k) => { if (d && (steps[k].set || steps[k].pour)) expect(standing(of, steps, k).length, steps[k].say).toBeGreaterThan(standing(of, steps, k - 1).length) })
    })

    test('a block has one size, and never appears in the picture out of nothing', () => {
        const o = poseOf()
        doing.forEach((d, k) => d?.bodies.forEach(({way, pose, node}) => {
            let seen = false
            for (let t = 0; t <= d.end + 0.1; t += 1 / 60) {
                if (!way.at(t, o)) continue
                expect(o.s.distanceTo(pose.s)).toBeLessThan(1e-6)
                // new: it starts high over the picture; from a cut or water let in: in its own place
                if (!seen && t > 0 && steps[k].set) expect(o.p.y - pose.p.y, `${steps[k].say} ${node?.mesh ?? node?.rules}`).toBeGreaterThan(12)
                seen = true
            }
            expect(way.at(d.end + 0.1, o) || !!steps[k].cut).toBe(true)
        }))
    })

    test('it slows down all the way, touches gently, and ends where the rules have it', () => {
        const o = poseOf()
        doing.forEach((d, k) => {
            if (!d || !steps[k].set) return
            for (const {way, pose} of d.bodies) {
                if (!way.end) continue
                let y = Infinity, speed = Infinity, touch = 0
                for (let t = way.end - 2.4; t <= way.end + 0.02; t += 1 / 120) {
                    if (!way.at(t, o)) continue
                    if (y < Infinity) {
                        const v = (y - o.p.y) * 120
                        expect(v).toBeGreaterThan(-1e-6)
                        expect(v).toBeLessThan(speed + 1e-6)
                        speed = v
                        if (v > 0) touch = v
                    }
                    y = o.p.y
                }
                expect(touch).toBeLessThan(0.6)
                way.at(way.end + 0.5, o)
                expect(o.p.distanceTo(pose.p)).toBeLessThan(1e-6)
                expect(o.q.angleTo(pose.q)).toBeLessThan(1e-6)
            }
        })
    })

    test('nothing is set down before what it stands on', () => {
        doing.forEach((d, k) => {
            if (!d || !steps[k].set) return
            for (const a of d.bodies) {
                if (!a.way.end) continue
                const ha = extent(a.pose)
                for (const b of d.bodies) {
                    if (b === a || Math.abs(bottom(a.pose) - top(b.pose)) > 0.06 || bottom(b.pose) >= bottom(a.pose) - 0.02) continue
                    const hb = extent(b.pose)
                    if (Math.abs(a.pose.p.x - b.pose.p.x) < ha.x + hb.x - 0.05 && Math.abs(a.pose.p.z - b.pose.p.z) < ha.z + hb.z - 0.05) expect(a.way.end, steps[k].say).toBeGreaterThan(b.way.end)
                }
            }
        })
    })

    test('a cut leaves the pieces where they were', () => {
        const o = poseOf()
        doing.forEach((d, k) => {
            if (!d || !steps[k].cut) return
            expect(d.marks.filter(m => m.stop !== undefined).length, steps[k].say).toBeGreaterThan(0)
            for (const {way, pose} of d.bodies) for (let t = 0; t < d.end; t += 1 / 30) if (way.at(t, o)) expect(o.p.distanceTo(pose.p)).toBeLessThan(0.08)
        })
    })
})
