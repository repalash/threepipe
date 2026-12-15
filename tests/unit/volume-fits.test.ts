import {describe, expect, test} from 'vitest'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {parseFitsHeader, readFits} from '../../plugins/volume/src/loaders/fits'

const dir = join(__dirname, 'fixtures/fits')
const buffer = (p: string) => {
    const b = readFileSync(join(dir, p))
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer
}
// what astropy reads, see fixtures/fits/make.py
interface Expect {size: number[], frame: number, probe: number[], v: number, min: number, max: number, blanks: number}
const expected = JSON.parse(readFileSync(join(dir, 'expect.json'), 'utf8')) as Record<string, Expect>

describe('FITS', () => {
    for (const [name, e] of Object.entries(expected)) {
        test(`${name}: size and values as astropy`, () => {
            const d = readFits(buffer(name), {frame: e.frame})
            expect(d.size).toEqual(e.size)
            const [x, y, z] = e.probe, [w, h] = e.size
            const v = (d.data as any)[z * w * h + y * w + x]
            // 64-bit integers are read as 32-bit floats
            expect(v).toBeCloseTo(e.v, name.includes('int64') ? -6 : 4)
            if (!name.includes('int64')) {
                expect(d.valueRange[0]).toBeCloseTo(e.min, 4)
                expect(d.valueRange[1]).toBeCloseTo(e.max, 4)
            }
            expect(d.fitsBlankCount).toBe(e.blanks)
        })
    }

    test('the HDU read is the field name, saved and read back (review fixes #359)', () => {
        const d = readFits(buffer('table_first.fits'))
        expect(d.fieldName).toBe('2') // no EXTNAME: its index
        const again = readFits(buffer('table_first.fits'), {fieldName: d.fieldName})
        expect(Array.from(again.data as Float32Array).slice(0, 4)).toEqual(Array.from(d.data as Float32Array).slice(0, 4))
        expect(() => readFits(buffer('table_first.fits'), {fieldName: 'NOPE'})).toThrow(/no HDU named/)
        expect(readFits(buffer('ext_nan.fits.gz')).fieldName).toBe('SCI') // its EXTNAME
    })

    test('a saved field name wins over an HDU index left from an earlier load (review fixes #359)', async() => {
        const {FITSLoadPlugin} = await import('../../plugins/volume/src/loaders/FITSLoadPlugin')
        const Loader = (new FITSLoadPlugin() as any)._importer.cls
        const loader = new Loader()
        // table_first.fits: HDU 1 is a table, HDU 2 the image
        const d = loader.transform(buffer('table_first.fits'), {volumeDataOnly: true, fitsHdu: 1, fieldName: '2'})
        expect(d.fieldName).toBe('2')
    })

    test('a table is not read as an image (review fixes #359)', () => {
        expect(() => readFits(buffer('table_first.fits'), {hdu: 1})).toThrow(/TABLE, not an image/)
    })

    test('types: unsigned conventions stay unsigned, the header keeps its keywords', () => {
        expect(readFits(buffer('uint16.fits')).data).toBeInstanceOf(Uint16Array)
        expect(readFits(buffer('uint8.fits')).data).toBeInstanceOf(Uint8Array)
        const d = readFits(buffer('scaled16.fits'))
        expect(d.fitsHeader.get('OBJECT')).toBe('Test cube')
        expect(d.fitsHeader.get('BSCALE')).toBe(0.5)
        expect(() => readFits(buffer('stokes64.fits'), {frame: 2})).toThrow(/out of/)
        expect(() => readFits(new ArrayBuffer(2880))).toThrow(/not a FITS|END/)
    })

    test('header cards: strings with quotes, logicals, D exponents', () => {
        const card = (s: string) => s.padEnd(80, ' ')
        const text = [card('SIMPLE  =                    T'), card('OBJECT  = \'O\'\'Neil cloud\'       / a comment'), card('CDELT3  =           1.5D+03'), card('END')].join('')
        const bytes = new Uint8Array(2880).fill(32)
        for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i)
        const {header, dataStart} = parseFitsHeader(bytes)
        expect(header.get('SIMPLE')).toBe(true)
        expect(header.get('OBJECT')).toBe('O\'Neil cloud')
        expect(header.get('CDELT3')).toBe(1500)
        expect(dataStart).toBe(2880)
    })
})

describe('review fixes (#359, sixth pass)', () => {
    // a FITS file: header cards of 80 characters in blocks of 2880 bytes, then the data, padded to 2880
    const fits = (hdus: {cards: string[], data?: number[]}[]) => {
        const block = (s: string) => s.padEnd(Math.ceil(s.length / 2880) * 2880 || 2880, ' ')
        const parts: Uint8Array[] = []
        for (const h of hdus) {
            parts.push(new TextEncoder().encode(block([...h.cards, 'END'].map(c => c.padEnd(80, ' ')).join(''))))
            if (h.data) {
                const d = new Uint8Array(Math.ceil(h.data.length / 2880) * 2880)
                d.set(h.data)
                parts.push(d)
            }
        }
        const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
        let o = 0
        for (const p of parts) { out.set(p, o); o += p.length }
        return out.buffer
    }
    const card = (k: string, v: string | number | boolean) => k.padEnd(8, ' ') + '= ' + (typeof v === 'string' ? `'${v.padEnd(8, ' ')}'` : typeof v === 'boolean' ? (v ? 'T' : 'F') : String(v)).padStart(20, ' ')
    const sci = (ver: number, value: number) => ({cards: [card('XTENSION', 'IMAGE'), card('BITPIX', 8), card('NAXIS', 2), card('NAXIS1', 2), card('NAXIS2', 2),
        card('PCOUNT', 0), card('GCOUNT', 1), card('EXTNAME', 'SCI'), card('EXTVER', ver)], data: [value, value, value, value]})
    const file = fits([{cards: [card('SIMPLE', true), card('BITPIX', 8), card('NAXIS', 0), card('EXTEND', true)]}, sci(1, 10), sci(2, 20)])

    test('HDUs with the same EXTNAME are saved with their EXTVER, and read again uniquely', () => {
        const second = readFits(file, {hdu: 2})
        expect(second.fieldName).toBe('SCI,2')
        expect((second.data as any)[0]).toBe(20)
        const again = readFits(file, {fieldName: second.fieldName})
        expect((again.data as any)[0]).toBe(20)
        expect(readFits(file, {hdu: 1}).fieldName).toBe('SCI,1')
        // a name saved before: the first HDU with it
        expect((readFits(file, {fieldName: 'SCI'}).data as any)[0]).toBe(10)
    })
})
