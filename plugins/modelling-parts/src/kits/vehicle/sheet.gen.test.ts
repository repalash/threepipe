/**
 * Writes modelling-CLI command files for the vehicle kit's render sheets when VEHICLE_SHEET_OUT names a folder:
 * one file per part case and per preset (`part` commands, then `export` to <out>/glb/<name>.glb), and cases.json
 * listing each with its part types. Skipped otherwise.
 */
import {mkdirSync, writeFileSync} from 'node:fs'
import {describe, it} from 'vitest'
import {assemble, assemblyCommands, KitPartDefinition} from '../connect'
import {VEHICLE_PARTS, VEHICLE_PRESETS} from './index'

const OUT = process.env.VEHICLE_SHEET_OUT

/** Part cases for the parts sheet: one per part look. */
export const SHEET_PARTS: [string, string, Record<string, unknown>][] = [
    ['block-2x1x3', 'kit/vehicle/block', {w: 2, h: 1, d: 3}],
    ['beam-4', 'kit/vehicle/beam', {length: 4}],
    ['wedge-2x1x2', 'kit/vehicle/wedge', {w: 2, h: 1, d: 2}],
    ['plate-3x2', 'kit/vehicle/plate', {w: 3, d: 2}],
    ['tyre-205-55R16', 'kit/vehicle/tyre', {size: '205/55R16', tread: 'road'}],
    ['tyre-31x10.50R15', 'kit/vehicle/tyre', {size: '31x10.50R15', tread: 'block'}],
    ['rim-16-spoke', 'kit/vehicle/rim', {size: '205/55R16', style: 'spoke', spokes: 5}],
    ['rim-15-disc', 'kit/vehicle/rim', {size: 'LT235/75R15', style: 'disc'}],
    ['hub-mount-coil', 'kit/vehicle/hub-mount', {reach: 0.14, suspension: 'coil'}],
    ['hub-mount-rigid', 'kit/vehicle/hub-mount', {reach: 0.25, drop: 0.3, suspension: 'rigid'}],
    ['fork', 'kit/vehicle/fork', {size: '100/80R8', cells: 2}],
    ['seat', 'kit/vehicle/seat', {}],
    ['steering-wheel', 'kit/vehicle/steering-wheel', {cells: 2}],
    ['engine-i4', 'kit/vehicle/engine', {cylinders: 4, d: 3}],
    ['roll-bar', 'kit/vehicle/roll-bar', {w: 4, height: 1}],
    ['bonnet-4x3', 'kit/vehicle/bonnet', {w: 4, d: 3}],
    ['roof-4x4', 'kit/vehicle/roof', {w: 4, d: 4}],
    ['door-3x2', 'kit/vehicle/door', {d: 3, h: 2, window: 2}],
    ['windscreen-4', 'kit/vehicle/windscreen', {w: 4}],
    ['light-round', 'kit/vehicle/light', {shape: 'round'}],
    ['light-rect', 'kit/vehicle/light', {shape: 'rect', size: 0.2}],
    ['wing-2412', 'kit/vehicle/wing', {chord: 4, span: 2.5}],
    ['fin-0010', 'kit/vehicle/wing', {chord: 2, rootCells: 2, span: 0.9, sweep: 25, airfoil: '0010'}],
    ['propeller-3', 'kit/vehicle/propeller', {diameter: 1.6, blades: 3}],
]

describe.skipIf(!OUT)('vehicle kit sheet commands', () => {
    it('writes command files', () => {
        const parts = new Map(VEHICLE_PARTS.map(p => [p.id, p]))
        mkdirSync(`${OUT}/cmds`, {recursive: true})
        mkdirSync(`${OUT}/glb`, {recursive: true})
        const cases: {name: string, sheet: string, type?: string, types?: Record<string, string>, connectors?: unknown[]}[] = []
        const lod = Number(process.env.VEHICLE_SHEET_LOD ?? 0)
        for (const [name, type, params] of SHEET_PARTS) {
            writeFileSync(`${OUT}/cmds/${name}.json`, JSON.stringify([{op: 'part', type, name, params: {...params, lod}}, {op: 'export', path: `${OUT}/glb/${name}.glb`, viewerConfig: false}]))
            cases.push({name, sheet: 'parts', type, connectors: (parts.get(type) as KitPartDefinition).connectors(params).map(c => ({p: c.position, n: c.normal, kind: c.kind}))})
        }
        for (const [name, placements] of Object.entries(VEHICLE_PRESETS)) {
            const r = assemble(placements, parts)
            if (r.errors.length) throw new Error(`${name}: ${r.errors.join('; ')}`)
            writeFileSync(`${OUT}/cmds/${name}.json`, JSON.stringify([...assemblyCommands(r, {lod}), {op: 'export', path: `${OUT}/glb/${name}.glb`, viewerConfig: false}]))
            cases.push({name, sheet: 'presets', types: Object.fromEntries(r.parts.map(p => [p.id, p.type]))})
        }
        writeFileSync(`${OUT}/cases.json`, JSON.stringify(cases, null, 1))
    })
})
