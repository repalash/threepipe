import {describe, expect, onTestFinished, test, vi} from 'vitest'
import {LoadingManager, Material, Mesh} from 'three'
import {OBJLoader2} from 'threepipe'

// An OBJ file with one triangle that names its material library and uses one material from it
const obj = (lib: string) => `mtllib ${lib}\nusemtl Skin\nv 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n`
const dataUrl = (text: string) => 'data:text/plain;base64,' + Buffer.from(text).toString('base64')

/** A loading manager whose .mtl handler answers after a delay, with materials named after the library */
function managerWithMtl(delays: Record<string, number>) {
    const manager = new LoadingManager()
    const handler = {
        loadAsync: async(lib: string) => {
            await new Promise(r => setTimeout(r, delays[lib] ?? 0))
            return {create: (name: string) => Object.assign(new Material(), {name: lib + ':' + name})}
        },
    }
    manager.addHandler(/\.mtl$/, handler as any)
    return manager
}

const materialsOf = (group: any) => {
    const names: string[] = []
    group.traverse((o: Mesh) => o.isMesh && names.push(...[o.material].flat().map((m: Material) => m.name)))
    return names
}

describe('OBJLoader2', () => {
    test('files loading at the same time on one loader each get the materials of their own mtllib', async() => {
        // the first file arrives after the second one has loaded completely: the loader must still know where the
        // first file came from (its .mtl is next to it) and give it its own materials
        const files: Record<string, string> = {'http://a.test/m/first.obj': obj('first.mtl'), 'http://b.test/m/second.obj': obj('second.mtl')}
        vi.stubGlobal('fetch', async(input: any) => {
            const url = typeof input === 'string' ? input : input.url
            if (url.includes('first')) await new Promise(r => setTimeout(r, 40))
            return new Response(files[url])
        })
        onTestFinished(() => vi.unstubAllGlobals())
        const loader = new OBJLoader2(managerWithMtl({}))
        const [first, second] = await Promise.all([
            loader.loadAsync('http://a.test/m/first.obj'),
            loader.loadAsync('http://b.test/m/second.obj'),
        ])
        expect(materialsOf(first)).toEqual(['http://a.test/m/first.mtl:Skin'])
        expect(materialsOf(second)).toEqual(['http://b.test/m/second.mtl:Skin'])
    })

    test('a file without mtllib does not take the materials of a file loaded before', async() => {
        const loader = new OBJLoader2(managerWithMtl({}))
        await loader.loadAsync(dataUrl(obj('a.mtl')))
        const plain = await loader.loadAsync(dataUrl('v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n'))
        expect(materialsOf(plain).some(n => n.startsWith('a.mtl'))).toBe(false)
    })

    test('materials set with setMaterials are used for every file', async() => {
        const loader = new OBJLoader2(new LoadingManager())
        loader.setMaterials({create: (name: string) => Object.assign(new Material(), {name: 'set:' + name})})
        const result = await loader.parse('usemtl Skin\nv 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n')
        expect(materialsOf(result)).toEqual(['set:Skin'])
    })
})
