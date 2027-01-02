/** What is left out from far off leaves a white picture, not an empty one (examples/grammar-rts/items/strength.ts) */
import {describe, expect, test, vi} from 'vitest'
import {Color} from 'three'

vi.stubGlobal('window', globalThis)
vi.stubGlobal('matchMedia', () => ({matches: false}))
const {whitened} = await import('../../../examples/grammar-rts/items/strength.js')

/** a picture, and what wipes it: one of another size begins empty, as on the graphics card */
const picture = () => ({holds: 'nothing'})
const renderer = () => {
    let on: any = null
    const colour = new Color(0x123456)
    let alpha = 0.5
    return {
        getRenderTarget: () => on, setRenderTarget: (t: any) => { on = t }, getClearColor: (c: Color) => c.copy(colour), getClearAlpha: () => alpha,
        setClearColor: (c: any, a: number) => { colour.set(c); alpha = a }, clear: () => { on.holds = colour.getHex() === 0xffffff && alpha === 1 ? 'white' : 'else' },
        state: () => [on, colour.getHex(), alpha],
    }
}

describe('what is left out from far off', () => {
    test('is white, and white again when the picture is another one', () => {
        const r = renderer(), before = r.state(), pass = {render: () => { target.holds = 'drawn' }}
        let target = picture(), off = false
        whitened(pass as any, () => off ? target as any : undefined)
        const draw = () => { (pass.render as any)(r) }
        draw()
        expect(target.holds).toBe('drawn')
        off = true
        draw()
        expect(target.holds).toBe('white')
        // (the sharpness changes: the same picture, emptied; and another one)
        target.holds = 'nothing'
        draw()
        expect(target.holds).toBe('white')
        target = picture()
        draw()
        expect(target.holds).toBe('white')
        expect(r.state()).toEqual(before)
        off = false
        draw()
        expect(target.holds).toBe('drawn')
    })
    test('with no picture yet nothing is done', () => {
        const r = renderer(), pass = {render: vi.fn()}
        whitened(pass as any, () => null)
        ;(pass.render as any)(r)
        expect(r.state()[0]).toBe(null)
    })
})
