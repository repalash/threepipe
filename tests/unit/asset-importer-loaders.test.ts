/**
 * Unit tests for the loaders created and cached by AssetImporter (Node).
 */
import {beforeAll, describe, expect, it, vi} from 'vitest'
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

    it('uses the mime type of a file when its extension has no importer', () => {
        const importer = new tp.AssetImporter()
        importer.addImporter(new tp.Importer(LoaderA, ['abc'], ['model/abc'], true), new tp.Importer(LoaderB, ['xyz'], ['model/xyz'], true))
        const file = (name: string, mime?: string) => Object.assign(new Blob([]), {name, mime}) as any

        const noExtension = file('model', 'model/xyz')
        expect(importer.registerFile('blob:http://localhost/1234', noExtension)).toBeInstanceOf(LoaderB)
        expect(noExtension.mime).toBe('model/xyz')
        const noMime = file('model')
        expect(importer.registerFile('blob:http://localhost/5678', noMime)).toBeUndefined()
        expect(noMime.mime).toBeUndefined()

        // the extension of the file, or a given one, is first
        expect(importer.registerFile('b.abc', file('b.abc', 'model/xyz'))).toBeInstanceOf(LoaderA)
        expect(importer.registerFile('c', file('c', 'model/xyz'), 'abc')).toBeInstanceOf(LoaderA)
    })

    it('a json file whose parse fails rejects', async() => {
        class FailingLoader extends tp.SimpleJSONLoader {
            async parseAsync(): Promise<any> {
                throw new Error('test: parse failed')
            }
        }
        await expect(new FailingLoader().loadAsync('data:application/json,{}')).rejects.toThrow('test: parse failed')
        await expect(new tp.SimpleJSONLoader().loadAsync('data:application/json,{"a":1}')).resolves.toEqual({a: 1})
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

    // like GLTFLoader: the loading manager's item ends with the download, the result comes later (parse, decode)
    class SlowLoader extends Loader {
        static finish: (fail?: boolean) => void
        async loadAsync(url: string) {
            this.manager.itemStart(url)
            this.manager.itemStart('tex.png')
            this.manager.itemEnd(url)
            this.manager.itemEnd('tex.png')
            return new Promise<Texture>((resolve, reject) => {
                SlowLoader.finish = fail => fail ? reject(new Error('test: parse failed')) : resolve(new Texture())
            })
        }
    }
    const loadSlow = async() => {
        const importer = new tp.AssetImporter()
        importer.addImporter(new tp.Importer(SlowLoader, ['slow'], [], false))
        const events: string[] = []
        importer.addEventListener('importFile', e => events.push(`${e.path} ${e.state}`))
        const result = importer.importSingle<any>('https://example.com/a.slow')
        await vi.waitFor(() => expect(events).toContain('tex.png done'))
        return {events, result, last: () => events.filter(e => e.includes('a.slow')).pop()}
    }

    it('a downloaded file is processing until its loader is done, not done when the download ends', async() => {
        const {events, result, last} = await loadSlow()
        expect(last()).toBe('https://example.com/a.slow processing')
        expect(events).not.toContain('https://example.com/a.slow done')
        SlowLoader.finish()
        expect((await result).isTexture).toBe(true)
        expect(last()).toBe('https://example.com/a.slow done')
    })

    it('a file that fails after its download ends with an error, not done', async() => {
        const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
        const {events, result, last} = await loadSlow()
        SlowLoader.finish(true)
        expect(await result).toBeUndefined()
        expect(last()).toBe('https://example.com/a.slow error')
        expect(events).not.toContain('https://example.com/a.slow done')
        log.mockRestore()
    })

    it('the download progress is unknown when the size is, not 100%', async() => {
        const send = [{loaded: 5, total: 0, lengthComputable: false}, {loaded: 5, total: 10, lengthComputable: true}, {loaded: 12, total: 10, lengthComputable: true}]
        class ProgressLoader extends Loader {
            async loadAsync(_: string, onProgress?: (e: any) => void) {
                send.forEach(e => onProgress?.(e))
                return new Texture()
            }
        }
        const importer = new tp.AssetImporter()
        importer.addImporter(new tp.Importer(ProgressLoader, ['prog'], [], false))
        const progress: any[] = []
        importer.addEventListener('importFile', e => e.loadedBytes && progress.push(e.progress))
        await importer.importSingle('https://example.com/a.prog')
        expect(progress).toEqual([undefined, 0.5, 1])
    })

    it('imports a path again after a failed import, instead of returning the failure from the cache', async() => {
        // like a texture that was refused or missing and is there now (the 3D Viewer app's folder access)
        let calls = 0
        class FlakyLoader extends Loader {
            async loadAsync() {
                calls++
                if (calls === 1) throw new Error('responded with 403')
                return new Texture()
            }
        }
        const importer = new tp.AssetImporter()
        importer.addImporter(new tp.Importer(FlakyLoader, ['tex'], [], false))
        const url = 'https://example.com/a.tex'
        expect(await importer.importSingle(url)).toBeUndefined() // the importer reports the error and resolves undefined
        const second = await importer.importSingle<any>(url)
        expect(calls).toBe(2)
        expect(second?.isTexture).toBe(true)
        // a successful import is still cached
        expect(await importer.importSingle<any>(url)).toBe(second)
        expect(calls).toBe(2)
    })

    it('loads the files of a zip by their own names, not by the fileExtension of the zip', async() => {
        // a zip loader: the files of the zip are in the map it gives
        const files = new Map([['m/a.tex', new File([new Uint8Array(1)], 'm/a.tex')]])
        class FakeZipLoader extends Loader {
            async loadAsync() {
                return files
            }
        }
        class TexLoader extends Loader {
            async loadAsync() {
                return new Texture()
            }
        }
        const importer = new tp.AssetImporter()
        importer.addImporter(new tp.Importer(FakeZipLoader, ['fzip'], [], true))
        importer.addImporter(new tp.Importer(TexLoader, ['tex'], [], true))
        const res = await importer.import<any>('https://example.com/download?id=1', {fileExtension: 'fzip'})
        expect(res.length).toBe(1)
        expect(res[0]?.isTexture).toBe(true)
    })
})

describe('ZipLoader', () => {
    it('rejects data that is not a zip', async() => {
        const url = URL.createObjectURL(new Blob(['not a zip']))
        const loader = new tp.ZipLoader()
        await expect(loader.loadAsync(url)).rejects.toThrow(/zip/)
        URL.revokeObjectURL(url)
    })
})
