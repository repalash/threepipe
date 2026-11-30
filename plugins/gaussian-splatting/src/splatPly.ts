/**
 * The header of a PLY file: its format and its elements with their property names.
 */
export interface PlyHeader {
    format: string
    elements: {name: string, count: number, properties: string[]}[]
}

// the longest header read: a PLY header is text, a few hundred bytes for a splat file
const MAX_HEADER_BYTES = 64 * 1024

/**
 * Read the text header of a PLY file (from `ply` to `end_header`). Returns `undefined` when the bytes are not a PLY file
 * or the header does not end within the first 64 KB.
 */
export function readPlyHeader(bytes: Uint8Array | ArrayBuffer): PlyHeader | undefined {
    const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
    const length = Math.min(data.length, MAX_HEADER_BYTES)
    const text = new TextDecoder('latin1').decode(data.subarray(0, length))
    if (!/^ply\r?\n/.test(text)) return undefined
    const end = text.search(/end_header\r?\n/)
    if (end < 0) return undefined
    const header: PlyHeader = {format: '', elements: []}
    for (const line of text.slice(0, end).split(/\r?\n/)) {
        const words = line.trim().split(/\s+/)
        if (words[0] === 'format') header.format = words[1] ?? ''
        else if (words[0] === 'element') header.elements.push({name: words[1] ?? '', count: parseInt(words[2] ?? '0'), properties: []})
        else if (words[0] === 'property') {
            const element = header.elements[header.elements.length - 1]
            // `property float x` or `property list uchar int vertex_indices`: the name is the last word
            if (element) element.properties.push(words[words.length - 1])
        }
    }
    return header
}

/**
 * Whether a PLY file holds Gaussian splats, from its header:
 * - a 3DGS PLY (from the training of the [3D Gaussian Splatting](https://github.com/graphdeco-inria/gaussian-splatting)
 *   code and most tools): vertex properties `f_dc_0` (the color), or `scale_0`, `rot_0` and `opacity`;
 * - a [compressed PLY](https://blog.playcanvas.com/compressing-gaussian-splats/#compressed-ply-format) (PlayCanvas
 *   SuperSplat): vertex properties `packed_position` and `packed_rotation`.
 *
 * Any other PLY (a mesh or a point cloud with `x`, `y`, `z`, normals and colors) is not a splat file.
 */
export function isGaussianSplatPly(bytes: Uint8Array | ArrayBuffer | PlyHeader | undefined): boolean {
    const header = !bytes ? undefined : 'elements' in bytes ? bytes : readPlyHeader(bytes)
    const vertex = header?.elements.find(e => e.name === 'vertex')
    if (!vertex) return false
    const p = new Set(vertex.properties)
    if (p.has('f_dc_0')) return true
    if (p.has('scale_0') && p.has('rot_0') && p.has('opacity')) return true
    return p.has('packed_position') && p.has('packed_rotation')
}
