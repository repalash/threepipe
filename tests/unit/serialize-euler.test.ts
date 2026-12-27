import {describe, expect, test} from 'vitest'
import {Euler, PerspectiveCamera2, RootScene, ThreeSerialization} from 'threepipe'

const json = (v: any) => JSON.parse(JSON.stringify(v))

describe('Euler serialization', () => {
    test('an Euler is loaded with its values and order, into a new or an existing one', () => {
        const saved = json(ThreeSerialization.Serialize(new Euler(0.1, 0.2, 0.3, 'YXZ')))
        expect(saved).toEqual({isEuler: true, x: 0.1, y: 0.2, z: 0.3, order: 'YXZ'})

        const created = ThreeSerialization.Deserialize(saved, undefined) as Euler
        expect(created).toBeInstanceOf(Euler)
        expect(created.toArray()).toEqual([0.1, 0.2, 0.3, 'YXZ'])

        const existing = new Euler(1, 1, 1)
        let changes = 0
        existing._onChange(() => changes++)
        expect(ThreeSerialization.Deserialize(saved, existing)).toBe(existing)
        expect(existing.toArray()).toEqual([0.1, 0.2, 0.3, 'YXZ'])
        expect(changes).toBe(1)
    })

    test('an Euler that was saved without values loads as 0', () => {
        expect((ThreeSerialization.Deserialize({isEuler: true}, new Euler(1, 1, 1, 'ZYX')) as Euler).toArray()).toEqual([0, 0, 0, 'XYZ'])
    })

    test('a scene keeps its environment and background rotation', () => {
        const scene = new RootScene(new PerspectiveCamera2())
        scene.environmentRotation.set(0, 1, 0)
        scene.backgroundRotation.set(0, 0.5, 0)
        const loaded = new RootScene(new PerspectiveCamera2())
        const rotation = loaded.environmentRotation
        loaded.fromJSON(json(scene.toJSON()))
        expect(loaded.environmentRotation).toBe(rotation)
        expect(loaded.environmentRotation.toArray()).toEqual([0, 1, 0, 'XYZ'])
        expect(loaded.backgroundRotation.toArray()).toEqual([0, 0.5, 0, 'XYZ'])
    })
})
