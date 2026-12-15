import {describe, expect, test} from 'vitest'
import {BoxGeometry, Euler, Mesh, MeshStandardMaterial, Object3D, PerspectiveCamera2, Quaternion, Vector3} from 'threepipe'
import {AgentSocketPlugin, cameraState, findObject, sceneOutline} from '../src'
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

    test('the camera step of the plugin\'s agent is the agent\'s, in the undo step of the script that moved it', async() => {
        const plugin = new AgentSocketPlugin({codeMode: true})
        const camera = new PerspectiveCamera2()
        camera.position.set(0, 0, 5)
        camera.target = new Vector3(0, 0, 0)
        const light = {intensity: 1}
        plugin.agent.appendChild({type: 'number', label: 'Intensity', property: [light, 'intensity']})
        ;(plugin as any)._viewer = {scene: {mainCamera: camera}, getPlugin: () => undefined}
        await plugin.agent.run(`await h.set('intensity', 2); await h.camera({position: [1, 2, 3]})`, 'look')
        expect(plugin.agent.history()).toBe('#0 script: look (2 changes) (by agent)')
        await plugin.agent.undo()
        expect([light.intensity, ...camera.position.toArray()]).toEqual([1, 0, 0, 5])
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
