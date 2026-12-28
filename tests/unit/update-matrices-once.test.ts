import {beforeAll, describe, expect, it, vi} from 'vitest'

let tp: typeof import('threepipe')
beforeAll(async() => {
    tp = await import('threepipe')
}, 60_000)

// RenderManager needs a WebGL context: render() is called on a stand-in whose composer draws the scene in `passes`, each
// as three's WebGLRenderer.render starts (it updates the scene when matrixWorldAutoUpdate is true)
function standIn(passes: ((scene: any) => void)[], updateMatricesOnce = true) {
    const draw = (scene: any) => { if (scene.matrixWorldAutoUpdate === true) scene.updateMatrixWorld() }
    const rm: any = {
        updateMatricesOnce, _passesNeedsUpdate: false, _passes: [], defaultRenderToScreen: true, _renderDepth: 0, _shadowBudgetOff: [], _shadowBudgetHidden: [],
        _refreshShadowBudget: () => undefined, _checkShaderErrors: () => undefined, incRenderToScreen: () => undefined, _renderer: {shadowMap: {needsUpdate: false}},
        dispatchEvent: vi.fn(), draw,
    }
    rm.render = (scene: any) => tp.RenderManager.prototype.render.call(rm, scene)
    rm._composer = {render: () => passes.forEach(p => { draw(rm.scene); p(rm.scene) })}
    rm.scene = new tp.Object3D2()
    rm.update = vi.spyOn(rm.scene, 'updateMatrixWorld')
    return rm
}
const nothing = () => undefined

describe('RenderManager.updateMatricesOnce', () => {
    it('updates the world matrices once for all passes of a render, and in each of them when off', () => {
        const once = standIn([nothing, nothing, nothing]), each = standIn([nothing, nothing, nothing], false)
        for (const rm of [once, each]) { rm.render(rm.scene); rm.render(rm.scene) }
        expect(once.update).toHaveBeenCalledTimes(2)
        expect(each.update).toHaveBeenCalledTimes(6)
    })

    it('sees what moved in preRender, in every pass', () => {
        const seen: number[] = [], look = (scene: any) => { seen.push(scene.children[0].matrixWorld.elements[12]) }, rm = standIn([look, look])
        const child = new tp.Object3D2()
        rm.scene.add(child)
        rm.dispatchEvent = (e: any) => { if (e.type === 'preRender') child.position.x += 5 }
        rm.render(rm.scene)
        rm.render(rm.scene)
        expect(seen).toEqual([5, 5, 10, 10])
    })

    it('an object moved between two passes is drawn there with updateMatrixWorld or with the option off', () => {
        const run = (updateSelf: boolean, once: boolean) => {
            const child = new tp.Object3D2()
            let x = NaN
            const rm = standIn([() => { child.position.x = 3; if (updateSelf) child.updateMatrixWorld() }, () => { x = child.matrixWorld.elements[12] }], once)
            rm.scene.add(child)
            rm.render(rm.scene)
            return x
        }
        expect(run(false, true)).toBe(0) // the breaking change
        expect(run(true, true)).toBe(3)
        expect(run(false, false)).toBe(3)
    })

    it('leaves the scene as it was: after a render, after a pass that threw, and in postRender', () => {
        const rm = standIn([nothing])
        let inPost
        rm.dispatchEvent = (e: any) => { if (e.type === 'postRender') inPost = rm.scene.matrixWorldAutoUpdate }
        rm.render(rm.scene)
        expect(inPost).toBe(true)
        expect(rm.scene.matrixWorldAutoUpdate).toBe(true)
        const bad = standIn([() => { throw new Error('pass') }])
        expect(() => bad.render(bad.scene)).toThrow('pass')
        expect(bad.scene.matrixWorldAutoUpdate).toBe(true)
    })

    it('does not update a scene whose app updates it itself', () => {
        const rm = standIn([nothing, nothing])
        rm.scene.matrixWorldAutoUpdate = false
        rm.render(rm.scene)
        expect(rm.update).not.toHaveBeenCalled()
        expect(rm.scene.matrixWorldAutoUpdate).toBe(false)
    })

    it('a render inside preRender (a virtual camera) updates for itself, one inside a pass uses what is there', () => {
        const before = standIn([nothing, nothing])
        let inner = false
        before.dispatchEvent = (e: any) => { if (e.type === 'preRender' && !inner) { inner = true; before.render(before.scene); inner = false } }
        before.render(before.scene)
        expect(before.update).toHaveBeenCalledTimes(2)

        let depth = 0
        const inside = standIn([() => { if (!depth) { depth++; inside.render(inside.scene); depth-- } }, nothing])
        inside.render(inside.scene)
        expect(inside.update).toHaveBeenCalledTimes(1)
        expect(inside.scene.matrixWorldAutoUpdate).toBe(true)
    })
})
