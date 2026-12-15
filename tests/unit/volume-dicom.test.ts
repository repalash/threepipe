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

describe('review fixes (#358)', () => {
    const frame = (z: number, x = 0, stackKey?: string, n = 0) => ({path: 'f' + z + '-' + n, index: 0, instanceNumber: z * 10 + n, position: [x, 0, z] as [number, number, number], stackKey, slope: 1, intercept: 0, read: async() => new Int16Array(1)})
    const image = (frames: any[]) => ({seriesUid: 's', rows: 1, columns: 1, orientation: [1, 0, 0, 0, 1, 0], pixelSpacing: [1, 1], frames} as any)

    test('repeated positions with unequal counts keep every frame', () => {
        const series = buildDicomSeries([image([frame(0, 0, undefined, 0), frame(0, 0, undefined, 1), frame(1, 0, undefined, 0), frame(1, 0, undefined, 1), frame(1, 0, undefined, 2), frame(2, 0, undefined, 0), frame(2, 0, undefined, 1)])])
        expect(series.map(s => s.frames.length)).toEqual([3, 3, 1])
        expect(series.reduce((a, s) => a + s.frames.length, 0)).toBe(7)
    })

    test('echoes are split by their number, a missing one leaves a gap', () => {
        const series = buildDicomSeries([image([frame(0, 0, '1/'), frame(0, 0, '2/', 1), frame(1, 0, '1/'), frame(2, 0, '1/'), frame(2, 0, '2/', 1)])])
        expect(series.map(s => s.frames.map(f => f.stackKey))).toEqual([['1/', '1/', '1/'], ['2/', '2/']])
        expect(series[0].irregular).toBe(false)
        expect(series[1].frames.map(f => f.position![2])).toEqual([0, 2])
    })

    test('a tilted stack keeps its positions: the spacing is along the stacking direction', () => {
        const [s] = buildDicomSeries([image([frame(0, 0), frame(1, 1), frame(2, 2)])])
        const k = s.axes![2]
        expect(k[0]).toBeCloseTo(Math.SQRT1_2, 6)
        expect(s.spacing[2]).toBeCloseTo(Math.SQRT2, 6)
        for (let i = 0; i < 3; i++) for (let a = 0; a < 3; a++) expect(s.origin![a] + k[a] * s.spacing[2] * i).toBeCloseTo(s.frames[i].position![a], 6)
    })
})

describe('review fixes (#358, fourth pass)', () => {
    test('enhanced frames over time split by TemporalPositionIndex (UL), whatever their order', async() => {
        const img = parseDicomImage(buffer('enhanced_time.dcm'), 'enhanced_time.dcm')!
        const series = buildDicomSeries([img])
        expect(series.length).toBe(2)
        for (const s of series) {
            const d = await readDicomSeries(s)
            const v = d.data as any
            const n = d.size[0] * d.size[1]
            // one time point per volume: 100 * t + position, positions 0, 1, 2 along z
            const t = Math.floor(v[0] / 100)
            expect([0, 1, 2].map(z => v[z * n])).toEqual([0, 1, 2].map(z => 100 * t + z))
        }
    })

    test('each volume of a file keeps its series index', async() => {
        const {DICOMLoadPlugin} = await import('../../plugins/volume/src/loaders/DICOMLoadPlugin')
        const Loader = (new DICOMLoadPlugin() as any)._importer.cls
        const loader = new Loader()
        const img = parseDicomImage(buffer('enhanced_time.dcm'), 'enhanced_time.dcm')!
        const all = await loader.transform({images: [img]}, {volumeDataOnly: true})
        expect(all.map((d: any) => d.fieldIndex)).toEqual([0, 1])
        expect((await loader.transform({images: [img]}, {volumeDataOnly: true, fieldIndex: 1})).fieldIndex).toBe(1)
    })
})

describe('review fixes (#358, sixth pass)', () => {
    test('a group of files loaded with a rootPath keeps it as the file of its volumes', async() => {
        const {DICOMLoadPlugin} = await import('../../plugins/volume/src/loaders/DICOMLoadPlugin')
        const Loader = (new DICOMLoadPlugin() as any)._importer.cls
        const loader = new Loader()
        const img = parseDicomImage(buffer('enhanced.dcm'), 'enhanced.dcm')!
        // a group (loadGroupAsync) has no url
        const d = await loader.transform({images: [img]}, {volumeDataOnly: true, rootPath: 'https://example.com/study.zip'})
        expect(d.filePath).toBe('https://example.com/study.zip')
        // dropped files with no rootPath: none
        expect((await loader.transform({images: [img]}, {volumeDataOnly: true})).filePath).toBe('')
    })
})

describe('review fixes (#358, tenth pass)', () => {
    test('RT Dose plane offsets relative to the first plane or as patient z give the same planes', async() => {
        for (const name of ['rtdose_rel.dcm', 'rtdose_abs.dcm']) {
            const img = parseDicomImage(buffer(name), name)!
            expect(img.frames.map(f => f.position)).toEqual([[4, 5, 6], [4, 5, 8], [4, 5, 10]])
            const [d] = await load([name])
            expect(d.size[2]).toBe(3)
            expect(d.spacing[2]).toBeCloseTo(2, 6)
            // RAS: x and y negated from the file's LPS
            expect(d.origin).toEqual([-4, -5, 6])
            expect([0, 1, 2].map(z => (d.data as any)[z * d.size[0] * d.size[1]])).toEqual([0, 1, 2])
        }
    })
})

describe('review fixes (#358, eleventh pass)', () => {
    test('RT Dose values are the stored values times DoseGridScaling', async() => {
        const [d] = await load(['rtdose_scaled.dcm'])
        const v = [0, 1, 2].map(z => (d.data as any)[z * d.size[0] * d.size[1]])
        v.forEach((x, i) => expect(x).toBeCloseTo(10 * (i + 1), 5))
        expect(d.valueRange[0]).toBeCloseTo(10, 5)
        expect(d.valueRange[1]).toBeCloseTo(30, 5)
    })
})
