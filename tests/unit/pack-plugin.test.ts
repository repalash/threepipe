/**
 * PackPlugin (plugins/packs): what it loads and refuses, the size of the world, and the looks: a thing is dressed by the
 * roles of its materials, again after its settings change, and gets its own materials back.
 */
import {afterEach, beforeAll, beforeEach, describe, expect, test, vi} from 'vitest'
import {EventDispatcher} from 'three'

let tp: typeof import('threepipe')
let packs: typeof import('../../plugins/packs/src/index')
beforeAll(async() => {
    tp = await import('threepipe')
    packs = await import('../../plugins/packs/src/index')
}, 60_000)

const A = 'https://files.example.com/a/'
const base = {version: '1.0.0', license: 'MIT', authors: [{name: 'A'}]}
const FILES: Record<string, any> = {
    [A + 'wood/pack.json']: {...base, name: 'wood', type: 'kit', label: 'Wood', looks: {surfaces: ['M6']}, items: {
        log: {label: 'Log', generator: 'log.js', roles: ['bark', 'leaf'], size: 'medium', triangles: 100, far: {detail: 0.2}},
    }},
    [A + 'rock/pack.json']: {...base, name: 'rock', type: 'thing', label: 'Rock', items: {rock: {model: 'rock.glb', roles: ['stone'], size: 'medium', triangles: 100}}},
    [A + 'wood2/pack.json']: {...base, name: 'wood', version: '2.0.0', type: 'kit', label: 'Wood', items: {log: {generator: 'log.js', roles: ['bark'], size: 'medium', triangles: 100}}},
    [A + 'painted/pack.json']: {...base, name: 'painted', type: 'look', label: 'Painted', looks: {surfaces: ['M5']}, look: {materials: {bark: {color: '#ff0000', roughness: 0.5}}}},
    [A + 'wet/pack.json']: {...base, name: 'wet', type: 'look', label: 'Wet', look: {materials: {bark: {keep: true, color: '#808080', roughness: 0.1}}}},
    [A + 'game/game.json']: {scale: 25, look: '../painted/', packs: ['../wood/']},
}

/** A log as a generator makes it: a bark and a moss of its own, which every log shares */
let own: Record<'bark' | 'moss', any>
/** the transform a file or a generator gives its object */
let authored: ((o: any) => void) | undefined
/** What RuntimeGeneratorPlugin gives: an object that stays, and in it what the generator made, another one for each change */
const fill = (root: any) => {
    root.clear()
    const output = new tp.Object3D()
    output.userData.generatorOutput = true
    for (const m of Object.values(own)) output.add(new tp.Mesh(new tp.BoxGeometry(), m))
    authored?.(output)
    return root.add(output)
}

let viewer: any, generators: any, plugin: InstanceType<typeof packs.PackPlugin>, imported: any[]
beforeEach(() => {
    own = {bark: new tp.PhysicalMaterial({name: 'Bark', color: '#00ff00', map: new tp.Texture()}), moss: new tp.PhysicalMaterial({name: 'Moss', color: '#0000ff'})}
    own.bark.userData.role = 'bark'
    own.moss.userData.role = 'leaf'
    imported = []
    authored = undefined
    const cache = new Map<string, any>()
    generators = Object.assign(new EventDispatcher<any>(), {trustedUrls: [] as string[], isTrusted: (u: string) => generators.trustedUrls.some((t: string) => u.startsWith(t))})
    viewer = Object.assign(new EventDispatcher<any>(), {
        getPlugin: () => generators, scene: {addObject: vi.fn()}, renderManager: {resetShadows: vi.fn()}, setDirty: vi.fn(), console: {warn: vi.fn()},
        import: async(url: string, options: any) => {
            imported.push([url, options])
            const {forceImport, ...rest} = options, key = url + JSON.stringify(rest)
            if (forceImport || !cache.has(key)) {
                const o = /glb$/.test(url) ? new tp.Object3D().add(new tp.Mesh(new tp.BoxGeometry(), own.bark)) : fill(new tp.Object3D())
                if (/glb$/.test(url)) authored?.(o)
                cache.set(key, o)
            }
            return cache.get(key)
        },
    })
    vi.stubGlobal('fetch', async(url: string) => ({ok: url in FILES, status: 404, json: async() => structuredClone(FILES[url])}))
    plugin = new packs.PackPlugin()
    plugin.onAdded(viewer)
})
afterEach(() => vi.unstubAllGlobals())

const materials = (o: any) => o.children[0].children.map((c: any) => c.material)
const sizeOf = (o: any) => new tp.Box3().setFromObject(o).getSize(new tp.Vector3()).x
const colors = (o: any) => materials(o).map((m: any) => m.color.getHexString())

describe('packs', () => {
    test('code runs only from a folder that is trusted', async() => {
        await expect(plugin.add(A + 'wood/')).rejects.toThrow(/^trust: the pack wood has code, and https:.*wood\/ is not trusted/)
        expect(plugin.packs.size).toBe(0)
        await plugin.add(A + 'wood/', {trust: true})
        expect(generators.trustedUrls).toEqual([A + 'wood/'])
        expect(Object.keys(plugin.items)).toEqual(['wood/log'])
    })
    test('its folder is named with or without its end', async() => {
        for (const url of ['wood', 'wood/', 'wood/pack.json']) expect((await plugin.add(A + url, {trust: true})).url).toBe(A + 'wood/')
    })
    test('two packs of one name, a look as a pack, a pack as a look and a missing file are refused', async() => {
        await plugin.add(A + 'wood/', {trust: true})
        await expect(plugin.add(A + 'wood2/', {trust: true})).rejects.toThrow(/^name: there is a pack wood already/)
        await expect(plugin.add(A + 'painted/')).rejects.toThrow('type: painted is a look: use setLook')
        await expect(plugin.setLook(A + 'wood/')).rejects.toThrow('type: wood is a kit, not a look')
        await expect(plugin.add(A + 'none/')).rejects.toThrow('none/pack.json answered 404')
    })
    test('a thing is made by its name, with its settings, or far away', async() => {
        await plugin.add(A + 'wood/', {trust: true})
        const log = await plugin.make('wood/log', {params: {moss: 1}, seed: 4})
        await plugin.make('wood/log', {far: true, params: {moss: 1}, addToScene: false})
        expect(imported).toEqual([[A + 'wood/log.js', {forceImport: true, fileExtension: 'tpgen', params: {moss: 1}, seed: 4}], [A + 'wood/log.js', {forceImport: true, fileExtension: 'tpgen', params: {detail: 0.2, moss: 1}, seed: undefined}]])
        expect(log.name).toBe('Log')
        expect(log.userData.pack).toEqual({item: 'wood/log', version: '1.0.0'})
        expect(viewer.scene.addObject).toHaveBeenCalledTimes(1)
        await expect(plugin.make('wood/leg')).rejects.toThrow('wood/leg: there is no such item (wood/log)')
    })
    test('the size of the world is in the thing, not in its own scale, also after a change and for a model', async() => {
        plugin.scale = 25
        await plugin.add(A + 'wood/', {trust: true})
        await plugin.add(A + 'rock/')
        const log = await plugin.make('wood/log'), rock = await plugin.make('rock/rock')
        expect([log.scale.x, sizeOf(log)]).toEqual([1, 25])
        expect([rock.scale.x, sizeOf(rock)]).toEqual([1, 25])
        // a game that takes a model apart leaves out the transform of its root: the size has to stay
        let mesh: any
        log.traverse((c: any) => { if (c.isMesh) mesh = c })
        const local = new tp.Matrix4().copy(log.matrixWorld).invert().multiply(mesh.matrixWorld)
        expect(new tp.Vector3().setFromMatrixScale(local).x).toBe(25)
        generators.dispatchEvent({type: 'generate', object: fill(log)})
        expect(sizeOf(log)).toBe(25)
    })
    test('the same thing made twice is two things', async() => {
        await plugin.add(A + 'wood/', {trust: true})
        const [a, b] = [await plugin.make('wood/log'), await plugin.make('wood/log')]
        // (the importer gives the same object for the same path and options, unless it is told to import again)
        expect(a).not.toBe(b)
    })
    test('the size of the world goes with the place and the size something was made with', async() => {
        plugin.scale = 10
        await plugin.add(A + 'rock/')
        authored = o => { o.position.y = 0.5; o.scale.set(2, 1, 1) }
        const rock = await plugin.make('rock/rock'), box = new tp.Box3().setFromObject(rock)
        expect(box.min.toArray()).toEqual([-10, 0, -5])
        expect(box.max.toArray()).toEqual([10, 10, 5])
        await plugin.add(A + 'wood/', {trust: true})
        const log = await plugin.make('wood/log'), b = new tp.Box3().setFromObject(log)
        expect([b.min.y, b.max.x]).toEqual([0, 10])
        generators.dispatchEvent({type: 'generate', object: log})
        expect(new tp.Box3().setFromObject(log).max.x).toBe(10)
    })
    test('a game.json: its scale, its look and its packs, from where it is', async() => {
        await expect(plugin.load(A + 'game/game.json')).rejects.toThrow(/^trust: /)
        await plugin.load(A + 'game/game.json', {trust: true})
        const log = await plugin.make('wood/log')
        expect(sizeOf(log)).toBe(25)
        expect(colors(log)).toEqual(['ff0000', '0000ff'])
        // (made for scans, in a look without them: it works, and says so)
        expect(viewer.console.warn).toHaveBeenCalledWith('PackPlugin: wood was made for the surfaces M6, and the look painted is M5')
    })
})

describe('looks', () => {
    beforeEach(async() => plugin.add(A + 'wood/', {trust: true}))

    test('dress what is there, by its roles, and give it back', async() => {
        const log = await plugin.make('wood/log'), before = materials(log)
        expect(before).toEqual([own.bark, own.moss])
        await plugin.setLook(A + 'painted/')
        const [bark, moss] = materials(log)
        expect([bark.color.getHexString(), bark.roughness, bark.map ?? null]).toEqual(['ff0000', 0.5, null])
        // its name and role stay, and a role the look does not know keeps its own material
        expect([bark.name, bark.userData.role]).toEqual(['Bark', 'bark'])
        expect(moss).toBe(own.moss)
        expect(own.bark.color.getHexString()).toBe('00ff00')
        await plugin.setLook()
        expect(materials(log)).toEqual(before)
    })
    test('one after the other, each from the thing\'s own materials', async() => {
        const log = await plugin.make('wood/log')
        await plugin.setLook(A + 'painted/')
        await plugin.setLook(A + 'wet/')
        const [bark] = materials(log)
        // its own texture and its own green, darkened: nothing is left of the red
        expect(bark.map).toBe(own.bark.map)
        expect(bark.roughness).toBe(0.1)
        expect([bark.color.r, bark.color.b]).toEqual([0, 0])
        expect(bark.color.g).toBeLessThan(0.5)
        await plugin.setLook()
        expect(materials(log)[0]).toBe(own.bark)
    })
    test('two materials that a look makes alike are two again without it', async() => {
        // (the same role, name and sides: only their colours differ)
        const a = own.bark, b = new tp.PhysicalMaterial({name: 'Bark', color: '#0000ff'})
        b.userData.role = 'bark'
        const one = new tp.Mesh(new tp.BoxGeometry(), a), two = new tp.Mesh(new tp.BoxGeometry(), b), list = new tp.Mesh(new tp.BoxGeometry(), [b, a])
        const root = new tp.Object3D().add(one, two, list) as any
        await plugin.setLook(A + 'painted/')
        plugin.dress(root)
        expect(one.material).toBe(two.material)
        await plugin.setLook(A + 'wet/')
        plugin.dress(root)
        expect((two.material as any).color.b).toBeGreaterThan((two.material as any).color.g)
        await plugin.setLook()
        plugin.dress(root)
        expect([one.material, two.material]).toEqual([a, b])
        expect(list.material).toEqual([b, a])
    })
    test('a material the app gives a dressed mesh is its own from then on', async() => {
        const log = await plugin.make('wood/log'), mesh = log.children[0].children[0] as any
        await plugin.setLook(A + 'painted/')
        const mine = new tp.PhysicalMaterial({color: '#123456'})
        mesh.material = mine
        await plugin.setLook()
        expect(mesh.material).toBe(mine)
    })
    test('of two looks asked for at once, the last one stays', async() => {
        const real = globalThis.fetch as any
        // the first answer comes last
        vi.stubGlobal('fetch', async(url: string) => { if (url.includes('painted')) await new Promise(done => setTimeout(done, 30)); return real(url) })
        await Promise.all([plugin.setLook(A + 'painted/'), plugin.setLook(A + 'wet/')])
        expect(plugin.look!.manifest.name).toBe('wet')
        await Promise.all([plugin.setLook(A + 'painted/'), plugin.setLook()])
        expect(plugin.look).toBeUndefined()
    })
    test('leaves cut out of a picture keep it in a plain look', async() => {
        const map = new tp.Texture(), card = new tp.PhysicalMaterial({color: '#ffffff', map, alphaTest: 0.5})
        card.userData.role = 'bark'
        const mesh = new tp.Mesh(new tp.BoxGeometry(), card)
        await plugin.setLook(A + 'painted/')
        plugin.dress(mesh as any)
        const worn = mesh.material as any
        expect([worn === card, worn.map, worn.alphaTest, worn.color.getHexString(), worn.roughness]).toEqual([false, map, 0.5, 'ff0000', 0.5])
        expect(card.color.getHexString()).toBe('ffffff')
    })
    test('things of one look share its material', async() => {
        await plugin.setLook(A + 'painted/')
        const [a, b] = [await plugin.make('wood/log'), await plugin.make('wood/log')]
        expect(materials(a)[0]).toBe(materials(b)[0])
    })
    test('a thing built again after a change of its settings is dressed again; one that was removed is not', async() => {
        await plugin.setLook(A + 'painted/')
        const log = await plugin.make('wood/log')
        generators.dispatchEvent({type: 'generate', object: fill(log)})
        expect(colors(log)).toEqual(['ff0000', '0000ff'])
        log.dispatchEvent({type: 'dispose'} as any)
        generators.dispatchEvent({type: 'generate', object: fill(log)})
        expect(colors(log)).toEqual(['00ff00', '0000ff'])
    })
    test('a game adds its own shading to each material of a look, once', async() => {
        const seen: any[] = []
        plugin.addEventListener('dressMaterial', ({material, role}) => seen.push([material, role]))
        const log = await plugin.make('wood/log')
        expect(seen).toEqual([])
        await plugin.setLook(A + 'painted/')
        await plugin.make('wood/log')
        expect(seen).toEqual([[materials(log)[0], 'bark']])
        expect(seen[0][0]).not.toBe(own.bark)
    })
    test('any object with roles can be dressed', async() => {
        await plugin.setLook(A + 'painted/')
        const two = new tp.Mesh(new tp.BoxGeometry(), [own.bark, own.moss]), root = new tp.Object3D().add(two)
        plugin.dress(root as any)
        expect((two.material as any).map((m: any) => m.color.getHexString())).toEqual(['ff0000', '0000ff'])
    })
})
