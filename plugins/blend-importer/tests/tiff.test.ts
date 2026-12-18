/**
 * TIFF decoding (`loader/tiff.ts`, three.js's TIFFLoader with UTIF.js) on small files with known pixels, written by
 * Pillow (`fixtures-tiff/gen.py`): RGB and RGBA, uncompressed, LZW and Deflate, little- and big-endian.
 */
import {readFileSync} from 'node:fs'
import {dirname, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {describe, expect, it} from 'vitest'
import {decodeTIFF, isTIFF} from '../src/loader/tiff'
import {rgbaDecoderFor} from '../src/loader/rgbaDecoder'

const dir = resolve(dirname(fileURLToPath(import.meta.url)), 'fixtures-tiff')
const want = JSON.parse(readFileSync(resolve(dir, 'pixels.json'), 'utf8')) as {width: number, height: number, rgba: number[][]}
const bytes = (name: string) => new Uint8Array(readFileSync(resolve(dir, name)))

describe('decodeTIFF', () => {
    for (const [file, alpha] of [['rgb-raw.tif', false], ['rgb-lzw.tif', false], ['rgb-deflate.tif', false], ['rgb-be.tif', false], ['rgba-lzw.tif', true]] as const) {
        it(file, async() => {
            const b = bytes(file)
            expect(isTIFF(b)).toBe(true)
            const tiff = await decodeTIFF(b.slice().buffer)
            expect([tiff.width, tiff.height]).toEqual([want.width, want.height])
            const got = Array.from({length: want.width * want.height}, (_, i) => Array.from(tiff.data.slice(i * 4, i * 4 + 4)))
            expect(got).toEqual(want.rgba.map(p => alpha ? p : [p[0], p[1], p[2], 255]))
        })
    }

    it('tells a TIFF from other images', () => {
        expect(isTIFF(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d]))).toBe(false) // PNG
        expect(isTIFF(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00]))).toBe(false) // JPEG
    })

    it('rejects bytes that are not a TIFF image', async() => {
        await expect(decodeTIFF(new Uint8Array([0x49, 0x49, 0x2a, 0, 8, 0, 0, 0, 0, 0]).buffer)).rejects.toThrow()
    })
})

describe('rgbaDecoderFor (the plain three.js entry\'s TGA and TIFF decoding)', () => {
    it('rejects on bytes it cannot decode, instead of throwing before the promise (Codex)', async() => {
        for (const name of ['bad.tga', 'bad.tif']) {
            const decode = rgbaDecoderFor(name)!
            let result: Promise<unknown> | undefined
            expect(() => { result = decode(new Uint8Array([1, 2, 3]).buffer) }).not.toThrow()
            await expect(result).rejects.toBeDefined()
        }
    })

    it('decodes a TIFF and picks no decoder for other formats', async() => {
        const px = await rgbaDecoderFor('a/b.TIFF?x=1')!(bytes('rgb-lzw.tif').slice().buffer)
        expect([px.width, px.height]).toEqual([want.width, want.height])
        expect(rgbaDecoderFor('x.png')).toBeNull()
    })
})
