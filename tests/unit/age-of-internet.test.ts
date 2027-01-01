import {describe, expect, test} from 'vitest'
import * as threepipe from 'three'
import {recipe} from '../../generators/src/internet/recipe.js'
import {generate} from '../../generators/src/model-internet.js'

const build = (seed: number, lod: number, view = 'garage') =>
    generate({provided: {threepipe}, seed, params: {view, lod}})

describe('Age of Internet workshop', () => {
    test('v1 replays the original lot after other lots, including seed zero', () => {
        const seeds = Array.from({length: 25}, (_, i) => i)
        const plans = seeds.map(seed => recipe(seed, 'lot-1', 'crt-1'))
        expect(new Set(plans.map(p => JSON.stringify(p.garage))).size).toBeGreaterThan(20)
        for (const i of seeds.reverse()) expect(recipe(i, 'lot-1', 'crt-1')).toEqual(plans[i])
        expect(recipe(1984, 'lot-1', 'crt-1')).toEqual({
            version: 1, world: 1984, lot: 'lot-1', equipment: 'crt-1',
            garage: {
                name: 'Redwood', wall: '#a64732', roof: '#16746e', trim: '#f1d9ad',
                rise: 1.5, panels: 5, panes: 4, seams: 8, mast: -1.1, vertical: false,
                windowTrim: 'shutters', roofVent: true,
            },
            computer: {casing: '#eeddb6', band: '#1a7676', phosphor: '#ffbe61', vents: 14},
        })
    })

    test('moving the computer leaves its finish alone and replacing it leaves the shell alone', () => {
        const plan = recipe(12, 'lot-a', 'unit-4')
        expect(recipe(12, 'lot-b', 'unit-4').computer).toEqual(plan.computer)
        expect(recipe(12, 'lot-a', 'unit-5').garage).toEqual(plan.garage)
    })

    test('all 25 lots retain the entrance and silhouette through four detail levels', () => {
        for (let seed = 0; seed < 25; seed++) {
            let previous = 0
            for (let lod = 0; lod < 4; lod++) {
                const {object, extras} = build(seed, lod)
                expect(extras.anchors.threshold).toEqual([1.7, 0.12, 2.5])
                expect(extras.identity).toEqual(recipe(seed, 'lot-1', 'crt-1'))
                const bounds = new threepipe.Box3().setFromObject(object)
                expect(bounds.min.y).toBeCloseTo(0)
                expect(bounds.max.y).toBeCloseTo(2.92 + extras.identity.garage.rise + 1.42)
                expect(bounds.max.x).toBeCloseTo(4.305)
                expect(extras.triangles).toBeGreaterThan(previous)
                previous = extras.triangles
                for (const mesh of object.children as threepipe.Mesh[]) {
                    expect((mesh.material as threepipe.Material).userData.role).toBeTruthy()
                    expect(mesh.geometry.attributes.position.array.every(Number.isFinite)).toBe(true)
                }
            }
        }
    })

    test('same terminal on the bench and by itself, at all four distances', () => {
        for (let lod = 0; lod < 4; lod++) {
            const {object} = build(7, lod, 'inside')
            object.updateMatrixWorld()
            const terminal = object.getObjectByName('Terminal')!
            const solo = build(7, lod, 'computer')
            const bounds = new threepipe.Box3().setFromObject(terminal)
            const size = (box: threepipe.Box3) => box.getSize(new threepipe.Vector3())
            expect(bounds.min.y).toBeCloseTo(0.12 + 0.83)
            expect(size(bounds).distanceTo(size(new threepipe.Box3().setFromObject(solo.object)))).toBeLessThan(1e-5)
        }
    })

    test('the close-up fits the bench and the lead clears the worktop', () => {
        const {object} = build(1984, 3, 'computer')
        const bounds = new threepipe.Box3().setFromObject(object)
        expect(bounds.min.y).toBeCloseTo(0, 6)
        expect(Math.max(-bounds.min.z, bounds.max.z)).toBeLessThan(0.48)
        expect(Math.max(-bounds.min.x, bounds.max.x)).toBeLessThan(0.92)
        const meshes = object.children as threepipe.Mesh[]
        const finish = (role: string) => meshes.find(m => (m.material as threepipe.Material).userData.role === role)!
        const lead = new threepipe.Box3().setFromObject(finish('cord'))
        expect(lead.min.y).toBeGreaterThanOrEqual(0)
        expect(lead.max.z).toBeGreaterThan(0.263)
        expect(lead.min.z).toBeLessThan(0.1)
        expect(lead.max.x).toBeGreaterThan(bounds.max.x - 0.001)
        const glass = new threepipe.Box3().setFromObject(finish('glass'))
        expect(glass.max.z).toBeLessThan(0.124)
        expect(glass.max.z - glass.min.z).toBeGreaterThan(0.07)
    })

    test('the terminal adds detail progressively and has finite texture coordinates', () => {
        let previous = 0
        for (let lod = 0; lod <= 3; lod++) {
            const {object, extras} = build(1984, lod, 'computer')
            expect(extras.triangles).toBeGreaterThan(previous)
            previous = extras.triangles
            for (const m of object.children as threepipe.Mesh[]) {
                for (const attribute of ['position', 'normal', 'uv', 'tangent']) {
                    expect(m.geometry.attributes[attribute].array.every(Number.isFinite)).toBe(true)
                }
            }
        }
    })
})
