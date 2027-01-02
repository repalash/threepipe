import {describe, expect, test, vi} from 'vitest'
import {BoxGeometry, Euler, Mesh, MeshStandardMaterial, Object3D, PerspectiveCamera2, Quaternion, Vector3} from 'threepipe'
import {AgentSocketPlugin, agentScope, cameraState, findObject, sceneOutline} from '../src'
import {setCamera} from '../src/threepipeHelpers'

function scene() {
    const root = new Object3D()
    const group = new Object3D()
    group.name = 'Group'
    const box = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial())
    box.name = 'Box'
    box.material.name = 'Red'
    const hidden = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial())
    hidden.visible = false
    group.add(box, hidden)
    root.add(group)
    return {root, group, box, hidden}
}

describe('threepipe helpers', () => {
    test('sceneOutline: one line per object, indented, with ids and materials', () => {
        const {root, box, hidden} = scene()
        const lines = sceneOutline(root as any).split('\n')
        expect(lines[0]).toMatch(/^"Group" \(Object3D\) · [0-9a-f]{8}$/)
        expect(lines[1]).toBe(`  "Box" (Mesh) · ${box.uuid.slice(0, 8)} · MeshStandardMaterial "Red"`)
        expect(lines[2]).toBe(`  (no name) (Mesh) · ${hidden.uuid.slice(0, 8)} · MeshStandardMaterial (hidden)`)
        // depth 1: the group's children are counted, not listed
        expect(sceneOutline(root as any, 1)).toMatch(/^"Group" \(Object3D\) · [0-9a-f]{8} · 2 children$/)
        expect(sceneOutline(new Object3D() as any)).toBe('(empty)')
        expect(sceneOutline(root as any, 3, 1).split('\n').at(-1)).toMatch(/more/)
    })

    test('findObject: by name, uuid or its first 8 characters', () => {
        const {root, box} = scene()
        expect(findObject(root as any, 'Box')).toBe(box)
        expect(findObject(root as any, box.uuid)).toBe(box)
        expect(findObject(root as any, box.uuid.slice(0, 8))).toBe(box)
        expect(findObject(root as any, box.uuid.slice(0, 4))).toBeUndefined() // too short to be an id
        expect(findObject(root as any, 'Nope')).toBeUndefined()
    })

    test('setCamera: one undo step that brings back the rotation too (controls that do not face the target)', async() => {
        const camera = new PerspectiveCamera2()
        camera.userData.autoLookAtTarget = false // as with first-person or pointer-lock controls: setDirty does not turn it
        camera.position.set(0, 0, 5)
        camera.target = new Vector3(0, 0, 0)
        camera.quaternion.setFromEuler(new Euler(0.3, 0.6, 0))
        const q0 = camera.quaternion.clone()
        let step: {undo: () => void, redo: () => void} | undefined
        const viewer = {scene: {mainCamera: camera}, fitToView: async() => camera.quaternion.set(0, 0, 0, 1), getPlugin: () => ({undoManager: {record: (s: any) => { step = s }}})}
        await setCamera(viewer as any, {fit: true, position: [1, 2, 3]})
        expect(camera.position.toArray()).toEqual([1, 2, 3])
        const q1 = camera.quaternion.clone()
        expect(q1.angleTo(q0)).toBeGreaterThan(0.1)
        step!.undo()
        expect(camera.position.toArray()).toEqual([0, 0, 5])
        expect(camera.quaternion.angleTo(q0)).toBeLessThan(1e-6)
        step!.redo()
        expect(camera.quaternion.angleTo(q1)).toBeLessThan(1e-6)
        expect(new Quaternion().copy(camera.quaternion).angleTo(q1)).toBeLessThan(1e-6)
    })

    test('setCamera: fits the scene with the fov that was asked for, not the one before', async() => {
        const camera = new PerspectiveCamera2()
        camera.target = new Vector3(0, 0, 0)
        ;(camera as any).fov = 50
        let fitted: number | undefined
        await setCamera({scene: {mainCamera: camera}, fitToView: async() => { fitted = (camera as any).fov }, getPlugin: () => undefined} as any, {fit: true, fov: 20})
        expect(fitted).toBe(20)
    })

    test('the selection\'s settings reach the agent also when the editor shows them somewhere else', () => {
        const plugin = new AgentSocketPlugin()
        const exposure = {value: 1}, picker = {type: 'folder', label: 'Picker', children: [] as any[]}
        const material = {isMaterial: true, uiConfig: {type: 'folder', label: 'Red', children: [{type: 'number', label: 'Roughness', property: [exposure, 'value']}]}}
        const box = {isObject3D: true, uiConfig: {type: 'folder', label: 'Box', children: []}, material}
        const picking = {uiConfig: picker, selectionUi: false, selected: undefined as any, getSelectedObject: () => picking.selected, setSelectedObject: (o: any) => { picking.selected = o }}
        const viewer = {getPlugin: (p: any) => p === 'PickingPlugin' ? picking : undefined, plugins: {}, addEventListener: () => undefined, removeEventListener: () => undefined, scene: {}}
        plugin.onAdded(viewer as any)
        expect(plugin.agent.outline('selection', 3)).not.toMatch(/Roughness/)
        picking.selected = box
        expect(plugin.agent.outline('selection', 3)).toMatch(/Roughness/)
        // the picker shows them itself: not twice
        picking.selectionUi = true
        expect(plugin.agent.outline(undefined, 3)).not.toMatch(/Selection/)
    })

    test('the camera step of the plugin\'s agent is the agent\'s, in the undo step of the script that moved it', async() => {
        const plugin = new AgentSocketPlugin({codeMode: true})
        const camera = new PerspectiveCamera2()
        camera.position.set(0, 0, 5)
        camera.target = new Vector3(0, 0, 0)
        const light = {intensity: 1}
        plugin.agent.appendChild({type: 'number', label: 'Intensity', property: [light, 'intensity']})
        ;(plugin as any)._viewer = {scene: {mainCamera: camera}, getPlugin: () => undefined}
        await plugin.agent.run('await h.set(\'intensity\', 2); await h.camera({position: [1, 2, 3]})', 'look')
        expect(plugin.agent.history()).toBe('#0 script: look (2 changes) (by agent)')
        await plugin.agent.undo()
        expect([light.intensity, ...camera.position.toArray()]).toEqual([1, 0, 0, 5])
    })

    test('add and remove: objects a script made go in and out of the scene as undo steps', async() => {
        const plugin = new AgentSocketPlugin({codeMode: true})
        plugin.agent.scope = agentScope(undefined as any)
        const {root} = scene()
        const modelRoot = root
        ;(plugin as any)._viewer = {scene: {modelRoot, addObject: (o: any) => modelRoot.add(o), setDirty: () => undefined, mainCamera: new PerspectiveCamera2()}, getPlugin: () => undefined}
        const out = await plugin.agent.run('const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial()); m.name = \'Crate\'; h.add(m, \'Group\'); return h.scene()', 'crate')
        expect(String(out)).toMatch(/Crate/)
        const crate = modelRoot.getObjectByName('Crate')!
        expect(crate.parent?.name).toBe('Group')
        expect(plugin.agent.history()).toBe('#0 add "Crate" (by agent)')
        await plugin.agent.undo()
        expect(crate.parent).toBeNull()
        await plugin.agent.redo()
        expect(crate.parent?.name).toBe('Group')
        // remove, and undo puts it back at its place among its siblings
        const group = modelRoot.getObjectByName('Group')!
        const at = group.children.indexOf(modelRoot.getObjectByName('Box')!)
        await plugin.agent.call('remove', ['Box'])
        expect(modelRoot.getObjectByName('Box')).toBeUndefined()
        await plugin.agent.undo()
        expect(group.children.indexOf(modelRoot.getObjectByName('Box')!)).toBe(at)
        await expect(plugin.agent.call('add', [{}])).rejects.toThrow(/give an object made with THREE/)
        await expect(plugin.agent.call('remove', ['Nope'])).rejects.toThrow(/no object named/)
    })

    test('render: fails at once on a hidden page; leaves the selection box out, then puts it back', async() => {
        const plugin = new AgentSocketPlugin()
        const picking = {widgetEnabled: true}
        let during: boolean | undefined
        ;(plugin as any)._viewer = {
            getPlugin: (n: string) => n === 'PickingPlugin' ? picking : undefined,
            getScreenshotBlob: async() => { during = picking.widgetEnabled; return undefined },
            addEventListener: () => undefined, removeEventListener: () => undefined,
        }
        const g = globalThis as any, doc = g.document
        try {
            g.document = {visibilityState: 'hidden'}
            await expect(plugin.agent.call('render')).rejects.toThrow(/hidden/)
            g.document = {visibilityState: 'visible'}
            await expect(plugin.agent.call('render')).rejects.toThrow(/no image/)
            expect(during).toBe(false)
            expect(picking.widgetEnabled).toBe(true)
        } finally {
            g.document = doc
        }
    })

    test('render: waits while frames come (a slow progressive render), fails when they stop', async() => {
        vi.useFakeTimers()
        try {
            const listeners: (() => void)[] = []
            let resolveBlob: (b: Blob) => void = () => undefined
            const viewer = {
                getPlugin: () => undefined,
                getScreenshotBlob: () => new Promise<Blob>(r => { resolveBlob = r }),
                addEventListener: (_: string, f: () => void) => listeners.push(f),
                removeEventListener: () => undefined,
            }
            const plugin = new AgentSocketPlugin()
            ;(plugin as any)._viewer = viewer
            // frames for 15 s, then the image
            const slow = plugin.agent.call('render')
            for (let i = 0; i < 30; i++) { listeners.forEach(f => f()); await vi.advanceTimersByTimeAsync(500) }
            resolveBlob(new Blob(['x'], {type: 'image/jpeg'}))
            await expect(slow).resolves.toMatchObject({type: 'image', mimeType: 'image/jpeg'})
            // no frames: fails after 10 s
            const stalled = plugin.agent.call('render')
            const check = expect(stalled).rejects.toThrow(/no frame in 10 s/)
            await vi.advanceTimersByTimeAsync(11000)
            await check
        } finally {
            vi.useRealTimers()
        }
    })

    test('the script scope has the viewer and THREE, threepipe\'s module', () => {
        const viewer = {} as any
        const scope = agentScope(viewer) as any
        expect(scope.viewer).toBe(viewer)
        expect(scope.THREE.Mesh).toBe(Mesh)
        expect(typeof scope.THREE.PhysicalMaterial).toBe('function')
    })

    test('cameraState: plain, rounded values', () => {
        const camera = new PerspectiveCamera2()
        camera.position.set(1.234567, 2, 3)
        camera.target = new Vector3(0, 0.5, 0)
        const s = cameraState(camera as any)
        expect(s).toMatchObject({type: 'PerspectiveCamera', position: [1.2346, 2, 3], target: [0, 0.5, 0], fov: camera.fov, zoom: 1})
    })
})

describe('AgentSocketPlugin', () => {
    test('the agent has the threepipe helpers next to the settings helpers', () => {
        const plugin = new AgentSocketPlugin()
        const names = plugin.agent.helperDocs.map(d => d.name)
        for (const n of ['outline', 'find', 'get', 'set', 'render', 'scene', 'select', 'load', 'camera']) expect(names).toContain(n)
        expect(plugin.agent.codeMode).toBe(false)
        expect(plugin.agent.tools().map(t => t.name)).toEqual(['ui_call'])
    })

    test('codeMode gives one script tool; a helper without a viewer says so', async() => {
        const plugin = new AgentSocketPlugin({codeMode: true})
        expect(plugin.agent.tools().map(t => t.name)).toEqual(['ui_script'])
        const r = await plugin.agent.callTool('ui_script', {code: 'return h.scene()'})
        expect(r.isError).toBe(true)
        expect(r.content.at(-1)).toEqual({type: 'text', text: 'the viewer is not ready yet'})
    })
})

describe('AgentSocketPlugin', () => {
    test('saves the app 2 s after a change of the undo history, not after a pending count change', async() => {
        vi.useFakeTimers()
        try {
            const {JSUndoManager} = await import('ts-browser-helpers')
            const m = new JSUndoManager({limit: 10, debug: false, bindHotKeys: false})
            const p = new AgentSocketPlugin()
            const save = vi.fn(async() => true)
            p.app = {save} as any
            m.addChangeListener((p as any)._undoChanged)
            let finish!: () => void
            m.record({redo: () => undefined, undo: () => new Promise<void>(r => { finish = r })})
            save.mockClear()
            vi.advanceTimersByTime(2500)
            expect(save).toHaveBeenCalledTimes(1) // the record
            save.mockClear()
            m.undo() // 'pending' 1, then 'undo'
            finish()
            await vi.advanceTimersByTimeAsync(2500) // 'pending' 0
            expect(save).toHaveBeenCalledTimes(1) // the undo, not the two pending events
            save.mockClear()
            const e = {action: 'pending'}
            ;(p as any)._undoChanged(e)
            vi.advanceTimersByTime(2500)
            expect(save).not.toHaveBeenCalled()
        } finally {
            vi.useRealTimers()
        }
    })
})
