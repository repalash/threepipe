/**
 * Unit tests for the loaders created and cached by AssetImporter (Node).
 */
import {beforeAll, describe, expect, it} from 'vitest'
import {Loader, Texture} from 'three'

// Deferred import — threepipe core has circular static-init dependencies that only resolve once the graph is fully loaded.
let tp: typeof import('threepipe')
beforeAll(async() => {
    tp = await import('threepipe')
})

class LoaderA extends Loader {
    disposed = false
    dispose() {
        this.disposed = true
    }
}
class LoaderB extends LoaderA {}

describe('AssetImporter loaders', () => {
    it('uses the same loader for files of an importer', () => {
        const importer = new tp.AssetImporter()
        importer.addImporter(new tp.Importer(LoaderA, ['abc'], ['model/abc'], true))
        const loader = importer.registerFile('a.abc')
        expect(loader).toBeInstanceOf(LoaderA)
        expect(importer.registerFile('folder/b.ABC')).toBe(loader)
        expect(importer.registerFile('data:model/abc;base64,AAAA')).toBe(loader)
    })

    it('matches a two-part extension (nii.gz) by the file name', () => {
        const importer = new tp.AssetImporter()
        importer.addImporter(new tp.Importer(LoaderA, ['nii', 'nii.gz'], [], true))
        const loader = importer.registerFile('scan.nii')
        expect(loader).toBeInstanceOf(LoaderA)
        expect(importer.registerFile('folder/brain.NII.GZ?v=1')).toBe(loader)
        // only the last part is not enough, and the dot is a dot
        expect(importer.registerFile('archive.gz')).toBeUndefined()
        expect(importer.registerFile('scan.niixgz')).toBeUndefined()
    })

    it('a group read from an archive loaded from a url gets the archive as its rootPath', async() => {
        const seen: any[] = []
        class GroupLoader extends LoaderA {
            async loadGroupAsync(files: Map<string, Blob>) {
                return {files: [...files.keys()]}
            }
            transform(res: any, options: any) {
                seen.push(options.rootPath)
                return res
            }
        }
        const importer = new tp.AssetImporter()
        const group = new tp.Importer(GroupLoader, ['dcm'], [], true)
        group.group = async(files) => [{path: 'study', files: [...files.keys()]}]
        importer.addImporter(group)
        const file = (name: string) => Object.assign(new File([new Uint8Array(4)], name), {ext: 'dcm'})
        // the zip loader's map, with the url it was loaded from
        const zip = new Map<string, any>([['a.dcm', file('a.dcm')], ['b.dcm', file('b.dcm')]]) as any
        zip.__rootPath = 'https://example.com/study.zip'
        await importer.importFiles(zip, {})
        expect(seen).toEqual(['https://example.com/study.zip'])
        // a rootPath given wins; dropped files (no url) have none
        await importer.importFiles(zip, {rootPath: 'https://example.com/other.zip'} as any)
        await importer.importFiles(new Map([['c.dcm', file('c.dcm')]]), {})
        expect(seen.slice(1)).toEqual(['https://example.com/other.zip', undefined])
    })

    it('loads files claimed by an importer as one asset (IImporter.group), the rest one by one', async() => {
        const groupLoads: string[][] = []
        class SliceLoader extends LoaderA {
            async loadAsync(url: string) {
                return {single: url}
            }
            async loadGroupAsync(files: Map<string, Blob>) {
                const names = [...files.keys()]
                groupLoads.push(names)
                return {slices: names, bytes: (await Promise.all([...files.values()].map(f => f.arrayBuffer()))).map(b => b.byteLength)}
            }
        }
        class OtherLoader extends LoaderB {
            async loadAsync(url: string) {
                return {other: url}
            }
        }
        const importer = new tp.AssetImporter()
        const slices = new tp.Importer(SliceLoader, ['slice'], [], true)
        // claims the files without an extension and .slice files of the folder 'scan', as one group
        slices.group = async(files) => {
            const paths = [...files.keys()].filter(p => p.startsWith('scan/'))
            return paths.length ? [{path: 'scan', files: paths}] : []
        }
        importer.addImporter(slices, new tp.Importer(OtherLoader, ['xyz'], [], true))
        const file = (name: string, n: number) => Object.assign(new File([new Uint8Array(n)], name), {ext: name.includes('.') ? name.split('.').pop() : undefined})
        const files = new Map<string, any>([
            ['scan/IM0001', file('scan/IM0001', 3)], ['scan/IM0002', file('scan/IM0002', 4)], ['scan/a.slice', file('scan/a.slice', 5)],
            ['model.xyz', file('model.xyz', 1)],
        ])
        const states: string[] = []
        importer.addEventListener('importFile', (e: any) => e.path === 'scan' && states.push(e.state))
        const res = await importer.importFiles(files, {processRaw: false})
        // the group's load ends with done (it does not go through the loading manager)
        expect(states.at(-1)).toBe('done')
        expect(groupLoads).toEqual([['scan/IM0001', 'scan/IM0002', 'scan/a.slice']])
        expect(res.get('scan')).toEqual([{slices: ['scan/IM0001', 'scan/IM0002', 'scan/a.slice'], bytes: [3, 4, 5]}])
        expect(res.has('scan/a.slice')).toBe(false) // claimed: not loaded on its own
        expect(res.get('model.xyz')?.[0]).toMatchObject({other: expect.any(String)})
    })

    it('an extension allowlist applies to the files of groups too', async() => {
        const groups: string[][] = []
        const importer = new tp.AssetImporter()
        const slices = new tp.Importer(LoaderA, ['slice'], [], true)
        slices.group = async(files) => {
            groups.push([...files.keys()])
            return []
        }
        importer.addImporter(slices)
        ;(importer as any)._loadFile = async() => undefined
        const file = (name: string) => Object.assign(new File([''], name), {ext: name.includes('.') ? name.split('.').pop() : undefined})
        await importer.importFiles(new Map([['scan/a.slice', file('scan/a.slice')], ['scan/IM0001', file('scan/IM0001')], ['m.glb', file('m.glb')]]) as any, {allowedExtensions: ['glb']})
        expect(groups).toEqual([['m.glb']])
        await importer.importFiles(new Map([['scan/a.slice', file('scan/a.slice')]]) as any, {allowedExtensions: ['slice']})
        expect(groups[1]).toEqual(['scan/a.slice'])
        // browser File objects (no ext yet): the extension is found from the name first
        await importer.importFiles(new Map([['scan/b.slice', new File([''], 'b.slice')], ['m.glb', new File([''], 'm.glb')]]) as any, {allowedExtensions: ['slice']})
        expect(groups[2]).toEqual(['scan/b.slice'])
    })

    it('importFiles loads a two-part extension (nii.gz) dropped with other root files', async() => {
        const importer = new tp.AssetImporter()
        importer.addImporter(new tp.Importer(LoaderA, ['nii', 'nii.gz'], [], true))
        const loaded: string[] = []
        ;(importer as any)._loadFile = async(path: string) => {
            loaded.push(path)
            return undefined
        }
        const file = (name: string) => Object.assign(new File([''], name), {ext: name.split('.').pop()})
        await importer.importFiles(new Map([['a.nii', file('a.nii')], ['b.nii.gz', file('b.nii.gz')]]) as any)
        expect(loaded.sort()).toEqual(['a.nii', 'b.nii.gz'])
    })

    it('registerFile picks the loader by the mime of a file without an extension', () => {
        const importer = new tp.AssetImporter()
        importer.addImporter(new tp.Importer(LoaderA, ['abc'], ['application/x-abc'], true))
        const file = Object.assign(new File([''], 'scan'), {mime: 'application/x-abc'})
        expect(importer.registerFile('scan', file)).toBeInstanceOf(LoaderA)
        importer.unregisterFile('scan')
    })

    it('does not use the loader of a removed importer', () => {
        const importer = new tp.AssetImporter()
        const importerA = new tp.Importer(LoaderA, ['abc'], ['model/abc'], true)
        importer.addImporter(importerA)
        const loaderA = importer.registerFile('a.abc') as LoaderA

        // replace the importer for the extension
        importer.removeImporter(importerA)
        expect(loaderA.disposed).toBe(true)
        expect(importer.registerFile('b.abc')).toBeUndefined()

        const importerB = new tp.Importer(LoaderB, ['abc'], ['model/abc'], true)
        importer.addImporter(importerB)
        const loaderB = importer.registerFile('c.abc')
        expect(loaderB).toBeInstanceOf(LoaderB)
        expect(importer.registerFile('data:model/abc;base64,AAAA')).toBe(loaderB)

        // and back
        importer.removeImporter(importerB)
        importer.addImporter(importerA)
        const loaderA2 = importer.registerFile('d.abc') as LoaderA
        expect(loaderA2).toBeInstanceOf(LoaderA)
        expect(loaderA2).not.toBeInstanceOf(LoaderB)
        expect(loaderA2).not.toBe(loaderA)
        expect(loaderA2.disposed).toBe(false)
    })

    it('keeps the loaders of other importers when one is removed', () => {
        const importer = new tp.AssetImporter()
        const importerA = new tp.Importer(LoaderA, ['abc'], [], true)
        const importerB = new tp.Importer(LoaderB, ['xyz'], [], true)
        importer.addImporter(importerA, importerB)
        const loaderA = importer.registerFile('a.abc') as LoaderA
        const loaderB = importer.registerFile('a.xyz') as LoaderB

        importer.removeImporter(importerA)
        expect(loaderA.disposed).toBe(true)
        expect(loaderB.disposed).toBe(false)
        expect(importer.registerFile('b.xyz')).toBe(loaderB)
    })

    it('creates new loaders after clearLoaderCache', () => {
        const importer = new tp.AssetImporter()
        importer.addImporter(new tp.Importer(LoaderA, ['abc'], [], true))
        const loader = importer.registerFile('a.abc') as LoaderA

        importer.clearLoaderCache()
        expect(loader.disposed).toBe(true)
        const loader2 = importer.registerFile('b.abc') as LoaderA
        expect(loader2).toBeInstanceOf(LoaderA)
        expect(loader2).not.toBe(loader)
        expect(loader2.disposed).toBe(false)
    })

    it('uses the loader of a given extension for a path with another extension', () => {
        // like a url ending in .zip loaded with `fileExtension: 'acgzip'`, after a .zip was loaded
        const importer = new tp.AssetImporter()
        importer.addImporter(new tp.Importer(LoaderA, ['zip'], [], true), new tp.Importer(LoaderB, ['special'], [], true))
        const loaderB = importer.registerFile('https://example.com/a.zip', undefined, 'special')
        expect(loaderB).toBeInstanceOf(LoaderB)
        const loaderA = importer.registerFile('https://example.com/b.zip')
        expect(loaderA).toBeInstanceOf(LoaderA)
        expect(importer.registerFile('https://example.com/c.zip', undefined, 'special')).toBe(loaderB)
        expect(importer.registerFile('https://example.com/d.zip')).toBe(loaderA)
    })

    it('a given extension wins over a two-part extension of the path', () => {
        const importer = new tp.AssetImporter()
        importer.addImporter(new tp.Importer(LoaderA, ['nii', 'nii.gz'], [], true), new tp.Importer(LoaderB, ['special'], [], true))
        // cold cache: no loader of either yet
        expect(importer.registerFile('https://example.com/scan.nii.gz', undefined, 'special')).toBeInstanceOf(LoaderB)
        expect(importer.registerFile('https://example.com/other.nii.gz')).toBeInstanceOf(LoaderA)
    })

    it('a texture from a file has no rootPath of its file name, a texture from a url keeps its url', async() => {
        // like TextureLoader of the three.js fork: userData.rootPath is the path it loaded
        class TexLoader extends Loader {
            async loadAsync(url: string) {
                const t = new Texture()
                t.userData.rootPath = url
                return t
            }
        }
        const importer = new tp.AssetImporter()
        importer.addImporter(new tp.Importer(TexLoader, ['tex'], [], false))
        const fromFile = await importer.importFile<any>(new File([new Uint8Array(1)], 'a.tex'))
        expect(fromFile[0]?.isTexture).toBe(true)
        expect(fromFile[0].userData.rootPath).toBeUndefined()
        const fromZip = await importer.importFiles(new Map([['b.tex', new File([new Uint8Array(1)], 'b.tex')]]))
        expect(fromZip.get('b.tex')?.[0]?.userData.rootPath).toBeUndefined()
        const fromUrl = await importer.importSingle<any>('https://example.com/c.tex')
        expect(fromUrl.userData.rootPath).toBe('https://example.com/c.tex')
    })

    it('says done for a file loaded from the database, also without processRaw', async() => {
        class TexLoader extends Loader {
            async loadAsync() {
                return new Texture()
            }
        }
        const importer = new tp.AssetImporter()
        importer.addImporter(new tp.Importer(TexLoader, ['tex'], [], false))
        const states = new Map<string, string>()
        importer.addEventListener('importFile', e => states.set(e.path, e.state))
        await importer.importFiles(new Map([['a.tex', new File([new Uint8Array(1)], 'a.tex')]]), {processRaw: false})
        expect(states.get('a.tex')).toBe('done')
    })
})
