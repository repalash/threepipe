import {describe, expect, test} from 'vitest'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {metaImageDataFile, parseMetaImageHeader, readMetaImage} from '../../plugins/volume/src/loaders/metaImage'

const dir = join(__dirname, 'fixtures/metaimage')
const file = (name: string) => {
    const b = readFileSync(join(dir, name))
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer
}
// what ITK reads from each file, see fixtures/metaimage/make.py
const expected = JSON.parse(readFileSync(join(dir, 'expect.json'), 'utf8')) as Record<string, {shape: number[], frame: number, lps: number[][], origin: number[], min: number, max: number, v: number, idx: number}>

describe('MetaImage reader', () => {
    for (const [name, e] of Object.entries(expected)) {
        test(`${name}: size, values and the patient space as ITK`, () => {
            const buffer = file(name)
            const ext = metaImageDataFile(parseMetaImageHeader(buffer).header)
            const d = readMetaImage(buffer, ext ? file(ext) : undefined, {frame: e.frame})
            expect(d.size).toEqual(e.shape)
            expect(d.valueRange[0]).toBeCloseTo(e.min, 4)
            expect(d.valueRange[1]).toBeCloseTo(e.max, 4)
            expect((d.data as any)[e.idx]).toBeCloseTo(e.v, 4)
            // RAS = LPS with x and y negated
            const flip = [-1, -1, 1]
            const m = d.direction!.elements
            for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) expect(m[c * 3 + r] * d.spacing[c]).toBeCloseTo(flip[r] * e.lps[r][c], 6)
            for (let r = 0; r < 3; r++) expect(d.origin![r]).toBeCloseTo(flip[r] * e.origin[r], 6)
        })
    }

    test('compressed data after HeaderSize, also without CompressedDataSize (MetaIO reads to the end of the file)', () => {
        const header = new TextDecoder().decode(file('prefixed.mhd')).replace(/CompressedDataSize = \d+\n/, '')
        const d = readMetaImage(new TextEncoder().encode(header).buffer as ArrayBuffer, file('prefixed.zraw'))
        const e = expected['prefixed.mhd']
        expect((d.data as any)[e.idx]).toBe(e.v)
        expect(d.valueRange).toEqual([e.min, e.max])
    })

    test('no TransformMatrix or AnatomicalOrientation: no patient space; errors', () => {
        const enc = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer
        const head = 'ObjectType = Image\nNDims = 3\nDimSize = 2 1 1\nElementType = MET_UCHAR\nElementDataFile = LOCAL\n'
        const raw = new Uint8Array([...new Uint8Array(enc(head)), 7, 9])
        const d = readMetaImage(raw.buffer)
        expect(Array.from(d.data as Uint8Array)).toEqual([7, 9])
        expect(d.direction).toBeUndefined()
        expect(() => readMetaImage(enc(head.replace('LOCAL', 'x.raw')))).toThrow(/x\.raw/)
        expect(() => readMetaImage(enc(head.replace('MET_UCHAR', 'MET_STRING')))).toThrow(/ElementType/)
        expect(() => readMetaImage(enc(head))).toThrow(/ends before/)
    })
})
