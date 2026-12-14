import {DicomDecoder, DicomFrameInfo, registerDicomDecoder} from './dicom'

// Decoders of the compressed DICOM transfer syntaxes, fetched the first time a file needs them: the Cornerstone codecs
// (MIT; WebAssembly builds of OpenJPEG, CharLS, libjpeg-turbo and OpenJPH, https://github.com/cornerstonejs/codecs)
// and jpeg-lossless-decoder-js (MIT, rii-mango) for JPEG lossless, as Cornerstone's DICOM image loader uses them.

/**
 * Where the codecs are loaded from: the npm packages on a CDN (jsDelivr by default, pinned versions). Point it to your
 * own copy of the packages' `dist` folders to serve them yourself (the same paths under it).
 */
export const dicomCodecs = {
    baseUrl: 'https://cdn.jsdelivr.net/npm/',
    packages: {
        openjpeg: '@cornerstonejs/codec-openjpeg@1.3.6/dist/openjpegwasm_decode',
        charls: '@cornerstonejs/codec-charls@1.2.7/dist/charlswasm_decode',
        libjpegTurbo: '@cornerstonejs/codec-libjpeg-turbo-8bit@1.2.8/dist/libjpegturbowasm_decode',
        openjph: '@cornerstonejs/codec-openjph@2.4.11/dist/openjphjs',
        jpegLossless: 'jpeg-lossless-decoder-js@2.1.2/release/cjs/lossless.cjs',
    },
}

interface EmscriptenDecoder {
    getEncodedBuffer(length: number): Uint8Array
    getDecodedBuffer(): Uint8Array
    decode(): void
    delete(): void
}

const modules = new Map<string, Promise<any>>()

// a CommonJS module without dependencies, fetched and run from its source text: in browsers and in Node.js (with fetch),
// where a dynamic import of an https url is not supported
async function commonJs(url: string, name: string) {
    const r = await fetch(url)
    if (!r.ok) throw new Error(`DICOM: could not load the ${name} codec from ${url} (${r.status})`)
    const text = await r.text()
    const module = {exports: {} as any}
    // eslint-disable-next-line no-new-func
    new Function('module', 'exports', text)(module, module.exports)
    return module.exports
}

// an Emscripten module (CommonJS factory and its .wasm next to it), run from its source text
function emscripten(name: keyof typeof dicomCodecs.packages) {
    let m = modules.get(name)
    if (!m) {
        const base = dicomCodecs.baseUrl + dicomCodecs.packages[name]
        m = commonJs(base + '.js', name).then(exports => {
            const factory = exports.default ?? exports
            return factory({locateFile: (f: string) => f.endsWith('.wasm') ? base + '.wasm' : f})
        })
        // a failed load can be tried again
        m.catch(() => modules.delete(name))
        modules.set(name, m)
    }
    return m
}

function wasmDecoder(name: keyof typeof dicomCodecs.packages, className: string): DicomDecoder {
    return async(encoded: Uint8Array) => {
        const lib = await emscripten(name)
        const decoder = new lib[className]() as EmscriptenDecoder
        try {
            decoder.getEncodedBuffer(encoded.length).set(encoded)
            decoder.decode()
            // a copy: the decoded buffer lives in the module's memory
            return decoder.getDecodedBuffer().slice()
        } finally {
            decoder.delete()
        }
    }
}

const jpegLossless: DicomDecoder = async(encoded: Uint8Array, info: DicomFrameInfo) => {
    let m = modules.get('jpegLossless')
    if (!m) {
        m = commonJs(dicomCodecs.baseUrl + dicomCodecs.packages.jpegLossless, 'jpegLossless')
        m.catch(() => modules.delete('jpegLossless'))
        modules.set('jpegLossless', m)
    }
    const {Decoder} = await m
    const out = new Decoder().decode(encoded.buffer, encoded.byteOffset, encoded.length, info.bitsAllocated / 8)
    return out as Uint8Array
}

/**
 * Register the decoders of the JPEG family (fetched on first use, see {@link dicomCodecs}): JPEG baseline (8-bit),
 * JPEG lossless, JPEG-LS, JPEG 2000 and High-Throughput JPEG 2000. Called by {@link DICOMLoadPlugin}.
 */
export function registerDefaultDicomDecoders() {
    registerDicomDecoder(['1.2.840.10008.1.2.4.50'], wasmDecoder('libjpegTurbo', 'JPEGDecoder'))
    registerDicomDecoder(['1.2.840.10008.1.2.4.57', '1.2.840.10008.1.2.4.70'], jpegLossless)
    registerDicomDecoder(['1.2.840.10008.1.2.4.80', '1.2.840.10008.1.2.4.81'], wasmDecoder('charls', 'JpegLSDecoder'))
    registerDicomDecoder(['1.2.840.10008.1.2.4.90', '1.2.840.10008.1.2.4.91'], wasmDecoder('openjpeg', 'J2KDecoder'))
    registerDicomDecoder(['3.2.840.10008.1.2.4.96', '1.2.840.10008.1.2.4.201', '1.2.840.10008.1.2.4.202', '1.2.840.10008.1.2.4.203'], wasmDecoder('openjph', 'HTJ2KDecoder'))
}
