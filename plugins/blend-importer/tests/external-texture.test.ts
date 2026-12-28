/**
 * How the plugin takes an external image from the AssetImporter (`importExternalTexture`):
 * - a DataTexture (an EXR, a TIFF from the volume plugin's TIFFLoadPlugin) is used as imported, its rows bottom up with
 *   flipY false, which samples like an image texture. 0.4.0 set flipY on such textures, which drew them upside down
 *   (an EXR on a plane, against the same image as a PNG and against Blender; checked in Chromium).
 * - a TIFF goes to the importer registered for it (TIFFLoadPlugin) when there is one, else to the plugin's own decoder
 *   for that import only: the plugin registers no TIFF importer, which would take `.tif` from TIFFLoadPlugin.
 */
import {describe, expect, it} from 'vitest'
import * as THREE from 'threepipe'
import {BlendLoadPlugin, importExternalTexture} from '../src/BlendLoadPlugin'

function fakeImporter(exts: string[], make: () => any) {
    const calls: {url: string, options: any}[] = []
    return {
        calls,
        importers: [{ext: exts}],
        importSingle: async(url: string, options?: any) => {
            calls.push({url, options})
            return make()
        },
    } as any
}
const issues = () => ({missing: [], unsupported: [], packedUnsupported: [], failed: []})

describe('importExternalTexture', () => {
    it('uses a DataTexture as imported: rows bottom up, flipY false (EXR, TIFFLoadPlugin)', async() => {
        const exr = new THREE.DataTexture(new Float32Array(4), 1, 1, THREE.RGBAFormat, THREE.FloatType)
        const importer = fakeImporter(['exr'], () => exr)
        const tex = await importExternalTexture({url: 'tex/sky.exr', path: 'tex/sky.exr', label: 'tex/sky.exr'}, importer, issues() as any)
        expect(tex).toBe(exr)
        expect(tex!.flipY).toBe(false)
    })

    it('reads a TIFF with the registered importer when there is one (TIFFLoadPlugin)', async() => {
        const importer = fakeImporter(['tif', 'tiff'], () => new THREE.DataTexture(new Uint8Array(4), 1, 1))
        await importExternalTexture({url: 'a.tif', path: 'a.tif', label: 'a.tif'}, importer, issues() as any)
        expect(importer.calls[0].options?.fileHandler).toBeUndefined()
    })

    it('reads a TIFF with its own decoder, for that import only, when nothing registered reads TIFF', async() => {
        const importer = fakeImporter(['png'], () => new THREE.DataTexture(new Uint8Array(4), 1, 1))
        await importExternalTexture({url: 'a.tiff', path: 'a.tiff', label: 'a.tiff'}, importer, issues() as any)
        expect(importer.calls[0].options?.fileHandler).toBeDefined()
        expect(importer.calls[0].options?.fileExtension).toBe('tiff')
    })

    it('registers no TIFF importer with the AssetImporter', async() => {
        const viewer = {assetManager: {importer: {importers: [] as any[], addImporter(i: any) { this.importers.push(i) }, removeImporter() {}}}} as any
        const plugin = new BlendLoadPlugin()
        try {
            plugin.onAdded(viewer)
        } catch (e) {
            // the base class may want more of a viewer; what was registered is what counts
        }
        const exts = viewer.assetManager.importer.importers.flatMap((i: any) => typeof i.ext === 'function' ? i.ext() : i.ext)
        expect(exts).toContain('tga') // the registration ran
        expect(exts).not.toContain('tif')
        expect(exts).not.toContain('tiff')
    })
})
