import {describe, expect, it} from 'vitest'
import {NodeSession} from '../src/node/NodeSession'

describe('NodeSession', () => {
    it('runs commands on a real viewer with no WebGL', async() => {
        const s = new NodeSession()
        const r = await s.run({op: 'primitive', type: 'cube', name: 'box', size: 2})
        expect(r.ok).toBe(true)
        const i = await s.run({op: 'inspect', object: 'box', detail: true})
        expect(i.ok).toBe(true)
        expect((i.data as any).edgeVerts.length).toBe(12)
        const look = await s.run({op: 'look'})
        expect(look.ok).toBe(false)
        expect(look.error).toContain('cannot render')
        const glb = await s.exportGlb()
        expect(glb.byteLength).toBeGreaterThan(100)
        s.dispose()
    })

    it('writes car paint as a glTF clear coat (KHR_materials_clearcoat) and a preset without one as none', async() => {
        const s = new NodeSession()
        await s.run({op: 'primitive', type: 'cube', name: 'paint', size: 1})
        await s.run({op: 'primitive', type: 'cube', name: 'tyre', size: 1, position: [2, 0, 0]})
        expect((await s.run({op: 'material', object: 'paint', preset: 'car-paint', color: '#1d4f91'})).ok).toBe(true)
        expect((await s.run({op: 'material', object: 'tyre', preset: 'tyre'})).ok).toBe(true)
        const bytes = Buffer.from(await s.exportGlb())
        const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8'))
        expect(json.extensionsUsed).toContain('KHR_materials_clearcoat')
        const coated = json.materials.filter((m: any) => m.extensions?.KHR_materials_clearcoat)
        expect(coated.length).toBe(1)
        expect(coated[0].extensions.KHR_materials_clearcoat.clearcoatFactor).toBe(1)
        // out-of-range numbers are refused, not written
        const bad = await s.run({op: 'material', object: 'paint', roughness: 3})
        expect(bad.ok).toBe(false)
        expect(bad.error).toContain('"roughness" must be at most 1')
        s.dispose()
    })

    it('exports one glTF material per library material, and a re-import gets the same library and slots', async() => {
        const s = new NodeSession()
        for (let i = 0; i < 12; i++) await s.run({op: 'primitive', type: 'cube', name: `bolt${i}`, size: 0.1, position: [i * 0.2, 0, 0]})
        await s.run({op: 'material', object: 'bolt*', preset: 'chrome'})
        await s.run({op: 'primitive', type: 'cube', name: 'hub', size: 1, position: [0, 2, 0]})
        await s.run({op: 'primitive', type: 'cube', name: 'tyre', size: 1, position: [2, 2, 0]})
        await s.run({op: 'material', object: 'hub', preset: 'car-paint', color: '#1d4f91'})
        await s.run({op: 'material', object: 'tyre', preset: 'tyre'})
        expect((await s.run({op: 'join', object: ['hub', 'tyre']})).ok).toBe(true)
        const bytes = Buffer.from(await s.exportGlb())
        const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8'))
        expect(json.materials.map((m: any) => m.name).sort()).toEqual(['car-paint', 'chrome', 'tyre'])
        s.dispose()

        // a session that already has a different "chrome": the file's one is appended as chrome.001
        const t = new NodeSession()
        await t.run({op: 'primitive', type: 'cube', name: 'mine'})
        await t.run({op: 'material', object: 'mine', preset: 'chrome', roughness: 0.5})
        await t.run({op: 'material', name: 'chrome', color: '#ff0000'})
        // name the session's look "chrome" so the file's clashes with it
        await t.run({op: 'material', object: 'mine', name: 'chrome'})
        const r = await t.run({op: 'import', data: bytes.toString('base64'), format: 'glb'})
        expect(r.ok).toBe(true)
        const lib = ((await t.run({op: 'inspect'})).data as any).materials as {name: string, users: string[]}[]
        const byName = Object.fromEntries(lib.map(m => [m.name, m.users]))
        expect(byName.chrome).toEqual(['mine'])
        expect(byName['chrome.001'].length).toBe(12)
        expect(Object.keys(byName).sort()).toEqual(['car-paint', 'chrome', 'chrome.001', 'tyre'])
        const hub = (await t.run({op: 'inspect', object: 'hub'})).data as any
        expect(hub.materials).toEqual(['car-paint', 'tyre'])
        t.dispose()
    })
})
