/**
 * GLTFDracoExporterBase.parseAsync: the processors (the encryption) run once, on the file that is returned; a failed
 * compression returns the uncompressed file with blob.compressionError and loads a new encoder for the next export.
 * gltf-transform's io and the Draco loader are stubs: this checks the exporter's flow, not Draco.
 */
import {beforeAll, describe, expect, it, vi} from 'vitest'

let GLTFDracoExporterBase: typeof import('../../plugins/gltf-transform/src/GLTFDracoExporterBase').GLTFDracoExporterBase
beforeAll(async() => {
    await import('threepipe') // the core module graph first (circular static-init)
    ;({GLTFDracoExporterBase} = await import('../../plugins/gltf-transform/src/GLTFDracoExporterBase'))
})

function setup(failCompression: boolean) {
    const io: any = {
        registerExtensions: () => io,
        registerDependencies: () => io,
        readBinary: async() => ({createExtension: () => ({setRequired: () => ({setEncoderOptions: () => undefined})})}),
        writeBinary: async() => {
            if (failCompression) throw new Error('Aborted()')
            return new Uint8Array(8) // the "compressed" file
        },
    }
    const loader: any = {preload: () => undefined, initEncoder: vi.fn(async() => ({})), initDecoder: async() => ({}), resetEncoder: vi.fn()}
    const exporter = new GLTFDracoExporterBase(io, undefined, loader)
    // the "uncompressed" file, as GLTFExporter2.parse gives it
    exporter.parse = ((_: any, onDone: any) => onDone(Object.assign(new ArrayBuffer(16), {__isGLTFOutput: true}))) as any
    const processed: number[] = []
    exporter.processors = [async(gltf: any) => { processed.push(gltf.byteLength); return gltf }] // stands for the encryption
    return {exporter, loader, processed}
}

describe('GLTFDracoExporterBase.parseAsync', () => {
    it('runs the processors once, on the compressed file', async() => {
        const {exporter, processed} = setup(false)
        const blob = await exporter.parseAsync({}, {compress: true, exportExt: 'glb'} as any) as any
        expect(blob.size).toBe(8)
        expect(processed).toEqual([8])
        expect(blob.compressionError).toBeUndefined()
    })

    it('returns the uncompressed file with compressionError when the compression fails, and loads a new encoder', async() => {
        const {exporter, loader, processed} = setup(true)
        const blob = await exporter.parseAsync({}, {compress: true, exportExt: 'glb'} as any) as any
        expect(blob.size).toBe(16)
        expect(blob.compressionError).toBe('Aborted()')
        expect(processed).toEqual([16])
        expect(loader.resetEncoder).toHaveBeenCalledTimes(1)
        await exporter.parseAsync({}, {compress: true, exportExt: 'glb'} as any)
        expect(loader.initEncoder).toHaveBeenCalledTimes(2) // the libs are loaded again
    })
})
