import {describe, expect, it, vi} from 'vitest'
import {type Character, Desk, mix, readCharacter} from '../../apps/character-studio/src/person'

const anna = (): Character => ({format: 'threepipe-character', version: 1, revision: 3, name: 'Anna', recipe: {seed: 1, age: 30, shape: {lips: 0}, eyes: {color: 'blue', open: 1}}})

describe('the desk', () => {
    it('changes a part, and takes it back and again', () => {
        const desk = new Desk(anna()), heard = vi.fn()
        desk.onChange(heard)
        desk.change({eyes: {color: 'green'}})
        expect(desk.recipe.eyes).toEqual({color: 'green', open: 1})
        expect(desk.changed).toBe(true)
        desk.undo()
        expect(desk.recipe.eyes!.color).toBe('blue')
        expect(desk.changed).toBe(false)
        desk.redo()
        expect(desk.recipe.eyes!.color).toBe('green')
        expect(heard).toHaveBeenCalledTimes(3)
    })

    it('counts a whole drag as one step, and one that ends where it began as none', () => {
        const desk = new Desk(anna()), drag = (values: number[]) => {
            for (const v of values) desk.change({shape: {lips: v}}, true)
            desk.change({shape: {lips: values[values.length - 1]}})
        }
        drag([0.2, 0.5, 0.9])
        desk.undo()
        expect(desk.recipe.shape!.lips).toBe(0)
        expect(desk.canUndo).toBe(false)
        drag([0.4, 0])
        expect(desk.canUndo).toBe(false)
    })

    it('saves versions', () => {
        const desk = new Desk(anna())
        desk.rename('  Nora ')
        expect(desk.save()).toMatchObject({name: 'Nora', revision: 4})
        expect(desk.changed).toBe(false)
    })
})

describe('mix', () => {
    const a = {age: 20, eyes: {color: 'blue', open: 1}, hair: {color: [0, 0]}, ancestry: [1, 0, 0, 0]} as any, b = {age: 60, eyes: {color: 'dark', open: 0.5}, hair: {color: 'black'}, ancestry: [0, 0, 0, 1]} as any
    it('takes the mean of numbers, and names from the larger share', () => {
        const m = mix([a, b], [3, 1])
        expect(m.age).toBe(30)
        expect(m.eyes).toEqual({color: 'blue', open: 0.875})
        expect(m.hair!.color).toEqual([0, 0])
        expect(m.ancestry).toEqual([0.75, 0, 0, 0.25])
        expect(mix([a, b], [1, 3]).eyes!.color).toBe('dark')
    })
    it('takes a haircut whole', () => {
        const cuts = [{...a, hair: {length: 20, coils: 6}}, {...b, hair: {length: 200, coils: 0}}, {...b, hair: {length: 300, coils: 0}}]
        expect(mix(cuts, [4, 3, 3]).hair).toEqual({length: 20, coils: 6})
        expect(mix([a, {age: 1} as any], [1, 2]).hair).toBeUndefined()
    })
    it('mixes shapes as numbers, without the sliders on top', () => {
        const m = mix([{...a, shape: {lips: 2}}, b], [1, 1], [[0, 2], [4, 0]])
        expect(Array.from(m.modes!)).toEqual([2, 1])
        expect(m.shape).toEqual({})
    })
})

it('readCharacter takes its own files only', () => {
    expect(readCharacter(JSON.parse(JSON.stringify(anna())))).toEqual(anna())
    expect(() => readCharacter({format: 'x'})).toThrow('not a character')
    expect(() => readCharacter({...anna(), version: 2})).toThrow('newer')
    expect(readCharacter({...anna(), name: 5}).name).toBe('Untitled')
})
