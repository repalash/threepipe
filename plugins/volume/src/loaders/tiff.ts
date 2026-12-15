import {DataTexture, FloatType, LinearFilter, RGBAFormat, SRGBColorSpace, TypedArray, UnsignedByteType} from 'threepipe'
import {unitInMetres, VolumeData} from '../VolumeData'

// TIFF stacks as volumes, and single TIFF images as textures, decoded with geotiff.js (MIT, geotiffjs/geotiff.js),
// fetched on first use. The stack layouts follow the OME-TIFF specification (OME-XML Pixels and TiffData, Open
// Microscopy Environment) and the ImageJ hyperstack description (the "ImageJ=" ImageDescription of ImageJ's
// TiffEncoder: images, channels, slices, frames, spacing, unit; channels vary fastest, then slices, then frames).

/**
 * The parts of geotiff.js used here.
 */
export interface GeoTiffModule {
    fromArrayBuffer(buffer: ArrayBuffer): Promise<GeoTiff>
}
export interface GeoTiff {
    getImageCount(): Promise<number>
    getImage(index?: number): Promise<GeoTiffImage>
}
export interface GeoTiffImage {
    getWidth(): number
    getHeight(): number
    getSamplesPerPixel(): number
    getBitsPerSample(sample?: number): number
    fileDirectory: Record<string, any> & {getValue?(name: string): any, loadValue?(name: string): Promise<any>}
    readRasters(options?: {interleave?: boolean, samples?: number[]}): Promise<TypedArray | TypedArray[]>
    readRGB(options?: {interleave?: boolean, enableAlpha?: boolean}): Promise<TypedArray | TypedArray[]>
}

/**
 * Where geotiff.js is loaded from (an ES module, with its dependencies): jsDelivr by default, pinned. Set `module` to
 * the imported package to use your own copy (`tiffLibrary.module = await import('geotiff')`).
 */
export const tiffLibrary = {
    url: 'https://cdn.jsdelivr.net/npm/geotiff@3.0.5/+esm',
    module: undefined as GeoTiffModule | undefined,
}

let loading: Promise<GeoTiffModule> | undefined
export async function loadGeoTiff(): Promise<GeoTiffModule> {
    if (tiffLibrary.module) return tiffLibrary.module
    if (!loading) {
        loading = import(/* @vite-ignore */ tiffLibrary.url).then(m => tiffLibrary.module = (m.fromArrayBuffer ? m : m.default) as GeoTiffModule)
        loading.catch(() => loading = undefined)
    }
    return loading
}

/**
 * How the pages of a TIFF make a volume.
 */
export interface TiffLayout {
    kind: 'ome' | 'imagej' | 'pages'
    width: number
    height: number
    /** Planes per dimension. */
    sizeZ: number
    sizeC: number
    sizeT: number
    /** The page of a plane (z, c, t). */
    page: (z: number, c: number, t: number) => number
    /** Voxel size in {@link units}, where the file gives it. */
    spacing: [number, number, number]
    units: string
}

// a value of the image file directory (geotiff 3 loads some lazily)
async function tag(img: GeoTiffImage, name: string): Promise<any> {
    const fd = img.fileDirectory
    if (fd[name] !== undefined) return fd[name]
    if (fd.loadValue) {
        try {
            return await fd.loadValue(name)
        } catch {
            return undefined
        }
    }
    return fd.getValue?.(name)
}

const rational = (v: any) => v && typeof v === 'object' && v.length >= 2 ? v[0] / (v[1] || 1) : typeof v === 'number' ? v : NaN

const unitName = (u: string | undefined) => {
    const s = (u ?? '').trim().toLowerCase()
    if (['µm', 'um', 'micron', 'microns', 'micrometer', 'micrometre', '\\u00b5m'].includes(s)) return 'um'
    if (['nm', 'nanometer'].includes(s)) return 'nm'
    if (['mm', 'millimeter'].includes(s)) return 'mm'
    if (['cm', 'centimeter'].includes(s)) return 'cm'
    if (['m', 'meter'].includes(s)) return 'm'
    if (['inch', 'in'].includes(s)) return 'in'
    return s || 'px'
}

// an attribute of an XML element, in double or single quotes
const attr = (xml: string, name: string) => {
    const m = xml.match(new RegExp('\\s' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')'))
    return m ? m[1] ?? m[2] : undefined
}

/**
 * Read how the pages of a TIFF are laid out: OME-TIFF (OME-XML in the first ImageDescription), an ImageJ hyperstack,
 * or plain pages of the same size, one per slice.
 */
export async function tiffLayout(tiff: GeoTiff): Promise<TiffLayout> {
    const count = await tiff.getImageCount()
    const first = await tiff.getImage(0)
    const width = first.getWidth(), height = first.getHeight()
    const desc = String(await tag(first, 'ImageDescription') ?? '')
    // the resolution tags (pixels per unit): spacing in x and y
    const xres = rational(await tag(first, 'XResolution')), yres = rational(await tag(first, 'YResolution'))
    const resUnit = await tag(first, 'ResolutionUnit') // 1 none, 2 inch, 3 centimetre
    const fromRes = (r: number) => Number.isFinite(r) && r > 0 ? 1 / r : 1

    // the OME root, also with a namespace prefix (`<ome:OME`)
    if (/<(?:\w+:)?OME[\s>]/.test(desc)) {
        // the first image: its Pixels element, and the TiffData inside it (another image maps its own planes)
        const pixelsElement = desc.match(/<(?:\w+:)?Pixels\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?Pixels>)/)
        const pixels = desc.match(/<(?:\w+:)?Pixels\b[^>]*>/)?.[0] ?? ''
        const pixelsContent = pixelsElement?.[1] ?? ''
        const n = (name: string, def: number) => {
            const v = parseFloat(attr(pixels, name) ?? '')
            return Number.isFinite(v) && v > 0 ? v : def
        }
        // SizeC counts the samples of RGB images: the planes have SizeC / SamplesPerPixel channels (OME-TIFF
        // specification, the effective SizeC)
        const spp = first.getSamplesPerPixel()
        const sizeZ = n('SizeZ', 1), sizeT = n('SizeT', 1), ownC = n('SizeC', 1)
        const sizeC = spp > 1 && ownC % spp === 0 ? ownC / spp : ownC
        const order = (attr(pixels, 'DimensionOrder') ?? 'XYZCT').toUpperCase()
        // planes in DimensionOrder after XY, unless TiffData elements give each plane its page
        const dims: Record<string, number> = {Z: sizeZ, C: sizeC, T: sizeT}
        const strides: Record<string, number> = {}
        let s = 1
        for (const d of order.slice(2)) {
            strides[d] = s
            s *= dims[d]
        }
        const map = new Map<string, number>()
        // multi-file sets: planes in another file (a TiffData UUID that is not this file's) are not here
        const ownUuid = attr(desc.match(/<(?:\w+:)?OME\b[^>]*>/)?.[0] ?? '', 'UUID')
        const elsewhere = new Set<string>()
        for (const m of pixelsContent.matchAll(/<(?:\w+:)?TiffData\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?TiffData>)/g)) {
            const td = '<TiffData' + m[1] + '>'
            const uuid = m[2]?.match(/<(?:\w+:)?UUID\b[^>]*>([^<]*)</)?.[1]?.trim()
            const other = !!uuid && !!ownUuid && uuid !== ownUuid
            const ifd = parseInt(attr(td, 'IFD') ?? '0')
            const z = parseInt(attr(td, 'FirstZ') ?? '0'), c = parseInt(attr(td, 'FirstC') ?? '0'), t = parseInt(attr(td, 'FirstT') ?? '0')
            // the OME-TIFF specification: FirstZ, FirstC, FirstT default to 0; PlaneCount to 1 when IFD is given, else to
            // the number of IFDs in the file
            const planes = attr(td, 'PlaneCount') !== undefined ? parseInt(attr(td, 'PlaneCount')!) : attr(td, 'IFD') !== undefined ? 1 : count
            // PlaneCount consecutive planes from (z, c, t), in DimensionOrder
            const start = z * strides.Z + c * strides.C + t * strides.T
            for (let k = 0; k < Math.min(Math.max(1, planes), sizeZ * sizeC * sizeT - start); k++) {
                const idx = start + k
                const zz = Math.floor(idx / strides.Z) % sizeZ, cc = Math.floor(idx / strides.C) % sizeC, tt = Math.floor(idx / strides.T) % sizeT
                const key = [zz, cc, tt].join(',')
                if (other) elsewhere.add(key)
                else map.set(key, ifd + k)
            }
        }
        // each axis has its unit (default µm, OME schema): y and z are given in the unit of x
        const unit = unitName(attr(pixels, 'PhysicalSizeXUnit') ?? 'µm')
        const inX = (axis: string) => {
            const a = unitInMetres(unitName(attr(pixels, `PhysicalSize${axis}Unit`) ?? 'µm')), b = unitInMetres(unit)
            return a !== undefined && b !== undefined ? a / b : 1
        }
        return {
            kind: 'ome', width, height, sizeZ, sizeC, sizeT,
            page: (z, c, t) => {
                const key = [z, c, t].join(',')
                if (elsewhere.has(key)) throw new Error(`TIFF: plane z ${z}, channel ${c}, time ${t} is in another file of the OME-TIFF set (multi-file sets are not supported)`)
                const mapped = map.get(key)
                if (mapped !== undefined) return mapped
                // with TiffData the planes it does not map are not in the file (OME-TIFF specification), not in
                // DimensionOrder; without, they are the pages in DimensionOrder
                if (mapped === undefined && (map.size || elsewhere.size)) throw new Error(`TIFF: the OME-XML maps no page to plane z ${z}, channel ${c}, time ${t}`)
                return z * strides.Z + c * strides.C + t * strides.T
            },
            spacing: [n('PhysicalSizeX', 1), n('PhysicalSizeY', 1) * inX('Y'), n('PhysicalSizeZ', 1) * inX('Z')],
            units: attr(pixels, 'PhysicalSizeX') ? unit : 'px',
        }
    }
    if (desc.startsWith('ImageJ=')) {
        const kv: Record<string, string> = {}
        for (const line of desc.split(/\r?\n/)) {
            const i = line.indexOf('=')
            if (i > 0) kv[line.slice(0, i).trim()] = line.slice(i + 1).trim()
        }
        const sizeC = parseInt(kv.channels ?? '1') || 1
        const sizeT = parseInt(kv.frames ?? '1') || 1
        const sizeZ = parseInt(kv.slices ?? '') || Math.max(1, Math.floor(count / (sizeC * sizeT)))
        const unit = kv.unit ? unitName(kv.unit) : 'px'
        return {
            kind: 'imagej', width, height, sizeZ, sizeC, sizeT,
            // channels fastest, then slices, then frames
            page: (z, c, t) => (t * sizeZ + z) * sizeC + c,
            spacing: [fromRes(xres), fromRes(yres), parseFloat(kv.spacing ?? '') || 1],
            units: unit,
        }
    }
    // the resolution tags in pixels per centimetre (3) or per inch (2): spacing in millimetres
    const mmPerUnit = resUnit === 3 ? 10 : resUnit === 2 ? 25.4 : 0
    return {
        kind: 'pages', width, height, sizeZ: count, sizeC: 1, sizeT: 1,
        page: (z) => z,
        spacing: mmPerUnit ? [fromRes(xres) * mmPerUnit, fromRes(yres) * mmPerUnit, 1] : [1, 1, 1],
        units: mmPerUnit ? 'mm' : 'px',
    }
}

export interface ReadTiffOptions {
    /**
     * The volume to read when the file has several: `(t * channels + c) * samples + s`, from the time point, the
     * channel of the planes and the sample of the pixels (RGB). Default 0.
     */
    frame?: number
}

/**
 * Read a TIFF stack (OME-TIFF, ImageJ hyperstack or plain pages) as a {@link VolumeData}. The rows are stored bottom
 * up (the first row of each image at the top of the volume), so images stand as they are seen in an image viewer.
 */
export async function readTiffVolume(tiff: GeoTiff, options: ReadTiffOptions = {}, layout?: TiffLayout): Promise<VolumeData & {tiffLayout: TiffLayout}> {
    layout = layout ?? await tiffLayout(tiff)
    const frame = Math.floor(options.frame ?? 0)
    const first = await tiff.getImage(0)
    const samples = first.getSamplesPerPixel()
    const fields = layout.sizeC * layout.sizeT * samples
    if (frame < 0 || frame >= fields) throw new Error(`TIFF: volume ${frame} is out of the ${fields} in the file`)
    // the sample fastest, then the channel, then the time point
    const sample = frame % samples, plane = Math.floor(frame / samples)
    const c = plane % layout.sizeC, t = Math.floor(plane / layout.sizeC)
    const pages: TypedArray[] = []
    for (let z = 0; z < layout.sizeZ; z++) {
        const img = await tiff.getImage(layout.page(z, c, t))
        if (img.getWidth() !== layout.width || img.getHeight() !== layout.height) throw new Error('TIFF: the pages of the stack have different sizes')
        const r = await img.readRasters({samples: [sample]})
        pages.push(Array.isArray(r) ? r[0] : r)
    }
    const res = stackPages(pages, layout, 'TIFF')
    // saved with the volume, to read the same one when the scene is opened again
    res.fieldIndex = frame
    return res
}

/**
 * A volume from planes of the same size (the first row of each plane at the top).
 */
export function stackPages(pages: TypedArray[], layout: TiffLayout, what = 'TIFF'): VolumeData & {tiffLayout: TiffLayout} {
    const {width: w, height: h} = layout
    const n = w * h
    const Ctor = pages[0].constructor as new (n: number) => TypedArray
    // 64-bit floats become 32-bit (the GPU texture is at most that)
    const data: TypedArray = pages[0] instanceof Float64Array ? new Float32Array(n * pages.length) : new Ctor(n * pages.length)
    pages.forEach((p, z) => {
        if (p.length < n) throw new Error(`${what}: a page has ${p.length} values, ${n} expected`)
        for (let y = 0; y < h; y++) {
            // image rows go down, the volume's y goes up
            const src = (h - 1 - y) * w
            data.set(p.subarray(src, src + w), z * n + y * w)
        }
    })
    const res = new VolumeData({data, size: [w, h, pages.length], spacing: layout.spacing, units: layout.units}) as VolumeData & {tiffLayout: TiffLayout}
    res.tiffLayout = layout
    return res
}

// PhotometricInterpretation (TIFF 6.0, section 3 and 21-23)
const WhiteIsZero = 0, BlackIsZero = 1, RGB = 2

/**
 * A single TIFF image as a texture: 8-bit images as sRGB RGBA bytes, others as linear RGBA floats (integers over their
 * type's range). Grey (BlackIsZero, WhiteIsZero) and RGB images keep their precision; palette, CMYK, YCbCr and CIELab
 * images are turned into 8-bit RGB by geotiff (`readRGB`). The rows are turned so the texture is the right way up, as
 * images from the browser are.
 */
export async function readTiffTexture(tiff: GeoTiff): Promise<DataTexture> {
    const img = await tiff.getImage(0)
    const w = img.getWidth(), h = img.getHeight()
    const pi = await tag(img, 'PhotometricInterpretation') ?? BlackIsZero
    let spp = img.getSamplesPerPixel()
    let bits = img.getBitsPerSample(0)
    let r: TypedArray
    if (pi === WhiteIsZero || pi === BlackIsZero || pi === RGB) r = await img.readRasters({interleave: true}) as TypedArray
    else {
        // RGB bytes, with the alpha of the extra samples
        r = await img.readRGB({interleave: true, enableAlpha: true}) as TypedArray
        spp = r.length / (w * h)
        bits = 8
    }
    const byte = bits === 8 && (r instanceof Uint8Array || r instanceof Uint8ClampedArray)
    // integers over the range of their bits (12-bit samples in 16-bit arrays: 4095 is white; 4-bit samples in bytes:
    // 15 is white)
    const unsigned = !byte && (r instanceof Uint8Array || r instanceof Uint8ClampedArray) || r instanceof Uint16Array || r instanceof Uint32Array
    const signed = r instanceof Int8Array || r instanceof Int16Array || r instanceof Int32Array
    const max = unsigned ? 2 ** bits - 1 : signed ? 2 ** (bits - 1) - 1 : 1
    const out = byte ? new Uint8Array(w * h * 4) : new Float32Array(w * h * 4)
    const one = byte ? 255 : 1
    // WhiteIsZero: 0 is white (the grey sample only)
    const white = pi === WhiteIsZero
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = ((h - 1 - y) * w + x) * spp, o = (y * w + x) * 4
        const v = (k: number) => {
            const n = byte ? r[i + k] : r[i + k] / max
            return white && k === 0 ? one - n : n
        }
        if (spp >= 3) {
            out[o] = v(0)
            out[o + 1] = v(1)
            out[o + 2] = v(2)
            out[o + 3] = spp >= 4 ? v(3) : one
        } else {
            out[o] = out[o + 1] = out[o + 2] = v(0)
            out[o + 3] = spp === 2 ? v(1) : one
        }
    }
    const tex = new DataTexture(out, w, h, RGBAFormat, byte ? UnsignedByteType : FloatType)
    if (byte) tex.colorSpace = SRGBColorSpace
    tex.magFilter = LinearFilter
    tex.minFilter = LinearFilter
    tex.needsUpdate = true
    return tex
}

/**
 * True when the layout is a stack (more than one plane), not a single image.
 */
export function isTiffStack(layout: TiffLayout) {
    return layout.sizeZ * layout.sizeC * layout.sizeT > 1
}
