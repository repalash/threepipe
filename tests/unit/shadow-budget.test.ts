import {beforeAll, describe, expect, it, vi} from 'vitest'

let tp: typeof import('threepipe')
beforeAll(async() => {
    tp = await import('threepipe')
}, 60_000)

// RenderManager needs a WebGL context; these call its budget and error checks on a stand-in with the fields they use.
// `shadowMap.requests` counts the asks for a shadow map update (needsUpdate set to true while it was false).
function standIn(maxTextures: number, maxShadowMaps: number | 'auto' = 'auto') {
    const shadowMap = {
        requests: 0, _needs: false,
        get needsUpdate() { return this._needs },
        set needsUpdate(v: boolean) { if (v && !this._needs) this.requests++; this._needs = v }, // a new ask, not one already pending
    }
    const proto = tp.RenderManager.prototype as any
    return {maxShadowMaps, _renderer: {capabilities: {maxTextures}, info: {programs: [] as any[]}, shadowMap}, _shadowBudgetOff: [], _shadowBudgetOn: [], _shadowBudgetHidden: [],
        _shadowBudgetDirty: true, _shadowBudgets: new Map(), _shadowBudgetsWarned: new Map(),
        _shadowBudgetCasters: '', _shadowEpoch: 0, _shadowDrawn: new WeakMap(), _shadowMapsDrawn: proto._shadowMapsDrawn, resetShadows: proto.resetShadows,
        _computeShadowBudget: proto._computeShadowBudget, _reportedPrograms: new WeakSet(), dispatchEvent: vi.fn()} as any
}

// what render() does after the budget: three draws the shadow maps when asked and clears the flag
function drawShadows(rm: any) {
    const shadowMap = rm._renderer.shadowMap
    if (!shadowMap.needsUpdate) return
    rm._shadowMapsDrawn(rm._shadowEpoch)
    shadowMap._needs = false
}

function sceneWithLights(n: number) {
    const scene = new tp.Object3D2()
    const sun = new tp.DirectionalLight2(0xffffff, 0.5)
    sun.castShadow = true
    sun.name = 'sun'
    scene.add(sun)
    const points: any[] = []
    for (let i = 0; i < n; i++) {
        const l = new tp.PointLight2(0xffffff, (i + 1) * 100) // brightest last
        l.castShadow = true
        l.name = 'point' + i
        scene.add(l)
        points.push(l)
    }
    const noShadow = new tp.PointLight2(0xffffff, 1e6) // castShadow false: not counted
    scene.add(noShadow)
    return {scene, sun, points}
}

describe('RenderManager.maxShadowMaps', () => {
    const refresh = (rm: any, scene: any) => (tp.RenderManager.prototype as any)._refreshShadowBudget.call(rm, scene)

    it('auto: keeps maxTextures - SHADOW_TEXTURE_RESERVE shadows, the directional light and then the brightest', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        const {scene, sun, points} = sceneWithLights(16)
        const rm = standIn(16)
        refresh(rm, scene)
        const budget = 16 - tp.RenderManager.SHADOW_TEXTURE_RESERVE // 6
        expect(rm._shadowBudgetOn).toHaveLength(budget) // the sun and the brightest points
        expect(rm._shadowBudgetOff).toHaveLength(17 - budget)
        expect(rm._shadowBudgetOff).not.toContain(sun)
        // the budget - 1 brightest point lights keep their shadows
        const kept = points.filter(p => !rm._shadowBudgetOff.includes(p))
        expect(kept.map(p => p.name)).toEqual(points.slice(16 - (budget - 1)).map(p => p.name))
        // castShadow itself isn't changed
        expect(points.every(p => p.castShadow)).toBe(true)
        expect(warn).toHaveBeenCalledOnce()
        refresh(rm, scene) // same result: no second warning
        expect(warn).toHaveBeenCalledOnce()
        warn.mockRestore()
    })

    it('counts only visible lights', () => {
        const {scene, points} = sceneWithLights(16)
        points.slice(0, 12).forEach(p => { p.visible = false })
        const rm = standIn(16)
        refresh(rm, scene) // sun + 4 visible points = 5, within 6
        expect(rm._shadowBudgetOff).toHaveLength(0)
    })

    it('counts only lights in the layers of the render camera', () => {
        const {scene, points} = sceneWithLights(16)
        points.slice(0, 12).forEach(p => p.layers.set(5)) // like the baked-shadow light of AdvancedGroundPlugin
        ;(scene as any).renderCamera = new tp.PerspectiveCamera2()
        const rm = standIn(16)
        refresh(rm, scene) // sun + 4 points in layer 0 = 5, within 6
        expect(rm._shadowBudgetOff).toHaveLength(0)
    })

    it('gives each layers mask of the render camera its own budget, without recomputing or warning again', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        const {scene, points} = sceneWithLights(16)
        points.slice(0, 12).forEach(p => p.layers.set(5))
        const main = new tp.PerspectiveCamera2()
        const all = new tp.PerspectiveCamera2()
        all.layers.enableAll() // like a virtual camera that sees layer 5
        const rm = standIn(16)
        const traverse = vi.spyOn(scene, 'traverseVisible')
        ;(scene as any).renderCamera = main
        refresh(rm, scene)
        refresh(rm, scene) // render() calls it on every render: the same layers mask is a lookup
        expect(traverse).toHaveBeenCalledOnce()
        expect(rm._shadowBudgetOff).toHaveLength(0)
        ;(scene as any).renderCamera = all
        refresh(rm, scene) // 17 lights for 6 slots
        expect(rm._shadowBudgetOff).toHaveLength(11)
        ;(scene as any).renderCamera = main
        refresh(rm, scene)
        expect(rm._shadowBudgetOff).toHaveLength(0)
        main.layers.enable(5) // the camera's layers change, no shadowBudgetNeedsUpdate
        refresh(rm, scene)
        expect(rm._shadowBudgetOff).toHaveLength(11)
        expect(warn).toHaveBeenCalledTimes(2) // one warning for each layers mask that drops lights
        ;(scene as any).renderCamera = all
        refresh(rm, scene) // cached: no new warning
        expect(warn).toHaveBeenCalledTimes(2)
        rm._shadowBudgetDirty = true // the scene changed, same result: no new warning
        refresh(rm, scene)
        expect(warn).toHaveBeenCalledTimes(2)
        warn.mockRestore()
    })

    it('changing maxShadowMaps recomputes the budget before the next render', () => {
        const rm = standIn(16)
        rm._shadowBudgetDirty = false
        rm._maxShadowMaps = 'auto'
        let proto: any = tp.RenderManager.prototype, desc: PropertyDescriptor | undefined
        while (proto && !(desc = Object.getOwnPropertyDescriptor(proto, 'maxShadowMaps'))) proto = Object.getPrototypeOf(proto) // the class decorator wraps the class
        if (!desc) throw new Error('maxShadowMaps accessor not found')
        desc.set!.call(rm, 2)
        expect(rm._shadowBudgetDirty).toBe(true)
        expect(desc.get!.call(rm)).toBe(2)
    })

    it('keeps or drops a shadowGroup (cascades) as a whole; a dropped group stays lit by its first light only', () => {
        const scene = new tp.Object3D2()
        const cascades: any[] = []
        for (let i = 0; i < 3; i++) {
            const c = new tp.DirectionalLight(0xffffff, 2) as any // CascadedShadowsPlugin's cascades are plain three.js lights
            c.castShadow = true
            c.shadowGroup = cascades
            c.name = 'CSM Light ' + i
            scene.add(c)
            cascades.push(c)
        }
        const points = [1, 2].map(i => {
            const p = new tp.PointLight2(0xffffff, i * 10)
            p.castShadow = true
            scene.add(p)
            return p
        })
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        const two = standIn(32, 2) // the 3 cascades don't fit: all lose their shadows, the 2 points keep theirs
        ;(tp.RenderManager.prototype as any)._refreshShadowBudget.call(two, scene)
        expect(two._shadowBudgetOff).toEqual(cascades)
        expect(two._shadowBudgetHidden).toEqual(cascades.slice(1))
        const three = standIn(32, 3) // the cascades fit (directional first), the points don't
        ;(tp.RenderManager.prototype as any)._refreshShadowBudget.call(three, scene)
        expect(three._shadowBudgetOff).toEqual([points[1], points[0]])
        expect(three._shadowBudgetHidden).toEqual([])
        warn.mockRestore()
    })

    it('CascadedShadowsPlugin turns its cascade shader off while the budget has dropped its cascades', () => {
        const cascadesCastShadow = (tp.CascadedShadowsPlugin.prototype as any)._cascadesCastShadow
        const cascade = {castShadow: true}
        const plugin = {light: {}, isDisabled: () => false, lights: [cascade, {castShadow: true}]}
        expect(cascadesCastShadow.call(plugin)).toBe(true)
        cascade.castShadow = false // as during a render with the group over the budget
        expect(cascadesCastShadow.call(plugin)).toBe(false)
        expect(cascadesCastShadow.call({...plugin, lights: [{castShadow: true}], isDisabled: () => true})).toBe(false)
    })

    it('asks for new shadow maps when the lights in the budget change, not otherwise', () => {
        const {scene, points} = sceneWithLights(4)
        const rm = standIn(32, 3)
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        const requests = () => rm._renderer.shadowMap.requests
        refresh(rm, scene)
        expect(requests()).toBe(1)
        drawShadows(rm) // the render that follows draws them
        refresh(rm, scene)
        expect(requests()).toBe(1)
        points[3].visible = false // a light that was off gets its shadow back
        rm._shadowBudgetDirty = true // as shadowBudgetNeedsUpdate (the viewer calls it on sceneUpdate)
        refresh(rm, scene)
        expect(requests()).toBe(2)
        warn.mockRestore()
    })

    it('cameras rendered in turn with different budgets redraw the shadows only when a light\'s map is out of date', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        const {scene, points} = sceneWithLights(16)
        points.slice(0, 12).forEach(p => p.layers.set(5))
        const main = new tp.PerspectiveCamera2() // the sun and points 12 to 15: all fit
        const all = new tp.PerspectiveCamera2() // 17 lights for 6 slots: the sun and points 11 to 15
        all.layers.enableAll()
        const rm = standIn(16)
        const requests = () => rm._renderer.shadowMap.requests
        const render = (camera: any) => {
            ;(scene as any).renderCamera = camera
            refresh(rm, scene)
            drawShadows(rm)
        }
        render(main)
        expect(requests()).toBe(1) // never drawn
        render(all)
        expect(requests()).toBe(2) // point 11 was never drawn
        for (let i = 0; i < 5; i++) {
            render(main)
            render(all)
        }
        expect(requests()).toBe(2) // every map of both budgets is up to date: no redraw per frame
        // the scene changes (a new epoch) while the main camera is rendered: its update skips point 11 (not in its layers)
        rm.resetShadows()
        render(main)
        expect(requests()).toBe(3)
        render(all)
        expect(requests()).toBe(4) // point 11's map is from before the change
        render(main) // the last update drew all the lights of the main camera too
        expect(requests()).toBe(4)
        expect(points[11].castShadow).toBe(true)
        warn.mockRestore()
    })

    it('cameras that see other lights don\'t make each other\'s maps out of date (no redraw per frame)', () => {
        const {scene, points} = sceneWithLights(4)
        points.slice(0, 2).forEach(p => p.layers.set(5)) // the side camera's lights
        const main = new tp.PerspectiveCamera2() // the sun and points 2 and 3
        const side = new tp.PerspectiveCamera2()
        side.layers.set(5) // points 0 and 1 only
        const rm = standIn(32) // both fit: nothing is turned off
        const requests = () => rm._renderer.shadowMap.requests
        const render = (camera: any) => {
            ;(scene as any).renderCamera = camera
            refresh(rm, scene)
            drawShadows(rm)
        }
        render(main)
        render(side)
        expect(requests()).toBe(2) // each budget's first draw
        for (let i = 0; i < 5; i++) {
            render(main)
            render(side)
        }
        expect(requests()).toBe(2)
    })

    it('a map drawn for a camera that sees other shadow casters is drawn again (three.js draws the casters in the camera\'s layers)', () => {
        const {scene} = sceneWithLights(2)
        const caster = (layer: number) => {
            const mesh = new tp.Mesh(new tp.BoxGeometry(1, 1, 1), new tp.MeshStandardMaterial())
            mesh.castShadow = true
            mesh.layers.set(layer)
            scene.add(mesh)
            return mesh
        }
        caster(0)
        const main = new tp.PerspectiveCamera2() // layer 0: the same lights as the other camera
        const all = new tp.PerspectiveCamera2()
        all.layers.enableAll()
        const rm = standIn(32)
        const requests = () => rm._renderer.shadowMap.requests
        const render = (camera: any) => {
            ;(scene as any).renderCamera = camera
            refresh(rm, scene)
            drawShadows(rm)
        }
        // every caster on layer 0: both cameras draw the same casters, the maps are shared
        render(main)
        render(all)
        render(main)
        expect(requests()).toBe(1)
        // a caster only the second camera sees: each camera's maps have different shadows
        caster(5)
        rm._shadowBudgetDirty = true // as the viewer on sceneUpdate
        rm.resetShadows()
        render(main)
        expect(requests()).toBe(2)
        render(all)
        expect(requests()).toBe(3)
        render(main)
        expect(requests()).toBe(4)
    })

    it('counts the map of every spot light, with shadows or not, and takes it off the budget first', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        const scene = new tp.Object3D2()
        const spot = (name: string, intensity: number, castShadow: boolean) => {
            const l = new tp.SpotLight2(0xffffff, intensity)
            l.name = name
            l.castShadow = castShadow
            l.map = new tp.Texture() // a projected texture: three.js samples it whether the light casts shadows or not
            scene.add(l)
            return l
        }
        const spotA = spot('spotA', 1000, true), spotB = spot('spotB', 900, true)
        spot('spotNoShadow', 800, false)
        const points = [100, 200, 300, 400].map((intensity, i) => {
            const l = new tp.PointLight2(0xffffff, intensity)
            l.name = 'point' + i
            l.castShadow = true
            scene.add(l)
            return l
        })
        const rm = standIn(32, 6)
        refresh(rm, scene)
        // 6 light textures: the 3 spot maps, then 3 shadow maps for the brightest: spotA, spotB, point3
        expect(rm._shadowBudgetOn).toEqual([spotA, spotB, points[3]])
        expect(rm._shadowBudgetOff).toEqual([points[2], points[1], points[0]])
        expect(warn.mock.calls[0][0]).toContain('3 of them taken by spot light maps')
        warn.mockRestore()
    })

    it('fits on a GPU with 32 textures, and a number or Infinity overrides', () => {
        const {scene} = sceneWithLights(16)
        const rm = standIn(32)
        refresh(rm, scene)
        expect(rm._shadowBudgetOff).toHaveLength(0)
        const off = standIn(16, Infinity)
        refresh(off, scene)
        expect(off._shadowBudgetOff).toHaveLength(0)
        const two = standIn(32, 2)
        vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        refresh(two, scene)
        expect(two._shadowBudgetOff).toHaveLength(15)
        vi.restoreAllMocks()
    })
})

describe('RenderManager shaderError', () => {
    it('reports a program that failed, once, with tooManyTextures', () => {
        const rm = standIn(16)
        const failed = {name: 'poker', diagnostics: {runnable: false, programLog: 'FRAGMENT shader texture image units count exceeds MAX_TEXTURE_IMAGE_UNITS(16)', fragmentShader: {log: ''}, vertexShader: {log: ''}}}
        const fine = {name: 'ok', diagnostics: {runnable: true, programLog: ''}}
        rm._renderer.info.programs.push(fine, failed)
        const check = () => (tp.RenderManager.prototype as any)._checkShaderErrors.call(rm)
        check()
        expect(rm.dispatchEvent).toHaveBeenCalledOnce()
        expect(rm.dispatchEvent.mock.calls[0][0]).toMatchObject({type: 'shaderError', materialName: 'poker', tooManyTextures: true})
        rm._renderer.info.programs.push({name: 'x'})
        check()
        expect(rm.dispatchEvent).toHaveBeenCalledOnce()
        // a failing program that replaces another, with the same count
        rm._renderer.info.programs.splice(0, 1, {name: 'second', diagnostics: {runnable: false, programLog: 'link error'}})
        check()
        expect(rm.dispatchEvent).toHaveBeenCalledTimes(2)
        expect(rm.dispatchEvent.mock.calls[1][0]).toMatchObject({materialName: 'second', tooManyTextures: false})
    })

    it('toggles castShadow on threepipe lights without setDirty', () => {
        const l = new tp.PointLight2(0xffffff, 10)
        l.castShadow = true
        const dirty = vi.fn()
        l.addEventListener('objectUpdate', dirty)
        expect('_oc_castShadow' in l).toBe(true)
        ;(l as any)._oc_castShadow = false
        expect(l.castShadow).toBe(false)
        ;(l as any)._oc_castShadow = true
        expect(dirty).not.toHaveBeenCalled()
        l.castShadow = false // the public setter still notifies
        expect(dirty).toHaveBeenCalled()
    })
})
