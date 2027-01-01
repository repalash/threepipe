/**
 * Packs (plugins/packs, packs/): what a pack.json may say, and the checks: the packs of the repository pass, and a pack
 * broken on purpose fails each one.
 */
import {beforeAll, describe, expect, test} from 'vitest'
import {readdirSync, readFileSync, existsSync} from 'node:fs'
import {join} from 'node:path'

let tp: typeof import('threepipe')
let packs: typeof import('../../plugins/packs/src/index')
beforeAll(async() => {
    tp = await import('threepipe')
    packs = await import('../../plugins/packs/src/index')
}, 60_000)

const folder = join(import.meta.dirname, '../../packs'), sources = import.meta.glob('../../packs/*/*.ts')
const NAMES = readdirSync(folder).filter(n => existsSync(join(folder, n, 'pack.json')) && n !== 'dist')
const read = (name: string) => readFileSync(join(folder, name, 'pack.json'), 'utf8')
const moduleOf = (name: string) => async(file: string) => await sources[`../../packs/${name}/${file.replace(/\.js$/, '.ts')}`]() as any

describe('the packs of the repository', () => {
    test.each(NAMES)('%s: its pack.json is good, and it passes the checks at both ends of each setting', async name => {
        const pack = packs.parsePack(read(name))
        expect(pack.name).toBe(name)
        expect(await packs.checkPack(pack, {module: moduleOf(name)})).toEqual([])
    }, 60_000)
})

const good = () => ({
    name: 'crate', version: '1.0.0', type: 'kit', label: 'Crate', license: 'MIT', authors: [{name: 'A'}],
    items: {crate: {generator: 'crate.js', roles: ['wood'], size: 'small', triangles: 100}},
}) as any

describe('pack.json', () => {
    const err = (change: (p: any) => void) => {
        const p = good()
        change(p)
        try {
            packs.parsePack(JSON.stringify(p))
        } catch (e) { return (e as Error).message }
        return ''
    }
    test('a good one is read', () => {
        expect(packs.parsePack(good()).items!.crate.triangles).toBe(100)
        expect(packs.parsePack({...good(), type: 'look', items: undefined, look: {materials: {wood: {color: '#aa8855'}, bark: {keep: true}}}}).look!.materials.bark).toEqual({keep: true})
    })
    test('an error names the field', () => {
        expect(err(p => { p.name = 'My Crate' })).toBe('name: "My Crate" is not a name of small letters, digits and dashes')
        expect(err(p => { p.version = '1' })).toMatch(/^version: "1" is not a version/)
        expect(err(p => { p.color = 1 })).toMatch(/^color: unknown key \(one of name, /)
        expect(err(p => { delete p.license })).toBe('license: is missing')
        expect(err(p => { p.authors = [] })).toMatch(/^authors: names nobody/)
        expect(err(p => { p.looks = {surfaces: ['realistic']} })).toMatch(/^looks.surfaces: .* codes like M6/)
        expect(err(p => { p.items = {} })).toBe('items: has none')
        expect(err(p => { p.items.crate.roles = ['timber'] })).toMatch(/^items.crate.roles: "timber" is not a role \(one of wall, /)
        expect(err(p => { p.items.crate.size = 'big' })).toMatch(/^items.crate.size: "big" is not a size/)
        expect(err(p => { p.items.crate.triangles = 0 })).toMatch(/^items.crate.triangles/)
        expect(err(p => { p.items.crate.model = 'a.glb' })).toBe('items.crate: has either a generator or a model')
        expect(err(p => { p.type = 'look' })).toBe('items: a look has no items')
        expect(err(p => { p.type = 'look'; delete p.items; p.look = {materials: {wood: {roughness: 1}}} })).toMatch(/^look.materials.wood.color: is missing/)
    })
    test('a file stays in the folder of the pack', () => {
        for (const file of ['../other/crate.js', 'https://example.com/crate.js', '/crate.js', 'crate.mjs?x', 'a/../../b.js']) {
            expect(err(p => { p.items.crate.generator = file }), file).toMatch(/^items.crate.generator: .* is not a file of the pack/)
        }
    })
})

describe('the checks: each finds what is broken', () => {
    /** a crate of 0.8 m on the ground, whose parts a test breaks */
    const crate = (o: {y?: number, scale?: number, role?: string, more?: (root: any, params: any) => void, params?: any, item?: any} = {}) => {
        const pack = packs.parsePack(good())
        Object.assign(pack.items!.crate, o.item)
        const generate = ({params}: any) => {
            const root = new tp.Object3D(), m = new tp.PhysicalMaterial({name: 'Planks'})
            if (o.role !== '') m.userData.role = o.role ?? 'wood'
            const box = new tp.Mesh(new tp.BoxGeometry(0.8, 0.8, 0.8), m)
            box.scale.setScalar(o.scale ?? 1)
            box.position.y = o.y ?? 0.4 * (o.scale ?? 1)
            root.add(box)
            o.more?.(root, params)
            return root
        }
        return packs.checkPack(pack, {module: async() => ({generator: {name: 'crate', params: o.params ?? {}}, generate})})
    }
    const found = async(o: Parameters<typeof crate>[0]) => [...new Set((await crate(o)).map(f => `${f.level} ${f.check}`))]

    test('nothing in a good one', async() => expect(await crate()).toEqual([]))
    test('it does not build', async() => {
        expect(await found({more: () => { throw new Error('no planks') }})).toEqual(['error builds'])
        expect(await found({more: root => root.clear()})).toEqual(['error builds'])
        expect(await found({more: root => root.children[0].geometry.attributes.position.setX(0, NaN)})).toContain('error builds')
    })
    test('it breaks at one end of a setting, and the finding says which', async() => {
        const params = {height: {type: 'number', default: 1, min: 0, max: 2}}
        const f = await crate({params, more: (_r, p) => { if (p.height === 0) throw new Error('division by zero') }})
        expect(f.map(x => x.at)).toEqual(['height 0, seed 1', 'height 0, seed 2'])
    })
    test('a setting has no limits', async() => expect(await found({params: {height: {type: 'number', default: 1}}})).toEqual(['error settings']))
    test('it is another one each time at one end of a setting, or far away', async() => {
        const params = {height: {type: 'number', default: 1, min: 0, max: 2}}
        let n = 0
        const at = async(height: number, item = {}) => (await crate({params, item, more: (r, p) => { if (p.height === height) r.children[0].rotation.y = n++ }})).filter(f => f.check === 'same').map(f => f.at)
        expect(await at(2)).toEqual(['height 2, seed 1', 'height 2, seed 2'])
        expect(await at(0.5, {far: {height: 0.5}})).toEqual(['height 0.5, seed 1', 'height 0.5, seed 2'])
    })
    test('it is another one each time', async() => {
        let n = 0
        expect(await found({more: root => { root.children[0].rotation.y = n++ }})).toEqual(['error same'])
    })
    test('it floats, or is in the ground', async() => {
        expect(await found({y: 1})).toEqual(['error place'])
        expect(await found({y: 0.1})).toEqual(['error place'])
        expect(await found({y: 0.1, item: {sinks: 0.5}})).toEqual([])
    })
    test('what it returns may have a place and a size of its own, and turned parts', async() => {
        const wood = () => { const m = new tp.PhysicalMaterial(); m.userData.role = 'wood'; return m }
        const check = async(make: () => any, item = {}) => {
            const pack = packs.parsePack(good())
            Object.assign(pack.items!.crate, {triangles: 2000}, item)
            return (await packs.checkPack(pack, {module: async() => ({generator: {name: 'crate', params: {}}, generate: make})})).map(f => `${f.level} ${f.check}`)
        }
        const box = (change: (m: any) => void) => () => { const m = new tp.Mesh(new tp.BoxGeometry(0.8, 0.8, 0.8), wood()); change(m); return m }
        expect(await check(box(m => { m.position.y = 0.4 }))).toEqual([])
        expect([...new Set(await check(box(m => { m.scale.setScalar(10); m.position.y = 4 })))]).toEqual(['error size'])
        // a ball turned by 45 degrees stands where it stood: the corners of its box are not it
        const ball = () => { const m = new tp.Mesh(new tp.SphereGeometry(0.4, 32, 16), wood()); m.rotation.z = Math.PI / 4; m.position.y = 0.4; return new tp.Object3D().add(m) }
        expect(await check(ball)).toEqual([])
    })
    test('a shape moved by morph targets and by bones is measured where it is drawn', async() => {
        const {measureObject} = packs, cube = () => new tp.BoxGeometry(0.8, 0.8, 0.8)
        const up = cube().attributes.position.clone()
        for (let i = 0; i < up.count; i++) up.setXYZ(i, 0, 0.4, 0)
        const g = cube()
        g.morphAttributes.position = [up]
        g.morphTargetsRelative = true
        const morph = new tp.Mesh(g, new tp.PhysicalMaterial())
        morph.morphTargetInfluences = [1]
        expect(measureObject(morph).box.min.y).toBeCloseTo(0)
        const s = cube(), n = s.attributes.position.count, bone = new tp.Bone()
        s.setAttribute('skinIndex', new tp.Uint16BufferAttribute(new Array(n * 4).fill(0), 4))
        s.setAttribute('skinWeight', new tp.Float32BufferAttribute(Array.from({length: n * 4}, (_, i) => i % 4 ? 0 : 1), 4))
        const skinned = new tp.SkinnedMesh(s, new tp.PhysicalMaterial())
        skinned.add(bone)
        skinned.bind(new tp.Skeleton([bone]))
        bone.position.y = 0.4
        expect(measureObject(skinned).box.min.y).toBeCloseTo(0)
        // moved since it was last drawn, and with its bones beside it: the move counts once
        bone.position.y = 0
        skinned.position.y = 0.4
        expect(measureObject(skinned).box.min.y).toBeCloseTo(0)
        const root = new tp.Object3D().add(skinned, bone)
        bone.position.y = 0.4
        skinned.position.y = 3
        expect(measureObject(root).box.min.y).toBeCloseTo(0)
    })
    test('the same materials on other parts of it', () => {
        const a = new tp.PhysicalMaterial({name: 'a'}), b = new tp.PhysicalMaterial({name: 'b'})
        const print = (list: any[]) => packs.measureObject(new tp.Mesh(new tp.BoxGeometry(), list)).fingerprint
        expect(print([a, b, a, a, a, a])).toBe(print([a, b, a, a, a, a]))
        expect(print([a, b, a, a, a, a])).not.toBe(print([a, b, b, a, a, a]))
    })
    test('the same numbers read in another way', () => {
        const mesh = (change: (g: any, m: any) => void) => {
            const g = new tp.BoxGeometry(), m = new tp.PhysicalMaterial()
            g.setAttribute('color', new tp.Uint8BufferAttribute(new Uint8Array(24 * 4).fill(128), 4, true))
            change(g, m)
            return packs.measureObject(new tp.Mesh(g, m)).fingerprint
        }
        const same = mesh(() => { /* as it is */ })
        expect(mesh(() => { /* another one of it */ })).toBe(same)
        expect(mesh(g => { g.attributes.color.normalized = false })).not.toBe(same)
        expect(mesh(g => { g.setAttribute('color', new tp.Uint8BufferAttribute(new Uint8Array(24 * 4).fill(128), 2, true)) })).not.toBe(same)
        expect(mesh((_g, m) => { m.defines = {...m.defines, WET: 1} })).not.toBe(same)
        const data = new tp.InterleavedBuffer(new Float32Array(24 * 4), 4)
        const at = (offset: number) => mesh(g => { g.setAttribute('uv', new tp.InterleavedBufferAttribute(data, 2, offset)) })
        expect(at(0)).toBe(at(0))
        expect(at(0)).not.toBe(at(2))
    })
    test('another pose, morph target or instance colour each time', async() => {
        const color = new tp.Color()
        const many = (n: number) => { const m = new tp.InstancedMesh(new tp.BoxGeometry(), new tp.PhysicalMaterial(), 1); m.setColorAt(0, color.setRGB(n, 0, 0)); return m }
        const morph = (n: number) => { const g = new tp.BoxGeometry(); g.morphAttributes.position = [new tp.Float32BufferAttribute(new Array(72).fill(n), 3)]; return new tp.Mesh(g, new tp.PhysicalMaterial()) }
        const print = (make: (n: number) => any, n: number) => packs.measureObject(make(n)).fingerprint
        for (const make of [many, morph]) {
            expect(print(make, 1)).toBe(print(make, 1))
            expect(print(make, 1)).not.toBe(print(make, 0.5))
        }
    })
    test('only what is drawn counts', async() => {
        expect(await found({more: root => root.children[0].geometry.setDrawRange(0, 0)})).toEqual(['error builds'])
        // a hidden material without a role, in the ground, on a part of the geometry
        expect(await found({more: root => {
            const mesh = root.children[0], hidden = new tp.PhysicalMaterial()
            hidden.visible = false
            mesh.geometry.clearGroups()
            mesh.geometry.addGroup(0, 30, 0)
            mesh.geometry.addGroup(30, 6, 1)
            mesh.material = [mesh.material, hidden]
        }, item: {triangles: 10}})).toEqual([])
    })
    test('another surface each time: a number, a vector, a texture', async() => {
        const changes: ((m: any, n: number) => void)[] = [
            (m, n) => { m.roughness = n / 10 },
            (m, n) => { m.emissive.setRGB(n / 10, 0, 0) },
            (m, n) => { m.transparent = n % 2 > 0 },
            (m, n) => { m.map = new tp.DataTexture(new Uint8Array([n, 0, 0, 255]), 1, 1) },
            (m, n) => { m.map = new tp.DataTexture(new Uint8Array(4), 1, 1); m.map.repeat.set(n, 1) },
        ]
        for (const change of changes) {
            let n = 0
            expect(await found({more: root => change(root.children[0].material, ++n)}), String(change)).toEqual(['error same'])
            expect(await found({more: root => change(root.children[0].material, 3)}), String(change)).toEqual([])
        }
    })
    test('each build gives back what it changed outside its object, also one that fails', async() => {
        const pack = packs.parsePack(good())
        let open = 0, most = 0, built = 0
        const generate = () => {
            most = Math.max(most, ++open)
            return {object: ++built === 2 ? undefined : new tp.Object3D(), dispose: () => { open-- }}
        }
        await packs.checkPack(pack, {module: async() => ({generator: {name: 'crate', params: {}}, generate})} as any)
        expect([built > 2, most, open]).toEqual([true, 1, 0])
    })
    test('other normals or texture coordinates each time', async() => {
        for (const name of ['normal', 'uv']) {
            let n = 0
            expect(await found({more: root => root.children[0].geometry.attributes[name].setX(0, ++n / 100)}), name).toEqual(['error same'])
        }
    })
    test('it is a hundred times too large', async() => expect(await found({scale: 100})).toEqual(['error size']))
    test('a part hangs in the air', async() => expect(await found({more: root => {
        const lid = root.children[0].clone()
        lid.position.set(0, 2, 0)
        root.add(lid)
    }, item: {size: 'medium'}})).toEqual(['warning loose']))
    test('a material has no role, an unknown one, or one the item does not name', async() => {
        for (const role of ['', 'timber', 'metal']) expect(await found({role}), role).toEqual(['error roles'])
    })
    test('it has too many triangles, instances counted', async() => expect(await found({more: root => {
        const nails = new tp.InstancedMesh(new tp.BoxGeometry(0.01, 0.01, 0.01), root.children[0].material, 20), m = new tp.Matrix4()
        for (let i = 0; i < 20; i++) nails.setMatrixAt(i, m.makeTranslation(0, 0.4, 0.4))
        root.add(nails)
    }})).toEqual(['error triangles']))
})
