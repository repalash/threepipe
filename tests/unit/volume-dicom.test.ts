import {describe, expect, test} from 'vitest'
import {readdirSync, readFileSync, statSync} from 'node:fs'
import {join} from 'node:path'
import {buildDicomSeries, isDicom, parseDicomImage, readDicomSeries} from '../../plugins/volume/src/loaders/dicom/dicom'
import {decodeDicomRle} from '../../plugins/volume/src/loaders/dicom/rle'

const dir = join(__dirname, 'fixtures/dicom')
const buffer = (p: string) => {
    const b = readFileSync(join(dir, p))
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer
}
const filesOf = (folder: string): string[] => readdirSync(join(dir, folder)).flatMap(f => statSync(join(dir, folder, f)).isDirectory() ? filesOf(join(folder, f)) : [join(folder, f)])
// what ITK reads from each series (SimpleITK's GDCM series reader), see fixtures/dicom/make.py
interface Expect {size: number[], spacing: number[], origin: number[], direction: number[][], min: number, max: number, v: number, idx: number, raw_max?: number}
const expected = JSON.parse(readFileSync(join(dir, 'expect.json'), 'utf8')) as Record<string, Expect>

async function load(paths: string[]) {
    const images = paths.map(p => parseDicomImage(buffer(p), p)!).filter(Boolean)
    const series = buildDicomSeries(images)
    return Promise.all(series.map(s => readDicomSeries(s)))
}

describe('DICOM', () => {
    for (const name of ['ct', 'ct_rle', 'ct_deflate', 'ct_signed12', 'enhanced.dcm']) {
        test(`${name}: size, spacing, values and the patient space as ITK`, async() => {
            const e = expected[name]
            const paths = name.endsWith('.dcm') ? [name] : filesOf(name)
            expect(isDicom(new Uint8Array(buffer(paths[0])))).toBe(true)
            const [d] = await load(paths)
            expect(d.size).toEqual(e.size)
            d.spacing.forEach((s, i) => expect(s).toBeCloseTo(e.spacing[i], 5))
            expect(d.valueRange[0]).toBeCloseTo(e.min, 4)
            expect(d.valueRange[1]).toBeCloseTo(e.max, 4)
            expect((d.data as any)[e.idx]).toBeCloseTo(e.v, 4)
            // ITK's direction and origin are LPS: RAS negates x and y
            const flip = [-1, -1, 1]
            const m = d.direction!.elements
            for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) expect(m[c * 3 + r]).toBeCloseTo(flip[r] * e.direction[r][c], 5)
            for (let r = 0; r < 3; r++) expect(d.origin![r]).toBeCloseTo(flip[r] * e.origin[r], 4)
        })
    }

    test('MONOCHROME1 is turned over its stored range, as ITK', async() => {
        const e = expected.mono1
        const [d] = await load(filesOf('mono1'))
        expect((d.data as any)[e.idx]).toBeCloseTo(e.v, 4)
        expect(d.valueRange).toEqual([e.min, e.max])
    })

    test('a folder with two series gives two volumes, the larger first', async() => {
        const vols = await load(filesOf('two'))
        expect(vols.map(v => v.size[2])).toEqual([4, 3])
        expect(vols[0].spacing[2]).toBeCloseTo(2)
    })

    test('RLE decoding (PackBits segments, most significant byte first)', () => {
        // 2 x 2 pixels of 16 bits: values 0x0102, 0x0102, 0x0304, 0x0005
        const header = new Uint8Array(64)
        const view = new DataView(header.buffer)
        view.setUint32(0, 2, true)
        const seg1 = new Uint8Array([(-1 & 0xff), 1, 1, 3, 0]) // repeat 1 twice, then literal 3 0
        const seg0 = new Uint8Array([3, 2, 2, 4, 5]) // literal 4 bytes
        view.setUint32(4, 64, true)
        view.setUint32(8, 64 + seg1.length, true)
        const frame = new Uint8Array([...header, ...seg1, ...seg0])
        const out = decodeDicomRle(frame, 2, 2, 2)
        expect(Array.from(new Uint16Array(out.buffer))).toEqual([0x0102, 0x0102, 0x0304, 0x0005])
    })
})
