import {describe, expect, it} from 'vitest'
import type {PartDefinition, Vec3} from '../types'
import {panel} from '../std/profile'
import {applyDir, applyPoint, assemble, assemblyCommands, Connector, eulerXYZ, fromPose, KitPartDefinition, mateTransform, radial} from './connect'

const close = (a: Vec3, b: Vec3, d = 9) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], d))

/** A 1 m cube-ish block (built from a panel) with a top and bottom stack node and four radial nodes. */
const block: KitPartDefinition<{size?: string}> = {
    ...(panel as unknown as PartDefinition<{size?: string}>),
    id: 'test/block', title: 'test block',
    build: () => panel.build({width: 1, depth: 1, thickness: 1, edge: 'none'}),
    connectors: (p): Connector[] => [
        {name: 'top', position: [0, 1, 0], normal: [0, 1, 0], up: [1, 0, 0], kind: 'stack-top', size: p.size ?? '1m'},
        {name: 'bottom', position: [0, 0, 0], normal: [0, -1, 0], up: [1, 0, 0], kind: 'stack-bottom', size: p.size ?? '1m'},
        ...[0, 1, 2, 3].map(i => {
            const a = i * Math.PI / 2, n: Vec3 = [Math.cos(a), 0, Math.sin(a)]
            return {name: `side-${i}`, position: [n[0] * 0.5, 0.5, n[2] * 0.5] as Vec3, normal: n, up: [0, 1, 0] as Vec3, kind: 'radial-out', size: 'small'}
        }),
    ],
}
const fin: KitPartDefinition<Record<string, never>> = {
    ...(panel as unknown as PartDefinition<Record<string, never>>),
    id: 'test/fin', title: 'test fin',
    build: () => panel.build({width: 0.05, depth: 0.4, thickness: 0.3, edge: 'none'}),
    connectors: () => [{name: 'root', position: [0, 0.15, -0.2], normal: [0, 0, -1], up: [0, 1, 0], kind: 'radial-in', size: 'small'}],
}
const PARTS = new Map<string, PartDefinition<any>>([[block.id, block], [fin.id, fin]])

describe('connectors', () => {
    it('Euler XYZ round-trips through a matrix', () => {
        for (const r of [[0.3, -0.7, 1.1], [0, 0, 0], [-1.2, 0.4, 2.9]] as Vec3[]) close(eulerXYZ(fromPose([1, 2, 3], r)), r)
    })
    it('mating puts the child connector on the parent one, facing it, rolled', () => {
        const parentWorld = fromPose([1, 2, 3], [0.2, 0.5, -0.3])
        const pc = block.connectors({})[0], cc = block.connectors({})[1]
        for (const roll of [0, 90, 37]) {
            const w = mateTransform(parentWorld, pc, cc, roll)
            close(applyPoint(w, cc.position), applyPoint(parentWorld, pc.position))
            close(applyDir(w, cc.normal), applyDir(parentWorld, pc.normal).map(v => -v) as Vec3)
            const pu = applyDir(parentWorld, pc.up), cu = applyDir(w, cc.up)
            expect(pu[0] * cu[0] + pu[1] * cu[1] + pu[2] * cu[2]).toBeCloseTo(Math.cos(roll * Math.PI / 180), 9)
        }
    })
    it('a stack of three blocks stands 3 m tall; commands carry the poses', () => {
        const r = assemble([
            {id: 'a', type: 'test/block'},
            {id: 'b', type: 'test/block', attach: {parent: 'a', to: 'top', via: 'bottom'}},
            {id: 'c', type: 'test/block', attach: {parent: 'b', to: 'top', via: 'bottom', roll: 90}},
        ], PARTS)
        expect(r.errors).toEqual([])
        close(r.parts[2].position, [0, 2, 0])
        expect(r.parts[1].connectors.find(c => c.name === 'top')!.joinedTo).toBe('c')
        const cmds = assemblyCommands(r, {lod: 1})
        expect(cmds[2]).toMatchObject({op: 'part', type: 'test/block', name: 'c', params: {lod: 1}})
    })
    it('radial symmetry: four fins round a block, each on its own side', () => {
        const r = assemble([{id: 'core', type: 'test/block'}, ...radial({id: 'fin', type: 'test/fin', attach: {parent: 'core', to: 'side', via: 'root'}}, 4)], PARTS)
        expect(r.errors).toEqual([])
        const roots = r.parts.slice(1).map(p => p.connectors[0].position)
        close(roots[0], [0.5, 0.5, 0]); close(roots[1], [0, 0.5, 0.5]); close(roots[2], [-0.5, 0.5, 0]); close(roots[3], [0, 0.5, -0.5])
    })
    it('reports kind and size mismatches, a taken connector, unknown names', () => {
        const r = assemble([
            {id: 'a', type: 'test/block'},
            {id: 'b', type: 'test/block', params: {size: '2m'}, attach: {parent: 'a', to: 'top', via: 'bottom'}},
            {id: 'c', type: 'test/block', attach: {parent: 'a', to: 'top', via: 'top'}},
            {id: 'd', type: 'test/block', attach: {parent: 'a', to: 'nope', via: 'bottom'}},
        ], PARTS)
        expect(r.errors.some(e => /size 1m does not mate with 2m/.test(e))).toBe(true)
        expect(r.errors.some(e => /stack-top does not mate with stack-top/.test(e))).toBe(true)
        expect(r.errors.some(e => /already joined/.test(e))).toBe(true)
        expect(r.errors.some(e => /no connector nope/.test(e))).toBe(true)
    })
})
