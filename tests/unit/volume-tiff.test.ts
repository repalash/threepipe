import {describe, expect, test} from 'vitest'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import * as geotiff from 'geotiff'
import {GeoTiffModule, isTiffStack, readTiffTexture, readTiffVolume, stackPages, tiffLayout} from '../../plugins/volume/src/loaders/tiff'

const lib = geotiff as unknown as GeoTiffModule
const dir = join(__dirname, 'fixtures/tiff')
const buffer = (p: string) => {
    const b = readFileSync(join(dir, p))
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer
}
// what tifffile wrote, see fixtures/tiff/make.py
interface Expect {size: number[], spacing: number[], units: string, frame: number, probe: number[], v: number, min: number, max: number, rgb?: number[]}
const expected = JSON.parse(readFileSync(join(dir, 'expect.json'), 'utf8')) as Record<string, Expect>
// image position (x, y, z) -> index in the volume (the rows are stored bottom up)
const at = (e: Expect, d: {data: any}) => {
    const [x, y, z] = e.probe, [w, h] = e.size
    return d.data[z * w * h + (h - 1 - y) * w + x]
}

describe('TIFF', () => {
    for (const name of ['stack.ome.tif', 'hyper.tif', 'pages.tif', 'rgb_time.ome.tif', 'units.ome.tif']) {
        test(`${name}: layout, size, spacing and values as tifffile wrote them`, async() => {
            const e = expected[name]
            const tiff = await lib.fromArrayBuffer(buffer(name))
            const layout = await tiffLayout(tiff)
            expect(isTiffStack(layout)).toBe(true)
            const d = await readTiffVolume(tiff, {frame: e.frame}, layout)
            expect(d.size).toEqual(e.size)
            d.spacing.forEach((s, i) => expect(s).toBeCloseTo(e.spacing[i], 5))
            expect(d.units).toBe(e.units)
            expect(at(e, d)).toBeCloseTo(e.v, 5)
            expect(d.valueRange[0]).toBeCloseTo(e.min, 5)
            expect(d.valueRange[1]).toBeCloseTo(e.max, 5)
        })
    }

    test('layout kinds and fields', async() => {
        const ome = await tiffLayout(await lib.fromArrayBuffer(buffer('stack.ome.tif')))
        expect([ome.kind, ome.sizeZ, ome.sizeC, ome.sizeT]).toEqual(['ome', 4, 2, 2])
        const ij = await tiffLayout(await lib.fromArrayBuffer(buffer('hyper.tif')))
        expect([ij.kind, ij.sizeZ, ij.sizeC, ij.sizeT]).toEqual(['imagej', 4, 3, 1])
        expect(ij.page(1, 2, 0)).toBe(5) // channels fastest
        await expect(readTiffVolume(await lib.fromArrayBuffer(buffer('stack.ome.tif')), {frame: 4})).rejects.toThrow(/out of/)
    })

    test('a single image is a texture, the right way up', async() => {
        const e = expected['single.tif']
        const tiff = await lib.fromArrayBuffer(buffer('single.tif'))
        expect(isTiffStack(await tiffLayout(tiff))).toBe(false)
        const tex = await readTiffTexture(tiff)
        expect([tex.image.width, tex.image.height]).toEqual(e.size)
        const [x, y] = e.probe, [w, h] = e.size
        const o = ((h - 1 - y) * w + x) * 4
        expect(Array.from((tex.image.data as Uint8Array).slice(o, o + 4))).toEqual([...e.rgb!, 255])
        expect(tex.colorSpace).toBe('srgb')
    })

    for (const name of ['palette.tif', 'white.tif', 'cmyk.tif']) {
        test(`${name}: the texture follows the photometric interpretation (review fixes #359)`, async() => {
            const e = expected[name]
            const tex = await readTiffTexture(await lib.fromArrayBuffer(buffer(name)))
            const [x, y] = e.probe, [w, h] = e.size
            const o = ((h - 1 - y) * w + x) * 4
            const px = Array.from((tex.image.data as Uint8Array).slice(o, o + 4))
            for (let i = 0; i < 3; i++) expect(Math.abs(px[i] - e.rgb![i])).toBeLessThanOrEqual(1)
            expect(px[3]).toBe(255)
        })
    }

    test('a stack read at a field index keeps it, for saving (review fixes #359)', async() => {
        const d = await readTiffVolume(await lib.fromArrayBuffer(buffer('stack.ome.tif')), {frame: 3})
        expect(d.fieldIndex).toBe(3)
    })

    test('OME TiffData with the default plane coordinates (review fixes #359)', async() => {
        const fake = (tiffData: string, pages = 8) => ({
            getImageCount: async() => pages,
            getImage: async() => ({
                getWidth: () => 4, getHeight: () => 4, getSamplesPerPixel: () => 1, getBitsPerSample: () => 8,
                fileDirectory: {ImageDescription: `<OME><Image><Pixels SizeX="4" SizeY="4" SizeZ="5" SizeC="1" SizeT="1" DimensionOrder="XYZCT">${tiffData}</Pixels></Image></OME>`},
            }),
        }) as any
        // the first five planes from IFDs 3 to 7 (FirstZ, FirstC, FirstT default to 0)
        const a = await tiffLayout(fake('<TiffData IFD="3" PlaneCount="5"/>'))
        expect([0, 1, 4].map(z => a.page(z, 0, 0))).toEqual([3, 4, 7])
        // IFD alone: one plane
        const b = await tiffLayout(fake('<TiffData IFD="6"/><TiffData IFD="2" FirstZ="1"/>'))
        expect([b.page(0, 0, 0), b.page(1, 0, 0)]).toEqual([6, 2])
        // neither: every IFD of the file, from the first
        const c = await tiffLayout(fake('<TiffData/>', 5))
        expect([0, 4].map(z => c.page(z, 0, 0))).toEqual([0, 4])
    })

    test('a single page read as a volume when asked (a saved volume reloading its field, review fixes #359)', async() => {
        const {TIFFLoadPlugin} = await import('../../plugins/volume/src/loaders/TIFFLoadPlugin')
        const {tiffLibrary} = await import('../../plugins/volume/src/loaders/tiff')
        tiffLibrary.module = lib as any
        const Loader = (new TIFFLoadPlugin() as any)._importer.cls
        const loader = new Loader()
        const res = {buffer: buffer('single.tif')}
        expect((await loader.transform(res, {})).isDataTexture).toBe(true)
        expect((await loader.transform(res, {asVolume: true})).isVolumeObject).toBe(true)
    })

    test('OME with several images: the planes of the first image (review fixes #359)', async() => {
        const desc = '<OME><Image ID="Image:0"><Pixels SizeX="4" SizeY="4" SizeZ="2" SizeC="1" SizeT="1" DimensionOrder="XYZCT">' +
            '<TiffData IFD="0" PlaneCount="2"/></Pixels></Image><Image ID="Image:1"><Pixels SizeX="4" SizeY="4" SizeZ="2" SizeC="1" ' +
            'SizeT="1" DimensionOrder="XYZCT"><TiffData IFD="2" PlaneCount="2"/></Pixels></Image></OME>'
        const fake = {getImageCount: async() => 4, getImage: async() => ({getWidth: () => 4, getHeight: () => 4, getSamplesPerPixel: () => 1, getBitsPerSample: () => 8, fileDirectory: {ImageDescription: desc}})} as any
        const layout = await tiffLayout(fake)
        expect([layout.page(0, 0, 0), layout.page(1, 0, 0)]).toEqual([0, 1])
    })

    test('numbered slices make one stack', async() => {
        const e = expected.slices
        const pages = []
        let layout
        for (let k = 1; k <= 4; k++) {
            const t = await lib.fromArrayBuffer(buffer(`slices/slice_00${k}.tif`))
            layout ??= await tiffLayout(t)
            const r = await (await t.getImage(0)).readRasters({samples: [0]})
            pages.push(Array.isArray(r) ? r[0] : r)
        }
        const d = stackPages(pages as any, {...layout!, sizeZ: 4})
        expect(d.size).toEqual(e.size)
        expect(at(e, d)).toBe(e.v)
        expect(d.data).toBeInstanceOf(Int16Array)
    })
})

describe('review fixes (#359, sixth pass)', () => {
    const image = (desc: string, extra: any = {}) => ({getWidth: () => 4, getHeight: () => 4, getSamplesPerPixel: () => 1, getBitsPerSample: () => 8, fileDirectory: {ImageDescription: desc}, ...extra})

    test('OME-XML with a namespace prefix on its root', async() => {
        const desc = '<?xml version="1.0"?><ome:OME xmlns:ome="http://www.openmicroscopy.org/Schemas/OME/2016-06"><ome:Image ID="Image:0">' +
            '<ome:Pixels SizeX="4" SizeY="4" SizeZ="2" SizeC="1" SizeT="1" DimensionOrder="XYZCT"><ome:TiffData IFD="2" PlaneCount="2"/></ome:Pixels></ome:Image></ome:OME>'
        const fake = {getImageCount: async() => 4, getImage: async() => image(desc)} as any
        const layout = await tiffLayout(fake)
        // the planes of the TiffData, not the pages in order
        expect([layout.page(0, 0, 0), layout.page(1, 0, 0)]).toEqual([2, 3])
    })

    test('4-bit grey samples are over 0 to 15', async() => {
        const img = image('', {getWidth: () => 2, getHeight: () => 1, getBitsPerSample: () => 4,
            fileDirectory: {PhotometricInterpretation: 1}, readRasters: async() => new Uint8Array([15, 5])})
        const tex = await readTiffTexture({getImage: async() => img} as any)
        const d = tex.image.data as unknown as Float32Array
        expect(d[0]).toBeCloseTo(1, 6)
        expect(d[4]).toBeCloseTo(5 / 15, 6)
    })
})

describe('review fixes (#359, eighth pass)', () => {
    const image = (desc: string, fd: any = {}) => ({getWidth: () => 4, getHeight: () => 4, getSamplesPerPixel: () => 1, getBitsPerSample: () => 8, fileDirectory: {ImageDescription: desc, ...fd}})
    const tiffOf = (img: any, count = 2) => ({getImageCount: async() => count, getImage: async() => img}) as any

    test('OME planes the TiffData does not map are not taken from other pages', async() => {
        const desc = '<OME><Image><Pixels SizeX="4" SizeY="4" SizeZ="2" SizeC="1" SizeT="1" DimensionOrder="XYZCT"><TiffData IFD="1" FirstZ="0" PlaneCount="1"/></Pixels></Image></OME>'
        const layout = await tiffLayout(tiffOf(image(desc)))
        expect(layout.page(0, 0, 0)).toBe(1)
        expect(() => layout.page(1, 0, 0)).toThrow(/maps no page to plane z 1/)
    })

    test('OME-XML attributes in single quotes', async() => {
        const desc = '<OME><Image><Pixels SizeX=\'4\' SizeY=\'4\' SizeZ=\'2\' SizeC=\'1\' SizeT=\'1\' DimensionOrder=\'XYZCT\' PhysicalSizeX=\'0.5\' PhysicalSizeZ=\'2\'/></Image></OME>'
        const layout = await tiffLayout(tiffOf(image(desc)))
        expect(layout.sizeZ).toBe(2)
        expect(layout.spacing).toEqual([0.5, 1, 2])
        expect(isTiffStack(layout)).toBe(true)
    })

    test('plain pages with the resolution in pixels per inch get their size in millimetres', async() => {
        const layout = await tiffLayout(tiffOf(image('', {ResolutionUnit: 2, XResolution: [100, 1], YResolution: [200, 1]})))
        expect(layout.units).toBe('mm')
        expect(layout.spacing[0]).toBeCloseTo(0.254, 9)
        expect(layout.spacing[1]).toBeCloseTo(0.127, 9)
        expect(layout.spacing[2]).toBe(1)
    })

    test('numbered slices loaded with a rootPath keep it as their file', async() => {
        const {TIFFLoadPlugin} = await import('../../plugins/volume/src/loaders/TIFFLoadPlugin')
        const Loader = (new TIFFLoadPlugin() as any)._importer.cls
        const loader = new Loader()
        const slices = [1, 2, 3, 4].map(k => buffer(`slices/slice_00${k}.tif`))
        const d = await loader.transform({slices}, {volumeDataOnly: true, rootPath: 'https://example.com/slices.zip'})
        expect(d.filePath).toBe('https://example.com/slices.zip')
    })

    test('a three.js loader that calls load (MTLLoader for a texture) gets a texture; the importer gets the bytes', async() => {
        const {TIFFLoadPlugin} = await import('../../plugins/volume/src/loaders/TIFFLoadPlugin')
        const Loader = (new TIFFLoadPlugin() as any)._importer.cls
        const loader = new Loader()
        const bytes = buffer('single.tif')
        loader._loadBytes = (url: string, onLoad: (r: any) => void) => onLoad({buffer: bytes, url})
        const tex: any = await new Promise((resolve, reject) => loader.load('textures/wood.tif', resolve, undefined, reject))
        expect(tex.isTexture).toBe(true)
        expect(tex.name).toBe('wood.tif')
        const raw = await loader.loadAsync('textures/wood.tif')
        expect(raw.buffer).toBe(bytes)
    })
})

describe('review fixes (#359, ninth pass)', () => {
    const slicesLoader = async() => {
        const {TIFFLoadPlugin} = await import('../../plugins/volume/src/loaders/TIFFLoadPlugin')
        const Loader = (new TIFFLoadPlugin() as any)._importer.cls
        return new Loader()
    }
    const rgbSlices = () => [1, 2, 3, 4].map(k => buffer(`slices_rgb/slice_00${k}.tif`))

    test('numbered RGB slices read the sample the fieldIndex names, and save it', async() => {
        const e = expected.slices_rgb
        const d = await (await slicesLoader()).transform({slices: rgbSlices()}, {volumeDataOnly: true, fieldIndex: e.frame})
        expect(d.size).toEqual(e.size)
        expect(at(e, d)).toBe(e.v)
        expect(d.fieldIndex).toBe(e.frame)
    })

    test('a fieldIndex past the samples of the slices fails', async() => {
        await expect((await slicesLoader()).transform({slices: rgbSlices()}, {volumeDataOnly: true, fieldIndex: 3})).rejects.toThrow(/volume 3 is out of the 3/)
    })
})
